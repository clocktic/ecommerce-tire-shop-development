import { NextRequest, NextResponse } from "next/server"
import { isAdmin } from "@/lib/admin-auth"
import { buildQuickbooksAuthUrl, isQuickbooksConfigured } from "@/lib/quickbooks"

export async function GET(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.redirect(new URL("/admin", req.url))
  }
  if (!isQuickbooksConfigured()) {
    return NextResponse.redirect(new URL("/admin/payments?quickbooks=missing_secret", req.url))
  }
  return NextResponse.redirect(buildQuickbooksAuthUrl())
}
