import "server-only"

import { and, count, desc, eq, inArray, sql } from "drizzle-orm"
import { COMPANY } from "@/lib/company"
import { db } from "@/lib/db"
import {
  manualTransferRequests,
  manualTransferRequisites,
  manualTransferSettings,
  orderItems,
  orders,
  quickbooksInvoices,
  type ManualTransferRequestRow,
  type ManualTransferRequisiteRow,
} from "@/lib/db/schema"
import { sendMail, sendStoreInboxMail } from "@/lib/email"
import { tryInvoiceAttachmentForOrder } from "@/lib/invoices/for-order"
import { invoiceEmailNote } from "@/lib/invoices/pdf"
import { emailCopy, emailStore } from "@/lib/email-templates"
import { localeMeta } from "@/lib/i18n/config"
import { newId } from "@/lib/ids"
import { formatPrice, type Market } from "@/lib/markets"
import { confirmOrderPayment } from "@/lib/payments/confirm"
import {
  DEFAULT_MANUAL_TRANSFER_SETTINGS,
  formatRequisiteFieldsForDisplay,
  getManualTransferCopy,
  isBankTransferMethod,
  isManualTransferMethod,
  parsePaymentLinkUrl,
  paymentLinkCustomerCopy,
  isManualTransferStatus,
  MANUAL_METHOD_ADMIN_LABELS,
  MANUAL_STATUS_ADMIN_LABELS,
  type BankTransferMethod,
  type ManualRequisiteSnapshot,
  type ManualTransferHistoryEvent,
  type ManualTransferMethod,
  type ManualTransferRequestDTO,
  type ManualTransferRequisite,
  type ManualTransferSettings,
  type ManualTransferStatus,
} from "@/lib/payments/manual-transfers-types"
import { buildPaymentLinkOpenUrl } from "@/lib/payments/payment-link-track"
import { sendTelegramNotification } from "@/lib/telegram"

const SETTINGS_ROW_ID = "default"

async function pingPaymentLinkBot(
  requestId: string,
  stage: "link_sent" | "customer_reported" | "paid" | "cancelled",
): Promise<void> {
  const { syncPaymentLinkTelegramStatus } = await import("@/lib/telegram-payment-link")
  await syncPaymentLinkTelegramStatus(requestId, stage).catch((error: unknown) => {
    console.error("[payment-link] telegram status failed:", error instanceof Error ? error.message : "status failed")
  })
}

function cleanOpt(value: unknown, max = 500): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim().slice(0, max)
  return trimmed.length > 0 ? trimmed : null
}

