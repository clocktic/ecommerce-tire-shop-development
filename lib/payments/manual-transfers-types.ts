import type { ContentLang } from "@/lib/i18n/config"

export const BANK_TRANSFER_METHODS = ["ach", "zelle", "wire"] as const
export type BankTransferMethod = (typeof BANK_TRANSFER_METHODS)[number]
export const MANUAL_TRANSFER_METHODS = [...BANK_TRANSFER_METHODS, "payment_link"] as const
export type ManualTransferMethod = (typeof MANUAL_TRANSFER_METHODS)[number]

export const MANUAL_TRANSFER_STATUSES = [
  "pending_details",
  "details_sent",
  "awaiting_verification",
  "paid",
  "cancelled",
  "expired",
] as const
export type ManualTransferStatus = (typeof MANUAL_TRANSFER_STATUSES)[number]

export interface ManualTransferSettings {
  enabled: boolean
  enabledUs: boolean
  enabledEu: boolean
  achEnabled: boolean
  zelleEnabled: boolean
  wireEnabled: boolean
  paymentLinkEnabled: boolean
  checkoutTitle: string | null
  checkoutNotice: string | null
}

export const DEFAULT_MANUAL_TRANSFER_SETTINGS: ManualTransferSettings = {
  enabled: false,
  enabledUs: true,
  enabledEu: true,
  achEnabled: true,
  zelleEnabled: true,
  wireEnabled: true,
  paymentLinkEnabled: true,
  checkoutTitle: null,
  checkoutNotice: null,
}

export interface ManualRequisiteSnapshot {
  requisiteId: string
  method: ManualTransferMethod
  label: string
  currency: string
  recipientName?: string | null
  bankName?: string | null
  routingNumber?: string | null
  accountNumber?: string | null
  accountType?: string | null
  swiftBic?: string | null
  iban?: string | null
  bankAddress?: string | null
  zelleEmail?: string | null
  zellePhone?: string | null
}

export interface ManualTransferHistoryEvent {
  at: string
  type:
    | "created"
    | "details_sent"
    | "details_resent"
    | "customer_reported"
    | "status_changed"
    | "note_updated"
    | "link_opened"
    | "telegram_posted"
  summary: string
  telegramAnchors?: { chatId: string; messageId: number; body: string }[]
  telegramStage?:
    | "awaiting_link"
    | "link_sent"
    | "link_opened"
    | "customer_reported"
    | "paid"
    | "cancelled"
}

export interface ManualTransferRequisite {
  id: string
  method: BankTransferMethod
  label: string
  market: "all" | "us" | "eu"
  currency: string
  isActive: boolean
  isDefault: boolean
  recipientName: string | null
  bankName: string | null
  routingNumber: string | null
  accountNumber: string | null
  accountType: string | null
  swiftBic: string | null
  iban: string | null
  bankAddress: string | null
  zelleEmail: string | null
  zellePhone: string | null
  memoTemplate: string | null
  instructions: string | null
  internalNotes: string | null
  usageCount: number
  createdAt: string
  updatedAt: string
}

export interface ManualTransferRequestDTO {
  id: string
  orderId: string
  orderNumber: string
  market: "us" | "eu"
  lang: string
  userId: string | null
  customerName: string
  customerEmail: string
  customerPhone: string | null
  method: ManualTransferMethod
  amountCents: number
  currency: string
  status: ManualTransferStatus
  customerNote: string | null
  requisiteId: string | null
  requisiteSnapshot: ManualRequisiteSnapshot | null
  paymentReference: string | null
  paymentLinkUrl: string | null
  paymentLinkOpenUrl?: string | null
  paymentInstructions: string | null
  detailsSentAt: string | null
  detailsSentCount: number
  customerReportedPaidAt: string | null
  paidAt: string | null
  adminNotes: string | null
  autoConfirm: boolean
  history: ManualTransferHistoryEvent[]
  createdAt: string
  updatedAt: string
  orderStatus?: string
  shippingSummary?: string | null
  items?: {
    id: string
    productName: string
    brandName: string | null
    quantity: number
    lineTotalCents: number
  }[]
}

