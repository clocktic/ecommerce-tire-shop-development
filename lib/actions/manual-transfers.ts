"use server"

import { revalidatePath } from "next/cache"
import { requireAdmin } from "@/lib/admin-auth"
import {
  createManualTransferRequisite,
  deleteManualTransferRequisite,
  getManualTransferRequestByOrderNumber,
  getPendingManualTransferCount,
  markManualTransferReportedByCustomer,
  sendManualTransferDetails,
  sendPaymentLink,
  updateManualTransferRequest,
  updateManualTransferRequisite,
  updateManualTransferSettings,
  type UpsertRequisiteInput,
} from "@/lib/payments/manual-transfers"
import type {
  ManualTransferRequestDTO,
  ManualTransferRequisite,
  ManualTransferSettings,
  ManualTransferStatus,
} from "@/lib/payments/manual-transfers-types"

export type ManualActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string }

export async function getPendingTransfersBadgeCount(): Promise<number> {
  await requireAdmin()
  return getPendingManualTransferCount()
}

export async function saveManualTransferSettingsAction(
  next: ManualTransferSettings,
): Promise<ManualActionResult<ManualTransferSettings>> {
  await requireAdmin()
  try {
    const saved = await updateManualTransferSettings(next)
    revalidatePath("/admin/transfers")
    revalidatePath("/admin/payments")
    revalidatePath("/[market]/[lang]/checkout", "page")
    return { ok: true, data: saved, message: "Настройки переводов сохранены" }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Не удалось сохранить настройки",
    }
  }
}

export async function createRequisiteAction(
  input: UpsertRequisiteInput,
): Promise<ManualActionResult<ManualTransferRequisite>> {
  await requireAdmin()
  try {
    const created = await createManualTransferRequisite(input)
    revalidatePath("/admin/transfers")
    return { ok: true, data: created, message: "Реквизит добавлен" }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Не удалось добавить реквизит",
    }
  }
}

export async function updateRequisiteAction(
  id: string,
  input: UpsertRequisiteInput,
): Promise<ManualActionResult<ManualTransferRequisite>> {
  await requireAdmin()
  try {
    const updated = await updateManualTransferRequisite(id, input)
    revalidatePath("/admin/transfers")
    return { ok: true, data: updated, message: "Реквизит обновлён" }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Не удалось обновить реквизит",
    }
  }
}

export async function deleteRequisiteAction(id: string): Promise<ManualActionResult> {
  await requireAdmin()
  try {
    await deleteManualTransferRequisite(id)
    revalidatePath("/admin/transfers")
    return { ok: true, message: "Реквизит удалён" }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Не удалось удалить реквизит",
    }
  }
}

export async function sendTransferDetailsAction(input: {
  requestId: string
  requisiteId: string
  paymentReference: string
  paymentInstructions?: string | null
  adminNotes?: string | null
}): Promise<ManualActionResult<{ emailSent: boolean; request: ManualTransferRequestDTO }>> {
  await requireAdmin()
  try {
    const result = await sendManualTransferDetails(input)
    if (!result.ok) return result
    revalidatePath("/admin/transfers")
    revalidatePath("/admin/orders")
    revalidatePath("/[market]/[lang]/account", "page")
    revalidatePath("/[market]/[lang]/order/[number]", "page")
    return {
      ok: true,
      data: { emailSent: result.emailSent, request: result.request },
      message: result.emailSent
        ? "Реквизиты отправлены клиенту на email и сохранены в его личный кабинет"
        : "Реквизиты сохранены в личный кабинет клиента, но email не отправлен (проверьте SMTP)",
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Не удалось отправить реквизиты",
    }
  }
}

export async function sendPaymentLinkAction(input: {
  requestId: string
  paymentLinkUrl: string
  paymentInstructions?: string | null
  adminNotes?: string | null
}): Promise<ManualActionResult<{ emailSent: boolean; request: ManualTransferRequestDTO }>> {
  await requireAdmin()
  try {
    const result = await sendPaymentLink(input)
    if (!result.ok) return result
    revalidatePath("/admin/transfers")
    revalidatePath("/admin/orders")
    revalidatePath("/[market]/[lang]/account", "page")
    revalidatePath("/[market]/[lang]/order/[number]", "page")
    return {
      ok: true,
      data: { emailSent: result.emailSent, request: result.request },
      message: result.emailSent
        ? "Payment Link отправлен клиенту на email и сохранён в личном кабинете"
        : "Payment Link сохранён в личном кабинете, но email не отправлен (проверьте SMTP)",
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Не удалось отправить Payment Link",
    }
  }
}

export async function updateTransferRequestAction(input: {
  requestId: string
  status?: ManualTransferStatus
  adminNotes?: string | null
  syncOrderStatus?: boolean
}): Promise<ManualActionResult<ManualTransferRequestDTO>> {
  await requireAdmin()
  try {
    const result = await updateManualTransferRequest(input)
    if (!result.ok) return result
    revalidatePath("/admin/transfers")
    revalidatePath("/admin/orders")
    revalidatePath("/[market]/[lang]/account", "page")
    revalidatePath("/[market]/[lang]/order/[number]", "page")
    return { ok: true, data: result.request, message: "Заявка обновлена" }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Не удалось обновить заявку",
    }
  }
}

export async function refreshManualTransferRequestAction(
  orderNumber: string,
): Promise<ManualActionResult<ManualTransferRequestDTO>> {
  if (!orderNumber || typeof orderNumber !== "string" || orderNumber.length > 40) {
    return { ok: false, error: "Invalid order number" }
  }
  const request = await getManualTransferRequestByOrderNumber(orderNumber)
  if (!request) return { ok: false, error: "Transfer request not found" }
  return { ok: true, data: request }
}

// Public customer action (scoped by orderNumber + only allowed when status === 'details_sent')
export async function reportManualTransferSentAction(
  orderNumber: string,
  customerNote?: string,
): Promise<ManualActionResult> {
  if (!orderNumber || typeof orderNumber !== "string") {
    return { ok: false, error: "Invalid order number" }
  }
  const result = await markManualTransferReportedByCustomer({ orderNumber, customerNote })
  if (!result.ok) return result
  revalidatePath("/admin/transfers")
  revalidatePath("/[market]/[lang]/account", "page")
  revalidatePath("/[market]/[lang]/order/[number]", "page")
  return { ok: true }
}
