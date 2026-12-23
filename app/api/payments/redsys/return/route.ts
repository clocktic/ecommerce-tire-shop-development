import { eq } from "drizzle-orm"
import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { orders } from "@/lib/db/schema"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const orderNumber = (url.searchParams.get("order") ?? "").trim().toUpperCase()
  if (!/^TS-EU-[A-Z0-9]{6}$/.test(orderNumber)) {
    return NextResponse.redirect(new URL("/eu/en", url.origin))
  }
  const [order] = await db
    .select({ market: orders.market, lang: orders.lang })
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1)
  if (!order || order.market !== "eu") return NextResponse.redirect(new URL("/eu/en", url.origin))
  const payment = url.searchParams.get("result") === "ok" ? "pending" : "failed"
  return NextResponse.redirect(
    new URL(`/${order.market}/${order.lang}/order/${orderNumber}?payment=${payment}`, url.origin),
  )
}
