"use client"

import { useState } from "react"
import type { ContentLang } from "@/lib/i18n/config"
import type { Market } from "@/lib/markets"
import { PAYPAL_CHECKOUT_ENABLED } from "@/lib/payments/paypal-config"
import { getSepaCopy, SEPA_CHECKOUT_ENABLED } from "@/lib/payments/sepa"
import {
  DEFAULT_PAYMENT_SETTINGS,
  isMethodEnabledForMarket,
  type PaymentMethodSettings,
} from "@/lib/payments/settings-types"
import {
  DEFAULT_MANUAL_TRANSFER_SETTINGS,
  getEnabledManualTransferMethods,
  getManualTransferCopy,
  type ManualTransferMethod,
  type ManualTransferSettings,
} from "@/lib/payments/manual-transfers-types"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import {
  BrandLogoPill,
  SupportedBanksStrip,
  TRANSFER_METHOD_VISUALS,
  TransferMethodIcon,
} from "@/components/ui/transfer-method-icon"
import { cn } from "@/lib/utils"

export type PaymentChoice =
  | "authorizenet"
  | "square"
  | "zen"
  | "ngenius"
  | "csscapital"
  | "redsys"
  | "sepa"
  | "card"
  | "paypal"
  | "manual_ach"
  | "manual_zelle"
  | "manual_wire"
  | "manual_payment_link"

export const SHOPIFY_CHECKOUT_ENABLED = false
export const SQUARE_CHECKOUT_ENABLED = false
export const ZEN_CHECKOUT_ENABLED = false

interface Copy {
  heading: string
  authorizenetTitle: string
  authorizenetSub: string
  authorizenetCta: string
  authorizenetRedirectNote: string
  squareTitle: string
  squareSub: string
  squareCta: string
  squareRedirectNote: string
  ngeniusTitle: string
  ngeniusSub: string
  ngeniusCta: string
  ngeniusRedirectNote: string
  zenTitle: string
  zenSub: string
  cardTitle: string
  cardOnlyTitle: string
  cardSub: string
  cardCta: string
  cardRedirectNote: string
  paypalTitle: string
  paypalSub: string
}

