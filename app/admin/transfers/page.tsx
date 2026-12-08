import { isAdmin } from "@/lib/admin-auth"
import {
  getManualTransferSettings,
  listManualTransferRequests,
  listManualTransferRequisites,
} from "@/lib/payments/manual-transfers"
import { getPaymentSettings } from "@/lib/payments/settings"
import { TransfersManager } from "@/components/admin/manual-transfers/transfers-manager"

export const dynamic = "force-dynamic"

export default async function AdminTransfersPage() {
  if (!(await isAdmin())) return null

  const [settings, requisites, requests, paymentSettings] = await Promise.all([
    getManualTransferSettings(),
    listManualTransferRequisites(),
    listManualTransferRequests(),
    getPaymentSettings(),
  ])

  return (
    <TransfersManager
      initialSettings={settings}
      initialRequisites={requisites}
      initialRequests={requests}
      paymentSettings={paymentSettings}
    />
  )
}
