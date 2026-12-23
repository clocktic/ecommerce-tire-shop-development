"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useRef, useState, useTransition } from "react"
import { buttonVariants } from "@/components/ui/button"
import { Icon3D, type Icon3DName } from "@/components/ui/icon-3d"
import { AuthorizeNetCardForm } from "@/components/checkout/authorizenet-card-form"
import { PayButton } from "@/components/checkout/pay-button"
import {
  getCssCapitalCopy,
  getPaymentMethodCopy,
  getRedsysCopy,
  PaymentMethodSelector,
  SHOPIFY_CHECKOUT_ENABLED,
  type PaymentChoice,
} from "@/components/checkout/payment-method-selector"
import { PayPalOrderButtons } from "@/components/checkout/paypal-buttons"
import { SepaBankDetails } from "@/components/checkout/sepa-bank-details"
import { PAYPAL_CHECKOUT_ENABLED } from "@/lib/payments/paypal-config"
import { getSepaCopy } from "@/lib/payments/sepa"
import {
  DEFAULT_PAYMENT_SETTINGS,
  isMethodEnabledForMarket,
  type PaymentMethodSettings,
} from "@/lib/payments/settings-types"
import {
  DEFAULT_MANUAL_TRANSFER_SETTINGS,
  getEnabledManualTransferMethods,
  getManualTransferCopy,
  type ManualTransferSettings,
} from "@/lib/payments/manual-transfers-types"
import { useCart } from "@/components/cart/cart-provider"
import { SummaryRows } from "@/components/cart/cart-view"
import { useI18n } from "@/components/i18n/i18n-provider"
import { placeOrder } from "@/lib/actions/checkout"
import { useSession } from "@/lib/auth-client"
import { computeMemberDiscountCents } from "@/lib/member-discount"
import { fmt } from "@/lib/i18n/fmt"
import { storePath } from "@/lib/i18n/config"
import { MARKETS, formatPrice } from "@/lib/markets"
import { COMPANY, companyAddressLine } from "@/lib/company"
import { policyHref } from "@/lib/legal/pages"
import { PaymentBadges } from "@/components/ui/payment-badges"

