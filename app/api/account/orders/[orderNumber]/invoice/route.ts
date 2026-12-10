import { headers } from "next/headers"
import { eq } from "drizzle-orm"
import { getSessionUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { orders } from "@/lib/db/schema"
import { tryInvoiceAttachmentForOrder } from "@/lib/invoices/for-order"
import { invoiceFilename } from "@/lib/invoices/pdf"
import { getManualTransferRequestsForOrderIds } from "@/lib/payments/manual-transfers"
import { formatRequisiteFieldsForDisplay, paymentLinkCustomerCopy } from "@/lib/payments/manual-transfers-types"
import { buildPaymentLinkOpenUrl } from "@/lib/payments/payment-link-track"

type Params = Promise<{ orderNumber: string }>

export async function GET(_request: Request, context: { params: Params }) {
  const { orderNumber } = await context.params
  const normalized = decodeURIComponent(orderNumber).trim().toUpperCase()
  if (!/^TS-[A-Z]{2}-[A-Z0-9]{6}$/.test(normalized)) {
    return new Response("Not found", { status: 404 })
  }

  const user = await getSessionUser(await headers())
  if (!user) return new Response("Unauthorized", { status: 401 })

  const [order] = await db.select().from(orders).where(eq(orders.orderNumber, normalized)).limit(1)
  if (!order || order.userId !== user.id) return new Response("Not found", { status: 404 })

  const transfers = await getManualTransferRequestsForOrderIds([order.id])
  const transfer = transfers[order.id]
  if (!transfer) return new Response("Not found", { status: 404 })

  const fields = transfer.requisiteSnapshot
    ? formatRequisiteFieldsForDisplay(transfer.requisiteSnapshot).map((field) => ({
        label: field.label,
        value: field.value,
      }))
    : []
  const attachment = await tryInvoiceAttachmentForOrder(
    order.id,
    {
      method: transfer.method,
      status: transfer.status,
      reference: transfer.paymentReference || order.orderNumber,
      instructions:
        transfer.method === "payment_link"
          ? [transfer.paymentInstructions, paymentLinkCustomerCopy(transfer.lang).payNotice].filter(Boolean).join("\n\n")
          : transfer.paymentInstructions,
      paymentLinkUrl:
        transfer.method === "payment_link"
          ? buildPaymentLinkOpenUrl(transfer.id) ?? transfer.paymentLinkUrl
          : transfer.paymentLinkUrl,
      fields,
    },
    {
      name: transfer.customerName,
      email: transfer.customerEmail,
      phone: transfer.customerPhone,
    },
  )
  if (!attachment) return new Response("Invoice unavailable", { status: 500 })

  return new Response(new Uint8Array(attachment.content), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${invoiceFilename(order.orderNumber)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
