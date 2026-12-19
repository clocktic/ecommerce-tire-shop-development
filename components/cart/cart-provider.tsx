"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import type { Market } from "@/lib/markets"

export type CartLine = {
  slug: string
  name: string
  image: string
  priceCents: number
  quantity: number
}

type CartContextValue = {
  market: Market
  lines: CartLine[]
  count: number
  subtotalCents: number
  open: boolean
  setOpen: (open: boolean) => void
  add: (line: CartLine, options?: { openDrawer?: boolean }) => void
  setQuantity: (slug: string, quantity: number) => void
  remove: (slug: string) => void
  clear: () => void
}

const globalForCart = globalThis as typeof globalThis & {
  __tiresshopCartContext?: ReturnType<typeof createContext<CartContextValue | null>>
}
const CartContext = globalForCart.__tiresshopCartContext ?? createContext<CartContextValue | null>(null)
globalForCart.__tiresshopCartContext = CartContext

export const MAX_QUANTITY = 8

// Carts are per market: prices and currency differ, so a US cart never leaks into the EU store.
const storageKey = (market: Market) => `ts-cart-${market}-v1`

export function CartProvider({
  market,
  lang = "en",
  children,
}: {
  market: Market
  lang?: string
  children: React.ReactNode
}) {
  const [lines, setLines] = useState<CartLine[]>([])
  const [loaded, setLoaded] = useState(false)
  const [open, setOpen] = useState(false)
  const syncedSlugsKeyRef = useRef<string>("")

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey(market))
      setLines(raw ? (JSON.parse(raw) as CartLine[]) : [])
    } catch {
      setLines([])
    }
    syncedSlugsKeyRef.current = ""
    setLoaded(true)
  }, [market])

  useEffect(() => {
    if (loaded) window.localStorage.setItem(storageKey(market), JSON.stringify(lines))
  }, [lines, loaded, market])

  // Keep cached cart lines aligned with live server prices (e.g. after catalog or promo updates)
  // so cart & checkout totals always match what is sent to PayPal / Shopify.
  useEffect(() => {
    if (!loaded || lines.length === 0) return
    const slugs = lines.map((l) => l.slug)
    const key = `${market}:${lang}:${slugs.join(",")}`
    if (syncedSlugsKeyRef.current === key) return
    syncedSlugsKeyRef.current = key

    const controller = new AbortController()
    fetch("/api/cart/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ market, lang, slugs }),
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            items?: Record<
              string,
              { name: string; image: string; priceCents: number; available: boolean }
            >
          } | null,
        ) => {
          const items = data?.items
          if (!items) return
          setLines((current) => {
            let changed = false
            const next = current.map((line) => {
              const fresh = items[line.slug]
              if (!fresh) return line
              const nextImage = fresh.image || line.image
              if (
                fresh.priceCents !== line.priceCents ||
                fresh.name !== line.name ||
                nextImage !== line.image
              ) {
                changed = true
                return {
                  ...line,
                  name: fresh.name,
                  image: nextImage,
                  priceCents: fresh.priceCents,
                }
              }
              return line
            })
            return changed ? next : current
          })
        },
      )
      .catch(() => {
        // Ignore abort / transient network errors; server checkout always enforces live prices.
      })

    return () => controller.abort()
  }, [loaded, lines, market, lang])

  const add = useCallback((line: CartLine, options?: { openDrawer?: boolean }) => {
    setLines((current) => {
      const existing = current.find((l) => l.slug === line.slug)
      if (existing) {
        return current.map((l) =>
          l.slug === line.slug
            ? {
                ...l,
                name: line.name,
                image: line.image || l.image,
                priceCents: line.priceCents,
                quantity: Math.min(MAX_QUANTITY, l.quantity + line.quantity),
              }
            : l,
        )
      }
      return [...current, { ...line, quantity: Math.min(MAX_QUANTITY, line.quantity) }]
    })
    if (options?.openDrawer !== false) {
      setOpen(true)
    }
  }, [])

  const setQuantity = useCallback((slug: string, quantity: number) => {
    setLines((current) =>
      current.map((l) => (l.slug === slug ? { ...l, quantity: Math.max(1, Math.min(MAX_QUANTITY, quantity)) } : l)),
    )
  }, [])

  const remove = useCallback((slug: string) => setLines((current) => current.filter((l) => l.slug !== slug)), [])
  const clear = useCallback(() => setLines([]), [])

  const value = useMemo<CartContextValue>(
    () => ({
      market,
      lines,
      count: lines.reduce((sum, l) => sum + l.quantity, 0),
      subtotalCents: lines.reduce((sum, l) => sum + l.quantity * l.priceCents, 0),
      open,
      setOpen,
      add,
      setQuantity,
      remove,
      clear,
    }),
    [market, lines, open, add, setQuantity, remove, clear],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error("useCart must be used inside CartProvider")
  return ctx
}
