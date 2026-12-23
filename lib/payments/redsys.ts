import "server-only"

import { createCipheriv, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto"
import { eq, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { orders, redsysPayments } from "@/lib/db/schema"
import { COMPANY } from "@/lib/company"
import { confirmOrderPayment } from "@/lib/payments/confirm"

const VERSION = "HMAC_SHA512_V2"
const CURRENCY = "978"
const ORDER_RE = /^[0-9]{4}[A-Z0-9]{8}$/
const BASE64URL_RE = /^[A-Za-z0-9_-]+={0,2}$/

const HOSTS = {
  test: "https://sis-t.redsys.es:25443",
  live: "https://sis.redsys.es",
} as const

export type RedsysForm = {
  action: string
  fields: {
    Ds_SignatureVersion: string
    Ds_MerchantParameters: string
    Ds_Signature: string
  }
}

type ExpectedSale = {
  DS_MERCHANT_ORDER: string
  DS_MERCHANT_MERCHANTCODE: string
  DS_MERCHANT_TERMINAL: string
  DS_MERCHANT_TRANSACTIONTYPE: "0"
  DS_MERCHANT_AMOUNT: string
  DS_MERCHANT_CURRENCY: string
}

type RedsysResponse = Record<string, unknown>

function environment(): "test" | "live" {
  return process.env.REDSYS_ENV?.trim().toLowerCase() === "live" ? "live" : "test"
}

function merchantCode(): string | null {
  const code = process.env.REDSYS_MERCHANT_CODE?.trim() ?? ""
  return /^\d{9}$/.test(code) ? code : null
}

function terminal(): string | null {
  const value = process.env.REDSYS_TERMINAL?.trim() ?? ""
  return /^\d{1,3}$/.test(value) ? value : null
}

function signingKey(): string | null {
  const key = process.env.REDSYS_SIGNING_KEY?.trim() ?? ""
  return /^[!-~]{8,256}$/.test(key) ? key : null
}

export function isRedsysConfigured(): boolean {
  return Boolean(merchantCode() && terminal() && signingKey())
}

function newRedsysOrder(): string {
  return String(randomInt(1000, 10000)) + randomBytes(4).toString("hex").toUpperCase()
}

function sign(encodedParams: string, order: string, key: string): string {
  const diversifiedKey = Buffer.from(key.slice(0, 16).padEnd(16, "0"), "ascii")
  const cipher = createCipheriv("aes-128-cbc", diversifiedKey, Buffer.alloc(16))
  const hmacKey = Buffer.concat([cipher.update(order, "ascii"), cipher.final()]).toString("base64")
  return createHmac("sha512", hmacKey).update(encodedParams, "ascii").digest("base64url")
}

function pack(request: ExpectedSale & Record<string, string>, key: string): RedsysForm["fields"] {
  const encoded = Buffer.from(JSON.stringify(request), "utf8").toString("base64url")
  return {
    Ds_SignatureVersion: VERSION,
    Ds_MerchantParameters: encoded,
    Ds_Signature: sign(encoded, request.DS_MERCHANT_ORDER, key),
  }
}

function decodeUrl(value: unknown): Buffer | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 65536 || !BASE64URL_RE.test(value)) {
    return null
  }
  const bytes = Buffer.from(value, "base64url")
  const plain = bytes.toString("base64url")
  const padded = plain.padEnd(Math.ceil(plain.length / 4) * 4, "=")
  return value === plain || value === padded ? bytes : null
}

function sameDigits(left: unknown, right: string, limit: number): boolean {
  if (typeof left !== "string" || left.length > limit || !/^\d+$/.test(left)) return false
  return BigInt(left) === BigInt(right)
}

