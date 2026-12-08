"use client"

import { useEffect, useMemo, useState, useTransition } from "react"
import Link from "next/link"
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  History,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Send,
  XCircle,
} from "lucide-react"
import {
  sendPaymentLinkAction,
  sendTransferDetailsAction,
  updateTransferRequestAction,
} from "@/lib/actions/manual-transfers"
import {
  formatRequisiteFieldsForDisplay,
  MANUAL_METHOD_ADMIN_LABELS,
  MANUAL_STATUS_ADMIN_LABELS,
  MANUAL_TRANSFER_METHODS,
  MANUAL_TRANSFER_STATUSES,
  type ManualTransferMethod,
  type ManualTransferRequestDTO,
  type ManualTransferRequisite,
  type ManualTransferStatus,
} from "@/lib/payments/manual-transfers-types"
import { formatPrice } from "@/lib/markets"
import { cn } from "@/lib/utils"

function statusPillClass(status: ManualTransferStatus): string {
  switch (status) {
    case "pending_details":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-400"
    case "details_sent":
      return "bg-blue-500/15 text-blue-700 dark:text-blue-400"
    case "awaiting_verification":
      return "bg-purple-500/15 text-purple-700 dark:text-purple-400"
    case "paid":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
    case "cancelled":
    case "expired":
      return "bg-destructive/15 text-destructive"
  }
}

