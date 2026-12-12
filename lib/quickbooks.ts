import "server-only"

import crypto from "crypto"
import { desc, eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { quickbooksConnection, quickbooksInvoices } from "@/lib/db/schema"

const CLIENT_ID = "ABtCoIuvIvqz9wnJ6zFIOoFWSHnuacA57bpWvJ0taYB6N61lza"
const REDIRECT_URI = "https://tiresshop.net/api/quickbooks/callback"
const ITEM_NAME = "Tire order"
const CONNECTION_ID = "default"

type Connection = typeof quickbooksConnection.$inferSelect

function clientId() {
  return process.env.QUICKBOOKS_CLIENT_ID?.trim() || CLIENT_ID
}

function clientSecret() {
  return process.env.Secret_3?.trim() || ""
}

function environment() {
  return process.env.QUICKBOOKS_ENV?.trim() === "sandbox" ? "sandbox" : "production"
}

function apiBase() {
  return environment() === "production"
    ? "https://quickbooks.api.intuit.com"
    : "https://sandbox-quickbooks.api.intuit.com"
}

function signingKey() {
  const key = process.env.BETTER_AUTH_SECRET || process.env.ADMIN_PASSWORD
  if (!key) throw new Error("Auth secret is not set")
  return key
}

export function quickbooksRedirectUri() {
  return REDIRECT_URI
}

export function isQuickbooksConfigured() {
  return Boolean(clientId() && clientSecret())
}

export function buildQuickbooksAuthUrl() {
  const exp = Date.now() + 10 * 60 * 1000
  const payload = Buffer.from(JSON.stringify({ exp, n: crypto.randomUUID() })).toString("base64url")
  const sig = crypto.createHmac("sha256", signingKey()).update(payload).digest("base64url")
  const url = new URL("https://appcenter.intuit.com/connect/oauth2")
  url.searchParams.set("client_id", clientId())
  url.searchParams.set("response_type", "code")
  url.searchParams.set("scope", "com.intuit.quickbooks.accounting")
  url.searchParams.set("redirect_uri", REDIRECT_URI)
  url.searchParams.set("state", `${payload}.${sig}`)
  return url.toString()
}

export function verifyQuickbooksState(state: string | null) {
  if (!state) return false
  const dot = state.lastIndexOf(".")
  if (dot < 0) return false
  const payload = state.slice(0, dot)
  const sig = state.slice(dot + 1)
  const expected = crypto.createHmac("sha256", signingKey()).update(payload).digest("base64url")
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString()) as { exp?: number }
    return typeof parsed.exp === "number" && parsed.exp > Date.now()
  } catch {
    return false
  }
}

async function saveConnection(values: Partial<Connection> & { realmId: string }) {
  const now = new Date()
  await db
    .insert(quickbooksConnection)
    .values({
      id: CONNECTION_ID,
      realmId: values.realmId,
      accessToken: values.accessToken ?? null,
      refreshToken: values.refreshToken ?? null,
      accessExpiresAt: values.accessExpiresAt ?? null,
      environment: environment(),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: quickbooksConnection.id,
      set: {
        realmId: values.realmId,
        accessToken: values.accessToken ?? null,
        refreshToken: values.refreshToken ?? null,
        accessExpiresAt: values.accessExpiresAt ?? null,
        environment: environment(),
        updatedAt: now,
      },
    })
}

export async function exchangeQuickbooksCode(code: string, realmId: string) {
  if (!clientSecret()) throw new Error("QuickBooks secret is not set")
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT_URI,
  })
  const res = await fetch("https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId()}:${clientSecret()}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
  })
  const json = (await res.json()) as {
    access_token?: string
    refresh_token?: string
    expires_in?: number
    error?: string
  }
  if (!res.ok || !json.access_token || !json.refresh_token) {
    throw new Error(json.error || "QuickBooks token exchange failed")
  }
  await saveConnection({
    realmId,
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    accessExpiresAt: new Date(Date.now() + (json.expires_in ?? 3600) * 1000),
  })
}

async function connection() {
  const [row] = await db
    .select()
    .from(quickbooksConnection)
    .where(eq(quickbooksConnection.id, CONNECTION_ID))
    .limit(1)
  if (!row || row.environment !== environment()) return null
  return row
}

async function refreshAccessToken(row: Connection) {
  if (!row.refreshToken || !row.realmId) throw new Error("QuickBooks is not connected")
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: row.refreshToken,
  })
  const res = await fetch("https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId()}:${clientSecret()}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
  })
  const json = (await res.json()) as {
    access_token?: string
    refresh_token?: string
    expires_in?: number
    error?: string
  }
  if (!res.ok || !json.access_token) throw new Error(json.error || "QuickBooks refresh failed")
  const next: Connection = {
    ...row,
    accessToken: json.access_token,
    refreshToken: json.refresh_token || row.refreshToken,
    accessExpiresAt: new Date(Date.now() + (json.expires_in ?? 3600) * 1000),
    updatedAt: new Date(),
  }
  await saveConnection({ ...next, realmId: row.realmId })
  return next
}

