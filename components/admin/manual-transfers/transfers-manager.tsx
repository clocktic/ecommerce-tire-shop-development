"use client"

import { useMemo, useState, useTransition } from "react"
import {
  CheckCircle2,
  Clock,
  Inbox,
  Landmark,
  Loader2,
  Send,
  Settings,
  Wallet,
} from "lucide-react"
import { saveManualTransferSettingsAction } from "@/lib/actions/manual-transfers"
import type {
  ManualTransferRequestDTO,
  ManualTransferRequisite,
  ManualTransferSettings,
} from "@/lib/payments/manual-transfers-types"
import type { PaymentMethodSettings } from "@/lib/payments/settings-types"
import { RequestsWorkbench } from "@/components/admin/manual-transfers/requests-workbench"
import { RequisitesPanel } from "@/components/admin/manual-transfers/requisites-panel"
import { SettingsPanel } from "@/components/admin/manual-transfers/settings-panel"
import { cn } from "@/lib/utils"

type TabId = "requests" | "requisites" | "settings"

export function TransfersManager({
  initialSettings,
  initialRequisites,
  initialRequests,
  paymentSettings,
}: {
  initialSettings: ManualTransferSettings
  initialRequisites: ManualTransferRequisite[]
  initialRequests: ManualTransferRequestDTO[]
  paymentSettings: PaymentMethodSettings
}) {
  const [tab, setTab] = useState<TabId>("requests")
  const [settings, setSettings] = useState<ManualTransferSettings>(initialSettings)
  const [requisites, setRequisites] = useState<ManualTransferRequisite[]>(initialRequisites)
  const [requests, setRequests] = useState<ManualTransferRequestDTO[]>(initialRequests)
  const [isToggling, startTransition] = useTransition()

  const stats = useMemo(() => {
    let pending = 0
    let sent = 0
    let awaiting = 0
    let paidCount = 0
    let paidUsdCents = 0
    let paidEurCents = 0

    for (const r of requests) {
      if (r.status === "pending_details") pending++
      else if (r.status === "details_sent") sent++
      else if (r.status === "awaiting_verification") awaiting++
      else if (r.status === "paid") {
        paidCount++
        if (r.market === "eu") paidEurCents += r.amountCents
        else paidUsdCents += r.amountCents
      }
    }
    return { pending, sent, awaiting, paidCount, paidUsdCents, paidEurCents }
  }, [requests])

  const handleQuickMasterToggle = () => {
    const next = { ...settings, enabled: !settings.enabled }
    setSettings(next)
    startTransition(async () => {
      const res = await saveManualTransferSettingsAction(next)
      if (res.ok && res.data) {
        setSettings(res.data)
      } else {
        setSettings(settings)
      }
    })
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header + Quick Master Switch */}
      <header className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-expanded text-2xl font-extrabold uppercase text-foreground">
              Переводы по заявке (ACH / Zelle / Wire)
            </h1>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase",
                settings.enabled
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {settings.enabled ? "Включено в чекауте" : "Отключено"}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Приём заявок на реквизиты из чекаута, выдача банковских реквизитов на Email и в Личный
            кабинет покупателя.
          </p>
        </div>

        <button
          type="button"
          disabled={isToggling}
          onClick={handleQuickMasterToggle}
          className={cn(
            "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors disabled:opacity-50",
            settings.enabled
              ? "border border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20"
              : "bg-primary text-primary-foreground hover:opacity-90",
          )}
        >
          {isToggling && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {settings.enabled ? "Отключить в чекауте" : "Включить в чекауте"}
        </button>
      </header>

      {/* KPI cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center justify-between rounded-xl border border-border bg-card p-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-medium text-muted-foreground">Ждут реквизиты</span>
            <span className="font-mono text-2xl font-black tabular-nums text-foreground">
              {stats.pending}
            </span>
          </div>
          <Clock className="size-5 text-amber-500" aria-hidden="true" />
        </div>

        <div className="flex items-center justify-between rounded-xl border border-border bg-card p-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-medium text-muted-foreground">Реквизиты отправлены</span>
            <span className="font-mono text-2xl font-black tabular-nums text-foreground">
              {stats.sent}
            </span>
          </div>
          <Send className="size-5 text-blue-500" aria-hidden="true" />
        </div>

        <div className="flex items-center justify-between rounded-xl border border-border bg-card p-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-medium text-muted-foreground">
              Клиент отправил перевод
            </span>
            <span className="font-mono text-2xl font-black tabular-nums text-foreground">
              {stats.awaiting}
            </span>
          </div>
          <Inbox className="size-5 text-purple-500" aria-hidden="true" />
        </div>

        <div className="flex items-center justify-between rounded-xl border border-border bg-card p-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-medium text-muted-foreground">Оплачено</span>
            <span className="font-mono text-2xl font-black tabular-nums text-foreground">
              {stats.paidCount}
            </span>
            {(stats.paidUsdCents > 0 || stats.paidEurCents > 0) && (
              <span className="font-mono text-[11px] text-muted-foreground">
                {[
                  stats.paidUsdCents > 0 ? `$${(stats.paidUsdCents / 100).toLocaleString("en-US")}` : null,
                  stats.paidEurCents > 0 ? `€${(stats.paidEurCents / 100).toLocaleString("de-DE")}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            )}
          </div>
          <CheckCircle2 className="size-5 text-emerald-500" aria-hidden="true" />
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setTab("requests")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors",
            tab === "requests"
              ? "bg-primary text-primary-foreground"
              : "bg-card text-muted-foreground hover:text-foreground",
          )}
        >
          <Wallet className="size-4" aria-hidden="true" />
          Заявки
          <span className="rounded-full bg-background/20 px-1.5 py-0.5 font-mono text-[11px]">
            {requests.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab("requisites")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors",
            tab === "requisites"
              ? "bg-primary text-primary-foreground"
              : "bg-card text-muted-foreground hover:text-foreground",
          )}
        >
          <Landmark className="size-4" aria-hidden="true" />
          Реквизиты
          <span className="rounded-full bg-background/20 px-1.5 py-0.5 font-mono text-[11px]">
            {requisites.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab("settings")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors",
            tab === "settings"
              ? "bg-primary text-primary-foreground"
              : "bg-card text-muted-foreground hover:text-foreground",
          )}
        >
          <Settings className="size-4" aria-hidden="true" />
          Настройки чекаута
        </button>
      </div>

      {tab === "requests" && (
        <RequestsWorkbench
          requests={requests}
          requisites={requisites}
          onRequestUpdated={(updated) =>
            setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
          }
          onGoToRequisites={() => setTab("requisites")}
        />
      )}

      {tab === "requisites" && (
        <RequisitesPanel
          requisites={requisites}
          onCreated={(item) => setRequisites((prev) => [item, ...prev])}
          onUpdated={(item) =>
            setRequisites((prev) =>
              prev.map((r) => {
                if (r.id === item.id) return item
                if (item.isDefault && r.method === item.method) return { ...r, isDefault: false }
                return r
              }),
            )
          }
          onDeleted={(id) => setRequisites((prev) => prev.filter((r) => r.id !== id))}
        />
      )}

      {tab === "settings" && (
        <SettingsPanel
          settings={settings}
          paymentSettings={paymentSettings}
          onSettingsUpdated={setSettings}
        />
      )}
    </div>
  )
}