function verify(fields: Record<string, string>, expected: ExpectedSale, key: string): RedsysResponse | null {
  if (fields.Ds_SignatureVersion !== VERSION || fields.errorCode) return null
  const encoded = fields.Ds_MerchantParameters
  const payload = decodeUrl(encoded)
  const signature = decodeUrl(fields.Ds_Signature)
  if (!payload || !signature) return null
  const computed = Buffer.from(sign(encoded, expected.DS_MERCHANT_ORDER, key), "base64url")
  if (signature.length !== computed.length || !timingSafeEqual(signature, computed)) return null

  let data: RedsysResponse
  try {
    data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(payload)) as RedsysResponse
  } catch {
    return null
  }
  if (
    data.Ds_Order !== expected.DS_MERCHANT_ORDER ||
    data.Ds_MerchantCode !== expected.DS_MERCHANT_MERCHANTCODE ||
    !sameDigits(data.Ds_Terminal, expected.DS_MERCHANT_TERMINAL, 3) ||
    data.Ds_TransactionType !== expected.DS_MERCHANT_TRANSACTIONTYPE
  ) {
    return null
  }
  return data
}

function saleAuthorized(data: RedsysResponse, expected: ExpectedSale): boolean {
  const response = data.Ds_Response
  return (
    typeof response === "string" &&
    /^00\d\d$/.test(response) &&
    data.Ds_EMV3DS == null &&
    !data.Ds_ErrorCode &&
    sameDigits(data.Ds_Amount, expected.DS_MERCHANT_AMOUNT, 12) &&
    BigInt(expected.DS_MERCHANT_AMOUNT) > BigInt(0) &&
    data.Ds_Currency === expected.DS_MERCHANT_CURRENCY
  )
}

function languageCode(lang: string): string {
  const codes: Record<string, string> = { en: "002", fr: "004", de: "005", nl: "006", it: "007", es: "001" }
  return codes[lang] ?? "002"
}

function siteOrigin(): string {
  return COMPANY.url.replace(/\/$/, "")
}

function readFields(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get("content-type") ?? ""
  if (type.includes("application/json")) {
    return request.json().then((value) => {
      if (!value || typeof value !== "object") return {}
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .filter((entry): entry is [string, string] => typeof entry[1] === "string"),
      )
    }).catch(() => ({}))
  }
  return request.formData().then((form) => {
    const fields: Record<string, string> = {}
    for (const [key, value] of form.entries()) {
      if (typeof value === "string") fields[key] = value
    }
    return fields
  }).catch(() => ({}))
}

export async function ensureRedsysStorage(): Promise<void> {
  await db.execute(sql`
    create table if not exists redsys_payments (
      order_id text primary key,
      redsys_order text not null unique,
      amount text not null,
      currency text not null,
      merchant_code text not null,
      terminal text not null,
      status text not null default 'pending',
      response_code text,
      authorisation_code text,
      created_at timestamp not null default now(),
      updated_at timestamp not null default now()
    )
  `)
  await db.execute(sql`
    alter table payment_method_settings
    add column if not exists redsys_eu boolean not null default true
  `)
}

export async function createRedsysPayment(
  orderNumber: string,
): Promise<{ ok: true; forwardUrl: string } | { ok: false; error: string }> {
  const code = merchantCode()
  const terminalId = terminal()
  const key = signingKey()
  if (!code || !terminalId || !key) return { ok: false, error: "Payment is unavailable" }

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber.toUpperCase()))
    .limit(1)
  if (!order || order.status !== "pending" || order.market !== "eu" || order.currency !== "EUR" || order.totalCents <= 0) {
    return { ok: false, error: "Payment is unavailable" }
  }

  await ensureRedsysStorage()
  const [existing] = await db
    .select()
    .from(redsysPayments)
    .where(eq(redsysPayments.orderId, order.id))
    .limit(1)
  if (existing?.status === "authorized") return { ok: false, error: "Payment is already complete" }

  const redsysOrder = newRedsysOrder()
  const amount = String(order.totalCents)
  const origin = siteOrigin()
  const request = {
    DS_MERCHANT_ORDER: redsysOrder,
    DS_MERCHANT_MERCHANTCODE: code,
    DS_MERCHANT_TERMINAL: terminalId,
    DS_MERCHANT_TRANSACTIONTYPE: "0" as const,
    DS_MERCHANT_AMOUNT: amount,
    DS_MERCHANT_CURRENCY: CURRENCY,
    DS_MERCHANT_MERCHANTURL: `${origin}/api/payments/redsys/notify`,
    DS_MERCHANT_URLOK: `${origin}/api/payments/redsys/return?result=ok&order=${encodeURIComponent(order.orderNumber)}`,
    DS_MERCHANT_URLKO: `${origin}/api/payments/redsys/return?result=ko&order=${encodeURIComponent(order.orderNumber)}`,
    DS_MERCHANT_CONSUMERLANGUAGE: languageCode(order.lang),
    DS_MERCHANT_PRODUCTDESCRIPTION: `Order ${order.orderNumber}`.slice(0, 125),
  }
  const fields = pack(request, key)
  const action = `${HOSTS[environment()]}/sis/realizarPago`
  const query = new URLSearchParams({ ...fields, action }).toString()

  if (existing) {
    await db
      .update(redsysPayments)
      .set({
        redsysOrder,
        amount,
        currency: CURRENCY,
        merchantCode: code,
        terminal: terminalId,
        status: "pending",
        responseCode: null,
        authorisationCode: null,
        updatedAt: new Date(),
      })
      .where(eq(redsysPayments.orderId, order.id))
  } else {
    await db.insert(redsysPayments).values({
      redsysOrder,
      orderId: order.id,
      amount,
      currency: CURRENCY,
      merchantCode: code,
      terminal: terminalId,
    })
  }

  return { ok: true, forwardUrl: `${origin}/api/payments/redsys/redirect?${query}` }
}

