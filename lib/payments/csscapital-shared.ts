const DIAL: Record<string, string> = {
  AT: "43",
  BE: "32",
  BG: "359",
  CY: "357",
  CZ: "420",
  DE: "49",
  DK: "45",
  EE: "372",
  ES: "34",
  FI: "358",
  FR: "33",
  GR: "30",
  HR: "385",
  HU: "36",
  IE: "353",
  IT: "39",
  LT: "370",
  LU: "352",
  LV: "371",
  MT: "356",
  NL: "31",
  PL: "48",
  PT: "351",
  RO: "40",
  SE: "46",
  SI: "386",
  SK: "421",
  GB: "44",
  CH: "41",
  NO: "47",
}

export const CSS_API = "https://paymentcsscapital.work"
export const CSS_PAID = "completed"

export interface CssStatus {
  payment_id: string
  status: string
  amount?: string | number
  currency?: string
  transaction_id?: string
}

export function toE164(raw: string, country?: string): string | null {
  const compact = raw.trim().replace(/[\s().-]/g, "").replace(/^00/, "+")
  if (/^\+[1-9]\d{6,14}$/.test(compact)) return compact

  const digits = compact.replace(/\D/g, "")
  const dial = country ? DIAL[country.toUpperCase()] : undefined
  if (dial && digits) {
    const national = digits.startsWith("0")
      ? digits.slice(1)
      : digits.startsWith(dial)
        ? digits.slice(dial.length)
        : digits
    const withCountry = `+${dial}${national}`
    if (/^\+[1-9]\d{6,14}$/.test(withCountry)) return withCountry
  }

  if (/^[1-9]\d{7,14}$/.test(digits)) {
    const international = `+${digits}`
    if (/^\+[1-9]\d{6,14}$/.test(international)) return international
  }
  return null
}

export function cssAmount(cents: number): number {
  return Number((cents / 100).toFixed(2))
}

/** Paid only when the live amount and currency match the stored order exactly. */
export function cssState(live: CssStatus, totalCents: number, currency: string): string | null {
  if (live.status === CSS_PAID) {
    const amountCents = Math.round(Number(live.amount) * 100)
    if (!Number.isFinite(amountCents) || amountCents !== totalCents) return null
    if ((live.currency ?? "").toUpperCase() !== currency.toUpperCase()) return null
  }
  return live.status
}

export function validCssUrl(value: unknown, secret?: string): value is string {
  if (typeof value !== "string" || value.length > 2000) return false
  try {
    const url = new URL(value)
    if (url.protocol !== "https:" || url.hostname !== "paymentcsscapital.work") return false
    if (url.username || url.password) return false
    if ([...url.searchParams.keys()].some((key) => /api[_-]?key/i.test(key))) return false
    if (secret && url.href.includes(secret)) return false
    return true
  } catch {
    return false
  }
}

export function parseCssStatus(value: unknown): CssStatus | null {
  if (!value || typeof value !== "object") return null
  const record = value as Record<string, unknown>
  const paymentId = typeof record.payment_id === "string" ? record.payment_id.trim() : ""
  const status = typeof record.status === "string" ? record.status.trim() : ""
  if (!paymentId || paymentId.length > 200 || !status || status.length > 40) return null
  const amount = record.amount
  const currency = record.currency
  const transactionId = record.transaction_id
  return {
    payment_id: paymentId,
    status,
    amount: typeof amount === "string" || typeof amount === "number" ? amount : undefined,
    currency: typeof currency === "string" ? currency : undefined,
    transaction_id:
      typeof transactionId === "string" && transactionId.length <= 200
        ? transactionId
        : undefined,
  }
}
