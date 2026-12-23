import { NextResponse } from "next/server"
import { handleRedsysNotification } from "@/lib/payments/redsys"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function POST(request: Request) {
  const accepted = await handleRedsysNotification(request).catch(() => false)
  return new NextResponse(accepted ? "OK" : "NOK", {
    status: accepted ? 200 : 400,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  })
}