const COPY: Record<ContentLang, Copy> = {
  en: {
    heading: "Payment method",
    authorizenetTitle: "Credit / Debit Card",
    authorizenetSub: "Pay securely by Visa, Mastercard, American Express, or Discover via Authorize.net",
    authorizenetCta: "Pay by card",
    authorizenetRedirectNote: "Redirects to our encrypted Authorize.net card payment page.",
    squareTitle: "Card, Apple Pay, Google Pay, Cash App, Afterpay & Bank",
    squareSub: "Pay securely with Visa, Mastercard, Amex, Discover, Apple Pay, Google Pay, Cash App Pay, Afterpay or ACH bank transfer",
    squareCta: "Continue to Payment",
    squareRedirectNote: "Redirects to our encrypted checkout page with all payment options.",
    ngeniusTitle: "Credit / Debit Card",
    ngeniusSub: "Pay securely by Visa or Mastercard with 3D Secure protection",
    ngeniusCta: "Pay by card",
    ngeniusRedirectNote: "Redirects to the encrypted 3D Secure card payment page.",
    zenTitle: "Alternative Card Checkout (3D Secure)",
    zenSub: "Pay via ZEN 3D Secure gateway (Visa, Mastercard, Amex, Discover)",
    paypalTitle: "Debit / Credit Card, PayPal, Venmo & Pay Later",
    paypalSub: "Pay with Visa, Mastercard, Amex, Discover, PayPal, Venmo, or Pay in 4",
    cardTitle: "Credit / Debit Card",
    cardOnlyTitle: "Credit / Debit Card",
    cardSub: "Pay securely by Visa, Mastercard, Amex, Discover, Apple Pay, Google Pay & Shop Pay",
    cardCta: "Pay by card",
    cardRedirectNote: "Opens the encrypted card payment page to complete your order.",
  },
  de: {
    heading: "Zahlungsart",
    authorizenetTitle: "Kredit- / Debitkarte",
    authorizenetSub: "Sicher mit Visa, Mastercard, American Express oder Discover über Authorize.net bezahlen",
    authorizenetCta: "Mit Karte bezahlen",
    authorizenetRedirectNote: "Leitet zur verschlüsselten Authorize.net-Kartenzahlungsseite weiter.",
    squareTitle: "Karte, Apple Pay, Google Pay, Cash App, Afterpay & Bank",
    squareSub: "Sicher mit Visa, Mastercard, Amex, Discover, Apple Pay, Google Pay, Cash App Pay, Afterpay oder Banküberweisung bezahlen",
    squareCta: "Weiter zur Zahlung",
    squareRedirectNote: "Leitet zur verschlüsselten Bezahlseite mit allen Zahlungsoptionen weiter.",
    ngeniusTitle: "Kredit- / Debitkarte",
    ngeniusSub: "Sicher mit Visa oder Mastercard und 3D-Secure-Schutz bezahlen",
    ngeniusCta: "Mit Karte bezahlen",
    ngeniusRedirectNote: "Leitet zur verschlüsselten 3D-Secure-Kartenzahlung weiter.",
    zenTitle: "Alternative Kartenzahlung (3D Secure)",
    zenSub: "Über ZEN 3D-Secure-Gateway bezahlen (Visa, Mastercard, Amex, Discover)",
    paypalTitle: "Kredit-/Debitkarte, PayPal & Später bezahlen",
    paypalSub: "Mit Visa, Mastercard, Amex, PayPal oder Ratenzahlung bezahlen",
    cardTitle: "Kredit- / Debitkarte",
    cardOnlyTitle: "Kredit- / Debitkarte",
    cardSub: "Sicher mit Visa, Mastercard, Amex, Apple Pay, Google Pay & Shop Pay bezahlen",
    cardCta: "Mit Karte bezahlen",
    cardRedirectNote: "Öffnet die verschlüsselte Karten-Bezahlseite, um Ihre Bestellung abzuschließen.",
  },
  fr: {
    heading: "Mode de paiement",
    authorizenetTitle: "Carte bancaire",
    authorizenetSub: "Payez en toute sécurité par Visa, Mastercard, American Express ou Discover via Authorize.net",
    authorizenetCta: "Payer par carte",
    authorizenetRedirectNote: "Redirige vers notre page sécurisée Authorize.net de paiement par carte.",
    squareTitle: "Carte, Apple Pay, Google Pay, Cash App, Afterpay & Banque",
    squareSub: "Payez en toute sécurité par Visa, Mastercard, Amex, Discover, Apple Pay, Google Pay, Cash App Pay, Afterpay ou virement bancaire",
    squareCta: "Continuer vers le paiement",
    squareRedirectNote: "Redirige vers notre page de paiement sécurisée avec toutes les options.",
    ngeniusTitle: "Carte bancaire",
    ngeniusSub: "Payez en toute sécurité par Visa ou Mastercard avec protection 3D Secure",
    ngeniusCta: "Payer par carte",
    ngeniusRedirectNote: "Redirige vers la page sécurisée de paiement par carte 3D Secure.",
    zenTitle: "Paiement par carte alternatif (3D Secure)",
    zenSub: "Payez via la passerelle 3D Secure ZEN (Visa, Mastercard, Amex, Discover)",
    paypalTitle: "Carte bancaire, PayPal & Paiement en 4x",
    paypalSub: "Payez par Visa, Mastercard, Amex ou PayPal",
    cardTitle: "Carte bancaire",
    cardOnlyTitle: "Carte bancaire",
    cardSub: "Payez par Visa, Mastercard, Amex, Apple Pay, Google Pay & Shop Pay",
    cardCta: "Payer par carte",
    cardRedirectNote: "Ouvre la page de paiement par carte sécurisée pour finaliser votre commande.",
  },
  it: {
    heading: "Metodo di pagamento",
    authorizenetTitle: "Carta di credito / debito",
    authorizenetSub: "Paga in sicurezza con Visa, Mastercard, American Express o Discover tramite Authorize.net",
    authorizenetCta: "Paga con carta",
    authorizenetRedirectNote: "Reindirizza alla pagina crittografata Authorize.net per il pagamento con carta.",
    squareTitle: "Carta, Apple Pay, Google Pay, Cash App, Afterpay e Banca",
    squareSub: "Paga in sicurezza con Visa, Mastercard, Amex, Discover, Apple Pay, Google Pay, Cash App Pay, Afterpay o bonifico bancario",
    squareCta: "Continua al pagamento",
    squareRedirectNote: "Reindirizza alla pagina di pagamento crittografata con tutte le opzioni.",
    ngeniusTitle: "Carta di credito / debito",
    ngeniusSub: "Paga in sicurezza con Visa o Mastercard con protezione 3D Secure",
    ngeniusCta: "Paga con carta",
    ngeniusRedirectNote: "Reindirizza alla pagina crittografata di pagamento con carta 3D Secure.",
    zenTitle: "Pagamento con carta alternativo (3D Secure)",
    zenSub: "Paga tramite gateway ZEN 3D Secure (Visa, Mastercard, Amex, Discover)",
    paypalTitle: "Carta di credito/debito, PayPal & Paga in 3 rate",
    paypalSub: "Paga con Visa, Mastercard, Amex o PayPal",
    cardTitle: "Carta di credito / debito",
    cardOnlyTitle: "Carta di credito / debito",
    cardSub: "Paga con Visa, Mastercard, Amex, Apple Pay, Google Pay & Shop Pay",
    cardCta: "Paga con carta",
    cardRedirectNote: "Apre la pagina crittografata di pagamento con carta per completare l'ordine.",
  },
  es: {
    heading: "Método de pago",
    authorizenetTitle: "Tarjeta de crédito / débito",
    authorizenetSub: "Paga de forma segura con Visa, Mastercard, American Express o Discover mediante Authorize.net",
    authorizenetCta: "Pagar con tarjeta",
    authorizenetRedirectNote: "Redirige a nuestra pasarela cifrada Authorize.net de pago con tarjeta.",
    squareTitle: "Tarjeta, Apple Pay, Google Pay, Cash App, Afterpay y Banco",
    squareSub: "Paga de forma segura con Visa, Mastercard, Amex, Discover, Apple Pay, Google Pay, Cash App Pay, Afterpay o transferencia bancaria",
    squareCta: "Continuar al pago",
    squareRedirectNote: "Redirige a nuestra página de pago cifrada con todas las opciones.",
    ngeniusTitle: "Tarjeta de crédito / débito",
    ngeniusSub: "Paga de forma segura con Visa o Mastercard con protección 3D Secure",
    ngeniusCta: "Pagar con tarjeta",
    ngeniusRedirectNote: "Redirige a la pasarela cifrada de pago con tarjeta 3D Secure.",
    zenTitle: "Pago alternativo con tarjeta (3D Secure)",
    zenSub: "Paga mediante pasarela ZEN 3D Secure (Visa, Mastercard, Amex, Discover)",
    paypalTitle: "Tarjeta de débito/crédito, PayPal y Paga después",
    paypalSub: "Paga con Visa, Mastercard, Amex o PayPal",
    cardTitle: "Tarjeta de crédito / débito",
    cardOnlyTitle: "Tarjeta de crédito / débito",
    cardSub: "Paga con Visa, Mastercard, Amex, Apple Pay, Google Pay y Shop Pay",
    cardCta: "Pagar con tarjeta",
    cardRedirectNote: "Abre la pasarela segura de pago con tarjeta para completar tu pedido.",
  },
  "es-419": {
    heading: "Método de pago",
    authorizenetTitle: "Tarjeta de crédito / débito",
    authorizenetSub: "Paga de forma segura con Visa, Mastercard, American Express o Discover mediante Authorize.net",
    authorizenetCta: "Pagar con tarjeta",
    authorizenetRedirectNote: "Redirige a nuestra pasarela cifrada Authorize.net de pago con tarjeta.",
    squareTitle: "Tarjeta, Apple Pay, Google Pay, Cash App, Afterpay y Banco",
    squareSub: "Paga de forma segura con Visa, Mastercard, Amex, Discover, Apple Pay, Google Pay, Cash App Pay, Afterpay o transferencia bancaria ACH",
    squareCta: "Continuar al pago",
    squareRedirectNote: "Redirige a nuestra página de pago cifrada con todas las opciones.",
    ngeniusTitle: "Tarjeta de crédito / débito",
    ngeniusSub: "Paga de forma segura con Visa o Mastercard con protección 3D Secure",
    ngeniusCta: "Pagar con tarjeta",
    ngeniusRedirectNote: "Redirige a la pasarela cifrada de pago con tarjeta 3D Secure.",
    zenTitle: "Pago alternativo con tarjeta (3D Secure)",
    zenSub: "Paga mediante pasarela ZEN 3D Secure (Visa, Mastercard, Amex, Discover)",
    paypalTitle: "Tarjeta de débito/crédito, PayPal, Venmo y Paga después",
    paypalSub: "Paga con Visa, Mastercard, Amex, PayPal o Venmo",
    cardTitle: "Tarjeta de crédito / débito",
    cardOnlyTitle: "Tarjeta de crédito / débito",
    cardSub: "Paga con Visa, Mastercard, Amex, Discover, Apple Pay, Google Pay y Shop Pay",
    cardCta: "Pagar con tarjeta",
    cardRedirectNote: "Abre la pasarela segura de pago con tarjeta para completar tu pedido.",
  },
  nl: {
    heading: "Betaalmethode",
    authorizenetTitle: "Creditcard / Betaalkaart",
    authorizenetSub: "Betaal veilig met Visa, Mastercard, American Express of Discover via Authorize.net",
    authorizenetCta: "Betalen met kaart",
    authorizenetRedirectNote: "Leidt door naar onze versleutelde Authorize.net-kaartbetaalpagina.",
    squareTitle: "Kaart, Apple Pay, Google Pay, Cash App, Afterpay & Bank",
    squareSub: "Betaal veilig met Visa, Mastercard, Amex, Discover, Apple Pay, Google Pay, Cash App Pay, Afterpay of bankoverschrijving",
    squareCta: "Doorgaan naar betalen",
    squareRedirectNote: "Leidt door naar onze versleutelde betaalpagina met alle betaalopties.",
    ngeniusTitle: "Creditcard / Betaalkaart",
    ngeniusSub: "Betaal veilig met Visa of Mastercard met 3D Secure-beveiliging",
    ngeniusCta: "Betalen met kaart",
    ngeniusRedirectNote: "Leidt door naar de versleutelde 3D Secure-kaartbetaalpagina.",
    zenTitle: "Alternatieve kaartbetaling (3D Secure)",
    zenSub: "Betaal via ZEN 3D Secure-gateway (Visa, Mastercard, Amex, Discover)",
    paypalTitle: "Betaalkaart / Creditcard, PayPal & Betaal later",
    paypalSub: "Betaal met Visa, Mastercard, Amex of PayPal",
    cardTitle: "Creditcard / Betaalkaart",
    cardOnlyTitle: "Creditcard / Betaalkaart",
    cardSub: "Betaal met Visa, Mastercard, Amex, Apple Pay, Google Pay & Shop Pay",
    cardCta: "Betalen met kaart",
    cardRedirectNote: "Opent de beveiligde kaartbetaalpagina om je bestelling af te ronden.",
  },
}

