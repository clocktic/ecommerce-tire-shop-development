"use client"

import { useState, useTransition } from "react"
import { AlertTriangle, CheckCircle2, CreditCard, Globe, Loader2 } from "lucide-react"
import { savePaymentSettings } from "@/lib/actions/admin"
import type {
  PaymentMethodSettings,
  PaymentProviderEnvStatus,
  PaymentProviderKey,
  PaymentSettingKey,
} from "@/lib/payments/settings-types"
import { cn } from "@/lib/utils"

interface MethodItem {
  key: PaymentSettingKey
  provider: PaymentProviderKey
  title: string
  description: string
  badges: string[]
}

const US_METHODS: MethodItem[] = [
  {
    key: "authorizenetUs",
    provider: "authorizenet",
    title: "Authorize.net (Карта)",
    description: "Защищённая платёжная страница Authorize.net Accept Hosted (VISA, Mastercard, AMEX, Discover).",
    badges: ["VISA", "Mastercard", "AMEX", "Discover"],
  },
  {
    key: "paypalUs",
    provider: "paypal",
    title: "PayPal",
    description: "PayPal, Venmo, Pay Later, Apple Pay, Google Pay и банковские карты через PayPal.",
    badges: ["PayPal", "Venmo", "Pay Later", "VISA / MC"],
  },
  {
    key: "shopifyUs",
    provider: "shopify",
    title: "Shopify Checkout",
    description: "Оплата картой через Shopify Draft Order (VISA, MC, AMEX, Apple Pay, G Pay, Shop Pay).",
    badges: ["VISA / MC / AMEX", "Apple Pay", "Shop Pay"],
  },
  {
    key: "squareUs",
    provider: "square",
    title: "Square",
    description: "Square Payment Link (карты, Apple Pay, Google Pay).",
    badges: ["VISA / MC / AMEX", "Apple Pay", "G Pay"],
  },
  {
    key: "zenUs",
    provider: "zen",
    title: "ZEN Payments",
    description: "Платёжная форма ZEN (банковские карты, Apple Pay, Google Pay).",
    badges: ["VISA / MC", "Apple Pay", "G Pay"],
  },
]

const EU_METHODS: MethodItem[] = [
  {
    key: "redsysEu",
    provider: "redsys",
    title: "Redsys (Карта)",
    description: "Оплата картами для Европы через Redsys. Покупатель переходит на защищённую страницу 3D Secure.",
    badges: ["VISA", "Mastercard", "3D Secure", "EUR"],
  },
  {
    key: "csscapitalEu",
    provider: "csscapital",
    title: "CSS Capital (Visa / Mastercard)",
    description: "Основная оплата картами для Европы. Покупатель переходит на защищённую страницу CSS Capital.",
    badges: ["VISA", "Mastercard", "EUR"],
  },
  {
    key: "ngeniusEu",
    provider: "ngenius",
    title: "N-Genius (Карта)",
    description: "Основной карточный эквайринг для Европы (VISA, Mastercard, EUR).",
    badges: ["VISA", "Mastercard", "EUR"],
  },
  {
    key: "authorizenetEu",
    provider: "authorizenet",
    title: "Authorize.net (Карта)",
    description: "Защищённая платёжная страница Authorize.net Accept Hosted (VISA, Mastercard, AMEX, Discover).",
    badges: ["VISA", "Mastercard", "AMEX", "Discover"],
  },
  {
    key: "paypalEu",
    provider: "paypal",
    title: "PayPal",
    description: "PayPal, Pay Later и оплата картой через PayPal в EUR.",
    badges: ["PayPal", "Pay Later", "VISA / MC"],
  },
  {
    key: "shopifyEu",
    provider: "shopify",
    title: "Shopify Checkout",
    description: "Оплата картой через Shopify Checkout (VISA, MC, AMEX, Apple Pay, Shop Pay).",
    badges: ["VISA / MC / AMEX", "Apple Pay", "Shop Pay"],
  },
  {
    key: "sepaEu",
    provider: "sepa",
    title: "SEPA Bank Transfer",
    description: "Банковский перевод по реквизитам IBAN/BIC в EUR с ручным подтверждением.",
    badges: ["SEPA", "IBAN / BIC", "EUR"],
  },
]

