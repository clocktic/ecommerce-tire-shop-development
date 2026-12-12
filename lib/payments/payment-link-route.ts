export type PaymentLinkChannel = "telegram" | "quickbooks"

// Split is paused. Every US payment link goes to QuickBooks until the hash is turned back on.
export function paymentLinkChannel(_orderNumber: string): PaymentLinkChannel {
  return "quickbooks"
}
