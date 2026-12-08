import type { ManualTransferMethod } from "@/lib/payments/manual-transfers-types"
import { cn } from "@/lib/utils"

/**
 * Authentic brand marks sourced from theSVG.org (saved locally in /public/icons/payments/).
 * Review each brand's trademark policy for commercial usage.
 */
export type PaymentBrandSlug =
  | "visa"
  | "mastercard"
  | "american-express"
  | "discover"
  | "apple-pay"
  | "google-pay"
  | "sepa"
  | "zelle"
  | "chase"
  | "bank-of-america"
  | "wells-fargo"

const BRAND_META: Record<PaymentBrandSlug, { label: string; imgClass: string }> = {
  visa: { label: "Visa", imgClass: "h-4 w-7 object-contain" },
  mastercard: { label: "Mastercard", imgClass: "h-4 w-6 object-contain" },
  "american-express": { label: "American Express", imgClass: "h-4 w-6 object-contain" },
  discover: { label: "Discover", imgClass: "h-4 w-7 object-contain" },
  "apple-pay": { label: "Apple Pay", imgClass: "h-4 w-7 object-contain" },
  "google-pay": { label: "Google Pay", imgClass: "h-4 w-7 object-contain" },
  sepa: { label: "SEPA", imgClass: "h-4 w-7 object-contain" },
  zelle: { label: "Zelle", imgClass: "size-3.5 object-contain" },
  chase: { label: "Chase", imgClass: "size-3.5 object-contain" },
  "bank-of-america": { label: "Bank of America", imgClass: "size-4 object-contain" },
  "wells-fargo": { label: "Wells Fargo", imgClass: "size-3.5 object-contain" },
}

export function BrandLogoPill({
  slug,
  showLabel = false,
  className,
}: {
  slug: PaymentBrandSlug
  showLabel?: boolean
  className?: string
}) {
  const meta = BRAND_META[slug]
  return (
    <span
      title={meta.label}
      className={cn(
        "inline-flex h-6 items-center justify-center gap-1 rounded border border-border/80 bg-white px-1.5 shadow-2xs",
        className,
      )}
    >
      <img
        src={`/icons/payments/${slug}.svg`}
        alt={meta.label}
        className={meta.imgClass}
        loading="lazy"
        decoding="async"
      />
      {showLabel && (
        <span className="font-sans text-[10px] font-semibold tracking-tight text-slate-800">
          {meta.label}
        </span>
      )}
    </span>
  )
}

export function SupportedBanksStrip({
  method,
  className,
}: {
  method: ManualTransferMethod
  className?: string
}) {
  if (method === "payment_link") return null
  const suffix =
    method === "zelle"
      ? "& 2,200+ US banks"
      : method === "wire"
        ? "& global SWIFT banks"
        : "& all US checking accounts"

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <BrandLogoPill slug="chase" showLabel className="h-5 px-1.5" />
      <BrandLogoPill slug="bank-of-america" showLabel className="h-5 px-1.5" />
      <BrandLogoPill slug="wells-fargo" showLabel className="h-5 px-1.5" />
      <span className="font-mono text-[10px] text-muted-foreground">{suffix}</span>
    </div>
  )
}

export function AchNetworkMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      role="img"
      aria-label="ACH Bank Transfer"
      className={cn("shrink-0", className)}
    >
      <path
        d="M3 9.5L12 4l9 5.5H3Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M5.5 11.5V17M9.8 11.5V17M14.2 11.5V17M18.5 11.5V17"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path d="M3 19.5h18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

export function WireNetworkMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      role="img"
      aria-label="Wire Transfer"
      className={cn("shrink-0", className)}
    >
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
      <ellipse cx="12" cy="12" rx="3.8" ry="8.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3.8 12h16.4" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M5.2 8.2h13.6M5.2 15.8h13.6"
        stroke="currentColor"
        strokeWidth="1.3"
        opacity="0.85"
      />
    </svg>
  )
}

function PaymentLinkMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none">
      <path
        d="M10.2 13.8a4.2 4.2 0 0 0 6.3.4l2.2-2.2a4.2 4.2 0 0 0-5.9-5.9l-1.3 1.2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M13.8 10.2a4.2 4.2 0 0 0-6.3-.4L5.3 12a4.2 4.2 0 0 0 5.9 5.9l1.2-1.2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  )
}

export const TRANSFER_METHOD_VISUALS: Record<
  ManualTransferMethod,
  {
    speedLabel: string
    networkLabel: string
    feeLabel: string
    tileClass: string
    accentPillClass: string
  }
> = {
  zelle: {
    speedLabel: "Instant",
    networkLabel: "Zelle Network",
    feeLabel: "$0 Fee",
    tileClass: "border border-[#6D1ED4]/25 bg-white text-[#6D1ED4] shadow-xs",
    accentPillClass: "bg-[#6D1ED4] text-white border-transparent",
  },
  ach: {
    speedLabel: "1–3 Business Days",
    networkLabel: "US ACH / NACHA",
    feeLabel: "$0 Fee",
    tileClass: "bg-[#0B3D91] text-white shadow-xs",
    accentPillClass: "bg-[#0B3D91] text-white border-transparent",
  },
  wire: {
    speedLabel: "Same-Day / Next-Day",
    networkLabel: "Fedwire & SWIFT",
    feeLabel: "High Limits",
    tileClass: "bg-[#141923] text-white shadow-xs",
    accentPillClass: "bg-[#141923] text-white border-transparent",
  },
  payment_link: {
    speedLabel: "Pay online",
    networkLabel: "Secure checkout link",
    feeLabel: "Card / wallet",
    tileClass: "bg-[#0F6E56] text-white shadow-xs",
    accentPillClass: "bg-[#0F6E56] text-white border-transparent",
  },
}

export function TransferMethodIcon({
  method,
  size = "md",
  className,
}: {
  method: ManualTransferMethod
  size?: "sm" | "md" | "lg"
  className?: string
}) {
  const boxSize =
    size === "sm"
      ? "size-7 rounded-md"
      : size === "lg"
        ? "size-11 rounded-lg"
        : "size-9 rounded-lg"

  const iconSize = size === "sm" ? "size-4" : size === "lg" ? "size-6" : "size-5"
  const visual = TRANSFER_METHOD_VISUALS[method]

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center",
        boxSize,
        visual.tileClass,
        className,
      )}
    >
      {method === "zelle" ? (
        <img
          src="/icons/payments/zelle.svg"
          alt="Zelle"
          className={cn(iconSize, "object-contain")}
        />
      ) : method === "wire" ? (
        <WireNetworkMark className={iconSize} />
      ) : method === "payment_link" ? (
        <PaymentLinkMark className={iconSize} />
      ) : (
        <AchNetworkMark className={iconSize} />
      )}
    </span>
  )
}
