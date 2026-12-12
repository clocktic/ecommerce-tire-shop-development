import "server-only"

import { readFile } from "node:fs/promises"
import path from "node:path"
import fontkit from "@pdf-lib/fontkit"
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib"
import { COMPANY, EU_REPRESENTATIVE, companyAddressLine, euRepresentativeAddress } from "@/lib/company"
import { formatPrice, type Market } from "@/lib/markets"
import type { ManualTransferMethod, ManualTransferStatus } from "@/lib/payments/manual-transfers-types"

export type OrderInvoiceInput = {
  orderNumber: string
  issuedAt: Date
  market: Market
  orderStatus: string
  customerName: string
  customerEmail: string
  customerPhone: string | null
  shipTo: {
    name: string
    line1: string | null
    city: string | null
    region: string | null
    postalCode: string | null
    country: string | null
  }
  items: {
    name: string
    brand: string | null
    quantity: number
    unitPriceCents: number
    lineTotalCents: number
  }[]
  subtotalCents: number
  shippingCents: number
  totalCents: number
  payment: {
    method: ManualTransferMethod
    status: ManualTransferStatus
    reference: string
    instructions: string | null
    paymentLinkUrl: string | null
    fields: { label: string; value: string }[]
  }
}

export type InvoiceEmailAttachment = {
  filename: string
  content: Buffer
  contentType: "application/pdf"
}

const PAGE_W = 612
const PAGE_H = 792
const MARGIN = 42
const INK = rgb(0.11, 0.12, 0.14)
const MUTED = rgb(0.36, 0.38, 0.4)
const LINE = rgb(0.82, 0.83, 0.84)
const SOFT = rgb(0.96, 0.955, 0.945)
const PAPER = rgb(1, 1, 1)
const RED = rgb(0.72, 0.18, 0.14)
const WHITE = rgb(1, 1, 1)

const METHOD_LABELS: Record<ManualTransferMethod, string> = {
  ach: "ACH bank transfer",
  wire: "Wire transfer",
  zelle: "Zelle",
  payment_link: "Secure payment link",
}

let regularBytes: Uint8Array | null = null
let boldBytes: Uint8Array | null = null

function money(cents: number, market: Market) {
  return formatPrice(cents, market, market === "eu" ? "en-IE" : "en-US")
}

function cleanLine(value: string | null | undefined, max = 240) {
  return (value ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max)
}

function cleanBlock(value: string | null | undefined, max = 1200) {
  return (value ?? "")
    .replace(/\r/g, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max)
}

export function invoiceFilename(orderNumber: string) {
  const safe = orderNumber.replace(/[^A-Za-z0-9-]/g, "") || "order"
  return `Invoice-${safe}.pdf`
}

export function invoiceEmailNote(lang: string) {
  const notes: Record<string, string> = {
    en: "Your official invoice is attached as a PDF. You can also download it from your account.",
    es: "Su factura oficial se adjunta en PDF. También puede descargarla desde su cuenta.",
    de: "Ihre offizielle Rechnung ist als PDF angehängt. Sie können sie auch in Ihrem Konto herunterladen.",
    fr: "Votre facture officielle est jointe au format PDF. Vous pouvez aussi la télécharger depuis votre compte.",
    it: "La fattura ufficiale è allegata in PDF. Puoi scaricarla anche dal tuo account.",
    nl: "Uw officiële factuur is als PDF bijgevoegd. U kunt deze ook downloaden vanuit uw account.",
  }
  return notes[lang] ?? notes.en
}

function paymentState(input: OrderInvoiceInput) {
  if (input.orderStatus === "paid" || input.payment.status === "paid") return "PAID"
  if (input.orderStatus === "cancelled" || input.payment.status === "cancelled") return "CANCELLED"
  if (input.payment.status === "awaiting_verification") return "PENDING"
  return "DUE"
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number) {
  const lines: string[] = []
  for (const paragraph of text.split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      lines.push("")
      continue
    }
    let current = ""
    for (const word of words) {
      const next = current ? `${current} ${word}` : word
      if (font.widthOfTextAtSize(next, size) <= maxWidth) {
        current = next
        continue
      }
      if (current) lines.push(current)
      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        current = word
        continue
      }
      let chunk = ""
      for (const char of word) {
        const trial = chunk + char
        if (font.widthOfTextAtSize(trial, size) <= maxWidth) chunk = trial
        else {
          if (chunk) lines.push(chunk)
          chunk = char
        }
      }
      current = chunk
    }
    if (current) lines.push(current)
  }
  return lines.length > 0 ? lines : [""]
}