async function authorizedConnection() {
  const row = await connection()
  if (!row?.refreshToken || !row.realmId) return null
  if (row.accessToken && row.accessExpiresAt && row.accessExpiresAt.getTime() > Date.now() + 60_000) {
    return row
  }
  return refreshAccessToken(row)
}

function faultMessage(json: unknown) {
  const fault = json as { Fault?: { Error?: { Message?: string; Detail?: string }[] } }
  const error = fault.Fault?.Error?.[0]
  return error?.Detail || error?.Message || "QuickBooks request failed"
}

async function qbo<T>(row: Connection, path: string, init?: RequestInit): Promise<T> {
  const url = `${apiBase()}/v3/company/${row.realmId}${path}${path.includes("?") ? "&" : "?"}minorversion=75`
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${row.accessToken}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(faultMessage(json))
  return json as T
}

function quote(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")
}

async function findOrCreateCustomer(row: Connection, email: string, name: string) {
  const found = await qbo<{ QueryResponse?: { Customer?: { Id: string }[] } }>(
    row,
    `/query?query=${encodeURIComponent(`select Id from Customer where PrimaryEmailAddr = '${quote(email)}' maxresults 1`)}`,
    { method: "GET" },
  )
  const existing = found.QueryResponse?.Customer?.[0]?.Id
  if (existing) return existing
  const [given, ...rest] = name.trim().split(/\s+/)
  const created = await qbo<{ Customer?: { Id?: string } }>(row, "/customer", {
    method: "POST",
    body: JSON.stringify({
      DisplayName: `${name || email} (${email})`.slice(0, 100),
      GivenName: given || undefined,
      FamilyName: rest.join(" ") || undefined,
      PrimaryEmailAddr: { Address: email },
    }),
  })
  if (!created.Customer?.Id) throw new Error("QuickBooks customer was not created")
  return created.Customer.Id
}

async function findOrCreateItem(row: Connection) {
  const found = await qbo<{ QueryResponse?: { Item?: { Id: string }[] } }>(
    row,
    `/query?query=${encodeURIComponent(`select Id from Item where Name = '${ITEM_NAME}' maxresults 1`)}`,
    { method: "GET" },
  )
  const existing = found.QueryResponse?.Item?.[0]?.Id
  if (existing) return existing
  const accounts = await qbo<{ QueryResponse?: { Account?: { Id: string }[] } }>(
    row,
    `/query?query=${encodeURIComponent("select Id from Account where AccountType = 'Income' maxresults 1")}`,
    { method: "GET" },
  )
  const incomeId = accounts.QueryResponse?.Account?.[0]?.Id
  if (!incomeId) throw new Error("QuickBooks has no income account")
  const created = await qbo<{ Item?: { Id?: string } }>(row, "/item", {
    method: "POST",
    body: JSON.stringify({
      Name: ITEM_NAME,
      Type: "Service",
      IncomeAccountRef: { value: incomeId },
    }),
  })
  if (!created.Item?.Id) throw new Error("QuickBooks item was not created")
  return created.Item.Id
}

export async function getQuickbooksStatus() {
  const row = await connection()
  const recent = await db
    .select({
      orderNumber: quickbooksInvoices.orderNumber,
      invoiceUrl: quickbooksInvoices.invoiceUrl,
      error: quickbooksInvoices.error,
    })
    .from(quickbooksInvoices)
    .orderBy(desc(quickbooksInvoices.updatedAt))
    .limit(5)
  return {
    configured: isQuickbooksConfigured(),
    connected: Boolean(row?.refreshToken && row.realmId),
    environment: row?.environment ?? environment(),
    realmId: row?.realmId ?? null,
    redirectUri: REDIRECT_URI,
    recent,
  }
}

