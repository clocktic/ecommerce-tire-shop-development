"use server"

import { headers } from "next/headers"
import { getSessionUser } from "@/lib/auth"
import { offerFor, localizeProduct } from "@/lib/catalog"
import { getProductBySlug } from "@/lib/catalog/queries"
import { db } from "@/lib/db"
import { orderItems, orders } from "@/lib/db/schema"
import { sendMail, sendStoreInboxMail } from "@/lib/email"
import { invoiceEmailNote, tryInvoiceAttachment } from "@/lib/invoices/pdf"
import { newId, newOrderNumber } from "@/lib/ids"
import { localeMeta, parseStore } from "@/lib/i18n/config"
import { extrasFor } from "@/lib/i18n/extras"
import { fmt } from "@/lib/i18n/fmt"
import { MARKETS, formatPrice } from "@/lib/markets"
import { computeMemberDiscountCents } from "@/lib/member-discount"
import {
  buildAuthorizeNetRedirectUrl,
  isAuthorizeNetConfigured,
} from "@/lib/payments/authorizenet"
import { createCssCapitalPayment, customerIp } from "@/lib/payments/csscapital"
import { toE164 } from "@/lib/payments/csscapital-shared"
import { createNgeniusHostedOrder } from "@/lib/payments/ngenius"
import { createRedsysPayment, isRedsysConfigured } from "@/lib/payments/redsys"
import { buildOrderNotes, SEPA_CHECKOUT_ENABLED, SEPA_NOTE_TAG } from "@/lib/payments/sepa"
import { createShopifyCheckoutSession } from "@/lib/payments/shopify"
import { createSquarePaymentLink } from "@/lib/payments/square"
import { createZenHostedForm } from "@/lib/payments/zen"
import { getPaymentSettings } from "@/lib/payments/settings"
import { isMethodEnabledForMarket } from "@/lib/payments/settings-types"
import {
  createManualTransferRequest,
  getManualTransferSettings,
  issueDefaultBankRequisites,
  sendPaymentLink,
} from "@/lib/payments/manual-transfers"
import { paymentLinkChannel } from "@/lib/payments/payment-link-route"
import {
  getEnabledManualTransferMethods,
  MANUAL_METHOD_ADMIN_LABELS,
  type ManualTransferMethod,
} from "@/lib/payments/manual-transfers-types"
import { COMPANY } from "@/lib/company"
import { createQuickBooksInvoiceForOrder } from "@/lib/quickbooks"
import { POLICIES } from "@/lib/policies"
import { notifyTelegramNewOrder } from "@/lib/telegram"
import { notifyPaymentLinkRequest } from "@/lib/telegram-payment-link"

const MAX_PER_LINE = 8
const MAX_PER_ORDER = 24
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type PlaceOrderInput = {
  market: string
  lang: string
  lines: { slug: string; quantity: number }[]
  email: string
  phone: string
  firstName: string
  lastName: string
  address: string
  postal: string
  city: string
  state?: string
  country: string
  accepted: boolean
  paymentProvider?:
    | "authorizenet"
    | "square"
    | "zen"
    | "ngenius"
    | "csscapital"
    | "redsys"
    | "shopify"
    | "paypal"
    | "stripe"
    | "sepa"
    | "manual_ach"
    | "manual_zelle"
    | "manual_wire"
    | "manual_payment_link"
  manualTransferNote?: string
}

export type PlaceOrderResult =
  | { ok: true; orderNumber: string; forwardUrl?: string }
  | { ok: false }

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : ""
}

