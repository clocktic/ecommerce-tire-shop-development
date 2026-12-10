import { NextResponse } from "next/server"
import { readPaymentLinkOpenToken, recordPaymentLinkOpened } from "@/lib/payments/payment-link-track"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? ""
  const requestId = readPaymentLinkOpenToken(token)
  if (!requestId) return NextResponse.json({ ok: false }, { status: 400 })
  const destination = await recordPaymentLinkOpened(requestId)
  if (!destination) return NextResponse.json({ ok: false }, { status: 404 })
  return NextResponse.redirect(destination, { status: 302 })
}
