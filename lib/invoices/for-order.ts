import "server-only"

import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { orderItems, orders } from "@/lib/db/schema"
import type { Market } from "@/lib/markets"
import {
  tryInvoiceAttachment,
  type InvoiceEmailAttachment,
  type OrderInvoiceInput,
} from "@/lib/invoices/pdf"

export async function tryInvoiceAttachmentForOrder(
  orderId: string,
  payment: OrderInvoiceInput["payment"],
  customer?: { name?: string | null; email?: string | null; phone?: string | null },
): Promise<InvoiceEmailAttachment | null> {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1)
  if (!order) return null
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId))
  const market: Market = order.market === "eu" ? "eu" : "us"
  return tryInvoiceAttachment({
    orderNumber: order.orderNumber,
    issuedAt: order.createdAt,
    market,
    orderStatus: order.status,
    customerName: customer?.name?.trim() || order.shippingName || "Customer",
    customerEmail: customer?.email?.trim() || order.email,
    customerPhone: customer?.phone ?? order.phone,
    shipTo: {
      name: order.shippingName || customer?.name || "Customer",
      line1: order.shippingAddress1,
      city: order.shippingCity,
      region: order.shippingRegion,
      postalCode: order.shippingPostalCode,
      country: order.shippingCountry,
    },
    items: items.map((item) => ({
      name: item.productName,
      brand: item.brandName,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      lineTotalCents: item.lineTotalCents,
    })),
    subtotalCents: order.subtotalCents,
    shippingCents: order.shippingCents,
    totalCents: order.totalCents,
    payment,
  })
}