export async function placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  const store = parseStore(String(input.market), String(input.lang))
  if (!store || input.accepted !== true || !Array.isArray(input.lines) || input.lines.length === 0) return { ok: false }

  const email = text(input.email, 200).toLowerCase()
  const fields = {
    phone: text(input.phone, 40),
    firstName: text(input.firstName, 80),
    lastName: text(input.lastName, 80),
    address: text(input.address, 200),
    postal: text(input.postal, 20),
    city: text(input.city, 100),
    state: text(input.state, 60),
    country: text(input.country, 2).toUpperCase(),
  }
  if (!EMAIL_RE.test(email) || !fields.phone || !fields.firstName || !fields.lastName || !fields.address || !fields.postal || !fields.city) {
    return { ok: false }
  }
  if (!MARKETS[store.market].shipsTo.some((c) => c.code === fields.country)) return { ok: false }

  // Merge duplicate slugs, then cap per line and per order.
  const merged = new Map<string, number>()
  for (const line of input.lines) {
    const qty = Number(line?.quantity)
    if (typeof line?.slug !== "string" || !Number.isInteger(qty) || qty < 1) return { ok: false }
    merged.set(line.slug, (merged.get(line.slug) ?? 0) + qty)
  }
  let totalQty = 0
  const items: (typeof orderItems.$inferInsert)[] = []
  const orderId = newId("ord")
  for (const [slug, quantity] of merged) {
    if (quantity > MAX_PER_LINE) return { ok: false }
    totalQty += quantity
    const base = await getProductBySlug(slug)
    if (!base) return { ok: false }
    const offer = offerFor(base, store.market)
    if (!offer || offer.availability === "out_of_stock") return { ok: false }
    const product = localizeProduct(base, store)
    items.push({
      id: newId("itm"),
      orderId,
      productSlug: slug,
      productName: product.name,
      brandName: product.brand,
      image: product.images[0] ?? null,
      unitPriceCents: offer.priceCents,
      quantity,
      lineTotalCents: offer.priceCents * quantity,
    })
  }
  if (totalQty > MAX_PER_ORDER) return { ok: false }

  const subtotalCents = items.reduce((sum, i) => sum + i.lineTotalCents, 0)
  const shippingCents = POLICIES[store.market].shipping.rateCents
  const reqHeaders = await headers()
  const user = await getSessionUser(reqHeaders)
  const discountCents = computeMemberDiscountCents(subtotalCents, Boolean(user))
  const totalCents = Math.max(0, subtotalCents - discountCents) + shippingCents
  const orderNumber = newOrderNumber(store.market)

  const [paymentSettings, manualTransferSettings] = await Promise.all([
    getPaymentSettings(),
    getManualTransferSettings(),
  ])
  const requestedManualMethod: ManualTransferMethod | null =
    input.paymentProvider === "manual_ach"
      ? "ach"
      : input.paymentProvider === "manual_zelle"
        ? "zelle"
        : input.paymentProvider === "manual_wire"
          ? "wire"
          : input.paymentProvider === "manual_payment_link"
            ? "payment_link"
            : null
  const enabledManualMethods = getEnabledManualTransferMethods(
    manualTransferSettings,
    store.market,
  )
  const manualMethod: ManualTransferMethod | null =
    requestedManualMethod && enabledManualMethods.includes(requestedManualMethod)
      ? requestedManualMethod
      : null
  if (requestedManualMethod && !manualMethod) {
    return { ok: false }
  }

  const wantsCssCapital = !manualMethod && input.paymentProvider === "csscapital"
  const cssPhone = wantsCssCapital ? toE164(fields.phone, fields.country) : null
  const cssIp = wantsCssCapital ? customerIp(reqHeaders) : null
  if (
    wantsCssCapital &&
    (store.market !== "eu" ||
      !isMethodEnabledForMarket(paymentSettings, "csscapital", "eu") ||
      !process.env.CSSCAPITAL_API_KEY?.trim() ||
      !cssPhone ||
      !cssIp)
  ) {
    return { ok: false }
  }

  const isSepa =
    !manualMethod &&
    isMethodEnabledForMarket(paymentSettings, "sepa", store.market) &&
    input.paymentProvider === "sepa"
  const paymentRoute =
    manualMethod === "payment_link" && store.market === "us"
      ? await paymentLinkChannel()
      : manualMethod === "payment_link"
        ? "telegram"
        : null

  await db.insert(orders).values({
    id: orderId,
    orderNumber,
    market: store.market,
    lang: store.lang,
    userId: user?.id ?? null,
    email,
    phone: fields.phone,
    status: "pending",
    subtotalCents,
    shippingCents,
    totalCents,
    currency: MARKETS[store.market].currency,
    shippingName: `${fields.firstName} ${fields.lastName}`,
    shippingAddress1: fields.address,
    shippingCity: fields.city,
    shippingRegion: fields.state || null,
    shippingPostalCode: fields.postal,
    shippingCountry: fields.country,
    notes: buildOrderNotes([
      discountCents > 0 ? "member_discount_7pct" : null,
      isSepa ? SEPA_NOTE_TAG : null,
      manualMethod ? `manual_transfer:${manualMethod}` : null,
      paymentRoute ? `payment_route:${paymentRoute}` : null,
    ]),
  })
  await db.insert(orderItems).values(items)

  let requisitesAutoSent = false
  let paymentLinkRequestId: string | null = null
  let quickbooksLinkSent = false
  let quickbooksInvoiceWithoutLink = false
  if (manualMethod) {
    const created = await createManualTransferRequest({
      orderId,
      orderNumber,
      market: store.market,
      lang: store.lang,
      userId: user?.id ?? null,
      customerName: `${fields.firstName} ${fields.lastName}`,
      customerEmail: email,
      customerPhone: fields.phone,
      method: manualMethod,
      amountCents: totalCents,
      currency: MARKETS[store.market].currency,
      customerNote: text(input.manualTransferNote, 500) || null,
    })
    if (manualMethod === "payment_link") {
      if (paymentRoute === "quickbooks") {
        const invoice = await createQuickBooksInvoiceForOrder({
          orderId,
          orderNumber,
          email,
          customerName: `${fields.firstName} ${fields.lastName}`,
          totalCents,
          itemSummary: items.map((item) => `${item.quantity} x ${item.productName}`).join(", "),
        })
        if (invoice.url) {
          const sent = await sendPaymentLink({
            requestId: created.id,
            paymentLinkUrl: invoice.url,
            adminNotes: "Автоматическая ссылка QuickBooks",
          })
          quickbooksLinkSent = sent.ok
          requisitesAutoSent = sent.ok && sent.emailSent
        } else if (invoice.created) {
          quickbooksInvoiceWithoutLink = true
          console.error("[quickbooks] invoice created without a payment link:", orderNumber)
        }
      }
      if (!quickbooksLinkSent && !quickbooksInvoiceWithoutLink) paymentLinkRequestId = created.id
    } else {
      const issued = await issueDefaultBankRequisites(created.id).catch((error: unknown) => {
        console.error("[transfers] auto requisites failed:", error)
        return { ok: false as const, error: "send failed" }
      })
      requisitesAutoSent = issued.ok && issued.emailSent
      if (!issued.ok) console.error("[transfers] auto requisites skipped:", orderNumber, issued.error)
    }
  }

  const isPayPal =
    !manualMethod &&
    isMethodEnabledForMarket(paymentSettings, "paypal", store.market) &&
    input.paymentProvider === "paypal"
  const isAuthorizeNet =
    !manualMethod &&
    isMethodEnabledForMarket(paymentSettings, "authorizenet", store.market) &&
    isAuthorizeNetConfigured() &&
    !isSepa &&
    !isPayPal &&
    input.paymentProvider === "authorizenet"
  const isCssCapital = wantsCssCapital
  const isRedsys =
    !manualMethod &&
    store.market === "eu" &&
    isMethodEnabledForMarket(paymentSettings, "redsys", "eu") &&
    isRedsysConfigured() &&
    !isSepa &&
    !isCssCapital &&
    input.paymentProvider === "redsys"
  const isNgenius =
    !manualMethod &&
    isMethodEnabledForMarket(paymentSettings, "ngenius", store.market) &&
    !isSepa &&
    !isAuthorizeNet &&
    !isCssCapital &&
    !isRedsys &&
    (input.paymentProvider === "ngenius" || input.paymentProvider === undefined)
  const isSquare =
    !manualMethod &&
    isMethodEnabledForMarket(paymentSettings, "square", store.market) &&
    !isPayPal &&
    !isAuthorizeNet &&
    input.paymentProvider === "square"
  const isZen =
    !manualMethod &&
    isMethodEnabledForMarket(paymentSettings, "zen", store.market) &&
    !isPayPal &&
    !isAuthorizeNet &&
    input.paymentProvider === "zen"
  const isShopify =
    !manualMethod &&
    isMethodEnabledForMarket(paymentSettings, "shopify", store.market) &&
    !isPayPal &&
    !isAuthorizeNet &&
    !isNgenius &&
    !isCssCapital &&
    !isRedsys &&
    input.paymentProvider !== "csscapital" &&
    input.paymentProvider !== "redsys" &&
    !isSepa &&
    !isZen &&
    !isSquare

  const authorizeNetForwardUrl = isAuthorizeNet
    ? buildAuthorizeNetRedirectUrl(orderNumber)
    : null

  const redsysSession = isRedsys
    ? await createRedsysPayment(orderNumber)
    : ({ ok: false as const, error: "Skipped" })

  const cssCapitalSession = isCssCapital && cssIp
    ? await createCssCapitalPayment(orderNumber, cssIp)
    : ({ ok: false as const, error: "Skipped" })

  const ngeniusSession = isNgenius
    ? await createNgeniusHostedOrder(orderNumber)
    : ({ ok: false as const, error: "Skipped" })

  const squareSession = isSquare
    ? await createSquarePaymentLink(orderNumber)
    : ({ ok: false as const, error: "Skipped" })

  const zenSession = isZen
    ? await createZenHostedForm(orderNumber)
    : ({ ok: false as const, error: "Skipped" })

  const shopifySession = isShopify
    ? await createShopifyCheckoutSession(orderNumber)
    : ({ ok: false as const, error: "Skipped" })

  const meta = localeMeta(store)
  const x = extrasFor(meta.content)
  const formattedTotal = formatPrice(totalCents, store.market, meta.intlLocale)
  const customerName = `${fields.firstName} ${fields.lastName}`
  const invoiceAttachment = manualMethod && !requisitesAutoSent
    ? await tryInvoiceAttachment({
        orderNumber,
        issuedAt: new Date(),
        market: store.market,
        orderStatus: "pending",
        customerName,
        customerEmail: email,
        customerPhone: fields.phone,
        shipTo: {
          name: customerName,
          line1: fields.address,
          city: fields.city,
          region: fields.state || null,
          postalCode: fields.postal,
          country: fields.country,
        },
        items: items.map((item) => ({
          name: item.productName,
          brand: item.brandName ?? null,
          quantity: item.quantity,
          unitPriceCents: item.unitPriceCents,
          lineTotalCents: item.lineTotalCents,
        })),
        subtotalCents,
        shippingCents,
        totalCents,
        payment: {
          method: manualMethod,
          status: "pending_details",
          reference: orderNumber,
          instructions: null,
          paymentLinkUrl: null,
          fields: [],
        },
      })
    : null
  await Promise.all([
    sendMail({
      to: email,
      template: "order",
      store,
      details: { orderNumber, subtotalCents, discountCents, shippingCents, totalCents, items },
      subject: fmt(x.email.orderSubject, { number: orderNumber }),
      paragraphs: invoiceAttachment ? [invoiceEmailNote(store.lang)] : [],
      attachments: invoiceAttachment ? [invoiceAttachment] : undefined,
      signoff: x.email.signoff,
    }),
    sendStoreInboxMail({
      customerName: `${fields.firstName} ${fields.lastName}`,
      customerEmail: email,
      subject: manualMethod
        ? `[${requisitesAutoSent ? "Реквизиты отправлены" : "Заявка на реквизиты"} · ${MANUAL_METHOD_ADMIN_LABELS[manualMethod]}] ${orderNumber} — ${formattedTotal} (${store.market.toUpperCase()})`
        : `[Новый заказ] ${orderNumber} — ${formattedTotal} (${store.market.toUpperCase()})`,
      paragraphs: [
        manualMethod
          ? quickbooksLinkSent
            ? `Покупателю автоматически отправлена ссылка QuickBooks по заказу ${orderNumber} на сумму ${formattedTotal}. В Telegram-бот заявка не уходила.`
            : quickbooksInvoiceWithoutLink
              ? `Инвойс QuickBooks по заказу ${orderNumber} создан, но ссылка на оплату не пришла. В Telegram-бот заявка не уходила, чтобы не было двух оплат.`
            : requisitesAutoSent
            ? `Покупателю автоматически отправлены реквизиты (${MANUAL_METHOD_ADMIN_LABELS[manualMethod]}) и PDF-инвойс по заказу ${orderNumber} на сумму ${formattedTotal}.`
            : paymentLinkRequestId
              ? `Заказ ${orderNumber} на сумму ${formattedTotal} ушёл в Telegram-бот. Ссылку пришлёт оператор.`
              : `Покупатель запросил реквизиты для оплаты (${MANUAL_METHOD_ADMIN_LABELS[manualMethod]}) по заказу ${orderNumber} на сумму ${formattedTotal}. Автоотправка не выполнена — выдайте реквизиты вручную.`
          : `Оформлен новый заказ ${orderNumber} на сумму ${formattedTotal}.`,
        `Покупатель: ${fields.firstName} ${fields.lastName} <${email}>`,
        `Телефон: ${fields.phone}`,
        `Адрес доставки: ${[fields.address, `${fields.postal} ${fields.city}`, fields.state || null, fields.country].filter(Boolean).join(", ")}`,
        ...(manualMethod && text(input.manualTransferNote, 500)
          ? [`Комментарий покупателя: ${text(input.manualTransferNote, 500)}`]
          : []),
        `Состав заказа:\n${items.map((i) => `• ${i.quantity} × ${i.productName} (${formatPrice(i.lineTotalCents, store.market, meta.intlLocale)})`).join("\n")}`,
      ],
      ...(manualMethod && !requisitesAutoSent
        ? { cta: { label: "Выдать реквизиты в админке", href: `${COMPANY.url}/admin/transfers` } }
        : {}),
    }),
    notifyTelegramNewOrder({
      orderNumber,
      market: store.market,
      lang: store.lang,
      customerName: `${fields.firstName} ${fields.lastName}`,
      email,
      phone: fields.phone,
      address: fields.address,
      postalCode: fields.postal,
      city: fields.city,
      region: fields.state || null,
      country: fields.country,
      subtotalCents,
      discountCents,
      shippingCents,
      totalCents,
      items: items.map((i) => ({
        productName: i.productName,
        brandName: i.brandName,
        quantity: i.quantity,
        lineTotalCents: i.lineTotalCents,
      })),
      paymentMethod: manualMethod
        ? `Заявка на реквизиты (${MANUAL_METHOD_ADMIN_LABELS[manualMethod]})`
        : isSepa
          ? "SEPA Bank Transfer"
          : isPayPal
            ? "PayPal Checkout"
            : authorizeNetForwardUrl
              ? "Card (Authorize.net)"
              : squareSession.ok
                ? "Square Checkout"
                : zenSession.ok
                  ? "Card (Zen Payments)"
                  : cssCapitalSession.ok
                    ? "Card (CSS Capital)"
                    : redsysSession.ok
                      ? "Card (Redsys)"
                    : ngeniusSession.ok
                    ? "Card (N-Genius)"
                    : shopifySession.ok
                      ? "Shopify Checkout"
                      : "Ожидает оплаты",
      paymentStatusLabel: manualMethod
        ? `Ожидает выдачи реквизитов (${MANUAL_METHOD_ADMIN_LABELS[manualMethod]})`
        : isSepa
        ? "Ожидает банковского перевода (SEPA)"
        : isPayPal
          ? "Открыто окно оплаты (PayPal)"
          : authorizeNetForwardUrl
            ? "Перенаправлен на оплату картой (Authorize.net)"
            : squareSession.ok
              ? "Перенаправлен на оплату (Square)"
              : zenSession.ok
                ? "Перенаправлен на оплату картой (Zen Payments)"
                : cssCapitalSession.ok
                  ? "Перенаправлен на оплату картой (CSS Capital)"
                  : redsysSession.ok
                    ? "Перенаправлен на оплату картой (Redsys)"
                  : ngeniusSession.ok
                  ? "Перенаправлен на оплату картой (N-Genius)"
                  : shopifySession.ok
                    ? "Перенаправлен на оплату (Shopify Checkout)"
                    : "Ожидает оплаты",
    }),
  ])

  if (paymentLinkRequestId) {
    await notifyPaymentLinkRequest({
      requestId: paymentLinkRequestId,
      orderNumber,
      market: store.market,
      lang: store.lang,
      customerName: `${fields.firstName} ${fields.lastName}`,
      email,
      phone: fields.phone,
      address: fields.address,
      postalCode: fields.postal,
      city: fields.city,
      region: fields.state || null,
      country: fields.country,
      subtotalCents,
      discountCents,
      shippingCents,
      totalCents,
      items: items.map((i) => ({
        productName: i.productName,
        brandName: i.brandName,
        quantity: i.quantity,
        lineTotalCents: i.lineTotalCents,
      })),
      customerNote: text(input.manualTransferNote, 500) || null,
    })
  }

  if (authorizeNetForwardUrl) {
    return { ok: true, orderNumber, forwardUrl: authorizeNetForwardUrl }
  }

  if (squareSession.ok) {
    return { ok: true, orderNumber, forwardUrl: squareSession.forwardUrl }
  }

  if (zenSession.ok) {
    return { ok: true, orderNumber, forwardUrl: zenSession.forwardUrl }
  }

  if (cssCapitalSession.ok) {
    return { ok: true, orderNumber, forwardUrl: cssCapitalSession.forwardUrl }
  }

  if (redsysSession.ok) {
    return { ok: true, orderNumber, forwardUrl: redsysSession.forwardUrl }
  }

  if (ngeniusSession.ok) {
    return { ok: true, orderNumber, forwardUrl: ngeniusSession.forwardUrl }
  }

  if (shopifySession.ok) {
    return { ok: true, orderNumber, forwardUrl: shopifySession.forwardUrl }
  }

  return { ok: true, orderNumber }
}
