import { isAdmin } from "@/lib/admin-auth"
import { getPaymentProviderEnvStatus, getPaymentSettings } from "@/lib/payments/settings"
import { PaymentSettingsManager } from "@/components/admin/payment-settings-manager"

export const dynamic = "force-dynamic"

export default async function AdminPaymentsPage() {
  if (!(await isAdmin())) return null
  const [settings, envStatus] = await Promise.all([
    getPaymentSettings(),
    Promise.resolve(getPaymentProviderEnvStatus()),
  ])

  return <PaymentSettingsManager initialSettings={settings} envStatus={envStatus} />
}
