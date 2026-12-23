import { NextResponse } from "next/server"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const HOSTS = new Set(["https://sis-t.redsys.es:25443/sis/realizarPago", "https://sis.redsys.es/sis/realizarPago"])
const FIELD_RE = /^[A-Za-z0-9_-]{1,8192}$/

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

export function GET(request: Request) {
  const url = new URL(request.url)
  const action = url.searchParams.get("action") ?? ""
  const version = url.searchParams.get("Ds_SignatureVersion") ?? ""
  const parameters = url.searchParams.get("Ds_MerchantParameters") ?? ""
  const signature = url.searchParams.get("Ds_Signature") ?? ""
  if (
    !HOSTS.has(action) ||
    version !== "HMAC_SHA512_V2" ||
    !FIELD_RE.test(parameters) ||
    !FIELD_RE.test(signature)
  ) {
    return NextResponse.redirect(new URL("/", url.origin))
  }

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="referrer" content="no-referrer">
  <title>Secure card payment</title>
</head>
<body>
  <form id="redsys" method="post" action="${escapeHtml(action)}">
    <input type="hidden" name="Ds_SignatureVersion" value="${escapeHtml(version)}">
    <input type="hidden" name="Ds_MerchantParameters" value="${escapeHtml(parameters)}">
    <input type="hidden" name="Ds_Signature" value="${escapeHtml(signature)}">
    <noscript><button type="submit">Continue to secure payment</button></noscript>
  </form>
  <script>document.getElementById("redsys").submit()</script>
</body>
</html>`
  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  })
}
