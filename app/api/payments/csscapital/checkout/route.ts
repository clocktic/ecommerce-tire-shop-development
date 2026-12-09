import { NextResponse } from "next/server"
import { createCssCapitalPayment, customerIp } from "@/lib/payments/csscapital"
import { isPaymentMethodEnabled } from "@/lib/payments/settings"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function POST(request: Request) {
  if (!(await isPaymentMethodEnabled("csscapital", "eu"))) {
    return NextResponse.json({ ok: false, error: "Card checkout is currently disabled" }, { status: 410 })
  }
  const ip = customerIp(request.headers)
  if (!ip) {
    return NextResponse.json({ ok: false, error: "Payment could not be started" }, { status: 400 })
  }
  try {
    const body = (await request.json()) as { orderNumber?: unknown }
    const orderNumber = typeof body.orderNumber === "string" ? body.orderNumber.trim() : ""
    if (!/^TS-[A-Z]{2}-[A-Z0-9]{6}$/.test(orderNumber)) {
      return NextResponse.json({ ok: false, error: "Missing orderNumber" }, { status: 400 })
    }
    const result = await createCssCapitalPayment(orderNumber, ip)
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 400 })
    }
    return NextResponse.json({ ok: true, forwardUrl: result.forwardUrl })
  } catch {
    return NextResponse.json({ ok: false, error: "Payment could not be started" }, { status: 500 })
  }
}
