import { NextResponse } from "next/server"
import {
  handlePaymentLinkTelegramUpdate,
  paymentLinkWebhookAuthorized,
  type PaymentLinkTelegramUpdate,
} from "@/lib/telegram-payment-link"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  if (!paymentLinkWebhookAuthorized(request.headers.get("x-telegram-bot-api-secret-token"))) {
    return NextResponse.json({ ok: false }, { status: 401 })
  }
  const update = (await request.json().catch(() => null)) as PaymentLinkTelegramUpdate | null
  if (!update || typeof update.update_id !== "number") {
    return NextResponse.json({ ok: false }, { status: 400 })
  }
  try {
    await handlePaymentLinkTelegramUpdate(update)
  } catch (error) {
    console.error("[payment-link-bot] webhook error:", error instanceof Error ? error.message : "webhook failed")
  }
  return NextResponse.json({ ok: true })
}