function toRequisiteDTO(row: ManualTransferRequisiteRow): ManualTransferRequisite {
  return {
    id: row.id,
    method: isBankTransferMethod(row.method) ? row.method : "ach",
    label: row.label,
    market: row.market === "us" || row.market === "eu" ? row.market : "all",
    currency: row.currency,
    isActive: row.isActive,
    isDefault: row.isDefault,
    recipientName: row.recipientName,
    bankName: row.bankName,
    routingNumber: row.routingNumber,
    accountNumber: row.accountNumber,
    accountType: row.accountType,
    swiftBic: row.swiftBic,
    iban: row.iban,
    bankAddress: row.bankAddress,
    zelleEmail: row.zelleEmail,
    zellePhone: row.zellePhone,
    memoTemplate: row.memoTemplate,
    instructions: row.instructions,
    internalNotes: row.internalNotes,
    usageCount: row.usageCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toRequestDTO(row: ManualTransferRequestRow): ManualTransferRequestDTO {
  return {
    id: row.id,
    orderId: row.orderId,
    orderNumber: row.orderNumber,
    market: row.market === "eu" ? "eu" : "us",
    lang: row.lang,
    userId: row.userId,
    customerName: row.customerName,
    customerEmail: row.customerEmail,
    customerPhone: row.customerPhone,
    method: isManualTransferMethod(row.method) ? row.method : "ach",
    amountCents: row.amountCents,
    currency: row.currency,
    status: isManualTransferStatus(row.status) ? row.status : "pending_details",
    customerNote: row.customerNote,
    requisiteId: row.requisiteId,
    requisiteSnapshot: row.requisiteSnapshot ?? null,
    paymentReference: row.paymentReference,
    paymentLinkUrl: row.paymentLinkUrl ?? null,
    paymentLinkOpenUrl:
      row.method === "payment_link" && row.paymentLinkUrl ? buildPaymentLinkOpenUrl(row.id) : null,
    paymentInstructions: row.paymentInstructions,
    detailsSentAt: row.detailsSentAt ? row.detailsSentAt.toISOString() : null,
    detailsSentCount: row.detailsSentCount,
    customerReportedPaidAt: row.customerReportedPaidAt
      ? row.customerReportedPaidAt.toISOString()
      : null,
    paidAt: row.paidAt ? row.paidAt.toISOString() : null,
    adminNotes: row.adminNotes,
    autoConfirm: false,
    history: Array.isArray(row.history) ? row.history : [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

async function quickBooksOrderIds(orderIds: string[]): Promise<Set<string>> {
  if (orderIds.length === 0) return new Set()
  const rows = await db
    .select({ orderId: quickbooksInvoices.orderId, invoiceId: quickbooksInvoices.invoiceId })
    .from(quickbooksInvoices)
    .where(inArray(quickbooksInvoices.orderId, orderIds))
  return new Set(rows.filter((row) => row.invoiceId).map((row) => row.orderId))
}

function withAutoConfirm(dto: ManualTransferRequestDTO, linked: boolean): ManualTransferRequestDTO {
  return linked ? { ...dto, autoConfirm: true } : dto
}

export async function confirmQuickBooksPayment(orderId: string) {
  const [reqRow] = await db
    .select()
    .from(manualTransferRequests)
    .where(eq(manualTransferRequests.orderId, orderId))
    .orderBy(desc(manualTransferRequests.createdAt))
    .limit(1)
  if (!reqRow || reqRow.status === "paid" || reqRow.status === "cancelled") return
  await updateManualTransferRequest({
    requestId: reqRow.id,
    status: "paid",
    syncOrderStatus: true,
    paymentMethod: "QuickBooks",
  })
}

async function syncQuickBooksRequest(row: ManualTransferRequestRow): Promise<ManualTransferRequestRow> {
  if (row.method !== "payment_link" || row.status === "paid" || row.status === "cancelled") return row
  const { syncQuickBooksInvoiceForOrder } = await import("@/lib/quickbooks")
  const paid = await syncQuickBooksInvoiceForOrder(row.orderId).catch(() => false)
  if (!paid) return row
  await confirmQuickBooksPayment(row.orderId)
  const [fresh] = await db
    .select()
    .from(manualTransferRequests)
    .where(eq(manualTransferRequests.id, row.id))
    .limit(1)
  return fresh ?? row
}

// ---------- Settings ----------

export async function getManualTransferSettings(): Promise<ManualTransferSettings> {
  try {
    const [row] = await db
      .select()
      .from(manualTransferSettings)
      .where(eq(manualTransferSettings.id, SETTINGS_ROW_ID))
      .limit(1)
    if (!row) return { ...DEFAULT_MANUAL_TRANSFER_SETTINGS }
    return {
      enabled: row.enabled,
      enabledUs: row.enabledUs,
      enabledEu: row.enabledEu,
      achEnabled: row.achEnabled,
      zelleEnabled: row.zelleEnabled,
      wireEnabled: row.wireEnabled,
      paymentLinkEnabled: row.paymentLinkEnabled,
      checkoutTitle: row.checkoutTitle,
      checkoutNotice: row.checkoutNotice,
    }
  } catch {
    return { ...DEFAULT_MANUAL_TRANSFER_SETTINGS }
  }
}

export async function updateManualTransferSettings(
  next: ManualTransferSettings,
): Promise<ManualTransferSettings> {
  const payload = {
    id: SETTINGS_ROW_ID,
    enabled: Boolean(next.enabled),
    enabledUs: Boolean(next.enabledUs),
    enabledEu: Boolean(next.enabledEu),
    achEnabled: Boolean(next.achEnabled),
    zelleEnabled: Boolean(next.zelleEnabled),
    wireEnabled: Boolean(next.wireEnabled),
    paymentLinkEnabled: Boolean(next.paymentLinkEnabled),
    checkoutTitle: cleanOpt(next.checkoutTitle, 140),
    checkoutNotice: cleanOpt(next.checkoutNotice, 500),
    updatedAt: new Date(),
  }

  await db
    .insert(manualTransferSettings)
    .values(payload)
    .onConflictDoUpdate({
      target: manualTransferSettings.id,
      set: {
        enabled: payload.enabled,
        enabledUs: payload.enabledUs,
        enabledEu: payload.enabledEu,
        achEnabled: payload.achEnabled,
        zelleEnabled: payload.zelleEnabled,
        wireEnabled: payload.wireEnabled,
        paymentLinkEnabled: payload.paymentLinkEnabled,
        checkoutTitle: payload.checkoutTitle,
        checkoutNotice: payload.checkoutNotice,
        updatedAt: payload.updatedAt,
      },
    })

  return {
    enabled: payload.enabled,
    enabledUs: payload.enabledUs,
    enabledEu: payload.enabledEu,
    achEnabled: payload.achEnabled,
    zelleEnabled: payload.zelleEnabled,
    wireEnabled: payload.wireEnabled,
    paymentLinkEnabled: payload.paymentLinkEnabled,
    checkoutTitle: payload.checkoutTitle,
    checkoutNotice: payload.checkoutNotice,
  }
}

// ---------- Requisites CRUD ----------

export async function listManualTransferRequisites(): Promise<ManualTransferRequisite[]> {
  try {
    const rows = await db
      .select()
      .from(manualTransferRequisites)
      .orderBy(
        desc(manualTransferRequisites.isActive),
        desc(manualTransferRequisites.isDefault),
        desc(manualTransferRequisites.createdAt),
      )
    return rows.map(toRequisiteDTO)
  } catch {
    return []
  }
}

export interface UpsertRequisiteInput {
  method: BankTransferMethod
  label: string
  market: "all" | "us" | "eu"
  currency: string
  isActive: boolean
  isDefault: boolean
  recipientName?: string | null
  bankName?: string | null
  routingNumber?: string | null
  accountNumber?: string | null
  accountType?: string | null
  swiftBic?: string | null
  iban?: string | null
  bankAddress?: string | null
  zelleEmail?: string | null
  zellePhone?: string | null
  memoTemplate?: string | null
  instructions?: string | null
  internalNotes?: string | null
}

export async function createManualTransferRequisite(
  input: UpsertRequisiteInput,
): Promise<ManualTransferRequisite> {
  if (!isBankTransferMethod(input.method)) {
    throw new Error("Неверный метод перевода")
  }
  const label = cleanOpt(input.label, 120)
  if (!label) throw new Error("Укажите название реквизита")

  const id = newId("req")
  const now = new Date()

  if (input.isDefault) {
    await db
      .update(manualTransferRequisites)
      .set({ isDefault: false, updatedAt: now })
      .where(eq(manualTransferRequisites.method, input.method))
  }

  const [created] = await db
    .insert(manualTransferRequisites)
    .values({
      id,
      method: input.method,
      label,
      market: input.market === "us" || input.market === "eu" ? input.market : "all",
      currency: cleanOpt(input.currency, 8)?.toUpperCase() || "USD",
      isActive: Boolean(input.isActive),
      isDefault: Boolean(input.isDefault),
      recipientName: cleanOpt(input.recipientName, 160),
      bankName: cleanOpt(input.bankName, 160),
      routingNumber: cleanOpt(input.routingNumber, 64),
      accountNumber: cleanOpt(input.accountNumber, 80),
      accountType: cleanOpt(input.accountType, 60),
      swiftBic: cleanOpt(input.swiftBic, 40),
      iban: cleanOpt(input.iban, 80),
      bankAddress: cleanOpt(input.bankAddress, 260),
      zelleEmail: cleanOpt(input.zelleEmail, 160),
      zellePhone: cleanOpt(input.zellePhone, 60),
      memoTemplate: cleanOpt(input.memoTemplate, 160) || "Order {{orderNumber}}",
      instructions: cleanOpt(input.instructions, 2000),
      internalNotes: cleanOpt(input.internalNotes, 1000),
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    })
    .returning()

  return toRequisiteDTO(created)
}

export async function updateManualTransferRequisite(
  id: string,
  input: UpsertRequisiteInput,
): Promise<ManualTransferRequisite> {
  if (!isBankTransferMethod(input.method)) {
    throw new Error("Неверный метод перевода")
  }
  const label = cleanOpt(input.label, 120)
  if (!label) throw new Error("Укажите название реквизита")

  const now = new Date()
  if (input.isDefault) {
    await db
      .update(manualTransferRequisites)
      .set({ isDefault: false, updatedAt: now })
      .where(eq(manualTransferRequisites.method, input.method))
  }

  const [updated] = await db
    .update(manualTransferRequisites)
    .set({
      method: input.method,
      label,
      market: input.market === "us" || input.market === "eu" ? input.market : "all",
      currency: cleanOpt(input.currency, 8)?.toUpperCase() || "USD",
      isActive: Boolean(input.isActive),
      isDefault: Boolean(input.isDefault),
      recipientName: cleanOpt(input.recipientName, 160),
      bankName: cleanOpt(input.bankName, 160),
      routingNumber: cleanOpt(input.routingNumber, 64),
      accountNumber: cleanOpt(input.accountNumber, 80),
      accountType: cleanOpt(input.accountType, 60),
      swiftBic: cleanOpt(input.swiftBic, 40),
      iban: cleanOpt(input.iban, 80),
      bankAddress: cleanOpt(input.bankAddress, 260),
      zelleEmail: cleanOpt(input.zelleEmail, 160),
      zellePhone: cleanOpt(input.zellePhone, 60),
      memoTemplate: cleanOpt(input.memoTemplate, 160),
      instructions: cleanOpt(input.instructions, 2000),
      internalNotes: cleanOpt(input.internalNotes, 1000),
      updatedAt: now,
    })
    .where(eq(manualTransferRequisites.id, id))
    .returning()

  if (!updated) throw new Error("Реквизит не найден")
  return toRequisiteDTO(updated)
}

export async function deleteManualTransferRequisite(id: string): Promise<void> {
  await db.delete(manualTransferRequisites).where(eq(manualTransferRequisites.id, id))
}

// ---------- Requests Queries ----------

export async function getPendingManualTransferCount(): Promise<number> {
  try {
    const [row] = await db
      .select({ n: count() })
      .from(manualTransferRequests)
      .where(
        inArray(manualTransferRequests.status, ["pending_details", "awaiting_verification"]),
      )
    return row?.n ?? 0
  } catch {
    return 0
  }
}

export async function listManualTransferRequests(): Promise<ManualTransferRequestDTO[]> {
  try {
    const rows = await db
      .select()
      .from(manualTransferRequests)
      .orderBy(desc(manualTransferRequests.createdAt))
      .limit(200)

    if (rows.length === 0) return []
    const orderIds = rows.map((r) => r.orderId)
    const [orderRows, itemRows] = await Promise.all([
      db.select().from(orders).where(inArray(orders.id, orderIds)),
      db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
    ])
    const orderMap = new Map(orderRows.map((o) => [o.id, o]))

    return rows.map((row) => {
      const dto = toRequestDTO(row)
      const ord = orderMap.get(row.orderId)
      if (ord) {
        dto.orderStatus = ord.status
        dto.shippingSummary = [
          ord.shippingAddress1,
          [ord.shippingPostalCode, ord.shippingCity].filter(Boolean).join(" "),
          ord.shippingRegion,
          ord.shippingCountry,
        ]
          .filter(Boolean)
          .join(", ")
      }
      dto.items = itemRows
        .filter((i) => i.orderId === row.orderId)
        .map((i) => ({
          id: i.id,
          productName: i.productName,
          brandName: i.brandName,
          quantity: i.quantity,
          lineTotalCents: i.lineTotalCents,
        }))
      return dto
    })
  } catch {
    return []
  }
}

export async function getManualTransferRequestByOrderId(
  orderId: string,
): Promise<ManualTransferRequestDTO | null> {
  try {
    const [row] = await db
      .select()
      .from(manualTransferRequests)
      .where(eq(manualTransferRequests.orderId, orderId))
      .orderBy(desc(manualTransferRequests.createdAt))
      .limit(1)
    if (!row) return null
    const current = await syncQuickBooksRequest(row)
    const linked = (await quickBooksOrderIds([current.orderId])).has(current.orderId)
    return withAutoConfirm(toRequestDTO(current), linked)
  } catch {
    return null
  }
}

export async function getManualTransferRequestByOrderNumber(
  orderNumber: string,
): Promise<ManualTransferRequestDTO | null> {
  const normalized = orderNumber.trim().toUpperCase()
  if (!normalized || normalized.length > 40) return null
  try {
    const [row] = await db
      .select()
      .from(manualTransferRequests)
      .where(eq(manualTransferRequests.orderNumber, normalized))
      .orderBy(desc(manualTransferRequests.createdAt))
      .limit(1)
    if (!row) return null
    const current = await syncQuickBooksRequest(row)
    const linked = (await quickBooksOrderIds([current.orderId])).has(current.orderId)
    return withAutoConfirm(toRequestDTO(current), linked)
  } catch {
    return null
  }
}

export async function getManualTransferRequestsForOrderIds(
  orderIds: string[],
): Promise<Record<string, ManualTransferRequestDTO>> {
  if (orderIds.length === 0) return {}
  try {
    const rows = await db
      .select()
      .from(manualTransferRequests)
      .where(inArray(manualTransferRequests.orderId, orderIds))
      .orderBy(desc(manualTransferRequests.createdAt))
    const map: Record<string, ManualTransferRequestDTO> = {}
    const currentRows: ManualTransferRequestRow[] = []
    for (const row of rows) {
      if (currentRows.some((item) => item.orderId === row.orderId)) continue
      currentRows.push(await syncQuickBooksRequest(row))
    }
    const linked = await quickBooksOrderIds(currentRows.map((row) => row.orderId))
    for (const row of currentRows) {
      map[row.orderId] = withAutoConfirm(toRequestDTO(row), linked.has(row.orderId))
    }
    return map
  } catch {
    return {}
  }
}

// ---------- Request Creation (from Checkout) ----------

export async function createManualTransferRequest(input: {
  orderId: string
  orderNumber: string
  market: "us" | "eu"
  lang: string
  userId: string | null
  customerName: string
  customerEmail: string
  customerPhone: string | null
  method: ManualTransferMethod
  amountCents: number
  currency: string
  customerNote?: string | null
}): Promise<ManualTransferRequestDTO> {
  const now = new Date()
  const id = newId("mtr")
  const initialHistory: ManualTransferHistoryEvent[] = [
    {
      at: now.toISOString(),
      type: "created",
      summary: `Заявка создана в чекауте (${MANUAL_METHOD_ADMIN_LABELS[input.method]})`,
    },
  ]

  const [row] = await db
    .insert(manualTransferRequests)
    .values({
      id,
      orderId: input.orderId,
      orderNumber: input.orderNumber,
      market: input.market,
      lang: input.lang,
      userId: input.userId,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      customerPhone: input.customerPhone,
      method: input.method,
      amountCents: input.amountCents,
      currency: input.currency,
      status: "pending_details",
      customerNote: cleanOpt(input.customerNote, 500),
      paymentReference: input.orderNumber,
      history: initialHistory,
      createdAt: now,
      updatedAt: now,
    })
    .returning()

  return toRequestDTO(row)
}

function preservedTransferStatus(status: string): ManualTransferStatus {
  if (status === "paid" || status === "awaiting_verification" || status === "cancelled") return status
  return "details_sent"
}

function resolveMemoTemplate(template: string | null | undefined, orderNumber: string): string {
  if (!template?.trim()) return orderNumber
  return template.replace(/\{\{\s*orderNumber\s*\}\}/gi, orderNumber)
}

export async function issueDefaultBankRequisites(
  requestId: string,
): Promise<{ ok: true; emailSent: boolean } | { ok: false; error: string }> {
  const [reqRow] = await db
    .select()
    .from(manualTransferRequests)
    .where(eq(manualTransferRequests.id, requestId))
    .limit(1)
  if (!reqRow) return { ok: false, error: "Заявка не найдена" }
  if (!isBankTransferMethod(reqRow.method)) {
    return { ok: false, error: "Payment Link отправляется вручную" }
  }

  const rows = await db
    .select()
    .from(manualTransferRequisites)
    .where(eq(manualTransferRequisites.method, reqRow.method))
    .orderBy(desc(manualTransferRequisites.isDefault), desc(manualTransferRequisites.updatedAt))
  const active = rows.filter(
    (row) => row.isActive && (row.market === "all" || row.market === reqRow.market),
  )
  const requisite = active.find((row) => row.isDefault) ?? active[0]
  if (!requisite) {
    return { ok: false, error: `Нет активного реквизита для ${reqRow.method}` }
  }

  return sendManualTransferDetails({
    requestId,
    requisiteId: requisite.id,
    paymentReference: resolveMemoTemplate(requisite.memoTemplate, reqRow.orderNumber),
    paymentInstructions: requisite.instructions,
  })
}

// ---------- Send Requisites to Customer (Email + Account) ----------

export async function sendManualTransferDetails(input: {
  requestId: string
  requisiteId: string
  paymentReference: string
  paymentInstructions?: string | null
  adminNotes?: string | null
}): Promise<{ ok: true; emailSent: boolean; request: ManualTransferRequestDTO } | { ok: false; error: string }> {
  const [reqRow] = await db
    .select()
    .from(manualTransferRequests)
    .where(eq(manualTransferRequests.id, input.requestId))
    .limit(1)
  if (!reqRow) return { ok: false, error: "Заявка не найдена" }

  const [requisiteRow] = await db
    .select()
    .from(manualTransferRequisites)
    .where(eq(manualTransferRequisites.id, input.requisiteId))
    .limit(1)
  if (!requisiteRow) return { ok: false, error: "Выбранный реквизит не найден" }

  const reference = cleanOpt(input.paymentReference, 160) || reqRow.orderNumber
  const instructions = cleanOpt(input.paymentInstructions, 3000)
  const adminNotes =
    input.adminNotes !== undefined ? cleanOpt(input.adminNotes, 2000) : reqRow.adminNotes

  const method: ManualTransferMethod = isManualTransferMethod(requisiteRow.method)
    ? requisiteRow.method
    : isManualTransferMethod(reqRow.method)
      ? reqRow.method
      : "ach"

  const snapshot: ManualRequisiteSnapshot = {
    requisiteId: requisiteRow.id,
    method,
    label: requisiteRow.label,
    currency: requisiteRow.currency,
    recipientName: requisiteRow.recipientName,
    bankName: requisiteRow.bankName,
    routingNumber: requisiteRow.routingNumber,
    accountNumber: requisiteRow.accountNumber,
    accountType: requisiteRow.accountType,
    swiftBic: requisiteRow.swiftBic,
    iban: requisiteRow.iban,
    bankAddress: requisiteRow.bankAddress,
    zelleEmail: requisiteRow.zelleEmail,
    zellePhone: requisiteRow.zellePhone,
  }

  const now = new Date()
  const nextStatus = preservedTransferStatus(reqRow.status)
  const isResend = reqRow.detailsSentCount > 0
  const nextCount = reqRow.detailsSentCount + 1
  const prevHistory = Array.isArray(reqRow.history) ? reqRow.history : []
  const historyEvent: ManualTransferHistoryEvent = {
    at: now.toISOString(),
    type: isResend ? "details_resent" : "details_sent",
    summary: isResend
      ? `Реквизиты отправлены повторно (${requisiteRow.label}, комментарий: ${reference})`
      : `Реквизиты отправлены клиенту (${requisiteRow.label}, комментарий: ${reference})`,
  }

  const [updated] = await db
    .update(manualTransferRequests)
    .set({
      method,
      requisiteId: requisiteRow.id,
      requisiteSnapshot: snapshot,
      paymentReference: reference,
      paymentInstructions: instructions,
      status: nextStatus,
      detailsSentAt: now,
      detailsSentCount: nextCount,
      adminNotes,
      history: [...prevHistory, historyEvent],
      updatedAt: now,
    })
    .where(eq(manualTransferRequests.id, reqRow.id))
    .returning()

  await db
    .update(manualTransferRequisites)
    .set({
      usageCount: sql`${manualTransferRequisites.usageCount} + 1`,
      updatedAt: now,
    })
    .where(eq(manualTransferRequisites.id, requisiteRow.id))

  // Build branded email in customer's storefront locale
  const store = emailStore(reqRow.market, reqRow.lang)
  const meta = localeMeta(store)
  const c = emailCopy(store)
  const t = getManualTransferCopy(meta.content)
  const amountFormatted = formatPrice(
    reqRow.amountCents,
    reqRow.market as Market,
    meta.intlLocale,
  )
  const methodTitle = t.methods[method].title
  const fields = formatRequisiteFieldsForDisplay(snapshot).map((f) => ({
    label: f.label,
    value: f.value,
  }))
  const base = `${COMPANY.url.replace(/\/$/, "")}/${store.market}/${store.lang}`
  const ctaHref = reqRow.userId
    ? `${base}/account`
    : `${base}/order/${encodeURIComponent(reqRow.orderNumber)}`

  const invoiceAttachment = await tryInvoiceAttachmentForOrder(
    reqRow.orderId,
    {
      method,
      status: nextStatus,
      reference,
      instructions,
      paymentLinkUrl: null,
      fields,
    },
    {
      name: reqRow.customerName,
      email: reqRow.customerEmail,
      phone: reqRow.customerPhone,
    },
  )
  if (!invoiceAttachment) {
    console.error("[invoice] requisites email has no PDF:", reqRow.orderNumber)
  }
  const emailSent = await sendMail({
    to: reqRow.customerEmail,
    template: "order",
    store,
    subject: `${methodTitle} — ${reqRow.orderNumber} · ${COMPANY.tradingName}`,
    paragraphs: [
      `${reqRow.customerName}, ${t.sentBoxBody}`,
      t.viewDetailsInAccount,
      ...(invoiceAttachment ? [invoiceEmailNote(store.lang)] : []),
    ],
    attachments: invoiceAttachment ? [invoiceAttachment] : undefined,
    details: {
      orderNumber: reqRow.orderNumber,
      bankTransfer: {
        methodLabel: methodTitle,
        amountFormatted,
        reference,
        fields,
        instructions,
        amountTitle: t.amountLabel,
        referenceTitle: t.referenceLabel,
        noteTitle: t.instructionsLabel,
      },
    },
    cta: {
      label: reqRow.userId ? c.account : c.view,
      href: ctaHref,
    },
    signoff: c.footer,
    copyStoreInbox: true,
  })

  return { ok: true, emailSent, request: toRequestDTO(updated) }
}

export async function sendPaymentLink(input: {
  requestId: string
  paymentLinkUrl: string
  paymentInstructions?: string | null
  adminNotes?: string | null
}): Promise<{ ok: true; emailSent: boolean; request: ManualTransferRequestDTO } | { ok: false; error: string }> {
  const paymentLinkUrl = parsePaymentLinkUrl(input.paymentLinkUrl)
  if (!paymentLinkUrl) {
    return { ok: false, error: "Укажите корректную HTTPS-ссылку на оплату" }
  }

  const [reqRow] = await db
    .select()
    .from(manualTransferRequests)
    .where(eq(manualTransferRequests.id, input.requestId))
    .limit(1)
  if (!reqRow) return { ok: false, error: "Заявка не найдена" }

  const instructions = cleanOpt(input.paymentInstructions, 3000)
  const adminNotes =
    input.adminNotes !== undefined ? cleanOpt(input.adminNotes, 2000) : reqRow.adminNotes
  const now = new Date()
  const isResend = reqRow.detailsSentCount > 0
  const prevHistory = Array.isArray(reqRow.history) ? reqRow.history : []
  const historyEvent: ManualTransferHistoryEvent = {
    at: now.toISOString(),
    type: isResend ? "details_resent" : "details_sent",
    summary: isResend
      ? "Payment Link отправлен повторно на email и в личный кабинет"
      : "Payment Link отправлен клиенту на email и в личный кабинет",
  }

  const [updated] = await db
    .update(manualTransferRequests)
    .set({
      method: "payment_link",
      paymentLinkUrl,
      paymentInstructions: instructions,
      status: reqRow.status === "paid" ? "paid" : "details_sent",
      detailsSentAt: now,
      detailsSentCount: reqRow.detailsSentCount + 1,
      adminNotes,
      history: [...prevHistory, historyEvent],
      updatedAt: now,
    })
    .where(eq(manualTransferRequests.id, reqRow.id))
    .returning()

  const store = emailStore(reqRow.market, reqRow.lang)
  const meta = localeMeta(store)
  const t = getManualTransferCopy(meta.content)
  const payCopy = paymentLinkCustomerCopy(store.lang)
  const autoNotice =
    "After you pay, QuickBooks confirms the payment automatically. You do not need to press “I paid”."
  const notice = reqRow.adminNotes?.includes("QuickBooks") ? autoNotice : payCopy.payNotice
  const amountFormatted = formatPrice(reqRow.amountCents, reqRow.market as Market, meta.intlLocale)
  const methodTitle = t.methods.payment_link.title
  const openUrl = buildPaymentLinkOpenUrl(reqRow.id) ?? paymentLinkUrl
  const base = `${COMPANY.url.replace(/\/$/, "")}/${store.market}/${store.lang}`
  const accountHref = reqRow.userId
    ? `${base}/account`
    : `${base}/order/${encodeURIComponent(reqRow.orderNumber)}`

  const invoiceAttachment = await tryInvoiceAttachmentForOrder(
    reqRow.orderId,
    {
      method: "payment_link",
      status: reqRow.status === "paid" ? "paid" : "details_sent",
      reference: reqRow.orderNumber,
      paymentLinkUrl: openUrl,
      instructions: [instructions, notice].filter(Boolean).join("\n\n"),
      fields: [{ label: t.paymentLinkLabel, value: openUrl }],
    },
    {
      name: reqRow.customerName,
      email: reqRow.customerEmail,
      phone: reqRow.customerPhone,
    },
  )
  const emailSent = await sendMail({
    to: reqRow.customerEmail,
    template: "order",
    store,
    subject: `${methodTitle} — ${reqRow.orderNumber} · ${COMPANY.tradingName}`,
    paragraphs: [
      `${reqRow.customerName}, your payment link for order ${reqRow.orderNumber} is ready.`,
      notice,
      t.viewDetailsInAccount,
      ...(invoiceAttachment ? [invoiceEmailNote(store.lang)] : []),
    ],
    attachments: invoiceAttachment ? [invoiceAttachment] : undefined,
    details: {
      orderNumber: reqRow.orderNumber,
      bankTransfer: {
        methodLabel: methodTitle,
        amountFormatted,
        reference: reqRow.orderNumber,
        fields: [{ label: t.paymentLinkLabel, value: openUrl }],
        instructions,
        amountTitle: t.amountLabel,
        referenceTitle: "Order",
        noteTitle: t.instructionsLabel,
      },
    },
    cta: { label: t.payNowCta, href: openUrl },
    signoff: `${t.viewDetailsInAccount} ${accountHref}`,
    copyStoreInbox: true,
  })

  await pingPaymentLinkBot(reqRow.id, "link_sent")
  return { ok: true, emailSent, request: toRequestDTO(updated) }
}

// ---------- Update Request Status / Notes ----------

export async function updateManualTransferRequest(input: {
  requestId: string
  status?: ManualTransferStatus
  adminNotes?: string | null
  syncOrderStatus?: boolean
  paymentMethod?: string
}): Promise<{ ok: true; request: ManualTransferRequestDTO } | { ok: false; error: string }> {
  const [reqRow] = await db
    .select()
    .from(manualTransferRequests)
    .where(eq(manualTransferRequests.id, input.requestId))
    .limit(1)
  if (!reqRow) return { ok: false, error: "Заявка не найдена" }

  const now = new Date()
  const prevHistory = Array.isArray(reqRow.history) ? reqRow.history : []
  const newEvents: ManualTransferHistoryEvent[] = []

  const nextStatus: ManualTransferStatus =
    input.status && isManualTransferStatus(input.status)
      ? input.status
      : isManualTransferStatus(reqRow.status)
        ? reqRow.status
        : "pending_details"

  if (input.status && input.status !== reqRow.status) {
    newEvents.push({
      at: now.toISOString(),
      type: "status_changed",
      summary: `Статус изменён: ${MANUAL_STATUS_ADMIN_LABELS[nextStatus]}`,
    })
  }

  const nextAdminNotes =
    input.adminNotes !== undefined ? cleanOpt(input.adminNotes, 2000) : reqRow.adminNotes
  if (input.adminNotes !== undefined && nextAdminNotes !== reqRow.adminNotes) {
    newEvents.push({
      at: now.toISOString(),
      type: "note_updated",
      summary: "Обновлена внутренняя заметка администратора",
    })
  }

  const [updated] = await db
    .update(manualTransferRequests)
    .set({
      status: nextStatus,
      paidAt: nextStatus === "paid" ? reqRow.paidAt ?? now : reqRow.paidAt,
      adminNotes: nextAdminNotes,
      history: [...prevHistory, ...newEvents],
      updatedAt: now,
    })
    .where(eq(manualTransferRequests.id, reqRow.id))
    .returning()

  if (input.syncOrderStatus) {
    if (nextStatus === "paid") {
      const methodLabel =
        MANUAL_METHOD_ADMIN_LABELS[
          isManualTransferMethod(reqRow.method) ? reqRow.method : "ach"
        ]
      await confirmOrderPayment({
        orderId: reqRow.orderId,
        paymentMethod: input.paymentMethod ?? `${methodLabel} (подтверждено в админке)`,
      })
    } else if (nextStatus === "cancelled") {
      await db
        .update(orders)
        .set({ status: "cancelled", updatedAt: now })
        .where(eq(orders.id, reqRow.orderId))
    }
  }

  if (reqRow.method === "payment_link" && (nextStatus === "paid" || nextStatus === "cancelled")) {
    await pingPaymentLinkBot(reqRow.id, nextStatus)
  }

  return { ok: true, request: toRequestDTO(updated) }
}

// ---------- Customer reports transfer sent ----------

export async function markManualTransferReportedByCustomer(input: {
  orderNumber: string
  customerNote?: string | null
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const normalized = input.orderNumber.trim().toUpperCase()
  const [reqRow] = await db
    .select()
    .from(manualTransferRequests)
    .where(
      and(
        eq(manualTransferRequests.orderNumber, normalized),
        eq(manualTransferRequests.status, "details_sent"),
      ),
    )
    .limit(1)

  if (!reqRow) {
    return { ok: false, error: "Transfer request is not awaiting confirmation" }
  }
  if ((await quickBooksOrderIds([reqRow.orderId])).has(reqRow.orderId)) {
    return { ok: false, error: "This payment is confirmed automatically" }
  }

  const now = new Date()
  const note = cleanOpt(input.customerNote, 400)
  const prevHistory = Array.isArray(reqRow.history) ? reqRow.history : []
  const nextHistory: ManualTransferHistoryEvent[] = [
    ...prevHistory,
    {
      at: now.toISOString(),
      type: "customer_reported",
      summary: note
        ? reqRow.method === "payment_link"
          ? `Клиент нажал «Я оплатил»: «${note}»`
          : `Клиент сообщил об отправке перевода: «${note}»`
        : reqRow.method === "payment_link"
          ? "Клиент нажал «Я оплатил»"
          : "Клиент нажал «Я отправил перевод»",
    },
  ]

  await db
    .update(manualTransferRequests)
    .set({
      status: "awaiting_verification",
      customerReportedPaidAt: now,
      customerNote: note ?? reqRow.customerNote,
      history: nextHistory,
      updatedAt: now,
    })
    .where(eq(manualTransferRequests.id, reqRow.id))

  const methodLabel =
    MANUAL_METHOD_ADMIN_LABELS[
      isManualTransferMethod(reqRow.method) ? reqRow.method : "ach"
    ]
  const amountFormatted = formatPrice(
    reqRow.amountCents,
    (reqRow.market === "eu" ? "eu" : "us") as Market,
    reqRow.market === "eu" ? "de-DE" : "en-US",
  )

  await Promise.all([
    sendStoreInboxMail({
      customerName: reqRow.customerName,
      customerEmail: reqRow.customerEmail,
      subject: `${reqRow.method === "payment_link" ? "[Я оплатил]" : "[Перевод отправлен]"} ${reqRow.orderNumber} · ${methodLabel} · ${amountFormatted}`,
      paragraphs: [
        reqRow.method === "payment_link"
          ? `Покупатель ${reqRow.customerName} (${reqRow.customerEmail}) нажал «Я оплатил» по заказу ${reqRow.orderNumber}. Это не подтверждение Stripe — проверьте оплату и подтвердите в Telegram или админке.`
          : `Покупатель ${reqRow.customerName} (${reqRow.customerEmail}) сообщил, что отправил перевод по заказу ${reqRow.orderNumber}.`,
        `Метод: ${methodLabel}`,
        `Сумма: ${amountFormatted}`,
        ...(reqRow.paymentReference ? [`Комментарий к переводу: ${reqRow.paymentReference}`] : []),
        ...(note ? [`Сообщение клиента: ${note}`] : []),
      ],
      cta: { label: "Проверить в разделе «Переводы»", href: `${COMPANY.url}/admin/transfers` },
    }),
    reqRow.method === "payment_link"
      ? pingPaymentLinkBot(reqRow.id, "customer_reported")
      : Promise.resolve(),
    sendTelegramNotification(
      [
        reqRow.method === "payment_link"
          ? `💳 <b>Покупатель нажал «Я оплатил»</b>`
          : `💸 <b>Клиент сообщил об отправке перевода</b>`,
        `Заказ: <code>${reqRow.orderNumber}</code>`,
        `Метод: ${methodLabel}`,
        `Сумма: <b>${amountFormatted}</b>`,
        `Клиент: ${reqRow.customerName} (${reqRow.customerEmail})`,
        ...(reqRow.paymentReference ? [`Комментарий: <code>${reqRow.paymentReference}</code>`] : []),
        ...(note ? [`Заметка: ${note}`] : []),
      ].join("\n"),
    ),
  ])

  return { ok: true }
}