const CSS_COPY: Record<ContentLang, { title: string; sub: string; cta: string; note: string }> = {
  en: {
    title: "Visa / Mastercard",
    sub: "Pay securely by Visa or Mastercard",
    cta: "Pay by card",
    note: "Redirects to the encrypted card payment page.",
  },
  de: {
    title: "Visa / Mastercard",
    sub: "Sicher mit Visa oder Mastercard bezahlen",
    cta: "Mit Karte bezahlen",
    note: "Leitet zur verschlüsselten Kartenzahlung weiter.",
  },
  fr: {
    title: "Visa / Mastercard",
    sub: "Payez en toute sécurité par Visa ou Mastercard",
    cta: "Payer par carte",
    note: "Redirige vers la page sécurisée de paiement par carte.",
  },
  it: {
    title: "Visa / Mastercard",
    sub: "Paga in sicurezza con Visa o Mastercard",
    cta: "Paga con carta",
    note: "Reindirizza alla pagina crittografata di pagamento con carta.",
  },
  es: {
    title: "Visa / Mastercard",
    sub: "Paga de forma segura con Visa o Mastercard",
    cta: "Pagar con tarjeta",
    note: "Redirige a la pasarela cifrada de pago con tarjeta.",
  },
  "es-419": {
    title: "Visa / Mastercard",
    sub: "Paga de forma segura con Visa o Mastercard",
    cta: "Pagar con tarjeta",
    note: "Redirige a la pasarela cifrada de pago con tarjeta.",
  },
  nl: {
    title: "Visa / Mastercard",
    sub: "Betaal veilig met Visa of Mastercard",
    cta: "Betalen met kaart",
    note: "Leidt door naar de versleutelde kaartbetaalpagina.",
  },
}

