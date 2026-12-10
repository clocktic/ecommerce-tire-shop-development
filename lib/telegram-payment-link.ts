import "server-only"

import crypto from "crypto"
import { and, eq } from "drizzle-orm"
import { COMPANY } from "@/lib/company"
import { db } from "@/lib/db"
import { manualTransferRequests } from "@/lib/db/schema"
import { formatPrice, type Market } from "@/lib/markets"
import { sendPaymentLink } from "@/lib/payments/manual-transfers"
import { parsePaymentLinkUrl } from "@/lib/payments/manual-transfers-types"
import { escapeHtml, type TelegramOrderItem } from "@/lib/telegram"

type TelegramFrom = { id: number; is_bot?: boolean; first_name?: string; username?: string }

export type PaymentLinkTelegramMessage = {
  message_id: number
  chat: { id: number | string; type?: string }
  from?: TelegramFrom
  text?: string
  caption?: string
  reply_to_message?: { message_id: number; text?: string; caption?: string }
}

export type PaymentLinkTelegramUpdate = {
  update_id: number
  message?: PaymentLinkTelegramMessage
}

function readList(key: string): string[] {
  return (process.env[key] ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
}

export function getPaymentLinkBotCredentials(): {
  token?: string
  chatIds: string[]
  operatorIds: string[]
} {
  const token = process.env.TELEGRAM_PAYMENT_BOT_TOKEN?.trim() || undefined
  return {
    token,
    chatIds: readList("TELEGRAM_PAYMENT_CHAT_ID"),
    operatorIds: readList("TELEGRAM_PAYMENT_OPERATOR_IDS"),
  }
}

export function isTelegramPaymentBotConfigured(): boolean {
  const { token, chatIds } = getPaymentLinkBotCredentials()
  return Boolean(token && chatIds.length > 0)
}

export function paymentLinkWebhookSecret(): string | null {
  const explicit = process.env.TELEGRAM_PAYMENT_WEBHOOK_SECRET?.trim()
  if (explicit) return explicit
  const base = process.env.BETTER_AUTH_SECRET?.trim()
  if (!base) return null
  return crypto.createHmac("sha256", base).update("telegram-payment-link-webhook").digest("hex")
}

export function paymentLinkWebhookAuthorized(header: string | null): boolean {
  const expected = paymentLinkWebhookSecret()
  if (!expected || !header) return false
  const left = Buffer.from(header)
  const right = Buffer.from(expected)
  return left.length === right.length && crypto.timingSafeEqual(left, right)
}

function webhookUrl(): string {
  return `${COMPANY.url.replace(/\/$/, "")}/api/telegram/payment-link/webhook`
}

async function telegramApi(
  method: string,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; description?: string; result?: unknown }> {
  const { token } = getPaymentLinkBotCredentials()
  if (!token) return { ok: false, description: "TELEGRAM_PAYMENT_BOT_TOKEN не задан" }
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  })
  const json = (await response.json().catch(() => null)) as
    | { ok?: boolean; description?: string; result?: unknown }
    | null
  if (!response.ok || !json?.ok) {
    return { ok: false, description: json?.description ?? `HTTP ${response.status}` }
  }
  return { ok: true, result: json.result }
}

async function reply(chatId: number | string, html: string, replyTo?: number): Promise<void> {
  await telegramApi("sendMessage", {
    chat_id: chatId,
    text: html,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(replyTo ? { reply_to_message_id: replyTo } : {}),
  }).catch((error: unknown) => {
    console.error("[payment-link-bot] reply failed:", error instanceof Error ? error.message : "send failed")
  })
}

export async function registerPaymentLinkWebhook(): Promise<{ ok: true } | { ok: false; error: string }> {
  const secret = paymentLinkWebhookSecret()
  if (!secret) return { ok: false, error: "Не задан секрет подписи webhook" }
  const result = await telegramApi("setWebhook", {
    url: webhookUrl(),
    secret_token: secret,
    allowed_updates: ["message"],
    drop_pending_updates: false,
  })
  return result.ok ? { ok: true } : { ok: false, error: result.description ?? "Не удалось подключить webhook" }
}

