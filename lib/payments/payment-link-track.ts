import "server-only"

import crypto from "crypto"
import { eq } from "drizzle-orm"
import { COMPANY } from "@/lib/company"
import { db } from "@/lib/db"
import { manualTransferRequests } from "@/lib/db/schema"
import type { ManualTransferHistoryEvent } from "@/lib/payments/manual-transfers-types"

function signingSecret(): string | null {
  return process.env.BETTER_AUTH_SECRET?.trim() || process.env.TELEGRAM_PAYMENT_WEBHOOK_SECRET?.trim() || null
}

export function buildPaymentLinkOpenUrl(requestId: string): string | null {
  const secret = signingSecret()
  if (!secret || !requestId) return null
  const sig = crypto.createHmac("sha256", secret).update(`payment-link-open:${requestId}`).digest("base64url")
  const token = `${Buffer.from(requestId).toString("base64url")}.${sig}`
  return `${COMPANY.url.replace(/\/$/, "")}/api/payments/payment-link/open?token=${encodeURIComponent(token)}`
}

export function readPaymentLinkOpenToken(token: string): string | null {
  const secret = signingSecret()
  if (!secret) return null
  const [idPart, sig] = token.split(".")
  if (!idPart || !sig) return null
  let requestId = ""
  try {
    requestId = Buffer.from(idPart, "base64url").toString("utf8")
  } catch {
    return null
  }
  if (!/^mtr_[a-z0-9]+$/i.test(requestId)) return null
  const expected = crypto.createHmac("sha256", secret).update(`payment-link-open:${requestId}`).digest("base64url")
  const left = Buffer.from(sig)
  const right = Buffer.from(expected)
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return null
  return requestId
}

export async function recordPaymentLinkOpened(requestId: string): Promise<string | null> {
  const [row] = await db
    .select()
    .from(manualTransferRequests)
    .where(eq(manualTransferRequests.id, requestId))
    .limit(1)
  if (!row || row.method !== "payment_link" || !row.paymentLinkUrl) return null

  const history = Array.isArray(row.history) ? row.history : []
  const alreadyOpened = history.some((event) => event.type === "link_opened")
  if (!alreadyOpened && row.status !== "paid" && row.status !== "cancelled") {
    const now = new Date()
    const nextHistory: ManualTransferHistoryEvent[] = [
      ...history,
      {
        at: now.toISOString(),
        type: "link_opened",
        summary: "Покупатель открыл payment link",
      },
    ]
    await db
      .update(manualTransferRequests)
      .set({ history: nextHistory, updatedAt: now })
      .where(eq(manualTransferRequests.id, row.id))
    const { syncPaymentLinkTelegramStatus } = await import("@/lib/telegram-payment-link")
    await syncPaymentLinkTelegramStatus(row.id, "link_opened").catch((error: unknown) => {
      console.error("[payment-link] open status failed:", error instanceof Error ? error.message : "status failed")
    })
  }
  return row.paymentLinkUrl
}
