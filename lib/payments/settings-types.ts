export interface PaymentMethodSettings {
  paypalUs: boolean
  paypalEu: boolean
  shopifyUs: boolean
  shopifyEu: boolean
  squareUs: boolean
  zenUs: boolean
  ngeniusEu: boolean
  csscapitalEu: boolean
  sepaEu: boolean
  authorizenetUs: boolean
  authorizenetEu: boolean
  redsysEu: boolean
}

export type PaymentSettingKey = keyof PaymentMethodSettings

export const DEFAULT_PAYMENT_SETTINGS: PaymentMethodSettings = {
  paypalUs: false,
  paypalEu: false,
  shopifyUs: false,
  shopifyEu: false,
  squareUs: false,
  zenUs: false,
  ngeniusEu: true,
  csscapitalEu: false,
  sepaEu: false,
  authorizenetUs: true,
  authorizenetEu: true,
  redsysEu: true,
}

export type PaymentProviderKey =
  | "paypal"
  | "shopify"
  | "square"
  | "zen"
  | "ngenius"
  | "csscapital"
  | "sepa"
  | "authorizenet"
  | "redsys"

export interface PaymentProviderEnvStatus {
  paypal: boolean
  shopify: boolean
  square: boolean
  zen: boolean
  ngenius: boolean
  csscapital: boolean
  sepa: boolean
  authorizenet: boolean
  redsys: boolean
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
      case "authorizenet":
        return settings.authorizenetUs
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
    case "csscapital":
      return settings.csscapitalEu
    case "sepa":
      return settings.sepaEu
case "authorizenet":
        return settings.authorizenetEu
      case "redsys":
        return settings.redsysEu
      default:
      return false
  }
}