export async function notifyPaymentLinkRequest(input: {
  requestId: string
  orderNumber: string
  market: Market
  lang: string
  customerName: string
  email: string
  phone: string
  address: string
  postalCode: string
  city: string
  region?: string | null
  country: string
  subtotalCents: number
  discountCents: number
  shippingCents: number
  totalCents: number
  items: TelegramOrderItem[]
  customerNote?: string | null
}): Promise<void> {
  try {
    const { token, chatIds, operatorIds } = getPaymentLinkBotCredentials()
    if (!token || chatIds.length === 0) {
      console.error("[payment-link-bot] skipped: bot token or chat id is missing")
      return
    }
    const money = (cents: number) => formatPrice(cents, input.market, input.market === "us" ? "en-US" : "de-DE")
    const destination = [input.address, [input.postalCode, input.city].filter(Boolean).join(" "), input.region, input.country]
      .filter(Boolean)
      .join(", ")
    const itemLines = input.items.map((item) => {
      const label = item.brandName ? `${item.brandName} ${item.productName}` : item.productName
      return `• ${item.quantity} × ${escapeHtml(label)} — <b>${escapeHtml(money(item.lineTotalCents))}</b>`
    })
    const text = [
      `<b>Нужен Payment Link · ${escapeHtml(input.orderNumber)}</b>`,
      `<b>Заявка:</b> <code>plreq:${escapeHtml(input.requestId)}</code>`,
      `<b>Магазин:</b> ${escapeHtml(input.market.toUpperCase())} (${escapeHtml(input.lang.toUpperCase())})`,
      ``,
      `<b>Покупатель:</b> ${escapeHtml(input.customerName)}`,
      `<b>Email:</b> ${escapeHtml(input.email)}`,
      `<b>Телефон:</b> ${escapeHtml(input.phone)}`,
      `<b>Адрес:</b> ${escapeHtml(destination)}`,
      ``,
      `<b>Состав:</b>`,
      ...itemLines,
      ``,
      `<b>Подытог:</b> ${escapeHtml(money(input.subtotalCents))}`,
      ...(input.discountCents > 0 ? [`<b>Скидка клуба:</b> −${escapeHtml(money(input.discountCents))}`] : []),
      `<b>Доставка:</b> ${input.shippingCents === 0 ? "Бесплатно" : escapeHtml(money(input.shippingCents))}`,
      `<b>К оплате:</b> <b>${escapeHtml(money(input.totalCents))}</b>`,
      ...(input.customerNote ? [``, `<b>Комментарий:</b> ${escapeHtml(input.customerNote)}`] : []),
      ``,
      `Создайте ссылку в Stripe на эту сумму и <b>ответьте на это сообщение</b> одной HTTPS-ссылкой.`,
      `Ссылка уйдёт покупателю в личный кабинет, на почту и в PDF-инвойс.`,
      operatorIds.length === 0
        ? `<i>Список операторов пуст. Ссылку пока не примет никто.</i>`
        : `<i>Ответить ссылкой могут только разрешённые операторы.</i>`,
    ].join("\n")

    for (const chatId of chatIds) {
      const sent = await telegramApi("sendMessage", {
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      })
      if (!sent.ok) console.error("[payment-link-bot] request not delivered:", sent.description)
    }
  } catch (error) {
    console.error("[payment-link-bot] notify failed:", error instanceof Error ? error.message : "notify failed")
  }
}

