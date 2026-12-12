"use client"

import { useEffect, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  SupportedBanksStrip,
  TRANSFER_METHOD_VISUALS,
  TransferMethodIcon,
} from "@/components/ui/transfer-method-icon"
import {
  refreshManualTransferRequestAction,
  reportManualTransferSentAction,
} from "@/lib/actions/manual-transfers"
import {
  formatRequisiteFieldsForDisplay,
  getManualTransferCopy,
  paymentLinkCustomerCopy,
  type ManualTransferRequestDTO,
  type ManualTransferStatus,
} from "@/lib/payments/manual-transfers-types"
import { cn } from "@/lib/utils"

function CopyBtn({
  value,
  copyLabel,
  copiedLabel,
  emphasis = false,
}: {
  value: string
  copyLabel: string
  copiedLabel: string
  emphasis?: boolean
}) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(value)
        setCopied(true)
        setTimeout(() => setCopied(false), 1800)
      }}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition-colors",
        copied
          ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
          : emphasis
            ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground"
            : "border-border bg-background text-foreground hover:border-foreground/40",
      )}
      aria-label={`${copyLabel}: ${value}`}
    >
      {copied ? (
        <>
          <Check className="size-3" aria-hidden="true" />
          <span>{copiedLabel}</span>
        </>
      ) : (
        <>
          <Copy className="size-3" aria-hidden="true" />
          <span>{copyLabel}</span>
        </>
      )}
    </button>
  )
}

const PROGRESS_STEPS: { key: string; label: string }[] = [
  { key: "reserved", label: "Order Reserved" },
  { key: "details", label: "Details Issued" },
  { key: "sent", label: "Transfer Sent" },
  { key: "confirmed", label: "Confirmed" },
]

function getCompletedStepCount(status: ManualTransferStatus): number {
  switch (status) {
    case "pending_details":
      return 1
    case "details_sent":
      return 2
    case "awaiting_verification":
      return 3
    case "paid":
      return 4
    default:
      return 0
  }
}

