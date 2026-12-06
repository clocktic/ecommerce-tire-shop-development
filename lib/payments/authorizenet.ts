import "server-only"

import crypto from "node:crypto"
import { eq, ilike } from "drizzle-orm"
import { COMPANY } from "@/lib/company"
import { db } from "@/lib/db"
import { orders, type OrderRow } from "@/lib/db/schema"
import { confirmOrderPayment } from "@/lib/payments/confirm"

const LIVE_API_URL = "https://api.authorize.net/xml/v1/request.api"
const SANDBOX_API_URL = "https://apitest.authorize.net/xml/v1/request.api"
const LIVE_HOSTED_URL = "https://accept.authorize.net/payment/payment"
const SANDBOX_HOSTED_URL = "https://test.authorize.net/payment/payment"

function isSandbox(): boolean {
  return process.env.AUTHORIZENET_ENV?.trim().toLowerCase() === "sandbox"
}

export function getAuthorizeNetConfig() {
  const apiLoginId = (process.env.AUTHORIZENET_API_LOGIN_ID || "").trim()
  const clientKey = (process.env.NEXT_PUBLIC_AUTHORIZENET_CLIENT_KEY || "").trim()
  const transactionKey = (
    process.env.AUTHORIZENET_TRANSACTION_KEY ||
    process.env.key ||
    ""
  ).trim()
  const signatureKey = (
    process.env.AUTHORIZENET_SIGNATURE_KEY ||
    process.env.key_2 ||
    ""
  ).trim()
  const sandbox = isSandbox()
  return {
    apiLoginId,
    clientKey,
    transactionKey,
    signatureKey,
    sandbox,
    apiUrl: sandbox ? SANDBOX_API_URL : LIVE_API_URL,
    hostedUrl: sandbox ? SANDBOX_HOSTED_URL : LIVE_HOSTED_URL,
  }
}

export function isAuthorizeNetConfigured(): boolean {
  const { apiLoginId, transactionKey } = getAuthorizeNetConfig()
  return Boolean(apiLoginId && transactionKey)
}

export function buildAuthorizeNetRedirectUrl(orderNumber: string): string {
  return `${COMPANY.url}/api/payments/authorizenet/redirect?order=${encodeURIComponent(orderNumber.trim())}`
}

async function callAuthorizeNetApi<T = Record<string, unknown>>(
  payload: Record<string, unknown>,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const cfg = getAuthorizeNetConfig()
  if (!cfg.apiLoginId || !cfg.transactionKey) {
    return { ok: false, error: "Authorize.net is not configured" }
  }

  try {
    const res = await fetch(cfg.apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    })
    // Authorize.net JSON responses often include a UTF-8 BOM
    const raw = (await res.text()).replace(/^\uFEFF/, "")
    const data = JSON.parse(raw) as T & {
      messages?: { resultCode?: string; message?: { code?: string; text?: string }[] }
    }

    if (!res.ok || data?.messages?.resultCode !== "Ok") {
      const msg =
        data?.messages?.message?.map((m) => `${m.code ?? ""}: ${m.text ?? ""}`).join("; ") ||
        `HTTP ${res.status}`
      return { ok: false, error: msg }
    }

    return { ok: true, data }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Authorize.net request failed"
    return { ok: false, error: message }
  }
}

function splitName(fullName: string | null | undefined): { firstName: string; lastName: string } {
  const cleaned = (fullName || "").trim()
  if (!cleaned) return { firstName: "Customer", lastName: "TiresShop" }
  const parts = cleaned.split(/\s+/)
  const firstName = (parts[0] || "Customer").slice(0, 50)
  const lastName = (parts.slice(1).join(" ") || firstName).slice(0, 50)
  return { firstName, lastName }
}

export async function createAuthorizeNetHostedToken(
  orderNumber: string,
): Promise<
  | { ok: true; token: string; formUrl: string; orderNumber: string }
  | { ok: false; error: string }
