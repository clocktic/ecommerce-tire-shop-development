"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import type { Market } from "@/lib/markets"
import { AuthorizeNetCardForm } from "@/components/checkout/authorizenet-card-form"
import { PayButton } from "@/components/checkout/pay-button"
import {
  getCssCapitalCopy,
  getPaymentMethodCopy,
  getRedsysCopy,
  PaymentMethodSelector,
  type PaymentChoice,
} from "@/components/checkout/payment-method-selector"
import { PayPalOrderButtons } from "@/components/checkout/paypal-buttons"
import { SepaBankDetails } from "@/components/checkout/sepa-bank-details"
import type { PaymentMethodSettings } from "@/lib/payments/settings-types"

export function OrderPayPalSection({
  orderNumber,
  currency,
  totalCents,
  payNowLabel,
  lang = "en",
  market = "us",
  defaultChoice,
  totalFormatted,
  sepaReportedAt = null,
  paymentSettings,
}: {
  orderNumber: string
  currency: string
  totalCents?: number
  payNowLabel?: string
  lang?: string
  market?: Market
  defaultChoice?: PaymentChoice
  totalFormatted?: string
  sepaReportedAt?: string | null
  paymentSettings?: PaymentMethodSettings
}) {
  const router = useRouter()
  const [loadingSquare, setLoadingSquare] = useState(false)
  const [loadingShopify, setLoadingShopify] = useState(false)
  const [loadingNgenius, setLoadingNgenius] = useState(false)
  const [loadingCssCapital, setLoadingCssCapital] = useState(false)
  const [loadingRedsys, setLoadingRedsys] = useState(false)
  const [loadingZen, setLoadingZen] = useState(false)
  const isEu = market === "eu"

  const redirectTo = (url: string) => {
    if (window.self !== window.top) {
      window.open(url, "_blank", "noopener,noreferrer")
    } else {
      window.location.assign(url)
    }
  }

  const handleSquarePay = async () => {
    if (loadingSquare) return
    setLoadingSquare(true)
    try {
      const res = await fetch("/api/payments/square/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        forwardUrl?: string
      }
      if (res.ok && data.ok && data.forwardUrl) {
        redirectTo(data.forwardUrl)
        return
      }
    } finally {
      setLoadingSquare(false)
    }
  }

  const handleZenPay = async () => {
    if (loadingZen) return
    setLoadingZen(true)
    try {
      const res = await fetch("/api/payments/zen/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        forwardUrl?: string
      }
      if (res.ok && data.ok && data.forwardUrl) {
        redirectTo(data.forwardUrl)
        return
      }
    } finally {
      setLoadingZen(false)
    }
  }

  const handleRedsysPay = async () => {
    if (loadingRedsys) return
    setLoadingRedsys(true)
    try {
      const res = await fetch("/api/payments/redsys/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber }),
      })
      const data = (await res.json()) as { ok?: boolean; forwardUrl?: string }
      if (res.ok && data.ok && data.forwardUrl) {
        redirectTo(data.forwardUrl)
        return
      }
    } finally {
      setLoadingRedsys(false)
    }
  }

  const handleCssCapitalPay = async () => {
    if (loadingCssCapital) return
    setLoadingCssCapital(true)
    try {
      const res = await fetch("/api/payments/csscapital/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber }),
      })
      const data = (await res.json()) as { ok?: boolean; forwardUrl?: string }
      if (res.ok && data.ok && data.forwardUrl) {
        redirectTo(data.forwardUrl)
        return
      }
    } finally {
      setLoadingCssCapital(false)
    }
  }

  const handleNgeniusPay = async () => {
    if (loadingNgenius) return
    setLoadingNgenius(true)
    try {
      const res = await fetch("/api/payments/ngenius/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        forwardUrl?: string
      }
      if (res.ok && data.ok && data.forwardUrl) {
        redirectTo(data.forwardUrl)
        return
      }
    } finally {
      setLoadingNgenius(false)
    }
  }

  const handleShopifyPay = async () => {
    if (loadingShopify) return
    setLoadingShopify(true)
    try {
      const res = await fetch("/api/payments/shopify/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        forwardUrl?: string
      }
      if (res.ok && data.ok && data.forwardUrl) {
        redirectTo(data.forwardUrl)
        return
      }
    } finally {
      setLoadingShopify(false)
    }
  }

  return (
    <div className="w-full max-w-md">
      <PaymentMethodSelector
        lang={lang}
        market={market}
        settings={paymentSettings}
        defaultChoice={defaultChoice}
        authorizenetAction={
          <AuthorizeNetCardForm
            lang={lang}
            market={market}
            amountFormatted={totalFormatted}
            getOrderNumber={async () => orderNumber}
            onSuccess={() => {
              router.refresh()
            }}
          />
        }
        squareAction={
          !isEu ? (
            <PayButton
              type="button"
              pending={loadingSquare}
              onClick={handleSquarePay}
            >
              {getPaymentMethodCopy(lang).squareCta}
            </PayButton>
          ) : undefined
        }
        zenAction={
          !isEu ? (
            <PayButton
              type="button"
              pending={loadingZen}
              onClick={handleZenPay}
            >
              {getPaymentMethodCopy(lang).ngeniusCta}
            </PayButton>
          ) : undefined
        }
        redsysAction={
          isEu ? (
            <PayButton
              type="button"
              pending={loadingRedsys}
              onClick={handleRedsysPay}
            >
              {getRedsysCopy(lang).cta}
            </PayButton>
          ) : undefined
        }
        cssCapitalAction={
          isEu ? (
            <PayButton
              type="button"
              pending={loadingCssCapital}
              onClick={handleCssCapitalPay}
            >
              {getCssCapitalCopy(lang).cta}
            </PayButton>
          ) : undefined
        }
        ngeniusAction={
          isEu ? (
            <PayButton
              type="button"
              pending={loadingNgenius}
              onClick={handleNgeniusPay}
            >
              {getPaymentMethodCopy(lang).ngeniusCta}
            </PayButton>
          ) : undefined
        }
        sepaAction={
          isEu ? (
            <SepaBankDetails
              lang={lang}
              orderNumber={orderNumber}
              amountFormatted={totalFormatted}
              initialReportedAt={sepaReportedAt}
              showPaidButton
            />
          ) : undefined
        }
        cardAction={
          <PayButton
            type="button"
            pending={loadingShopify}
            onClick={handleShopifyPay}
          >
            {payNowLabel || getPaymentMethodCopy(lang).cardCta}
          </PayButton>
        }
        paypalAction={
          <PayPalOrderButtons
            currency={currency}
            totalCents={totalCents}
            disabled={loadingShopify || loadingNgenius}
            getOrderNumber={async () => orderNumber}
            onSuccess={() => {
              router.refresh()
            }}
          />
        }
      />
    </div>
  )
}


