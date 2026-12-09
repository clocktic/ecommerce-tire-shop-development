import { eq } from "drizzle-orm"
import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { orders } from "@/lib/db/schema"
import { syncCssCapitalByOrderNumber } from "@/lib/payments/csscapital"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const orderNumber = (url.searchParams.get("order") ?? "").trim().toUpperCase()
  if (!/^TS-[A-Z]{2}-[A-Z0-9]{6}$/.test(orderNumber)) {
    return NextResponse.redirect(new URL("/", url.origin))
  }

  await syncCssCapitalByOrderNumber(orderNumber).catch(() => null)
  const [order] = await db
    .select({ market: orders.market, lang: orders.lang })
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1)
  if (!order) return NextResponse.redirect(new URL("/", url.origin))
  return NextResponse.redirect(new URL(`/${order.market}/${order.lang}/order/${orderNumber}`, url.origin))
}
