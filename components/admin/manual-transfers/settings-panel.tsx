"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { CheckCircle2, Globe, Landmark, Loader2, XCircle } from "lucide-react"
import { saveManualTransferSettingsAction } from "@/lib/actions/manual-transfers"
import type { ManualTransferSettings } from "@/lib/payments/manual-transfers-types"
import type { PaymentMethodSettings } from "@/lib/payments/settings-types"
import { cn } from "@/lib/utils"

function SwitchRow({
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  title: string
  description: string
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-background p-3.5">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold text-foreground">{title}</span>
        <span className="text-xs text-muted-foreground">{description}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-50",
          checked ? "bg-primary" : "bg-muted-foreground/30",
        )}
      >
        <span
          className={cn(
            "pointer-events-none inline-block size-5 rounded-full bg-background shadow transition-transform",
            checked ? "translate-x-5" : "translate-x-0",
          )}
        />
      </button>
    </div>
  )
}

export function SettingsPanel({
  settings,
  paymentSettings,
  onSettingsUpdated,
}: {
  settings: ManualTransferSettings
  paymentSettings: PaymentMethodSettings
  onSettingsUpdated: (next: ManualTransferSettings) => void
}) {
  const [draft, setDraft] = useState<ManualTransferSettings>(settings)
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null)
  const [isPending, startTransition] = useTransition()

  const activeStandardUs = [
    paymentSettings.authorizenetUs && "Authorize.net",
    paymentSettings.paypalUs && "PayPal",
    paymentSettings.shopifyUs && "Shopify",
    paymentSettings.squareUs && "Square",
    paymentSettings.zenUs && "ZEN",
  ].filter(Boolean) as string[]

  const activeStandardEu = [
    paymentSettings.redsysEu && "Redsys",
    paymentSettings.csscapitalEu && "CSS Capital",
    paymentSettings.ngeniusEu && "N-Genius",
    paymentSettings.authorizenetEu && "Authorize.net",
    paymentSettings.paypalEu && "PayPal",
    paymentSettings.shopifyEu && "Shopify",
    paymentSettings.sepaEu && "SEPA",
  ].filter(Boolean) as string[]

  const save = (next: ManualTransferSettings) => {
    setDraft(next)
    setNotice(null)
    startTransition(async () => {
      const res = await saveManualTransferSettingsAction(next)
      if (!res.ok) {
        setNotice({ kind: "err", text: res.error })
        return
      }
      if (res.data) {
        setDraft(res.data)
        onSettingsUpdated(res.data)
      }
      setNotice({ kind: "ok", text: res.message ?? "Настройки сохранены" })
    })
  }

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 lg:col-span-7">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <Landmark className="size-4 text-primary" aria-hidden="true" />
          <h2 className="text-sm font-bold uppercase tracking-wide text-foreground">
            Настройки чекаута для переводов по заявке
          </h2>
        </div>

        {notice && (
          <div
            role="status"
            className={cn(
              "flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm font-medium",
              notice.kind === "ok"
                ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "border-destructive/40 bg-destructive/10 text-destructive",
            )}
          >
            {notice.kind === "ok" ? (
              <CheckCircle2 className="size-4 shrink-0" />
            ) : (
              <XCircle className="size-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        <SwitchRow
          title="Включить переводы по заявке в чекауте"
          description="Главный переключатель. Когда включён, покупатели могут выбрать ACH, Zelle или Wire и создать заявку на получение реквизитов."
          checked={draft.enabled}
          disabled={isPending}
          onChange={(v) => save({ ...draft, enabled: v })}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <SwitchRow
            title="Витрина US (USD)"
            description="Показывать переводы покупателям в США"
            checked={draft.enabledUs}
            disabled={isPending}
            onChange={(v) => save({ ...draft, enabledUs: v })}
          />
          <SwitchRow
            title="Витрина EU (EUR)"
            description="Показывать переводы покупателям в Европе"
            checked={draft.enabledEu}
            disabled={isPending}
            onChange={(v) => save({ ...draft, enabledEu: v })}
          />
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Доступные методы перевода
          </span>
          <SwitchRow
            title="ACH Bank Transfer"
            description="Прямой банковский ACH-перевод (Routing + Account Number)"
            checked={draft.achEnabled}
            disabled={isPending}
            onChange={(v) => save({ ...draft, achEnabled: v })}
          />
          <SwitchRow
            title="Zelle Transfer"
            description="Быстрый перевод через Zelle (Email / Phone)"
            checked={draft.zelleEnabled}
            disabled={isPending}
            onChange={(v) => save({ ...draft, zelleEnabled: v })}
          />
          <SwitchRow
            title="Wire Transfer"
            description="Внутренний и международный Wire-перевод (ABA / SWIFT / IBAN)"
            checked={draft.wireEnabled}
            disabled={isPending}
            onChange={(v) => save({ ...draft, wireEnabled: v })}
          />
          <SwitchRow
            title="Payment Link"
            description="Покупатель запрашивает ссылку на оплату. Вы вставляете её в заявке — клиент получает письмо и видит ссылку в личном кабинете."
            checked={draft.paymentLinkEnabled}
            disabled={isPending}
            onChange={(v) => save({ ...draft, paymentLinkEnabled: v })}
          />
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="checkout-notice"
              className="text-xs font-semibold text-muted-foreground"
            >
              Дополнительное уведомление в чекауте (опционально)
            </label>
            <textarea
              id="checkout-notice"
              rows={2}
              value={draft.checkoutNotice ?? ""}
              onChange={(e) => setDraft({ ...draft, checkoutNotice: e.target.value })}
              placeholder="Например: Direct bank transfers carry 0% fee. Payment instructions are issued within 15 minutes during business hours."
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            />
          </div>
          <button
            type="button"
            disabled={isPending}
            onClick={() => save(draft)}
            className="inline-flex h-9 w-fit items-center gap-2 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            {isPending && <Loader2 className="size-3.5 animate-spin" />}
            Сохранить текст уведомления
          </button>
        </div>
      </div>

      {/* Status sidebar */}
      <aside className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 lg:col-span-5 lg:self-start">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <Globe className="size-4 text-primary" aria-hidden="true" />
          <h3 className="text-sm font-bold uppercase tracking-wide text-foreground">
            Совместимость со способами оплаты
          </h3>
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          Переводы по заявке (ACH / Zelle / Wire) работают как при отключённых карточных шлюзах,
          так и параллельно с ними. Если вы отключите все способы оплаты в разделе «Оплата» и
          включите этот модуль, покупатели увидят в чекауте выбранные методы перевода.
        </p>

        <div className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground">US · Карточные шлюзы:</span>
            <span className="font-mono text-muted-foreground">
              {activeStandardUs.length > 0 ? activeStandardUs.join(", ") : "Все отключены"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground">EU · Карточные шлюзы:</span>
            <span className="font-mono text-muted-foreground">
              {activeStandardEu.length > 0 ? activeStandardEu.join(", ") : "Все отключены"}
            </span>
          </div>
        </div>

        <Link
          href="/admin/payments"
          className="inline-flex h-9 w-fit items-center justify-center rounded-md border border-border bg-secondary px-3.5 text-xs font-semibold text-secondary-foreground hover:opacity-90"
        >
          Перейти в настройки шлюзов («Оплата»)
        </Link>
      </aside>
    </div>
  )
}
