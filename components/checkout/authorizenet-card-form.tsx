"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import useSWR from "swr"
import { AlertCircle, CreditCard, Loader2, Lock, ShieldCheck } from "lucide-react"
import type { ContentLang } from "@/lib/i18n/config"
import { cn } from "@/lib/utils"

type AcceptOpaqueData = {
  dataDescriptor: string
  dataValue: string
}

type AcceptResponse = {
  messages: {
    resultCode: "Ok" | "Error"
    message: Array<{ code: string; text: string }>
  }
  opaqueData?: AcceptOpaqueData
}

declare global {
  interface Window {
    Accept?: {
      dispatchData: (
        secureData: {
          authData: { clientKey: string; apiLoginID: string }
          cardData: {
            cardNumber: string
            month: string
            year: string
            cardCode: string
            zip?: string
          }
        },
        callback: (response: AcceptResponse) => void,
      ) => void
    }
  }
}

type CardBrand = "visa" | "mastercard" | "amex" | "discover" | null

interface PublicConfig {
  ok: boolean
  configured: boolean
  apiLoginId?: string
  clientKey?: string
  sandbox?: boolean
}

const fetcher = (url: string) => fetch(url).then((r) => r.json() as Promise<PublicConfig>)

const acceptLoaderMap = new Map<string, Promise<void>>()

function isAcceptCoreReady(): boolean {
  if (typeof window === "undefined") return false
  const dispatch = window.Accept?.dispatchData
  if (typeof dispatch !== "function") return false
  // Accept.js initially exposes a stub dispatchData that returns E_WC_03
  // until the asynchronously injected AcceptCore.js finishes loading and replaces it.
  try {
    const src = Function.prototype.toString.call(dispatch)
    if (src.includes("E_WC_03") || src.includes("Accept.js is not loaded correctly")) {
      return false
    }
  } catch {
    // If Function.toString is blocked, fall back to presence check.
  }
  return true
}

function waitForAcceptCore(timeoutMs = 12000): Promise<void> {
  if (isAcceptCoreReady()) return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    const started = Date.now()
    const timer = window.setInterval(() => {
      if (isAcceptCoreReady()) {
        window.clearInterval(timer)
        resolve()
        return
      }
      if (Date.now() - started >= timeoutMs) {
        window.clearInterval(timer)
        reject(new Error("Payment security module took too long to load. Please refresh and try again."))
      }
    }, 60)
  })
}

