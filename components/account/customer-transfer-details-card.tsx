"use client"

import { useState, useTransition } from "react"
import { Check, CheckCircle2, Clock, Copy, Landmark, Loader2, Send } from "lucide-react"
import { reportManualTransferSentAction } from "@/lib/actions/manual-transfers"
import {
  formatRequisiteFieldsForDisplay,
  getManualTransferCopy,
  type ManualTransferRequestDTO,
} from "@/lib/payments/manual-transfers-types"
import { cn } from "@/lib/utils"

function CopyBtn({
  value,
  copyLabel,
  copiedLabel,
}: {
  value: string
  copyLabel: string
  copiedLabel: string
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
      className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-background px-2 py-1 font-mono text-[11px] font-medium text-foreground transition-colors hover:border-primary/60 hover:text-primary"
      aria-label={`${copyLabel}: ${value}`}
    >
      {copied ? (
        <>
          <Check className="size-3 text-emerald-600" aria-hidden="true" />
          <span className="text-emerald-600">{copiedLabel}</span>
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

export function CustomerTransferDetailsCard({
  request,
  amountFormatted,
  lang = "en",
  compact = false,
}: {
  request: ManualTransferRequestDTO
  amountFormatted: string
  lang?: string
  compact?: boolean
}) {
  const t = getManualTransferCopy(lang)
  const [status, setStatus] = useState(request.status)
  const [note, setNote] = useState("")
  const [reportedOk, setReportedOk] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const methodInfo = t.methods[request.method]
  const fields = request.requisiteSnapshot
    ? formatRequisiteFieldsForDisplay(request.requisiteSnapshot)
    : []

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

  return (
    <div
      className={cn(
        "flex flex-col gap-4 rounded-lg border bg-background",
        status === "details_sent"
          ? "border-primary/60"
          : status === "paid"
            ? "border-emerald-600/40"
            : "border-border",
        compact ? "p-4" : "p-5",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <Landmark className="size-4 text-primary" aria-hidden="true" />
          <span className="font-expanded text-sm font-extrabold uppercase">
            {methodInfo.title}
          </span>
          <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-secondary-foreground">
            {methodInfo.badge}
          </span>
        </div>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold",
            status === "paid"
              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
              : status === "details_sent"
                ? "bg-primary/15 text-primary"
                : status === "awaiting_verification"
                  ? "bg-blue-500/15 text-blue-700 dark:text-blue-400"
                  : status === "cancelled" || status === "expired"
                    ? "bg-destructive/15 text-destructive"
                    : "bg-amber-500/15 text-amber-700 dark:text-amber-400",
          )}
        >
          {status === "paid" ? (
            <CheckCircle2 className="size-3.5" aria-hidden="true" />
          ) : (
            <Clock className="size-3.5" aria-hidden="true" />
          )}
          {t.statusLabels[status]}
        </span>
      </div>

      {status === "pending_details" && (
        <div className="flex flex-col gap-1.5 text-sm">
          <p className="font-semibold text-foreground">{t.pendingBoxTitle}</p>
          <p className="leading-relaxed text-muted-foreground">{t.pendingBoxBody}</p>
        </div>
      )}

      {status === "paid" && (
        <div className="flex flex-col gap-1.5 text-sm">
          <p className="font-semibold text-emerald-700 dark:text-emerald-400">{t.paidBoxTitle}</p>
          <p className="leading-relaxed text-muted-foreground">{t.paidBoxBody}</p>
        </div>
      )}

      {status === "awaiting_verification" && (
        <div className="flex flex-col gap-1.5 rounded-md border border-blue-500/30 bg-blue-500/5 p-3 text-sm">
          <p className="font-semibold text-foreground">{t.awaitingBoxTitle}</p>
          <p className="leading-relaxed text-muted-foreground">{t.awaitingBoxBody}</p>
        </div>
      )}

      {request.requisiteSnapshot && status !== "pending_details" && (
        <div className="flex flex-col gap-3">
          {status === "details_sent" && (
            <div className="flex flex-col gap-1 text-sm">
              <p className="font-semibold text-foreground">{t.sentBoxTitle}</p>
              <p className="leading-relaxed text-muted-foreground">{t.sentBoxBody}</p>
            </div>
          )}

          {/* Amount + Required Comment */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-card p-3">
              <div className="flex flex-col gap-0.5">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t.amountLabel}
                </span>
                <span className="font-mono text-base font-bold tabular-nums text-foreground">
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
              <div className="flex items-center justify-between gap-2 rounded-md border border-primary/50 bg-primary/5 p-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                    {t.referenceLabel}
                  </span>
                  <span className="truncate font-mono text-sm font-bold text-foreground">
                    {request.paymentReference}
                  </span>
                </div>
                <CopyBtn
                  value={request.paymentReference}
                  copyLabel={t.copyLabel}
                  copiedLabel={t.copiedLabel}
                />
              </div>
            )}
          </div>

          {request.paymentReference && (
            <p className="text-xs text-muted-foreground">{t.referenceWarning}</p>
          )}

          {/* Requisite fields */}
          {fields.length > 0 && (
            <dl className="divide-y divide-border rounded-md border border-border bg-card">
              {fields.map((field) => (
                <div
                  key={`${field.label}-${field.value}`}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"
                >
                  <dt className="text-xs text-muted-foreground">{field.label}</dt>
                  <dd className="flex min-w-0 items-center gap-2">
                    <span
                      className={cn(
                        "break-all text-right font-semibold text-foreground",
                        field.mono && "font-mono",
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
          )}

          {/* Payment instructions */}
          {request.paymentInstructions && (
            <div className="rounded-md border border-border bg-muted/40 p-3 text-sm">
              <p className="mb-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t.instructionsLabel}
              </p>
              <p className="whitespace-pre-line leading-relaxed text-foreground">
                {request.paymentInstructions}
              </p>
            </div>
          )}

          {/* Report transfer sent */}
          {status === "details_sent" && (
            <div className="flex flex-col gap-2.5 border-t border-border pt-3">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional: sender name or bank reference"
                  maxLength={300}
                  className="h-10 flex-1 rounded-md border border-border bg-background px-3 text-sm"
                />
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleReportSent}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  {isPending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="size-4" aria-hidden="true" />
                  )}
                  {t.reportSentCta}
                </button>
              </div>
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
          )}

          {reportedOk && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {t.reportSentSuccess}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
