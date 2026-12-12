import { NextRequest, NextResponse } from "next/server"
import { exchangeQuickbooksCode, verifyQuickbooksState } from "@/lib/quickbooks"

export async function GET(req: NextRequest) {
  const origin = "https://tiresshop.net"
  const error = req.nextUrl.searchParams.get("error")
  const code = req.nextUrl.searchParams.get("code")
  const realmId = req.nextUrl.searchParams.get("realmId")
  const state = req.nextUrl.searchParams.get("state")

  if (!verifyQuickbooksState(state)) {
    return NextResponse.redirect(new URL("/admin/payments?quickbooks=bad_state", origin))
  }
  if (error || !code || !realmId) {
    return NextResponse.redirect(
      new URL(`/admin/payments?quickbooks=${encodeURIComponent(error || "missing_code")}`, origin),
    )
  }

  try {
    await exchangeQuickbooksCode(code, realmId)
    return NextResponse.redirect(new URL("/admin/payments?quickbooks=connected", origin))
  } catch (err) {
    const message = err instanceof Error ? err.message : "oauth_exchange_failed"
    return NextResponse.redirect(
      new URL(`/admin/payments?quickbooks=${encodeURIComponent(message.slice(0, 180))}`, origin),
    )
  }
}