const REDSYS_COPY: Record<ContentLang, { title: string; sub: string; cta: string; note: string }> = {
  en: {
    title: "Credit / Debit Card",
    sub: "Pay securely by Visa or Mastercard with 3D Secure",
    cta: "Pay by card",
    note: "Redirects to the encrypted Redsys card payment page.",
  },
  de: {
    title: "Kredit- / Debitkarte",
    sub: "Sicher mit Visa oder Mastercard und 3D Secure bezahlen",
    cta: "Mit Karte bezahlen",
    note: "Leitet zur verschlüsselten Redsys-Kartenzahlung weiter.",
  },
  fr: {
    title: "Carte bancaire",
    sub: "Payez en toute sécurité par Visa ou Mastercard avec 3D Secure",
    cta: "Payer par carte",
    note: "Redirige vers la page sécurisée Redsys de paiement par carte.",
  },
  it: {
    title: "Carta di credito / debito",
    sub: "Paga in sicurezza con Visa o Mastercard con 3D Secure",
    cta: "Paga con carta",
    note: "Reindirizza alla pagina crittografata Redsys di pagamento con carta.",
  },
  es: {
    title: "Tarjeta de crédito / débito",
    sub: "Paga de forma segura con Visa o Mastercard con 3D Secure",
    cta: "Pagar con tarjeta",
    note: "Redirige a la pasarela cifrada Redsys de pago con tarjeta.",
  },
  "es-419": {
    title: "Tarjeta de crédito / débito",
    sub: "Paga de forma segura con Visa o Mastercard con 3D Secure",
    cta: "Pagar con tarjeta",
    note: "Redirige a la pasarela cifrada Redsys de pago con tarjeta.",
  },
  nl: {
    title: "Creditcard / Betaalkaart",
    sub: "Betaal veilig met Visa of Mastercard met 3D Secure",
    cta: "Betalen met kaart",
    note: "Leidt door naar de versleutelde Redsys-kaartbetaalpagina.",
  },
}

export function getRedsysCopy(lang: string) {
  return REDSYS_COPY[lang as ContentLang] ?? REDSYS_COPY.en
}

export function getCssCapitalCopy(lang: string) {
  return CSS_COPY[lang as ContentLang] ?? CSS_COPY.en
}

export function getPaymentMethodCopy(lang: string): Copy {
  return COPY[lang as ContentLang] ?? COPY.en
}