> {
  const cfg = getAuthorizeNetConfig()
  if (!cfg.apiLoginId || !cfg.transactionKey) {
    return { ok: false, error: "Authorize.net is not configured" }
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

  const amount = (order.totalCents / 100).toFixed(2)
  const { firstName, lastName } = splitName(order.shippingName)
  const market = order.market === "eu" ? "eu" : "us"
  const lang = order.lang || "en"
  const returnUrl = `${COMPANY.url}/api/payments/authorizenet/return?order=${encodeURIComponent(order.orderNumber)}`
  const cancelUrl = `${COMPANY.url}/${market}/${lang}/order/${encodeURIComponent(order.orderNumber)}?payment=cancelled`

  const addressBlock = {
    firstName,
    lastName,
    address: (order.shippingAddress1 || "").slice(0, 60),
    city: (order.shippingCity || "").slice(0, 40),
    ...(order.shippingRegion ? { state: order.shippingRegion.slice(0, 40) } : {}),
    zip: (order.shippingPostalCode || "").slice(0, 20),
    country: (order.shippingCountry || (market === "us" ? "US" : "DE")).slice(0, 60),
  }

  // Authorize.net JSON API requires strict field order inside transactionRequest.
  const payload = {
    getHostedPaymentPageRequest: {
      merchantAuthentication: {
        name: cfg.apiLoginId,
        transactionKey: cfg.transactionKey,
      },
      transactionRequest: {
        transactionType: "authCaptureTransaction",
        amount,
        order: {
          invoiceNumber: order.orderNumber.slice(0, 20),
          description: `TiresShop Order ${order.orderNumber}`.slice(0, 255),
        },
        customer: {
          email: order.email.slice(0, 255),
        },
        billTo: {
          ...addressBlock,
          ...(order.phone ? { phoneNumber: order.phone.slice(0, 25) } : {}),
        },
        shipTo: addressBlock,
      },
      hostedPaymentSettings: {
        setting: [
          {
            settingName: "hostedPaymentReturnOptions",
            settingValue: JSON.stringify({
              showReceipt: false,
              url: returnUrl,
              urlText: "Return to TiresShop",
              cancelUrl,
              cancelUrlText: "Cancel and return to order",
            }),
          },
          {
            settingName: "hostedPaymentButtonOptions",
            settingValue: JSON.stringify({ text: "Pay Now" }),
          },
          {
            settingName: "hostedPaymentStyleOptions",
            settingValue: JSON.stringify({ bgColor: "#dc2626" }),
          },
          {
            settingName: "hostedPaymentPaymentOptions",
            settingValue: JSON.stringify({
              cardCodeRequired: true,
              showCreditCard: true,
              showBankAccount: false,
            }),
          },
          {
            settingName: "hostedPaymentSecurityOptions",
            settingValue: JSON.stringify({ captcha: false }),
          },
          {
            settingName: "hostedPaymentShippingAddressOptions",
            settingValue: JSON.stringify({ show: false, required: false }),
          },
          {
            settingName: "hostedPaymentBillingAddressOptions",
            settingValue: JSON.stringify({ show: true, required: true }),
          },
          {
            settingName: "hostedPaymentCustomerOptions",
            settingValue: JSON.stringify({
              showEmail: true,
              requiredEmail: true,
              addPaymentProfile: false,
            }),
          },
          {
            settingName: "hostedPaymentOrderOptions",
            settingValue: JSON.stringify({
              show: true,
              merchantName: COMPANY.tradingName,
            }),
          },
        ],
      },
    },
  }

  const res = await callAuthorizeNetApi<{ token?: string }>(payload)
  if (!res.ok) {
    console.error("[authorizenet] getHostedPaymentPageRequest failed:", res.error)
    return { ok: false, error: res.error }
  }

  const token = typeof res.data.token === "string" ? res.data.token.trim() : ""
  if (!token) {
    return { ok: false, error: "Authorize.net returned an empty hosted payment token" }
  }

  return {
    ok: true,
    token,
    formUrl: cfg.hostedUrl,
    orderNumber: order.orderNumber,
  }
}

export function verifyAuthorizeNetWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
): boolean {
  const { signatureKey } = getAuthorizeNetConfig()
  if (!signatureKey || !signatureHeader) return false

  const match = signatureHeader.trim().match(/^sha512=([a-f0-9]+)$/i)
  if (!match) return false
  const receivedHex = match[1].toLowerCase()

  const expectedHex = crypto
    .createHmac("sha512", signatureKey)
    .update(rawBody, "utf8")
    .digest("hex")
    .toLowerCase()

  const a = Buffer.from(receivedHex, "hex")
  const b = Buffer.from(expectedHex, "hex")
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

export interface AuthorizeNetTransactionDetails {
  transId: string
  transactionStatus: string
  responseCode: number
  invoiceNumber: string | null
  authAmountCents: number
  settleAmountCents: number
}

const PAID_STATUSES = new Set([
  "capturedPendingSettlement",
  "settledSuccessfully",
  "authorizedPendingCapture",
])

export function isAuthorizeNetStatusPaid(status: string | null | undefined): boolean {
  return Boolean(status && PAID_STATUSES.has(status))
}

export async function getAuthorizeNetTransactionDetails(
  transId: string,
): Promise<
  | { ok: true; tx: AuthorizeNetTransactionDetails }
  | { ok: false; error: string }
> {
  const cfg = getAuthorizeNetConfig()
  if (!cfg.apiLoginId || !cfg.transactionKey) {
    return { ok: false, error: "Authorize.net is not configured" }
  }

  const res = await callAuthorizeNetApi<{
    transaction?: {
      transId?: string
      transactionStatus?: string
      responseCode?: number | string
      order?: { invoiceNumber?: string }
      authAmount?: number | string
      settleAmount?: number | string
    }
  }>({
    getTransactionDetailsRequest: {
      merchantAuthentication: {
        name: cfg.apiLoginId,
        transactionKey: cfg.transactionKey,
      },
      transId: transId.trim(),
    },
  })

  if (!res.ok || !res.data.transaction) {
    return { ok: false, error: res.ok ? "Transaction not found" : res.error }
  }

  const t = res.data.transaction
  const authAmount = Number(t.authAmount ?? 0)
  const settleAmount = Number(t.settleAmount ?? 0)
  return {
    ok: true,
    tx: {
      transId: String(t.transId || transId),
      transactionStatus: String(t.transactionStatus || ""),
      responseCode: Number(t.responseCode ?? 0),
      invoiceNumber: t.order?.invoiceNumber?.trim() || null,
      authAmountCents: Math.round(authAmount * 100),
      settleAmountCents: Math.round(settleAmount * 100),
    },
  }
}

export async function syncAuthorizeNetOrderStatus(order: OrderRow): Promise<boolean> {
  if (order.status === "paid") return true
  const cfg = getAuthorizeNetConfig()
  if (!cfg.apiLoginId || !cfg.transactionKey) return false

  const listRes = await callAuthorizeNetApi<{
    transactions?: Array<{
      transId?: string
      transactionStatus?: string
      invoiceNumber?: string
      settleAmount?: number | string
    }>
  }>({
    getUnsettledTransactionListRequest: {
      merchantAuthentication: {
        name: cfg.apiLoginId,
        transactionKey: cfg.transactionKey,
      },
      sorting: {
        orderBy: "submitTimeUTC",
        orderDescending: true,
      },
      paging: {
        limit: "100",
        offset: "1",
      },
    },
  })

  if (!listRes.ok || !Array.isArray(listRes.data.transactions)) {
    return false
  }

  const targetInvoice = order.orderNumber.toUpperCase()
  const match = listRes.data.transactions.find(
    (tx) =>
      tx.invoiceNumber?.trim().toUpperCase() === targetInvoice &&
      isAuthorizeNetStatusPaid(tx.transactionStatus),
  )

  if (!match?.transId) return false

  const details = await getAuthorizeNetTransactionDetails(match.transId)
  if (!details.ok) return false

  const { tx } = details
  if (tx.responseCode !== 1 || !isAuthorizeNetStatusPaid(tx.transactionStatus)) {
    return false
  }

  const paidCents = tx.authAmountCents || tx.settleAmountCents
  if (Math.abs(paidCents - order.totalCents) > 5) {
    console.warn("[authorizenet] Amount mismatch during return sync:", {
      orderNumber: order.orderNumber,
      expected: order.totalCents,
      paidCents,
    })
    return false
  }

  const confirmed = await confirmOrderPayment({
    orderId: order.id,
    paymentMethod: "Card (Authorize.net)",
    transactionId: tx.transId,
  })
  return confirmed.ok
}

export async function markAuthorizeNetOrderRefunded(orderNumber: string) {
  const [existing] = await db
    .select()
    .from(orders)
    .where(ilike(orders.orderNumber, orderNumber.trim()))
    .limit(1)
  if (!existing || existing.status === "refunded") return
  await db
    .update(orders)
    .set({ status: "refunded", updatedAt: new Date() })
    .where(eq(orders.id, existing.id))
}

export interface AuthorizeNetBillingAddress {
  firstName?: string
  lastName?: string
  address: string
  city: string
  state?: string
  zip: string
  country?: string
}

export async function chargeAuthorizeNetOpaqueData(input: {
  orderNumber: string
  dataDescriptor: string
  dataValue: string
  customerIp?: string | null
  billingAddress?: AuthorizeNetBillingAddress | null
}): Promise<
  | { ok: true; orderNumber: string; transId: string; held?: boolean }
  | { ok: false; error: string; avsMismatch?: boolean }
> {
  const cfg = getAuthorizeNetConfig()
  if (!cfg.apiLoginId || !cfg.transactionKey) {
    return { ok: false, error: "Card payments are currently unavailable." }
  }

  const normalized = input.orderNumber.trim()
  const dataDescriptor = input.dataDescriptor.trim()
  const dataValue = input.dataValue.trim()

  if (!normalized || !dataDescriptor || !dataValue) {
    return { ok: false, error: "Invalid payment token. Please try again." }
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(ilike(orders.orderNumber, normalized))
    .limit(1)

  if (!order) {
    return { ok: false, error: "Order not found." }
  }

  if (order.status === "paid") {
    return { ok: true, orderNumber: order.orderNumber, transId: "already_paid" }
  }

  if (order.status === "cancelled") {
    return { ok: false, error: "This order has been cancelled." }
  }

  if (order.totalCents <= 0) {
    return { ok: false, error: "Invalid order total." }
  }

  const amount = (order.totalCents / 100).toFixed(2)
  const { firstName, lastName } = splitName(order.shippingName)
  const market = order.market === "eu" ? "eu" : "us"

  const shippingBlock = {
    firstName,
    lastName,
    address: (order.shippingAddress1 || "").slice(0, 60),
    city: (order.shippingCity || "").slice(0, 40),
    ...(order.shippingRegion ? { state: order.shippingRegion.slice(0, 40) } : {}),
    zip: (order.shippingPostalCode || "").slice(0, 20),
    country: (order.shippingCountry || (market === "us" ? "US" : "DE")).slice(0, 60),
  }

  const customBill =
    input.billingAddress &&
    input.billingAddress.address.trim() &&
    input.billingAddress.zip.trim()
      ? input.billingAddress
      : null

  const billToBlock = customBill
    ? {
        firstName: (customBill.firstName?.trim() || firstName).slice(0, 50),
        lastName: (customBill.lastName?.trim() || lastName).slice(0, 50),
        address: customBill.address.trim().slice(0, 60),
        city: (customBill.city.trim() || order.shippingCity || "").slice(0, 40),
        ...(customBill.state?.trim()
          ? { state: customBill.state.trim().slice(0, 40) }
          : {}),
        zip: customBill.zip.trim().slice(0, 20),
        country: (
          customBill.country?.trim() ||
          order.shippingCountry ||
          (market === "us" ? "US" : "DE")
        ).slice(0, 60),
      }
    : shippingBlock

  const ipv4 =
    input.customerIp && /^\d{1,3}(\.\d{1,3}){3}$/.test(input.customerIp.trim())
      ? input.customerIp.trim()
      : undefined

  // Authorize.net JSON API enforces strict XSD element order inside transactionRequest.
  const payload = {
    createTransactionRequest: {
      merchantAuthentication: {
        name: cfg.apiLoginId,
        transactionKey: cfg.transactionKey,
      },
      refId: order.orderNumber.slice(0, 20),
      transactionRequest: {
        transactionType: "authCaptureTransaction",
        amount,
        payment: {
          opaqueData: {
            dataDescriptor,
            dataValue,
          },
        },
        order: {
          invoiceNumber: order.orderNumber.slice(0, 20),
          description: `TiresShop Order ${order.orderNumber}`.slice(0, 255),
        },
        customer: {
          email: order.email.slice(0, 255),
        },
        billTo: {
          ...billToBlock,
          ...(order.phone ? { phoneNumber: order.phone.slice(0, 25) } : {}),
        },
        shipTo: shippingBlock,
        ...(ipv4 ? { customerIP: ipv4 } : {}),
      },
    },
  }

  const res = await callAuthorizeNetApi<{
    transactionResponse?: {
      responseCode?: string
      transId?: string
      authCode?: string
      messages?: Array<{ code?: string; description?: string }>
      errors?: Array<{ errorCode?: string; errorText?: string }>
    }
  }>(payload)

  if (!res.ok) {
    console.error("[authorizenet] createTransactionRequest failed:", res.error)
    return {
      ok: false,
      error: "Payment could not be processed. Please check your card details and try again.",
    }
  }

  const tr = res.data.transactionResponse
  const responseCode = String(tr?.responseCode || "")
  const transId = String(tr?.transId || "").trim()

  if (responseCode === "1") {
    await confirmOrderPayment({
      orderId: order.id,
      paymentMethod: "Card (Authorize.net)",
      transactionId: transId || undefined,
    })
    return { ok: true, orderNumber: order.orderNumber, transId }
  }

  if (responseCode === "4") {
    // Held for review by Authorize.net fraud filter
    return { ok: true, orderNumber: order.orderNumber, transId, held: true }
  }

  const errorCode = String(tr?.errors?.[0]?.errorCode || "").trim()
  const rawErrorText =
    tr?.errors?.[0]?.errorText ||
    tr?.messages?.[0]?.description ||
    "Your card was declined. Please check your card details or try another card."

  const avsMismatch =
    errorCode === "27" || /\bAVS\b/i.test(rawErrorText) || /address verification/i.test(rawErrorText)

  const errorText = avsMismatch
    ? "Address verification (AVS) failed: your billing address does not match your card. Please enter your card's exact billing street address and ZIP code below and try again."
    : rawErrorText

  console.warn("[authorizenet] Card charge declined:", {
    orderNumber: order.orderNumber,
    responseCode,
    errorCode,
    avsMismatch,
    errorText: rawErrorText,
  })

  return { ok: false, error: errorText, ...(avsMismatch ? { avsMismatch: true } : {}) }
}
