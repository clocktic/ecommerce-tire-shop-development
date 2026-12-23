import "server-only"

import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { paymentMethodSettings } from "@/lib/db/schema"
import { isAuthorizeNetConfigured } from "@/lib/payments/authorizenet"
import { ensureRedsysStorage, isRedsysConfigured } from "@/lib/payments/redsys"
import { isCssCapitalConfigured } from "@/lib/payments/csscapital"
import {
  DEFAULT_PAYMENT_SETTINGS,
  isMethodEnabledForMarket,
  type PaymentMethodSettings,
  type PaymentProviderEnvStatus,
  type PaymentProviderKey,
} from "@/lib/payments/settings-types"

const ROW_ID = "default"

export async function getPaymentSettings(): Promise<PaymentMethodSettings> {
  try {
    const [row] = await db
      .select()
      .from(paymentMethodSettings)
      .where(eq(paymentMethodSettings.id, ROW_ID))
      .limit(1)
    if (!row) return { ...DEFAULT_PAYMENT_SETTINGS }
    return {
      paypalUs: row.paypalUs,
      paypalEu: row.paypalEu,
      shopifyUs: row.shopifyUs,
      shopifyEu: row.shopifyEu,
      squareUs: row.squareUs,
      zenUs: row.zenUs,
      ngeniusEu: row.ngeniusEu,
      csscapitalEu: row.csscapitalEu,
      sepaEu: row.sepaEu,
      authorizenetUs: row.authorizenetUs,
      authorizenetEu: row.authorizenetEu,
      redsysEu: row.redsysEu,
    }
  } catch {
    try {
      await ensureRedsysStorage()
      const [row] = await db
        .select()
        .from(paymentMethodSettings)
        .where(eq(paymentMethodSettings.id, ROW_ID))
        .limit(1)
      if (!row) return { ...DEFAULT_PAYMENT_SETTINGS }
      return {
        paypalUs: row.paypalUs,
        paypalEu: row.paypalEu,
        shopifyUs: row.shopifyUs,
        shopifyEu: row.shopifyEu,
        squareUs: row.squareUs,
        zenUs: row.zenUs,
        ngeniusEu: row.ngeniusEu,
        csscapitalEu: row.csscapitalEu,
        sepaEu: row.sepaEu,
        authorizenetUs: row.authorizenetUs,
        authorizenetEu: row.authorizenetEu,
        redsysEu: row.redsysEu,
      }
    } catch {
      return { ...DEFAULT_PAYMENT_SETTINGS }
    }
  }
}

export async function updatePaymentSettings(
  next: PaymentMethodSettings,
): Promise<PaymentMethodSettings> {
  const payload = {
    id: ROW_ID,
    paypalUs: Boolean(next.paypalUs),
    paypalEu: Boolean(next.paypalEu),
    shopifyUs: Boolean(next.shopifyUs),
    shopifyEu: Boolean(next.shopifyEu),
    squareUs: Boolean(next.squareUs),
    zenUs: Boolean(next.zenUs),
    ngeniusEu: Boolean(next.ngeniusEu),
    csscapitalEu: Boolean(next.csscapitalEu),
    sepaEu: Boolean(next.sepaEu),
    authorizenetUs: Boolean(next.authorizenetUs),
    authorizenetEu: Boolean(next.authorizenetEu),
    redsysEu: Boolean(next.redsysEu),
    updatedAt: new Date(),
  }

  await ensureRedsysStorage()
  await db
    .insert(paymentMethodSettings)
    .values(payload)
    .onConflictDoUpdate({
      target: paymentMethodSettings.id,
      set: {
        paypalUs: payload.paypalUs,
        paypalEu: payload.paypalEu,
        shopifyUs: payload.shopifyUs,
        shopifyEu: payload.shopifyEu,
        squareUs: payload.squareUs,
        zenUs: payload.zenUs,
        ngeniusEu: payload.ngeniusEu,
        csscapitalEu: payload.csscapitalEu,
        sepaEu: payload.sepaEu,
        authorizenetUs: payload.authorizenetUs,
        authorizenetEu: payload.authorizenetEu,
        redsysEu: payload.redsysEu,
        updatedAt: payload.updatedAt,
      },
    })

  return {
    paypalUs: payload.paypalUs,
    paypalEu: payload.paypalEu,
    shopifyUs: payload.shopifyUs,
    shopifyEu: payload.shopifyEu,
    squareUs: payload.squareUs,
    zenUs: payload.zenUs,
    ngeniusEu: payload.ngeniusEu,
    csscapitalEu: payload.csscapitalEu,
    sepaEu: payload.sepaEu,
    authorizenetUs: payload.authorizenetUs,
    authorizenetEu: payload.authorizenetEu,
    redsysEu: payload.redsysEu,
  }
}

export function paymentSettingsForStorefront(
  settings: PaymentMethodSettings,
): PaymentMethodSettings {
  return {
    ...settings,
    csscapitalEu: settings.csscapitalEu && isCssCapitalConfigured(),
    redsysEu: settings.redsysEu && isRedsysConfigured(),
  }
}

export async function isPaymentMethodEnabled(
  provider: PaymentProviderKey,
  market: "us" | "eu",
): Promise<boolean> {
  const settings = await getPaymentSettings()
  return isMethodEnabledForMarket(settings, provider, market)
}

export function getPaymentProviderEnvStatus(): PaymentProviderEnvStatus {
  return {
    paypal: true,
    shopify: Boolean(
      process.env.SHOPIFY_SHARED_SECRET?.trim() ||
        process.env.SHOPIFY_CLIENT_SECRET?.trim() ||
        process.env.SHOPIFY_ADMIN_ACCESS_TOKEN?.trim(),
    ),
    square: Boolean(process.env.SQUARE_ACCESS_TOKEN?.trim()),
    zen: Boolean(process.env.ZEN_API_TOKEN?.trim()),
    ngenius: Boolean(
      process.env.NGENIUS_API_KEY?.trim() && process.env.NGENIUS_OUTLET_REF?.trim(),
    ),
    csscapital: isCssCapitalConfigured(),
    sepa: true,
    authorizenet: isAuthorizeNetConfigured(),
    redsys: isRedsysConfigured(),
  }
}
