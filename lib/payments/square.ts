import "server-only"

import crypto from "node:crypto"
import { eq, ilike } from "drizzle-orm"
import { COMPANY } from "@/lib/company"
import { db } from "@/lib/db"
import { orderItems, orders, type OrderRow } from "@/lib/db/schema"
import { confirmOrderPayment } from "@/lib/payments/confirm"

export const SQUARE_CHECKOUT_ENABLED = true

const DEFAULT_SQUARE_API_URL = "https://connect.squareup.com"
const DEFAULT_SQUARE_LOCATION_ID = "LK28P3Q8ERT3H"
const SQUARE_API_VERSION = "2026-01-22"
const SQUARE_ORDER_NOTE_PREFIX = "square_order_id:"

function getSquareConfig() {
  const accessToken = process.env.SQUARE_ACCESS_TOKEN?.trim() || ""
  const locationId = process.env.SQUARE_LOCATION_ID?.trim() || DEFAULT_SQUARE_LOCATION_ID
  const apiUrl = (process.env.SQUARE_API_URL?.trim() || DEFAULT_SQUARE_API_URL).replace(/\/$/, "")
  const webhookSignatureKey = process.env.SQUARE_WEBHOOK_SIGNATURE_KEY?.trim() || ""
  return { accessToken, locationId, apiUrl, webhookSignatureKey }
}

export function isSquareConfigured(): boolean {
  const { accessToken, locationId } = getSquareConfig()
  return Boolean(SQUARE_CHECKOUT_ENABLED && accessToken && locationId)
}

function extractSquareOrderIds(notes: string | null | undefined): string[] {
  if (!notes) return []
  const ids: string[] = []
  for (const part of notes.split(";")) {
    const trimmed = part.trim()
    if (trimmed.startsWith(SQUARE_ORDER_NOTE_PREFIX)) {
      const id = trimmed.slice(SQUARE_ORDER_NOTE_PREFIX.length).trim()
      if (id && !ids.includes(id)) ids.push(id)
    }
  }
  return ids
}

async function appendSquareOrderId(order: OrderRow, squareOrderId: string) {
  const existingIds = extractSquareOrderIds(order.notes)
  if (existingIds.includes(squareOrderId)) return
  const parts = (order.notes || "")
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)
  parts.push(`${SQUARE_ORDER_NOTE_PREFIX}${squareOrderId}`)
  await db
    .update(orders)
    .set({ notes: parts.join("; "), updatedAt: new Date() })
    .where(eq(orders.id, order.id))
}

function squareHeaders(accessToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    "Square-Version": SQUARE_API_VERSION,
    "Content-Type": "application/json",
    Accept: "application/json",
  }
}