export function PaymentMethodSelector({
  lang = "en",
  market = "us",
  settings,
  manualTransferSettings,
  choice: controlledChoice,
  defaultChoice: initialChoice,
  onChoiceChange,
  authorizenetAction,
  squareAction,
  zenAction,
  ngeniusAction,
  cssCapitalAction,
  redsysAction,
  sepaAction,
  cardAction,
  paypalAction,
  manualTransferAction,
}: {
  lang?: string
  market?: Market
  settings?: PaymentMethodSettings
  manualTransferSettings?: ManualTransferSettings
  choice?: PaymentChoice
  defaultChoice?: PaymentChoice
  onChoiceChange?: (choice: PaymentChoice) => void
  authorizenetAction?: React.ReactNode
  squareAction?: React.ReactNode
  zenAction?: React.ReactNode
  ngeniusAction?: React.ReactNode
  cssCapitalAction?: React.ReactNode
  redsysAction?: React.ReactNode
  sepaAction?: React.ReactNode
  cardAction: React.ReactNode
  paypalAction: React.ReactNode
  manualTransferAction?: (method: ManualTransferMethod) => React.ReactNode
}) {
  const effectiveSettings = settings ?? DEFAULT_PAYMENT_SETTINGS
  const effectiveManual = manualTransferSettings ?? DEFAULT_MANUAL_TRANSFER_SETTINGS
  const enabledManualMethods = manualTransferAction
    ? getEnabledManualTransferMethods(effectiveManual, market)
    : []
  const showManualAch = enabledManualMethods.includes("ach")
  const showManualZelle = enabledManualMethods.includes("zelle")
  const showManualWire = enabledManualMethods.includes("wire")
  const showManualPaymentLink = enabledManualMethods.includes("payment_link")
  const firstManualChoice: PaymentChoice | null = showManualPaymentLink
    ? "manual_payment_link"
    : showManualAch
      ? "manual_ach"
      : showManualZelle
        ? "manual_zelle"
        : showManualWire
          ? "manual_wire"
          : null
  const showAuthorizeNet =
    isMethodEnabledForMarket(effectiveSettings, "authorizenet", market) &&
    Boolean(authorizenetAction)
  const showPayPal =
    PAYPAL_CHECKOUT_ENABLED && isMethodEnabledForMarket(effectiveSettings, "paypal", market)
  const showSquare =
    isMethodEnabledForMarket(effectiveSettings, "square", market) && Boolean(squareAction)
  const showZen =
    isMethodEnabledForMarket(effectiveSettings, "zen", market) && Boolean(zenAction)
  const showCssCapital =
    isMethodEnabledForMarket(effectiveSettings, "csscapital", market) && Boolean(cssCapitalAction)
  const showRedsys =
    isMethodEnabledForMarket(effectiveSettings, "redsys", market) && Boolean(redsysAction)
  const showNgenius =
    isMethodEnabledForMarket(effectiveSettings, "ngenius", market) && Boolean(ngeniusAction)
  const showSepa =
    isMethodEnabledForMarket(effectiveSettings, "sepa", market) && Boolean(sepaAction)
  const showCard =
    isMethodEnabledForMarket(effectiveSettings, "shopify", market) && Boolean(cardAction)
  const isUs = market === "us"
  const fallbackChoice: PaymentChoice =
    showManualPaymentLink
      ? "manual_payment_link"
      : !isUs && showRedsys
      ? "redsys"
      : !isUs && showCssCapital
      ? "csscapital"
      : !isUs && showNgenius
      ? "ngenius"
      : showAuthorizeNet
        ? "authorizenet"
        : isUs && showPayPal
          ? "paypal"
          : showSquare
            ? "square"
            : showCard && isUs
              ? "card"
              : showZen
                ? "zen"
                : showNgenius
                  ? "ngenius"
                : showPayPal
                  ? "paypal"
                  : showCard
                    ? "card"
                    : showSepa
                      ? "sepa"
                      : firstManualChoice ?? "paypal"
  const [internalChoice, setInternalChoice] = useState<PaymentChoice>(initialChoice ?? fallbackChoice)
  const rawChoice = controlledChoice ?? internalChoice
  const choice: PaymentChoice =
    rawChoice === "authorizenet" && !showAuthorizeNet
      ? fallbackChoice
      : rawChoice === "square" && !showSquare
        ? fallbackChoice
        : rawChoice === "zen" && !showZen
          ? fallbackChoice
          : rawChoice === "csscapital" && !showCssCapital
            ? fallbackChoice
          : rawChoice === "redsys" && !showRedsys
            ? fallbackChoice
          : rawChoice === "ngenius" && !showNgenius
            ? fallbackChoice
            : rawChoice === "sepa" && !showSepa
              ? fallbackChoice
              : rawChoice === "card" && !showCard
                ? fallbackChoice
                : rawChoice === "paypal" && !showPayPal
                  ? fallbackChoice
                  : rawChoice === "manual_ach" && !showManualAch
                    ? fallbackChoice
                    : rawChoice === "manual_zelle" && !showManualZelle
                      ? fallbackChoice
                      : rawChoice === "manual_wire" && !showManualWire
                        ? fallbackChoice
                        : rawChoice === "manual_payment_link" && !showManualPaymentLink
                          ? fallbackChoice
                          : rawChoice
  const setChoice = (next: PaymentChoice) => {
    setInternalChoice(next)
    onChoiceChange?.(next)
  }
  const c = getPaymentMethodCopy(lang)
  const css = getCssCapitalCopy(lang)
  const redsys = getRedsysCopy(lang)
  const sepaCopy = getSepaCopy(lang)
  const manualCopy = getManualTransferCopy(lang)

  const cardBlock = showCard ? (
    <div
      key="card"
      className={cn(
        "rounded-lg border transition-colors",
        choice === "card"
          ? "border-primary/80 bg-muted/70 shadow-[0_0_0_1px_rgba(220,38,38,0.25)]"
          : "border-border bg-muted/35 hover:border-border/80",
      )}
    >
      <button
        type="button"
        onClick={() => setChoice("card")}
        className="flex w-full items-start gap-2.5 p-3 text-left sm:gap-3 sm:p-3.5"
      >
        <span
          className={cn(
            "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
            choice === "card"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-muted-foreground/50",
          )}
          aria-hidden="true"
        >
          {choice === "card" && <span className="size-1.5 rounded-full bg-white" />}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-sm font-semibold leading-snug text-foreground">
            {showZen || showPayPal ? c.cardTitle : c.cardOnlyTitle}
          </span>
          <div className="flex flex-wrap items-center gap-1">
            <span className="rounded border border-border/80 bg-background/80 px-1 py-0.5 font-mono text-[9.5px] font-bold tracking-tight text-foreground sm:px-1.5 sm:text-[10px]">
              VISA
            </span>
            <span className="rounded border border-border/80 bg-background/80 px-1 py-0.5 font-mono text-[9.5px] font-bold tracking-tight text-foreground sm:px-1.5 sm:text-[10px]">
              MC
            </span>
            <span className="rounded border border-border/80 bg-background/80 px-1 py-0.5 font-mono text-[9.5px] font-bold tracking-tight text-foreground sm:px-1.5 sm:text-[10px]">
              AMEX
            </span>
            <span className="rounded border border-border/80 bg-background/80 px-1 py-0.5 font-mono text-[9.5px] font-semibold tracking-tight text-foreground sm:px-1.5 sm:text-[10px]">
              Apple Pay
            </span>
            <span className="rounded border border-border/80 bg-background/80 px-1 py-0.5 font-mono text-[9.5px] font-semibold tracking-tight text-foreground sm:px-1.5 sm:text-[10px]">
              G Pay
            </span>
            <span className="rounded bg-[#5A31F4] px-1 py-0.5 font-mono text-[9.5px] font-bold tracking-tight text-white sm:px-1.5 sm:text-[10px]">
              Shop Pay
            </span>
          </div>
          <p className="text-xs leading-snug text-muted-foreground">{c.cardSub}</p>
        </div>
      </button>

      {choice === "card" && (
        <div className="flex flex-col gap-2 border-t border-border/60 px-3 pt-3 pb-3 sm:px-3.5 sm:pb-3.5">
          {cardAction}
          <p className="text-center text-[11px] leading-snug text-muted-foreground">
            {c.cardRedirectNote}
          </p>
        </div>
      )}
    </div>
  ) : null

  const paypalBlock = showPayPal ? (
    <div
      key="paypal"
      className={cn(
        "rounded-lg border transition-colors",
        choice === "paypal"
          ? "border-primary/80 bg-muted/70 shadow-[0_0_0_1px_rgba(220,38,38,0.25)]"
          : "border-border bg-muted/35 hover:border-border/80",
      )}
    >
      <button
        type="button"
        onClick={() => setChoice("paypal")}
        className="flex w-full items-start gap-2.5 p-3 text-left sm:gap-3 sm:p-3.5"
      >
        <span
          className={cn(
            "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
            choice === "paypal"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-muted-foreground/50",
          )}
          aria-hidden="true"
        >
          {choice === "paypal" && <span className="size-1.5 rounded-full bg-white" />}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-sm font-semibold leading-snug text-foreground">
            {c.paypalTitle}
          </span>
          <div className="flex flex-wrap items-center gap-1">
            <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-foreground">
              VISA
            </span>
            <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-foreground">
              MC
            </span>
            <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-foreground">
              AMEX
            </span>
            <span className="rounded bg-[#FFC439] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tracking-tight text-[#003087]">
              PayPal
            </span>
            <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight text-foreground">
              Apple Pay
            </span>
            <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight text-foreground">
              G Pay
            </span>
            {market === "us" && (
              <span className="rounded bg-[#008CFF] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tracking-tight text-white">
                venmo
              </span>
            )}
            <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight text-foreground">
              Pay Later
            </span>
          </div>
          <p className="text-xs leading-snug text-muted-foreground">{c.paypalSub}</p>
        </div>
      </button>

      {choice === "paypal" && (
        <div className="border-t border-border/60 px-2.5 pt-2.5 pb-2.5 sm:px-3.5 sm:pt-3 sm:pb-3.5">
          {paypalAction}
        </div>
      )}
    </div>
  ) : null

  const squareBlock = showSquare ? (
    <div
      key="square"
      className={cn(
        "rounded-lg border transition-colors",
        choice === "square"
          ? "border-primary/80 bg-muted/70 shadow-[0_0_0_1px_rgba(220,38,38,0.25)]"
          : "border-border bg-muted/35 hover:border-border/80",
      )}
    >
      <button
        type="button"
        onClick={() => setChoice("square")}
        className="flex w-full items-start gap-2.5 p-3 text-left sm:gap-3 sm:p-3.5"
      >
        <span
          className={cn(
            "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
            choice === "square"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-muted-foreground/50",
          )}
          aria-hidden="true"
        >
          {choice === "square" && <span className="size-1.5 rounded-full bg-white" />}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-sm font-semibold leading-snug text-foreground">
            {c.squareTitle}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <BrandLogoPill slug="visa" />
            <BrandLogoPill slug="mastercard" />
            <BrandLogoPill slug="american-express" />
            <BrandLogoPill slug="discover" />
            <BrandLogoPill slug="apple-pay" />
            <BrandLogoPill slug="google-pay" />
            <span className="rounded bg-[#00D632] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tracking-tight text-black">
              Cash App
            </span>
            <span className="rounded bg-[#B2FCE4] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tracking-tight text-black">
              Afterpay
            </span>
            <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight text-foreground">
              Bank ACH
            </span>
          </div>
          <p className="text-xs leading-snug text-muted-foreground">{c.squareSub}</p>
        </div>
      </button>

      {choice === "square" && (
        <div className="flex flex-col gap-2 border-t border-border/60 px-3 pt-3 pb-3 sm:px-3.5 sm:pb-3.5">
          {squareAction}
          <p className="text-center text-[11px] leading-snug text-muted-foreground">
            {c.squareRedirectNote}
          </p>
        </div>
      )}
    </div>
  ) : null

  const authorizenetBlock = showAuthorizeNet ? (
    <div
      className={cn(
        "rounded-lg border transition-colors",
        choice === "authorizenet"
          ? "border-primary/80 bg-muted/70 shadow-[0_0_0_1px_rgba(220,38,38,0.25)]"
          : "border-border bg-muted/35 hover:border-border/80",
      )}
    >
      <button
        type="button"
        onClick={() => setChoice("authorizenet")}
        className="flex w-full items-start gap-2.5 p-3 text-left sm:gap-3 sm:p-3.5"
      >
        <span
          className={cn(
            "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
            choice === "authorizenet"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-muted-foreground/50",
          )}
          aria-hidden="true"
        >
          {choice === "authorizenet" && <span className="size-1.5 rounded-full bg-white" />}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-sm font-semibold leading-snug text-foreground">
            {c.authorizenetTitle}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <BrandLogoPill slug="visa" />
            <BrandLogoPill slug="mastercard" />
            <BrandLogoPill slug="american-express" />
            <BrandLogoPill slug="discover" />
            <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight text-muted-foreground">
              256-bit SSL
            </span>
          </div>
          <p className="text-xs leading-snug text-muted-foreground">{c.authorizenetSub}</p>
        </div>
      </button>

          {choice === "authorizenet" && (
            <div className="flex flex-col gap-2 border-t border-border/60 px-3 pt-3 pb-3.5 sm:px-4 sm:pb-4">
              {authorizenetAction}
            </div>
          )}
    </div>
  ) : null

  const bankMethods = enabledManualMethods.filter((method) => method !== "payment_link")

  function renderManualMethod(method: ManualTransferMethod) {
    const methodChoice = `manual_${method}` as PaymentChoice
    const selected = choice === methodChoice
    const info = manualCopy.methods[method]
    const visual = TRANSFER_METHOD_VISUALS[method]
    return (
      <div
        key={methodChoice}
        className={cn(
          "overflow-hidden rounded-lg border transition-all",
          selected
            ? "border-primary/80 bg-muted/70 shadow-[0_0_0_1px_rgba(220,38,38,0.25)]"
            : "border-border bg-muted/35 hover:border-foreground/30 hover:bg-muted/50",
        )}
      >
        <button
          type="button"
          onClick={() => setChoice(methodChoice)}
          className="flex w-full items-start gap-3 p-3.5 text-left"
        >
          <span
            className={cn(
              "mt-2.5 flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors",
              selected
                ? "border-primary bg-primary text-primary-foreground"
                : "border-muted-foreground/50",
            )}
            aria-hidden="true"
          >
            {selected && <span className="size-1.5 rounded-full bg-white" />}
          </span>
          <TransferMethodIcon method={method} size="md" className="mt-0.5" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold leading-snug text-foreground">
                {info.title}
              </span>
              <Badge
                variant="outline"
                className="border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400"
              >
                {visual.feeLabel}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                variant="secondary"
                className={cn(
                  "rounded px-1.5 py-0 font-mono text-[10px] font-bold tracking-tight",
                  visual.accentPillClass,
                )}
              >
                {info.badge}
              </Badge>
              <Badge
                variant="outline"
                className="rounded bg-background/80 px-1.5 py-0 font-mono text-[10px] font-medium text-muted-foreground"
              >
                {visual.speedLabel}
              </Badge>
              <span className="font-mono text-[10px] text-muted-foreground">
                {visual.networkLabel}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {info.description}
            </p>
            {method !== "payment_link" && (
              <SupportedBanksStrip method={method} className="pt-0.5" />
            )}
          </div>
        </button>

        {selected && manualTransferAction && (
          <div className="flex flex-col gap-3 border-t border-border/60 bg-background/60 px-3.5 pt-3.5 pb-3.5">
            {manualTransferAction(method)}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {c.heading}
        </span>
      </div>

      <div className="flex flex-col gap-2.5">
        {showManualPaymentLink && renderManualMethod("payment_link")}
        {authorizenetBlock}
        {isUs && paypalBlock}
        {isUs && squareBlock}
        {isUs && cardBlock}
        {showZen && (
          <div
            className={cn(
              "rounded-lg border transition-colors",
              choice === "zen"
                ? "border-primary/80 bg-muted/70 shadow-[0_0_0_1px_rgba(220,38,38,0.25)]"
                : "border-border bg-muted/35 hover:border-border/80",
            )}
          >
            <button
              type="button"
              onClick={() => setChoice("zen")}
              className="flex w-full items-start gap-2.5 p-3 text-left sm:gap-3 sm:p-3.5"
            >
              <span
                className={cn(
                  "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
                  choice === "zen"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-muted-foreground/50",
                )}
                aria-hidden="true"
              >
                {choice === "zen" && <span className="size-1.5 rounded-full bg-white" />}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="text-sm font-semibold leading-snug text-foreground">
                  {showCard ? c.zenTitle : c.ngeniusTitle}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-foreground">
                    VISA
                  </span>
                  <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-foreground">
                    Mastercard
                  </span>
                  <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-foreground">
                    AMEX
                  </span>
                  <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-foreground">
                    Discover
                  </span>
                  <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight text-muted-foreground">
                    3D Secure
                  </span>
                </div>
                <p className="text-xs leading-snug text-muted-foreground">
                  {c.zenSub}
                </p>
              </div>
            </button>

            {choice === "zen" && (
              <div className="flex flex-col gap-2 border-t border-border/60 px-3 pt-3 pb-3 sm:px-3.5 sm:pb-3.5">
                {zenAction}
                <p className="text-center text-[11px] leading-snug text-muted-foreground">
                  {c.ngeniusRedirectNote}
                </p>
              </div>
            )}
          </div>
        )}
        {showRedsys && (
          <div
            className={cn(
              "order-first rounded-lg border transition-colors",
              choice === "redsys"
                ? "border-primary/80 bg-muted/70 shadow-[0_0_0_1px_rgba(220,38,38,0.25)]"
                : "border-border bg-muted/35 hover:border-border/80",
            )}
          >
            <button
              type="button"
              onClick={() => setChoice("redsys")}
              className="flex w-full items-start gap-2.5 p-3 text-left sm:gap-3 sm:p-3.5"
            >
              <span
                className={cn(
                  "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
                  choice === "redsys"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-muted-foreground/50",
                )}
                aria-hidden="true"
              >
                {choice === "redsys" && <span className="size-1.5 rounded-full bg-white" />}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="text-sm font-semibold leading-snug text-foreground">
                  {redsys.title}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-foreground">
                    VISA
                  </span>
                  <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-foreground">
                    Mastercard
                  </span>
                  <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight text-muted-foreground">
                    3D Secure
                  </span>
                </div>
                <p className="text-xs leading-snug text-muted-foreground">{redsys.sub}</p>
              </div>
            </button>
            {choice === "redsys" && (
              <div className="flex flex-col gap-2 border-t border-border/60 px-3 pt-3 pb-3 sm:px-3.5 sm:pb-3.5">
                {redsysAction}
                <p className="text-center text-[11px] leading-snug text-muted-foreground">
                  {redsys.note}
                </p>
              </div>
            )}
          </div>
        )}
        {showCssCapital && (
          <div
            className={cn(
              "order-first rounded-lg border transition-colors",
              choice === "csscapital"
                ? "border-primary/80 bg-muted/70 shadow-[0_0_0_1px_rgba(220,38,38,0.25)]"
                : "border-border bg-muted/35 hover:border-border/80",
            )}
          >
            <button
              type="button"
              onClick={() => setChoice("csscapital")}
              className="flex w-full items-start gap-2.5 p-3 text-left sm:gap-3 sm:p-3.5"
            >
              <span
                className={cn(
                  "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
                  choice === "csscapital"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-muted-foreground/50",
                )}
                aria-hidden="true"
              >
                {choice === "csscapital" && <span className="size-1.5 rounded-full bg-white" />}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="text-sm font-semibold leading-snug text-foreground">
                  {css.title}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-foreground">
                    VISA
                  </span>
                  <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-foreground">
                    Mastercard
                  </span>
                </div>
                <p className="text-xs leading-snug text-muted-foreground">{css.sub}</p>
              </div>
            </button>
            {choice === "csscapital" && (
              <div className="flex flex-col gap-2 border-t border-border/60 px-3 pt-3 pb-3 sm:px-3.5 sm:pb-3.5">
                {cssCapitalAction}
                <p className="text-center text-[11px] leading-snug text-muted-foreground">
                  {css.note}
                </p>
              </div>
            )}
          </div>
        )}
        {showNgenius && (
          <div
            className={cn(
              "order-first rounded-lg border transition-colors",
              choice === "ngenius"
                ? "border-primary/80 bg-muted/70 shadow-[0_0_0_1px_rgba(220,38,38,0.25)]"
                : "border-border bg-muted/35 hover:border-border/80",
            )}
          >
            <button
              type="button"
              onClick={() => setChoice("ngenius")}
              className="flex w-full items-start gap-2.5 p-3 text-left sm:gap-3 sm:p-3.5"
            >
              <span
                className={cn(
                  "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
                  choice === "ngenius"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-muted-foreground/50",
                )}
                aria-hidden="true"
              >
                {choice === "ngenius" && <span className="size-1.5 rounded-full bg-white" />}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="text-sm font-semibold leading-snug text-foreground">
                  {c.ngeniusTitle}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-foreground">
                    VISA
                  </span>
                  <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-foreground">
                    Mastercard
                  </span>
                  <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight text-muted-foreground">
                    3D Secure
                  </span>
                </div>
                <p className="text-xs leading-snug text-muted-foreground">{c.ngeniusSub}</p>
              </div>
            </button>

            {choice === "ngenius" && (
              <div className="flex flex-col gap-2 border-t border-border/60 px-3 pt-3 pb-3 sm:px-3.5 sm:pb-3.5">
                {ngeniusAction}
                <p className="text-center text-[11px] leading-snug text-muted-foreground">
                  {c.ngeniusRedirectNote}
                </p>
              </div>
            )}
          </div>
        )}
        {showSepa && (
          <div
            className={cn(
              "rounded-lg border transition-colors",
              choice === "sepa"
                ? "border-primary/80 bg-muted/70 shadow-[0_0_0_1px_rgba(220,38,38,0.25)]"
                : "border-border bg-muted/35 hover:border-border/80",
            )}
          >
            <button
              type="button"
              onClick={() => setChoice("sepa")}
              className="flex w-full items-start gap-2.5 p-3 text-left sm:gap-3 sm:p-3.5"
            >
              <span
                className={cn(
                  "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
                  choice === "sepa"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-muted-foreground/50",
                )}
                aria-hidden="true"
              >
                {choice === "sepa" && <span className="size-1.5 rounded-full bg-white" />}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="text-sm font-semibold leading-snug text-foreground">
                  {sepaCopy.title}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="rounded bg-[#003399] px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-white">
                    SEPA
                  </span>
                  <span className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight text-foreground">
                    EUR IBAN
                  </span>
                  <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight text-emerald-400">
                    0% Fee
                  </span>
                </div>
                <p className="text-xs leading-snug text-muted-foreground">{sepaCopy.subtitle}</p>
              </div>
            </button>

            {choice === "sepa" && (
              <div className="flex flex-col gap-3 border-t border-border/60 px-3 pt-3 pb-3 sm:px-3.5 sm:pb-3.5">
                {sepaAction}
              </div>
            )}
          </div>
        )}
        {!isUs && paypalBlock}
        {!isUs && cardBlock}
        {bankMethods.length > 0 && (
          <div className="flex flex-col gap-2.5 pt-1">
            {(showManualPaymentLink || showAuthorizeNet || showPayPal || showSquare || showZen || showCssCapital || showNgenius || showCard || showSepa) && (
              <div className="flex items-center gap-2.5 py-1">
                <Separator className="flex-1" />
                <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                  Bank &amp; Instant Transfers
                </span>
                <Separator className="flex-1" />
              </div>
            )}
            {effectiveManual.checkoutNotice && (
              <p className="rounded-md border border-border/80 bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                {effectiveManual.checkoutNotice}
              </p>
            )}
            {bankMethods.map((method) => renderManualMethod(method))}
          </div>
        )}
      </div>
    </div>
  )
}