export function isManualTransferMethod(value: unknown): value is ManualTransferMethod {
  return typeof value === "string" && (MANUAL_TRANSFER_METHODS as readonly string[]).includes(value)
}

export function isManualTransferStatus(value: unknown): value is ManualTransferStatus {
  return typeof value === "string" && (MANUAL_TRANSFER_STATUSES as readonly string[]).includes(value)
}

export function isManualTransferEnabledForMarket(
  settings: ManualTransferSettings,
  market: "us" | "eu",
): boolean {
  if (!settings.enabled) return false
  if (market === "us" && !settings.enabledUs) return false
  if (market === "eu") return settings.enabledEu && settings.paymentLinkEnabled
  return (
    settings.achEnabled ||
    settings.zelleEnabled ||
    settings.wireEnabled ||
    settings.paymentLinkEnabled
  )
}

export function getEnabledManualTransferMethods(
  settings: ManualTransferSettings,
  market: "us" | "eu",
): ManualTransferMethod[] {
  if (!isManualTransferEnabledForMarket(settings, market)) return []
  const list: ManualTransferMethod[] = []
  if (settings.paymentLinkEnabled) list.push("payment_link")
  if (market === "us") {
    if (settings.achEnabled) list.push("ach")
    if (settings.zelleEnabled) list.push("zelle")
    if (settings.wireEnabled) list.push("wire")
  }
  return list
}

export function isBankTransferMethod(value: unknown): value is BankTransferMethod {
  return typeof value === "string" && (BANK_TRANSFER_METHODS as readonly string[]).includes(value)
}

/** Admin-supplied checkout URL. HTTPS only, no embedded credentials. */
export function parsePaymentLinkUrl(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 2000) return null
  try {
    const url = new URL(trimmed)
    if (url.protocol !== "https:") return null
    if (url.username || url.password) return null
    if (!url.hostname.includes(".")) return null
    return url.href
  } catch {
    return null
  }
}

export const MANUAL_METHOD_ADMIN_LABELS: Record<ManualTransferMethod, string> = {
  ach: "ACH перевод",
  zelle: "Zelle перевод",
  wire: "Wire перевод",
  payment_link: "Payment Link",
}

export const MANUAL_STATUS_ADMIN_LABELS: Record<ManualTransferStatus, string> = {
  pending_details: "Ждёт реквизиты",
  details_sent: "Реквизиты отправлены",
  awaiting_verification: "Клиент отправил перевод",
  paid: "Оплачено",
  cancelled: "Отменено",
  expired: "Просрочено",
}

export function formatRequisiteFieldsForDisplay(
  snapshot: ManualRequisiteSnapshot,
): { label: string; value: string; mono?: boolean }[] {
  const fields: { label: string; value: string; mono?: boolean }[] = []
  if (snapshot.recipientName) {
    fields.push({ label: "Recipient / Beneficiary", value: snapshot.recipientName })
  }
  if (snapshot.method === "zelle") {
    if (snapshot.zelleEmail) {
      fields.push({ label: "Zelle Email", value: snapshot.zelleEmail, mono: true })
    }
    if (snapshot.zellePhone) {
      fields.push({ label: "Zelle Phone", value: snapshot.zellePhone, mono: true })
    }
  }
  if (snapshot.bankName) {
    fields.push({ label: "Bank Name", value: snapshot.bankName })
  }
  if (snapshot.routingNumber) {
    fields.push({
      label: snapshot.method === "wire" ? "ABA / Wire Routing Number" : "ACH Routing Number",
      value: snapshot.routingNumber,
      mono: true,
    })
  }
  if (snapshot.accountNumber) {
    fields.push({ label: "Account Number", value: snapshot.accountNumber, mono: true })
  }
  if (snapshot.accountType) {
    fields.push({ label: "Account Type", value: snapshot.accountType })
  }
  if (snapshot.swiftBic) {
    fields.push({ label: "SWIFT / BIC", value: snapshot.swiftBic, mono: true })
  }
  if (snapshot.iban) {
    fields.push({ label: "IBAN", value: snapshot.iban, mono: true })
  }
  if (snapshot.bankAddress) {
    fields.push({ label: "Bank Address", value: snapshot.bankAddress })
  }
  return fields
}