export function CheckoutForm({
  paymentSettings = DEFAULT_PAYMENT_SETTINGS,
  manualTransferSettings = DEFAULT_MANUAL_TRANSFER_SETTINGS,
}: {
  paymentSettings?: PaymentMethodSettings
  manualTransferSettings?: ManualTransferSettings
}) {
  const { lines, subtotalCents, clear } = useCart()
  const { store, t: dict, x, intl } = useI18n()
  const t = dict.checkout
  const { market } = store
  const router = useRouter()
  const { data: session } = useSession()
  const [accepted, setAccepted] = useState(false)
  const [manualTransferNote, setManualTransferNote] = useState("")
  const enabledManualMethods = getEnabledManualTransferMethods(manualTransferSettings, market)
  const firstManualChoice: PaymentChoice | null =
    enabledManualMethods.length > 0
      ? (`manual_${enabledManualMethods[0]}` as PaymentChoice)
      : null
  const initialChoice: PaymentChoice =
    enabledManualMethods.includes("payment_link")
      ? "manual_payment_link"
      : market === "eu" && isMethodEnabledForMarket(paymentSettings, "redsys", "eu")
      ? "redsys"
      : market === "eu" && isMethodEnabledForMarket(paymentSettings, "csscapital", "eu")
      ? "csscapital"
      : market === "eu" && isMethodEnabledForMarket(paymentSettings, "ngenius", "eu")
      ? "ngenius"
      : isMethodEnabledForMarket(paymentSettings, "authorizenet", market)
        ? "authorizenet"
        : market === "eu"
          ? isMethodEnabledForMarket(paymentSettings, "paypal", "eu")
            ? "paypal"
            : isMethodEnabledForMarket(paymentSettings, "shopify", "eu")
              ? "card"
              : isMethodEnabledForMarket(paymentSettings, "sepa", "eu")
                ? "sepa"
                : firstManualChoice ?? "ngenius"
        : isMethodEnabledForMarket(paymentSettings, "paypal", "us")
          ? "paypal"
          : isMethodEnabledForMarket(paymentSettings, "square", "us")
            ? "square"
            : isMethodEnabledForMarket(paymentSettings, "shopify", "us")
              ? "card"
              : isMethodEnabledForMarket(paymentSettings, "zen", "us")
                ? "zen"
                : firstManualChoice
                  ? firstManualChoice
                  : PAYPAL_CHECKOUT_ENABLED
                    ? "paypal"
                    : "card"
  const [paymentChoice, setPaymentChoice] = useState<PaymentChoice>(initialChoice)
  const manualCopy = getManualTransferCopy(store.lang)
  const [failed, setFailed] = useState(false)
  const [placed, setPlaced] = useState(false)
  const [pending, startTransition] = useTransition()
  const formRef = useRef<HTMLFormElement | null>(null)
  const createdPayPalOrderRef = useRef<string | null>(null)
  const createdAuthorizeNetOrderRef = useRef<string | null>(null)
  const isEu = market === "eu"
  const finalTotalCents = Math.max(
    0,
    subtotalCents - computeMemberDiscountCents(subtotalCents, Boolean(session?.user)),
  )
  const finalTotalFormatted = formatPrice(finalTotalCents, market, intl)
  const regionNames = new Intl.DisplayNames([intl], { type: "region" })
  const countries = MARKETS[market].shipsTo
    .map((c) => ({ code: c.code, name: regionNames.of(c.code) ?? c.name }))
    .sort((a, b) => a.name.localeCompare(b.name, intl))

  if (placed) {
    return (
      <p role="status" className="py-16 text-sm text-muted-foreground">
        {x.checkout.placing}
      </p>
    )
  }

  if (lines.length === 0) {
    return (
      <div className="flex flex-col items-start gap-4 py-16">
        <p className="font-expanded text-xl font-extrabold uppercase">{t.nothing}</p>
        <Link href={storePath(store, "/tires")} className={buttonVariants({ size: "lg" })}>
          {dict.cart.shopTires}
        </Link>
      </div>
    )
  }

  return (
    <form
      ref={formRef}
      className="grid gap-6 py-6 sm:gap-8 sm:py-8 lg:grid-cols-12 lg:gap-10"
      onSubmit={(e) => {
        e.preventDefault()
        if (paymentChoice === "authorizenet") return
        if (!accepted || pending) return
        const form = new FormData(e.currentTarget)
        const get = (name: string) => String(form.get(name) ?? "")
        setFailed(false)
        startTransition(async () => {
          const result = await placeOrder({
            market: store.market,
            lang: store.lang,
            lines: lines.map((l) => ({ slug: l.slug, quantity: l.quantity })),
            email: get("email"),
            phone: get("phone"),
            firstName: get("given-name"),
            lastName: get("family-name"),
            address: get("address"),
            postal: get("postal"),
            city: get("city"),
            state: get("state"),
            country: get("country"),
            accepted,
            paymentProvider:
              paymentChoice === "manual_ach" ||
              paymentChoice === "manual_zelle" ||
              paymentChoice === "manual_wire" ||
              paymentChoice === "manual_payment_link"
                ? paymentChoice
                : market === "eu" && paymentChoice === "sepa"
                  ? "sepa"
                  : market === "eu" && paymentChoice === "csscapital"
                    ? "csscapital"
                  : market === "eu" && paymentChoice === "redsys"
                    ? "redsys"
                  : market === "eu" && paymentChoice === "ngenius"
                    ? "ngenius"
                    : market === "us" && paymentChoice === "square"
                      ? "square"
                      : market === "us" && paymentChoice === "zen"
                        ? "zen"
                        : "shopify",
            manualTransferNote:
              paymentChoice === "manual_ach" ||
              paymentChoice === "manual_zelle" ||
              paymentChoice === "manual_wire" ||
              paymentChoice === "manual_payment_link"
                ? manualTransferNote
                : undefined,
          })
          if (!result.ok) {
            setFailed(true)
            return
          }
          setPlaced(true)
          clear()
          const orderPath =
            paymentChoice === "manual_ach" ||
            paymentChoice === "manual_zelle" ||
            paymentChoice === "manual_wire" ||
            paymentChoice === "manual_payment_link"
              ? `/order/${result.orderNumber}?method=${paymentChoice}`
              : market === "eu" && paymentChoice === "sepa"
                ? `/order/${result.orderNumber}?method=sepa`
                : `/order/${result.orderNumber}`
          if (result.forwardUrl) {
            if (window.self !== window.top) {
              window.open(result.forwardUrl, "_blank", "noopener,noreferrer")
              router.push(storePath(store, orderPath))
            } else {
              window.location.assign(result.forwardUrl)
            }
            return
          }
          router.push(storePath(store, orderPath))
        })
      }}
    >
      <div className="flex flex-col gap-8 lg:col-span-7">
        <fieldset className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 shadow-lifted sm:p-6">
          <SectionLegend icon="contact">{t.contact}</SectionLegend>
          <p className="text-sm text-muted-foreground">
            {session?.user ? (
              fmt(x.checkout.signedInAs, { email: session.user.email })
            ) : (
              <Link href={storePath(store, "/account?mode=sign-up")} className="underline underline-offset-4">
                {x.checkout.signInHint}
              </Link>
            )}
          </p>
          <Field
            label={t.email}
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={session?.user?.email ?? undefined}
            key={session?.user?.email ?? "guest"}
          />
          <Field label={t.phone} name="phone" type="tel" autoComplete="tel" required />
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2 rounded-xl border border-border bg-card p-4 shadow-lifted sm:p-6">
          <SectionLegend icon="address">{t.address}</SectionLegend>
          <Field label={t.firstName} name="given-name" autoComplete="given-name" required />
          <Field label={t.lastName} name="family-name" autoComplete="family-name" required />
          <div className="sm:col-span-2">
            <Field label={t.street} name="address" autoComplete="street-address" required />
          </div>
          <Field label={t.postal} name="postal" autoComplete="postal-code" required />
          <Field label={t.city} name="city" autoComplete="address-level2" required />
          {t.state && <Field label={t.state} name="state" autoComplete="address-level1" required />}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="country" className="label-caps text-muted-foreground">
              {t.country}
            </label>
            <select
              id="country"
              name="country"
              autoComplete="country"
              required
              defaultValue={isEu ? "" : "US"}
              className="h-12 w-full rounded-md border border-border bg-background px-3 text-base transition-colors hover:border-foreground/40 sm:h-11 sm:text-sm"
            >
              {isEu && <option value="">{t.selectCountry}</option>}
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <p className="text-sm text-muted-foreground sm:col-span-2">
            {t.deliverTo}
          </p>
          <p className="rounded-md border border-border/80 bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground sm:col-span-2">
            {market === "us"
              ? "Enter the shipping address where your tires should be delivered (home, work, or a local tire shop). If your card billing address is different, you can enter it separately in the card payment section."
              : "Enter the shipping address where your tires should be delivered. If your card billing address is different, you can enter it separately in the card payment section."}
          </p>
        </fieldset>

        <fieldset className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-lifted sm:p-6">
          <SectionLegend icon="payment">{t.payment}</SectionLegend>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {t.accepted}
          </p>
          <PaymentBadges className="pt-1" />
        </fieldset>
      </div>

      <aside className="flex flex-col gap-5 rounded-xl border border-border bg-card p-4 shadow-lifted sm:p-6 lg:sticky lg:top-6 lg:col-span-5 lg:self-start">
        <h2 className="flex items-center gap-3 label-caps">
          <Icon3D name="order" size="md" />
          {t.yourOrder}
        </h2>
        <ul className="flex flex-col gap-2 text-sm">
          {lines.map((l) => (
            <li key={l.slug} className="flex justify-between gap-4">
              <span>
                {l.quantity} × {l.name}
              </span>
              <span className="font-mono tabular-nums">{formatPrice(l.priceCents * l.quantity, market, intl)}</span>
            </li>
          ))}
        </ul>
        <SummaryRows subtotalCents={subtotalCents} isCheckout />
        <p className="text-xs text-muted-foreground">{t.estimated}</p>

        <label className="flex items-start gap-3 text-sm leading-relaxed">
          <input
            type="checkbox"
            required
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            className="mt-1 size-4 shrink-0 accent-primary"
          />
          <span>
            {t.acceptPrefix}{" "}
            <Link href={policyHref(store, "terms")} className="underline underline-offset-4" target="_blank">
              {t.termsLink}
            </Link>{" "}
            {t.and}{" "}
            <Link href={policyHref(store, "privacy")} className="underline underline-offset-4" target="_blank">
              {t.privacyLink}
            </Link>
            {t.returnsPrefix}{" "}
            <Link href={policyHref(store, "returns")} className="underline underline-offset-4" target="_blank">
              {t.returnsLink}
            </Link>
            {t.end}
          </span>
        </label>

        <PaymentMethodSelector
          lang={store.lang}
          market={market}
          settings={paymentSettings}
          manualTransferSettings={manualTransferSettings}
          choice={paymentChoice}
          onChoiceChange={setPaymentChoice}
          manualTransferAction={(method) => (
            <div className="flex flex-col gap-3.5">
              <ol className="grid grid-cols-3 gap-2 rounded-md border border-border/80 bg-card p-2.5 text-[11px]">
                <li className="flex flex-col gap-0.5">
                  <span className="font-mono text-[10px] font-bold uppercase text-primary">
                    Step 1
                  </span>
                  <span className="font-medium leading-tight text-foreground">
                    Reserve order
                  </span>
                </li>
                <li className="flex flex-col gap-0.5 border-l border-border/70 pl-2">
                  <span className="font-mono text-[10px] font-bold uppercase text-muted-foreground">
                    Step 2
                  </span>
                  <span className="font-medium leading-tight text-foreground">
                    {method === "payment_link" ? "Get payment link" : "Get bank details"}
                  </span>
                </li>
                <li className="flex flex-col gap-0.5 border-l border-border/70 pl-2">
                  <span className="font-mono text-[10px] font-bold uppercase text-muted-foreground">
                    Step 3
                  </span>
                  <span className="font-medium leading-tight text-foreground">
                    Transfer &amp; ship
                  </span>
                </li>
              </ol>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {manualCopy.howItWorks}
              </p>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={`manual-note-${method}`}
                  className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  {manualCopy.noteLabel}
                </label>
                <input
                  id={`manual-note-${method}`}
                  type="text"
                  value={manualTransferNote}
                  onChange={(e) => setManualTransferNote(e.target.value)}
                  placeholder={manualCopy.notePlaceholder}
                  maxLength={300}
                  className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm transition-colors focus:border-primary focus:outline-none"
                />
              </div>
              <PayButton pending={pending}>
                {pending ? x.checkout.placing : manualCopy.methods[method].cta}
              </PayButton>
              <p className="text-center font-mono text-[10px] tracking-tight text-muted-foreground">
                {method === "payment_link"
                  ? "Secure payment link by email and in your Account · Inventory reserved"
                  : "Verified bank-to-bank settlement · Inventory reserved while details are issued"}
              </p>
            </div>
          )}
          authorizenetAction={
            <AuthorizeNetCardForm
              lang={store.lang}
              market={market}
              amountFormatted={finalTotalFormatted}
              disabled={pending}
              requireAccepted={accepted}
              validateBeforePay={() => Boolean(formRef.current?.reportValidity())}
              getBillingZip={() => {
                const formEl = formRef.current
                if (!formEl) return undefined
                return String(new FormData(formEl).get("postal") ?? "").trim() || undefined
              }}
              getOrderNumber={async () => {
                if (createdAuthorizeNetOrderRef.current) {
                  return createdAuthorizeNetOrderRef.current
                }
                const formEl = formRef.current
                if (!formEl || !formEl.reportValidity()) return null
                const form = new FormData(formEl)
                const get = (name: string) => String(form.get(name) ?? "")
                setFailed(false)
                const result = await placeOrder({
                  market: store.market,
                  lang: store.lang,
                  lines: lines.map((l) => ({ slug: l.slug, quantity: l.quantity })),
                  email: get("email"),
                  phone: get("phone"),
                  firstName: get("given-name"),
                  lastName: get("family-name"),
                  address: get("address"),
                  postal: get("postal"),
                  city: get("city"),
                  state: get("state"),
                  country: get("country"),
                  accepted: true,
                  paymentProvider: "authorizenet",
                })
                if (!result.ok) {
                  setFailed(true)
                  return null
                }
                createdAuthorizeNetOrderRef.current = result.orderNumber
                return result.orderNumber
              }}
              onSuccess={(orderNumber) => {
                setPlaced(true)
                clear()
                router.push(storePath(store, `/order/${orderNumber}`))
              }}
            />
          }
          squareAction={
            !isEu ? (
              <PayButton pending={pending}>
                {pending
                  ? x.checkout.placing
                  : getPaymentMethodCopy(store.lang).squareCta}
              </PayButton>
            ) : undefined
          }
          zenAction={
            !isEu ? (
              <PayButton pending={pending}>
                {pending
                  ? x.checkout.placing
                  : getPaymentMethodCopy(store.lang).ngeniusCta}
              </PayButton>
            ) : undefined
          }
          redsysAction={
            isEu ? (
              <PayButton pending={pending}>
                {pending
                  ? x.checkout.placing
                  : getRedsysCopy(store.lang).cta}
              </PayButton>
            ) : undefined
          }
          cssCapitalAction={
            isEu ? (
              <PayButton pending={pending}>
                {pending
                  ? x.checkout.placing
                  : getCssCapitalCopy(store.lang).cta}
              </PayButton>
            ) : undefined
          }
          ngeniusAction={
            isEu ? (
              <PayButton pending={pending}>
                {pending
                  ? x.checkout.placing
                  : getPaymentMethodCopy(store.lang).ngeniusCta}
              </PayButton>
            ) : undefined
          }
          sepaAction={
            isEu ? (
              <div className="flex flex-col gap-3">
                <SepaBankDetails lang={store.lang} />
                <PayButton pending={pending}>
                  {pending ? x.checkout.placing : getSepaCopy(store.lang).checkoutCta}
                </PayButton>
                <p className="text-center text-[11px] leading-snug text-muted-foreground">
                  {getSepaCopy(store.lang).checkoutNote}
                </p>
              </div>
            ) : undefined
          }
          cardAction={
            <PayButton pending={pending}>
              {pending
                ? x.checkout.placing
                : getPaymentMethodCopy(store.lang).cardCta}
            </PayButton>
          }
          paypalAction={
            <PayPalOrderButtons
              currency={MARKETS[market].currency}
              totalCents={Math.max(
                0,
                subtotalCents - computeMemberDiscountCents(subtotalCents, Boolean(session?.user)),
              )}
              disabled={pending}
              validateBeforeApplePay={() => Boolean(formRef.current?.reportValidity())}
              onFallbackToCard={
                isEu && isMethodEnabledForMarket(paymentSettings, "ngenius", "eu")
                  ? () => setPaymentChoice("ngenius")
                  : isMethodEnabledForMarket(paymentSettings, "authorizenet", market)
                    ? () => setPaymentChoice("authorizenet")
                    : !isEu && isMethodEnabledForMarket(paymentSettings, "square", "us")
                      ? () => setPaymentChoice("square")
                      : !isEu && isMethodEnabledForMarket(paymentSettings, "zen", "us")
                        ? () => setPaymentChoice("zen")
                        : isMethodEnabledForMarket(paymentSettings, "shopify", market)
                          ? () => setPaymentChoice("card")
                          : undefined
              }
              getOrderNumber={async () => {
                if (createdPayPalOrderRef.current) {
                  return createdPayPalOrderRef.current
                }
                const formEl = formRef.current
                if (!formEl) return null
                if (!formEl.reportValidity()) return null
                const form = new FormData(formEl)
                const get = (name: string) => String(form.get(name) ?? "")
                setFailed(false)
                const result = await placeOrder({
                  market: store.market,
                  lang: store.lang,
                  lines: lines.map((l) => ({ slug: l.slug, quantity: l.quantity })),
                  email: get("email"),
                  phone: get("phone"),
                  firstName: get("given-name"),
                  lastName: get("family-name"),
                  address: get("address"),
                  postal: get("postal"),
                  city: get("city"),
                  state: get("state"),
                  country: get("country"),
                  accepted: true,
                  paymentProvider: "paypal",
                })
                if (!result.ok) {
                  setFailed(true)
                  return null
                }
                createdPayPalOrderRef.current = result.orderNumber
                return result.orderNumber
              }}
              onSuccess={(orderNumber) => {
                setPlaced(true)
                clear()
                router.push(storePath(store, `/order/${orderNumber}`))
              }}
            />
          }
        />
        {failed && (
          <p role="alert" className="text-sm text-primary">
            {x.checkout.error}
          </p>
        )}

        <div className="flex flex-col gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            <Link href={policyHref(store, "shipping")} className="underline underline-offset-4" target="_blank">
              {dict.product.shipping}
            </Link>
            <Link href={policyHref(store, "returns")} className="underline underline-offset-4" target="_blank">
              {t.returnsLink}
            </Link>
            <Link href={policyHref(store, "payments")} className="underline underline-offset-4" target="_blank">
              {t.payment}
            </Link>
            <Link href={policyHref(store, "privacy")} className="underline underline-offset-4" target="_blank">
              {t.privacyLink}
            </Link>
            <Link href={policyHref(store, "terms")} className="underline underline-offset-4" target="_blank">
              {t.termsLink}
            </Link>
          </div>
          <p className="leading-relaxed">
            {COMPANY.legalName} · {companyAddressLine} · {COMPANY.phoneDisplay} · {COMPANY.email}
          </p>
        </div>
      </aside>
    </form>
  )
}

function Field({ label, name, ...props }: { label: string; name: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = `field-${name}`
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="label-caps text-muted-foreground">
        {label}
      </label>
      <input
        id={id}
        name={name}
        className="h-12 w-full rounded-md border border-border bg-background px-3 text-base transition-colors hover:border-foreground/40 focus-visible:outline-2 focus-visible:outline-ring sm:h-11 sm:text-sm"
        {...props}
      />
    </div>
  )
}

function SectionLegend({ icon, children }: { icon: Icon3DName; children: React.ReactNode }) {
  return (
    <legend className="label-caps float-left mb-2 flex w-full items-center gap-3 sm:col-span-2">
      <Icon3D name={icon} size="md" />
      {children}
    </legend>
  )
}