function loadAcceptJs(sandbox: boolean): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("Client only"))
  if (isAcceptCoreReady()) return Promise.resolve()

  const src = sandbox
    ? "https://jstest.authorize.net/v1/Accept.js"
    : "https://js.authorize.net/v1/Accept.js"

  const existing = acceptLoaderMap.get(src)
  if (existing) return existing

  const promise = new Promise<void>((resolve, reject) => {
    const finish = () => {
      waitForAcceptCore()
        .then(resolve)
        .catch((err) => {
          acceptLoaderMap.delete(src)
          reject(err)
        })
    }

    const existingScript = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`)
    if (existingScript) {
      if (window.Accept) {
        finish()
        return
      }
      existingScript.addEventListener("load", finish, { once: true })
      existingScript.addEventListener(
        "error",
        () => {
          acceptLoaderMap.delete(src)
          existingScript.remove()
          reject(new Error("Failed to load payment security module"))
        },
        { once: true },
      )
      return
    }

    const script = document.createElement("script")
    script.src = src
    script.async = true
    script.charset = "utf-8"
    script.onload = finish
    script.onerror = () => {
      acceptLoaderMap.delete(src)
      script.remove()
      reject(new Error("Failed to load payment security module"))
    }
    document.head.appendChild(script)
  })

  acceptLoaderMap.set(src, promise)
  return promise
}

function detectBrand(digits: string): CardBrand {
  if (!digits) return null
  if (/^4/.test(digits)) return "visa"
  if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(digits)) return "mastercard"
  if (/^3[47]/.test(digits)) return "amex"
  if (/^(6011|65|64[4-9])/.test(digits)) return "discover"
  return null
}

function formatCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "")
  const brand = detectBrand(digits)
  if (brand === "amex") {
    const d = digits.slice(0, 15)
    const p1 = d.slice(0, 4)
    const p2 = d.slice(4, 10)
    const p3 = d.slice(10, 15)
    return [p1, p2, p3].filter(Boolean).join(" ")
  }
  const d = digits.slice(0, 16)
  return d.replace(/(.{4})/g, "$1 ").trim()
}

function formatExpiry(raw: string, prev: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 4)
  if (!digits) return ""
  // Deleting the slash naturally removes the 2nd digit too
  if (prev.endsWith(" / ") && raw === prev.slice(0, -3)) {
    return digits.slice(0, 1)
  }
  if (digits.length === 1) {
    if (Number(digits) > 1) {
      return `0${digits} / `
    }
    return digits
  }
  const mm = digits.slice(0, 2)
  const yy = digits.slice(2, 4)
  if (digits.length === 2) {
    return prev.length > raw.length ? mm : `${mm} / `
  }
  return `${mm} / ${yy}`
}

function luhnValid(digits: string): boolean {
  let sum = 0
  let doubleNext = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i])
    if (doubleNext) {
      n *= 2
      if (n > 9) n -= 9
    }
    sum += n
    doubleNext = !doubleNext
  }
  return sum % 10 === 0
}

interface CardCopy {
  cardNumber: string
  cardPlaceholder: string
  expiry: string
  expiryPlaceholder: string
  cvv: string
  payNow: string
  processing: string
  secureNote: string
  errCardNumber: string
  errExpiry: string
  errCvv: string
  errAcceptTerms: string
  errGeneric: string
}

const CARD_COPY: Record<ContentLang, CardCopy> = {
  en: {
    cardNumber: "Card number",
    cardPlaceholder: "1234 5678 9012 3456",
    expiry: "Expiration",
    expiryPlaceholder: "MM / YY",
    cvv: "Security code",
    payNow: "Pay now",
    processing: "Processing payment...",
    secureNote: "256-bit SSL encrypted · Card data sent directly to Authorize.net",
    errCardNumber: "Please enter a valid card number.",
    errExpiry: "Please enter a valid expiration date (MM / YY).",
    errCvv: "Please enter a valid security code.",
    errAcceptTerms: "Please accept the terms and policies above before paying.",
    errGeneric: "Payment could not be completed. Please try again.",
  },
  de: {
    cardNumber: "Kartennummer",
    cardPlaceholder: "1234 5678 9012 3456",
    expiry: "Gültig bis",
    expiryPlaceholder: "MM / JJ",
    cvv: "Prüfziffer",
    payNow: "Jetzt bezahlen",
    processing: "Zahlung wird verarbeitet...",
    secureNote: "256-Bit-SSL verschlüsselt · Direkt über Authorize.net",
    errCardNumber: "Bitte geben Sie eine gültige Kartennummer ein.",
    errExpiry: "Bitte geben Sie ein gültiges Ablaufdatum ein (MM / JJ).",
    errCvv: "Bitte geben Sie eine gültige Prüfziffer ein.",
    errAcceptTerms: "Bitte akzeptieren Sie zuerst die obenstehenden Bedingungen.",
    errGeneric: "Zahlung konnte nicht abgeschlossen werden. Bitte erneut versuchen.",
  },
  fr: {
    cardNumber: "Numéro de carte",
    cardPlaceholder: "1234 5678 9012 3456",
    expiry: "Expiration",
    expiryPlaceholder: "MM / AA",
    cvv: "Code sécurité",
    payNow: "Payer maintenant",
    processing: "Traitement du paiement...",
    secureNote: "Chiffrement SSL 256 bits · Traitement direct Authorize.net",
    errCardNumber: "Veuillez saisir un numéro de carte valide.",
    errExpiry: "Veuillez saisir une date d'expiration valide (MM / AA).",
    errCvv: "Veuillez saisir un code de sécurité valide.",
    errAcceptTerms: "Veuillez accepter les conditions ci-dessus avant de payer.",
    errGeneric: "Le paiement n'a pas pu être effectué. Veuillez réessayer.",
  },
  it: {
    cardNumber: "Numero carta",
    cardPlaceholder: "1234 5678 9012 3456",
    expiry: "Scadenza",
    expiryPlaceholder: "MM / AA",
    cvv: "Codice sicurezza",
    payNow: "Paga ora",
    processing: "Elaborazione pagamento...",
    secureNote: "Crittografia SSL 256-bit · Elaborato da Authorize.net",
    errCardNumber: "Inserisci un numero di carta valido.",
    errExpiry: "Inserisci una data di scadenza valida (MM / AA).",
    errCvv: "Inserisci un codice di sicurezza valido.",
    errAcceptTerms: "Accetta prima i termini e le condizioni sopra indicati.",
    errGeneric: "Impossibile completare il pagamento. Riprova.",
  },
  es: {
    cardNumber: "Número de tarjeta",
    cardPlaceholder: "1234 5678 9012 3456",
    expiry: "Caducidad",
    expiryPlaceholder: "MM / AA",
    cvv: "Código seguridad",
    payNow: "Pagar ahora",
    processing: "Procesando pago...",
    secureNote: "Cifrado SSL de 256 bits · Procesado por Authorize.net",
    errCardNumber: "Introduce un número de tarjeta válido.",
    errExpiry: "Introduce una fecha de caducidad válida (MM / AA).",
    errCvv: "Introduce un código de seguridad válido.",
    errAcceptTerms: "Acepta primero los términos y condiciones anteriores.",
    errGeneric: "No se pudo completar el pago. Inténtalo de nuevo.",
  },
  "es-419": {
    cardNumber: "Número de tarjeta",
    cardPlaceholder: "1234 5678 9012 3456",
    expiry: "Vencimiento",
    expiryPlaceholder: "MM / AA",
    cvv: "Código seguridad",
    payNow: "Pagar ahora",
    processing: "Procesando pago...",
    secureNote: "Cifrado SSL de 256 bits · Procesado por Authorize.net",
    errCardNumber: "Ingresa un número de tarjeta válido.",
    errExpiry: "Ingresa una fecha de vencimiento válida (MM / AA).",
    errCvv: "Ingresa un código de seguridad válido.",
    errAcceptTerms: "Acepta primero los términos y condiciones anteriores.",
    errGeneric: "No se pudo completar el pago. Inténtalo de nuevo.",
  },
  nl: {
    cardNumber: "Kaartnummer",
    cardPlaceholder: "1234 5678 9012 3456",
    expiry: "Vervaldatum",
    expiryPlaceholder: "MM / JJ",
    cvv: "Beveiligingscode",
    payNow: "Nu betalen",
    processing: "Betaling verwerken...",
    secureNote: "256-bit SSL versleuteld · Direct via Authorize.net",
    errCardNumber: "Voer een geldig kaartnummer in.",
    errExpiry: "Voer een geldige vervaldatum in (MM / JJ).",
    errCvv: "Voer een geldige beveiligingscode in.",
    errAcceptTerms: "Accepteer eerst de bovenstaande voorwaarden.",
    errGeneric: "Betaling kon niet worden voltooid. Probeer het opnieuw.",
  },
}

function BrandBadge({ brand }: { brand: CardBrand }) {
  if (!brand) {
    return <CreditCard className="size-4 text-muted-foreground/70" aria-hidden="true" />
  }
  const styles: Record<Exclude<CardBrand, null>, { label: string; cls: string }> = {
    visa: { label: "VISA", cls: "bg-[#1A1F71] text-white border-[#1A1F71]" },
    mastercard: { label: "MC", cls: "bg-[#EB001B] text-white border-[#EB001B]" },
    amex: { label: "AMEX", cls: "bg-[#2E77BC] text-white border-[#2E77BC]" },
    discover: { label: "DISC", cls: "bg-[#E55C20] text-white border-[#E55C20]" },
  }
  const s = styles[brand]
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider border",
        s.cls,
      )}
    >
      {s.label}
    </span>
  )
}

export function AuthorizeNetCardForm({
  lang = "en",
  amountFormatted,
  disabled = false,
  requireAccepted,
  validateBeforePay,
  getOrderNumber,
  getBillingZip,
  onSuccess,
}: {
  lang?: string
  amountFormatted?: string
  disabled?: boolean
  requireAccepted?: boolean
  validateBeforePay?: () => boolean
  getOrderNumber: () => Promise<string | null>
  getBillingZip?: () => string | undefined
  onSuccess: (orderNumber: string) => void
}) {
  const copy = CARD_COPY[(lang as ContentLang) in CARD_COPY ? (lang as ContentLang) : "en"]
  const { data: config } = useSWR<PublicConfig>("/api/payments/authorizenet/config", fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 60_000,
  })

  // Preload Accept.js + AcceptCore.js as soon as the card form mounts so
  // mobile / iOS Safari never hits E_WC_03 ("Accept.js is not loaded correctly") on tap.
  useEffect(() => {
    if (!config?.configured) return
    void loadAcceptJs(Boolean(config.sandbox)).catch(() => {
      // Errors will be surfaced cleanly on explicit submit with a fresh retry.
    })
  }, [config?.configured, config?.sandbox])

  const [cardNumber, setCardNumber] = useState("")
  const [expiry, setExpiry] = useState("")
  const [cvv, setCvv] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const expiryRef = useRef<HTMLInputElement | null>(null)
  const cvvRef = useRef<HTMLInputElement | null>(null)

  const rawDigits = cardNumber.replace(/\D/g, "")
  const brand = detectBrand(rawDigits)
  const expectedCvvLen = brand === "amex" ? 4 : 3
  const expectedCardMax = brand === "amex" ? 15 : 16

  const handleCardChange = (value: string) => {
    setError(null)
    const formatted = formatCardNumber(value)
    setCardNumber(formatted)
    const digits = formatted.replace(/\D/g, "")
    const maxLen = detectBrand(digits) === "amex" ? 15 : 16
    if (digits.length === maxLen && luhnValid(digits)) {
      expiryRef.current?.focus()
    }
  }

  const handleExpiryChange = (value: string) => {
    setError(null)
    const formatted = formatExpiry(value, expiry)
    setExpiry(formatted)
    if (formatted.replace(/\D/g, "").length === 4) {
      cvvRef.current?.focus()
    }
  }

  const handleCvvChange = (value: string) => {
    setError(null)
    setCvv(value.replace(/\D/g, "").slice(0, expectedCvvLen))
  }

  const handlePay = useCallback(async () => {
    if (submitting || disabled) return
    setError(null)

    if (requireAccepted === false) {
      setError(copy.errAcceptTerms)
      return
    }

    if (validateBeforePay && !validateBeforePay()) {
      return
    }

    // Client-side card validation before calling Accept.js
    const digits = cardNumber.replace(/\D/g, "")
    if (digits.length < 13 || digits.length > 19 || !luhnValid(digits)) {
      setError(copy.errCardNumber)
      return
    }

    const expDigits = expiry.replace(/\D/g, "")
    const monthNum = Number(expDigits.slice(0, 2))
    const yearShort = Number(expDigits.slice(2, 4))
    const now = new Date()
    const currentYearShort = now.getFullYear() % 100
    const currentMonth = now.getMonth() + 1

    if (
      expDigits.length !== 4 ||
      monthNum < 1 ||
      monthNum > 12 ||
      yearShort < currentYearShort ||
      (yearShort === currentYearShort && monthNum < currentMonth)
    ) {
      setError(copy.errExpiry)
      return
    }

    const cvvDigits = cvv.replace(/\D/g, "")
    if (cvvDigits.length < 3 || cvvDigits.length > 4) {
      setError(copy.errCvv)
      return
    }

    if (!config?.configured || !config.apiLoginId || !config.clientKey) {
      setError(copy.errGeneric)
      return
    }

    setSubmitting(true)
    try {
      await loadAcceptJs(Boolean(config.sandbox))

      if (!window.Accept) {
        setError(copy.errGeneric)
        return
      }

      // 1. Tokenize card directly with Authorize.net (card data never touches our server)
      const dispatchCard = () =>
        new Promise<AcceptOpaqueData>((resolve, reject) => {
          const zip = getBillingZip?.()?.trim()
          window.Accept!.dispatchData(
            {
              authData: {
                clientKey: config.clientKey!,
                apiLoginID: config.apiLoginId!,
              },
              cardData: {
                cardNumber: digits,
                month: expDigits.slice(0, 2),
                year: `20${expDigits.slice(2, 4)}`,
                cardCode: cvvDigits,
                ...(zip ? { zip: zip.slice(0, 20) } : {}),
              },
            },
            (response) => {
              if (response.messages.resultCode === "Error" || !response.opaqueData) {
                const isNotReady = response.messages.message?.some((m) => m.code === "E_WC_03")
                const msg =
                  response.messages.message?.map((m) => m.text).join(" ") || copy.errGeneric
                const err = new Error(msg) as Error & { code?: string }
                if (isNotReady) err.code = "E_WC_03"
                reject(err)
                return
              }
              resolve(response.opaqueData)
            },
          )
        })

      let opaque: AcceptOpaqueData
      try {
        opaque = await dispatchCard()
      } catch (err) {
        if ((err as { code?: string })?.code === "E_WC_03") {
          await waitForAcceptCore(6000)
          opaque = await dispatchCard()
        } else {
          throw err
        }
      }

      // 2. Ensure order exists in DB (or reuse existing order number)
      const orderNumber = await getOrderNumber()
      if (!orderNumber) {
        setError(copy.errGeneric)
        return
      }

      // 3. Charge the single-use opaqueData token server-side
      const chargeRes = await fetch("/api/payments/authorizenet/charge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderNumber,
          dataDescriptor: opaque.dataDescriptor,
          dataValue: opaque.dataValue,
        }),
      })

      const chargeData = (await chargeRes.json()) as {
        ok?: boolean
        orderNumber?: string
        error?: string
      }

      if (!chargeRes.ok || !chargeData.ok) {
        setError(chargeData.error || copy.errGeneric)
        return
      }

      onSuccess(chargeData.orderNumber || orderNumber)
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.errGeneric)
    } finally {
      setSubmitting(false)
    }
  }, [
    cardNumber,
    config,
    copy.errAcceptTerms,
    copy.errCardNumber,
    copy.errCvv,
    copy.errExpiry,
    copy.errGeneric,
    cvv,
    disabled,
    expiry,
    getBillingZip,
    getOrderNumber,
    onSuccess,
    requireAccepted,
    submitting,
    validateBeforePay,
  ])

  const ctaLabel = submitting
    ? copy.processing
    : amountFormatted
      ? `${copy.payNow} · ${amountFormatted}`
      : copy.payNow

  return (
    <div className="flex flex-col gap-3.5 pt-1">
      {/* Card number field */}
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="anet-card-number"
          className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground"
        >
          {copy.cardNumber}
        </label>
        <div className="relative flex items-center">
          <input
            id="anet-card-number"
            type="text"
            inputMode="numeric"
            autoComplete="cc-number"
            placeholder={copy.cardPlaceholder}
            value={cardNumber}
            onChange={(e) => handleCardChange(e.target.value)}
            disabled={submitting || disabled}
            maxLength={expectedCardMax + 4}
            aria-invalid={Boolean(error)}
            className="h-12 w-full rounded-md border border-border bg-background pr-16 pl-3.5 font-mono text-base tracking-wider text-foreground tabular-nums placeholder:text-muted-foreground/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none disabled:opacity-50 sm:h-11 sm:text-sm"
          />
          <div className="pointer-events-none absolute right-3 flex items-center">
            <BrandBadge brand={brand} />
          </div>
        </div>
      </div>

      {/* Expiry + CVV row — crisp 50/50 on mobile & desktop */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="anet-card-expiry"
            className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground"
          >
            {copy.expiry}
          </label>
          <input
            ref={expiryRef}
            id="anet-card-expiry"
            type="text"
            inputMode="numeric"
            autoComplete="cc-exp"
            placeholder={copy.expiryPlaceholder}
            value={expiry}
            onChange={(e) => handleExpiryChange(e.target.value)}
            disabled={submitting || disabled}
            maxLength={7}
            className="h-12 w-full rounded-md border border-border bg-background px-3.5 font-mono text-base tracking-wider text-foreground tabular-nums placeholder:text-muted-foreground/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none disabled:opacity-50 sm:h-11 sm:text-sm"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="anet-card-cvv"
            className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground"
          >
            {copy.cvv}
          </label>
          <div className="relative flex items-center">
            <input
              ref={cvvRef}
              id="anet-card-cvv"
              type="password"
              inputMode="numeric"
              autoComplete="cc-csc"
              placeholder={brand === "amex" ? "1234" : "123"}
              value={cvv}
              onChange={(e) => handleCvvChange(e.target.value)}
              disabled={submitting || disabled}
              maxLength={expectedCvvLen}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                  e.preventDefault()
                  void handlePay()
                }
              }}
              className="h-12 w-full rounded-md border border-border bg-background pr-9 pl-3.5 font-mono text-base tracking-widest text-foreground tabular-nums placeholder:text-muted-foreground/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none disabled:opacity-50 sm:h-11 sm:text-sm"
            />
            <Lock
              className="pointer-events-none absolute right-3 size-3.5 text-muted-foreground/60"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      {/* Inline error banner */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs leading-relaxed text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Primary pay button */}
      <button
        type="button"
        disabled={submitting || disabled || !config?.configured}
        onClick={() => void handlePay()}
        className="mt-0.5 flex h-12 w-full items-center justify-center gap-2 rounded-md bg-primary px-5 font-expanded text-xs font-extrabold uppercase tracking-[0.14em] text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50"
      >
        {submitting ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Lock className="size-3.5" aria-hidden="true" />
        )}
        <span>{ctaLabel}</span>
      </button>

      {/* Compact trust footer */}
      <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-center text-[11px] leading-snug text-muted-foreground">
        <ShieldCheck className="size-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
        <span>{copy.secureNote}</span>
      </div>
    </div>
  )
}
