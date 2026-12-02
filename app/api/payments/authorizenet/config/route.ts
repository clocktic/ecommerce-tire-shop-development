import { NextResponse } from "next/server"
import { getAuthorizeNetConfig } from "@/lib/payments/authorizenet"

export async function GET() {
  const cfg = getAuthorizeNetConfig()
  const configured = Boolean(cfg.apiLoginId && cfg.clientKey && cfg.transactionKey)

  if (!configured) {
    return NextResponse.json({ ok: false, configured: false }, { status: 200 })
  }

  return NextResponse.json(
    {
      ok: true,
      configured: true,
      apiLoginId: cfg.apiLoginId,
      clientKey: cfg.clientKey,
      sandbox: cfg.sandbox,
    },
    {
      headers: {
        "Cache-Control": "private, max-age=300",
      },
    },
  )
}