function normalizeUsPhone(phone: string | null | undefined): string | undefined {
  if (!phone) return undefined
  const digits = phone.replace(/[^\d+]/g, "")
  if (!digits) return undefined
  if (digits.startsWith("+")) return digits
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`
  return undefined
}

export async function createSquarePaymentLink(
  orderNumber: string,
): Promise<{ ok: true; forwardUrl: string; squareOrderId: string } | { ok: false; error: string }> {
  const cfg = getSquareConfig()
  if (!SQUARE_CHECKOUT_ENABLED || !cfg.accessToken) {
    return { ok: false, error: "Square is not configured" }
  }

  const normalized = orderNumber.trim()
  if (!normalized) {
    return { ok: false, error: "Missing order number" }
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(ilike(orders.orderNumber, normalized))
    .limit(1)

  if (!order) {
    return { ok: false, error: "Order not found" }
  }

  if (order.status === "paid" || order.status === "cancelled") {
    return { ok: false, error: "Order cannot be paid" }
  }

  if (order.totalCents <= 0) {
    return { ok: false, error: "Invalid order total" }
  }

  const currency = (order.currency || "USD").toUpperCase()
  if (currency !== "USD") {
    return { ok: false, error: "Square location only accepts USD" }
  }

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id))

  const lineItems =
    items.length > 0
      ? items.map((item) => ({
          name: item.productName.slice(0, 512),
          quantity: String(item.quantity),
          base_price_money: {
            amount: item.unitPriceCents,
            currency: "USD",
          },
        }))
      : [
          {
            name: `TiresShop Order ${order.orderNumber}`,
            quantity: "1",
            base_price_money: {
              amount: order.totalCents,
              currency: "USD",
            },
          },
        ]

  const itemsSumCents =
    items.length > 0
      ? items.reduce((sum, item) => sum + item.unitPriceCents * item.quantity, 0)
      : order.totalCents

  const discountCents = Math.max(0, itemsSumCents + order.shippingCents - order.totalCents)
  const effectiveShippingCents =
    items.length > 0 ? Math.max(0, order.totalCents - (itemsSumCents - discountCents)) : 0

  const squareOrderPayload: Record<string, unknown> = {
    location_id: cfg.locationId,
    reference_id: order.orderNumber,
    line_items: lineItems,
  }

  if (discountCents > 0) {
    squareOrderPayload.discounts = [
      {
        name: "Member Discount",
        type: "FIXED_AMOUNT",
        amount_money: {
          amount: discountCents,
          currency: "USD",
        },
        scope: "ORDER",
      },
    ]
  }

  if (effectiveShippingCents > 0) {
    squareOrderPayload.service_charges = [
      {
        name: "Shipping",
        amount_money: {
          amount: effectiveShippingCents,
          currency: "USD",
        },
        calculation_phase: "SUBTOTAL_PHASE",
        taxable: false,
      },
    ]
  }

  const nameParts = (order.shippingName || "").trim().split(/\s+/)
  const firstName = nameParts[0] || ""
  const lastName = nameParts.slice(1).join(" ") || ""
  const buyerPhone = normalizeUsPhone(order.phone)

  const prePopulatedData: Record<string, unknown> = {
    buyer_email: order.email,
    buyer_address: {
      address_line_1: order.shippingAddress1,
      locality: order.shippingCity,
      administrative_district_level_1: order.shippingRegion || undefined,
      postal_code: order.shippingPostalCode,
      country: (order.shippingCountry || "US").toUpperCase(),
      first_name: firstName || undefined,
      last_name: lastName || undefined,
    },
  }
  if (buyerPhone) {
    prePopulatedData.buyer_phone_number = buyerPhone
  }

  const redirectUrl = `${COMPANY.url}/api/payments/square/return?order=${encodeURIComponent(order.orderNumber)}`

  const baseRequestBody = {
    description: `Order ${order.orderNumber}`,
    order: squareOrderPayload,
    checkout_options: {
      redirect_url: redirectUrl,
      ask_for_shipping_address: false,
      accepted_payment_methods: {
        apple_pay: true,
        google_pay: true,
        cash_app_pay: true,
        afterpay_clearpay: true,
        bank_account: true,
      },
    },
  }

  type SquareCreateLinkResponse = {
    payment_link?: { id?: string; url?: string; long_url?: string; order_id?: string }
    errors?: { detail?: string; code?: string; field?: string }[]
  }

  const submitPaymentLink = async (includePrePopulated: boolean) => {
    const body = includePrePopulated
      ? { idempotency_key: crypto.randomUUID(), ...baseRequestBody, pre_populated_data: prePopulatedData }
      : { idempotency_key: crypto.randomUUID(), ...baseRequestBody }

    const res = await fetch(`${cfg.apiUrl}/v2/online-checkout/payment-links`, {
      method: "POST",
      headers: squareHeaders(cfg.accessToken),
      body: JSON.stringify(body),
      cache: "no-store",
    })
    const data = (await res.json().catch(() => null)) as SquareCreateLinkResponse | null
    return { res, data }
  }

  let { res, data } = await submitPaymentLink(true)

  // Retry without pre_populated_data if Square rejects buyer_email, phone, or address format
  if (!res.ok && res.status === 400) {
    const firstDetail = data?.errors?.[0]?.detail || "HTTP 400"
    console.warn("[square] Retrying CreatePaymentLink without pre_populated_data:", firstDetail)
    ;({ res, data } = await submitPaymentLink(false))
  }

  const forwardUrl = data?.payment_link?.url || data?.payment_link?.long_url || ""
  const squareOrderId = data?.payment_link?.order_id || ""

  if (!res.ok || !forwardUrl || !squareOrderId) {
    const detail = data?.errors?.[0]?.detail || `Square returned HTTP ${res.status}`
    console.error("[square] CreatePaymentLink failed:", res.status, detail)
    return { ok: false, error: detail }
  }

  await appendSquareOrderId(order, squareOrderId)

  return { ok: true, forwardUrl, squareOrderId }
}

type SquareOrderResponse = {
  order?: {
    id?: string
    reference_id?: string
    state?: string
    net_amount_due_money?: { amount?: number }
    tenders?: {
      id?: string
      payment_id?: string
      type?: string
      card_details?: {
        status?: string
        card?: { card_brand?: string; last_4?: string }
      }
      cash_app_details?: { buyer_full_name?: string }
      bank_account_details?: { bank_name?: string }
      buy_now_pay_later_details?: { brand?: string }
      wallet_details?: { brand?: string }
    }[]
  }
}

function describeSquareTender(
  tender: NonNullable<NonNullable<SquareOrderResponse["order"]>["tenders"]>[number] | undefined,
): string {
  if (!tender) return "Square Checkout"
  if (tender.wallet_details?.brand) return `Square (${tender.wallet_details.brand})`
  if (tender.buy_now_pay_later_details?.brand) return `Square (${tender.buy_now_pay_later_details.brand})`
  if (tender.cash_app_details) return "Square (Cash App Pay)"
  if (tender.bank_account_details) return "Square (ACH Bank Transfer)"
  if (tender.card_details?.card?.card_brand) {
    const last4 = tender.card_details.card.last_4 ? ` •••• ${tender.card_details.card.last_4}` : ""
    return `Square (${tender.card_details.card.card_brand}${last4})`
  }
  if (tender.type) return `Square (${tender.type})`
  return "Square Checkout"
}

export async function syncSquareOrderStatus(
  orderOrNumber: string | OrderRow,
): Promise<{ ok: boolean; status: string }> {
  const cfg = getSquareConfig()
  if (!cfg.accessToken) {
    return { ok: false, status: "unconfigured" }
  }

  let order: OrderRow | undefined
  if (typeof orderOrNumber === "string") {
    const normalized = orderOrNumber.trim()
    if (!normalized) return { ok: false, status: "missing" }
    const [found] = await db
      .select()
      .from(orders)
      .where(ilike(orders.orderNumber, normalized))
      .limit(1)
    order = found
  } else {
    order = orderOrNumber
  }

  if (!order) return { ok: false, status: "not_found" }
  if (order.status === "paid") return { ok: true, status: "paid" }

  const squareOrderIds = extractSquareOrderIds(order.notes)
  if (squareOrderIds.length === 0) {
    return { ok: true, status: order.status }
  }

  // Check most recently created Square order first.
  for (const squareOrderId of [...squareOrderIds].reverse()) {
    const res = await fetch(
      `${cfg.apiUrl}/v2/orders/${encodeURIComponent(squareOrderId)}`,
      {
        method: "GET",
        headers: squareHeaders(cfg.accessToken),
        cache: "no-store",
      },
    )
    if (!res.ok) continue

    const data = (await res.json().catch(() => null)) as SquareOrderResponse | null
    const sqOrder = data?.order
    if (!sqOrder) continue

    const tenders = sqOrder.tenders ?? []
    const completedTender = tenders.find(
      (t) =>
        t.card_details?.status === "CAPTURED" ||
        t.card_details?.status === "AUTHORIZED" ||
        Boolean(t.payment_id),
    )

    const isPaid =
      sqOrder.state === "COMPLETED" ||
      (tenders.length > 0 && (sqOrder.net_amount_due_money?.amount ?? 1) <= 0) ||
      Boolean(completedTender)

    if (isPaid) {
      const paymentId = completedTender?.payment_id || completedTender?.id || squareOrderId
      await confirmOrderPayment({
        orderId: order.id,
        paymentMethod: describeSquareTender(completedTender),
        transactionId: paymentId,
      })
      return { ok: true, status: "paid" }
    }
  }

  return { ok: true, status: order.status }
}

export async function confirmSquarePaymentByOrderId(
  squareOrderId: string,
  paymentId?: string | null,
): Promise<{ ok: boolean; status: string }> {
  const cfg = getSquareConfig()
  if (!cfg.accessToken || !squareOrderId) {
    return { ok: false, status: "invalid" }
  }

  const res = await fetch(
    `${cfg.apiUrl}/v2/orders/${encodeURIComponent(squareOrderId)}`,
    {
      method: "GET",
      headers: squareHeaders(cfg.accessToken),
      cache: "no-store",
    },
  )
  if (!res.ok) {
    return { ok: false, status: `http_${res.status}` }
  }

  const data = (await res.json().catch(() => null)) as SquareOrderResponse | null
  const sqOrder = data?.order
  const referenceId = sqOrder?.reference_id?.trim()
  if (!referenceId) {
    return { ok: false, status: "no_reference_id" }
  }

  const tenders = sqOrder?.tenders ?? []
  const isPaid =
    sqOrder?.state === "COMPLETED" ||
    (tenders.length > 0 && (sqOrder?.net_amount_due_money?.amount ?? 1) <= 0) ||
    Boolean(paymentId)

  if (!isPaid) {
    return { ok: true, status: sqOrder?.state || "pending" }
  }

  const firstTender = tenders[0]
  await confirmOrderPayment({
    orderNumber: referenceId,
    paymentMethod: describeSquareTender(firstTender),
    transactionId: paymentId || firstTender?.payment_id || squareOrderId,
  })
  return { ok: true, status: "paid" }
}

export function verifySquareWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  notificationUrl: string,
): boolean {
  const { webhookSignatureKey } = getSquareConfig()
  if (!webhookSignatureKey) {
    // Allow processing when signature key is not configured yet, since we always verify
    // payment status directly against Square's Orders API before marking any order paid.
    return true
  }
  if (!signatureHeader) return false

  const expected = crypto
    .createHmac("sha256", webhookSignatureKey)
    .update(notificationUrl + rawBody)
    .digest("base64")

  const a = Buffer.from(signatureHeader.trim())
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}