function methodBadgeClass(method: ManualTransferMethod): string {
  switch (method) {
    case "ach":
      return "bg-[#0B5FFF]/15 text-[#0B5FFF] dark:text-blue-400"
    case "zelle":
      return "bg-[#6D1ED4]/15 text-[#6D1ED4] dark:text-purple-400"
    case "wire":
      return "bg-secondary text-secondary-foreground"
    case "payment_link":
      return "bg-[#0F6E56]/15 text-[#0F6E56] dark:text-emerald-400"
  }
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

function resolveMemoTemplate(template: string | null | undefined, orderNumber: string): string {
  if (!template?.trim()) return `Order ${orderNumber}`
  return template.replace(/\{\{\s*orderNumber\s*\}\}/gi, orderNumber)
}

export function RequestsWorkbench({
  requests,
  requisites,
  onRequestUpdated,
  onGoToRequisites,
}: {
  requests: ManualTransferRequestDTO[]
  requisites: ManualTransferRequisite[]
  onRequestUpdated: (updated: ManualTransferRequestDTO) => void
  onGoToRequisites: () => void
}) {
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [methodFilter, setMethodFilter] = useState<string>("all")
  const [marketFilter, setMarketFilter] = useState<string>("all")
  const [selectedId, setSelectedId] = useState<string | null>(requests[0]?.id ?? null)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return requests.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false
      if (methodFilter !== "all" && r.method !== methodFilter) return false
      if (marketFilter !== "all" && r.market !== marketFilter) return false
      if (!q) return true
      return (
        r.orderNumber.toLowerCase().includes(q) ||
        r.customerEmail.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        (r.paymentReference?.toLowerCase().includes(q) ?? false) ||
        (r.paymentLinkUrl?.toLowerCase().includes(q) ?? false)
      )
    })
  }, [requests, search, statusFilter, methodFilter, marketFilter])

  const selected = useMemo(
    () => filtered.find((r) => r.id === selectedId) ?? filtered[0] ?? null,
    [filtered, selectedId],
  )

  // Issue form state for the selected request
  const [issueMethod, setIssueMethod] = useState<ManualTransferMethod>(selected?.method ?? "ach")
  const [selectedRequisiteId, setSelectedRequisiteId] = useState<string>("")
  const [paymentReference, setPaymentReference] = useState<string>("")
  const [paymentLinkUrl, setPaymentLinkUrl] = useState<string>("")
  const [paymentInstructions, setPaymentInstructions] = useState<string>("")
  const [adminNotes, setAdminNotes] = useState<string>("")
  const [syncOrderOnPaid, setSyncOrderOnPaid] = useState<boolean>(true)
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const activeRequisitesForMethod = useMemo(
    () =>
      requisites.filter(
        (req) =>
          req.isActive &&
          req.method === issueMethod &&
          (req.market === "all" || !selected || req.market === selected.market),
      ),
    [requisites, issueMethod, selected],
  )

  const fallbackRequisitesForMethod = useMemo(
    () => requisites.filter((req) => req.isActive && req.method === issueMethod),
    [requisites, issueMethod],
  )

  const availableRequisites =
    activeRequisitesForMethod.length > 0
      ? activeRequisitesForMethod
      : fallbackRequisitesForMethod

  // Sync form when selected request changes
  useEffect(() => {
    if (!selected) return
    setIssueMethod(selected.method)
    setAdminNotes(selected.adminNotes ?? "")
    setPaymentLinkUrl(selected.paymentLinkUrl ?? "")
    setNotice(null)

    const matchingReqs = requisites.filter(
      (r) => r.isActive && r.method === selected.method,
    )
    const preferred =
      matchingReqs.find((r) => r.id === selected.requisiteId) ??
      matchingReqs.find((r) => r.isDefault) ??
      matchingReqs[0]

    if (preferred) {
      setSelectedRequisiteId(preferred.id)
      setPaymentReference(
        selected.paymentReference ||
          resolveMemoTemplate(preferred.memoTemplate, selected.orderNumber),
      )
      setPaymentInstructions(
        selected.paymentInstructions ?? preferred.instructions ?? "",
      )
    } else {
      setSelectedRequisiteId("")
      setPaymentReference(selected.paymentReference || `Order ${selected.orderNumber}`)
      setPaymentInstructions(selected.paymentInstructions ?? "")
    }
  }, [selected?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleMethodChange = (nextMethod: ManualTransferMethod) => {
    setIssueMethod(nextMethod)
    if (!selected) return
    const matching = requisites.filter((r) => r.isActive && r.method === nextMethod)
    const preferred = matching.find((r) => r.isDefault) ?? matching[0]
    if (preferred) {
      setSelectedRequisiteId(preferred.id)
      setPaymentReference(resolveMemoTemplate(preferred.memoTemplate, selected.orderNumber))
      setPaymentInstructions(preferred.instructions ?? "")
    } else {
      setSelectedRequisiteId("")
    }
  }

  const handleRequisiteChange = (nextReqId: string) => {
    setSelectedRequisiteId(nextReqId)
    if (!selected) return
    const found = requisites.find((r) => r.id === nextReqId)
    if (found) {
      setPaymentReference(resolveMemoTemplate(found.memoTemplate, selected.orderNumber))
      setPaymentInstructions(found.instructions ?? "")
    }
  }

  const chosenRequisite = requisites.find((r) => r.id === selectedRequisiteId) ?? null

  const copyText = (key: string, val: string) => {
    void navigator.clipboard.writeText(val)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(null), 1500)
  }

  const handleSendDetails = () => {
    if (!selected || !selectedRequisiteId) return
    setNotice(null)
    startTransition(async () => {
      const res = await sendTransferDetailsAction({
        requestId: selected.id,
        requisiteId: selectedRequisiteId,
        paymentReference,
        paymentInstructions,
        adminNotes,
      })
      if (!res.ok) {
        setNotice({ kind: "err", text: res.error })
        return
      }
      if (res.data?.request) {
        onRequestUpdated({
          ...selected,
          ...res.data.request,
        })
      }
      setNotice({
        kind: "ok",
        text: res.message ?? "Реквизиты отправлены клиенту",
      })
    })
  }

  const handleSendPaymentLink = () => {
    if (!selected || !paymentLinkUrl.trim()) return
    setNotice(null)
    startTransition(async () => {
      const res = await sendPaymentLinkAction({
        requestId: selected.id,
        paymentLinkUrl,
        paymentInstructions,
        adminNotes,
      })
      if (!res.ok) {
        setNotice({ kind: "err", text: res.error })
        return
      }
      if (res.data?.request) {
        onRequestUpdated({
          ...selected,
          ...res.data.request,
        })
        setPaymentLinkUrl(res.data.request.paymentLinkUrl ?? paymentLinkUrl)
      }
      setNotice({
        kind: "ok",
        text: res.message ?? "Payment Link отправлен клиенту",
      })
    })
  }

  const handleStatusChange = (nextStatus: ManualTransferStatus, syncOrder = false) => {
    if (!selected) return
    setNotice(null)
    startTransition(async () => {
      const res = await updateTransferRequestAction({
        requestId: selected.id,
        status: nextStatus,
        adminNotes,
        syncOrderStatus: syncOrder,
      })
      if (!res.ok) {
        setNotice({ kind: "err", text: res.error })
        return
      }
      if (res.data) {
        onRequestUpdated({
          ...selected,
          ...res.data,
          orderStatus:
            syncOrder && nextStatus === "paid"
              ? "paid"
              : syncOrder && nextStatus === "cancelled"
                ? "cancelled"
                : selected.orderStatus,
        })
      }
      setNotice({
        kind: "ok",
        text: `Статус обновлён: ${MANUAL_STATUS_ADMIN_LABELS[nextStatus]}`,
      })
    })
  }

  const handleSaveNotes = () => {
    if (!selected) return
    setNotice(null)
    startTransition(async () => {
      const res = await updateTransferRequestAction({
        requestId: selected.id,
        adminNotes,
      })
      if (!res.ok) {
        setNotice({ kind: "err", text: res.error })
        return
      }
      if (res.data) {
        onRequestUpdated({ ...selected, ...res.data })
      }
      setNotice({ kind: "ok", text: "Внутренняя заметка сохранена" })
    })
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск по номеру заказа, email, имени или комментарию..."
              className="h-10 w-full rounded-md border border-border bg-background pl-9 pr-3 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Фильтр по статусу"
              className="h-10 rounded-md border border-border bg-background px-3 text-sm"
            >
              <option value="all">Все статусы ({requests.length})</option>
              {MANUAL_TRANSFER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {MANUAL_STATUS_ADMIN_LABELS[st]} (
                  {requests.filter((r) => r.status === st).length})
                </option>
              ))}
            </select>
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
              aria-label="Фильтр по методу"
              className="h-10 rounded-md border border-border bg-background px-3 text-sm"
            >
              <option value="all">Все методы</option>
              {MANUAL_TRANSFER_METHODS.map((m) => (
                <option key={m} value={m}>
                  {MANUAL_METHOD_ADMIN_LABELS[m]}
                </option>
              ))}
            </select>
            <select
              value={marketFilter}
              onChange={(e) => setMarketFilter(e.target.value)}
              aria-label="Фильтр по рынку"
              className="h-10 rounded-md border border-border bg-background px-3 text-sm"
            >
              <option value="all">Все рынки</option>
              <option value="us">US (USD)</option>
              <option value="eu">EU (EUR)</option>
            </select>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card/50 py-16 text-center">
          <p className="font-semibold text-foreground">Заявок не найдено</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Когда покупатель выберет ACH, Zelle или Wire в чекауте, заявка сразу появится здесь.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left list */}
          <div className="flex flex-col gap-2 lg:col-span-5">
            {filtered.map((req) => {
              const isSelected = selected?.id === req.id
              return (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => setSelectedId(req.id)}
                  className={cn(
                    "flex flex-col gap-2 rounded-xl border p-3.5 text-left transition-colors",
                    isSelected
                      ? "border-primary bg-primary/5 shadow-sm"
                      : "border-border bg-card hover:border-foreground/30",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-foreground">
                        {req.orderNumber}
                      </span>
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase",
                          methodBadgeClass(req.method),
                        )}
                      >
                        {req.method}
                      </span>
                      <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
                        {req.market}
                      </span>
                    </div>
                    <span className="font-mono text-sm font-bold tabular-nums text-foreground">
                      {formatPrice(req.amountCents, req.market, req.market === "eu" ? "de-DE" : "en-US")}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-foreground">
                      {req.customerName} ·{" "}
                      <span className="text-muted-foreground">{req.customerEmail}</span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold",
                        statusPillClass(req.status),
                      )}
                    >
                      {MANUAL_STATUS_ADMIN_LABELS[req.status]}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {formatDateTime(req.createdAt)}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          {/* Right detail workbench */}
          {selected && (
            <div className="flex flex-col gap-5 rounded-xl border border-border bg-card p-5 lg:col-span-7 lg:self-start">
              {/* Top header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-mono text-lg font-extrabold text-foreground">
                      {selected.orderNumber}
                    </h2>
                    <button
                      type="button"
                      onClick={() => copyText("ord", selected.orderNumber)}
                      className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground hover:text-foreground"
                    >
                      {copiedKey === "ord" ? (
                        <Check className="size-3 text-emerald-600" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                    </button>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold",
                        statusPillClass(selected.status),
                      )}
                    >
                      {MANUAL_STATUS_ADMIN_LABELS[selected.status]}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {selected.customerName} ·{" "}
                    <button
                      type="button"
                      onClick={() => copyText("email", selected.customerEmail)}
                      className="underline underline-offset-2 hover:text-foreground"
                    >
                      {selected.customerEmail}
                    </button>
                    {selected.customerPhone ? ` · ${selected.customerPhone}` : ""}
                  </p>
                  {selected.shippingSummary && (
                    <p className="text-xs text-muted-foreground">
                      Доставка: {selected.shippingSummary}
                    </p>
                  )}
                </div>

                <div className="flex flex-col items-end gap-1">
                  <span className="font-mono text-xl font-black tabular-nums text-foreground">
                    {formatPrice(
                      selected.amountCents,
                      selected.market,
                      selected.market === "eu" ? "de-DE" : "en-US",
                    )}
                  </span>
                  <Link
                    href={`/admin/orders?q=${encodeURIComponent(selected.orderNumber)}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  >
                    Открыть заказ
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </Link>
                </div>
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
                    <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <XCircle className="size-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{notice.text}</span>
                </div>
              )}

              {/* Customer note & items */}
              {(selected.customerNote || (selected.items && selected.items.length > 0)) && (
                <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3.5 text-xs">
                  {selected.customerNote && (
                    <div className="rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-foreground">
                      <span className="font-semibold">Комментарий клиента: </span>
                      {selected.customerNote}
                    </div>
                  )}
                  {selected.items && selected.items.length > 0 && (
                    <ul className="flex flex-col gap-1">
                      {selected.items.map((item) => (
                        <li key={item.id} className="flex justify-between gap-3">
                          <span>
                            {item.quantity} × {item.productName}
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatPrice(
                              item.lineTotalCents,
                              selected.market,
                              selected.market === "eu" ? "de-DE" : "en-US",
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Issue & Send Requisites Section */}
              <div className="flex flex-col gap-3.5 rounded-xl border border-primary/35 bg-primary/[0.03] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Mail className="size-4 text-primary" aria-hidden="true" />
                    <h3 className="text-sm font-bold uppercase tracking-wide text-foreground">
                      Выдача реквизитов клиенту
                    </h3>
                  </div>
                  {selected.detailsSentCount > 0 && selected.detailsSentAt && (
                    <span className="font-mono text-[11px] text-muted-foreground">
                      Отправлено {selected.detailsSentCount}× · {formatDateTime(selected.detailsSentAt)}
                    </span>
                  )}
                </div>

                {/* Method switcher */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-muted-foreground">Метод:</span>
                  {MANUAL_TRANSFER_METHODS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleMethodChange(m)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors",
                        issueMethod === m
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {MANUAL_METHOD_ADMIN_LABELS[m]}
                    </button>
                  ))}
                </div>

                {issueMethod === "payment_link" ? (
                  <>
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="payment-link-url"
                        className="text-xs font-semibold text-muted-foreground"
                      >
                        Payment Link (HTTPS)
                      </label>
                      <input
                        id="payment-link-url"
                        type="url"
                        inputMode="url"
                        value={paymentLinkUrl}
                        onChange={(e) => setPaymentLinkUrl(e.target.value)}
                        placeholder="https://"
                        className="h-10 w-full rounded-md border border-border bg-background px-3 font-mono text-sm"
                      />
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Ссылка уйдёт покупателю на почту и появится в личном кабинете. Заказ не
                        станет оплаченным, пока вы сами не подтвердите оплату.
                      </p>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="payment-link-instr"
                        className="text-xs font-semibold text-muted-foreground"
                      >
                        Комментарий для покупателя (письмо и личный кабинет)
                      </label>
                      <textarea
                        id="payment-link-instr"
                        rows={3}
                        value={paymentInstructions}
                        onChange={(e) => setPaymentInstructions(e.target.value)}
                        placeholder="Например: оплатите точную сумму по ссылке. После оплаты мы подтвердим заказ."
                        className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm leading-relaxed"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isPending || !paymentLinkUrl.trim()}
                        onClick={handleSendPaymentLink}
                        className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                      >
                        {isPending ? (
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Send className="size-4" aria-hidden="true" />
                        )}
                        {selected.detailsSentCount > 0
                          ? "Обновить Payment Link (Email + ЛК)"
                          : "Отправить Payment Link (Email + ЛК)"}
                      </button>
                    </div>
                  </>
                ) : availableRequisites.length === 0 ? (
                  <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-amber-500/50 bg-amber-500/10 p-3 text-sm">
                    <p className="font-medium text-foreground">
                      Нет активных реквизитов для метода «{MANUAL_METHOD_ADMIN_LABELS[issueMethod]}».
                    </p>
                    <button
                      type="button"
                      onClick={onGoToRequisites}
                      className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                    >
                      + Добавить реквизиты во вкладке «Реквизиты»
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="req-select"
                        className="text-xs font-semibold text-muted-foreground"
                      >
                        Выберите реквизит
                      </label>
                      <select
                        id="req-select"
                        value={selectedRequisiteId}
                        onChange={(e) => handleRequisiteChange(e.target.value)}
                        className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm font-medium"
                      >
                        {availableRequisites.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.label} ({r.currency}
                            {r.isDefault ? " · По умолчанию" : ""} · исп. {r.usageCount}×)
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Preview of selected requisite */}
                    {chosenRequisite && (
                      <div className="rounded-lg border border-border bg-background p-3 text-xs">
                        <p className="mb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Что получит покупатель ({chosenRequisite.label})
                        </p>
                        <dl className="grid gap-1.5 sm:grid-cols-2">
                          {formatRequisiteFieldsForDisplay({
                            requisiteId: chosenRequisite.id,
                            method: chosenRequisite.method,
                            label: chosenRequisite.label,
                            currency: chosenRequisite.currency,
                            recipientName: chosenRequisite.recipientName,
                            bankName: chosenRequisite.bankName,
                            routingNumber: chosenRequisite.routingNumber,
                            accountNumber: chosenRequisite.accountNumber,
                            accountType: chosenRequisite.accountType,
                            swiftBic: chosenRequisite.swiftBic,
                            iban: chosenRequisite.iban,
                            bankAddress: chosenRequisite.bankAddress,
                            zelleEmail: chosenRequisite.zelleEmail,
                            zellePhone: chosenRequisite.zellePhone,
                          }).map((f) => (
                            <div key={`${f.label}-${f.value}`} className="flex flex-col">
                              <dt className="text-[11px] text-muted-foreground">{f.label}</dt>
                              <dd className="font-mono font-semibold text-foreground break-all">
                                {f.value}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    )}

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="payment-ref"
                        className="text-xs font-semibold text-muted-foreground"
                      >
                        Обязательный комментарий / Назначение перевода (Memo / Reference)
                      </label>
                      <input
                        id="payment-ref"
                        type="text"
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                        placeholder={`Order ${selected.orderNumber}`}
                        className="h-10 w-full rounded-md border border-border bg-background px-3 font-mono text-sm"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="payment-instr"
                        className="text-xs font-semibold text-muted-foreground"
                      >
                        Указания к переводу (отобразятся в письме и в Личном кабинете)
                      </label>
                      <textarea
                        id="payment-instr"
                        rows={3}
                        value={paymentInstructions}
                        onChange={(e) => setPaymentInstructions(e.target.value)}
                        placeholder="Например: Укажите номер заказа в комментарии к переводу и отправьте точную сумму. После зачисления мы сразу отправим шины."
                        className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm leading-relaxed"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isPending || !selectedRequisiteId}
                        onClick={handleSendDetails}
                        className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                      >
                        {isPending ? (
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        ) : selected.detailsSentCount > 0 ? (
                          <RefreshCw className="size-4" aria-hidden="true" />
                        ) : (
                          <Send className="size-4" aria-hidden="true" />
                        )}
                        {selected.detailsSentCount > 0
                          ? "Обновить и отправить повторно (Email + ЛК)"
                          : "Отправить реквизиты клиенту (Email + ЛК)"}
                      </button>
                    </div>
                  </>
                )}
              </div>

              {/* Status & Payment confirmation */}
              <div className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Управление статусом заявки и заказа
                </h3>

                <label className="flex items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={syncOrderOnPaid}
                    onChange={(e) => setSyncOrderOnPaid(e.target.checked)}
                    className="size-4 accent-primary"
                  />
                  <span>
                    Синхронизировать статус заказа в «Заказах» (при «Оплачено» — перевести заказ в
                    Paid и отправить клиенту письмо об оплате)
                  </span>
                </label>

                <div className="flex flex-wrap gap-2">
                  {selected.status !== "paid" && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStatusChange("paid", syncOrderOnPaid)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      Подтвердить оплату (Paid)
                    </button>
                  )}
                  {selected.status !== "cancelled" && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStatusChange("cancelled", syncOrderOnPaid)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-3 text-xs font-semibold text-destructive hover:bg-destructive/20 disabled:opacity-50"
                    >
                      <XCircle className="size-3.5" aria-hidden="true" />
                      Отменить
                    </button>
                  )}
                  {selected.status !== "expired" && selected.status !== "paid" && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStatusChange("expired", false)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:opacity-90 disabled:opacity-50"
                    >
                      <Clock className="size-3.5" aria-hidden="true" />
                      Просрочена
                    </button>
                  )}
                  {selected.status !== "pending_details" && selected.status !== "paid" && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStatusChange("pending_details", false)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
                    >
                      Вернуть в «Ждёт реквизиты»
                    </button>
                  )}
                </div>
              </div>

              {/* Internal Admin Notes */}
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="admin-notes"
                  className="text-xs font-bold uppercase tracking-wider text-muted-foreground"
                >
                  Внутренняя заметка администратора (клиент не видит)
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <textarea
                    id="admin-notes"
                    rows={2}
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    placeholder="Например: Проверили выписку Chase, ждём клиринг..."
                    className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleSaveNotes}
                    className="h-10 shrink-0 self-end rounded-md border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:opacity-90 disabled:opacity-50"
                  >
                    Сохранить заметку
                  </button>
                </div>
              </div>

              {/* Audit Timeline */}
              {selected.history.length > 0 && (
                <div className="flex flex-col gap-2 border-t border-border pt-4">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    <History className="size-3.5" aria-hidden="true" />
                    История операций
                  </div>
                  <ol className="flex flex-col gap-1.5 text-xs">
                    {[...selected.history].reverse().map((ev, idx) => (
                      <li
                        key={`${ev.at}-${idx}`}
                        className="flex items-baseline justify-between gap-3 rounded bg-muted/40 px-2.5 py-1.5"
                      >
                        <span className="text-foreground">{ev.summary}</span>
                        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                          {formatDateTime(ev.at)}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