export async function createQuickBooksInvoiceForOrder(input: {
  orderId: string
  orderNumber: string
  email: string
  customerName: string
  totalCents: number
  itemSummary: string
}): Promise<{ url: string | null; created: boolean }> {
  const row = await authorizedConnection()
  if (!row?.accessToken) return { url: null, created: false }
  try {
    const [customerId, itemId] = await Promise.all([
      findOrCreateCustomer(row, input.email, input.customerName),
      findOrCreateItem(row),
    ])
    const amount = Math.round(input.totalCents) / 100
    const created = await qbo<{ Invoice?: { Id?: string; InvoiceLink?: string } }>(
      row,
      "/invoice?include=invoiceLink",
      {
        method: "POST",
        body: JSON.stringify({
          CustomerRef: { value: customerId },
          DocNumber: input.orderNumber.slice(0, 21),
          PrivateNote: `Store order ${input.orderNumber}`,
          BillEmail: { Address: input.email },
          Line: [
            {
              Amount: amount,
              DetailType: "SalesItemLineDetail",
              Description: input.itemSummary.slice(0, 4000),
              SalesItemLineDetail: {
                ItemRef: { value: itemId },
                Qty: 1,
                UnitPrice: amount,
              },
            },
          ],
        }),
      },
    )
    const invoiceId = created.Invoice?.Id
    let invoiceUrl = created.Invoice?.InvoiceLink ?? null
    if (invoiceId && !invoiceUrl) {
      const read = await qbo<{ Invoice?: { InvoiceLink?: string } }>(
        row,
        `/invoice/${invoiceId}?include=invoiceLink`,
        { method: "GET" },
      )
      invoiceUrl = read.Invoice?.InvoiceLink ?? null
    }
    await db
      .insert(quickbooksInvoices)
      .values({
        orderId: input.orderId,
        orderNumber: input.orderNumber,
        invoiceId: invoiceId ?? null,
        invoiceUrl,
        error: null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: quickbooksInvoices.orderId,
        set: {
          invoiceId: invoiceId ?? null,
          invoiceUrl,
          error: null,
          updatedAt: new Date(),
        },
      })
    return { url: invoiceUrl, created: Boolean(invoiceId) }
  } catch (error) {
    const message = error instanceof Error ? error.message : "QuickBooks invoice failed"
    console.error("[quickbooks] invoice failed:", input.orderNumber, message)
    await db
      .insert(quickbooksInvoices)
      .values({
        orderId: input.orderId,
        orderNumber: input.orderNumber,
        error: message.slice(0, 500),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: quickbooksInvoices.orderId,
        set: { error: message.slice(0, 500), updatedAt: new Date() },
      })
    return { url: null, created: false }
  }
}

export function verifyQuickBooksWebhook(rawBody: string, signature: string | null) {
  const token = process.env.QUICKBOOKS_WEBHOOK_VERIFIER?.trim()
  if (!token || !signature) return false
  const expected = crypto.createHmac("sha256", token).update(rawBody).digest("base64")
  const received = Buffer.from(signature)
  const computed = Buffer.from(expected)
  return received.length === computed.length && crypto.timingSafeEqual(received, computed)
}

async function invoiceIsPaid(invoiceId: string) {
  const row = await authorizedConnection()
  if (!row?.accessToken) return false
  const read = await qbo<{ Invoice?: { Balance?: number } }>(row, `/invoice/${invoiceId}`, {
    method: "GET",
  })
  return Number(read.Invoice?.Balance ?? 1) <= 0
}

export async function syncQuickBooksInvoiceForOrder(orderId: string): Promise<boolean> {
  const [invoice] = await db
    .select({ invoiceId: quickbooksInvoices.invoiceId })
    .from(quickbooksInvoices)
    .where(eq(quickbooksInvoices.orderId, orderId))
    .limit(1)
  if (!invoice?.invoiceId) return false
  return invoiceIsPaid(invoice.invoiceId)
}

export async function paidOrderIdsFromQuickBooksEvent(payload: unknown): Promise<string[]> {
  const notifications = (payload as { eventNotifications?: unknown }).eventNotifications
  if (!Array.isArray(notifications)) return []
  const invoiceIds = new Set<string>()
  for (const notification of notifications) {
    const entities = (notification as { dataChangeEvent?: { entities?: unknown } }).dataChangeEvent
      ?.entities
    if (!Array.isArray(entities)) continue
    for (const entity of entities) {
      const name = (entity as { name?: string }).name
      const id = (entity as { id?: string }).id
      if (!id) continue
      if (name === "Invoice") invoiceIds.add(id)
      if (name === "Payment") {
        const row = await authorizedConnection()
        if (!row?.accessToken) continue
        const payment = await qbo<{
          Payment?: { Line?: { LinkedTxn?: { TxnId?: string; TxnType?: string }[] }[] }
        }>(row, `/payment/${id}`, { method: "GET" }).catch(() => null)
        for (const line of payment?.Payment?.Line ?? []) {
          for (const txn of line.LinkedTxn ?? []) {
            if (txn.TxnType === "Invoice" && txn.TxnId) invoiceIds.add(txn.TxnId)
          }
        }
      }
    }
  }
  const paid: string[] = []
  for (const invoiceId of invoiceIds) {
    if (!(await invoiceIsPaid(invoiceId).catch(() => false))) continue
    const [match] = await db
      .select({ orderId: quickbooksInvoices.orderId })
      .from(quickbooksInvoices)
      .where(eq(quickbooksInvoices.invoiceId, invoiceId))
      .limit(1)
    if (match) paid.push(match.orderId)
  }
  return paid
}
