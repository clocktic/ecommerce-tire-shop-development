import { NextResponse } from "next/server"
import { ilike } from "drizzle-orm"
import { db } from "@/lib/db"
import { orders } from "@/lib/db/schema"
import {
  buildAuthorizeNetRedirectUrl,
  isAuthorizeNetConfigured,
} from "@/lib/payments/authorizenet"
import { isPaymentMethodEnabled } from "@/lib/payments/settings"

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { orderNumber?: unknown }
    const orderNumber = typeof body.orderNumber === "string" ? body.orderNumber.trim() : ""
    if (!orderNumber) {
      return NextResponse.json({ ok: false, error: "Missing orderNumber" }, { status: 400 })
    }

    if (!isAuthorizeNetConfigured()) {
      return NextResponse.json(
        { ok: false, error: "Authorize.net is not configured" },
        { status: 503 },
      )
    }

    const [order] = await db
      .select()
      .from(orders)
      .where(ilike(orders.orderNumber, orderNumber))
      .limit(1)

    if (!order) {
      return NextResponse.json({ ok: false, error: "Order not found" }, { status: 404 })
    }

    const market = order.market === "eu" ? "eu" : "us"
    if (!(await isPaymentMethodEnabled("authorizenet", market))) {
      return NextResponse.json(
        { ok: false, error: "Authorize.net checkout is currently disabled" },
        { status: 410 },
      )
    }

    if (order.status === "paid" || order.status === "cancelled") {
      return NextResponse.json({ ok: false, error: "Order cannot be paid" }, { status: 400 })
    }

    return NextResponse.json({
      ok: true,
      forwardUrl: buildAuthorizeNetRedirectUrl(order.orderNumber),
    })
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to start Authorize.net checkout" },
      { status: 500 },
    )
  }
}