export interface ManualTransferStorefrontCopy {
  sectionTitle: string
  sectionSubtitle: string
  methods: Record<
    ManualTransferMethod,
    {
      title: string
      badge: string
      description: string
      cta: string
    }
  >
  noteLabel: string
  notePlaceholder: string
  howItWorks: string
  statusLabels: Record<ManualTransferStatus, string>
  pendingBoxTitle: string
  pendingBoxBody: string
  sentBoxTitle: string
  sentBoxBody: string
  awaitingBoxTitle: string
  awaitingBoxBody: string
  paidBoxTitle: string
  paidBoxBody: string
  amountLabel: string
  referenceLabel: string
  referenceWarning: string
  instructionsLabel: string
  copyLabel: string
  copiedLabel: string
  reportSentCta: string
  reportPaidCta: string
  payNowCta: string
  paymentLinkLabel: string
  reportSentSuccess: string
  sentAtLabel: string
  viewDetailsInAccount: string
}

const EN_COPY: ManualTransferStorefrontCopy = {
  sectionTitle: "Bank Transfer / Direct Payment",
  sectionSubtitle:
    "Submit your order to request verified payment details and transfer instructions. We will email them to you and display them in your Account under Orders.",
  methods: {
    ach: {
      title: "ACH Bank Transfer",
      badge: "ACH",
      description: "Direct US bank-to-bank ACH transfer. Request routing & account details with your unique payment reference.",
      cta: "Request ACH Payment Details",
    },
    zelle: {
      title: "Zelle Transfer",
      badge: "Zelle",
      description: "Fast bank transfer via Zelle. Request our verified Zelle recipient details and payment memo.",
      cta: "Request Zelle Payment Details",
    },
    wire: {
      title: "Wire Transfer",
      badge: "Wire",
      description: "Domestic or international bank wire transfer. Request full beneficiary, routing/SWIFT details and memo.",
      cta: "Request Wire Transfer Details",
    },
    payment_link: {
      title: "Payment Link",
      badge: "Link",
      description:
        "Request a secure payment link for this order. We email it to you and show it in your Account so you can pay online.",
      cta: "Request Payment Link",
    },
  },
  noteLabel: "Optional note for billing team",
  notePlaceholder: "e.g., preferred bank or sender name",
  howItWorks:
    "No payment is taken right now. After you place this order, our team will issue your exact payment details and required transfer comment by email and in your Account.",
  statusLabels: {
    pending_details: "Awaiting payment details",
    details_sent: "Payment details ready",
    awaiting_verification: "Transfer reported — verifying",
    paid: "Payment confirmed",
    cancelled: "Cancelled",
    expired: "Expired",
  },
  pendingBoxTitle: "Payment Details Request Received",
  pendingBoxBody:
    "Our billing team has received your request. As soon as your payment details and transfer comment are assigned, we will email them to you and display them right here and in your Account.",
  sentBoxTitle: "Your Payment Details & Transfer Instructions",
  sentBoxBody:
    "Please send the exact amount below using the provided details and include the required payment reference/comment so we can match your transfer immediately.",
  awaitingBoxTitle: "Transfer Reported — Verification in Progress",
  awaitingBoxBody:
    "Thank you! We received your confirmation that the transfer was sent. Our team is verifying receipt and will confirm your order by email shortly.",
  paidBoxTitle: "Transfer Received & Confirmed",
  paidBoxBody: "Your payment has been verified and your order is now being processed.",
  amountLabel: "Amount to Transfer",
  referenceLabel: "Required Payment Comment / Memo",
  referenceWarning: "Include this exact comment in your transfer memo/reference field.",
  instructionsLabel: "Payment Instructions",
  copyLabel: "Copy",
  copiedLabel: "Copied",
  reportSentCta: "I have sent the transfer",
  reportPaidCta: "I have completed the payment",
  payNowCta: "Pay now",
  paymentLinkLabel: "Secure payment link",
  reportSentSuccess: "Thank you — we notified our billing team to verify your transfer.",
  sentAtLabel: "Details issued",
  viewDetailsInAccount: "Payment details are also saved in your Account → Orders.",
}

