import "server-only"

import { eq, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { csscapitalPayments, orders } from "@/lib/db/schema"
import { confirmOrderPayment } from "@/lib/payments/confirm"
import {
  CSS_API,
  CSS_PAID,
  cssAmount,
  cssState,
  parseCssStatus,
  toE164,
  validCssUrl,
  type CssStatus,
} from "@/lib/payments/csscapital-shared"

const TIMEOUT_MS = 20_000

export function isCssCapitalConfigured(): boolean {
  return Boolean(process.env.CSSCAPITAL_API_KEY?.trim())
}

export function customerIp(headerStore: Headers): string | null {
  const forwarded = headerStore.get("cf-connecting-ip")
    || headerStore.get("x-forwarded-for")?.split(",")[0]
    || headerStore.get("x-real-ip")
    || ""
  const ip = forwarded.trim()
  return isPublicIp(ip) ? ip : null
}

function isPublicIp(ip: string): boolean {
  if (!ip || ip.length > 64 || ip.includes("%")) return false
  const lower = ip.toLowerCase()
  if (lower.startsWith("::ffff:")) return isPublicIp(lower.slice(7))
  if (lower.includes(":")) {
    if (lower === "::1" || lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) {
      return false
    }
    return /^[0-9a-f:]+$/.test(lower)
  }
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(lower)) return false
  const parts = lower.split(".").map(Number)
  if (parts.some((part) => part > 255)) return false
  const [a, b] = parts
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false
  if (a === 169 && b === 254) return false
  if (a === 172 && b >= 16 && b <= 31) return false
  if (a === 192 && b === 168) return false
  if (a === 100 && b >= 64 && b <= 127) return false
  return true
}

function apiKey(): string | null {
  const key = process.env.CSSCAPITAL_API_KEY?.trim()
  return key || null
}