async function applyNotification(fields: Record<string, string>): Promise<boolean> {
  const key = signingKey()
  const encoded = fields.Ds_MerchantParameters
  const payload = encoded ? decodeUrl(encoded) : null
  if (!key || !payload) return false

  let lookupOrder = ""
  try {
    const decoded = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(payload)) as RedsysResponse
    lookupOrder = typeof decoded.Ds_Order === "string" ? decoded.Ds_Order : ""
  } catch {
    return false
  }
  if (!ORDER_RE.test(lookupOrder)) return false

  await ensureRedsysStorage()
  const [attempt] = await db
    .select()
    .from(redsysPayments)
    .where(eq(redsysPayments.redsysOrder, lookupOrder))
    .limit(1)
  if (!attempt) return false

  const expected: ExpectedSale = {
    DS_MERCHANT_ORDER: attempt.redsysOrder,
    DS_MERCHANT_MERCHANTCODE: attempt.merchantCode,
    DS_MERCHANT_TERMINAL: attempt.terminal,
    DS_MERCHANT_TRANSACTIONTYPE: "0",
    DS_MERCHANT_AMOUNT: attempt.amount,
    DS_MERCHANT_CURRENCY: attempt.currency,
  }
  const data = verify(fields, expected, key)
  if (!data) {
    await db
      .update(redsysPayments)
      .set({ status: "invalid", updatedAt: new Date() })
      .where(eq(redsysPayments.redsysOrder, attempt.redsysOrder))
    return false
  }

  const responseCode = typeof data.Ds_Response === "string" ? data.Ds_Response.slice(0, 8) : null
  const authorisationCode = typeof data.Ds_AuthorisationCode === "string"
    ? data.Ds_AuthorisationCode.slice(0, 20)
    : null
  if (!saleAuthorized(data, expected)) {
    await db
      .update(redsysPayments)
      .set({ status: "declined", responseCode, updatedAt: new Date() })
      .where(eq(redsysPayments.redsysOrder, attempt.redsysOrder))
    return true
  }

  const [order] = await db.select().from(orders).where(eq(orders.id, attempt.orderId)).limit(1)
  if (!order || order.market !== "eu" || order.currency !== "EUR" || String(order.totalCents) !== attempt.amount) {
    await db
      .update(redsysPayments)
      .set({ status: "mismatch", responseCode, updatedAt: new Date() })
      .where(eq(redsysPayments.redsysOrder, attempt.redsysOrder))
    return false
  }

  const confirmed = await confirmOrderPayment({
    orderId: order.id,
    requirePending: true,
    paymentMethod: "Card (Redsys)",
    transactionId: authorisationCode,
  })
  if (!confirmed.ok && !confirmed.alreadyPaid) return false
  await db
    .update(redsysPayments)
    .set({ status: "authorized", responseCode, authorisationCode, updatedAt: new Date() })
    .where(eq(redsysPayments.redsysOrder, attempt.redsysOrder))
  return true
}

export async function handleRedsysNotification(request: Request): Promise<boolean> {
  return applyNotification(await readFields(request))
}
