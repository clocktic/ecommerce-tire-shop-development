import { NextResponse } from "next/server"
import { chargeAuthorizeNetOpaqueData } from "@/lib/payments/authorizenet"

export async function POST(request: Request) {
  let body: {
    orderNumber?: string
    dataDescriptor?: string
    dataValue?: string
  }

  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400 })
  }

  const orderNumber = typeof body.orderNumber === "string" ? body.orderNumber.trim() : ""
  const dataDescriptor = typeof body.dataDescriptor === "string" ? body.dataDescriptor.trim() : ""
  const dataValue = typeof body.dataValue === "string" ? body.dataValue.trim() : ""

  if (!orderNumber || !dataDescriptor || !dataValue) {
    return NextResponse.json(
      { ok: false, error: "Missing order number or encrypted payment token." },
      { status: 400 },
    )
  }

  const forwarded = request.headers.get("x-forwarded-for") || ""
  const customerIp = forwarded.split(",")[0]?.trim() || null

  const result = await chargeAuthorizeNetOpaqueData({
    orderNumber,
    dataDescriptor,
    dataValue,
    customerIp,
  })

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 402 })
  }

  return NextResponse.json({
    ok: true,
    orderNumber: result.orderNumber,
    transId: result.transId,
    held: Boolean(result.held),
  })
}
