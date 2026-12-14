import { and, desc, eq, like, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { manualTransferSettings, orders } from "@/lib/db/schema"

export type PaymentLinkChannel = "telegram" | "quickbooks"

function opposite(channel: PaymentLinkChannel): PaymentLinkChannel {
  return channel === "quickbooks" ? "telegram" : "quickbooks"
}

function isChannel(value: unknown): value is PaymentLinkChannel {
  return value === "quickbooks" || value === "telegram"
}

// US payment-link orders alternate: QuickBooks, Telegram, QuickBooks, Telegram.
// The turn is saved before the lock is released, so the next order takes the other channel.
export async function paymentLinkChannel(): Promise<PaymentLinkChannel> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`
      insert into manual_transfer_settings (id, updated_at)
      values ('default', now())
      on conflict (id) do nothing
    `)
    const locked = await tx.execute<{ payment_link_turn: string | null }>(sql`
      select payment_link_turn
      from manual_transfer_settings
      where id = 'default'
      for update
    `)
    const saved = locked.rows[0]?.payment_link_turn
    let next: PaymentLinkChannel
    if (isChannel(saved)) {
      next = opposite(saved)
    } else {
      const [last] = await tx
        .select({ notes: orders.notes })
        .from(orders)
        .where(and(eq(orders.market, "us"), like(orders.notes, "%payment_route:%")))
        .orderBy(desc(orders.createdAt))
        .limit(1)
      const notes = last?.notes ?? ""
      next = notes.includes("payment_route:quickbooks") ? "telegram" : "quickbooks"
    }
    await tx
      .update(manualTransferSettings)
      .set({ paymentLinkTurn: next, updatedAt: new Date() })
      .where(eq(manualTransferSettings.id, "default"))
    return next
  })
}
