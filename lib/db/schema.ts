import { boolean, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import type { Product } from "@/lib/catalog/types"
import type {
  ManualRequisiteSnapshot,
  ManualTransferHistoryEvent,
} from "@/lib/payments/manual-transfers-types"

// Better Auth tables — camelCase columns are Better Auth's defaults.
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("emailVerified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expiresAt").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
})

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("accountId").notNull(),
  providerId: text("providerId").notNull(),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: timestamp("accessTokenExpiresAt"),
  refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

// The whole product record lives in `data`; slug/category/archived/stock are copied out for querying.
export const products = pgTable("products", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  category: text("category").notNull(),
  stock: integer("stock").notNull().default(40),
  data: jsonb("data").$type<Product>().notNull(),
  archived: boolean("archived").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
})

export const orders = pgTable("orders", {
  id: text("id").primaryKey(),
  orderNumber: text("order_number").notNull().unique(),
  market: text("market").notNull(),
  lang: text("lang").notNull(),
  userId: text("user_id"),
  email: text("email").notNull(),
  phone: text("phone"),
  status: text("status").notNull().default("pending"),
  subtotalCents: integer("subtotal_cents").notNull(),
  shippingCents: integer("shipping_cents").notNull().default(0),
  totalCents: integer("total_cents").notNull(),
  currency: text("currency").notNull(),
  shippingName: text("shipping_name"),
  shippingAddress1: text("shipping_address1"),
  shippingCity: text("shipping_city"),
  shippingRegion: text("shipping_region"),
  shippingPostalCode: text("shipping_postal_code"),
  shippingCountry: text("shipping_country"),
  trackingNumber: text("tracking_number").unique(),
  trackingUrl: text("tracking_url"),
  carrier: text("carrier"),
  notes: text("notes"),
  followupSentAt: timestamp("followup_sent_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
})

export const orderItems = pgTable("order_items", {
  id: text("id").primaryKey(),
  orderId: text("order_id").notNull(),
  productSlug: text("product_slug").notNull(),
  productName: text("product_name").notNull(),
  brandName: text("brand_name"),
  image: text("image"),
  unitPriceCents: integer("unit_price_cents").notNull(),
  quantity: integer("quantity").notNull(),
  lineTotalCents: integer("line_total_cents").notNull(),
})

export const shipmentEvents = pgTable("shipment_events", {
  id: text("id").primaryKey(),
  orderId: text("order_id").notNull(),
  status: text("status").notNull(),
  location: text("location"),
  comment: text("comment"),
  carrier: text("carrier"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
})

// A user's garage: vehicles or bare tire sizes they've looked up, kept across
// visits so the fitment bar in the header can offer them again.
export const savedVehicles = pgTable("saved_vehicles", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  market: text("market").notNull(),
  kind: text("kind").notNull(), // "vehicle" | "size"
  label: text("label").notNull(),
  make: text("make"),
  model: text("model"),
  year: integer("year"),
  vehicleId: text("vehicle_id"),
  width: integer("width").notNull(),
  aspect: integer("aspect").notNull(),
  rim: integer("rim").notNull(),
  isActive: boolean("is_active").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
})

export const contactMessages = pgTable("contact_messages", {
  id: text("id").primaryKey(),
  market: text("market").notNull(),
  lang: text("lang").notNull(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  orderNumber: text("order_number"),
  subject: text("subject"),
  message: text("message").notNull(),
  status: text("status").notNull().default("new"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
})

export const chatConversations = pgTable("chat_conversations", {
  id: text("id").primaryKey(),
  visitorId: text("visitor_id").notNull().unique(),
  market: text("market").notNull(),
  lang: text("lang").notNull(),
  name: text("name"),
  email: text("email"),
  unreadByAdmin: boolean("unread_by_admin").notNull().default(false),
  lastMessageAt: timestamp("last_message_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
})

export const chatMessages = pgTable("chat_messages", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull(),
  role: text("role").notNull(),
  body: text("body").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
})

export const quickbooksConnection = pgTable("quickbooks_connection", {
  id: text("id").primaryKey(),
  realmId: text("realm_id"),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  accessExpiresAt: timestamp("access_expires_at"),
  environment: text("environment").notNull().default("sandbox"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
})

export const quickbooksInvoices = pgTable("quickbooks_invoices", {
  orderId: text("order_id").primaryKey(),
  orderNumber: text("order_number").notNull(),
  invoiceId: text("invoice_id"),
  invoiceUrl: text("invoice_url"),
  error: text("error"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
})

export const googleAdsConfig = pgTable("google_ads_config", {
  id: text("id").primaryKey(),
  oauthClientId: text("oauth_client_id"),
  oauthClientSecret: text("oauth_client_secret"),
  customerId: text("customer_id"),
  loginCustomerId: text("login_customer_id"),
  developerToken: text("developer_token"),
  merchantId: text("merchant_id").notNull().default("5900416726"),
  refreshToken: text("refresh_token"),
  connectedEmail: text("connected_email"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
})

export const paymentMethodSettings = pgTable("payment_method_settings", {
  id: text("id").primaryKey(),
  paypalUs: boolean("paypal_us").notNull().default(true),
  paypalEu: boolean("paypal_eu").notNull().default(true),
  shopifyUs: boolean("shopify_us").notNull().default(false),
  shopifyEu: boolean("shopify_eu").notNull().default(false),
  squareUs: boolean("square_us").notNull().default(false),
  zenUs: boolean("zen_us").notNull().default(false),
  ngeniusEu: boolean("ngenius_eu").notNull().default(true),
  csscapitalEu: boolean("csscapital_eu").notNull().default(true),
  sepaEu: boolean("sepa_eu").notNull().default(false),
  authorizenetUs: boolean("authorizenet_us").notNull().default(true),
  authorizenetEu: boolean("authorizenet_eu").notNull().default(true),
  redsysEu: boolean("redsys_eu").notNull().default(true),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
})

export const redsysPayments = pgTable("redsys_payments", {
  orderId: text("order_id").primaryKey(),
  redsysOrder: text("redsys_order").notNull().unique(),
  amount: text("amount").notNull(),
  currency: text("currency").notNull(),
  merchantCode: text("merchant_code").notNull(),
  terminal: text("terminal").notNull(),
  status: text("status").notNull().default("pending"),
  responseCode: text("response_code"),
  authorisationCode: text("authorisation_code"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
})

export const csscapitalPayments = pgTable("csscapital_payments", {
  orderId: text("order_id").primaryKey(),
  paymentIds: text("payment_ids").array().notNull(),
  lastStatus: text("last_status").notNull().default("pending"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
})

export const manualTransferSettings = pgTable("manual_transfer_settings", {
  id: text("id").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  enabledUs: boolean("enabled_us").notNull().default(true),
  enabledEu: boolean("enabled_eu").notNull().default(true),
  achEnabled: boolean("ach_enabled").notNull().default(true),
  zelleEnabled: boolean("zelle_enabled").notNull().default(true),
  wireEnabled: boolean("wire_enabled").notNull().default(true),
  paymentLinkEnabled: boolean("payment_link_enabled").notNull().default(true),
  paymentLinkTurn: text("payment_link_turn"),
  checkoutTitle: text("checkout_title"),
  checkoutNotice: text("checkout_notice"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
})

export const manualTransferRequisites = pgTable("manual_transfer_requisites", {
  id: text("id").primaryKey(),
  method: text("method").notNull(), // "ach" | "zelle" | "wire"
  label: text("label").notNull(),
  market: text("market").notNull().default("all"), // "all" | "us" | "eu"
  currency: text("currency").notNull().default("USD"),
  isActive: boolean("is_active").notNull().default(true),
  isDefault: boolean("is_default").notNull().default(false),
  recipientName: text("recipient_name"),
  bankName: text("bank_name"),
  routingNumber: text("routing_number"),
  accountNumber: text("account_number"),
  accountType: text("account_type"),
  swiftBic: text("swift_bic"),
  iban: text("iban"),
  bankAddress: text("bank_address"),
  zelleEmail: text("zelle_email"),
  zellePhone: text("zelle_phone"),
  memoTemplate: text("memo_template"),
  instructions: text("instructions"),
  internalNotes: text("internal_notes"),
  usageCount: integer("usage_count").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
})

export const manualTransferRequests = pgTable("manual_transfer_requests", {
  id: text("id").primaryKey(),
  orderId: text("order_id").notNull(),
  orderNumber: text("order_number").notNull(),
  market: text("market").notNull(),
  lang: text("lang").notNull(),
  userId: text("user_id"),
  customerName: text("customer_name").notNull(),
  customerEmail: text("customer_email").notNull(),
  customerPhone: text("customer_phone"),
  method: text("method").notNull(), // "ach" | "zelle" | "wire"
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull(),
  status: text("status").notNull().default("pending_details"),
  customerNote: text("customer_note"),
  requisiteId: text("requisite_id"),
  requisiteSnapshot: jsonb("requisite_snapshot").$type<ManualRequisiteSnapshot | null>(),
  paymentReference: text("payment_reference"),
  paymentLinkUrl: text("payment_link_url"),
  paymentInstructions: text("payment_instructions"),
  detailsSentAt: timestamp("details_sent_at"),
  detailsSentCount: integer("details_sent_count").notNull().default(0),
  customerReportedPaidAt: timestamp("customer_reported_paid_at"),
  paidAt: timestamp("paid_at"),
  adminNotes: text("admin_notes"),
  history: jsonb("history").$type<ManualTransferHistoryEvent[]>().notNull().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
})

export type PaymentMethodSettingsRow = typeof paymentMethodSettings.$inferSelect
export type ManualTransferSettingsRow = typeof manualTransferSettings.$inferSelect
export type ManualTransferRequisiteRow = typeof manualTransferRequisites.$inferSelect
export type ManualTransferRequestRow = typeof manualTransferRequests.$inferSelect

export type OrderRow = typeof orders.$inferSelect
export type OrderItemRow = typeof orderItems.$inferSelect
export type SavedVehicleRow = typeof savedVehicles.$inferSelect
export type ShipmentEventRow = typeof shipmentEvents.$inferSelect
export type ContactMessageRow = typeof contactMessages.$inferSelect
export type ChatConversationRow = typeof chatConversations.$inferSelect
export type ChatMessageRow = typeof chatMessages.$inferSelect
