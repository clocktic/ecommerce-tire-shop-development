import { NextResponse } from "next/server"
import { confirmQuickBooksPayment } from "@/lib/payments/manual-transfers"
import { paidOrderIdsFromQuickBooksEvent, verifyQuickBooksWebhook } from "@/lib/quickbooks"

export async function POST(request: Request) {
  const rawBody = await request.text()
  if (!verifyQuickBooksWebhook(rawBody, request.headers.get("intuit-signature"))) {
    return NextResponse.json({ ok: false }, { status: 401 })
  }
  let payload: unknown = {}
  try {
    payload = rawBody ? JSON.parse(rawBody) : {}
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 })
  }
  const orderIds = await paidOrderIdsFromQuickBooksEvent(payload).catch((error: unknown) => {
    console.error("[quickbooks] webhook failed:", error instanceof Error ? error.message : "webhook failed")
    return []
  })
  for (const orderId of orderIds) {
    await confirmQuickBooksPayment(orderId).catch((error: unknown) => {
      console.error("[quickbooks] confirm failed:", error instanceof Error ? error.message : "confirm failed")
    })
  }
  return NextResponse.json({ ok: true })
}