const STOREFRONT_COPY: Record<ContentLang, ManualTransferStorefrontCopy> = {
  en: EN_COPY,
  de: {
    ...EN_COPY,
    sectionTitle: "Banküberweisung / Direktzahlung",
    sectionSubtitle:
      "Geben Sie Ihre Bestellung auf, um geprüfte Zahlungsdaten und Überweisungshinweise anzufordern. Sie erhalten diese per E-Mail und in Ihrem Konto unter Bestellungen.",
    methods: {
      ach: {
        title: "ACH-Banküberweisung",
        badge: "ACH",
        description: "Direkte ACH-Banküberweisung. Fordern Sie Bankverbindung und Verwendungszweck an.",
        cta: "ACH-Zahlungsdaten anfordern",
      },
      zelle: {
        title: "Zelle-Überweisung",
        badge: "Zelle",
        description: "Schnelle Überweisung per Zelle. Fordern Sie unsere Zelle-Empfängerdaten und den Verwendungszweck an.",
        cta: "Zelle-Zahlungsdaten anfordern",
      },
      wire: {
        title: "Wire-Überweisung (Banküberweisung)",
        badge: "Wire",
        description: "Nationale oder internationale Banküberweisung. Fordern Sie vollständige Empfänger- und SWIFT-Daten an.",
        cta: "Wire-Zahlungsdaten anfordern",
      },
      payment_link: {
        title: "Zahlungslink",
        badge: "Link",
        description: "Fordern Sie einen sicheren Zahlungslink an. Sie erhalten ihn per E-Mail und in Ihrem Konto.",
        cta: "Zahlungslink anfordern",
      },
    },
    statusLabels: {
      pending_details: "Zahlungsdaten werden vorbereitet",
      details_sent: "Zahlungsdaten bereit",
      awaiting_verification: "Überweisung gemeldet — wird geprüft",
      paid: "Zahlung bestätigt",
      cancelled: "Storniert",
      expired: "Abgelaufen",
    },
    amountLabel: "Überweisungsbetrag",
    referenceLabel: "Erforderlicher Verwendungszweck",
    instructionsLabel: "Zahlungshinweise",
    copyLabel: "Kopieren",
    copiedLabel: "Kopiert",
    reportSentCta: "Ich habe die Überweisung gesendet",
  },
  fr: {
    ...EN_COPY,
    sectionTitle: "Virement bancaire / Paiement direct",
    sectionSubtitle:
      "Validez votre commande pour recevoir les coordonnées bancaires et instructions de paiement par e-mail ainsi que dans votre compte.",
    methods: {
      ach: {
        title: "Virement ACH",
        badge: "ACH",
        description: "Virement bancaire ACH direct. Demandez les coordonnées bancaires et la référence de paiement.",
        cta: "Demander les coordonnées ACH",
      },
      zelle: {
        title: "Transfert Zelle",
        badge: "Zelle",
        description: "Paiement rapide via Zelle. Demandez nos coordonnées Zelle vérifiées et le commentaire requis.",
        cta: "Demander les coordonnées Zelle",
      },
      wire: {
        title: "Virement Wire",
        badge: "Wire",
        description: "Virement bancaire national ou international. Demandez les coordonnées complètes et le code SWIFT.",
        cta: "Demander les coordonnées Wire",
      },
      payment_link: {
        title: "Lien de paiement",
        badge: "Lien",
        description: "Demandez un lien de paiement sécurisé. Vous le recevrez par e-mail et dans votre compte.",
        cta: "Demander un lien de paiement",
      },
    },
    statusLabels: {
      pending_details: "En attente des coordonnées",
      details_sent: "Coordonnées disponibles",
      awaiting_verification: "Virement signalé — vérification en cours",
      paid: "Paiement confirmé",
      cancelled: "Annulé",
      expired: "Expiré",
    },
    amountLabel: "Montant à virer",
    referenceLabel: "Référence / Motif obligatoire",
    instructionsLabel: "Instructions de paiement",
    copyLabel: "Copier",
    copiedLabel: "Copié",
    reportSentCta: "J'ai effectué le virement",
  },
  it: {
    ...EN_COPY,
    sectionTitle: "Bonifico bancario / Pagamento diretto",
    sectionSubtitle:
      "Invia l'ordine per richiedere le coordinate di pagamento e le istruzioni. Le riceverai via email e nel tuo Account alla sezione Ordini.",
    methods: {
      ach: {
        title: "Trasferimento ACH",
        badge: "ACH",
        description: "Trasferimento bancario ACH diretto. Richiedi le coordinate e la causale di pagamento.",
        cta: "Richiedi coordinate ACH",
      },
      zelle: {
        title: "Trasferimento Zelle",
        badge: "Zelle",
        description: "Pagamento rapido con Zelle. Richiedi i dati del destinatario Zelle e la causale.",
        cta: "Richiedi coordinate Zelle",
      },
      wire: {
        title: "Bonifico Wire",
        badge: "Wire",
        description: "Bonifico bancario nazionale o internazionale. Richiedi coordinate complete e codice SWIFT.",
        cta: "Richiedi coordinate Wire",
      },
      payment_link: {
        title: "Link di pagamento",
        badge: "Link",
        description: "Richiedi un link di pagamento sicuro. Lo riceverai via email e nel tuo Account.",
        cta: "Richiedi link di pagamento",
      },
    },
    statusLabels: {
      pending_details: "In attesa delle coordinate",
      details_sent: "Coordinate pronte",
      awaiting_verification: "Bonifico segnalato — in verifica",
      paid: "Pagamento confermato",
      cancelled: "Annullato",
      expired: "Scaduto",
    },
    amountLabel: "Importo da trasferire",
    referenceLabel: "Causale obbligatoria",
    instructionsLabel: "Istruzioni di pagamento",
    copyLabel: "Copia",
    copiedLabel: "Copiato",
    reportSentCta: "Ho inviato il trasferimento",
  },
  es: {
    ...EN_COPY,
    sectionTitle: "Transferencia bancaria / Pago directo",
    sectionSubtitle:
      "Envía tu pedido para solicitar los datos bancarios y las instrucciones de pago. Los recibirás por correo y en tu Cuenta en la sección Pedidos.",
    methods: {
      ach: {
        title: "Transferencia ACH",
        badge: "ACH",
        description: "Transferencia bancaria ACH directa. Solicita los datos de cuenta y el concepto de pago.",
        cta: "Solicitar datos ACH",
      },
      zelle: {
        title: "Transferencia Zelle",
        badge: "Zelle",
        description: "Pago rápido mediante Zelle. Solicita nuestros datos Zelle verificados y el concepto.",
        cta: "Solicitar datos Zelle",
      },
      wire: {
        title: "Transferencia Wire",
        badge: "Wire",
        description: "Transferencia bancaria nacional o internacional. Solicita los datos completos y código SWIFT.",
        cta: "Solicitar datos Wire",
      },
      payment_link: {
        title: "Enlace de pago",
        badge: "Enlace",
        description: "Solicita un enlace de pago seguro. Lo recibirás por correo y en tu Cuenta.",
        cta: "Solicitar enlace de pago",
      },
    },
    statusLabels: {
      pending_details: "Esperando datos de pago",
      details_sent: "Datos de pago listos",
      awaiting_verification: "Transferencia notificada — verificando",
      paid: "Pago confirmado",
      cancelled: "Cancelado",
      expired: "Expirado",
    },
    amountLabel: "Importe a transferir",
    referenceLabel: "Concepto / Comentario obligatorio",
    instructionsLabel: "Instrucciones de pago",
    copyLabel: "Copiar",
    copiedLabel: "Copiado",
    reportSentCta: "Ya realicé la transferencia",
  },
  "es-419": {
    ...EN_COPY,
    sectionTitle: "Transferencia bancaria / Pago directo",
    sectionSubtitle:
      "Envía tu pedido para solicitar los datos bancarios y las instrucciones de pago. Los recibirás por correo y en tu Cuenta en la sección Pedidos.",
    methods: {
      ach: {
        title: "Transferencia ACH",
        badge: "ACH",
        description: "Transferencia bancaria ACH directa. Solicita los datos de cuenta y el concepto de pago.",
        cta: "Solicitar datos ACH",
      },
      zelle: {
        title: "Transferencia Zelle",
        badge: "Zelle",
        description: "Pago rápido mediante Zelle. Solicita nuestros datos Zelle verificados y el concepto.",
        cta: "Solicitar datos Zelle",
      },
      wire: {
        title: "Transferencia Wire",
        badge: "Wire",
        description: "Transferencia bancaria nacional o internacional. Solicita los datos completos y código SWIFT.",
        cta: "Solicitar datos Wire",
      },
      payment_link: {
        title: "Enlace de pago",
        badge: "Enlace",
        description: "Solicita un enlace de pago seguro. Lo recibirás por correo y en tu Cuenta.",
        cta: "Solicitar enlace de pago",
      },
    },
    statusLabels: {
      pending_details: "Esperando datos de pago",
      details_sent: "Datos de pago listos",
      awaiting_verification: "Transferencia notificada — verificando",
      paid: "Pago confirmado",
      cancelled: "Cancelado",
      expired: "Expirado",
    },
    amountLabel: "Monto a transferir",
    referenceLabel: "Concepto / Comentario obligatorio",
    instructionsLabel: "Instrucciones de pago",
    copyLabel: "Copiar",
    copiedLabel: "Copiado",
    reportSentCta: "Ya envié la transferencia",
  },
  nl: {
    ...EN_COPY,
    sectionTitle: "Bankoverschrijving / Directe betaling",
    sectionSubtitle:
      "Plaats uw bestelling om geverifieerde betaalgegevens en instructies aan te vragen. U ontvangt deze per e-mail en in uw Account onder Bestellingen.",
    methods: {
      ach: {
        title: "ACH-bankoverschrijving",
        badge: "ACH",
        description: "Directe ACH-bankoverschrijving. Vraag rekeninggegevens en betalingskenmerk aan.",
        cta: "ACH-betaalgegevens aanvragen",
      },
      zelle: {
        title: "Zelle-overschrijving",
        badge: "Zelle",
        description: "Snelle betaling via Zelle. Vraag onze geverifieerde Zelle-gegevens en kenmerk aan.",
        cta: "Zelle-betaalgegevens aanvragen",
      },
      wire: {
        title: "Wire-overschrijving",
        badge: "Wire",
        description: "Nationale of internationale bankoverschrijving. Vraag volledige gegevens en SWIFT-code aan.",
        cta: "Wire-betaalgegevens aanvragen",
      },
      payment_link: {
        title: "Betaallink",
        badge: "Link",
        description: "Vraag een beveiligde betaallink aan. U ontvangt deze per e-mail en in uw Account.",
        cta: "Betaallink aanvragen",
      },
    },
    statusLabels: {
      pending_details: "Wachten op betaalgegevens",
      details_sent: "Betaalgegevens gereed",
      awaiting_verification: "Betaling gemeld — wordt gecontroleerd",
      paid: "Betaling bevestigd",
      cancelled: "Geannuleerd",
      expired: "Verlopen",
    },
    amountLabel: "Over te maken bedrag",
    referenceLabel: "Verplicht betalingskenmerk",
    instructionsLabel: "Betaalinstructies",
    copyLabel: "Kopiëren",
    copiedLabel: "Gekopieerd",
    reportSentCta: "Ik heb de overschrijving verstuurd",
  },
}

