import { createHash } from "crypto"

export type PaymentLinkChannel = "telegram" | "quickbooks"

// Stable half split for US payment-link orders. The same order number always
// stays on the same channel. EU orders are not passed here.
export function paymentLinkChannel(orderNumber: string): PaymentLinkChannel {
  const byte = createHash("sha256").update(orderNumber).digest()[0] ?? 0
  return byte % 2 === 0 ? "quickbooks" : "telegram"
}
