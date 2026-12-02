import { NextResponse } from "next/server"
import { ilike } from "drizzle-orm"
import { db } from "@/lib/db"
import { orders } from "@/lib/db/schema"
import {
  getAuthorizeNetTransactionDetails,
  isAuthorizeNetStatusPaid,
  markAuthorizeNetOrderRefunded,
  verifyAuthorizeNetWebhookSignature,
} from "@/lib/payments/authorizenet"
import { confirmOrderPayment } from "@/lib/payments/confirm"

const PAYMENT_CAPTURED_EVENTS = new Set([
  "net.authorize.payment.authcapture.created",
  "net.authorize.payment.capture.created",
  "net.authorize.payment.priorAuthCapture.created",
])

const REFUND_EVENTS = new Set([
  "net.authorize.payment.refund.created",
  "net.authorize.payment.void.created",
])

export async function POST(request: Request) {
  const rawBody = await request.text()
  const sigHeader = request.headers.get("x-anet-signature")

  if (!verifyAuthorizeNetWebhookSignature(rawBody, sigHeader)) {
    console.warn("[authorizenet] Invalid webhook signature")
    return NextResponse.json({ ok: false, error: "Invalid signature" }, { status: 401 })
  }

  let event: {
    eventType?: string
    payload?: {
      id?: string
      responseCode?: number
      invoiceNumber?: string
      authAmount?: number
    }
  }
  try {
    event = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 })
  }

  const eventType = event.eventType || ""
  const transId = event.payload?.id ? String(event.payload.id).trim() : ""

  if (!transId) {
    return NextResponse.json({ ok: true, ignored: true })
  }

  if (PAYMENT_CAPTURED_EVENTS.has(eventType)) {
    const details = await getAuthorizeNetTransactionDetails(transId)
    if (!details.ok) {
      console.error("[authorizenet] Failed to fetch tx details for webhook:", transId, details.error)
      return NextResponse.json({ ok: true })
    }

    const { tx } = details
    if (tx.responseCode !== 1 || !isAuthorizeNetStatusPaid(tx.transactionStatus)) {
      return NextResponse.json({ ok: true, ignored: "not_approved" })
    }

    const orderNumber = tx.invoiceNumber || event.payload?.invoiceNumber?.trim() || null
    if (!orderNumber) {
      console.warn("[authorizenet] Webhook tx missing invoiceNumber:", transId)
      return NextResponse.json({ ok: true })
    }

    const [order] = await db
      .select()
      .from(orders)
      .where(ilike(orders.orderNumber, orderNumber))
      .limit(1)

    if (!order) {
      console.warn("[authorizenet] Order not found for webhook invoiceNumber:", orderNumber)
      return NextResponse.json({ ok: true })
    }

    const paidCents = tx.authAmountCents || tx.settleAmountCents
    if (paidCents > 0 && Math.abs(paidCents - order.totalCents) > 5) {
      console.warn("[authorizenet] Amount mismatch on webhook:", {
        orderNumber: order.orderNumber,
        expected: order.totalCents,
        paidCents,
      })
      return NextResponse.json({ ok: true, ignored: "amount_mismatch" })
    }

    await confirmOrderPayment({
      orderId: order.id,
      paymentMethod: "Card (Authorize.net)",
      transactionId: tx.transId,
    })

    return NextResponse.json({ ok: true, confirmed: order.orderNumber })
  }

  if (REFUND_EVENTS.has(eventType)) {
    const details = await getAuthorizeNetTransactionDetails(transId)
    const orderNumber =
      (details.ok ? details.tx.invoiceNumber : null) ||
      event.payload?.invoiceNumber?.trim() ||
      null
    if (orderNumber) {
      await markAuthorizeNetOrderRefunded(orderNumber)
    }
    return NextResponse.json({ ok: true, refunded: orderNumber })
  }

  return NextResponse.json({ ok: true, ignored: eventType })
}
