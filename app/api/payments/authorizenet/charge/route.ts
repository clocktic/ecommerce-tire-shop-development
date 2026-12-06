import { NextResponse } from "next/server"
import {
  chargeAuthorizeNetOpaqueData,
  type AuthorizeNetBillingAddress,
} from "@/lib/payments/authorizenet"

function sanitizeBillingAddress(raw: unknown): AuthorizeNetBillingAddress | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const str = (v: unknown, max: number) =>
    typeof v === "string" ? v.trim().slice(0, max) : ""
  const address = str(r.address, 60)
  const zip = str(r.zip, 20)
  if (!address || !zip) return null
  return {
    firstName: str(r.firstName, 50) || undefined,
    lastName: str(r.lastName, 50) || undefined,
    address,
    city: str(r.city, 40),
    state: str(r.state, 40) || undefined,
    zip,
    country: str(r.country, 60) || undefined,
  }
}

export async function POST(request: Request) {
  let body: {
    orderNumber?: string
    dataDescriptor?: string
    dataValue?: string
    billingAddress?: unknown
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
  const billingAddress = sanitizeBillingAddress(body.billingAddress)

  const result = await chargeAuthorizeNetOpaqueData({
    orderNumber,
    dataDescriptor,
    dataValue,
    customerIp,
    billingAddress,
  })

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: result.error,
        ...(result.avsMismatch ? { avsMismatch: true } : {}),
      },
      { status: 402 },
    )
  }

  return NextResponse.json({
    ok: true,
    orderNumber: result.orderNumber,
    transId: result.transId,
    held: Boolean(result.held),
  })
}
