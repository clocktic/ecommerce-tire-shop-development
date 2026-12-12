import { createHash } from "crypto"

export type PaymentLinkChannel = "telegram" | "quickbooks"

// Stable per order number, so a retry does not flip the customer to the other channel.
export function paymentLinkChannel(orderNumber: string): PaymentLinkChannel {
  const byte = createHash("sha256").update(orderNumber).digest()[0] ?? 0
  return byte % 2 === 0 ? "telegram" : "quickbooks"
}
