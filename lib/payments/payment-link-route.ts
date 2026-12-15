export type PaymentLinkChannel = "telegram" | "quickbooks"

// QuickBooks routing is disabled; all payment-link orders go through the Telegram bot.
export async function paymentLinkChannel(): Promise<PaymentLinkChannel> {
  return "telegram"
}
