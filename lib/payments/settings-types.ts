export interface PaymentMethodSettings {
  paypalUs: boolean
  paypalEu: boolean
  shopifyUs: boolean
  shopifyEu: boolean
  squareUs: boolean
  zenUs: boolean
  ngeniusEu: boolean
  sepaEu: boolean
}

export type PaymentSettingKey = keyof PaymentMethodSettings

export const DEFAULT_PAYMENT_SETTINGS: PaymentMethodSettings = {
  paypalUs: true,
  paypalEu: true,
  shopifyUs: false,
  shopifyEu: false,
  squareUs: false,
  zenUs: false,
  ngeniusEu: true,
  sepaEu: false,
}

export type PaymentProviderKey = "paypal" | "shopify" | "square" | "zen" | "ngenius" | "sepa"

export interface PaymentProviderEnvStatus {
  paypal: boolean
  shopify: boolean
  square: boolean
  zen: boolean
  ngenius: boolean
  sepa: boolean
}

export function isMethodEnabledForMarket(
  settings: PaymentMethodSettings,
  provider: PaymentProviderKey,
  market: "us" | "eu",
): boolean {
  if (market === "us") {
    switch (provider) {
      case "paypal":
        return settings.paypalUs
      case "shopify":
        return settings.shopifyUs
      case "square":
        return settings.squareUs
      case "zen":
        return settings.zenUs
      default:
        return false
    }
  }
  switch (provider) {
    case "paypal":
      return settings.paypalEu
    case "shopify":
      return settings.shopifyEu
    case "ngenius":
      return settings.ngeniusEu
    case "sepa":
      return settings.sepaEu
    default:
      return false
  }
}