function fontCandidates(filename: string): string[] {
  const roots = [process.cwd(), "/var/task"]
  return roots.map((root) => path.join(root, "lib", "invoices", "fonts", filename))
}

async function readBundledFont(filename: string) {
  let lastError: unknown
  for (const candidate of fontCandidates(filename)) {
    try {
      return await readFile(candidate)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Invoice font not found: ${filename}`)
}

async function loadFonts(pdf: PDFDocument) {
  if (!regularBytes || !boldBytes) {
    ;[regularBytes, boldBytes] = await Promise.all([
      readBundledFont("NotoSans-Regular.ttf"),
      readBundledFont("NotoSans-Bold.ttf"),
    ])
  }
  pdf.registerFontkit(fontkit)
  const [regular, bold] = await Promise.all([
    pdf.embedFont(regularBytes, { subset: true }),
    pdf.embedFont(boldBytes, { subset: true }),
  ])
  return { regular, bold }
}

async function loadLogo(pdf: PDFDocument): Promise<PDFImage | null> {
  try {
    const bytes = await readFile(path.join(process.cwd(), "public", "apple-icon.png")).catch(() =>
      readFile(path.join("/var/task", "public", "apple-icon.png")),
    )
    return await pdf.embedPng(bytes)
  } catch (error) {
    console.error("[invoice] logo skipped:", error)
    return null
  }
}

export async function buildOrderInvoicePdf(input: OrderInvoiceInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.setTitle(`Invoice ${input.orderNumber}`)
  pdf.setAuthor(COMPANY.legalName)
  pdf.setSubject(`Commercial invoice ${input.orderNumber}`)
  pdf.setCreator(`${COMPANY.tradingName} · ${COMPANY.domain}`)
  pdf.setProducer(COMPANY.legalName)
  const fonts = await loadFonts(pdf)
  const logo = await loadLogo(pdf)
  const doc = new InvoiceCanvas(pdf, fonts, input.orderNumber, logo)
  doc.drawFirstPage(input)
  doc.stampFooters()
  return pdf.save()
}

export async function invoiceEmailAttachment(input: OrderInvoiceInput): Promise<InvoiceEmailAttachment> {
  const bytes = await buildOrderInvoicePdf(input)
  return {
    filename: invoiceFilename(input.orderNumber),
    content: Buffer.from(bytes),
    contentType: "application/pdf",
  }
}

export async function tryInvoiceAttachment(input: OrderInvoiceInput): Promise<InvoiceEmailAttachment | null> {
  try {
    return await invoiceEmailAttachment(input)
  } catch (error) {
    console.error("[invoice] failed to build PDF:", error)
    return null
  }
}

class InvoiceCanvas {
  private page: PDFPage
  private y = PAGE_H
  private readonly width = PAGE_W - MARGIN * 2
  private readonly pdf: PDFDocument
  private readonly fonts: { regular: PDFFont; bold: PDFFont }
  private readonly orderNumber: string
  private readonly logo: PDFImage | null

  constructor(
    pdf: PDFDocument,
    fonts: { regular: PDFFont; bold: PDFFont },
    orderNumber: string,
    logo: PDFImage | null,
  ) {
    this.pdf = pdf
    this.fonts = fonts
    this.orderNumber = orderNumber
    this.logo = logo
    this.page = pdf.addPage([PAGE_W, PAGE_H])
  }

  drawFirstPage(input: OrderInvoiceInput) {
    this.drawMasthead()
    this.y = PAGE_H - 108
    this.drawParties(input)
    this.drawItems(input)
    this.drawTotals(input)
    this.drawPayment(input)
    this.drawTerms(input)
  }

  private drawMasthead() {
    this.page.drawRectangle({ x: 0, y: PAGE_H - 78, width: PAGE_W, height: 78, color: INK })
    this.page.drawRectangle({ x: 0, y: PAGE_H - 84, width: PAGE_W, height: 6, color: RED })
    const mark = 42
    let textX = MARGIN
    if (this.logo) {
      this.page.drawImage(this.logo, {
        x: MARGIN,
        y: PAGE_H - 18 - mark,
        width: mark,
        height: mark,
      })
      textX = MARGIN + mark + 10
    }
    const tires = "TIRES"
    const shop = "SHOP"
    this.page.drawText(tires, {
      x: textX,
      y: PAGE_H - 38,
      size: 16,
      font: this.fonts.bold,
      color: WHITE,
    })
    this.page.drawText(shop, {
      x: textX + this.fonts.bold.widthOfTextAtSize(tires, 16),
      y: PAGE_H - 38,
      size: 16,
      font: this.fonts.bold,
      color: RED,
    })
    this.page.drawText(COMPANY.domain, {
      x: textX,
      y: PAGE_H - 56,
      size: 9,
      font: this.fonts.regular,
      color: rgb(0.82, 0.8, 0.78),
    })
    const title = "COMMERCIAL INVOICE"
    const titleWidth = this.fonts.bold.widthOfTextAtSize(title, 11)
    this.page.drawText(title, {
      x: PAGE_W - MARGIN - titleWidth,
      y: PAGE_H - 46,
      size: 11,
      font: this.fonts.bold,
      color: WHITE,
    })
  }

  private drawParties(input: OrderInvoiceInput) {
    const leftW = 300
    const boxX = MARGIN + leftW + 12
    const boxW = this.width - leftW - 12
    const issued = new Intl.DateTimeFormat("en-US", {
      dateStyle: "long",
      timeZone: "America/Los_Angeles",
    }).format(input.issuedAt)
    const state = paymentState(input)
    const meta = [
      ["Invoice no.", input.orderNumber],
      ["Invoice date", issued],
      ["Order no.", input.orderNumber],
      ["Currency", input.market === "eu" ? "EUR" : "USD"],
      ["Payment", METHOD_LABELS[input.payment.method]],
      ["Status", state],
    ]
    const boxH = 18 + meta.length * 15
    this.page.drawRectangle({
      x: boxX,
      y: this.y - boxH,
      width: boxW,
      height: boxH,
      color: SOFT,
      borderColor: LINE,
      borderWidth: 0.6,
    })
    meta.forEach(([label, value], index) => {
      const rowY = this.y - 16 - index * 15
      this.page.drawText(label, { x: boxX + 10, y: rowY, size: 8, font: this.fonts.regular, color: MUTED })
      const shown = cleanLine(value, 42)
      const valueWidth = this.fonts.bold.widthOfTextAtSize(shown, 8)
      this.page.drawText(shown, {
        x: boxX + boxW - 10 - valueWidth,
        y: rowY,
        size: 8,
        font: this.fonts.bold,
        color: label === "Status" && state === "DUE" ? RED : INK,
      })
    })

    const seller = [
      COMPANY.legalName,
      `Trading as ${COMPANY.tradingName}`,
      COMPANY.street,
      `${COMPANY.city}, ${COMPANY.region} ${COMPANY.postalCode}`,
      COMPANY.country,
      COMPANY.email,
      COMPANY.phoneDisplay,
      `Entity no. ${COMPANY.registrationNumber}`,
      `CDTFA seller's permit ${COMPANY.sellerPermit}`,
    ]
    seller.forEach((line, index) => {
      this.page.drawText(line, {
        x: MARGIN,
        y: this.y - 12 - index * 12,
        size: index === 0 ? 10 : 8.5,
        font: index === 0 ? this.fonts.bold : this.fonts.regular,
        color: index === 0 ? INK : MUTED,
      })
    })
    this.y -= Math.max(boxH, seller.length * 12) + 22

    this.ensure(92)
    this.page.drawText("BILL TO AND SHIP TO", {
      x: MARGIN,
      y: this.y,
      size: 8,
      font: this.fonts.bold,
      color: RED,
    })
    this.y -= 16
    const address = [
      cleanLine(input.customerName, 120) || cleanLine(input.shipTo.name, 120) || "Customer",
      cleanLine(input.shipTo.line1, 160),
      [cleanLine(input.shipTo.city, 80), cleanLine(input.shipTo.region, 40), cleanLine(input.shipTo.postalCode, 20)]
        .filter(Boolean)
        .join(", "),
      cleanLine(input.shipTo.country, 80),
      cleanLine(input.customerEmail, 160),
      cleanLine(input.customerPhone, 40),
    ].filter(Boolean)
    for (const line of address) {
      this.page.drawText(line, { x: MARGIN, y: this.y, size: 10, font: this.fonts.regular, color: INK })
      this.y -= 13
    }
    this.y -= 12
  }

  private drawItems(input: OrderInvoiceInput) {
    const cols = [
      { label: "Description", x: MARGIN, w: 292, align: "left" as const },
      { label: "Qty", x: MARGIN + 292, w: 40, align: "right" as const },
      { label: "Unit", x: MARGIN + 332, w: 80, align: "right" as const },
      { label: "Amount", x: MARGIN + 412, w: 116, align: "right" as const },
    ]
    const drawHeader = () => {
      this.ensure(28)
      this.page.drawRectangle({ x: MARGIN, y: this.y - 16, width: this.width, height: 20, color: INK })
      for (const col of cols) {
        const labelW = this.fonts.bold.widthOfTextAtSize(col.label, 8)
        const x = col.align === "right" ? col.x + col.w - labelW - 6 : col.x + 6
        this.page.drawText(col.label, { x, y: this.y - 11, size: 8, font: this.fonts.bold, color: WHITE })
      }
      this.y -= 24
    }
    drawHeader()
    const items = input.items.length > 0 ? input.items : [{
      name: "Order",
      brand: null,
      quantity: 1,
      unitPriceCents: input.totalCents,
      lineTotalCents: input.totalCents,
    }]
    items.forEach((item, index) => {
      const title = cleanLine(item.brand ? `${item.brand} ${item.name}` : item.name, 180) || "Item"
      const lines = wrap(title, this.fonts.regular, 9, cols[0].w - 12)
      const rowH = Math.max(22, lines.length * 12 + 8)
      if (this.y - rowH < 64) {
        this.addPage()
        drawHeader()
      }
      if (index % 2 === 0) {
        this.page.drawRectangle({ x: MARGIN, y: this.y - rowH + 6, width: this.width, height: rowH, color: SOFT })
      }
      lines.forEach((line, lineIndex) => {
        this.page.drawText(line, {
          x: MARGIN + 6,
          y: this.y - 8 - lineIndex * 12,
          size: 9,
          font: this.fonts.regular,
          color: INK,
        })
      })
      const qty = String(item.quantity)
      const unit = money(item.unitPriceCents, input.market)
      const amount = money(item.lineTotalCents, input.market)
      const rowY = this.y - 8
      for (const [value, col] of [
        [qty, cols[1]],
        [unit, cols[2]],
        [amount, cols[3]],
      ] as const) {
        const valueW = this.fonts.regular.widthOfTextAtSize(value, 9)
        this.page.drawText(value, {
          x: col.x + col.w - valueW - 6,
          y: rowY,
          size: 9,
          font: this.fonts.regular,
          color: INK,
        })
      }
      this.y -= rowH
    })
    this.y -= 8
  }

  private drawTotals(input: OrderInvoiceInput) {
    const discountCents = Math.max(0, input.subtotalCents + input.shippingCents - input.totalCents)
    const rows: [string, string, boolean][] = [
      ["Subtotal", money(input.subtotalCents, input.market), false],
    ]
    if (discountCents > 0) rows.push(["Member discount", `−${money(discountCents, input.market)}`, false])
    rows.push(["Shipping", money(input.shippingCents, input.market), false])
    const state = paymentState(input)
    rows.push([state === "PAID" ? "Amount paid" : "Amount due", money(input.totalCents, input.market), true])
    this.ensure(rows.length * 16 + 28)
    const boxW = 220
    const x = PAGE_W - MARGIN - boxW
    for (const [label, value, strong] of rows) {
      if (strong) {
        this.page.drawRectangle({ x, y: this.y - 14, width: boxW, height: 20, color: INK })
      }
      this.page.drawText(label, {
        x: x + 8,
        y: this.y - 8,
        size: 9,
        font: strong ? this.fonts.bold : this.fonts.regular,
        color: strong ? WHITE : MUTED,
      })
      const valueW = (strong ? this.fonts.bold : this.fonts.regular).widthOfTextAtSize(value, 9)
      this.page.drawText(value, {
        x: x + boxW - valueW - 8,
        y: this.y - 8,
        size: 9,
        font: strong ? this.fonts.bold : this.fonts.regular,
        color: strong ? WHITE : INK,
      })
      this.y -= strong ? 24 : 16
    }
    const taxNote =
      input.market === "eu"
        ? `Prices include applicable EU VAT, accounted for by ${EU_REPRESENTATIVE.legalName}, VAT ${EU_REPRESENTATIVE.vatNumber}. VAT is included in the catalog price and is not added again on this invoice.`
        : "No sales tax has been added as a separate line on this invoice."
    this.drawParagraph(taxNote, 8, MUTED, 11)
  }

  private drawPayment(input: OrderInvoiceInput) {
    this.ensure(36)
    this.page.drawText("PAYMENT INSTRUCTIONS", {
      x: MARGIN,
      y: this.y,
      size: 8,
      font: this.fonts.bold,
      color: RED,
    })
    this.y -= 16
    const intro = [
      `Method: ${METHOD_LABELS[input.payment.method]}`,
      `Payment reference: ${cleanLine(input.payment.reference, 80) || input.orderNumber}`,
      `Amount: ${money(input.totalCents, input.market)}`,
    ]
    if (input.payment.fields.length === 0 && !input.payment.paymentLinkUrl) {
      intro.push("Bank or payment details will be sent separately to the email address on this invoice. Please do not send funds until those details arrive, and always use the payment reference above.")
    }
    for (const line of intro) this.drawParagraph(line, 9, INK, 12)
    for (const field of input.payment.fields) {
      this.drawParagraph(`${cleanLine(field.label, 80)}: ${cleanLine(field.value, 180)}`, 9, INK, 12)
    }
    if (input.payment.paymentLinkUrl) {
      this.drawParagraph(`Payment link: ${cleanLine(input.payment.paymentLinkUrl, 300)}`, 9, INK, 12)
      if (!input.payment.instructions?.includes("do not need to press")) {
        this.drawParagraph("After paying, return to your order and press “I paid” so we can verify the payment. The order is released only after verification.", 9, INK, 12)
      }
    }
    const instructions = cleanBlock(input.payment.instructions)
    if (instructions) this.drawParagraph(instructions, 9, INK, 12)
    this.y -= 6
  }

  private drawTerms(input: OrderInvoiceInput) {
    const terms = [
      "Payment is due on receipt. The order is released for shipment only after payment is confirmed by TiresShop.",
      "Quote the invoice number as the payment reference on every transfer.",
      `Title to the goods remains with ${COMPANY.legalName} until payment is received in full.`,
      `Seller: ${COMPANY.legalName}, ${companyAddressLine}. ${COMPANY.registrationAuthority} entity no. ${COMPANY.registrationNumber}. ${COMPANY.sellerPermitAuthority} seller's permit ${COMPANY.sellerPermit}.`,
      `Managing member: ${COMPANY.representative}. Customer service: ${COMPANY.email} · ${COMPANY.phoneDisplay} · ${COMPANY.hours}.`,
      "This invoice was issued electronically and is valid without a handwritten signature.",
    ]
    if (input.market === "eu") {
      terms.push(
        `EU orders are dispatched from our European Union logistics hub. EU VAT is accounted for by our representative ${EU_REPRESENTATIVE.legalName} (${EU_REPRESENTATIVE.legalForm}), enterprise no. ${EU_REPRESENTATIVE.enterpriseNumber}, VAT ${EU_REPRESENTATIVE.vatNumber}, ${euRepresentativeAddress}.`,
      )
    }
    this.ensure(28)
    this.page.drawText("TERMS", { x: MARGIN, y: this.y, size: 8, font: this.fonts.bold, color: RED })
    this.y -= 14
    for (const term of terms) this.drawParagraph(term, 8, MUTED, 11)
  }

  private drawParagraph(text: string, size: number, color: ReturnType<typeof rgb>, lineHeight: number) {
    const lines = wrap(text, this.fonts.regular, size, this.width)
    for (const line of lines) {
      this.ensure(lineHeight + 8)
      if (line) {
        this.page.drawText(line, { x: MARGIN, y: this.y, size, font: this.fonts.regular, color })
      }
      this.y -= lineHeight
    }
  }

  private ensure(height: number) {
    if (this.y - height < 58) this.addPage()
  }

  private addPage() {
    this.page = this.pdf.addPage([PAGE_W, PAGE_H])
    this.page.drawRectangle({ x: 0, y: PAGE_H - 28, width: PAGE_W, height: 28, color: INK })
    this.page.drawText(COMPANY.tradingName.toUpperCase(), {
      x: MARGIN,
      y: PAGE_H - 18,
      size: 8,
      font: this.fonts.bold,
      color: WHITE,
    })
    const label = `Invoice ${this.orderNumber}`
    const labelW = this.fonts.regular.widthOfTextAtSize(label, 8)
    this.page.drawText(label, {
      x: PAGE_W - MARGIN - labelW,
      y: PAGE_H - 18,
      size: 8,
      font: this.fonts.regular,
      color: WHITE,
    })
    this.y = PAGE_H - 48
  }

  stampFooters() {
    const pages = this.pdf.getPages()
    pages.forEach((page, index) => {
      const label = `Page ${index + 1} of ${pages.length}`
      const labelW = this.fonts.regular.widthOfTextAtSize(label, 8)
      page.drawText(label, {
        x: PAGE_W - MARGIN - labelW,
        y: 28,
        size: 8,
        font: this.fonts.regular,
        color: MUTED,
      })
      page.drawText(`${COMPANY.legalName} · ${COMPANY.domain}`, {
        x: MARGIN,
        y: 28,
        size: 8,
        font: this.fonts.regular,
        color: MUTED,
      })
    })
  }
}
