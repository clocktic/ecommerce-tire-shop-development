import { NextResponse } from "next/server"
import { ilike } from "drizzle-orm"
import { COMPANY } from "@/lib/company"
import { db } from "@/lib/db"
import { orders } from "@/lib/db/schema"
import { createAuthorizeNetHostedToken } from "@/lib/payments/authorizenet"
import { isPaymentMethodEnabled } from "@/lib/payments/settings"

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const orderNumber = (searchParams.get("order") || "").trim()

  if (!orderNumber) {
    return NextResponse.redirect(`${COMPANY.url}/us/en`, 303)
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(ilike(orders.orderNumber, orderNumber))
    .limit(1)

  if (!order) {
    return NextResponse.redirect(`${COMPANY.url}/us/en`, 303)
  }

  const market = order.market === "eu" ? "eu" : "us"
  const lang = order.lang || "en"
  const orderPageUrl = `${COMPANY.url}/${market}/${lang}/order/${encodeURIComponent(order.orderNumber)}`

  if (order.status === "paid" || order.status === "cancelled") {
    return NextResponse.redirect(orderPageUrl, 303)
  }

  if (!(await isPaymentMethodEnabled("authorizenet", market))) {
    return NextResponse.redirect(`${orderPageUrl}?payment=disabled`, 303)
  }

  const session = await createAuthorizeNetHostedToken(order.orderNumber)
  if (!session.ok) {
    console.error("[authorizenet] Redirect token creation failed:", session.error)
    return NextResponse.redirect(`${orderPageUrl}?payment=error`, 303)
  }

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Redirecting to Secure Payment · ${escapeHtml(COMPANY.tradingName)}</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #09090b; color: #fafafa; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    .box { text-align: center; padding: 32px 24px; max-width: 380px; }
    .spinner { width: 32px; height: 32px; border: 3px solid #27272a; border-top-color: #dc2626; border-radius: 50%; margin: 0 auto 16px; animation: spin 0.8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    p { margin: 0 0 16px; font-size: 14px; color: #a1a1aa; line-height: 1.5; }
    button { background: #dc2626; color: #fff; border: 0; border-radius: 6px; padding: 10px 20px; font-size: 14px; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <div class="box">
    <div class="spinner" aria-hidden="true"></div>
    <p>Redirecting to secure Authorize.net payment page for order <strong>${escapeHtml(session.orderNumber)}</strong>&hellip;</p>
    <form id="anet-hosted-form" method="POST" action="${escapeHtml(session.formUrl)}">
      <input type="hidden" name="token" value="${escapeHtml(session.token)}" />
      <noscript><button type="submit">Continue to Payment</button></noscript>
    </form>
  </div>
  <script>document.getElementById("anet-hosted-form").submit();</script>
</body>
</html>`

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  })
}
