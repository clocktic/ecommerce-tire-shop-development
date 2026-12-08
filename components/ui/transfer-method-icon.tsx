import type { ManualTransferMethod } from "@/lib/payments/manual-transfers-types"
import { cn } from "@/lib/utils"

/**
 * Authentic Zelle brand mark sourced from theSVG.org (slug: "zelle").
 * Review Zelle's trademark guidelines for commercial usage.
 */
export function ZelleBrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      role="img"
      aria-label="Zelle"
      className={cn("shrink-0", className)}
    >
      <path d="M13.559 24h-2.841a.483.483 0 0 1-.483-.483v-2.765H5.638a.667.667 0 0 1-.666-.666v-2.234a.67.67 0 0 1 .142-.412l8.139-10.382h-7.25a.667.667 0 0 1-.667-.667V3.914c0-.367.299-.666.666-.666h4.23V.483c0-.266.217-.483.483-.483h2.841c.266 0 .483.217.483.483v2.765h4.323c.367 0 .666.299.666.666v2.137a.67.67 0 0 1-.141.41l-8.19 10.481h7.665c.367 0 .666.299.666.666v2.477a.667.667 0 0 1-.666.667h-4.32v2.765a.483.483 0 0 1-.483.483Z" />
    </svg>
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
      <path
        d="M3 19.5h18"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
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
      <path d="M5.2 8.2h13.6M5.2 15.8h13.6" stroke="currentColor" strokeWidth="1.3" opacity="0.85" />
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
    tileClass: "bg-[#6D1ED4] text-white shadow-xs",
    accentPillClass: "bg-[#6D1ED4] text-white border-transparent",
  },
  ach: {
    speedLabel: "1–3 Business Days",
    networkLabel: "US ACH / Routing",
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

  const iconSize =
    size === "sm" ? "size-4" : size === "lg" ? "size-5" : "size-4"

  const visual = TRANSFER_METHOD_VISUALS[method]

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center",
        boxSize,
        visual.tileClass,
        className,
      )}
      aria-hidden="true"
    >
      {method === "zelle" ? (
        <ZelleBrandMark className={iconSize} />
      ) : method === "wire" ? (
        <WireNetworkMark className={iconSize} />
      ) : (
        <AchNetworkMark className={iconSize} />
      )}
    </span>
  )
}
