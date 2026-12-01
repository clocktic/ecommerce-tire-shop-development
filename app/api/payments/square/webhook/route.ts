import { NextResponse } from "next/server"
import { COMPANY } from "@/lib/company"
import {
  confirmSquarePaymentByOrderId,
  verifySquareWebhookSignature,
} from "@/lib/payments/square"

type SquareWebhookEvent = {
  type?: string
  data?: {
    type?: string
    id?: string
    object?: {
      payment?: {
        id?: string
        order_id?: string
        status?: string
      }
      order_updated?: {
        order_id?: string
        state?: string
      }
      order?: {
        id?: string
        state?: string
      }
    }
  }
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text()
    const signature = request.headers.get("x-square-hmacsha256-signature")
    const notificationUrl = `${COMPANY.url}/api/payments/square/webhook`

    if (!verifySquareWebhookSignature(rawBody, signature, notificationUrl)) {
      return NextResponse.json({ ok: false, error: "Invalid signature" }, { status: 401 })
    }

    const event = JSON.parse(rawBody) as SquareWebhookEvent
    const type = event.type || ""
    const obj = event.data?.object

    if (type === "payment.updated" || type === "payment.created") {
      const payment = obj?.payment
      if (payment?.status === "COMPLETED" && payment.order_id) {
        await confirmSquarePaymentByOrderId(payment.order_id, payment.id)
      }
    } else if (type === "order.updated") {
      const orderId = obj?.order_updated?.order_id || obj?.order?.id
      const state = obj?.order_updated?.state || obj?.order?.state
      if (orderId && state === "COMPLETED") {
        await confirmSquarePaymentByOrderId(orderId)
      }
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error("[square] Webhook error:", err)
    return NextResponse.json({ ok: false }, { status: 400 })
  }
}