export function getManualTransferCopy(lang: string): ManualTransferStorefrontCopy {
  return STOREFRONT_COPY[lang as ContentLang] ?? EN_COPY
}

export function paymentLinkCustomerCopy(lang: string): {
  sentBody: string
  payNotice: string
  reportPrompt: string
  reportCta: string
  reportSuccess: string
  steps: [string, string, string, string]
} {
  const copies = {
    en: {
      sentBody: "Your payment link is ready. Before you pay, call your bank and ask them to allow this card payment. If the first attempt does not go through, call your bank before you try again. If you can, pay with Apple Pay or Google Pay instead of entering the card number. Then pay the exact amount, come back to this order, and press “I paid”. The order is released only after verification.",
      payNotice: "Before you pay, call your bank and ask them to allow this card payment. If the first attempt does not go through, do not try again until you have called your bank. If you can, pay with Apple Pay or Google Pay instead of entering the card number. After you pay, return to your order and press “I paid”. We verify the payment before releasing the order.",
      reportPrompt: "Finished paying? Press “I paid” so we can verify it.",
      reportCta: "I paid",
      reportSuccess: "Thanks. We received your payment notice and will verify it.",
      steps: ["Order reserved", "Link sent", "I paid", "Confirmed"] as [string, string, string, string],
    },
    de: {
      sentBody: "Ihr Zahlungslink ist bereit. Rufen Sie vor der Zahlung Ihre Bank an und bitten Sie sie, diese Kartenzahlung freizugeben. Wenn der erste Versuch nicht durchgeht, rufen Sie Ihre Bank an, bevor Sie es erneut versuchen. Zahlen Sie nach Möglichkeit mit Apple Pay oder Google Pay, statt die Kartennummer einzugeben. Zahlen Sie danach den genauen Betrag und drücken Sie „Ich habe bezahlt“. Die Bestellung wird erst nach Prüfung freigegeben.",
      payNotice: "Rufen Sie vor der Zahlung Ihre Bank an und bitten Sie sie, diese Kartenzahlung freizugeben. Wenn der erste Versuch nicht durchgeht, versuchen Sie es nicht erneut, bevor Sie Ihre Bank angerufen haben. Zahlen Sie nach Möglichkeit mit Apple Pay oder Google Pay, statt die Kartennummer einzugeben. Danach kehren Sie zur Bestellung zurück und drücken „Ich habe bezahlt“.",
      reportPrompt: "Zahlung abgeschlossen? Drücken Sie „Ich habe bezahlt“, damit wir sie prüfen können.",
      reportCta: "Ich habe bezahlt",
      reportSuccess: "Danke. Wir haben Ihre Zahlungsmitteilung erhalten und prüfen sie.",
      steps: ["Reserviert", "Link gesendet", "Ich habe bezahlt", "Bestätigt"] as [string, string, string, string],
    },
    fr: {
      sentBody: "Votre lien de paiement est prêt. Avant de payer, appelez votre banque et demandez-lui d’autoriser ce paiement par carte. Si la première tentative ne passe pas, appelez votre banque avant de réessayer. Si possible, payez avec Apple Pay ou Google Pay plutôt qu’en saisissant le numéro de carte. Payez ensuite le montant exact et appuyez sur « J’ai payé ». La commande n’est lancée qu’après vérification.",
      payNotice: "Avant de payer, appelez votre banque et demandez-lui d’autoriser ce paiement par carte. Si la première tentative ne passe pas, ne réessayez pas avant d’avoir appelé votre banque. Si possible, payez avec Apple Pay ou Google Pay plutôt qu’en saisissant le numéro de carte. Après le paiement, revenez sur votre commande et appuyez sur « J’ai payé ».",
      reportPrompt: "Paiement terminé ? Appuyez sur « J’ai payé » pour que nous le vérifiions.",
      reportCta: "J’ai payé",
      reportSuccess: "Merci. Nous avons reçu votre avis de paiement et allons le vérifier.",
      steps: ["Réservée", "Lien envoyé", "J’ai payé", "Confirmé"] as [string, string, string, string],
    },
    it: {
      sentBody: "Il link di pagamento è pronto. Prima di pagare, chiama la tua banca e chiedi di autorizzare questo pagamento con carta. Se il primo tentativo non va a buon fine, chiama la banca prima di riprovare. Se puoi, paga con Apple Pay o Google Pay invece di inserire il numero della carta. Poi paga l’importo esatto e premi «Ho pagato». L’ordine parte solo dopo la verifica.",
      payNotice: "Prima di pagare, chiama la tua banca e chiedi di autorizzare questo pagamento con carta. Se il primo tentativo non va a buon fine, non riprovare prima di aver chiamato la banca. Se puoi, paga con Apple Pay o Google Pay invece di inserire il numero della carta. Dopo il pagamento torna all’ordine e premi «Ho pagato».",
      reportPrompt: "Pagamento completato? Premi «Ho pagato» così possiamo verificarlo.",
      reportCta: "Ho pagato",
      reportSuccess: "Grazie. Abbiamo ricevuto la tua segnalazione e la verificheremo.",
      steps: ["Riservato", "Link inviato", "Ho pagato", "Confermato"] as [string, string, string, string],
    },
    es: {
      sentBody: "Tu enlace de pago está listo. Antes de pagar, llama a tu banco y pide que autoricen este pago con tarjeta. Si el primer intento no pasa, llama a tu banco antes de volver a intentarlo. Si puedes, paga con Apple Pay o Google Pay en lugar de escribir el número de la tarjeta. Después paga el importe exacto y pulsa «Ya pagué». El pedido se libera solo después de la verificación.",
      payNotice: "Antes de pagar, llama a tu banco y pide que autoricen este pago con tarjeta. Si el primer intento no pasa, no lo intentes de nuevo hasta haber llamado a tu banco. Si puedes, paga con Apple Pay o Google Pay en lugar de escribir el número de la tarjeta. Después de pagar, vuelve a tu pedido y pulsa «Ya pagué».",
      reportPrompt: "¿Ya pagaste? Pulsa «Ya pagué» para que lo verifiquemos.",
      reportCta: "Ya pagué",
      reportSuccess: "Gracias. Recibimos tu aviso de pago y lo verificaremos.",
      steps: ["Reservado", "Enlace enviado", "Ya pagué", "Confirmado"] as [string, string, string, string],
    },
    nl: {
      sentBody: "Uw betaallink is klaar. Bel vóór het betalen uw bank en vraag om deze kaartbetaling toe te staan. Als de eerste poging niet lukt, bel dan uw bank voordat u het opnieuw probeert. Betaal indien mogelijk met Apple Pay of Google Pay in plaats van het kaartnummer in te voeren. Betaal daarna het exacte bedrag en druk op „Ik heb betaald”. De bestelling wordt pas na controle vrijgegeven.",
      payNotice: "Bel vóór het betalen uw bank en vraag om deze kaartbetaling toe te staan. Als de eerste poging niet lukt, probeer het niet opnieuw voordat u uw bank hebt gebeld. Betaal indien mogelijk met Apple Pay of Google Pay in plaats van het kaartnummer in te voeren. Keer daarna terug naar uw bestelling en druk op „Ik heb betaald”.",
      reportPrompt: "Betaling gedaan? Druk op „Ik heb betaald” zodat we die kunnen controleren.",
      reportCta: "Ik heb betaald",
      reportSuccess: "Bedankt. We hebben uw betalingsmelding ontvangen en controleren die.",
      steps: ["Gereserveerd", "Link verzonden", "Ik heb betaald", "Bevestigd"] as [string, string, string, string],
    },
  }
  const es419 = {
    ...copies.es,
    sentBody: "Su enlace de pago está listo. Antes de pagar, llame a su banco y pida que autoricen este pago con tarjeta. Si el primer intento no pasa, llame a su banco antes de intentarlo de nuevo. Si puede, pague con Apple Pay o Google Pay en lugar de escribir el número de la tarjeta. Después pague el importe exacto y pulse «Ya pagué». El pedido se libera solo después de la verificación.",
    payNotice: "Antes de pagar, llame a su banco y pida que autoricen este pago con tarjeta. Si el primer intento no pasa, no lo intente de nuevo hasta haber llamado a su banco. Si puede, pague con Apple Pay o Google Pay en lugar de escribir el número de la tarjeta. Después de pagar, vuelva a su pedido y pulse «Ya pagué».",
    reportPrompt: "¿Ya pagó? Pulse «Ya pagué» para que lo verifiquemos.",
    reportCta: "Ya pagué",
    reportSuccess: "Gracias. Recibimos su aviso de pago y lo verificaremos.",
    steps: ["Reservado", "Enlace enviado", "Ya pagué", "Confirmado"] as [string, string, string, string],
  }
  return copies[lang as keyof typeof copies] ?? (lang === "es-419" ? es419 : copies.en)
}