async function cssFetch(path: string, init?: RequestInit): Promise<unknown | null> {
  const key = apiKey()
  if (!key) return null
  const response = await fetch(`${CSS_API}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      "X-API-Key": key,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  })
  if (!response.ok) return null
  return response.json().catch(() => null)
}

function nestedString(value: unknown, key: string, depth = 0): string | null {
  if (!value || typeof value !== "object" || depth > 2) return null
  const record = value as Record<string, unknown>
  const direct = record[key]
  if (typeof direct === "string" && direct.trim()) return direct.trim()
  for (const nestedKey of ["data", "result", "payment"]) {
    const found = nestedString(record[nestedKey], key, depth + 1)
    if (found) return found
  }
  return null
}

function redirectUrl(value: unknown, secret: string): string | null {
  if (!value || typeof value !== "object") return null
  const record = value as Record<string, unknown>
  const paymentResponse = record.payment_response
  if (paymentResponse && typeof paymentResponse === "object") {
    const url = (paymentResponse as Record<string, unknown>).redirect_url
    if (validCssUrl(url, secret)) return url
  }
  for (const nestedKey of ["data", "result", "payment"]) {
    const found = redirectUrl(record[nestedKey], secret)
    if (found) return found
  }
  return null
}

async function rememberPayment(orderId: string, paymentId: string): Promise<void> {
  await db.execute(sql`
    insert into csscapital_payments (order_id, payment_ids, last_status, updated_at)
    values (${orderId}, ARRAY[${paymentId}]::text[], 'pending', now())
    on conflict (order_id) do update
    set payment_ids = case
      when ${paymentId} = any(csscapital_payments.payment_ids) then csscapital_payments.payment_ids
      else array_append(csscapital_payments.payment_ids, ${paymentId})
    end,
    updated_at = now()
  `)
}

async function setLastStatus(orderId: string, status: string): Promise<void> {
  await db
    .update(csscapitalPayments)
    .set({ lastStatus: status.slice(0, 40), updatedAt: new Date() })
    .where(eq(csscapitalPayments.orderId, orderId))
}

async function readStatus(paymentId: string): Promise<CssStatus | null> {
  const payload = await cssFetch(`/api/v1/payments/${encodeURIComponent(paymentId)}/status`)
  const parsed = parseCssStatus(payload)
  if (!parsed || parsed.payment_id !== paymentId) return null
  return parsed
}

export async function createCssCapitalPayment(
  orderNumber: string,
  customerIpAddress: string,
): Promise<{ ok: true; forwardUrl: string } | { ok: false; error: string }> {
  const key = apiKey()
  if (!key || !isPublicIp(customerIpAddress)) return { ok: false, error: "Payment is unavailable" }

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber.toUpperCase()))
    .limit(1)
  if (!order || order.status !== "pending" || order.market !== "eu" || order.currency !== "EUR" || order.totalCents <= 0) {
    return { ok: false, error: "Payment is unavailable" }
  }

  const phone = toE164(order.phone ?? "", order.shippingCountry ?? undefined)
  if (!phone) return { ok: false, error: "A valid phone number is required" }

  const session = await cssFetch("/api/v1/payments/session", {
    method: "POST",
    body: JSON.stringify({ api_key: key }),
  })
  const sessionId = nestedString(session, "session_id") ?? nestedString(session, "id")
  if (!sessionId || sessionId.length > 200) return { ok: false, error: "Payment could not be started" }

  const processed = await cssFetch("/api/v1/payments/process", {
    method: "POST",
    body: JSON.stringify({
      session_id: sessionId,
      amount: cssAmount(order.totalCents),
      currency: "EUR",
      payment_method: "card_checkout",
      customer_phone: phone,
      payment_metadata: {
        customer_ip: customerIpAddress,
        customer_id: order.id,
        email: order.email,
      },
    }),
  })
  const paymentId = nestedString(processed, "payment_id")
  const forwardUrl = redirectUrl(processed, key)
  if (!paymentId || paymentId.length > 200 || !forwardUrl) {
    return { ok: false, error: "Payment could not be started" }
  }

  await rememberPayment(order.id, paymentId)
  return { ok: true, forwardUrl }
}

export async function syncCssPayment(orderId: string): Promise<{ ok: boolean; status: string }> {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1)
  const [row] = await db
    .select()
    .from(csscapitalPayments)
    .where(eq(csscapitalPayments.orderId, orderId))
    .limit(1)
  if (!order || !row) return { ok: false, status: order?.status ?? "missing" }
  if (order.status === "paid") return { ok: true, status: "paid" }

  for (const paymentId of [...row.paymentIds].reverse()) {
    const live = await readStatus(paymentId)
    if (!live) continue
    const state = cssState(live, order.totalCents, order.currency)
    if (state === null) {
      await setLastStatus(order.id, "amount_mismatch")
      continue
    }
    await setLastStatus(order.id, state)
    if (state === CSS_PAID) {
      const confirmed = await confirmOrderPayment({
        orderId: order.id,
        requirePending: true,
        paymentMethod: "Card (CSS Capital)",
        transactionId: live.transaction_id ?? null,
      })
      return { ok: confirmed.ok, status: confirmed.ok ? "paid" : order.status }
    }
  }

  return { ok: true, status: order.status }
}

export async function syncCssCapitalByOrderNumber(orderNumber: string): Promise<{ ok: boolean; status: string }> {
  const [order] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber.toUpperCase()))
    .limit(1)
  if (!order) return { ok: false, status: "missing" }
  return syncCssPayment(order.id)
}

export async function orderIdForCssPayment(paymentId: string): Promise<string | null> {
  if (!paymentId || paymentId.length > 200) return null
  const [row] = await db
    .select({ orderId: csscapitalPayments.orderId })
    .from(csscapitalPayments)
    .where(sql`${paymentId} = any(${csscapitalPayments.paymentIds})`)
    .limit(1)
  return row?.orderId ?? null
}
