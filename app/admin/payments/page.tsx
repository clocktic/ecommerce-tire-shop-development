import Link from "next/link"
import { Landmark } from "lucide-react"
import { isAdmin } from "@/lib/admin-auth"
import { getPaymentProviderEnvStatus, getPaymentSettings } from "@/lib/payments/settings"
import { getManualTransferSettings } from "@/lib/payments/manual-transfers"
import { PaymentSettingsManager } from "@/components/admin/payment-settings-manager"

export const dynamic = "force-dynamic"

export default async function AdminPaymentsPage() {
  if (!(await isAdmin())) return null
  const [settings, envStatus, manualSettings] = await Promise.all([
    getPaymentSettings(),
    Promise.resolve(getPaymentProviderEnvStatus()),
    getManualTransferSettings(),
  ])

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 rounded-xl border border-primary/35 bg-primary/[0.04] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Landmark className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="flex flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-foreground">
                Переводы по заявке (ACH / Zelle / Wire)
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  manualSettings.enabled
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {manualSettings.enabled ? "Включено" : "Отключено"}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Включайте/отключайте выдачу реквизитов ACH, Zelle и Wire в чекауте, управляйте
              реквизитами и обрабатывайте заявки в отдельном разделе «Переводы».
            </p>
          </div>
        </div>
        <Link
          href="/admin/transfers"
          className="inline-flex h-9 shrink-0 items-center justify-center rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
        >
          Открыть «Переводы»
        </Link>
      </div>
      <PaymentSettingsManager initialSettings={settings} envStatus={envStatus} />
    </div>
  )
}