export function CustomerTransferDetailsCard({
  request: initialRequest,
  amountFormatted,
  lang = "en",
  compact = false,
}: {
  request: ManualTransferRequestDTO
  amountFormatted: string
  lang?: string
  compact?: boolean
}) {
  const router = useRouter()
  const t = getManualTransferCopy(lang)
  const [request, setRequest] = useState(initialRequest)
  const [status, setStatus] = useState<ManualTransferStatus>(initialRequest.status)

  useEffect(() => {
    setRequest(initialRequest)
    setStatus(initialRequest.status)
  }, [initialRequest])
  const [note, setNote] = useState("")
  const [reportedOk, setReportedOk] = useState(false)
  const [copiedAll, setCopiedAll] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const methodInfo = t.methods[request.method]
  const payCopy = request.method === "payment_link" ? paymentLinkCustomerCopy(lang) : null
  const progressSteps = payCopy
    ? PROGRESS_STEPS.map((step, index) => ({
        ...step,
        label: request.autoConfirm && index === 2 ? "Confirmed automatically" : payCopy.steps[index] ?? step.label,
      }))
    : PROGRESS_STEPS
  const visual = TRANSFER_METHOD_VISUALS[request.method]
  const fields = request.requisiteSnapshot
    ? formatRequisiteFieldsForDisplay(request.requisiteSnapshot)
    : []
  const completedSteps = getCompletedStepCount(status)
  const isTerminalClosed = status === "cancelled" || status === "expired"

  const handleReportSent = () => {
    setError(null)
    startTransition(async () => {
      const res = await reportManualTransferSentAction(request.orderNumber, note.trim() || undefined)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setStatus("awaiting_verification")
      setReportedOk(true)
    })
  }

  const handleCopyAll = () => {
    const lines = [
      `Method: ${methodInfo.title}`,
      `Amount: ${amountFormatted}`,
      ...(request.paymentReference ? [`Memo / Reference: ${request.paymentReference}`] : []),
      ...fields.map((f) => `${f.label}: ${f.value}`),
    ]
    void navigator.clipboard.writeText(lines.join("\n"))
    setCopiedAll(true)
    setTimeout(() => setCopiedAll(false), 2000)
  }

  const handleRefreshStatus = () => {
    setRefreshing(true)
    setError(null)
    startTransition(async () => {
      const res = await refreshManualTransferRequestAction(request.orderNumber)
      if (!res.ok || !res.data) {
        setError(res.ok ? "Could not refresh the payment status." : res.error)
        setRefreshing(false)
        return
      }
      setRequest(res.data)
      setStatus(res.data.status)
      setRefreshing(false)
      router.refresh()
    })
  }

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border bg-card shadow-lifted",
        status === "details_sent"
          ? "border-primary/60"
          : status === "paid"
            ? "border-emerald-600/40"
            : "border-border",
      )}
    >
      {/* Top Brand Header */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/40",
          compact ? "px-4 py-3.5" : "px-5 py-4",
        )}
      >
        <div className="flex items-center gap-3">
          <TransferMethodIcon method={request.method} size={compact ? "md" : "lg"} />
          <div className="flex flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-expanded text-sm font-extrabold uppercase tracking-tight text-foreground sm:text-base">
                {methodInfo.title}
              </span>
              <Badge
                variant="secondary"
                className={cn(
                  "rounded px-1.5 py-0 font-mono text-[10px] font-bold uppercase tracking-wider",
                  visual.accentPillClass,
                )}
              >
                {methodInfo.badge}
              </Badge>
            </div>
            <span className="font-mono text-[11px] text-muted-foreground">
              {visual.networkLabel} · {visual.speedLabel}
            </span>
            <SupportedBanksStrip method={request.method} className="pt-1" />
          </div>
        </div>

        <Badge
          variant="outline"
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] font-semibold",
            status === "paid"
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
              : status === "details_sent"
                ? "border-primary/40 bg-primary/15 text-primary"
                : status === "awaiting_verification"
                  ? "border-blue-500/40 bg-blue-500/15 text-blue-700 dark:text-blue-400"
                  : isTerminalClosed
                    ? "border-destructive/40 bg-destructive/15 text-destructive"
                    : "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-400",
          )}
        >
          {status === "paid" ? (
            <CheckCircle2 className="size-3.5" aria-hidden="true" />
          ) : (
            <Clock className="size-3.5" aria-hidden="true" />
          )}
          {t.statusLabels[status]}
        </Badge>
      </div>

      <div className={cn("flex flex-col gap-5", compact ? "p-4" : "p-5")}>
        {/* 4-Step Visual Progress Stepper */}
        {!isTerminalClosed && (
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Transfer progress">
            {progressSteps.map((step, index) => {
              const stepNum = index + 1
              const isDone = stepNum < completedSteps || (stepNum === 4 && status === "paid")
              const isCurrent = stepNum === completedSteps && status !== "paid"
              return (
                <li
                  key={step.key}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-2.5 py-2 transition-colors",
                    isDone
                      ? "border-emerald-500/30 bg-emerald-500/5"
                      : isCurrent
                        ? "border-primary/50 bg-primary/5"
                        : "border-border/60 bg-muted/25",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold",
                      isDone
                        ? "bg-emerald-600 text-white"
                        : isCurrent
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground",
                    )}
                    aria-hidden="true"
                  >
                    {isDone ? <Check className="size-3" /> : stepNum}
                  </span>
                  <span
                    className={cn(
                      "text-xs font-medium leading-tight",
                      isDone || isCurrent ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {step.label}
                  </span>
                </li>
              )
            })}
          </ol>
        )}

        {/* Pending Details State */}
        {status === "pending_details" && (
          <div className="flex flex-col gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
            <div className="flex flex-col gap-1">
              <p className="font-semibold text-foreground">{t.pendingBoxTitle}</p>
              <p className="leading-relaxed text-muted-foreground">{t.pendingBoxBody}</p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                <ShieldCheck className="size-3.5 text-emerald-600" aria-hidden="true" />
                Order #{request.orderNumber} reserved · Amount: {amountFormatted}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRefreshStatus}
                disabled={refreshing}
              >
                <RefreshCw
                  data-icon="inline-start"
                  className={cn(refreshing && "animate-spin")}
                />
                Refresh status
              </Button>
            </div>
          </div>
        )}

        {/* Paid State */}
        {status === "paid" && (
          <div className="flex items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden="true" />
            <div className="flex flex-col gap-1">
              <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                {t.paidBoxTitle}
              </p>
              <p className="leading-relaxed text-muted-foreground">{t.paidBoxBody}</p>
            </div>
          </div>
        )}

        {/* Awaiting Verification State */}
        {status === "awaiting_verification" && (
          <div className="flex items-start gap-3 rounded-lg border border-blue-500/30 bg-blue-500/5 p-4 text-sm">
            <Clock className="mt-0.5 size-5 shrink-0 text-blue-600" aria-hidden="true" />
            <div className="flex flex-col gap-1">
              <p className="font-semibold text-foreground">{t.awaitingBoxTitle}</p>
              <p className="leading-relaxed text-muted-foreground">{t.awaitingBoxBody}</p>
            </div>
          </div>
        )}

        {/* Issued Transfer Requisites */}
        {(request.requisiteSnapshot || request.paymentLinkUrl) && status !== "pending_details" && (
          <div className="flex flex-col gap-4">
            {status === "details_sent" && (
              <div className="flex flex-col gap-1 text-sm">
                <p className="font-semibold text-foreground">{t.sentBoxTitle}</p>
                <p className="leading-relaxed text-muted-foreground">{payCopy?.sentBody ?? t.sentBoxBody}</p>
              </div>
            )}

            {request.paymentLinkUrl && (
              <div className="flex flex-col gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3.5">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-primary">
                  {t.paymentLinkLabel}
                </span>
                <a
                  href={request.paymentLinkOpenUrl || request.paymentLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90"
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                  {t.payNowCta}
                </a>
                <p className="text-xs leading-relaxed text-muted-foreground">{payCopy?.payNotice}</p>
              </div>
            )}

            {/* Amount + Required Payment Reference Highlight */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background p-3.5">
                <div className="flex flex-col gap-0.5">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {t.amountLabel}
                  </span>
                  <span className="font-mono text-lg font-extrabold tabular-nums text-foreground">
                    {amountFormatted}
                  </span>
                </div>
                <CopyBtn
                  value={(request.amountCents / 100).toFixed(2)}
                  copyLabel={t.copyLabel}
                  copiedLabel={t.copiedLabel}
                />
              </div>

              {request.paymentReference && (
                <div className="flex items-center justify-between gap-2 rounded-lg border-2 border-primary/50 bg-primary/5 p-3.5">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-primary">
                      {t.referenceLabel}
                    </span>
                    <span className="truncate font-mono text-base font-extrabold text-foreground">
                      {request.paymentReference}
                    </span>
                  </div>
                  <CopyBtn
                    value={request.paymentReference}
                    copyLabel={t.copyLabel}
                    copiedLabel={t.copiedLabel}
                    emphasis
                  />
                </div>
              )}
            </div>

            {request.paymentReference && (
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <ShieldCheck className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span>{t.referenceWarning}</span>
              </p>
            )}

            {/* Requisite Fields Table */}
            {fields.length > 0 && (
              <div className="flex flex-col overflow-hidden rounded-lg border border-border bg-background">
                <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3.5 py-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Verified {methodInfo.badge} Transfer Details
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyAll}
                    className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-primary transition-opacity hover:opacity-80"
                  >
                    {copiedAll ? (
                      <>
                        <Check className="size-3 text-emerald-600" aria-hidden="true" />
                        <span className="text-emerald-600">{t.copiedLabel}</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="size-3" aria-hidden="true" />
                        <span>Copy all</span>
                      </>
                    )}
                  </button>
                </div>
                <dl className="divide-y divide-border">
                  {fields.map((field) => (
                    <div
                      key={`${field.label}-${field.value}`}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                    >
                      <dt className="text-xs font-medium text-muted-foreground">{field.label}</dt>
                      <dd className="flex min-w-0 items-center gap-2">
                        <span
                          className={cn(
                            "break-all text-right font-semibold text-foreground",
                            field.mono && "font-mono tracking-tight",
                          )}
                        >
                          {field.value}
                        </span>
                        <CopyBtn
                          value={field.value}
                          copyLabel={t.copyLabel}
                          copiedLabel={t.copiedLabel}
                        />
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {/* Additional Payment Instructions */}
            {request.paymentInstructions && (
              <div className="rounded-lg border border-border bg-muted/40 p-3.5 text-sm">
                <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t.instructionsLabel}
                </p>
                <p className="whitespace-pre-line leading-relaxed text-foreground">
                  {request.paymentInstructions}
                </p>
              </div>
            )}

            {status === "details_sent" && request.autoConfirm && (
              <p className="text-sm leading-relaxed text-muted-foreground">
                QuickBooks confirms this payment automatically. You do not need to press “I paid”.
              </p>
            )}

            {/* Confirm Transfer Sent Action */}
            {status === "details_sent" && !request.autoConfirm && (
              <>
                <Separator />
                <div className="flex flex-col gap-2.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    {payCopy?.reportPrompt ??
                      "Already completed the transfer in your bank app? Let our team know so we can verify and release your order faster:"}
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Optional: sender name or bank confirmation #"
                      maxLength={300}
                      className="h-10 flex-1 rounded-md border border-border bg-background px-3 text-sm transition-colors focus:border-primary focus:outline-none"
                    />
                    <Button
                      type="button"
                      disabled={isPending}
                      onClick={handleReportSent}
                      className="h-10 px-5 font-semibold"
                    >
                      {isPending ? (
                        <Loader2 data-icon="inline-start" className="animate-spin" />
                      ) : (
                        <Send data-icon="inline-start" />
                      )}
                      {payCopy?.reportCta ?? t.reportSentCta}
                    </Button>
                  </div>
                  {error && <p className="text-xs text-destructive">{error}</p>}
                </div>
              </>
            )}

            {reportedOk && (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {payCopy?.reportSuccess ?? t.reportSentSuccess}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