function extractUrls(text: string): string[] {
  const matches = text.match(/https:\/\/[^\s<>"']+/gi) ?? []
  const urls = matches
    .map((raw) => parsePaymentLinkUrl(raw.replace(/[),.;]+$/g, "")))
    .filter((url): url is string => Boolean(url))
  return [...new Set(urls)]
}

function requestIdFrom(text: string): string | null {
  return text.match(/plreq:([a-z0-9_]+)/i)?.[1] ?? null
}

function orderNumberFrom(text: string): string | null {
  return text.match(/TS-[A-Z]{2}-[A-Z0-9]{6}/)?.[0] ?? null
}

function isAllowedChat(chatId: number | string): boolean {
  return getPaymentLinkBotCredentials().chatIds.includes(String(chatId).trim())
}

function isAllowedOperator(userId: number | undefined): boolean {
  if (!userId) return false
  const { operatorIds } = getPaymentLinkBotCredentials()
  return operatorIds.includes(String(userId))
}

export async function handlePaymentLinkTelegramUpdate(update: PaymentLinkTelegramUpdate): Promise<void> {
  const msg = update.message
  if (!msg || msg.from?.is_bot) return
  const text = (msg.text ?? msg.caption ?? "").trim()
  if (!text) return

  const privateChat = msg.chat.type === "private" || !msg.chat.type
  const command = text.split(/\s+/)[0]?.split("@")[0]
  if (command === "/id" || command === "/start" || command === "/help") {
    if (!privateChat && !isAllowedChat(msg.chat.id)) return
    const { operatorIds } = getPaymentLinkBotCredentials()
    await reply(
      msg.chat.id,
      [
        `<b>Payment Link bot</b>`,
        `<b>Ваш user id:</b> <code>${msg.from?.id ?? "—"}</code>`,
        `<b>Chat id:</b> <code>${msg.chat.id}</code>`,
        ``,
        `Ответьте на заявку одной HTTPS-ссылкой. Ссылка уйдёт покупателю в кабинет, на почту и в PDF.`,
        operatorIds.length === 0
          ? `Добавьте user id в TELEGRAM_PAYMENT_OPERATOR_IDS, иначе ссылку бот не примет.`
          : `Принимаются ответы только от разрешённых операторов.`,
      ].join("\n"),
      msg.message_id,
    )
    return
  }

  if (!isAllowedChat(msg.chat.id)) return
  if (getPaymentLinkBotCredentials().operatorIds.length === 0) {
    await reply(msg.chat.id, `Список операторов пуст. Ссылка не отправлена.`, msg.message_id)
    return
  }
  if (!isAllowedOperator(msg.from?.id)) {
    await reply(msg.chat.id, `Нет доступа. Ссылку может отправить только разрешённый оператор.`, msg.message_id)
    return
  }

  const replied = msg.reply_to_message?.text ?? msg.reply_to_message?.caption ?? ""
  const requestId = requestIdFrom(replied) ?? requestIdFrom(text)
  const orderNumber = orderNumberFrom(replied) ?? orderNumberFrom(text)
  const urls = extractUrls(text)
  if (urls.length !== 1) {
    await reply(
      msg.chat.id,
      urls.length === 0
        ? `В ответе нет HTTPS-ссылки. Ответьте на заявку одной ссылкой Stripe.`
        : `В ответе несколько ссылок. Отправьте одну.`,
      msg.message_id,
    )
    return
  }
  if (!requestId && !orderNumber) {
    await reply(msg.chat.id, `Ответьте на сообщение заявки, чтобы ссылка привязалась к заказу.`, msg.message_id)
    return
  }

  const [row] = await db
    .select()
    .from(manualTransferRequests)
    .where(
      requestId
        ? and(eq(manualTransferRequests.id, requestId), eq(manualTransferRequests.method, "payment_link"))
        : and(eq(manualTransferRequests.orderNumber, orderNumber!), eq(manualTransferRequests.method, "payment_link")),
    )
    .limit(1)
  if (!row || row.method !== "payment_link") {
    await reply(msg.chat.id, `Заявка Payment Link не найдена.`, msg.message_id)
    return
  }

  const sent = await sendPaymentLink({ requestId: row.id, paymentLinkUrl: urls[0] })
  if (!sent.ok) {
    await reply(msg.chat.id, `Ссылка не отправлена: ${escapeHtml(sent.error)}`, msg.message_id)
    return
  }
  await reply(
    msg.chat.id,
    sent.emailSent
      ? `Ссылка по заказу <b>${escapeHtml(row.orderNumber)}</b> ушла в личный кабинет, на почту и в PDF-инвойс.`
      : `Ссылка сохранена в личном кабинете заказа <b>${escapeHtml(row.orderNumber)}</b>, но письмо не ушло. Проверьте почту.`,
    msg.message_id,
  )
}

export async function testPaymentLinkBot(): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const { token, chatIds, operatorIds } = getPaymentLinkBotCredentials()
  if (!token) return { ok: false, error: "TELEGRAM_PAYMENT_BOT_TOKEN не задан" }
  if (chatIds.length === 0) return { ok: false, error: "TELEGRAM_PAYMENT_CHAT_ID не задан" }
  const hooked = await registerPaymentLinkWebhook()
  if (!hooked.ok) return hooked
  const sent = await telegramApi("sendMessage", {
    chat_id: chatIds[0],
    text: [
      `<b>Тест · Payment Link bot</b>`,
      `Бот подключён. Заявки на ссылку будут приходить сюда.`,
      `Ответить ссылкой могут user id: ${operatorIds.length > 0 ? operatorIds.map((id) => `<code>${escapeHtml(id)}</code>`).join(", ") : "список пуст"}.`,
      `Команда /id показывает ваш user id и chat id.`,
    ].join("\n"),
    parse_mode: "HTML",
    disable_web_page_preview: true,
  })
  if (!sent.ok) return { ok: false, error: sent.description ?? "Тест не отправлен" }
  return {
    ok: true,
    message:
      operatorIds.length > 0
        ? "Тест отправлен, webhook Payment Link подключён"
        : "Тест отправлен, но список операторов пуст — ссылки бот не примет",
  }
}
