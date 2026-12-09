import { NextResponse } from "next/server"
import { orderIdForCssPayment, syncCssPayment } from "@/lib/payments/csscapital"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const MAX_BODY = 8_192

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? ""
  if (!contentType.toLowerCase().includes("application/json")) {
    return NextResponse.json({ error: "invalid" }, { status: 400 })
  }
  const raw = await request.text()
  if (!raw || raw.length > MAX_BODY) {
    return NextResponse.json({ error: "invalid" }, { status: 400 })
  }
  let paymentId = ""
  try {
    const body = JSON.parse(raw) as { payment_id?: unknown }
    paymentId = typeof body.payment_id === "string" ? body.payment_id.trim() : ""
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 })
  }
  if (!paymentId || paymentId.length > 200) {
    return NextResponse.json({ error: "invalid" }, { status: 400 })
  }

  const orderId = await orderIdForCssPayment(paymentId)
  if (!orderId) return NextResponse.json({ ok: true })

  try {
    await syncCssPayment(orderId)
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: "retry" }, { status: 503 })
  }
}
