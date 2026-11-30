import { NextResponse } from "next/server"
import { ilike } from "drizzle-orm"
import { COMPANY } from "@/lib/company"
import { db } from "@/lib/db"
import { orders } from "@/lib/db/schema"
import { syncSquareOrderStatus } from "@/lib/payments/square"

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const orderNumber = (searchParams.get("order") || "").trim()

  if (!orderNumber) {
    return NextResponse.redirect(`${COMPANY.url}/us/en`, 303)
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(ilike(orders.orderNumber, orderNumber))
    .limit(1)

  if (order && order.status === "pending") {
    try {
      await syncSquareOrderStatus(order)
    } catch (err) {
      console.error("[square] Return sync failed:", err)
    }
  }

  const market = order?.market || "us"
  const lang = order?.lang || "en"
  const resolvedOrder = order?.orderNumber || orderNumber

  const target = `${COMPANY.url}/${market}/${lang}/order/${encodeURIComponent(resolvedOrder)}?payment=square_return`
  return NextResponse.redirect(target, 303)
}
