"use client"

import { createContext, useContext } from "react"
import type { Dictionary } from "@/lib/i18n/dictionaries/en"
import type { Store } from "@/lib/i18n/config"
import type { Extras } from "@/lib/i18n/extras"

type I18nValue = { store: Store; t: Dictionary; x: Extras; intl: string }

// Keep one context object if the dev bundler evaluates this module twice.
// Otherwise the provider and useI18n bind to different contexts and the hook throws.
const globalForI18n = globalThis as typeof globalThis & {
  __tiresshopI18nContext?: ReturnType<typeof createContext<I18nValue | null>>
}
const I18nContext = globalForI18n.__tiresshopI18nContext ?? createContext<I18nValue | null>(null)
globalForI18n.__tiresshopI18nContext = I18nContext

// Only the active store's dictionary reaches the client.
export function I18nProvider({ children, ...value }: I18nValue & { children: React.ReactNode }) {
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider")
  return ctx
}