export function PaymentSettingsManager({
  initialSettings,
  envStatus,
}: {
  initialSettings: PaymentMethodSettings
  envStatus: PaymentProviderEnvStatus
}) {
  const [settings, setSettings] = useState<PaymentMethodSettings>(initialSettings)
  const [pendingKey, setPendingKey] = useState<PaymentSettingKey | null>(null)
  const [isPending, startTransition] = useTransition()
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null)

  const usActiveCount = US_METHODS.filter((m) => settings[m.key]).length
  const euActiveCount = EU_METHODS.filter((m) => settings[m.key]).length

  const handleToggle = (key: PaymentSettingKey) => {
    const prev = settings
    const next: PaymentMethodSettings = { ...settings, [key]: !settings[key] }
    setSettings(next)
    setPendingKey(key)
    setNotice(null)

    startTransition(async () => {
      const res = await savePaymentSettings(next)
      setPendingKey(null)
      if (!res.ok) {
        setSettings(prev)
        setNotice({ kind: "err", text: res.error ?? "Не удалось сохранить настройки" })
        return
      }
      setNotice({ kind: "ok", text: "Изменения сохранены и сразу применены на сайте" })
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-expanded text-2xl font-extrabold uppercase tracking-tight">
            Способы оплаты
          </h1>
          <p className="text-sm text-muted-foreground">
            Включайте и отключайте провайдеров оплаты отдельно для США и Европы. Изменения действуют мгновенно — без повторного деплоя.
          </p>
        </div>

        {notice && (
          <div
            role="status"
            className={cn(
              "flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium",
              notice.kind === "ok"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "border-destructive/40 bg-destructive/10 text-destructive",
            )}
          >
            {notice.kind === "ok" ? (
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span>{notice.text}</span>
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <MarketCard
          title="США (US · USD)"
          subtitle={`Активно способов: ${usActiveCount} из ${US_METHODS.length}`}
          emptyWarning={usActiveCount === 0}
          methods={US_METHODS}
          settings={settings}
          envStatus={envStatus}
          pendingKey={pendingKey}
          isPending={isPending}
          onToggle={handleToggle}
        />

        <MarketCard
          title="Европа (EU · EUR)"
          subtitle={`Активно способов: ${euActiveCount} из ${EU_METHODS.length}`}
          emptyWarning={euActiveCount === 0}
          methods={EU_METHODS}
          settings={settings}
          envStatus={envStatus}
          pendingKey={pendingKey}
          isPending={isPending}
          onToggle={handleToggle}
        />
      </div>

      <div className="rounded-xl border border-border bg-card p-4 text-xs leading-relaxed text-muted-foreground">
        <strong className="text-foreground">Как работает отключение:</strong> выключенный способ оплаты сразу исчезает из чекаута и со страницы неоплаченного заказа, а его API-роут перестаёт создавать новые сессии. При этом вебхуки подтверждения платежей остаются активными, чтобы уже открытые ранее оплаты клиентов дошли до статуса «Оплачен».
      </div>
    </div>
  )
}

function MarketCard({
  title,
  subtitle,
  emptyWarning,
  methods,
  settings,
  envStatus,
  pendingKey,
  isPending,
  onToggle,
}: {
  title: string
  subtitle: string
  emptyWarning: boolean
  methods: MethodItem[]
  settings: PaymentMethodSettings
  envStatus: PaymentProviderEnvStatus
  pendingKey: PaymentSettingKey | null
  isPending: boolean
  onToggle: (key: PaymentSettingKey) => void
}) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-lg border border-border bg-secondary/40 text-foreground">
            <Globe className="size-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-expanded text-base font-bold uppercase">{title}</h2>
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        <CreditCard className="size-4 text-muted-foreground" aria-hidden="true" />
      </div>

      {emptyWarning && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
        >
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          <span>На этом рынке отключены все способы оплаты — покупатели не смогут оплатить заказ.</span>
        </div>
      )}

      <div className="flex flex-col gap-3">
        {methods.map((method) => {
          const enabled = settings[method.key]
          const configured = envStatus[method.provider]
          const busy = isPending && pendingKey === method.key

          return (
            <div
              key={method.key}
              className={cn(
                "flex items-start justify-between gap-4 rounded-lg border p-3.5 transition-colors",
                enabled
                  ? "border-primary/40 bg-secondary/35"
                  : "border-border bg-background/50",
              )}
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">{method.title}</span>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase",
                      enabled
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {enabled ? "Включён" : "Выключен"}
                  </span>
                  {!configured && (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      Нет ключей ENV
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {method.description}
                </p>
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {method.badges.map((badge) => (
                    <span
                      key={badge}
                      className="rounded border border-border/80 bg-background px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label={`${enabled ? "Отключить" : "Включить"} ${method.title} (${title})`}
                disabled={isPending}
                onClick={() => onToggle(method.key)}
                className={cn(
                  "relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60",
                  enabled
                    ? "border-primary bg-primary"
                    : "border-border bg-muted",
                )}
              >
                <span
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full bg-background shadow-sm transition-transform",
                    enabled ? "translate-x-5" : "translate-x-0.5",
                  )}
                >
                  {busy && <Loader2 className="size-3 animate-spin text-muted-foreground" aria-hidden="true" />}
                </span>
              </button>
            </div>
          )
        })}
      </div>
    </section>
  )
}
