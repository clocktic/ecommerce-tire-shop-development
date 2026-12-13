export type PaymentLinkChannel = "telegram" | "quickbooks"

// QuickBooks is paused. Intuit is auto-voiding approved cards, so every payment link goes to the Telegram operator.
export function paymentLinkChannel(_orderNumber: string): PaymentLinkChannel {
  return "telegram"
}
