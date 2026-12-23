import { NextResponse } from "next/server"
import { createRedsysPayment } from "@/lib/payments/redsys"
import { isPaymentMethodEnabled } from "@/lib/payments/settings"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function POST(request: Request) {
  if (!(await isPaymentMethodEnabled("redsys", "eu"))) {
    return NextResponse.json({ ok: false, error: "Card checkout is currently disabled" }, { status: 410 })
  }
  try {
    const body = (await request.json()) as { orderNumber?: unknown }
    const orderNumber = typeof body.orderNumber === "string" ? body.orderNumber.trim().toUpperCase() : ""
    if (!/^TS-[A-Z]{2}-[A-Z0-9]{6}$/.test(orderNumber)) {
      return NextResponse.json({ ok: false, error: "Missing orderNumber" }, { status: 400 })
    }
    const result = await createRedsysPayment(orderNumber)
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 400 })
    }
    return NextResponse.json({ ok: true, forwardUrl: result.forwardUrl })
  } catch {
    return NextResponse.json({ ok: false, error: "Payment could not be started" }, { status: 500 })
  }
}
