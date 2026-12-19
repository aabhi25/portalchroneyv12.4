import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, uuid, numeric, jsonb, customType, integer, index, uniqueIndex, boolean, date, unique } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import type { DesignChoices, DesignImage, DesignStudioSettings, DesignVote } from "./designStudio";

// Custom vector type for pgvector photo fingerprints (768 dimensions, Gemini Embedding 2)
const vector768 = customType<{  data: number[];
  driverData: string;
}>({
  dataType() {
    return 'vector(768)'; // Gemini Embedding 2 with output_dimensionality 768
  },
  toDriver(value: number[]): string {
    return JSON.stringify(value);
  },
  fromDriver(value: string): number[] {
    return JSON.parse(value);
  },
});

// Custom vector type for pgvector embeddings (1536 dimensions for OpenAI text embeddings)
const vector1536 = customType<{  data: number[];
  driverData: string;
}>({
  dataType() {
    return 'vector(1536)'; // OpenAI text-embedding-3-small uses 1536 dimensions
  },
  toDriver(value: number[]): string {
    return JSON.stringify(value);
  },
  fromDriver(value: string): number[] {
    return JSON.parse(value);
  },
});

// Business Accounts table
export const businessAccounts = pgTable("business_accounts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  website: text("website").notNull(), // Mandatory website URL for the business
  description: text("description").default(""),
  openaiApiKey: text("openai_api_key"), // Business-specific OpenAI API key
  elevenlabsApiKey: text("elevenlabs_api_key"), // Business-specific ElevenLabs API key for TTS voices
  jinaApiKey: text("jina_api_key"), // UNUSED: Jina was retired. The column is kept only so the database stays untouched; nothing reads or writes it.
  status: text("status").notNull().default("active"), // 'active' | 'suspended'
  // Archived by the super admin: hidden from every super admin screen until the Archive password unlocks it
  // (server/services/accountArchive.ts). The business itself keeps working.
  archivedAt: timestamp("archived_at"),
  productTier: text("product_tier").notNull().default("chroney"), // 'chroney' | 'jewelry_showcase' | 'jewelry_showcase_chroney'
  shopifyAutoSyncEnabled: text("shopify_auto_sync_enabled").notNull().default("false"), // 'true' | 'false'
  shopifySyncFrequency: numeric("shopify_sync_frequency", { precision: 5, scale: 0 }).default("24"), // Sync frequency in hours (6, 12, 24, 48)
  shopifyLastSyncedAt: timestamp("shopify_last_synced_at"), // When products were last synced from Shopify
  shopifySyncStatus: text("shopify_sync_status").default("idle"), // 'idle' | 'syncing' | 'completed' | 'failed'
  shopifyEnabled: text("shopify_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle for Shopify features (text for consistency with other flags)
  answerCheckingEnabled: text("answer_checking_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle: AI assessment of handwritten answers (pilot, Education › Assessment)
  wooCommerceEnabled: text("woocommerce_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle: products can come from the business's WooCommerce website
  appointmentsEnabled: text("appointments_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle for Appointment features (text for consistency with other flags)
  voiceModeEnabled: text("voice_mode_enabled").notNull().default("true"), // 'true' | 'false' - SuperAdmin toggle for Voice Mode feature (text for consistency with other flags)
  visualSearchEnabled: text("visual_search_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle for Visual Product Search feature (default OFF)
  jewelryShowcaseEnabled: text("jewelry_showcase_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle for Jewelry Showcase feature (default OFF)
  designStudioEnabled: text("design_studio_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle: shoppers design their own jewellery in the website chat (shared/designStudio.ts)
  jewelryDetectionEnabled: text("jewelry_detection_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle for AI Jewelry Detection & Cropping (premium feature, default OFF)
  supportTicketsEnabled: text("support_tickets_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle for Support Tickets feature (default OFF)
  whatsappEnabled: text("whatsapp_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle for WhatsApp AI Agent feature (default OFF)
  instagramEnabled: text("instagram_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle for Instagram AI Agent feature (default OFF)
  facebookEnabled: text("facebook_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle for Facebook AI Agent feature (default OFF)
  chroneyEnabled: text("chroney_enabled").notNull().default("true"), // 'true' | 'false' - SuperAdmin toggle for Chroney Chat feature (default ON)
  k12EducationEnabled: text("k12_education_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle for K12 Education feature (default OFF)
  k12ImageUploadEnabled: text("k12_image_upload_enabled").notNull().default("false"), // 'true' | 'false' - Business user toggle for K12 photo-upload-a-question feature (default OFF)
  k12ContentOnlyMode: text("k12_content_only_mode").notNull().default("false"), // 'true' | 'false' - When ON, AI answers only from uploaded content (FAQs, docs, K12 topics) and refuses to use general knowledge
  k12VerbatimContentMode: text("k12_verbatim_content_mode").notNull().default("false"), // 'true' | 'false' - When ON, AI reproduces source content exactly as written without paraphrasing
  jobPortalEnabled: text("job_portal_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle for Job Portal feature (default OFF)
  demoOrdersEnabled: text("demo_orders_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle for Demo Orders feature (default OFF)
  whatsappMarketingEnabled: text("whatsapp_marketing_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle for WhatsApp Marketing Campaigns feature (default OFF)
  aiCallingEnabled: text("ai_calling_enabled").notNull().default("false"), // 'true' | 'false' - SuperAdmin toggle for AI Calling (phone calls by the AI; default OFF)
  leadsExportEnabled: text("leads_export_enabled").notNull().default("false"), // 'true' | 'false' - Allow viewers of this business account to export all leads
  leadPhoneMaskingEnabled: text("lead_phone_masking_enabled").notNull().default("false"), // 'true' | 'false' - Mask lead phone numbers for viewers of this business account
  leadsTableColumns: jsonb("leads_table_columns"), // Leads table: chosen columns in order (null = default)
  jobImportConfig: jsonb("job_import_config").$type<{
    apiUrl: string;
    authHeader?: string;
    fieldMapping: {
      title: string;
      description?: string;
      requirements?: string;
      location?: string;
      salaryMin?: string;
      salaryMax?: string;
      currency?: string;
      jobType?: string;
      experienceLevel?: string;
      department?: string;
      skills?: string;
      externalId: string;
    };
    lastSyncedAt?: string;
    lastSyncStatus?: 'idle' | 'syncing' | 'completed' | 'failed';
    lastSyncError?: string;
    lastSyncStats?: { created: number; updated: number; skipped: number; errors: number };
  }>(),
  systemMode: text("system_mode").notNull().default("full"), // 'full' | 'essential' - Full = all features, Essential = core pages only
  topscholarApiBaseUrl: text("topscholar_api_base_url"),
  topscholarApiToken: text("topscholar_api_token"),
  // TopScholar client-hosted RAG curriculum mode (scoped to the TopScholar account; default OFF)
  topscholarRagEnabled: text("topscholar_rag_enabled").notNull().default("false"), // 'true' | 'false' - master flag for cp_id-scoped curriculum RAG
  topscholarContentDbUrl: text("topscholar_content_db_url"), // Connection string to the client-hosted content DB. pgvector (postgres://) OR MongoDB Atlas (mongodb+srv://). NULL => use local pgvector stand-in
  topscholarContentDbDisabled: text("topscholar_content_db_disabled").notNull().default("false"), // 'true' | 'false' - when 'true', ignore the saved external content DB URL and fall back to the built-in local pgvector store WITHOUT erasing the saved connection details. Missing/'false' => external DB active (back-compat).
  topscholarContentDbName: text("topscholar_content_db_name"), // MongoDB Atlas database name (only used when content DB URL is a mongodb connection string)
  topscholarContentDbIndex: text("topscholar_content_db_index"), // MongoDB Atlas Vector Search index name (only used for mongodb)
  topscholarContentDbCollection: text("topscholar_content_db_collection"), // MongoDB Atlas collection name for curriculum embeddings (only used for mongodb). NULL => default 'topscholar_embeddings'
  topscholarCmsBaseUrl: text("topscholar_cms_base_url"), // DEPRECATED (unused): legacy content-by-cp-id CMS path, superseded by the Content Bundle API (topscholarApiBaseUrl). Kept for expand-only schema compat; no code reads it.
  topscholarCmsToken: text("topscholar_cms_token"), // DEPRECATED (unused): legacy CMS auth token paired with topscholarCmsBaseUrl. Kept for expand-only schema compat; no code reads it.
  topscholarTokenSecret: text("topscholar_token_secret"), // HMAC secret to verify signed launch tokens from TopScholar
  topscholarUatPlainCpId: text("topscholar_uat_plain_cp_id").notNull().default("false"), // 'true' | 'false' - UAT only: accept an unsigned cp_id query param
  topscholarRequireSignedToken: text("topscholar_require_signed_token").notNull().default("false"), // 'true' | 'false' - secure mode: trust ONLY signed launch tokens; ignore plain scope/cp_id attributes and refuse unsigned launches
  // TopScholar doubt-sync: base URL for the client's conversation-sync + doubt-close APIs.
  // All messages exchanged in a session are mirrored here; configurable so dev/prod can differ.
  topscholarDoubtSyncBaseUrl: text("topscholar_doubt_sync_base_url"),
  // TopScholar doubt-resolution prompt: how long (in seconds) a doubt-scoped session
  // stays idle after the AI answers before the widget asks "Did this resolve your doubt?".
  // Nullable/expand-only; null falls back to DEFAULT_DOUBT_RESOLUTION_COOLDOWN_SECONDS.
  topscholarDoubtResolutionCooldownSeconds: integer("topscholar_doubt_resolution_cooldown_seconds"),
  // LMS embedding API (server-to-server, CP-ID-only refresh). Only a SHA-256 hash of
  // the key is stored; the plaintext key is shown to the admin once when generated.
  topscholarEmbedApiKeyHash: text("topscholar_embed_api_key_hash"),
  topscholarEmbedApiKeyLast4: text("topscholar_embed_api_key_last4"),
  topscholarEmbedApiKeyCreatedAt: timestamp("topscholar_embed_api_key_created_at"),
  topscholarEmbedApiKeyLastUsedAt: timestamp("topscholar_embed_api_key_last_used_at"),
  // Content Bundle API (plan-and-promo service) — extraction source. Driven by Plan IDs.
  topscholarAutoSyncEnabled: text("topscholar_auto_sync_enabled").notNull().default("false"), // 'true' | 'false' - run the scheduled plan-ID auto-sync
  topscholarSyncMode: text("topscholar_sync_mode").notNull().default("full"), // 'sample' | 'full' - mode used by Sync now / auto-sync
  topscholarSyncIntervalMinutes: integer("topscholar_sync_interval_minutes").notNull().default(1440), // auto-sync cadence in minutes (default daily)
  topscholarLastAutoSyncAt: timestamp("topscholar_last_auto_sync_at"), // last time the scheduled auto-sync ran for this account
  questionBankEnabled: text("question_bank_enabled").notNull().default("true"), // 'true' | 'false' - SuperAdmin toggle for Question Bank feature (text for consistency with other flags)
  autoResolutionEnabled: text("auto_resolution_enabled").notNull().default("true"), // 'true' | 'false' - Enable/disable autonomous support ticket resolution
  autoResolutionConfidence: numeric("auto_resolution_confidence", { precision: 3, scale: 0 }).default("75"), // 60-90% confidence threshold for auto-resolution
  escalationSensitivity: text("escalation_sensitivity").notNull().default("medium"), // 'low' | 'medium' | 'high' - How quickly to escalate to human
  humanOnlyCategories: text("human_only_categories").default(""), // Comma-separated categories that always go to human (e.g. "billing,refunds")
  // Nudge settings
  inactivityNudgeEnabled: text("inactivity_nudge_enabled").notNull().default("true"), // 'true' | 'false' - Show nudge if visitor is inactive during conversation
  inactivityNudgeDelay: numeric("inactivity_nudge_delay", { precision: 5, scale: 0 }).default("45"), // Delay in seconds before showing inactivity nudge
  inactivityNudgeMessage: text("inactivity_nudge_message").default("Still there? Let me know if you need any help!"), // Message to show for inactivity nudge
  proactiveNudgeEnabled: text("proactive_nudge_enabled").notNull().default("true"), // 'true' | 'false' - Show nudge to visitors who haven't started chatting
  proactiveNudgeDelay: numeric("proactive_nudge_delay", { precision: 5, scale: 0 }).default("15"), // Delay in seconds before showing proactive nudge
  proactiveNudgeMessage: text("proactive_nudge_message").default("Need help finding something? I'm here to assist!"), // Message to show for proactive nudge
  // AI Product Processing settings
  aiProductProcessingEnabled: text("ai_product_processing_enabled").notNull().default("false"), // 'true' | 'false' - Enable AI processing (embeddings, jewelry detection) for manually uploaded products (default OFF)
  // Vista Studio AI Model settings
  vistaImageProvider: text("vista_image_provider").notNull().default("openai"), // 'openai' | 'google' - Which AI provider to use for Vista Studio image generation
  googleNanoBananaApiKey: text("google_nano_banana_api_key"), // Encrypted Google Nano Banana Pro API key (for gemini-3-pro-image-preview)
  geminiApiKey: text("gemini_api_key"), // Encrypted Google AI Studio key for photo search (Gemini Embedding 2); empty = platform key
  // UNUSED since Google Vision Warehouse and Google Product Search were removed (photo search is Gemini-only).
  // These columns (model choice, Vision Warehouse, Product Search, their sync state) are kept only so the database stays untouched.
  visualSearchModel: text("visual_search_model").notNull().default("google_product_search"), // 'google_vision_warehouse' | 'google_product_search' - Which model to use for visual product search
  googleVisionWarehouseCorpusId: text("google_vision_warehouse_corpus_id"), // Google Vision Warehouse corpus ID for this business
  googleVisionWarehouseIndexId: text("google_vision_warehouse_index_id"), // Google Vision Warehouse index ID
  googleVisionWarehouseEndpointId: text("google_vision_warehouse_endpoint_id"), // Google Vision Warehouse deployed endpoint ID
  googleVisionWarehouseCredentials: text("google_vision_warehouse_credentials"), // Encrypted Google Vision Warehouse service account credentials JSON
  googleVisionWarehouseProjectNumber: text("google_vision_warehouse_project_number"), // Google Cloud project NUMBER (numeric, e.g., 1059444719642) - required for Vision Warehouse API
  // Google Vision Product Search settings (cost-effective alternative to Vision Warehouse)
  googleProductSearchProductSetId: text("google_product_search_product_set_id"), // Product Set ID for this business
  googleProductSearchLocation: text("google_product_search_location").default("us-east1"), // Location for Product Search (us-east1, us-west1, europe-west1, asia-east1)
  googleProductSearchCredentials: text("google_product_search_credentials"), // Encrypted Google Cloud service account credentials JSON
  googleProductSearchProjectId: text("google_product_search_project_id"), // Google Cloud project ID for Product Search
  // Product Search sync status
  productSearchSyncPhase: text("product_search_sync_phase").default("idle"), // 'idle' | 'syncing' | 'indexing' | 'completed' | 'failed'
  productSearchSyncProgress: numeric("product_search_sync_progress", { precision: 10, scale: 0 }).default("0"),
  productSearchSyncTotal: numeric("product_search_sync_total", { precision: 10, scale: 0 }).default("0"),
  productSearchSyncError: text("product_search_sync_error"),
  productSearchLastSyncedAt: timestamp("product_search_last_synced_at"),
  // Vision Warehouse sync status (persists across page refreshes)
  visionWarehouseSyncPhase: text("vision_warehouse_sync_phase").default("idle"), // 'idle' | 'uploading' | 'analyzing' | 'indexing' | 'completed' | 'failed'
  visionWarehouseSyncProgress: numeric("vision_warehouse_sync_progress", { precision: 10, scale: 0 }).default("0"), // Current progress count
  visionWarehouseSyncTotal: numeric("vision_warehouse_sync_total", { precision: 10, scale: 0 }).default("0"), // Total items to process
  visionWarehouseSyncSuccessCount: numeric("vision_warehouse_sync_success_count", { precision: 10, scale: 0 }).default("0"), // Successful uploads
  visionWarehouseSyncFailedCount: numeric("vision_warehouse_sync_failed_count", { precision: 10, scale: 0 }).default("0"), // Failed uploads
  visionWarehouseSyncError: text("vision_warehouse_sync_error"), // Error message if sync failed
  visionWarehouseSyncStartedAt: timestamp("vision_warehouse_sync_started_at"), // When current sync started
  visionWarehouseSyncAnalyzeOpName: text("vision_warehouse_sync_analyze_op_name"), // Current analyze operation name (for cancellation)
  visionWarehouseSyncIndexOpName: text("vision_warehouse_sync_index_op_name"), // Current index operation name (for cancellation)
  visionWarehouseSyncIndexOpType: text("vision_warehouse_sync_index_op_type"), // Type of index operation: create_index, create_endpoint, deploy_index, update_index
  // The reseller agency this account belongs to (null = our direct customer). See shared/agency.ts.
  agencyId: varchar("agency_id").references((): any => agencies.id, { onDelete: "set null" }),
  agencyPackageId: varchar("agency_package_id").references((): any => agencyPackages.id, { onDelete: "set null" }), // the agency package applied, if any
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("business_accounts_agency_idx").on(table.agencyId),
]);

// Agencies (resellers): a digital marketing agency with its own logins above its client accounts.
// A super admin configures per agency what it may resell and do, its AI cap, our price and its brand
// (shared/agency.ts has the catalogues and defaults). Direct customers have no agency.
export const agencies = pgTable("agencies", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  status: text("status").notNull().default("active"), // 'active' | 'suspended' (suspended: agency logins refused)
  maxAccounts: integer("max_accounts"), // null = no limit
  allowedFeatures: jsonb("allowed_features").$type<string[]>().notNull().default(sql`'[]'::jsonb`), // AgencyFeatureKey[]
  permissions: jsonb("permissions").$type<Record<string, boolean>>().notNull().default(sql`'{}'::jsonb`), // AgencyPermissions (missing = default)
  // Total monthly AI spend of all the agency's clients (USD, IST calendar month). null = no cap.
  monthlyAiCapUsd: numeric("monthly_ai_cap_usd", { precision: 12, scale: 2 }),
  aiCapAction: text("ai_cap_action").notNull().default("block"), // 'warn' | 'block'
  aiCapWarnAtPercent: integer("ai_cap_warn_at_percent").notNull().default(80),
  aiCapWarnNotifiedMonth: text("ai_cap_warn_notified_month"), // IST "YYYY-MM" the warning was last recorded
  aiCapLimitNotifiedMonth: text("ai_cap_limit_notified_month"),
  // Monthly AI limit given to each new client account (USD); null = none.
  defaultClientLimitUsd: numeric("default_client_limit_usd", { precision: 12, scale: 2 }),
  billing: jsonb("billing").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`), // AgencyBilling
  branding: jsonb("branding").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`), // AgencyBranding
  notes: text("notes"),
  // The agency's own web address for its portal and widget (e.g. "app.agency.com"); null = none.
  customDomain: text("custom_domain").unique(),
  domainStatus: text("domain_status").notNull().default("none"), // 'none' | 'pending' | 'verified' (DNS points to us)
  domainCheckedAt: timestamp("domain_checked_at"),
  domainVerifiedAt: timestamp("domain_verified_at"),
  domainCheckMessage: text("domain_check_message"), // last check's result in plain words
  // Logo as a data: URL (PNG/JPEG/WebP/SVG, small), served by /api/brand/logo/:agencyId.
  logoData: text("logo_data"),
  logoUpdatedAt: timestamp("logo_updated_at"),
  // Most logins per client account (the main login included); null = no limit. A package can set its own.
  maxLoginsPerClient: integer("max_logins_per_client"),
  // Prepaid AI credits (agency currency): AI use since credits_started_at is taken from the top-ups;
  // at zero every client's AI pauses. See shared/agency.ts creditUsage().
  creditsEnabled: boolean("credits_enabled").notNull().default(false),
  creditsStartedAt: timestamp("credits_started_at"),
  creditLowThreshold: numeric("credit_low_threshold", { precision: 12, scale: 2 }),
  // Branded email: { provider, apiKeyEnc, apiKeyLast4, fromEmail, fromName, replyTo, welcomeByDefault }.
  emailSettings: jsonb("email_settings").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Agency logins. A user belongs to one agency; the owner can add staff (when the agency may).
export const agencyAdmins = pgTable("agency_admins", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  agencyId: varchar("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }).unique(),
  role: text("role").notNull().default("staff"), // 'owner' | 'staff'
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("agency_admins_agency_idx").on(table.agencyId),
]);

// Packages an agency sells its clients (e.g. "Starter", "Pro"): features, AI limit, logins, its price.
export const agencyPackages = pgTable("agency_packages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  agencyId: varchar("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  features: jsonb("features").$type<string[]>().notNull().default(sql`'[]'::jsonb`), // AgencyFeatureKey[]
  monthlyLimitUsd: numeric("monthly_limit_usd", { precision: 12, scale: 2 }), // null = no AI limit
  maxLogins: integer("max_logins"), // null = the agency's default
  price: numeric("price", { precision: 12, scale: 2 }), // what the agency charges its client per month (for its own reference)
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("agency_packages_agency_idx").on(table.agencyId),
]);

// Prepaid credit top-ups and corrections for an agency (agency currency; negative = correction).
export const agencyCreditEntries = pgTable("agency_credit_entries", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  agencyId: varchar("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  note: text("note"),
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("agency_credit_entries_agency_idx").on(table.agencyId),
]);

export type AgencyPackage = typeof agencyPackages.$inferSelect;
export type AgencyCreditEntry = typeof agencyCreditEntries.$inferSelect;
export type Agency = typeof agencies.$inferSelect;
export type AgencyAdmin = typeof agencyAdmins.$inferSelect;

// Invoices we raise (super admin › Billing). See shared/invoice.ts for the settings shapes and sums.
// Our own company details ("Billed by"); there can be more than one (e.g. AI Chroney and Knightlabs).
export const invoiceSellers = pgTable("invoice_sellers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  label: text("label").notNull(), // name in the picker, e.g. "Knightlabs AI LLP"
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}), // InvoiceSellerSettings
  logoData: text("logo_data"), // data: URL (PNG/JPEG/WebP/SVG, small)
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// The billing list: who we bill, how often and from when, with the lines to start each invoice from.
export const billingCustomers = pgTable("billing_customers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").references(() => businessAccounts.id, { onDelete: "set null" }), // null = not a Chroney account
  sellerId: varchar("seller_id").references(() => invoiceSellers.id, { onDelete: "set null" }),
  code: text("code").notNull().default(""), // short code for invoice numbers, e.g. "J"
  billedTo: jsonb("billed_to").$type<Record<string, unknown>>().notNull().default({}), // InvoiceParty
  cycle: text("cycle").notNull().default("monthly"), // BillingCycle
  startDate: date("start_date").notNull(), // first day of the first billing period
  timing: text("timing").notNull().default("after"), // 'after' (bill once the period ends) | 'before' (in advance)
  raiseAfterDays: integer("raise_after_days").notNull().default(1),
  dueDays: integer("due_days"), // null = the seller's default
  currency: text("currency"), // null = the seller's default
  lines: jsonb("lines").$type<Record<string, unknown>[]>().notNull().default([]), // InvoiceLine[] to start from
  notes: text("notes"), // null = the seller's default
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("billing_customers_account_idx").on(table.businessAccountId),
]);

// One invoice, with its own copy of the seller and customer details (later edits never change it).
export const invoices = pgTable("invoices", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  number: text("number").notNull(),
  status: text("status").notNull().default("draft"), // InvoiceStatus
  sellerId: varchar("seller_id").references(() => invoiceSellers.id, { onDelete: "set null" }),
  customerId: varchar("customer_id").references(() => billingCustomers.id, { onDelete: "set null" }),
  businessAccountId: varchar("business_account_id").references(() => businessAccounts.id, { onDelete: "set null" }),
  invoiceDate: date("invoice_date").notNull(),
  dueDate: date("due_date"),
  periodStart: date("period_start"),
  periodEnd: date("period_end"),
  currency: text("currency").notNull().default("INR"),
  seller: jsonb("seller").$type<Record<string, unknown>>().notNull().default({}), // { party, bank, logoData }
  billedTo: jsonb("billed_to").$type<Record<string, unknown>>().notNull().default({}), // InvoiceParty
  placeOfSupply: text("place_of_supply").notNull().default(""),
  countryOfSupply: text("country_of_supply").notNull().default("India"),
  lines: jsonb("lines").$type<Record<string, unknown>[]>().notNull().default([]), // InvoiceLine[]
  options: jsonb("options").$type<Record<string, unknown>>().notNull().default({}), // InvoiceOptions
  notes: text("notes").notNull().default(""),
  terms: text("terms").notNull().default(""),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull().default("0"), // before tax
  tax: numeric("tax", { precision: 14, scale: 2 }).notNull().default("0"),
  total: numeric("total", { precision: 14, scale: 2 }).notNull().default("0"),
  paidAt: timestamp("paid_at"),
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("invoices_customer_idx").on(table.customerId),
  index("invoices_date_idx").on(table.invoiceDate),
]);

export type InvoiceSeller = typeof invoiceSellers.$inferSelect;
export type BillingCustomer = typeof billingCustomers.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;

// Users table with roles and business account association.
// A business account has one main login (account_role 'owner') and may have more ('member').
export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  tempPassword: text("temp_password"), // Temporary password for viewing/copying
  tempPasswordExpiry: timestamp("temp_password_expiry"), // When temp password expires
  mustChangePassword: text("must_change_password").notNull().default("false"), // 'true' | 'false' - Force password change on next login
  role: text("role").notNull(), // 'super_admin' | 'business_user' | 'account_group_admin' | 'agency_admin'
  businessAccountId: varchar("business_account_id").references(() => businessAccounts.id, { onDelete: "cascade" }), // null for super admins, group and agency logins
  accountRole: text("account_role").notNull().default("owner"), // business logins: 'owner' (the main login) | 'member' (extra login, same access)
  lastLoginAt: timestamp("last_login_at"),
  disabledAt: timestamp("disabled_at"), // set = login switched off (can't log in, sessions refused); null = active
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("users_business_account_idx").on(table.businessAccountId),
]);

// Sessions table for authentication
export const sessions = pgTable("sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sessionToken: text("session_token").notNull().unique(),
  activeBusinessAccountId: varchar("active_business_account_id").references(() => businessAccounts.id, { onDelete: "set null" }),
  archiveUnlockedUntil: timestamp("archive_unlocked_until"), // super admin: Archived accounts unlocked until then (null = locked)
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Append-only security audit trail. Secrets, session tokens, and lead contents
// must never be stored in metadata.
// Data retention ("auto-delete"): a super admin can make a group or a single
// account keep leads and conversations only temporarily. An account row
// overrides its groups' rows; with neither, retention is off.
export const dataRetentionPolicies = pgTable("data_retention_policies", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  scopeType: text("scope_type").notNull(), // 'group' | 'account'
  scopeId: varchar("scope_id").notNull(), // account_groups.id or business_accounts.id
  mode: text("mode").notNull().default("off"), // 'off' | 'dry_run' | 'live'
  deleteSyncedAfterMinutes: integer("delete_synced_after_minutes").notNull().default(1440), // after the last successful CRM sync
  deleteUnsyncedAfterMinutes: integer("delete_unsynced_after_minutes"), // null = keep leads that never sync
  deleteIdleChatsAfterMinutes: integer("delete_idle_chats_after_minutes").default(1440), // chats with no lead; null = keep
  keepAnonymousCounts: boolean("keep_anonymous_counts").notNull().default(true), // count deleted records in dashboards
  maskContactsAfterSync: boolean("mask_contacts_after_sync").notNull().default(false), // hide phones/emails once synced (separate from deleting)
  hideContactsFromView: boolean("hide_contacts_from_view").notNull().default(false), // show phones/emails hidden in the portal from capture; real values kept for CRM sync and calls
  updatedBy: varchar("updated_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("data_retention_policies_scope_idx").on(table.scopeType, table.scopeId),
]);

// One row per deleted lead / conversation: proof of deletion plus the anonymous
// facts dashboards need. Never holds names, phones, emails or message text.
export const dataPurgeLog = pgTable("data_purge_log", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull(),
  recordType: text("record_type").notNull(), // 'lead' | 'conversation'
  recordId: varchar("record_id").notNull(),
  capturedAt: timestamp("captured_at"), // when the lead/conversation was created
  purgedAt: timestamp("purged_at").notNull().defaultNow(),
  reason: text("reason").notNull(), // 'synced_retention' | 'unsynced_retention' | 'idle_chat' | 'with_lead'
  synced: boolean("synced").notNull().default(false),
  syncedAt: timestamp("synced_at"),
  crmLeadId: text("crm_lead_id"), // LeadSquared / Salesforce ID, to trace the record in the client's CRM
  // The lead's own LeadSquared status when it was deleted ('synced', 'failed', 'waiting', …), so
  // Insights can say why a deleted lead was or wasn't sent. Null on rows written before 0075.
  lsqStatus: text("lsq_status"),
  source: text("source"), // leads: 'form' | 'journey' | 'chat'; conversations: 'journey' | 'form' | 'chat'
  isDiscount: boolean("is_discount").notNull().default(false),
  isPaid: boolean("is_paid").notNull().default(false), // lead came from a URL with utm_ params
  countInAnalytics: boolean("count_in_analytics").notNull().default(true),
}, (table) => [
  index("data_purge_log_account_captured_idx").on(table.businessAccountId, table.recordType, table.capturedAt),
  index("data_purge_log_account_purged_idx").on(table.businessAccountId, table.purgedAt),
]);

// Latest purge-worker result per account (also holds dry-run counts).
export const dataRetentionAccountStatus = pgTable("data_retention_account_status", {
  businessAccountId: varchar("business_account_id").primaryKey(),
  mode: text("mode").notNull(),
  lastRunAt: timestamp("last_run_at").notNull(),
  dueLeads: integer("due_leads").notNull().default(0),
  dueConversations: integer("due_conversations").notNull().default(0),
  lastPurgedLeads: integer("last_purged_leads").notNull().default(0),
  lastPurgedConversations: integer("last_purged_conversations").notNull().default(0),
  lastError: text("last_error"),
});

export type DataRetentionPolicy = typeof dataRetentionPolicies.$inferSelect;
export type DataPurgeLogEntry = typeof dataPurgeLog.$inferSelect;

export const auditEvents = pgTable("audit_events", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  occurredAt: timestamp("occurred_at").notNull().defaultNow(),
  // Snapshot identifiers intentionally have no foreign keys: deleting a user or
  // account must not mutate historical audit rows.
  actorUserId: varchar("actor_user_id"),
  actorUsername: text("actor_username"),
  actorRole: text("actor_role"),
  businessAccountId: varchar("business_account_id"),
  sessionFingerprint: text("session_fingerprint"),
  action: text("action").notNull(),
  resourceType: text("resource_type"),
  resourceId: text("resource_id"),
  outcome: text("outcome").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  requestId: text("request_id"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
}, (table) => ({
  occurredAtIdx: index("audit_events_occurred_at_idx").on(table.occurredAt),
  actorIdx: index("audit_events_actor_user_id_idx").on(table.actorUserId),
  accountIdx: index("audit_events_business_account_id_idx").on(table.businessAccountId),
  actionIdx: index("audit_events_action_idx").on(table.action),
  requestIdx: index("audit_events_request_id_idx").on(table.requestId),
  oneExportTerminalEventIdx: uniqueIndex("audit_events_one_export_terminal_event_idx")
    .on(table.resourceId)
    .where(sql`${table.action} IN ('leads.export.file_generated', 'leads.export.file_failed')`),
}));

// Phone OTP challenges — opt-in mobile-number verification for widget chats.
// Scoped per (businessAccountId, conversationId, phoneE164). Stores HMAC-hashed
// codes only (never plaintext). One row per send-event; latest row is canonical
// for state derivation (active code, attempts, resends, lockout).
export const phoneOtpChallenges = pgTable("phone_otp_challenges", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  conversationId: varchar("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  // Telemetry fields (nullable, expand-only — see Task #14 spec)
  leadId: varchar("lead_id"), // FK-soft (no constraint) to leads.id; nullable since lead may not exist yet
  channelOrigin: text("channel_origin"), // 'widget' | 'whatsapp' | 'instagram' | 'facebook' | 'other'
  providerMessageId: text("provider_message_id"), // ID returned by SMS provider for last send
  failureReason: text("failure_reason"), // e.g. 'wrong_code', 'expired', 'send_failed'
  invalidatedAt: timestamp("invalidated_at"), // set when this challenge is force-invalidated
  // Delivery channel for this OTP send (Task #3). 'sms' | 'whatsapp'. Nullable
  // for backward compatibility — legacy rows pre-dating WhatsApp OTP are SMS.
  deliveryChannel: text("delivery_channel"),
  phoneE164: text("phone_e164").notNull(),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  resendCount: integer("resend_count").notNull().default(0),
  lastSentAt: timestamp("last_sent_at").notNull().defaultNow(),
  expiresAt: timestamp("expires_at").notNull(),
  verifiedAt: timestamp("verified_at"),
  lockedUntil: timestamp("locked_until"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  convIdx: index("otp_challenges_business_conv_idx").on(table.businessAccountId, table.conversationId, table.createdAt),
  phoneIdx: index("otp_challenges_business_phone_idx").on(table.businessAccountId, table.phoneE164, table.createdAt),
}));

// Password reset tokens table
export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const conversations = pgTable("conversations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").references(() => businessAccounts.id, { onDelete: "cascade" }),
  title: text("title").notNull().default("New Chat"),
  visitorCity: text("visitor_city"),
  visitorToken: text("visitor_token"), // Token to identify the visitor for conversation history filtering
  isInternalTest: text("is_internal_test").notNull().default("false"), // 'true' | 'false' - Conversations started by business users testing their own chatbot
  category: text("category"), // AI-detected conversation topic (dynamic, business-context-aware)
  subcategory: text("subcategory"), // AI-detected specific subtopic within the category
  categoryConfidence: numeric("category_confidence", { precision: 5, scale: 2 }), // AI confidence score 0-100
  relevance: text("relevance"), // AI-determined: 'relevant' or 'irrelevant' to the business
  summary: text("summary"),
  topicKeywords: text("topic_keywords"),
  // Task #8: timestamp of when `summary`/`topicKeywords` were last generated.
  // NULL = never summarized. The idle/close summary sweep treats a conversation
  // as having a stale summary when `summarized_at` is NULL or older than
  // `updated_at` (i.e. new messages arrived since the last summary). Nullable +
  // no default to honor the expand-only schema rule.
  summarizedAt: timestamp("summarized_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  closedAt: timestamp("closed_at"),
  // Task #18: when true, this conversation is pending OTP verification and
  // must NOT be counted in analytics. A background sweep hard-deletes rows
  // that never get verified. Cleared on successful OTP verify.
  awaitingVerification: boolean("awaiting_verification").notNull().default(false),
  // TopScholar curriculum handoff: cp_id binds this conversation to one board+medium+grade content package;
  // studentId/studentName come from the signed launch token for personalization and the students view.
  topscholarCpId: text("topscholar_cp_id"),
  studentId: text("student_id"),
  studentName: text("student_name"),
  // TopScholar subject-scoped sessions (Task #14): the curriculum subject this
  // conversation is bound to. One conversation per (visitor/student + subject),
  // resumable for 24h from creation, independent of chapter. NULL for every
  // non-curriculum chat (expand-only: nullable, no default). Chapter is
  // intentionally NOT stored here — switching chapters keeps the same thread.
  subject: text("subject"),
  // Coarse learner sentiment for TopScholar analytics, AI-derived best-effort and
  // backfilled by a batch enrichment job: 'positive' | 'neutral' | 'confused'.
  // NULL means not yet classified (shown as "unlabeled" in analytics).
  sentiment: text("sentiment"),
  // CAPTCHA verification outcome for the mobile-number gate (reCAPTCHA v2),
  // mutually exclusive with the OTP gate. 'verified' | 'unverified'.
  // NULL means CAPTCHA was never required/attempted for this conversation.
  captchaStatus: text("captcha_status"),
  // Conversion tracking (Google Ads): one-time dedupe marker. Set true the
  // first time a mobile number is captured/confirmed for this conversation so
  // the hidden conversion-page iframe fires exactly once (no double counting on
  // reconnect, re-render, or repeated messages). The actual URL load happens in
  // the visitor's browser — the server only flips this flag.
  conversionFired: boolean("conversion_fired").notNull().default(false),
  // TopScholar doubt-sync integration: doubtId from the signed launch token.
  // Each AI chat session is tied to one doubt on the client platform; all
  // messages are mirrored to their conversation sync API and the doubt is
  // closed when the session ends. Nullable + no default (expand-only).
  topscholarDoubtId: text("topscholar_doubt_id"),
  // StudentPlanMappingId from the signed token — stored for reference / future use.
  topscholarStudentPlanMappingId: text("topscholar_student_plan_mapping_id"),
  // PlanId from the signed token — stored for reference / plan-level reporting.
  topscholarPlanId: text("topscholar_plan_id"),
  // TopScholar retry-once escalation flow (expand-only, nullable, TopScholar-only):
  // NULL = no retry ever offered; 'attempted' = student said "not resolved" once and
  // the bot delivered its one clarify/simplify retry; 'resolved' = student confirmed
  // resolved AFTER the retry (retry success); 'escalated' = still unresolved after
  // the retry → ticket + client escalation email fired (retry failure).
  doubtRetryStatus: text("doubt_retry_status"),
  // Website-chat Smart Lead Training: per-conversation contact-collection state
  // (per field: how often it was asked, refusals, the user message it was last asked at,
  // keyword/intent "pending" flags; plus the WhatsApp-same-as-mobile answer).
  // Shape: LeadCaptureState in server/services/leadCapture/state.ts. NULL = nothing asked yet.
  leadCaptureState: jsonb("lead_capture_state"),
}, (table) => ({
  businessCreatedIdx: index("conversations_business_created_idx").on(table.businessAccountId, table.createdAt),
  businessCategoryIdx: index("conversations_business_category_idx").on(table.businessAccountId, table.category),
  awaitingVerificationIdx: index("conversations_awaiting_verification_idx").on(table.awaitingVerification, table.updatedAt),
  // Task #8: supports the idle/close summary sweep, which scans by recency
  // (updatedAt) and compares against summarizedAt to find stale summaries.
  summarizedSweepIdx: index("conversations_summarized_sweep_idx").on(table.updatedAt, table.summarizedAt),
  businessStudentIdx: index("conversations_business_student_idx").on(table.businessAccountId, table.studentId),
}));

// TopScholar voice-mode connection intervals. These are intentionally separate
// from conversations: one resumable chat conversation can have multiple voice
// WebSocket connections, while analytics needs the duration of each connection.
export const topscholarVoiceSessions = pgTable("topscholar_voice_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  // Kept as an identifier rather than a cascading FK because an empty voice-only
  // conversation may be deleted during cleanup while its usage interval remains
  // valid analytics data.
  conversationId: varchar("conversation_id").notNull(),
  studentId: text("student_id"),
  cpIds: jsonb("cp_ids").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  board: text("board"),
  medium: text("medium"),
  grade: text("grade"),
  subject: text("subject"),
  chapter: text("chapter"),
  isInternalTest: boolean("is_internal_test").notNull().default(false),
  connectedAt: timestamp("connected_at").notNull().defaultNow(),
  disconnectedAt: timestamp("disconnected_at"),
  disconnectReason: text("disconnect_reason"),
}, (table) => ({
  accountConnectedIdx: index("topscholar_voice_sessions_account_connected_idx").on(table.businessAccountId, table.connectedAt),
  accountStudentIdx: index("topscholar_voice_sessions_account_student_idx").on(table.businessAccountId, table.studentId),
  openConversationUnique: uniqueIndex("topscholar_voice_sessions_open_conversation_unique")
    .on(table.conversationId)
    .where(sql`${table.disconnectedAt} is null`),
}));

export const messages = pgTable("messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  conversationId: varchar("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  role: text("role").notNull(), // 'user' or 'assistant'
  content: text("content").notNull(),
  imageUrl: text("image_url"), // Optional - URL to uploaded image for visual product search
  metadata: text("metadata"), // JSON string storing product IDs and other metadata: { productIds?: string[] }
  interactionSource: text("interaction_source").notNull().default("chat"), // 'chat' | 'form' | 'journey' - which interaction type generated this message
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  conversationCreatedIdx: index("messages_conversation_created_idx").on(table.conversationId, table.createdAt),
}));

// Uploaded images for visual search tracking
export const uploadedImages = pgTable("uploaded_images", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  imageUrl: text("image_url").notNull(), // Full URL to the image (R2 or local)
  processedImageUrl: text("processed_image_url"), // DEPRECATED: Single processed image URL (kept for backwards compatibility)
  processedImages: text("processed_images"), // JSON array of processed images: [{label: string, dataUrl: string}]
  r2Key: text("r2_key"), // R2 storage key for deletion (null if local)
  originalFilename: text("original_filename"), // Original filename from upload
  fileSize: integer("file_size"), // File size in bytes
  source: text("source").notNull().default("visual_search"), // 'visual_search' | 'chat' | 'other'
  matchedProducts: text("matched_products"), // JSON array of matched products with similarity scores
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const products = pgTable("products", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull(),
  price: numeric("price", { precision: 10, scale: 2 }),
  imageUrl: text("image_url"),
  croppedJewelryUrl: text("cropped_jewelry_url"), // AI-cropped image focusing only on the jewelry (no mannequin/background)
  detectedJewelryType: text("detected_jewelry_type"), // AI-detected jewelry type (necklace, earring, bangle, etc.)
  source: text("source").notNull().default("manual"), // 'manual' | 'shopify'
  shopifyProductId: text("shopify_product_id"), // Original Shopify product ID
  shopifyLastSyncedAt: timestamp("shopify_last_synced_at"), // When last synced from Shopify
  isEditable: text("is_editable").notNull().default("true"), // 'true' | 'false' - Whether user can edit this product
  // Products read from the business's own website (source 'woocommerce'), see server/services/wooCommerceSync.ts
  externalId: text("external_id"), // The product's id on the website
  productUrl: text("product_url"), // The product's page on the website
  stockStatus: text("stock_status"), // 'in_stock' | 'out_of_stock' | 'on_backorder'; null = not tracked (manual products)
  regularPrice: numeric("regular_price", { precision: 10, scale: 2 }), // Price before a sale, only while on sale
  sku: text("sku"),
  externalSyncedAt: timestamp("external_synced_at"), // When the website last sent this product
  // WhatsApp / Instagram / Facebook only take JPEG or PNG photos (WhatsApp up to 5 MB). Website photos in other
  // formats (e.g. WebP) get a JPEG copy in our storage, made during the sync (server/services/messagingImages.ts).
  messagingImageUrl: text("messaging_image_url"), // the photo to send on those channels; null = use image_url
  messagingImageFor: text("messaging_image_for"), // the image_url that was last checked (re-checked when the photo changes)
  visualDescription: text("visual_description"), // AI-generated visual description of product image
  imageEmbedding: vector768("image_embedding"), // Gemini photo fingerprint (768 dimensions) - stores CROPPED jewelry fingerprint when jewelry detection is enabled
  fullImageEmbedding: vector768("full_image_embedding"), // Vector embedding of the FULL original product image (uncropped) for exact match detection
  imageHash: text("image_hash"), // Perceptual hash (pHash) for exact image matching - 16 char hex string
  // UNUSED: Vision Warehouse / Product Search sync columns, kept so the database stays untouched.
  visionWarehouseAssetId: text("vision_warehouse_asset_id"), // Google Vision Warehouse asset ID for visual search
  visionWarehouseSyncedAt: timestamp("vision_warehouse_synced_at"), // When last synced to Vision Warehouse
  productSearchProductId: text("product_search_product_id"), // Google Product Search product ID (format: projects/{project}/locations/{location}/products/{product_id})
  productSearchSyncedAt: timestamp("product_search_synced_at"), // When last synced to Product Search
  textEmbedding: vector1536("text_embedding"), // Vector embedding for semantic product search using OpenAI text-embedding-3-small (1536 dimensions) - generated from title + description
  textEmbeddingGeneratedAt: timestamp("text_embedding_generated_at"), // When text embedding was last generated
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessUpdatedIdx: index("products_business_updated_idx").on(table.businessAccountId, table.updatedAt),
  businessExternalIdx: uniqueIndex("products_business_source_external_idx").on(table.businessAccountId, table.source, table.externalId),
}));

// Product Jewelry Embeddings - Store multiple jewelry item embeddings per product
// When a product image contains multiple jewelry items (necklace + earrings + bangles),
// each item gets its own embedding for better visual search matching
export const productJewelryEmbeddings = pgTable("product_jewelry_embeddings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  productId: varchar("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  
  // Jewelry item details
  jewelryType: text("jewelry_type").notNull(), // 'necklace' | 'earring-pair' | 'bangle' | 'ring' | 'pendant' | etc.
  confidence: numeric("confidence", { precision: 5, scale: 4 }), // Detection confidence (0-1)
  
  // Cropped image data
  croppedImageUrl: text("cropped_image_url"), // URL or data URL of cropped jewelry image
  processedImageUrl: text("processed_image_url"), // Background-removed version of cropped image (cached to skip redundant processing)
  boundingBox: jsonb("bounding_box"), // { x, y, width, height } - location in original image
  
  // Embedding data
  embedding: vector768("embedding"), // Gemini photo fingerprint for visual similarity search (768 dimensions)
  
  // AI-generated description for text-based similarity matching
  description: text("description"), // Detailed AI description of the jewelry item (e.g., "Yellow gold necklace with kundan work, red enamel medallions, floral motifs")
  descriptionEmbedding: vector1536("description_embedding"), // Text embedding of description for semantic matching using OpenAI text-embedding-3-small
  
  // Structured attributes for attribute-based matching
  attributes: jsonb("attributes").$type<{
    metalType?: string; // yellow gold, white gold, rose gold, silver, platinum, mixed
    finish?: string; // polished, matte, antique, oxidized, textured
    designComplexity?: string; // minimal, moderate, elaborate, intricate
    style?: string; // traditional, contemporary, fusion, temple, kundan, meenakari
    hasStones?: boolean;
    stoneTypes?: string[]; // diamond, ruby, emerald, pearl, kundan, polki, cz, meenakari
    stoneColors?: string[]; // red, green, blue, white, pink, multicolor
    stoneSetting?: string; // prong, bezel, pave, channel, kundan, none
    dangleElements?: string; // none, few, moderate, many
    layers?: string; // single, double, multi-tier
    motifs?: string[]; // floral, paisley, coin, temple, geometric, leaf, peacock, elephant
    centerpiece?: string; // none, small pendant, large medallion, elaborate focal
    edgeStyle?: string; // smooth, scalloped, beaded, fringed
    // Type-specific attributes
    necklineStyle?: string; // choker, collar, princess, matinee, opera (for necklaces)
    earringStyle?: string; // stud, jhumka, chandbali, hoop, drop, chandelier (for earrings)
    bangleStyle?: string; // solid, openable, kada, thin stack (for bangles)
    ringProfile?: string; // openwork, solid-face, solitaire, halo, band (for rings)
    ringFaceShape?: string; // star, petal, flower, round, oval, rectangular, square, heart, geometric, irregular (for rings)
  }>(),
  
  // Metadata
  isPrimary: text("is_primary").notNull().default("false"), // 'true' | 'false' - Is this the primary/largest item
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  // Index for fast lookup by product
  productIdx: index("product_jewelry_embeddings_product_idx").on(table.productId),
  // Index for fast lookup by business account
  businessIdx: index("product_jewelry_embeddings_business_idx").on(table.businessAccountId),
  // Note: Vector embedding index should be created with HNSW (not btree) via raw SQL for similarity search
  // Index for filtering by jewelry type
  typeIdx: index("product_jewelry_embeddings_type_idx").on(table.jewelryType),
}));

export const faqs = pgTable("faqs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  category: text("category"),
  embedding: vector1536("embedding"), // Vector embedding for semantic search using OpenAI (1536 dimensions)
  // Channels this FAQ is used on (shared/knowledgeChannels.ts). NULL / empty = every channel.
  channels: text("channels").array(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessIdx: index("faqs_business_idx").on(table.businessAccountId),
  // ANN index for the FAQ vector search (`embedding <=> query` = cosine distance).
  embeddingHnsw: index("faqs_embedding_hnsw").using("hnsw", table.embedding.op("vector_cosine_ops")),
}));

export const leads = pgTable("leads", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name"), // Optional - customer may not provide name
  email: text("email"), // Optional - customer may provide only phone
  phone: text("phone"), // Optional - customer may provide only email
  message: text("message"),
  city: text("city"), // Visitor city from IP geolocation
  sourceUrl: text("source_url"), // Page URL where the lead was captured
  landingUrl: text("landing_url"), // First page the visitor landed on from a campaign (utm_* / gclid / fbclid), kept 30 days by the website script
  conversationId: varchar("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
  topicsOfInterest: jsonb("topics_of_interest").$type<string[]>(), // AI-extracted topics from conversation (3-4 labels)
  
  // LeadSquared CRM sync tracking
  leadsquaredSyncStatus: text("leadsquared_sync_status"), // null | 'pending' | 'synced' | 'failed' | 'disqualified' (terminal: lead form answer did not match configured qualifying values)
  leadsquaredSyncedAt: timestamp("leadsquared_synced_at"), // When was it synced to LeadSquared
  leadsquaredLeadId: text("leadsquared_lead_id"), // LeadSquared's lead ID after successful sync
  leadsquaredSyncError: text("leadsquared_sync_error"), // Error message if sync failed
  leadsquaredSyncPayload: jsonb("leadsquared_sync_payload"), // Actual payload sent to LeadSquared (for debugging)
  leadsquaredRetryCount: numeric("leadsquared_retry_count", { precision: 2, scale: 0 }).default("0"), // Number of retry attempts (max 3)
  leadsquaredNextRetryAt: timestamp("leadsquared_next_retry_at"), // When to next retry the sync

  // Salesforce CRM sync tracking
  salesforceSyncStatus: text("salesforce_sync_status"), // null | 'synced' | 'failed'
  salesforceSyncedAt: timestamp("salesforce_synced_at"),
  salesforceLeadId: text("salesforce_lead_id"),
  salesforceSyncError: text("salesforce_sync_error"),

  // Meritto CRM sync tracking (updated by the Meritto sync worker without touching updatedAt)
  merittoSyncStatus: text("meritto_sync_status"), // null | 'synced' | 'failed' | 'needs_attention'
  merittoSyncedAt: timestamp("meritto_synced_at"),
  merittoLeadId: text("meritto_lead_id"),
  merittoSyncError: text("meritto_sync_error"),
  merittoSyncPayload: jsonb("meritto_sync_payload"), // what was last sent (an update is sent only when it changes)
  merittoRetryCount: integer("meritto_retry_count").notNull().default(0),
  merittoNextRetryAt: timestamp("meritto_next_retry_at"),

  // Custom CRM sync tracking
  customCrmSyncStatus: text("custom_crm_sync_status"),
  customCrmSyncedAt: timestamp("custom_crm_synced_at"),
  customCrmLeadId: text("custom_crm_lead_id"),
  customCrmSyncError: text("custom_crm_sync_error"),
  customCrmSyncPayload: jsonb("custom_crm_sync_payload"),

  // AI Calling consent: 'yes' (asked for / agreed to a call) | 'no' (declined) | null (unknown).
  callConsent: text("call_consent"),
  callConsentAt: timestamp("call_consent_at"),
  callConsentSource: text("call_consent_source"), // 'chat' | 'form' | 'call' | 'staff' | 'import'

  // Data retention "hide contact details after sync": when this lead's phone numbers and emails
  // (on the lead, in its chat, answers and summary) were last overwritten with masked versions.
  contactsMaskedAt: timestamp("contacts_masked_at"),

  // Repeat enquiries: the same visitor coming back is one lead (see leadCapture/leadStore.ts);
  // each chat it came from is in lead_conversations. created_at stays the first enquiry.
  lastEnquiryAt: timestamp("last_enquiry_at"), // null on rows from before this column = created_at
  enquiryCount: integer("enquiry_count").notNull().default(1),
  // Lead score (leadScoringService, refreshed about every 20 min and when the lead is opened):
  // recent engagement 0-100, hot / warm / cold, profile fit and the reasons both ways.
  engagementScore: integer("engagement_score"),
  leadTemperature: varchar("lead_temperature", { length: 8 }),
  leadFit: varchar("lead_fit", { length: 10 }),
  scoreReasons: jsonb("score_reasons").$type<{ up: string[]; down: string[]; fit: string[] }>(),
  scoredAt: timestamp("scored_at"),
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessCreatedIdx: index("leads_business_created_idx").on(table.businessAccountId, table.createdAt),
  businessPhoneIdx: index("leads_business_phone_idx").on(table.businessAccountId, table.phone),
  businessEmailIdx: index("leads_business_email_idx").on(table.businessAccountId, table.email),
  conversationIdx: index("leads_conversation_idx").on(table.conversationId),
}));

// Every website chat a lead came from (a returning visitor's lead links each of their chats;
// leads.conversation_id is the latest one).
export const leadConversations = pgTable("lead_conversations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  leadId: varchar("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  conversationId: varchar("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  linkedAt: timestamp("linked_at").notNull().defaultNow(),
}, (table) => ({
  leadConversationUnique: uniqueIndex("lead_conversations_lead_conv_idx").on(table.leadId, table.conversationId),
  conversationIdx: index("lead_conversations_conversation_idx").on(table.conversationId),
}));
export type LeadConversation = typeof leadConversations.$inferSelect;

// Question Bank - Track questions/issues that AI couldn't handle or answer properly
export const questionBankEntries = pgTable("question_bank_entries", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  conversationId: varchar("conversation_id").references(() => conversations.id, { onDelete: "set null" }), // Optional - may be manually added
  messageId: varchar("message_id").references(() => messages.id, { onDelete: "set null" }), // Optional - may be manually added
  question: text("question").notNull(), // The actual question user asked
  aiResponse: text("ai_response"), // What AI attempted to answer
  userContext: text("user_context"), // Additional context (products mentioned, intent, etc.) as JSON
  status: text("status").notNull().default("new"), // 'new' | 'reviewing' | 'resolved'
  category: text("category"), // Optional tags for grouping (e.g., "pricing", "features", "technical")
  confidenceScore: numeric("confidence_score", { precision: 3, scale: 2 }), // 0.00-1.00 confidence score from AI
  notes: text("notes"), // Business user notes/comments
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const widgetSettings = pgTable("widget_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().unique().references(() => businessAccounts.id, { onDelete: "cascade" }),
  chatColor: text("chat_color").notNull().default("#9333ea"), // Start color for gradient
  chatColorEnd: text("chat_color_end").notNull().default("#3b82f6"), // End color for gradient
  widgetHeaderText: text("widget_header_text").notNull().default("Hi Chroney"), // Customizable header text
  welcomeMessageType: text("welcome_message_type").notNull().default("custom"), // 'custom' | 'ai_generated'
  welcomeMessage: text("welcome_message").notNull().default("Hi! How can I help you today?"),
  buttonStyle: text("button_style").notNull().default("circular"), // 'circular' | 'rounded' | 'pill' | 'minimal'
  buttonAnimation: text("button_animation").notNull().default("pulse"), // 'pulse' | 'bounce' | 'glow' | 'none'
  personality: text("personality").notNull().default("friendly"), // 'friendly' | 'professional' | 'funny' | 'polite' | 'casual'
  currency: text("currency").notNull().default("USD"),
  customInstructions: text("custom_instructions"), // Natural language instructions for customizing Chroney's behavior
  cachedIntro: text("cached_intro"), // Cached AI-generated intro message to avoid regenerating on every page load
  appointmentBookingEnabled: text("appointment_booking_enabled").notNull().default("true"), // 'true' | 'false' - Master toggle for appointment booking feature
  appointmentSuggestRules: jsonb("appointment_suggest_rules"), // Array of trigger rules: [{id, keywords: string[], prompt: string, enabled: boolean}] - when keywords detected, AI uses prompt to suggest booking
  shopifyStoreUrl: text("shopify_store_url"), // e.g., "mystore.myshopify.com"
  shopifyAccessToken: text("shopify_access_token"), // OAuth access token (encrypted)
  shopifyClientId: text("shopify_client_id"), // OAuth Client ID from Shopify Partner Dashboard
  shopifyClientSecret: text("shopify_client_secret"), // OAuth Client Secret (encrypted)
  shopifyOAuthState: text("shopify_oauth_state"), // CSRF protection state for OAuth flow
  shopifyOAuthStateExpiry: timestamp("shopify_oauth_state_expiry"), // When the OAuth state expires
  twilioAccountSid: text("twilio_account_sid"), // Twilio Account SID for WhatsApp
  twilioAuthToken: text("twilio_auth_token"), // Twilio Auth Token for WhatsApp
  twilioWhatsappFrom: text("twilio_whatsapp_from"), // Twilio WhatsApp number (e.g., whatsapp:+14155238886)
  
  // Widget size customization
  widgetWidth: numeric("widget_width", { precision: 5, scale: 0 }).notNull().default("400"), // Widget width in pixels
  widgetHeight: numeric("widget_height", { precision: 5, scale: 0 }).notNull().default("600"), // Widget height in pixels
  widgetPosition: text("widget_position").notNull().default("bottom-right"), // 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
  bubbleSize: numeric("bubble_size", { precision: 3, scale: 0 }).notNull().default("60"), // Chat bubble button size in pixels
  sizePreset: text("size_preset").notNull().default("medium"), // 'small' | 'medium' | 'large' | 'full' (docked full-height panel) | 'custom'
  pillBottomOffset: numeric("pill_bottom_offset", { precision: 4, scale: 0 }).notNull().default("20"), // Bottom offset in pixels for pill/launcher
  pillSideOffset: numeric("pill_side_offset", { precision: 4, scale: 0 }).notNull().default("20"), // Side offset in pixels for pill/launcher
  panelTopOffset: text("panel_top_offset").notNull().default("auto"), // 'full' size preset: space above the docked panel ('auto' = below the site's fixed header, or pixels)
  
  // AI Response Length
  responseLength: text("response_length").notNull().default("balanced"), // 'concise' | 'balanced' | 'detailed' - Controls AI response verbosity

  // Chat message font size
  chatFontSize: text("chat_font_size").notNull().default("medium"), // 'small' | 'medium' | 'large' - Font size of chat message text in the embedded widget

  // Footer Label
  footerLabelEnabled: text("footer_label_enabled").notNull().default("false"), // 'true' | 'false'
  footerLabelText: text("footer_label_text").notNull().default("AI may make mistakes"),
  poweredByEnabled: text("powered_by_enabled").notNull().default("true"), // 'true' | 'false'
  
  // Widget behavior
  autoOpenChat: text("auto_open_chat").notNull().default("false"), // 'off' | 'desktop' | 'mobile' | 'both' - Auto-open chat on page load
  autoOpenFrequency: text("auto_open_frequency").notNull().default("once"), // 'once' | 'always' - How often to auto-open: once per visitor or every page load
  openingSoundEnabled: text("opening_sound_enabled").notNull().default("true"), // 'true' | 'false' - Play AI activation sound when chat opens
  openingSoundStyle: text("opening_sound_style").notNull().default("chime"), // 'chime' | 'bell' | 'pop' - Sound style for AI activation
  
  // Lead training configuration (for Train Chroney page)
  leadTrainingConfig: jsonb("lead_training_config"), // Smart lead capture configuration: {fields: [{id, enabled, required, priority, captureStrategy}]} - each field has own timing strategy: 'smart'|'start'|'end'

  // CAPTCHA (reCAPTCHA v2) secret key, AES-256-GCM encrypted (iv:authTag:cipher).
  // The public site key + provider + enabled toggle live in leadTrainingConfig
  // (mobile field). This is the sensitive server-side secret used for siteverify.
  // NEVER spread into public/widget responses.
  captchaSecretKeyEnc: text("captcha_secret_key_enc"),
  
  // Avatar customization
  avatarType: text("avatar_type").notNull().default("none"), // 'none' | 'preset-female-1' | 'preset-female-2' | 'preset-female-3' | 'preset-male-1' | 'preset-male-2' | 'preset-male-3' | 'animated-boy' | 'animated-girl' | 'animated-elephant' | 'custom'
  avatarUrl: text("avatar_url"), // Custom avatar URL (only used when avatarType is 'custom')
  avatarMotion: text("avatar_motion").notNull().default("lively"), // Animated characters: 'lively' (activities + sounds) | 'quiet' (no sounds) | 'calm' (just blinks); public/chroney-characters.js
  customAvatars: jsonb("custom_avatars"), // Array of custom avatar URLs: [{url: string, uploadedAt: string}]
  
  // Voice Mode customization
  voiceSelection: text("voice_selection").notNull().default("shimmer"), // OpenAI Realtime voices, including recommended 'marin' and 'cedar'
  voiceModeStyle: text("voice_mode_style").notNull().default("circular"), // 'circular' | 'morphing' | 'distorted' | 'angular' - Voice orb shape style
  chatMode: text("chat_mode").notNull().default("both"), // 'both' | 'chat-only' | 'voice-only' - Which modes are available in embedded widget
  // How a student takes turns in voice mode: 'hands_free' (automatic, default) |
  // 'hold_to_talk' (press and hold the button while speaking — best in noisy homes) |
  // 'student_choice' (hands-free by default, with a toggle the student can switch).
  voiceInputMode: text("voice_input_mode").notNull().default("hands_free"),

  // AI Conversation Starters
  conversationStarters: text("conversation_starters"), // JSON array of 3-5 suggested questions to help users start conversations ["Question 1?", "Question 2?", ...]
  conversationStartersEnabled: text("conversation_starters_enabled").notNull().default("true"), // 'true' | 'false' - Show/hide conversation starters in chat interface
  showStartersOnPill: text("show_starters_on_pill").notNull().default("false"), // 'true' | 'false' - Show conversation starters floating above the chat pill when chat is inactive
  
  // Nudge settings
  inactivityNudgeEnabled: text("inactivity_nudge_enabled").notNull().default("true"), // 'true' | 'false' - Show nudge if visitor is inactive during conversation
  inactivityNudgeDelay: numeric("inactivity_nudge_delay", { precision: 5, scale: 0 }).notNull().default("90"), // Delay in seconds before showing inactivity nudge
  inactivityNudgeMessage: text("inactivity_nudge_message").notNull().default("Still there? Let me know if you need any help!"), // Message to show for inactivity nudge (legacy, single message)
  inactivityNudgeMessages: jsonb("inactivity_nudge_messages"), // Array of sequential messages: [{message: string, delay: number}] - delay is seconds to wait before showing this message
  smartNudgeEnabled: text("smart_nudge_enabled").notNull().default("false"), // 'true' | 'false' - Use AI to generate contextual follow-up questions instead of static messages
  proactiveNudgeEnabled: text("proactive_nudge_enabled").notNull().default("true"), // 'true' | 'false' - Show nudge to visitors who haven't started chatting
  proactiveNudgeDelay: numeric("proactive_nudge_delay", { precision: 5, scale: 0 }).notNull().default("30"), // Delay in seconds before showing first proactive nudge
  proactiveNudgeMessage: text("proactive_nudge_message").notNull().default("Need help finding something? I'm here to assist!"), // Message to show for proactive nudge (legacy, single message)
  proactiveNudgeMessages: jsonb("proactive_nudge_messages"), // Array of sequential messages: [{message: string, delay: number}] - delay is seconds to wait before showing this message
  proactiveNudgeRepeat: text("proactive_nudge_repeat").notNull().default("false"), // 'true' | 'false' - Show popup on every page load vs once per session
  proactiveNudgeBgColor: text("proactive_nudge_bg_color").notNull().default("#ffffff"),
  proactiveNudgeBgColorEnd: text("proactive_nudge_bg_color_end").notNull().default("#ffffff"),
  proactiveNudgeTextColor: text("proactive_nudge_text_color").notNull().default("#1f2937"),
  messageNudgeEnabled: text("message_nudge_enabled").notNull().default("false"), // 'true' | 'false' - Message nudges: bubbles above the chat button that continue as the chat's first messages
  messageNudgeItems: jsonb("message_nudge_items"), // Always 3 slots: [{message: string, delay: number}] - delay is seconds after the previous message (see shared/messageNudges.ts)
  
  // Center Banner settings - personalized popup that opens in center of screen
  centerBannerEnabled: text("center_banner_enabled").notNull().default("false"), // 'true' | 'false' - Enable/disable center banner
  centerBannerDelay: numeric("center_banner_delay", { precision: 5, scale: 0 }).notNull().default("10"), // Delay in seconds before showing banner
  centerBannerTitle: text("center_banner_title").notNull().default("Need Help?"), // Main headline for the banner
  centerBannerDescription: text("center_banner_description").notNull().default("Let me help you find exactly what you're looking for."), // Description text
  centerBannerButtonText: text("center_banner_button_text").notNull().default("Start Chat"), // CTA button text
  centerBannerShowOnce: text("center_banner_show_once").notNull().default("true"), // 'true' | 'false' - Show only once per session vs every page load
  centerBannerBackgroundStyle: text("center_banner_background_style").notNull().default("gradient"), // 'gradient' | 'image'
  centerBannerStartColor: text("center_banner_start_color").notNull().default("#9333ea"), // Gradient start color
  centerBannerEndColor: text("center_banner_end_color").notNull().default("#3b82f6"), // Gradient end color
  centerBannerTextColor: text("center_banner_text_color").notNull().default("white"), // 'white' | 'black' - Text color for readability
  centerBannerImageUrl: text("center_banner_image_url"), // Optional background image URL (for 'image' style)
  
  // Re-engagement Banner settings - second banner that shows if user dismisses first banner and continues browsing
  reengagementBannerEnabled: text("reengagement_banner_enabled").notNull().default("false"), // 'true' | 'false' - Enable re-engagement after first banner dismissal
  reengagementBannerDelay: numeric("reengagement_banner_delay", { precision: 5, scale: 0 }).notNull().default("60"), // Delay in seconds after first banner dismissal
  reengagementBannerTitle: text("reengagement_banner_title").notNull().default("Still looking around?"), // Main headline for re-engagement
  reengagementBannerDescription: text("reengagement_banner_description").notNull().default("I'm here whenever you're ready to chat!"), // Description text
  reengagementBannerButtonText: text("reengagement_banner_button_text").notNull().default("Chat Now"), // CTA button text
  
  // LeadSquared CRM Integration
  leadsquaredAccessKey: text("leadsquared_access_key"), // LeadSquared API Access Key
  leadsquaredSecretKey: text("leadsquared_secret_key"), // LeadSquared API Secret Key (encrypted)
  leadsquaredRegion: text("leadsquared_region"), // 'india' | 'us' | 'other'
  leadsquaredCustomHost: text("leadsquared_custom_host"), // Custom API host for 'other' region
  leadsquaredEnabled: text("leadsquared_enabled").notNull().default("false"), // 'true' | 'false' - Auto-sync leads to LeadSquared
  // How leads reach LeadSquared: 'api' = Lead.Capture API with the access/secret keys above;
  // 'uds' = POST the same mapped fields as flat JSON to the client's Universal Data Sync webhook.
  leadsquaredConnectionType: text("leadsquared_connection_type").notNull().default("api"), // 'api' | 'uds'
  leadsquaredUdsWebhookUrl: text("leadsquared_uds_webhook_url"), // UDS Custom/HTTPS trigger URL
  leadsquaredUdsKey: text("leadsquared_uds_key"), // UDS ickey (encrypted)
  // WhatsApp leads → LeadSquared: 'same' = the connection / field mappings above, 'own' = the
  // WhatsApp ones below (mappings: leadsquared_field_mappings rows with channel 'whatsapp').
  leadsquaredWaConnection: text("leadsquared_wa_connection").notNull().default("same"), // 'same' | 'own'
  leadsquaredWaMappings: text("leadsquared_wa_mappings").notNull().default("same"), // 'same' | 'own'
  leadsquaredWaConnectionType: text("leadsquared_wa_connection_type").notNull().default("uds"), // 'api' | 'uds'
  leadsquaredWaUdsWebhookUrl: text("leadsquared_wa_uds_webhook_url"),
  leadsquaredWaUdsKey: text("leadsquared_wa_uds_key"), // encrypted
  leadsquaredWaAccessKey: text("leadsquared_wa_access_key"),
  leadsquaredWaSecretKey: text("leadsquared_wa_secret_key"), // encrypted
  leadsquaredWaRegion: text("leadsquared_wa_region"),
  leadsquaredWaCustomHost: text("leadsquared_wa_custom_host"),

  // Salesforce CRM Integration
  salesforceEnabled: text("salesforce_enabled").notNull().default("false"), // 'true' | 'false'
  salesforceClientId: text("salesforce_client_id"), // Consumer Key from Connected App
  salesforceClientSecret: text("salesforce_client_secret"), // Consumer Secret (encrypted)
  salesforceUsername: text("salesforce_username"),
  salesforcePassword: text("salesforce_password"), // Password + Security Token (encrypted)
  salesforceEnvironment: text("salesforce_environment").default("production"), // 'production' | 'sandbox'
  salesforceInstanceUrl: text("salesforce_instance_url"), // Stored after successful auth

  // Meritto (NoPaperForms) CRM Integration - website leads are sent by the Meritto sync worker
  merittoEnabled: text("meritto_enabled").notNull().default("false"), // 'true' | 'false' (auto-sync)
  merittoAccessKey: text("meritto_access_key"), // encrypted
  merittoSecretKey: text("meritto_secret_key"), // encrypted
  merittoCreateUrl: text("meritto_create_url"), // null = https://api.nopaperforms.io/lead/v1/create
  merittoUpdateUrl: text("meritto_update_url"), // null = https://api.nopaperforms.io/lead/v1/update
  merittoEnabledAt: timestamp("meritto_enabled_at"), // leads captured from this moment on are sent

  // WooCommerce product sync - reads the website's public product list (no keys). While connected, the chat
  // uses only the website's products; manual products are kept but not used (server/services/productSourceSwitch.ts).
  wooStoreUrl: text("woo_store_url"), // e.g. "https://accurex.net"
  wooReadMode: text("woo_read_mode").notNull().default("public"), // 'public' = public product list (no keys) | 'keys' = WooCommerce REST API with keys
  wooConsumerKey: text("woo_consumer_key"), // encrypted (ck_...), only for 'keys'
  wooConsumerSecret: text("woo_consumer_secret"), // encrypted (cs_...), only for 'keys'
  wooConnected: text("woo_connected").notNull().default("false"), // 'true' once the first sync worked; 'false' after Disconnect
  wooSyncHours: integer("woo_sync_hours").notNull().default(24), // Re-read the website every N hours
  wooProductLimit: integer("woo_product_limit"), // Bring in only the first N products the website lists (e.g. 50 for a demo); null = all
  wooSyncStatus: text("woo_sync_status").notNull().default("idle"), // 'idle' | 'syncing' | 'completed' | 'failed'
  wooSyncStartedAt: timestamp("woo_sync_started_at"), // A 'syncing' older than an hour is treated as stuck
  wooLastSyncedAt: timestamp("woo_last_synced_at"), // Last successful sync
  wooLastResult: jsonb("woo_last_result"), // WooSyncResult of the last attempt (server/services/wooCommerceSync.ts)

  // LeadSquared AI URL Extraction Config
  lsqExtractionDomain: text("lsq_extraction_domain"), // Domain to restrict extraction to, e.g. "jaroeducation.com"
  lsqExtractionUniversities: text("lsq_extraction_universities"), // Newline-separated list of valid university names
  lsqExtractionProducts: text("lsq_extraction_products"), // Newline-separated list of valid product/course names
  lsqExtractionFallbackUniversity: text("lsq_extraction_fallback_university").default("Any"), // Fallback university when no match
  lsqExtractionFallbackProduct: text("lsq_extraction_fallback_product").default("All Product"), // Fallback product when no match
  
  // Language Selector Configuration
  languageSelectorEnabled: text("language_selector_enabled").notNull().default("true"), // 'true' | 'false' - Show language selector in widget header
  availableLanguages: text("available_languages").notNull().default('["auto","en","hi","hinglish","ta","te","kn","mr","bn","gu","ml","pa","or","as","ur","ne","es","fr","de","pt","it","ja","ko","zh","ar","ru","th","vi","id","ms","tr"]'), // JSON array of all 31 language codes - all selected by default
  
  // Visual Product Search Configuration
  visualSimilarityThreshold: numeric("visual_similarity_threshold", { precision: 3, scale: 0 }).notNull().default("50"), // Minimum similarity % to show product matches (0-100)
  
  // Visual Search Matching Thresholds (configurable in Settings)
  clipSimilarityThreshold: numeric("clip_similarity_threshold", { precision: 3, scale: 0 }).notNull().default("70"), // CLIP visual similarity threshold % (0-100)
  descriptionSimilarityThreshold: numeric("description_similarity_threshold", { precision: 3, scale: 0 }).notNull().default("50"), // Description similarity threshold % (0-100)
  attributeSimilarityThreshold: numeric("attribute_similarity_threshold", { precision: 3, scale: 0 }).notNull().default("60"), // Attribute match threshold % (0-100)
  
  // Match Quality Range Thresholds (configurable in Settings)
  perfectMatchThreshold: numeric("perfect_match_threshold", { precision: 3, scale: 0 }).notNull().default("96"), // Perfect Match minimum % (0-100)
  verySimilarThreshold: numeric("very_similar_threshold", { precision: 3, scale: 0 }).notNull().default("85"), // Very Similar minimum % (0-100)
  somewhatSimilarThreshold: numeric("somewhat_similar_threshold", { precision: 3, scale: 0 }).notNull().default("70"), // Somewhat Similar minimum % (0-100)
  showMatchPercentage: text("show_match_percentage").notNull().default("false"), // 'true' | 'false' - Show percentage instead of labels (Perfect Match, Very Similar)
  
  // Jewelry Showcase Customization
  showcaseLogo: text("showcase_logo"), // Custom brand logo URL for Jewelry Showcase
  showcaseThemeColor: text("showcase_theme_color").notNull().default("#9333ea"), // Primary theme color for Jewelry Showcase
  showcaseThemePreset: text("showcase_theme_preset").notNull().default("noir_luxe"), // 'noir_luxe' | 'champagne_glow' | 'amethyst_aurora' | 'custom'
  
  // Background Removal for Visual Search
  backgroundRemovalEnabled: text("background_removal_enabled").notNull().default("false"), // 'true' | 'false' - Remove background from uploaded images before CLIP embedding for better matching
  
  // Product Page AI Widget Mode
  productPageModeEnabled: text("product_page_mode_enabled").notNull().default("false"), // 'true' | 'false' - Enable AI widget on product pages
  showAiTrivia: text("show_ai_trivia").notNull().default("true"), // 'true' | 'false' - Show AI-generated fun product facts
  showSuggestedQuestions: text("show_suggested_questions").notNull().default("true"), // 'true' | 'false' - Show floating question bubbles
  showReviewSummary: text("show_review_summary").notNull().default("true"), // 'true' | 'false' - Show "Summarize reviews" button
  
  // Product Carousel in Welcome
  productCarouselEnabled: text("product_carousel_enabled").notNull().default("false"), // 'true' | 'false' - Show featured products carousel after welcome message
  featuredProductIds: jsonb("featured_product_ids"), // JSON array of product IDs to feature, or null for auto-select
  productCarouselTitle: text("product_carousel_title").notNull().default("Featured Products"), // Title above the carousel
  
  // Quick Browse Buttons
  quickBrowseEnabled: text("quick_browse_enabled").notNull().default("false"), // 'true' | 'false' - Show quick action buttons below welcome
  quickBrowseButtons: jsonb("quick_browse_buttons"), // JSON array: [{label: string, action: string}] - action is the query to send to AI
  
  // Product Comparison
  productComparisonEnabled: text("product_comparison_enabled").notNull().default("false"), // 'true' | 'false' - Enable compare feature on product cards
  
  // WhatsApp Order Button
  whatsappOrderEnabled: text("whatsapp_order_enabled").notNull().default("false"), // 'true' | 'false' - Show WhatsApp order button on products
  whatsappOrderNumber: text("whatsapp_order_number"), // WhatsApp number with country code (e.g., +919876543210)
  whatsappOrderMessage: text("whatsapp_order_message").notNull().default("Hi! I'm interested in ordering: {product_name} - {product_price}"), // Pre-filled message template
  
  // WhatsApp Widget Launcher — controls which launcher(s) appear on the embedded widget.
  // 'ai' (default) shows only the AI chat bubble; 'whatsapp' shows only a WhatsApp click-to-chat launcher;
  // 'both' shows them stacked (WhatsApp above the AI bubble).
  launcherMode: text("launcher_mode").notNull().default("ai"), // 'ai' | 'whatsapp' | 'both'
  whatsappWidgetNumber: text("whatsapp_widget_number"), // WhatsApp number with country code for click-to-chat (e.g., +919876543210)
  whatsappWidgetLabel: text("whatsapp_widget_label").notNull().default("How can I help you?"), // Text shown on the WhatsApp-only pill launcher
  whatsappWidgetMessage: text("whatsapp_widget_message"), // Optional pre-filled message for the WhatsApp chat
  whatsappWidgetColor: text("whatsapp_widget_color").notNull().default("#25D366"), // WhatsApp launcher background color
  // Small WhatsApp icon in the open chat window's header (uses whatsappWidgetNumber / whatsappWidgetMessage).
  whatsappHeaderEnabled: text("whatsapp_header_enabled").notNull().default("false"), // 'true' | 'false'
  whatsappWidgetPosition: text("whatsapp_widget_position"), // Corner for the WhatsApp launcher: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'. Null/empty = inherit the chat widget's position.
  
  // Add to Cart Button
  addToCartEnabled: text("add_to_cart_enabled").notNull().default("false"), // 'true' | 'false' - Show Add to Cart button on products
  
  // Virtual Try-On
  tryOnEnabled: text("try_on_enabled").notNull().default("false"), // 'true' | 'false' - Show Try On button on products for AI virtual try-on
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const websiteAnalysis = pgTable("website_analysis", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().unique().references(() => businessAccounts.id, { onDelete: "cascade" }),
  websiteUrl: text("website_url").notNull(),
  status: text("status").notNull().default("pending"), // 'pending' | 'analyzing' | 'completed' | 'failed'
  analyzedContent: text("analyzed_content"), // Structured JSON with extracted business information
  errorMessage: text("error_message"), // Store error if analysis fails
  lastAnalyzedAt: timestamp("last_analyzed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const analyzedPages = pgTable("analyzed_pages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  pageUrl: text("page_url").notNull(),
  extractedContent: text("extracted_content"),
  // Channels this page is used on (shared/knowledgeChannels.ts). NULL / empty = every channel.
  channels: text("channels").array(),
  analyzedAt: timestamp("analyzed_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Training Documents - PDF uploads for AI knowledge base
export const trainingDocuments = pgTable("training_documents", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  originalFilename: text("original_filename").notNull(),
  fileSize: numeric("file_size", { precision: 10, scale: 0 }).notNull(), // File size in bytes
  storageKey: text("storage_key").notNull(), // Path to stored file
  uploadStatus: text("upload_status").notNull().default("pending"), // 'pending' | 'processing' | 'completed' | 'failed'
  extractedText: text("extracted_text"), // Full text extracted from PDF
  summary: text("summary"), // AI-generated summary
  keyPoints: text("key_points"), // AI-generated key points as JSON array
  errorMessage: text("error_message"), // Error details if processing fails
  uploadedBy: varchar("uploaded_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  processedAt: timestamp("processed_at"),
  embeddingStatus: text("embedding_status").default("not_started"), // 'not_started' | 'processing' | 'completed' | 'failed'
  embeddedChunkCount: numeric("embedded_chunk_count", { precision: 10, scale: 0 }).default("0"), // Number of chunks embedded
  embeddedAt: timestamp("embedded_at"), // When embedding completed
  // Channels this document is used on (shared/knowledgeChannels.ts). NULL / empty = every channel.
  channels: text("channels").array(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessIdx: index("training_documents_business_idx").on(table.businessAccountId),
}));

// Document chunks for RAG (Retrieval-Augmented Generation)
export const documentChunks = pgTable("document_chunks", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  trainingDocumentId: varchar("training_document_id").notNull().references(() => trainingDocuments.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  chunkText: text("chunk_text").notNull(), // The actual text chunk (500-1000 chars)
  chunkIndex: integer("chunk_index").notNull(), // Order of chunks in the document
  embedding: vector1536("embedding"), // Vector embedding for semantic search using OpenAI (1536 dimensions)
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  documentIdx: index("document_chunks_document_idx").on(table.trainingDocumentId),
  businessIdx: index("document_chunks_business_idx").on(table.businessAccountId),
  // ANN index for document RAG (`embedding <=> query` = cosine distance).
  embeddingHnsw: index("document_chunks_embedding_hnsw").using("hnsw", table.embedding.op("vector_cosine_ops")),
}));

// URL Training - External URLs for knowledge base training (similar to PDF training but for web pages)
export const trainedUrls = pgTable("trained_urls", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  title: text("title"), // Page title extracted from URL
  description: text("description"), // User-provided description or extracted meta description
  extractedText: text("extracted_text"), // Full text extracted from the page
  summary: text("summary"), // AI-generated summary
  keyPoints: text("key_points"), // AI-generated key points as JSON array
  status: text("status").notNull().default("pending"), // 'pending' | 'crawling' | 'processing' | 'completed' | 'failed'
  embeddingStatus: text("embedding_status").default("not_started"), // 'not_started' | 'processing' | 'completed' | 'failed'
  embeddedChunkCount: numeric("embedded_chunk_count", { precision: 10, scale: 0 }).default("0"),
  errorMessage: text("error_message"),
  addedBy: varchar("added_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  crawledAt: timestamp("crawled_at"),
  processedAt: timestamp("processed_at"),
  embeddedAt: timestamp("embedded_at"),
  // Channels this URL's content is used on (shared/knowledgeChannels.ts). NULL / empty = every channel.
  channels: text("channels").array(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessIdx: index("trained_urls_business_idx").on(table.businessAccountId),
  urlIdx: index("trained_urls_url_idx").on(table.url),
}));

// URL content chunks for RAG - chunked content from trained URLs
export const urlContentChunks = pgTable("url_content_chunks", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  trainedUrlId: varchar("trained_url_id").notNull().references(() => trainedUrls.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  chunkText: text("chunk_text").notNull(), // The actual text chunk (500-1000 chars)
  chunkIndex: integer("chunk_index").notNull(), // Order of chunks in the document
  embedding: vector1536("embedding"), // Vector embedding for semantic search
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  urlIdx: index("url_content_chunks_url_idx").on(table.trainedUrlId),
  businessIdx: index("url_content_chunks_business_idx").on(table.businessAccountId),
  // ANN index for trained-URL RAG (`embedding <=> query` = cosine distance).
  embeddingHnsw: index("url_content_chunks_embedding_hnsw").using("hnsw", table.embedding.op("vector_cosine_ops")),
}));

// Product Categories - Hierarchical categories for organizing products
export const categories = pgTable("categories", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  parentCategoryId: varchar("parent_category_id").references((): any => categories.id, { onDelete: "cascade" }), // Self-referencing for hierarchy
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Product Tags - Flexible labels for products
export const tags = pgTable("tags", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  color: text("color").default("#3b82f6"), // Optional color for visual organization
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Junction table: Products <-> Categories (many-to-many)
export const productCategories = pgTable("product_categories", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  productId: varchar("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  categoryId: varchar("category_id").notNull().references(() => categories.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Junction table: Products <-> Tags (many-to-many)
export const productTags = pgTable("product_tags", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  productId: varchar("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  tagId: varchar("tag_id").notNull().references(() => tags.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Product Relationships - Cross-sell, similar products, bundles, complements
export const productRelationships = pgTable("product_relationships", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  sourceProductId: varchar("source_product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  targetProductId: varchar("target_product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  relationshipType: text("relationship_type").notNull(), // 'cross_sell' | 'similar' | 'complement' | 'bundle'
  weight: numeric("weight", { precision: 3, scale: 2 }).default("1.00"), // Priority/strength of relationship (0-1)
  notes: text("notes"), // Optional notes about the relationship
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Appointment System Tables

// Weekly schedule template - recurring availability hours
export const scheduleTemplates = pgTable("schedule_templates", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  dayOfWeek: numeric("day_of_week", { precision: 1, scale: 0 }).notNull(), // 0=Sunday, 1=Monday, ..., 6=Saturday
  startTime: text("start_time").notNull(), // "09:00" (24-hour format)
  endTime: text("end_time").notNull(), // "17:00" (24-hour format)
  slotDurationMinutes: numeric("slot_duration_minutes", { precision: 3, scale: 0 }).notNull().default("30"), // Default 30-minute slots
  isActive: text("is_active").notNull().default("true"), // 'true' | 'false'
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Slot overrides - add or block specific time slots
export const slotOverrides = pgTable("slot_overrides", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  slotDate: timestamp("slot_date").notNull(), // Specific date for this override
  slotTime: text("slot_time").notNull(), // "14:00" (24-hour format)
  durationMinutes: numeric("duration_minutes", { precision: 3, scale: 0 }).notNull().default("30"),
  isAvailable: text("is_available").notNull().default("true"), // 'true' = add slot, 'false' = block slot
  isAllDay: text("is_all_day").notNull().default("false"), // 'true' = block entire day, 'false' = specific time slot
  reason: text("reason"), // "Lunch break", "Extended hours", "Staff meeting", "Holiday", etc.
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Appointments - booked time slots
export const appointments = pgTable("appointments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  conversationId: varchar("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
  leadId: varchar("lead_id").references(() => leads.id, { onDelete: "set null" }),
  
  // Person who booked (named patient* for history; the screens say "Name")
  patientName: text("patient_name").notNull(),
  patientPhone: text("patient_phone").notNull(),
  patientEmail: text("patient_email"),
  
  // Appointment timing
  appointmentDate: timestamp("appointment_date").notNull(),
  appointmentTime: text("appointment_time").notNull(), // "14:00" (24-hour format)
  durationMinutes: numeric("duration_minutes", { precision: 3, scale: 0 }).notNull().default("30"),
  
  // Status and metadata
  status: text("status").notNull().default("confirmed"), // 'confirmed' | 'cancelled' | 'completed' | 'no_show' | 'rescheduled'
  notes: text("notes"), // What the booking is for, or special requests
  cancellationReason: text("cancellation_reason"),
  reminderSentAt: timestamp("reminder_sent_at"), // When reminder was sent
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Demo Pages - SuperAdmin shareable demo pages with embedded chat widget
export const demoPages = pgTable("demo_pages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(), // Unique token for public shareable link
  title: text("title"), // Optional custom title for the demo
  description: text("description"), // Optional description
  appearance: text("appearance"), // JSON for optional theme overrides: { accentColor, heroImageUrl, sectionsVisibility }
  isActive: text("is_active").notNull().default("true"), // 'true' | 'false'
  expiresAt: timestamp("expires_at"), // Optional expiry date for the demo page
  lastViewedAt: timestamp("last_viewed_at"), // Track when demo was last accessed
  createdBy: varchar("created_by").notNull().references(() => users.id, { onDelete: "cascade" }), // SuperAdmin who created it
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Public Chat Links - Business users' shareable public chat links
export const publicChatLinks = pgTable("public_chat_links", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().unique().references(() => businessAccounts.id, { onDelete: "cascade" }), // One link per business account
  token: text("token").notNull().unique(), // Unique token for public shareable link
  isActive: text("is_active").notNull().default("true"), // 'true' | 'false' - Enable/disable the link
  password: text("password"), // Optional password for protected access
  lastAccessedAt: timestamp("last_accessed_at"), // Track when link was last used
  accessCount: numeric("access_count", { precision: 10, scale: 0 }).notNull().default("0"), // Number of times accessed
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Support Tickets System Tables

// Support Tickets - Main ticket management table
export const supportTickets = pgTable("support_tickets", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  ticketNumber: numeric("ticket_number", { precision: 10, scale: 0 }).notNull(), // Sequential ticket number for easy reference
  conversationId: varchar("conversation_id").references(() => conversations.id, { onDelete: "set null" }), // Optional link to original conversation
  
  // Customer information
  customerName: text("customer_name").notNull(),
  customerEmail: text("customer_email"),
  customerPhone: text("customer_phone"),
  
  // Ticket details
  subject: text("subject").notNull(),
  description: text("description").notNull(),
  
  // Status and priority
  status: text("status").notNull().default("open"), // 'open' | 'in_progress' | 'waiting_customer' | 'resolved' | 'closed'
  priority: text("priority").notNull().default("medium"), // 'low' | 'medium' | 'high' | 'urgent'
  category: text("category").notNull().default("general"), // 'technical' | 'billing' | 'feature_request' | 'bug_report' | 'complaint' | 'general'
  
  // AI-powered features
  aiPriority: text("ai_priority"), // AI-suggested priority
  aiCategory: text("ai_category"), // AI-suggested category
  sentimentScore: numeric("sentiment_score", { precision: 3, scale: 2 }), // -1.00 to 1.00 (negative to positive)
  emotionalState: text("emotional_state"), // 'happy' | 'neutral' | 'frustrated' | 'angry'
  churnRisk: text("churn_risk").notNull().default("low"), // 'low' | 'medium' | 'high' | 'critical'
  aiAnalysis: text("ai_analysis"), // JSON with AI insights, keywords, suggested actions
  aiDraftedResponse: text("ai_drafted_response"), // AI-generated suggested response
  
  // Auto-resolution tracking
  autoResolved: text("auto_resolved").notNull().default("false"), // 'true' | 'false' - Whether AI resolved without human intervention
  autoResolvedAt: timestamp("auto_resolved_at"),
  autoResolutionSummary: text("auto_resolution_summary"), // Summary of how AI resolved the issue
  
  // Assignment and workflow
  assignedTo: varchar("assigned_to").references(() => users.id, { onDelete: "set null" }), // Optional assignment to team member
  resolvedAt: timestamp("resolved_at"),
  closedAt: timestamp("closed_at"),
  
  // Customer satisfaction
  customerRating: numeric("customer_rating", { precision: 1, scale: 0 }), // 1-5 star rating
  customerFeedback: text("customer_feedback"), // Optional feedback from customer
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Ticket Messages - Conversation thread for each ticket
export const ticketMessages = pgTable("ticket_messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  ticketId: varchar("ticket_id").notNull().references(() => supportTickets.id, { onDelete: "cascade" }),
  
  // Sender information
  senderId: varchar("sender_id"), // User ID or customer identifier (can be null for anonymous)
  senderType: text("sender_type").notNull(), // 'customer' | 'business_user' | 'ai' | 'system'
  senderName: text("sender_name").notNull(),
  senderEmail: text("sender_email"),
  
  // Message content
  message: text("message").notNull(),
  messageType: text("message_type").notNull().default("response"), // 'response' | 'internal_note' | 'status_update' | 'system'
  isInternal: text("is_internal").notNull().default("false"), // 'true' | 'false' - Internal notes not visible to customer
  
  // AI features
  aiDrafted: text("ai_drafted").notNull().default("false"), // 'true' | 'false' - Whether this was AI-generated
  aiConfidence: numeric("ai_confidence", { precision: 3, scale: 2 }), // 0.00 to 1.00 confidence score
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Ticket Attachments - File uploads for tickets
export const ticketAttachments = pgTable("ticket_attachments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  ticketId: varchar("ticket_id").notNull().references(() => supportTickets.id, { onDelete: "cascade" }),
  messageId: varchar("message_id").references(() => ticketMessages.id, { onDelete: "cascade" }), // Optional link to specific message
  
  // File information
  filename: text("filename").notNull(),
  originalFilename: text("original_filename").notNull(),
  fileSize: numeric("file_size", { precision: 10, scale: 0 }).notNull(), // File size in bytes
  storageKey: text("storage_key").notNull(), // Path to stored file
  mimeType: text("mime_type").notNull(),
  
  // Uploader information
  uploadedBy: varchar("uploaded_by"), // User ID or customer identifier
  uploaderType: text("uploader_type").notNull(), // 'customer' | 'business_user'
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Canned Responses - Template responses for quick replies
export const cannedResponses = pgTable("canned_responses", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  
  // Response details
  title: text("title").notNull(), // Short title/identifier
  content: text("content").notNull(), // Response template content
  category: text("category"), // Optional category for organization
  
  // Usage tracking
  useCount: numeric("use_count", { precision: 10, scale: 0 }).notNull().default("0"),
  lastUsedAt: timestamp("last_used_at"),
  
  createdBy: varchar("created_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Ticket Insights - AI-generated insights and recommendations
export const ticketInsights = pgTable("ticket_insights", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  
  // Insight details
  insightType: text("insight_type").notNull(), // 'faq_suggestion' | 'trend_alert' | 'churn_warning' | 'product_issue' | 'policy_recommendation'
  title: text("title").notNull(),
  description: text("description").notNull(),
  priority: text("priority").notNull().default("medium"), // 'low' | 'medium' | 'high'
  
  // Supporting data
  relatedTicketIds: text("related_ticket_ids"), // JSON array of ticket IDs
  suggestedAction: text("suggested_action"), // AI-recommended action
  impact: text("impact"), // Estimated business impact
  
  // AI generation tracking
  aiGenerated: text("ai_generated").notNull().default("true"), // 'true' | 'false' - Whether this insight was AI-generated
  
  // Status tracking
  status: text("status").notNull().default("pending"), // 'pending' | 'reviewed' | 'applied' | 'dismissed'
  reviewedBy: varchar("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at"),
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Conversation Journeys - Structured question flows for guided conversations
export const conversationJourneys = pgTable("conversation_journeys", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  
  // Journey details
  name: text("name").notNull(), // e.g., "Educational Counsellor", "Lead Qualification"
  description: text("description"), // Optional description of what this journey does
  templateType: text("template_type").notNull().default("custom"), // 'educational_counsellor' | 'lead_qualification' | 'appointment_booking' | 'product_discovery' | 'custom'
  
  // Journey type
  journeyType: text("journey_type").notNull().default("conversational"), // 'conversational' (AI-guided chat) | 'form' (step-by-step UI components)
  
  // Status and behavior
  status: text("status").notNull().default("active"), // 'active' | 'inactive'
  isDefault: text("is_default").notNull().default("false"), // 'true' | 'false' - Whether this journey auto-starts for new conversations
  triggerMode: text("trigger_mode").notNull().default("manual"), // 'manual' | 'auto' | 'conditional'
  triggerKeywords: text("trigger_keywords"), // JSON array of keywords that trigger this journey (e.g., ["book appointment", "schedule meeting"])
  startFromScratch: text("start_from_scratch").notNull().default("false"), // 'true' | 'false' - If true, journey starts immediately (first step is the greeting), no keywords needed
  endMode: text("end_mode").notNull().default("chat"), // after the last question: 'chat' (the visitor can carry on with the AI) | 'end' (the chat ends there, no AI)
  
  // Journey-specific AI training
  conversationalGuidelines: text("conversational_guidelines"), // Optional instructions for AI tone, acknowledgments, and conversational style specific to this journey

  // Set when this journey is the account's copy of a group journey (account_group_journeys.id).
  // Group publishes update this copy in place, so its sessions and answers are kept.
  groupJourneyId: varchar("group_journey_id"),
  
  // Usage tracking
  totalStarts: numeric("total_starts", { precision: 10, scale: 0 }).notNull().default("0"),
  totalCompletions: numeric("total_completions", { precision: 10, scale: 0 }).notNull().default("0"),
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("conversation_journeys_group_journey_idx").on(table.groupJourneyId),
]);

// Journey Steps - Individual questions/steps in a conversation journey
export const journeySteps = pgTable("journey_steps", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  journeyId: varchar("journey_id").notNull().references(() => conversationJourneys.id, { onDelete: "cascade" }),
  
  // Step details
  stepOrder: numeric("step_order", { precision: 5, scale: 0 }).notNull(), // Order in sequence (0, 1, 2, ...)
  questionText: text("question_text").notNull(), // The question to ask user
  questionType: text("question_type").notNull().default("text"), // 'text' | 'multiple_choice' | 'yes_no' | 'number' | 'email' | 'phone'
  
  // Field configuration
  fieldName: text("field_name"), // Optional - field name for storing response (e.g., "budget", "interest_area")
  crmFieldKey: text("crm_field_key"), // Optional - CRM field key this step's answer maps to (referenced as journey.<key> in LeadSquared field mappings)
  isRequired: text("is_required").notNull().default("false"), // 'true' | 'false' - Whether user must answer before continuing
  multipleChoiceOptions: text("multiple_choice_options"), // JSON array of options for multiple_choice type
  
  // Tool integration
  toolTrigger: text("tool_trigger"), // Optional tool to trigger after this step: 'capture_lead' | 'book_appointment' | 'get_products' | null
  toolParameters: text("tool_parameters"), // JSON object of tool parameters to pass
  
  // Branching logic (conditional routing)
  branchingCondition: text("branching_condition"), // JSON object: { "routes": [{ "matchType": "contains", "matchValue": "MBA", "targetStepId": "uuid", "label": "If MBA" }], "defaultNextStepId": null }
  
  // Exit on answer - stops journey when specific answer is selected
  exitOnValue: text("exit_on_value"), // The answer value that triggers journey exit (e.g., "No")
  exitMessage: text("exit_message"), // Message to show when journey exits early
  
  // Skip to step - jump to specific step when specific answer is selected
  skipOnValue: text("skip_on_value"), // The answer value that triggers step skip (e.g., "No")
  skipToStepIndex: integer("skip_to_step_index"), // The step order to skip to (e.g., 5)
  
  // Conditional step - only shown when explicitly skipped to, not during normal progression
  isConditional: text("is_conditional").notNull().default("false"), // 'true' | 'false'

  // 'true': the lead goes to the CRM only once the visitor has answered this question or finished the
  // journey (leadCapture/journeyCrmGate.ts). One step per journey at most; none = sent as soon as it's ready.
  crmSyncAfter: text("crm_sync_after").notNull().default("false"),
  
  // Journey Complete step configuration
  completionButtonText: text("completion_button_text"), // Button text for "Continue Exploring" or similar
  
  // Help text and placeholders
  placeholderText: text("placeholder_text"), // Placeholder for input field
  helpText: text("help_text"), // Additional guidance for user

  // Set on a group journey copy's steps (account_group_journey_steps.id) so publishes update them in place.
  groupStepId: varchar("group_step_id"),
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Journey Responses - User answers to journey questions
export const journeyResponses = pgTable("journey_responses", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  sessionId: varchar("session_id").notNull().references(() => journeySessions.id, { onDelete: "cascade" }), // Direct link to journey session
  journeyId: varchar("journey_id").notNull().references(() => conversationJourneys.id, { onDelete: "cascade" }),
  conversationId: varchar("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  stepId: varchar("step_id").notNull().references(() => journeySteps.id, { onDelete: "cascade" }),
  
  response: text("response").notNull(), // User's answer to the question
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Journey Sessions - Persistent state for active journey sessions (survives reconnects/restarts)
export const journeySessions = pgTable("journey_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  journeyId: varchar("journey_id").notNull().references(() => conversationJourneys.id, { onDelete: "cascade" }),
  conversationId: varchar("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull(), // User identifier (can be authenticated user or session-based ID)
  
  // Journey state
  currentStepIndex: numeric("current_step_index", { precision: 5, scale: 0 }).notNull().default("0"),
  completed: text("completed").notNull().default("false"), // 'true' | 'false'
  completedAt: timestamp("completed_at"),
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  conversationIdx: index("journey_sessions_conversation_idx").on(table.conversationId),
  businessCreatedIdx: index("journey_sessions_business_created_idx").on(table.businessAccountId, table.createdAt),
}));

// Visitor Daily Stats - Lightweight daily summary of visitor activity
export const visitorDailyStats = pgTable("visitor_daily_stats", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  openedChatCount: integer("opened_chat_count").notNull().default(0),
  desktopCount: integer("desktop_count").notNull().default(0),
  mobileCount: integer("mobile_count").notNull().default(0),
  tabletCount: integer("tablet_count").notNull().default(0),
  topCountries: jsonb("top_countries").$type<Array<{ country: string; count: number }>>().default([]),
  topCities: jsonb("top_cities").$type<Array<{ city: string; count: number }>>().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessDateIdx: uniqueIndex("visitor_daily_stats_business_date_idx").on(table.businessAccountId, table.date),
}));

// Where the website chat really runs: one row per account + site (host, without "www."), from the
// page address the widget reports when it loads. Our own portal, localhost and test hosts are left
// out (server/lib/embedHosts.ts). Shown on the super admin Accounts list.
export const widgetEmbedHosts = pgTable("widget_embed_hosts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  host: text("host").notNull(),
  lastPageUrl: text("last_page_url"),
  firstSeenAt: timestamp("first_seen_at").notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at").notNull().defaultNow(),
}, (table) => ({
  businessHostIdx: uniqueIndex("widget_embed_hosts_business_host_idx").on(table.businessAccountId, table.host),
}));
export type WidgetEmbedHost = typeof widgetEmbedHosts.$inferSelect;

// AI Suggestions - AI-generated suggestions for improving chatbot based on conversation analysis
export const aiSuggestions = pgTable("ai_suggestions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  
  // Suggestion details
  type: text("type").notNull(), // 'faq', 'training', 'journey', 'product', 'personality'
  title: text("title").notNull(),
  description: text("description").notNull(),
  suggestedContent: jsonb("suggested_content"), // The actual FAQ/instruction/journey template/etc
  
  // Supporting data
  conversationCount: numeric("conversation_count", { precision: 10, scale: 0 }).default("0"), // How many conversations led to this
  confidence: numeric("confidence", { precision: 5, scale: 2 }).default("0"), // AI confidence 0-100
  priority: text("priority").default("medium"), // 'high', 'medium', 'low'
  
  // Supporting evidence
  exampleQuestions: jsonb("example_questions"), // Array of example questions that led to this suggestion
  conversationIds: jsonb("conversation_ids"), // Array of conversation IDs that support this
  
  // Status
  status: text("status").notNull().default("pending"), // 'pending', 'accepted', 'dismissed'
  acceptedAt: timestamp("accepted_at"),
  acceptedBy: varchar("accepted_by").references(() => users.id, { onDelete: "set null" }),
  dismissedAt: timestamp("dismissed_at"),
  dismissedBy: varchar("dismissed_by").references(() => users.id, { onDelete: "set null" }),
  dismissReason: text("dismiss_reason"),
  
  // Impact tracking (populated after acceptance)
  impactMetrics: jsonb("impact_metrics"), // { questionsReduced: 10, satisfactionIncrease: 5, etc }
  implementedId: varchar("implemented_id"), // ID of created FAQ/training/etc
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Account Groups - Link multiple business accounts together for unified access
export const accountGroups = pgTable("account_groups", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(), // Group name (e.g., "My Businesses", "Company Group")
  ownerUserId: varchar("owner_user_id").notNull().references(() => users.id, { onDelete: "cascade" }), // The user who owns/created this group
  primaryHasFullAccess: text("primary_has_full_access").notNull().default("false"), // 'true' | 'false' - Primary account holder can access all linked accounts
  leadsTableColumns: jsonb("leads_table_columns"), // group admin Leads table: chosen columns in order (null = default), like business_accounts.leads_table_columns
  whatsappLeadsTableColumns: jsonb("whatsapp_leads_table_columns"), // group admin WhatsApp leads table: columns shown (null = all)
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Account Group Members - Track which business accounts belong to which group
export const accountGroupMembers = pgTable("account_group_members", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  groupId: varchar("group_id").notNull().references(() => accountGroups.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  isPrimary: text("is_primary").notNull().default("false"), // 'true' | 'false' - Is this the primary account for the group
  addedAt: timestamp("added_at").notNull().defaultNow(),
});

// Account Group Admins - Users who can view aggregated data across an account group (CRM-style access)
export const accountGroupAdmins = pgTable("account_group_admins", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  groupId: varchar("group_id").notNull().references(() => accountGroups.id, { onDelete: "cascade" }),
  canViewConversations: text("can_view_conversations").notNull().default("true"), // 'true' | 'false'
  canViewLeads: text("can_view_leads").notNull().default("true"), // 'true' | 'false'
  canViewAnalytics: text("can_view_analytics").notNull().default("true"), // 'true' | 'false'
  canExportData: text("can_export_data").notNull().default("false"), // 'true' | 'false'
  canSyncLeads: text("can_sync_leads").notNull().default("false"), // 'true' | 'false' - Can push the group's leads to each account's CRM (LeadSquared/Salesforce)
  canDeleteData: text("can_delete_data").notNull().default("false"), // 'true' | 'false' - Can permanently delete the group's leads and conversations
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("account_group_admins_user_idx").on(table.userId),
  index("account_group_admins_group_idx").on(table.groupId),
]);

// Account Group Training - Store group-level training configuration for bulk application to member accounts
export const accountGroupTraining = pgTable("account_group_training", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  groupId: varchar("group_id").notNull().references(() => accountGroups.id, { onDelete: "cascade" }).unique(),
  customInstructions: text("custom_instructions"), // JSON array of training instructions [{id, text, type, keywords}]
  leadTrainingConfig: jsonb("lead_training_config"), // Lead capture configuration {fields: [...], fallbackTemplate: ...}
  fallbackTemplate: text("fallback_template"), // Custom fallback message template
  lastPublishedAt: timestamp("last_published_at"), // When this was last pushed to member accounts
  lastPublishedBy: varchar("last_published_by").references(() => users.id, { onDelete: "set null" }),
  // LeadSquared integration settings for group-level configuration
  leadsquaredHost: text("leadsquared_host"), // e.g., 'https://api-in21.leadsquared.com'
  leadsquaredAccessKey: text("leadsquared_access_key"),
  leadsquaredSecretKey: text("leadsquared_secret_key"),
  leadsquaredEnabled: text("leadsquared_enabled").default("false"), // 'true' | 'false'
  leadsquaredConnectionType: text("leadsquared_connection_type").notNull().default("api"), // 'api' | 'uds'
  leadsquaredUdsWebhookUrl: text("leadsquared_uds_webhook_url"),
  leadsquaredUdsKey: text("leadsquared_uds_key"), // encrypted
  leadsquaredLastAppliedAt: timestamp("leadsquared_last_applied_at"), // When LSQ settings were last pushed to member accounts
  // Menu Builder settings for group-level configuration
  menuConfig: jsonb("menu_config"), // Menu config: {enabled, welcomeMessage, avatarUrl, persistentCtaEnabled, persistentCtaLabel, persistentCtaAction, persistentCtaValue}
  menuItems: jsonb("menu_items"), // JSON array of menu items: [{id, label, icon, iconColor, description, itemType, actionValue, order, parentId}]
  menuLastAppliedAt: timestamp("menu_last_applied_at"), // When menu settings were last pushed to member accounts
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("account_group_training_group_idx").on(table.groupId),
]);

// Account Group LeadSquared Field Mappings - Store group-level LSQ field mappings for bulk application
export const accountGroupLeadsquaredFieldMappings = pgTable("account_group_leadsquared_field_mappings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  groupId: varchar("group_id").notNull().references(() => accountGroups.id, { onDelete: "cascade" }),
  leadsquaredField: text("leadsquared_field").notNull(), // LeadSquared attribute name, e.g., "FirstName", "mx_City"
  sourceType: text("source_type").notNull(), // 'dynamic' | 'custom'
  sourceField: text("source_field"), // For dynamic: 'lead.name', 'session.city', 'business.name', etc.
  customValue: text("custom_value"), // For custom: static value like "AI Chroney"
  fallbackValue: text("fallback_value"), // For dynamic: value to use when dynamic data is empty
  phoneCountryCode: text("phone_country_code"), // see leadsquaredFieldMappings.phoneCountryCode
  phoneCodeStyle: text("phone_code_style"),
  displayName: text("display_name").notNull(), // Friendly name shown in UI, e.g., "Full Name", "City"
  isEnabled: text("is_enabled").notNull().default("true"), // 'true' | 'false'
  sortOrder: integer("sort_order").notNull().default(0), // For ordering in UI
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("account_group_lsq_mappings_group_idx").on(table.groupId),
]);

// Account Group Journeys - Group-level journey templates that can be published to member accounts
export const accountGroupJourneys = pgTable("account_group_journeys", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  groupId: varchar("group_id").notNull().references(() => accountGroups.id, { onDelete: "cascade" }),
  
  name: text("name").notNull(),
  description: text("description"),
  templateType: text("template_type").notNull().default("custom"),
  
  journeyType: text("journey_type").notNull().default("conversational"),
  
  status: text("status").notNull().default("active"),
  isDefault: text("is_default").notNull().default("false"),
  triggerMode: text("trigger_mode").notNull().default("manual"),
  triggerKeywords: text("trigger_keywords"),
  startFromScratch: text("start_from_scratch").notNull().default("false"),
  endMode: text("end_mode").notNull().default("chat"), // same as conversation_journeys.end_mode
  
  conversationalGuidelines: text("conversational_guidelines"),
  
  totalStarts: numeric("total_starts", { precision: 10, scale: 0 }).notNull().default("0"),
  totalCompletions: numeric("total_completions", { precision: 10, scale: 0 }).notNull().default("0"),
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("account_group_journeys_group_idx").on(table.groupId),
]);

// Account Group Journey Steps - Steps for group-level journeys
export const accountGroupJourneySteps = pgTable("account_group_journey_steps", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  journeyId: varchar("journey_id").notNull().references(() => accountGroupJourneys.id, { onDelete: "cascade" }),
  
  stepOrder: numeric("step_order", { precision: 5, scale: 0 }).notNull(),
  questionText: text("question_text").notNull(),
  questionType: text("question_type").notNull().default("text"),
  
  fieldName: text("field_name"),
  crmFieldKey: text("crm_field_key"), // same as journey_steps.crm_field_key (journey.<key> in LeadSquared mappings)
  isRequired: text("is_required").notNull().default("false"),
  multipleChoiceOptions: text("multiple_choice_options"),
  
  toolTrigger: text("tool_trigger"),
  toolParameters: text("tool_parameters"),
  
  branchingCondition: text("branching_condition"),
  
  exitOnValue: text("exit_on_value"),
  exitMessage: text("exit_message"),
  
  skipOnValue: text("skip_on_value"),
  skipToStepIndex: integer("skip_to_step_index"),
  
  isConditional: text("is_conditional").notNull().default("false"),
  
  completionButtonText: text("completion_button_text"),
  
  placeholderText: text("placeholder_text"),
  helpText: text("help_text"),
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Account Group Extra Settings - Group-level settings for response length, chat behavior, and nudges
export const accountGroupExtraSettings = pgTable("account_group_extra_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  groupId: varchar("group_id").notNull().references(() => accountGroups.id, { onDelete: "cascade" }),

  responseLength: text("response_length").notNull().default("balanced"),

  autoOpenChat: text("auto_open_chat").notNull().default("false"),
  openingSoundEnabled: text("opening_sound_enabled").notNull().default("true"),
  openingSoundStyle: text("opening_sound_style").notNull().default("chime"),

  inactivityNudgeEnabled: text("inactivity_nudge_enabled").notNull().default("true"),
  inactivityNudgeDelay: numeric("inactivity_nudge_delay", { precision: 5, scale: 0 }).notNull().default("90"),
  inactivityNudgeMessage: text("inactivity_nudge_message").notNull().default("Still there? Let me know if you need any help!"),
  smartNudgeEnabled: text("smart_nudge_enabled").notNull().default("false"),

  messageNudgeEnabled: text("message_nudge_enabled").notNull().default("false"),
  messageNudgeItems: jsonb("message_nudge_items"), // Same shape as widget_settings (see shared/messageNudges.ts)
  // The nudges above the chat button for every account: 'own' | 'chat' | 'off'; null = saved before the choice (see shared/popupBubble.ts)
  bubbleStyle: text("bubble_style"),

  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("account_group_extra_settings_group_idx").on(table.groupId),
]);

// Copy settings (account group page): each copy between accounts, with the old values so it can be undone.
export const settingsCopyLog = pgTable("settings_copy_log", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  groupId: varchar("group_id").notNull().references(() => accountGroups.id, { onDelete: "cascade" }),
  sourceAccountId: varchar("source_account_id").notNull(),
  sourceName: text("source_name").notNull(),
  request: jsonb("request").notNull(), // What was asked for (see CopyRequest in shared/settingsCopy.ts)
  results: jsonb("results").notNull().default(sql`'[]'::jsonb`), // Per account: what changed, warnings, errors
  snapshots: jsonb("snapshots").notNull().default(sql`'{}'::jsonb`), // Per account: the old values, for undo
  createdBy: varchar("created_by"),
  createdByName: text("created_by_name"),
  undoneAt: timestamp("undone_at"),
  undoneByName: text("undone_by_name"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("settings_copy_log_group_idx").on(table.groupId, table.createdAt),
]);

// Model Pricing - Store current OpenAI pricing for cost calculation
export const modelPricing = pgTable("model_pricing", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  model: text("model").notNull().unique(), // 'gpt-4o-mini', 'gpt-4o', 'gpt-4o-vision', 'gpt-realtime-mini', etc
  inputCostPer1k: numeric("input_cost_per_1k", { precision: 10, scale: 6 }).notNull(), // Cost per 1000 TEXT input tokens (in USD)
  outputCostPer1k: numeric("output_cost_per_1k", { precision: 10, scale: 6 }).notNull(), // Cost per 1000 TEXT output tokens (in USD)
  // Realtime/audio models bill audio tokens at a very different rate than text
  // (audio is ~17x text on gpt-realtime-mini), and cached input is far cheaper
  // than fresh input. These are nullable: when a model has no audio or cache
  // rate, cost falls back to the text rates above, so text-only models behave
  // exactly as they did before these columns existed.
  cachedInputCostPer1k: numeric("cached_input_cost_per_1k", { precision: 10, scale: 6 }), // Cost per 1000 cached TEXT input tokens
  audioInputCostPer1k: numeric("audio_input_cost_per_1k", { precision: 10, scale: 6 }), // Cost per 1000 AUDIO input tokens
  audioCachedInputCostPer1k: numeric("audio_cached_input_cost_per_1k", { precision: 10, scale: 6 }), // Cost per 1000 cached AUDIO input tokens
  audioOutputCostPer1k: numeric("audio_output_cost_per_1k", { precision: 10, scale: 6 }), // Cost per 1000 AUDIO output tokens
  effectiveDate: timestamp("effective_date").notNull().defaultNow(), // When this pricing became effective
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// AI Usage Events - Event-level logging of all AI operations
export const aiUsageEvents = pgTable("ai_usage_events", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  category: text("category").notNull(), // 'chat', 'website_analysis', 'document_analysis', 'image_search', 'voice_mode'
  model: text("model").notNull(), // 'gpt-4o-mini', 'gpt-4o', 'gpt-4o-vision', 'gpt-realtime-2.1-mini'
  tokensInput: numeric("tokens_input", { precision: 10, scale: 0 }).notNull().default("0"), // TOTAL input tokens (text + audio, including cached)
  tokensOutput: numeric("tokens_output", { precision: 10, scale: 0 }).notNull().default("0"), // TOTAL output tokens (text + audio)
  // Modality/cache breakdown. These are SUBSETS of the totals above, not
  // additions to them, so existing sums over tokens_input/tokens_output stay
  // correct. Zero for text-only models; populated for realtime voice, where
  // audio tokens cost ~17x text tokens and must be priced separately.
  tokensInputAudio: numeric("tokens_input_audio", { precision: 10, scale: 0 }).notNull().default("0"), // Audio portion of tokens_input
  tokensOutputAudio: numeric("tokens_output_audio", { precision: 10, scale: 0 }).notNull().default("0"), // Audio portion of tokens_output
  tokensInputCached: numeric("tokens_input_cached", { precision: 10, scale: 0 }).notNull().default("0"), // Cached portion of tokens_input (text + audio)
  tokensInputCachedAudio: numeric("tokens_input_cached_audio", { precision: 10, scale: 0 }).notNull().default("0"), // Audio portion of tokens_input_cached
  costUsd: numeric("cost_usd", { precision: 10, scale: 6 }).notNull().default("0"), // Calculated cost in USD
  metadata: jsonb("metadata"), // Additional context (conversation_id, feature, etc)
  occurredAt: timestamp("occurred_at").notNull().defaultNow(), // When this usage occurred
}, (table) => ({
  businessOccurredIdx: index("ai_usage_events_business_occurred_idx").on(table.businessAccountId, table.occurredAt),
}));

// AI Usage Daily - Aggregated daily summaries for fast reporting
export const aiUsageDaily = pgTable("ai_usage_daily", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  date: timestamp("date").notNull(), // Date for this summary (midnight UTC)
  category: text("category").notNull(), // 'chat', 'website_analysis', 'document_analysis', 'image_search', 'voice_mode'
  tokensInput: numeric("tokens_input", { precision: 15, scale: 0 }).notNull().default("0"), // Total input tokens for this day
  tokensOutput: numeric("tokens_output", { precision: 15, scale: 0 }).notNull().default("0"), // Total output tokens for this day
  costUsd: numeric("cost_usd", { precision: 10, scale: 6 }).notNull().default("0"), // Total cost in USD for this day
  eventCount: numeric("event_count", { precision: 10, scale: 0 }).notNull().default("0"), // Number of events aggregated
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// AI Usage Limits - optional monthly AI spend limit per business account (set by super admins).
// No row = no limit. Months are calendar months in IST (Asia/Kolkata), see server/services/aiBudgetService.ts.
export const aiUsageLimits = pgTable("ai_usage_limits", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }).unique(),
  monthlyLimitUsd: numeric("monthly_limit_usd", { precision: 12, scale: 2 }).notNull(),
  warnAtPercent: integer("warn_at_percent").notNull().default(80),
  action: text("action").notNull().default("warn"), // 'warn' | 'block'
  // IST month ("YYYY-MM") in which the warn / 100% event was last recorded (once per threshold per month).
  warnNotifiedMonth: text("warn_notified_month"),
  limitNotifiedMonth: text("limit_notified_month"),
  updatedBy: varchar("updated_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type AiUsageLimit = typeof aiUsageLimits.$inferSelect;

// ── Live AI avatar ────────────────────────────────────────────────────────────
// Per-business avatar settings. Only super admins edit these (commercial add-on);
// business users may read the status. OFF by default: no row = avatar disabled.
// Platform-level provider API keys live in system_settings (encrypted), never here.
export const avatarBusinessSettings = pgTable("avatar_business_settings", {
  businessAccountId: varchar("business_account_id").primaryKey().references(() => businessAccounts.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  provider: varchar("provider", { length: 32 }).notNull().default("heygen_liveavatar"), // 'heygen_liveavatar' | 'anam' (| 'fake' in development only)
  avatarId: text("avatar_id"), // HeyGen LiveAvatar avatar_id / Anam avatarId
  providerOptions: jsonb("provider_options").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  displayName: varchar("display_name", { length: 80 }),
  styleHint: varchar("style_hint", { length: 20 }).notNull().default("realistic"), // 'realistic' | 'stylised'
  // 'female' | 'male' | null (null = follow the voice). Hindi & co. conjugate by the speaker's gender.
  avatarGender: varchar("avatar_gender", { length: 10 }),
  disclosureEnabled: boolean("disclosure_enabled").notNull().default(true),
  disclosureText: text("disclosure_text"), // null = default "Hi, I'm {name}, an AI assistant…"
  monthlyMinuteCap: integer("monthly_minute_cap").notNull().default(60),
  maxConcurrentSessions: integer("max_concurrent_sessions").notNull().default(2),
  maxSessionMinutes: integer("max_session_minutes").notNull().default(10),
  idleTimeoutSeconds: integer("idle_timeout_seconds").notNull().default(60),
  // "Video call" settings: background sound, speaking pace, the avatar's voice and opening line,
  // thinking sounds, captions, interruptions, idle nudge, video hours, voice-only fallback and
  // hand-off (shared/videoCall.ts; {} = defaults).
  videoCall: jsonb("video_call").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  // This business's own provider API keys, one per provider:
  //   { [provider]: { enc: <encryptionService ciphertext>, last4, updatedAt, updatedBy } }
  // Raw keys are never returned by any API; only "set / not set" and a ••••last4 mask.
  apiKeys: jsonb("api_keys").$type<Record<string, { enc: string; last4: string; updatedAt: string; updatedBy?: string | null }>>().notNull().default(sql`'{}'::jsonb`),
  // Commercial choice: fall back to the PLATFORM key (we pay the provider) when
  // the business has no key of its own. Off by default.
  allowPlatformKey: boolean("allow_platform_key").notNull().default(false),
  voiceNote: text("voice_note"),
  commercialNotes: text("commercial_notes"),
  parentalConsentConfirmed: boolean("parental_consent_confirmed").notNull().default(false),
  parentalConsentConfirmedBy: varchar("parental_consent_confirmed_by"),
  parentalConsentConfirmedAt: timestamp("parental_consent_confirmed_at"),
  updatedBy: varchar("updated_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type AvatarBusinessSettings = typeof avatarBusinessSettings.$inferSelect;

// ── AI Calling (phone calls by the AI; gated by businessAccounts.aiCallingEnabled) ──────────
// One row per business. Provider secrets are encrypted ({ enc, last4, updatedAt, updatedBy },
// same shape as avatar keys) and never returned by an API. See shared/aiCalling.ts.
export const aiCallingSettings = pgTable("ai_calling_settings", {
  businessAccountId: varchar("business_account_id").primaryKey().references(() => businessAccounts.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  provider: varchar("provider", { length: 32 }).notNull().default("simulator"), // 'exotel' | 'plivo' | 'simulator'
  exotelAccountSid: text("exotel_account_sid"),
  exotelSubdomain: text("exotel_subdomain").notNull().default("api.in.exotel.com"),
  exotelCallerId: text("exotel_caller_id"),
  exotelFlowAppId: text("exotel_flow_app_id"),
  exotelApiKey: jsonb("exotel_api_key").$type<{ enc: string; last4: string; updatedAt: string; updatedBy?: string | null }>(),
  exotelApiToken: jsonb("exotel_api_token").$type<{ enc: string; last4: string; updatedAt: string; updatedBy?: string | null }>(),
  exotelVerifiedAt: timestamp("exotel_verified_at"),
  // Plivo (provider 'plivo'): Auth ID + encrypted Auth Token from the Plivo console, and the Plivo number
  // used as the caller ID (+E.164).
  plivoAuthId: text("plivo_auth_id"),
  plivoAuthToken: jsonb("plivo_auth_token").$type<{ enc: string; last4: string; updatedAt: string; updatedBy?: string | null }>(),
  plivoNumber: text("plivo_number"),
  plivoVerifiedAt: timestamp("plivo_verified_at"),
  // Secret path segment of the inbound stream URL given to Exotel (identifies the business).
  inboundKey: varchar("inbound_key", { length: 64 }),
  // Public https base of this server, captured when settings are saved (used to build webhook / stream URLs
  // from background jobs when PUBLIC_BASE_URL is not set).
  publicBaseUrl: text("public_base_url"),
  autoCallLeads: boolean("auto_call_leads").notNull().default(false),
  autoCallDelayMinutes: integer("auto_call_delay_minutes").notNull().default(2),
  autoCallSources: jsonb("auto_call_sources").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  consentMode: varchar("consent_mode", { length: 32 }).notNull().default("explicit"), // 'explicit' | 'business_attested'
  consentAttestedAt: timestamp("consent_attested_at"),
  consentAttestedBy: varchar("consent_attested_by"),
  callingHours: jsonb("calling_hours").$type<{ start: string; end: string; days: number[]; timezone: string }>(),
  maxAttempts: integer("max_attempts").notNull().default(3),
  retryGapMinutes: integer("retry_gap_minutes").notNull().default(120),
  maxCallMinutes: integer("max_call_minutes").notNull().default(5),
  monthlyMinuteLimit: integer("monthly_minute_limit"), // null = no business limit (super admin may still cap)
  concurrentCallLimit: integer("concurrent_call_limit").notNull().default(2),
  recordCalls: boolean("record_calls").notNull().default(true),
  transferNumber: text("transfer_number"),
  callPurpose: text("call_purpose"),
  // Purpose for calls TO the business (inbound); null = DEFAULT_INBOUND_CALL_PURPOSE.
  inboundCallPurpose: text("inbound_call_purpose"),
  openingLine: text("opening_line"),
  inboundGreeting: text("inbound_greeting"),
  // How the AI sounds on calls: its name, speaking speed (percent of normal) and a quiet background
  // sound under the call ('none' | 'call_centre').
  assistantName: text("assistant_name"),
  speakingSpeed: integer("speaking_speed").notNull().default(90),
  backgroundSound: varchar("background_sound", { length: 32 }).notNull().default("none"),
  // A short "Okay…" / "जी, देखिए…" while the answer is prepared, so the caller isn't left in silence (off by default).
  quickAcknowledgement: boolean("quick_acknowledgement").notNull().default(false),
  // The voice on calls ("shimmer", "el:<ElevenLabs voice id>"); null = the website chat widget's voice.
  voiceSelection: text("voice_selection"),
  whatsappFollowUp: boolean("whatsapp_follow_up").notNull().default(false),
  whatsappFollowUpTemplateId: varchar("whatsapp_follow_up_template_id"),
  updatedBy: varchar("updated_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  inboundKeyIdx: uniqueIndex("ai_calling_settings_inbound_key_idx").on(table.inboundKey),
}));

export type AiCallingSettingsRow = typeof aiCallingSettings.$inferSelect;

// One row per call attempt (outbound or inbound). The transcript lives in the linked
// conversation (messages), like voice-mode chats.
export const aiCalls = pgTable("ai_calls", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  direction: varchar("direction", { length: 16 }).notNull(), // 'outbound' | 'inbound'
  status: varchar("status", { length: 24 }).notNull().default("queued"), // CallStatus
  trigger: varchar("trigger", { length: 24 }).notNull(), // CallTrigger
  provider: varchar("provider", { length: 32 }).notNull(), // CallProviderId
  phone: text("phone").notNull(), // customer number, +E.164
  callerId: text("caller_id"),
  leadId: varchar("lead_id").references(() => leads.id, { onDelete: "set null" }),
  conversationId: varchar("conversation_id"), // identifier (voice conversations may be cleaned up)
  providerCallSid: text("provider_call_sid"),
  providerStreamSid: text("provider_stream_sid"),
  attempt: integer("attempt").notNull().default(1),
  // Previous attempt of the same lead call (retries chain back to the first).
  parentCallId: varchar("parent_call_id"),
  scheduledAt: timestamp("scheduled_at"), // when it may be placed (queued)
  claimedAt: timestamp("claimed_at"), // dialer claim (stale-claim recovery)
  startedAt: timestamp("started_at"), // handed to the provider
  answeredAt: timestamp("answered_at"),
  endedAt: timestamp("ended_at"),
  durationSec: integer("duration_sec"), // talk time (answered → ended)
  billedSeconds: integer("billed_seconds"), // our metering
  recordingUrl: text("recording_url"), // provider URL — served to staff only through our proxy
  outcome: varchar("outcome", { length: 32 }), // CallOutcome
  outcomeNote: text("outcome_note"),
  summary: text("summary"),
  capturedFields: jsonb("captured_fields").$type<Record<string, string>>(),
  callbackAt: timestamp("callback_at"), // customer asked to be called back at this time
  endReason: text("end_reason"), // e.g. 'ai_ended', 'customer_hung_up', 'max_duration', 'silence', 'voicemail', 'do_not_call', 'outside_hours'…
  transferred: boolean("transferred").notNull().default(false),
  errorMessage: text("error_message"),
  followUpSentAt: timestamp("follow_up_sent_at"),
  // The WhatsApp follow-up after the call: template, MSG91 message id (delivery receipts key on it)
  // and how far it got ('sent' | 'delivered' | 'read' | 'failed').
  followUpTemplate: text("follow_up_template"),
  followUpMessageId: varchar("follow_up_message_id", { length: 128 }),
  followUpStatus: varchar("follow_up_status", { length: 16 }),
  followUpDeliveredAt: timestamp("follow_up_delivered_at"),
  followUpReadAt: timestamp("follow_up_read_at"),
  followUpError: text("follow_up_error"),
  postProcessedAt: timestamp("post_processed_at"),
  requestedBy: varchar("requested_by"), // staff user for manual calls
  metadata: jsonb("metadata").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  bizCreatedIdx: index("ai_calls_biz_created_idx").on(table.businessAccountId, table.createdAt),
  statusScheduledIdx: index("ai_calls_status_scheduled_idx").on(table.status, table.scheduledAt),
  leadIdx: index("ai_calls_lead_idx").on(table.leadId),
  providerSidIdx: index("ai_calls_provider_sid_idx").on(table.provider, table.providerCallSid),
  followUpMsgIdx: index("ai_calls_follow_up_msg_idx").on(table.businessAccountId, table.followUpMessageId),
}));

export type AiCall = typeof aiCalls.$inferSelect;

// The AI-written "story so far" for a lead (shared/leadTimeline.ts LeadStory), cached per lead and
// rewritten when the person does something new on any channel (last_event_at is the newest event
// it covered).
export const leadStories = pgTable("lead_stories", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  leadKey: varchar("lead_key", { length: 80 }).notNull(), // "website:<id>" | "whatsapp:<id>"
  // Whichever lead it is about; deleting the lead (any path, incl. retention) deletes its story.
  websiteLeadId: varchar("website_lead_id").references(() => leads.id, { onDelete: "cascade" }),
  whatsappLeadId: varchar("whatsapp_lead_id").references(() => whatsappLeads.id, { onDelete: "cascade" }),
  story: jsonb("story").$type<Record<string, unknown>>().notNull(),
  lastEventAt: timestamp("last_event_at"),
  generatedAt: timestamp("generated_at").notNull().defaultNow(),
}, (table) => ({
  leadUnique: uniqueIndex("lead_stories_lead_unique").on(table.businessAccountId, table.leadKey),
}));

// Numbers the AI must never call for this business (asked not to be called, added by staff…).
export const aiCallDoNotCall = pgTable("ai_call_do_not_call", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  phone: text("phone").notNull(), // +E.164
  reason: text("reason"),
  source: varchar("source", { length: 24 }).notNull().default("staff"), // 'call' | 'staff' | 'import'
  callId: varchar("call_id"),
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  bizPhoneUnique: uniqueIndex("ai_call_dnc_biz_phone_unique").on(table.businessAccountId, table.phone),
}));

export type AiCallDoNotCall = typeof aiCallDoNotCall.$inferSelect;

// One row per avatar session (started only when a visitor taps the avatar button).
// billed_seconds is OUR metering (per second); monthly totals are summed per IST month.
// AI reply-language setting (one row per business; absent = "any language", as before).
// The value is validated by server/services/language/languagePolicy.ts (AiLanguageSettings).
export const aiLanguageSettings = pgTable("ai_language_settings", {
  businessAccountId: varchar("business_account_id").primaryKey().references(() => businessAccounts.id, { onDelete: "cascade" }),
  settings: jsonb("settings").notNull(),
  updatedBy: varchar("updated_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type AiLanguageSettingsRow = typeof aiLanguageSettings.$inferSelect;

export const avatarSessions = pgTable("avatar_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  // Identifier, not a FK: empty voice conversations are deleted on cleanup while
  // the avatar usage row remains valid billing data.
  conversationId: varchar("conversation_id"),
  visitorId: varchar("visitor_id", { length: 255 }),
  provider: varchar("provider", { length: 32 }).notNull(),
  providerSessionId: text("provider_session_id"),
  status: varchar("status", { length: 16 }).notNull().default("starting"), // 'starting' | 'active' | 'ended'
  startedAt: timestamp("started_at").notNull().defaultNow(),
  connectedAt: timestamp("connected_at"),
  lastHeartbeatAt: timestamp("last_heartbeat_at"),
  endedAt: timestamp("ended_at"),
  billedSeconds: integer("billed_seconds").notNull().default(0),
  endReason: varchar("end_reason", { length: 40 }),
  costUsd: numeric("cost_usd", { precision: 10, scale: 6 }).notNull().default("0"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>(),
}, (table) => ({
  businessStartedIdx: index("avatar_sessions_business_started_idx").on(table.businessAccountId, table.startedAt),
  openIdx: index("avatar_sessions_open_idx").on(table.businessAccountId).where(sql`${table.endedAt} is null`),
}));

export type AvatarSession = typeof avatarSessions.$inferSelect;

// ── AI Tutor (TopScholar / K12) ───────────────────────────────────────────────────────
// A teacher-like tutor inside the chat widget: lessons from the chapter's own content with a
// live board synced to speech (server/services/tutor). Super admins switch it on per account;
// each student gets a daily allowance of tutor minutes. Video is governed by avatar settings.
export const tutorBusinessSettings = pgTable("tutor_business_settings", {
  businessAccountId: varchar("business_account_id").primaryKey().references(() => businessAccounts.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  dailyMinutesPerStudent: integer("daily_minutes_per_student").notNull().default(20),
  // The teacher: a name it introduces itself with, a voice per lesson language (accent matters:
  // an English voice reads Hindi badly), and how video is used. null / missing = defaults
  // (the widget's voice, the account's Live AI avatar).
  teacherName: text("teacher_name"),
  voiceByLanguage: jsonb("voice_by_language").$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
  avatarMode: varchar("avatar_mode", { length: 16 }).notNull().default("auto"), // 'auto' | 'voice'
  avatarId: varchar("avatar_id", { length: 200 }),
  // "Teach me this on the board" on answers in a doubt session (TopScholar raised doubts).
  doubtTeachingEnabled: boolean("doubt_teaching_enabled").notNull().default(false),
  updatedBy: varchar("updated_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
export type TutorBusinessSettings = typeof tutorBusinessSettings.$inferSelect;

// Tutor seconds used per student per day (day = date in Asia/Kolkata, "YYYY-MM-DD").
// student_key = the signed TopScholar studentId, else "visitor:<id>" (tester / anonymous).
export const tutorUsageDaily = pgTable("tutor_usage_daily", {
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  studentKey: text("student_key").notNull(),
  day: varchar("day", { length: 10 }).notNull(),
  secondsUsed: integer("seconds_used").notNull().default(0),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  usageUnique: uniqueIndex("tutor_usage_daily_unique_idx").on(table.businessAccountId, table.studentKey, table.day),
}));

// One row per tutoring session (lesson or doubts), for reporting and "continue where you left off".
export const tutorSessions = pgTable("tutor_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  conversationId: varchar("conversation_id"),
  studentKey: text("student_key").notNull(),
  cpIds: jsonb("cp_ids").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  chapter: text("chapter"),
  mode: varchar("mode", { length: 10 }).notNull().default("voice"), // 'voice' | 'video'
  kind: varchar("kind", { length: 10 }).notNull().default("lesson"), // 'lesson' | 'doubts'
  startedAt: timestamp("started_at").notNull().defaultNow(),
  endedAt: timestamp("ended_at"),
  secondsActive: integer("seconds_active").notNull().default(0),
  progress: jsonb("progress").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  checksCorrect: integer("checks_correct").notNull().default(0),
  checksTotal: integer("checks_total").notNull().default(0),
  endReason: varchar("end_reason", { length: 32 }),
}, (table) => ({
  studentIdx: index("tutor_sessions_student_idx").on(table.businessAccountId, table.studentKey, table.startedAt),
}));
export type TutorSession = typeof tutorSessions.$inferSelect;

// Lesson plans built from a chapter's content, shared by every student on that chapter.
// part = 'outline' or a section id. version_key = the content's live sync versions, so a
// resync of the chapter makes old plans miss naturally.
export const tutorLessonPlans = pgTable("tutor_lesson_plans", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  cpIdsHash: varchar("cp_ids_hash", { length: 64 }).notNull(),
  chapterNorm: text("chapter_norm").notNull(),
  language: varchar("language", { length: 16 }).notNull(),
  versionKey: text("version_key").notNull(),
  part: varchar("part", { length: 64 }).notNull(),
  planJson: jsonb("plan_json").$type<Record<string, unknown>>().notNull(),
  model: varchar("model", { length: 64 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  planUnique: uniqueIndex("tutor_lesson_plans_unique_idx").on(table.businessAccountId, table.cpIdsHash, table.chapterNorm, table.language, table.versionKey, table.part),
}));

// Behavioral Discount System Tables

// Intent Scores - Calculated purchase intent scores
export const intentScores = pgTable("intent_scores", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  visitorSessionId: varchar("visitor_session_id").notNull(),
  productId: varchar("product_id").references(() => products.id, { onDelete: "cascade" }), // Null for general site intent
  score: numeric("score", { precision: 5, scale: 2 }).notNull().default("0"), // 0-100 intent score
  signals: jsonb("signals"), // Breakdown of signals: { timeOnPage: 45, scrollDepth: 80, repeatVisits: 2, etc }
  lastUpdated: timestamp("last_updated").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("intent_scores_lookup_idx").on(table.businessAccountId, table.visitorSessionId, table.productId),
  index("intent_scores_threshold_idx").on(table.businessAccountId, table.score),
]);

// Discount Rules - Business configuration for smart discounts
export const discountRules = pgTable("discount_rules", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  productId: varchar("product_id").references(() => products.id, { onDelete: "cascade" }), // Null for site-wide discounts
  intentThreshold: integer("intent_threshold").notNull().default(70), // Trigger when score >= this value (50-100)
  discountPercentage: integer("discount_percentage").notNull(), // 5, 10, 15, etc (5-50)
  discountMessage: text("discount_message").notNull(), // Custom message template with {product} and {discount} placeholders
  cooldownMinutes: integer("cooldown_minutes").notNull().default(1440), // Wait time before offering again to same visitor (24 hours default)
  expiryMinutes: integer("expiry_minutes").notNull().default(60), // Discount valid for X minutes
  maxUsesPerVisitor: integer("max_uses_per_visitor").notNull().default(1), // How many times a visitor can get this discount
  isActive: boolean("is_active").notNull().default(true), // Whether this rule is currently enabled
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Discount Offers - Track generated discount offers
export const discountOffers = pgTable("discount_offers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  visitorSessionId: varchar("visitor_session_id").notNull(),
  discountRuleId: varchar("discount_rule_id").notNull().references(() => discountRules.id, { onDelete: "cascade" }),
  productId: varchar("product_id").references(() => products.id, { onDelete: "set null" }),
  discountCode: text("discount_code").notNull(), // Generated unique code (unique per business)
  discountPercentage: numeric("discount_percentage", { precision: 5, scale: 2 }).notNull(),
  intentScore: numeric("intent_score", { precision: 5, scale: 2 }), // Score at time of offer
  offeredAt: timestamp("offered_at").notNull().defaultNow(),
  expiresAt: timestamp("expires_at"), // When the offer expires
  redeemed: boolean("redeemed").notNull().default(false), // Redemption status
  redeemedAt: timestamp("redeemed_at"),
  revenueImpact: numeric("revenue_impact", { precision: 10, scale: 2 }).notNull().default("0"), // Order value if redeemed
}, (table) => [
  uniqueIndex("discount_offers_code_unique").on(table.businessAccountId, table.discountCode),
  index("discount_offers_offered_idx").on(table.businessAccountId, table.offeredAt),
  index("discount_offers_redeemed_idx").on(table.businessAccountId, table.redeemedAt),
]);

// Exit Intent Settings - Configuration for exit intent discount triggers
export const exitIntentSettings = pgTable("exit_intent_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().unique().references(() => businessAccounts.id, { onDelete: "cascade" }),
  isEnabled: boolean("is_enabled").notNull().default(false),
  requireCartItems: boolean("require_cart_items").notNull().default(true),
  mobileExitEnabled: boolean("mobile_exit_enabled").notNull().default(true),
  discountPercentage: integer("discount_percentage").notNull().default(10),
  discountMessage: text("discount_message").notNull().default("Wait! Before you go, here's a special {discount}% discount just for you!"),
  cooldownMinutes: integer("cooldown_minutes").notNull().default(1440),
  expiryMinutes: integer("expiry_minutes").notNull().default(30),
  maxUsesPerVisitor: integer("max_uses_per_visitor").notNull().default(1),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Idle Timeout Settings - Configuration for idle timeout discount triggers
export const idleTimeoutSettings = pgTable("idle_timeout_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().unique().references(() => businessAccounts.id, { onDelete: "cascade" }),
  isEnabled: boolean("is_enabled").notNull().default(false),
  requireCartItems: boolean("require_cart_items").notNull().default(true),
  idleTimeoutSeconds: integer("idle_timeout_seconds").notNull().default(120),
  discountPercentage: integer("discount_percentage").notNull().default(10),
  discountMessage: text("discount_message").notNull().default("Still thinking it over? Here's {discount}% off to help you decide!"),
  cooldownMinutes: integer("cooldown_minutes").notNull().default(1440),
  expiryMinutes: integer("expiry_minutes").notNull().default(30),
  maxUsesPerVisitor: integer("max_uses_per_visitor").notNull().default(1),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Urgency Offer Settings - Configuration for intent-based urgency discount offers
export const urgencyOfferSettings = pgTable("urgency_offer_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  
  name: text("name").notNull().default("Default Campaign"),
  priority: integer("priority").notNull().default(0),
  isEnabled: boolean("is_enabled").notNull().default(false),
  
  countdownDurationMinutes: integer("countdown_duration_minutes").notNull().default(10),
  
  discountType: text("discount_type").notNull().default("percentage"),
  discountValue: integer("discount_value").notNull().default(10),
  
  headline: text("headline").notNull().default("Limited Time Offer!"),
  description: text("description").notNull().default("We noticed you're interested! Here's a special discount just for you."),
  ctaButtonText: text("cta_button_text").notNull().default("Unlock Offer"),
  dismissButtonText: text("dismiss_button_text").notNull().default("Maybe later"),
  successMessage: text("success_message").notNull().default("Your discount code has been sent to your WhatsApp!"),
  
  phoneInputLabel: text("phone_input_label").notNull().default("Enter your WhatsApp number"),
  phoneInputPlaceholder: text("phone_input_placeholder").notNull().default("+1 234 567 8900"),
  requirePhone: boolean("require_phone").notNull().default(true),
  
  triggerMode: text("trigger_mode").notNull().default("intent"),
  triggerKeywords: text("trigger_keywords").default(""),
  
  intentThreshold: integer("intent_threshold").notNull().default(70),
  minMessagesBeforeTrigger: integer("min_messages_before_trigger").notNull().default(3),
  
  maxOffersPerVisitor: integer("max_offers_per_visitor").notNull().default(1),
  cooldownMinutes: integer("cooldown_minutes").notNull().default(30),
  showReminderAfterDismiss: boolean("show_reminder_after_dismiss").notNull().default(true),
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Urgency Offers - Track individual urgency offers shown to visitors
export const urgencyOffers = pgTable("urgency_offers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  campaignId: varchar("campaign_id").references(() => urgencyOfferSettings.id, { onDelete: "set null" }),
  visitorToken: text("visitor_token").notNull(),
  conversationId: varchar("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
  
  // Timer tracking (for persistence across refreshes)
  countdownStartedAt: timestamp("countdown_started_at").notNull().defaultNow(),
  countdownExpiresAt: timestamp("countdown_expires_at").notNull(),
  
  // Offer details (captured from settings at time of offer)
  discountType: text("discount_type").notNull(),
  discountValue: integer("discount_value").notNull(),
  discountCode: text("discount_code").notNull(), // Generated unique code
  
  // Phone redemption (WhatsApp-first)
  phoneNumber: text("phone_number"), // Captured when user redeems offer
  phoneCountryCode: text("phone_country_code"), // Country code for formatting
  
  // Status tracking
  status: text("status").notNull().default("active"), // 'active' | 'redeemed' | 'expired' | 'dismissed'
  dismissedAt: timestamp("dismissed_at"),
  redeemedAt: timestamp("redeemed_at"),
  expiredAt: timestamp("expired_at"),
  
  // AI intent data at time of trigger
  intentScore: numeric("intent_score", { precision: 5, scale: 2 }),
  triggerMessage: text("trigger_message"), // The message that triggered high intent detection
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("urgency_offers_visitor_idx").on(table.businessAccountId, table.visitorToken),
  index("urgency_offers_phone_idx").on(table.businessAccountId, table.phoneNumber),
  index("urgency_offers_status_idx").on(table.businessAccountId, table.status),
]);

// ERP Integration Tables

// ERP Configurations - Store client ERP connection details
export const erpConfigurations = pgTable("erp_configurations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().unique().references(() => businessAccounts.id, { onDelete: "cascade" }),
  
  // ERP connection details
  name: text("name").notNull(), // Display name for this ERP connection
  erpType: text("erp_type").notNull().default("generic"), // 'generic' | 'sap' | 'oracle' | 'microsoft_dynamics' | 'custom'
  baseUrl: text("base_url").notNull(), // ERP API base URL
  
  // Authentication (encrypted)
  authType: text("auth_type").notNull().default("api_key"), // 'api_key' | 'bearer_token' | 'oauth2' | 'basic'
  apiKey: text("api_key"), // Encrypted API key
  accessToken: text("access_token"), // Encrypted access token
  refreshToken: text("refresh_token"), // Encrypted refresh token (for OAuth2)
  tokenExpiresAt: timestamp("token_expires_at"), // When access token expires
  basicAuthUsername: text("basic_auth_username"), // For basic auth
  basicAuthPassword: text("basic_auth_password"), // Encrypted password for basic auth
  
  // API endpoints configuration
  productsEndpoint: text("products_endpoint").default("/products"), // Endpoint for product listing
  productDetailEndpoint: text("product_detail_endpoint").default("/products/{id}"), // Endpoint for single product
  categoriesEndpoint: text("categories_endpoint").default("/categories"), // Endpoint for categories
  deltaSyncEndpoint: text("delta_sync_endpoint"), // Endpoint for delta sync (products updated since timestamp)
  
  // Sync configuration
  syncEnabled: text("sync_enabled").notNull().default("true"), // 'true' | 'false'
  syncFrequencyHours: integer("sync_frequency_hours").notNull().default(12), // How often to sync (hours)
  fullSyncDayOfWeek: integer("full_sync_day_of_week").default(0), // 0=Sunday, 6=Saturday - day for full sync
  batchSize: integer("batch_size").notNull().default(500), // Products per batch during sync
  
  // Field mapping (JSON) - maps ERP fields to our standard fields
  fieldMapping: jsonb("field_mapping"), // { "erp_product_id": "id", "erp_name": "name", "erp_price": "price", ... }
  
  // Caching configuration
  cacheEnabled: text("cache_enabled").notNull().default("true"), // 'true' | 'false'
  cacheTtlMinutes: integer("cache_ttl_minutes").notNull().default(30), // Cache TTL in minutes
  
  // Status
  isActive: text("is_active").notNull().default("true"), // 'true' | 'false'
  lastTestedAt: timestamp("last_tested_at"), // Last connection test
  lastTestStatus: text("last_test_status"), // 'success' | 'failed'
  lastTestError: text("last_test_error"), // Error message from last test
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Product Embeddings - Store image embeddings for visual search (separate from products)
export const productEmbeddings = pgTable("product_embeddings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  
  // ERP product reference
  erpProductId: text("erp_product_id").notNull(), // Product ID from client's ERP
  erpConfigurationId: varchar("erp_configuration_id").references(() => erpConfigurations.id, { onDelete: "cascade" }),
  
  // Image information (not stored, just reference)
  imageUrl: text("image_url").notNull(), // Original image URL from ERP
  imageHash: text("image_hash"), // Hash of image for change detection
  
  // Embedding data
  embedding: vector768("embedding"), // Gemini photo fingerprint for visual similarity search (768 dimensions)
  visualDescription: text("visual_description"), // AI-generated visual description
  
  // Cached product metadata (for quick display without ERP call)
  cachedName: text("cached_name"), // Product name at time of sync
  cachedCategory: text("cached_category"), // Product category at time of sync
  cachedPrice: numeric("cached_price", { precision: 10, scale: 2 }), // Product price at time of sync
  cachedThumbnailUrl: text("cached_thumbnail_url"), // Thumbnail URL for quick display
  
  // Sync metadata
  lastSyncedAt: timestamp("last_synced_at").notNull().defaultNow(),
  syncVersion: integer("sync_version").notNull().default(1), // Incremented on each sync
  isActive: text("is_active").notNull().default("true"), // 'true' | 'false' - soft delete
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  // Index for fast lookup by business + ERP product ID
  uniqueBusinessErpProduct: uniqueIndex("product_embeddings_business_erp_idx").on(table.businessAccountId, table.erpProductId),
  // Note: Vector embedding index should be created with HNSW (not btree) via raw SQL for similarity search
}));

// ERP Sync Logs - Track sync operations
export const erpSyncLogs = pgTable("erp_sync_logs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  erpConfigurationId: varchar("erp_configuration_id").references(() => erpConfigurations.id, { onDelete: "cascade" }),
  
  // Sync details
  syncType: text("sync_type").notNull(), // 'full' | 'delta' | 'manual'
  status: text("status").notNull().default("running"), // 'running' | 'completed' | 'failed' | 'cancelled'
  
  // Progress tracking
  totalProducts: integer("total_products").default(0), // Total products to process
  processedProducts: integer("processed_products").default(0), // Products processed so far
  newEmbeddings: integer("new_embeddings").default(0), // New embeddings created
  updatedEmbeddings: integer("updated_embeddings").default(0), // Existing embeddings updated
  deletedEmbeddings: integer("deleted_embeddings").default(0), // Embeddings removed (product no longer in ERP)
  failedProducts: integer("failed_products").default(0), // Products that failed to process
  
  // Resumable sync support
  lastProcessedPage: integer("last_processed_page").default(0), // For resuming interrupted syncs
  lastProcessedProductId: text("last_processed_product_id"), // Last product ID processed
  useBatchApi: text("use_batch_api").default("false"), // 'true' | 'false' - Whether to use OpenAI Batch API
  embeddingMethod: text("embedding_method").default("standard"), // 'standard' | 'batch' - Embedding generation method
  
  // Timing
  startedAt: timestamp("started_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
  durationSeconds: integer("duration_seconds"),
  
  // Error tracking
  errorMessage: text("error_message"),
  errorDetails: jsonb("error_details"), // Detailed error information
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ERP Product Cache - Cached product data from ERP for fast listing/filtering
export const erpProductCache = pgTable("erp_product_cache", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  erpConfigurationId: varchar("erp_configuration_id").references(() => erpConfigurations.id, { onDelete: "cascade" }),
  
  // ERP product reference
  erpProductId: text("erp_product_id").notNull(),
  
  // Cached product data
  name: text("name").notNull(),
  description: text("description"),
  sku: text("sku"),
  price: numeric("price", { precision: 10, scale: 2 }),
  currency: text("currency").default("INR"),
  category: text("category"),
  subcategory: text("subcategory"),
  images: jsonb("images"), // Array of image URLs
  inStock: text("in_stock").default("true"), // 'true' | 'false'
  weight: text("weight"),
  metal: text("metal"),
  additionalAttributes: jsonb("additional_attributes"), // Any extra fields from ERP
  
  // Cache metadata
  cachedAt: timestamp("cached_at").notNull().defaultNow(),
  expiresAt: timestamp("expires_at"), // When cache expires
  isValid: text("is_valid").notNull().default("true"), // 'true' | 'false' - invalidated on ERP update
  
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  // Unique constraint for business + ERP product ID
  uniqueBusinessErpProductCache: uniqueIndex("erp_product_cache_business_erp_idx").on(table.businessAccountId, table.erpProductId),
  // Index for category filtering
  categoryIdx: index("erp_product_cache_category_idx").on(table.businessAccountId, table.category),
  // Index for price filtering
  priceIdx: index("erp_product_cache_price_idx").on(table.businessAccountId, table.price),
}));

// Product Import Jobs - Track bulk product import progress
export const productImportJobs = pgTable("product_import_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  
  // Job status
  status: text("status").notNull().default("pending"), // 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled'
  
  // Progress tracking
  totalRows: integer("total_rows").notNull().default(0),
  processedRows: integer("processed_rows").notNull().default(0),
  successCount: integer("success_count").notNull().default(0),
  errorCount: integer("error_count").notNull().default(0),
  
  // Embedding progress
  totalEmbeddings: integer("total_embeddings").notNull().default(0),
  processedEmbeddings: integer("processed_embeddings").notNull().default(0),
  
  // File info
  fileName: text("file_name"),
  fileSize: integer("file_size"),
  
  // Error tracking
  errors: jsonb("errors"), // Array of error messages with row info
  
  // Timing
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessIdIdx: index("product_import_jobs_business_idx").on(table.businessAccountId),
  statusIdx: index("product_import_jobs_status_idx").on(table.status),
}));

// OpenAI Batch Jobs - Track OpenAI Batch API jobs for embedding generation
export const openAiBatchJobs = pgTable("openai_batch_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  
  // Link to sync log (for ERP sync) or import job (for Excel import)
  erpSyncLogId: varchar("erp_sync_log_id").references(() => erpSyncLogs.id, { onDelete: "cascade" }),
  productImportJobId: varchar("product_import_job_id").references(() => productImportJobs.id, { onDelete: "cascade" }),
  
  // OpenAI Batch API IDs
  openAiBatchId: text("openai_batch_id"), // The batch ID from OpenAI API
  openAiInputFileId: text("openai_input_file_id"), // Input file ID
  openAiOutputFileId: text("openai_output_file_id"), // Output file ID (after completion)
  
  // Job details
  jobType: text("job_type").notNull().default("embedding"), // 'embedding' | 'visual_description'
  status: text("status").notNull().default("pending"), // 'pending' | 'uploading' | 'submitted' | 'in_progress' | 'completed' | 'failed' | 'expired' | 'cancelled'
  
  // Progress tracking
  totalRequests: integer("total_requests").notNull().default(0),
  completedRequests: integer("completed_requests").notNull().default(0),
  failedRequests: integer("failed_requests").notNull().default(0),
  
  // Batch file data (stored temporarily for creating batch)
  batchInputData: jsonb("batch_input_data"), // Array of product IDs and image URLs for batch processing
  
  // Results
  results: jsonb("results"), // Processed results after batch completion
  
  // Error tracking
  errorMessage: text("error_message"),
  errorDetails: jsonb("error_details"),
  
  // Timing
  submittedAt: timestamp("submitted_at"),
  completedAt: timestamp("completed_at"),
  expiresAt: timestamp("expires_at"), // OpenAI batch expiration (24 hours)
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessIdIdx: index("openai_batch_jobs_business_idx").on(table.businessAccountId),
  statusIdx: index("openai_batch_jobs_status_idx").on(table.status),
  batchIdIdx: index("openai_batch_jobs_batch_id_idx").on(table.openAiBatchId),
}));

// Insert schemas
export const insertBusinessAccountSchema = createInsertSchema(businessAccounts).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
  tempPassword: true,
  tempPasswordExpiry: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
});

export const insertSessionSchema = createInsertSchema(sessions).omit({
  id: true,
  createdAt: true,
});

export const insertPasswordResetTokenSchema = createInsertSchema(passwordResetTokens).omit({
  id: true,
  usedAt: true,
  createdAt: true,
});

export const insertConversationSchema = createInsertSchema(conversations).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertMessageSchema = createInsertSchema(messages).omit({
  id: true,
  createdAt: true,
});

export const insertUploadedImageSchema = createInsertSchema(uploadedImages).omit({
  id: true,
  createdAt: true,
});

export const insertProductSchema = createInsertSchema(products).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertFaqSchema = createInsertSchema(faqs).omit({
  id: true,
  embedding: true, // Embeddings are added programmatically, not through user input
  createdAt: true,
  updatedAt: true,
});

export const insertLeadSchema = createInsertSchema(leads).omit({
  id: true,
  createdAt: true,
});

export const insertQuestionBankEntrySchema = createInsertSchema(questionBankEntries).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertWidgetSettingsSchema = createInsertSchema(widgetSettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertWebsiteAnalysisSchema = createInsertSchema(websiteAnalysis).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  lastAnalyzedAt: true,
});

export const insertAnalyzedPageSchema = createInsertSchema(analyzedPages).omit({
  id: true,
  createdAt: true,
  analyzedAt: true,
});

export const insertTrainingDocumentSchema = createInsertSchema(trainingDocuments).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  processedAt: true,
});

export const insertCategorySchema = createInsertSchema(categories).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertTagSchema = createInsertSchema(tags).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertProductCategorySchema = createInsertSchema(productCategories).omit({
  id: true,
  createdAt: true,
});

export const insertProductTagSchema = createInsertSchema(productTags).omit({
  id: true,
  createdAt: true,
});

export const insertProductRelationshipSchema = createInsertSchema(productRelationships).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertScheduleTemplateSchema = createInsertSchema(scheduleTemplates).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertSlotOverrideSchema = createInsertSchema(slotOverrides).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertAppointmentSchema = createInsertSchema(appointments).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  reminderSentAt: true,
});

export const insertDemoPageSchema = createInsertSchema(demoPages).omit({
  id: true,
  token: true,
  createdAt: true,
  updatedAt: true,
  lastViewedAt: true,
});

export const insertPublicChatLinkSchema = createInsertSchema(publicChatLinks).omit({
  id: true,
  token: true,
  createdAt: true,
  updatedAt: true,
  lastAccessedAt: true,
  accessCount: true,
});

export const insertSupportTicketSchema = createInsertSchema(supportTickets).omit({
  id: true,
  ticketNumber: true,
  createdAt: true,
  updatedAt: true,
  autoResolvedAt: true,
  resolvedAt: true,
  closedAt: true,
});

export const insertTicketMessageSchema = createInsertSchema(ticketMessages).omit({
  id: true,
  createdAt: true,
});

export const insertTicketAttachmentSchema = createInsertSchema(ticketAttachments).omit({
  id: true,
  createdAt: true,
});

export const insertCannedResponseSchema = createInsertSchema(cannedResponses).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  useCount: true,
  lastUsedAt: true,
});

export const insertTicketInsightSchema = createInsertSchema(ticketInsights).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  reviewedAt: true,
});

export const insertConversationJourneySchema = createInsertSchema(conversationJourneys).omit({
  id: true,
  businessAccountId: true,
  totalStarts: true,
  totalCompletions: true,
  createdAt: true,
  updatedAt: true,
});

export const insertJourneyStepSchema = createInsertSchema(journeySteps).omit({
  id: true,
  journeyId: true,
  createdAt: true,
  updatedAt: true,
});

export const insertAccountGroupSchema = createInsertSchema(accountGroups).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertAccountGroupMemberSchema = createInsertSchema(accountGroupMembers).omit({
  id: true,
  addedAt: true,
});

export const insertAccountGroupTrainingSchema = createInsertSchema(accountGroupTraining).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertAccountGroupLeadsquaredFieldMappingSchema = createInsertSchema(accountGroupLeadsquaredFieldMappings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertAccountGroupJourneySchema = createInsertSchema(accountGroupJourneys).omit({ id: true, groupId: true, totalStarts: true, totalCompletions: true, createdAt: true, updatedAt: true });
export const insertAccountGroupJourneyStepSchema = createInsertSchema(accountGroupJourneySteps).omit({ id: true, journeyId: true, createdAt: true, updatedAt: true });

export const insertModelPricingSchema = createInsertSchema(modelPricing).omit({
  id: true,
  createdAt: true,
});

export const insertAiUsageEventSchema = createInsertSchema(aiUsageEvents).omit({
  id: true,
  occurredAt: true,
});

export const insertAiUsageDailySchema = createInsertSchema(aiUsageDaily).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertIntentScoreSchema = createInsertSchema(intentScores).omit({
  id: true,
  createdAt: true,
  lastUpdated: true,
});

export const insertDiscountRuleSchema = createInsertSchema(discountRules).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertDiscountOfferSchema = createInsertSchema(discountOffers).omit({
  id: true,
  offeredAt: true,
});

export const insertExitIntentSettingsSchema = createInsertSchema(exitIntentSettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertIdleTimeoutSettingsSchema = createInsertSchema(idleTimeoutSettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertUrgencyOfferSettingsSchema = createInsertSchema(urgencyOfferSettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertUrgencyOfferSchema = createInsertSchema(urgencyOffers).omit({
  id: true,
  createdAt: true,
});

// System Settings table for storing encrypted global configuration (like R2 credentials)
export const systemSettings = pgTable("system_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  key: text("key").notNull().unique(),
  value: text("value").notNull(),
  isEncrypted: text("is_encrypted").notNull().default("true"),
  description: text("description"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertSystemSettingsSchema = createInsertSchema(systemSettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// Vista Studio Jobs table for tracking background image generation
export const vistaStudioJobs = pgTable("vista_studio_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id),
  status: text("status").notNull().default("pending"), // 'pending' | 'processing' | 'completed' | 'failed'
  templateId: text("template_id").notNull(), // Template type: 'matte-black-mannequin', 'ivory-mannequin', etc.
  prompt: text("prompt").notNull(), // The prompt used for generation
  originalImageUrl: text("original_image_url").notNull(), // URL to the uploaded/cropped image
  generatedImageUrl: text("generated_image_url"), // URL to the generated image (null until completed)
  provider: text("provider").notNull().default("openai"), // 'openai' | 'google' - Which AI provider was used
  errorMessage: text("error_message"), // Error message if failed
  createdAt: timestamp("created_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"), // When job completed (success or failure)
});

export const insertVistaStudioJobSchema = createInsertSchema(vistaStudioJobs).omit({
  id: true,
  createdAt: true,
  completedAt: true,
});

// Database Restore History - Track when backups were restored
export const restoreHistory = pgTable("restore_history", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  backupKey: text("backup_key").notNull(),
  backupType: text("backup_type").notNull(), // 'daily' | 'weekly' | 'monthly'
  backupDate: text("backup_date").notNull(), // Date from backup filename
  restoredBy: varchar("restored_by").references(() => users.id, { onDelete: "set null" }),
  restoredByEmail: text("restored_by_email"),
  durationMs: numeric("duration_ms", { precision: 10, scale: 0 }),
  status: text("status").notNull().default("success"), // 'success' | 'failed'
  errorMessage: text("error_message"),
  restoredAt: timestamp("restored_at").notNull().defaultNow(),
});

export const insertRestoreHistorySchema = createInsertSchema(restoreHistory).omit({
  id: true,
  restoredAt: true,
});

// Backup Jobs - Audit log for backup operations (create, restore, cleanup)
export const backupJobs = pgTable("backup_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  correlationId: text("correlation_id").notNull(), // Unique ID for tracking (e.g., backup_1234567890_abc123)
  operation: text("operation").notNull(), // 'create' | 'restore' | 'cleanup'
  status: text("status").notNull().default("pending"), // 'pending' | 'running' | 'completed' | 'failed'
  backupType: text("backup_type"), // 'daily' | 'weekly' | 'monthly' (for create operations)
  backupKey: text("backup_key"), // R2 key of the backup file
  fileSizeBytes: numeric("file_size_bytes", { precision: 20, scale: 0 }), // Size of backup file
  durationMs: numeric("duration_ms", { precision: 10, scale: 0 }), // How long the operation took
  errorMessage: text("error_message"), // User-friendly error message
  errorDetails: text("error_details"), // Technical details (stack trace, stderr) - for debugging
  metadata: jsonb("metadata"), // Additional context (compression ratio, upload speed, etc.)
  triggeredBy: text("triggered_by").notNull().default("system"), // 'system' (scheduled) | 'manual' | user email
  startedAt: timestamp("started_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
});

export const insertBackupJobSchema = createInsertSchema(backupJobs).omit({
  id: true,
  startedAt: true,
});

// Guidance Campaigns - Container for grouping proactive guidance rules
export const guidanceCampaigns = pgTable("guidance_campaigns", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // Campaign name, e.g., "Razorpay Rize Onboarding"
  description: text("description"), // Optional description
  isActive: text("is_active").notNull().default("true"), // Whether this campaign is active
  showHeader: text("show_header").notNull().default("false"), // Whether to show the header in the guidance chat widget
  widgetSize: text("widget_size").notNull().default("half"), // Widget size: "full" (full screen height) or "half" (600px)
  voiceModeEnabled: text("voice_mode_enabled").notNull().default("false"), // Whether voice mode is enabled for this campaign
  voiceModePosition: text("voice_mode_position").notNull().default("in-chat"), // Position: "in-chat", "bottom-left", "bottom-right", "top-left", "top-right"
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertGuidanceCampaignSchema = createInsertSchema(guidanceCampaigns).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// Proactive Guidance Rules - URL-based contextual guidance for embedded chatbot
export const proactiveGuidanceRules = pgTable("proactive_guidance_rules", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  campaignId: varchar("campaign_id").references(() => guidanceCampaigns.id, { onDelete: "cascade" }), // Optional link to campaign
  name: text("name").notNull(), // Friendly name for the rule, e.g., "Checkout Help"
  urlPattern: text("url_pattern").notNull(), // URL pattern to match, e.g., "/checkout", "/pricing/*"
  message: text("message").notNull(), // The guidance message to display
  conversationStarters: text("conversation_starters"), // JSON array of starter questions for this page
  isActive: text("is_active").notNull().default("true"), // Whether this rule is active
  priority: integer("priority").notNull().default(0), // Higher priority rules take precedence
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertProactiveGuidanceRuleSchema = createInsertSchema(proactiveGuidanceRules).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// LeadSquared Field Mappings - Configurable field mappings for LeadSquared sync per business
export const leadsquaredFieldMappings = pgTable("leadsquared_field_mappings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  leadsquaredField: text("leadsquared_field").notNull(), // LeadSquared attribute name, e.g., "FirstName", "mx_City"
  sourceType: text("source_type").notNull(), // 'dynamic' | 'custom'
  sourceField: text("source_field"), // For dynamic: 'lead.name', 'session.city', 'business.name', etc.
  customValue: text("custom_value"), // For custom: static value like "AI Chroney"
  fallbackValue: text("fallback_value"), // For dynamic: value to use when dynamic data is empty
  valueWhenPresent: text("value_when_present"), // For dynamic: when set, emit this static value instead of the raw source value whenever the dynamic source resolves to a non-empty value (e.g. send "PRChat" whenever a UTM source is present). Null = legacy behavior (emit the raw source value).
  // Phone fields: add this country code to 10-digit numbers (e.g. "91" → +91-9876543210). Null = send as captured.
  phoneCountryCode: text("phone_country_code"),
  phoneCodeStyle: text("phone_code_style"), // 'dash' (+91-9876543210, default) | 'compact' (+919876543210); see shared/phoneFormat.ts
  displayName: text("display_name").notNull(), // Friendly name shown in UI, e.g., "Full Name", "City"
  isEnabled: text("is_enabled").notNull().default("true"), // 'true' | 'false'
  sortOrder: integer("sort_order").notNull().default(0), // For ordering in UI
  channel: text("channel").notNull().default("website"), // 'website' (also Instagram/Facebook) | 'whatsapp' (when WhatsApp has its own mappings)
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertLeadsquaredFieldMappingSchema = createInsertSchema(leadsquaredFieldMappings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const salesforceFieldMappings = pgTable("salesforce_field_mappings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  salesforceField: text("salesforce_field").notNull(), // Salesforce field API name e.g. "LastName", "Email"
  sourceType: text("source_type").notNull(), // 'dynamic' | 'custom'
  sourceField: text("source_field"), // For dynamic: 'lead.name', 'session.city', etc.
  customValue: text("custom_value"), // For custom: static value
  displayName: text("display_name").notNull(),
  isEnabled: text("is_enabled").notNull().default("true"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertSalesforceFieldMappingSchema = createInsertSchema(salesforceFieldMappings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// Meritto (NoPaperForms) field mappings: which Meritto API field gets which value.
export const merittoFieldMappings = pgTable("meritto_field_mappings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  merittoField: text("meritto_field").notNull(), // Meritto API field, e.g. "name", "mobile", "course"
  sourceType: text("source_type").notNull(), // 'dynamic' | 'custom'
  sourceField: text("source_field"), // For dynamic: 'lead.name', 'session.utmSource', 'journey.course', ...
  customValue: text("custom_value"), // For custom: a fixed value
  fallbackValue: text("fallback_value"), // For dynamic: sent when the value is empty
  displayName: text("display_name").notNull(),
  isEnabled: text("is_enabled").notNull().default("true"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessIdx: index("meritto_field_mappings_business_idx").on(table.businessAccountId),
}));

export type MerittoFieldMapping = typeof merittoFieldMappings.$inferSelect;

export interface MerittoProgram { level: string; name: string }
export interface MerittoCity { state: string; city: string }
/** What "Set up from Meritto sheet" changed, so Undo can put it back. */
export interface MerittoSetupBackup {
  appliedAt: string;
  steps: Array<{ id: string; multipleChoiceOptions: string | null; branchingCondition: string | null; exitOnValue: string | null; skipOnValue: string | null }>;
  addedMappingIds: string[];
  /** Chat-menu lead forms whose course dropdown was changed: their lead_form_fields before. */
  forms?: Array<{ table: "menu_config" | "menu_item"; id: string; leadFormFields: string | null }>;
  /** The lists were loaded for the first time by this setup (Undo clears them again). */
  firstLoad: boolean;
}

// Meritto's master data for an account (its "Program master data" and "State and City" sheets):
// course names → programme level (campus), city → state. Used to send Meritto's exact values.
export const merittoMasterLists = pgTable("meritto_master_lists", {
  businessAccountId: varchar("business_account_id").primaryKey().references(() => businessAccounts.id, { onDelete: "cascade" }),
  sheetUrl: text("sheet_url"),
  programs: jsonb("programs").$type<MerittoProgram[]>(),
  cities: jsonb("cities").$type<MerittoCity[]>(),
  setupBackup: jsonb("setup_backup").$type<MerittoSetupBackup | null>(),
  loadedAt: timestamp("loaded_at"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type MerittoMasterLists = typeof merittoMasterLists.$inferSelect;

// ERP Integration insert schemas
export const insertErpConfigurationSchema = createInsertSchema(erpConfigurations).omit({
  id: true,
  lastTestedAt: true,
  lastTestStatus: true,
  lastTestError: true,
  createdAt: true,
  updatedAt: true,
});

export const insertProductEmbeddingSchema = createInsertSchema(productEmbeddings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertErpSyncLogSchema = createInsertSchema(erpSyncLogs).omit({
  id: true,
  createdAt: true,
});

export const insertErpProductCacheSchema = createInsertSchema(erpProductCache).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertProductImportJobSchema = createInsertSchema(productImportJobs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertOpenAiBatchJobSchema = createInsertSchema(openAiBatchJobs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertTrainedUrlSchema = createInsertSchema(trainedUrls).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertUrlContentChunkSchema = createInsertSchema(urlContentChunks).omit({
  id: true,
  createdAt: true,
});

// Types
export type InsertBusinessAccount = z.infer<typeof insertBusinessAccountSchema>;
export type BusinessAccount = typeof businessAccounts.$inferSelect;

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

export type InsertSession = z.infer<typeof insertSessionSchema>;
export type Session = typeof sessions.$inferSelect;

export type InsertPasswordResetToken = z.infer<typeof insertPasswordResetTokenSchema>;
export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;

export type PhoneOtpChallenge = typeof phoneOtpChallenges.$inferSelect;
export type InsertPhoneOtpChallenge = typeof phoneOtpChallenges.$inferInsert;

export type InsertConversation = z.infer<typeof insertConversationSchema>;
export type Conversation = typeof conversations.$inferSelect;

export type InsertMessage = z.infer<typeof insertMessageSchema>;
export type Message = typeof messages.$inferSelect;

export type InsertUploadedImage = z.infer<typeof insertUploadedImageSchema>;
export type UploadedImage = typeof uploadedImages.$inferSelect;

export type InsertProduct = z.infer<typeof insertProductSchema>;
export type Product = typeof products.$inferSelect;

export type ProductJewelryEmbedding = typeof productJewelryEmbeddings.$inferSelect;

export type InsertFaq = z.infer<typeof insertFaqSchema>;
export type Faq = typeof faqs.$inferSelect;

export type InsertLead = z.infer<typeof insertLeadSchema>;
export type Lead = typeof leads.$inferSelect;

export type InsertQuestionBankEntry = z.infer<typeof insertQuestionBankEntrySchema>;
export type QuestionBankEntry = typeof questionBankEntries.$inferSelect;

export type InsertWidgetSettings = z.infer<typeof insertWidgetSettingsSchema>;
export type WidgetSettings = typeof widgetSettings.$inferSelect;

export type InsertWebsiteAnalysis = z.infer<typeof insertWebsiteAnalysisSchema>;
export type WebsiteAnalysis = typeof websiteAnalysis.$inferSelect;

export type InsertAnalyzedPage = z.infer<typeof insertAnalyzedPageSchema>;
export type AnalyzedPage = typeof analyzedPages.$inferSelect;

export type InsertTrainingDocument = z.infer<typeof insertTrainingDocumentSchema>;
export type TrainingDocument = typeof trainingDocuments.$inferSelect;

export type DocumentChunk = typeof documentChunks.$inferSelect;

export type InsertCategory = z.infer<typeof insertCategorySchema>;
export type Category = typeof categories.$inferSelect;

export type InsertTag = z.infer<typeof insertTagSchema>;
export type Tag = typeof tags.$inferSelect;

export type InsertProductCategory = z.infer<typeof insertProductCategorySchema>;
export type ProductCategory = typeof productCategories.$inferSelect;

export type InsertProductTag = z.infer<typeof insertProductTagSchema>;
export type ProductTag = typeof productTags.$inferSelect;

export type InsertProductRelationship = z.infer<typeof insertProductRelationshipSchema>;
export type ProductRelationship = typeof productRelationships.$inferSelect;

export type InsertScheduleTemplate = z.infer<typeof insertScheduleTemplateSchema>;
export type ScheduleTemplate = typeof scheduleTemplates.$inferSelect;

export type InsertSlotOverride = z.infer<typeof insertSlotOverrideSchema>;
export type SlotOverride = typeof slotOverrides.$inferSelect;

export type InsertAppointment = z.infer<typeof insertAppointmentSchema>;
export type Appointment = typeof appointments.$inferSelect;

export type InsertDemoPage = z.infer<typeof insertDemoPageSchema>;
export type DemoPage = typeof demoPages.$inferSelect;

export type InsertPublicChatLink = z.infer<typeof insertPublicChatLinkSchema>;
export type PublicChatLink = typeof publicChatLinks.$inferSelect;

export type InsertSupportTicket = z.infer<typeof insertSupportTicketSchema>;
export type SupportTicket = typeof supportTickets.$inferSelect;

export type InsertTicketMessage = z.infer<typeof insertTicketMessageSchema>;
export type TicketMessage = typeof ticketMessages.$inferSelect;

export type InsertTicketAttachment = z.infer<typeof insertTicketAttachmentSchema>;
export type TicketAttachment = typeof ticketAttachments.$inferSelect;

export type InsertCannedResponse = z.infer<typeof insertCannedResponseSchema>;
export type CannedResponse = typeof cannedResponses.$inferSelect;

export type InsertTicketInsight = z.infer<typeof insertTicketInsightSchema>;
export type TicketInsight = typeof ticketInsights.$inferSelect;

export type InsertConversationJourney = z.infer<typeof insertConversationJourneySchema>;
export type ConversationJourney = typeof conversationJourneys.$inferSelect;

export type InsertJourneyStep = z.infer<typeof insertJourneyStepSchema>;
export type JourneyStep = typeof journeySteps.$inferSelect;

export type InsertAccountGroup = z.infer<typeof insertAccountGroupSchema>;
export type AccountGroup = typeof accountGroups.$inferSelect;

export type InsertAccountGroupMember = z.infer<typeof insertAccountGroupMemberSchema>;
export type AccountGroupMember = typeof accountGroupMembers.$inferSelect;

export type InsertAccountGroupTraining = z.infer<typeof insertAccountGroupTrainingSchema>;
export type AccountGroupTraining = typeof accountGroupTraining.$inferSelect;

export type InsertAccountGroupLeadsquaredFieldMapping = z.infer<typeof insertAccountGroupLeadsquaredFieldMappingSchema>;
export type AccountGroupLeadsquaredFieldMapping = typeof accountGroupLeadsquaredFieldMappings.$inferSelect;

export type InsertModelPricing = z.infer<typeof insertModelPricingSchema>;
export type ModelPricing = typeof modelPricing.$inferSelect;

export type InsertAiUsageEvent = z.infer<typeof insertAiUsageEventSchema>;
export type AiUsageEvent = typeof aiUsageEvents.$inferSelect;

export type InsertAiUsageDaily = z.infer<typeof insertAiUsageDailySchema>;
export type AiUsageDaily = typeof aiUsageDaily.$inferSelect;

export type InsertIntentScore = z.infer<typeof insertIntentScoreSchema>;
export type IntentScore = typeof intentScores.$inferSelect;

export type InsertDiscountRule = z.infer<typeof insertDiscountRuleSchema>;
export type DiscountRule = typeof discountRules.$inferSelect;

export type InsertDiscountOffer = z.infer<typeof insertDiscountOfferSchema>;
export type DiscountOffer = typeof discountOffers.$inferSelect;

export type InsertExitIntentSettings = z.infer<typeof insertExitIntentSettingsSchema>;
export type ExitIntentSettings = typeof exitIntentSettings.$inferSelect;

export type InsertIdleTimeoutSettings = z.infer<typeof insertIdleTimeoutSettingsSchema>;
export type IdleTimeoutSettings = typeof idleTimeoutSettings.$inferSelect;

export type InsertUrgencyOfferSettings = z.infer<typeof insertUrgencyOfferSettingsSchema>;
export type UrgencyOfferSettings = typeof urgencyOfferSettings.$inferSelect;

export type InsertUrgencyOffer = z.infer<typeof insertUrgencyOfferSchema>;
export type UrgencyOffer = typeof urgencyOffers.$inferSelect;

export type InsertSystemSettings = z.infer<typeof insertSystemSettingsSchema>;
export type SystemSettings = typeof systemSettings.$inferSelect;

// Vista Studio Job Types
export type InsertVistaStudioJob = z.infer<typeof insertVistaStudioJobSchema>;
export type VistaStudioJob = typeof vistaStudioJobs.$inferSelect;

// ERP Integration Types
export type InsertErpConfiguration = z.infer<typeof insertErpConfigurationSchema>;
export type ErpConfiguration = typeof erpConfigurations.$inferSelect;

export type InsertProductEmbedding = z.infer<typeof insertProductEmbeddingSchema>;
export type ProductEmbedding = typeof productEmbeddings.$inferSelect;

export type InsertErpSyncLog = z.infer<typeof insertErpSyncLogSchema>;
export type ErpSyncLog = typeof erpSyncLogs.$inferSelect;

export type InsertErpProductCache = z.infer<typeof insertErpProductCacheSchema>;
export type ErpProductCache = typeof erpProductCache.$inferSelect;

export type InsertProductImportJob = z.infer<typeof insertProductImportJobSchema>;
export type ProductImportJob = typeof productImportJobs.$inferSelect;

export type InsertOpenAiBatchJob = z.infer<typeof insertOpenAiBatchJobSchema>;
export type OpenAiBatchJob = typeof openAiBatchJobs.$inferSelect;

export type InsertRestoreHistory = z.infer<typeof insertRestoreHistorySchema>;
export type RestoreHistory = typeof restoreHistory.$inferSelect;

export type InsertBackupJob = z.infer<typeof insertBackupJobSchema>;
export type BackupJob = typeof backupJobs.$inferSelect;

// URL Training Types
export type InsertTrainedUrl = z.infer<typeof insertTrainedUrlSchema>;
export type TrainedUrl = typeof trainedUrls.$inferSelect;

export type InsertUrlContentChunk = z.infer<typeof insertUrlContentChunkSchema>;
export type UrlContentChunk = typeof urlContentChunks.$inferSelect;

// Guidance Campaign Types
export type InsertGuidanceCampaign = z.infer<typeof insertGuidanceCampaignSchema>;
export type GuidanceCampaign = typeof guidanceCampaigns.$inferSelect;

// Proactive Guidance Types
export type InsertProactiveGuidanceRule = z.infer<typeof insertProactiveGuidanceRuleSchema>;
export type ProactiveGuidanceRule = typeof proactiveGuidanceRules.$inferSelect;

// LeadSquared Field Mapping Types
export type InsertLeadsquaredFieldMapping = z.infer<typeof insertLeadsquaredFieldMappingSchema>;
export type LeadsquaredFieldMapping = typeof leadsquaredFieldMappings.$inferSelect;

// Salesforce Field Mapping Types
export type InsertSalesforceFieldMapping = z.infer<typeof insertSalesforceFieldMappingSchema>;
export type SalesforceFieldMapping = typeof salesforceFieldMappings.$inferSelect;

// WhatsApp Settings - Store MSG91 credentials and configuration per business
export const whatsappSettings = pgTable("whatsapp_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().unique().references(() => businessAccounts.id, { onDelete: "cascade" }),
  whatsappEnabled: text("whatsapp_enabled").notNull().default("true"), // 'true' | 'false' - master toggle for WhatsApp AI Agent
  msg91AuthKey: text("msg91_auth_key"), // Encrypted MSG91 auth key
  whatsappNumber: text("whatsapp_number"), // WhatsApp Business phone number
  webhookSecret: text("webhook_secret"), // Secret for webhook validation
  extractionFields: jsonb("extraction_fields").$type<string[]>().default(["name", "phone", "email", "loan_amount", "loan_type", "address"]), // Fields to extract (default matches production)
  customPrompt: text("custom_prompt"), // Optional custom AI extraction prompt
  autoSyncToLeadsquared: text("auto_sync_to_leadsquared").notNull().default("false"), // 'true' | 'false'
  // Lead capture settings
  leadCaptureEnabled: text("lead_capture_enabled").notNull().default("true"), // 'true' | 'false' - enable/disable auto lead capture
  leadGenerationMode: text("lead_generation_mode").notNull().default("first_message"), // 'first_message' | 'flow_only'
  requireName: text("require_name").notNull().default("false"), // 'true' | 'false' - require name to create lead
  requirePhone: text("require_phone").notNull().default("false"), // 'true' | 'false' - require phone to create lead
  requireEmail: text("require_email").notNull().default("false"), // 'true' | 'false' - require email to create lead
  minFieldsRequired: integer("min_fields_required").notNull().default(1), // Minimum number of fields that must be extracted
  // Auto-reply settings
  autoReplyEnabled: text("auto_reply_enabled").notNull().default("false"), // 'true' | 'false' - enable AI auto-reply
  msg91IntegratedNumberId: text("msg91_integrated_number_id"), // MSG91 integrated number ID for sending messages
  newApplicationCooldownDays: integer("new_application_cooldown_days").notNull().default(7),
  phoneNumberLength: integer("phone_number_length").notNull().default(10),
  updateLeadEnabled: text("update_lead_enabled").notNull().default("true"), // 'true' | 'false' - show Add Documents / Update Details options for duplicate phone
  requirePanEmailForLead: text("require_pan_email_for_lead").notNull().default("false"),
  storeSheetEnabled: text("store_sheet_enabled").notNull().default("false"), // 'true' → journey steps tagged options.sheetLevel read Dealers & Stores // 'true' → a record is a draft (not listed, not synced) until a valid PAN and email are collected
  useMasterTraining: text("use_master_training").notNull().default("true"), // 'true' | 'false' - apply custom AI instructions in WhatsApp flow
  useLeadTraining: text("use_lead_training").notNull().default("true"), // 'true' | 'false' - apply lead training config in WhatsApp flow
  whitelistEnabled: text("whitelist_enabled").notNull().default("false"), // 'true' | 'false' - only process messages from whitelisted numbers
  sessionTemplateName: text("session_template_name"), // Approved WhatsApp template name for re-engagement after 24h window expires
  sessionTemplateNamespace: text("session_template_namespace"), // Template namespace (if required by MSG91)
  docConfirmationEnabled: text("doc_confirmation_enabled").notNull().default("false"), // 'true' | 'false' - show extracted fields for user confirmation before proceeding
  docConfirmationMode: text("doc_confirmation_mode").notNull().default("per_document"), // 'per_document' | 'after_all_documents'
  docConfirmationHeader: text("doc_confirmation_header").default("Please review the details extracted from your document:"),
  docConfirmationFooter: text("doc_confirmation_footer").default("Are these details correct?"),
  // Use Case Mode (Phase 1) — root context signal for persona builder + flow exit-intent classifier.
  // Values: 'lead_capture' (internal staff submitting leads on behalf of customers — default for existing accounts),
  //         'direct_sales' (AI sells directly to prospects), 'customer_support' (AI helps existing customers).
  // New rows default to 'direct_sales' (since 0010). The persona's 'lead_capture' (colleague) framing
  // is only used when useCaseModeExplicit = 'true' — see services/whatsapp/aiReplySettings.ts.
  useCaseMode: text("use_case_mode").notNull().default("direct_sales"),
  // 'true' once the business saved a use case mode (or the 0010 migration found evidence it uses
  // lead_capture on purpose: flows, flow-only lead mode, a staff-style persona).
  useCaseModeExplicit: text("use_case_mode_explicit").notNull().default("false"),
  // AI Setup (declutter) — response mode chooses how inbound messages are handled.
  // Values: 'smart_ai' (AI handles everything, flows bypassed), 'guided_flows' (scripted flows only,
  //         AI replies only on explicit flow handoff), 'both' (flows first, AI handles the rest).
  // null = legacy behavior (flow-first with AI fallback on unhandled) — preserved for existing accounts.
  aiResponseMode: text("ai_response_mode"),
  // Per-source knowledge toggles — control which training data is fed to the AI before it replies on WhatsApp.
  useFaqKnowledge: text("use_faq_knowledge").notNull().default("true"), // 'true' | 'false'
  useDocumentKnowledge: text("use_document_knowledge").notNull().default("true"), // 'true' | 'false'
  useWebsiteKnowledge: text("use_website_knowledge").notNull().default("true"), // 'true' | 'false'
  useProductCatalogKnowledge: text("use_product_catalog_knowledge").notNull().default("true"), // 'true' | 'false'
  // WhatsApp answer style. NULL = inherit the website widget's personality / response length.
  personality: text("personality"), // 'friendly' | 'professional' | 'funny' | 'polite' | 'casual'
  responseLength: text("response_length"), // 'concise' | 'balanced' | 'detailed'
  // WhatsApp-only instructions (customPrompt): 'add' = on top of the Train Chroney instructions,
  // 'replace' = instead of them (website instructions not applied on WhatsApp).
  instructionsMode: text("instructions_mode").notNull().default("add"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertWhatsappSettingsSchema = createInsertSchema(whatsappSettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const whatsappSessions = pgTable("whatsapp_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  phoneNumber: text("phone_number").notNull(),
  lastUserMessageAt: timestamp("last_user_message_at").notNull().defaultNow(),
  sessionActive: boolean("session_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  uniqueBusinessPhone: unique().on(table.businessAccountId, table.phoneNumber),
  businessPhoneIdx: index("wa_sessions_business_phone_idx").on(table.businessAccountId, table.phoneNumber),
}));

// WhatsApp Whitelist - Phone numbers allowed to interact with the AI agent
export const whatsappWhitelist = pgTable("whatsapp_whitelist", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  phoneNumber: text("phone_number").notNull(),
  label: text("label"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  uniqueBusinessPhone: unique().on(table.businessAccountId, table.phoneNumber),
}));

export const insertWhatsappWhitelistSchema = createInsertSchema(whatsappWhitelist).omit({
  id: true,
  createdAt: true,
});

// WhatsApp Leads - Store leads captured from WhatsApp messages
export const whatsappLeads = pgTable("whatsapp_leads", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  whatsappMessageId: text("whatsapp_message_id"), // MSG91 message ID
  senderPhone: text("sender_phone"), // Salesman's phone number
  senderName: text("sender_name"), // Salesman name (if known)
  customerName: text("customer_name"), // Extracted customer name
  customerPhone: text("customer_phone"), // Extracted customer phone
  customerEmail: text("customer_email"), // Extracted customer email
  notes: text("notes"), // Any additional notes
  rawMessage: text("raw_message"), // Original WhatsApp message text
  extractedData: jsonb("extracted_data"), // Full AI extraction result as JSON
  // Legacy loan-lead columns (exist in production; newer data lives in extractedData)
  loanAmount: numeric("loan_amount", { precision: 15, scale: 2 }),
  loanType: text("loan_type"),
  address: text("address"),
  status: text("status").notNull().default("new"), // 'new' | 'processing' | 'completed' | 'rejected' | 'message_only'
  direction: text("direction").notNull().default("incoming"), // 'incoming' | 'outgoing' - message direction
  flowSessionId: varchar("flow_session_id"), // Links message to a WhatsApp flow session for journey grouping
  leadsquaredLeadId: text("leadsquared_lead_id"), // LeadSquared lead ID if synced
  leadsquaredSyncStatus: text("leadsquared_sync_status"), // null | 'pending' | 'synced' | 'failed'
  leadsquaredSyncError: text("leadsquared_sync_error"), // Error message if sync failed
  // WhatsApp → LeadSquared (services/whatsappLeadLsqSync.ts): same retry columns as Instagram/Facebook leads.
  leadsquaredSyncedAt: timestamp("leadsquared_synced_at"),
  leadsquaredSyncPayload: jsonb("leadsquared_sync_payload"), // fields last sent, so a changed lead is sent again
  leadsquaredRetryCount: integer("leadsquared_retry_count").notNull().default(0),
  leadsquaredNextRetryAt: timestamp("leadsquared_next_retry_at"), // retry due / stale 'pending' claim deadline
  customCrmSyncStatus: text("custom_crm_sync_status"), // null | 'pending' | 'synced' | 'failed'
  customCrmLeadId: text("custom_crm_lead_id"),
  customCrmSyncError: text("custom_crm_sync_error"),
  customCrmSyncPayload: jsonb("custom_crm_sync_payload"),
  customCrmSyncedAt: timestamp("custom_crm_synced_at"),
  // Last LOS outcome told to the staff member in WhatsApp ({ key, kind, at }): each outcome is told once.
  losStaffNotice: jsonb("los_staff_notice"),
  // Verification engine (Task #5 — configurable verification engine POC)
  verificationResults: jsonb("verification_results"), // Last verification run result (see VerificationResult shape)
  verificationRunAt: timestamp("verification_run_at"), // When verification was last run on this lead
  qualifiedAt: timestamp("qualified_at"), // First time a valid PAN + email were present (see shared/leadQualification.ts); null = draft where required
  // Lead score (leadScoringService, refreshed about every 20 min and when the lead is opened):
  // recent engagement 0-100, hot / warm / cold, profile fit and the reasons both ways.
  engagementScore: integer("engagement_score"),
  leadTemperature: varchar("lead_temperature", { length: 8 }),
  leadFit: varchar("lead_fit", { length: 10 }),
  scoreReasons: jsonb("score_reasons").$type<{ up: string[]; down: string[]; fit: string[] }>(),
  scoredAt: timestamp("scored_at"),
  lastMessageAt: timestamp("last_message_at"), // When the most recent message was received (for sorting by activity)
  lastMessage: text("last_message"), // Text of the most recent message
  conversationCount: integer("conversation_count").notNull().default(1), // Number of messages/interactions on this lead
  receivedAt: timestamp("received_at").notNull().defaultNow(), // When message was received
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessReceivedIdx: index("whatsapp_leads_business_received_idx").on(table.businessAccountId, table.receivedAt),
  businessLastMessageIdx: index("whatsapp_leads_business_last_message_idx").on(table.businessAccountId, table.lastMessageAt),
  blankPlaceholderUniqueIdx: uniqueIndex("whatsapp_leads_blank_placeholder_unique_idx")
    .on(table.businessAccountId, table.senderPhone)
    .where(sql`status = 'new' AND customer_name IS NULL AND extracted_data IS NULL`),
  businessSenderIdx: index("whatsapp_leads_business_sender_idx").on(table.businessAccountId, table.senderPhone),
  flowSessionIdx: index("whatsapp_leads_flow_session_idx").on(table.flowSessionId),
  lsqRetryIdx: index("whatsapp_leads_lsq_retry_idx").on(table.leadsquaredSyncStatus, table.leadsquaredNextRetryAt),
}));

export const insertWhatsappLeadSchema = createInsertSchema(whatsappLeads).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// WhatsApp Lead Attachments - Store images and PDFs attached to WhatsApp messages
export const whatsappLeadAttachments = pgTable("whatsapp_lead_attachments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  leadId: varchar("lead_id").notNull().references(() => whatsappLeads.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  fileName: text("file_name"), // Original filename
  fileType: text("file_type"), // 'image' | 'pdf' | 'document'
  mimeType: text("mime_type"), // e.g., 'image/jpeg', 'application/pdf'
  fileSize: integer("file_size"), // File size in bytes
  filePath: text("file_path"), // Local path or S3 URL where file is stored
  mediaId: text("media_id"), // MSG91 media ID
  mediaUrl: text("media_url"), // Original MSG91 media URL
  caption: text("caption"), // Caption attached to media
  documentCategory: text("document_category"), // Identified doc type: 'pan_card', 'aadhaar_card', 'bank_statement', etc.
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  leadIdx: index("whatsapp_lead_attachments_lead_idx").on(table.leadId),
}));

export const insertWhatsappLeadAttachmentSchema = createInsertSchema(whatsappLeadAttachments).omit({
  id: true,
  createdAt: true,
});

// WhatsApp Custom Lead Fields - Configurable fields for lead capture per business
export const whatsappLeadFields = pgTable("whatsapp_lead_fields", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  fieldKey: text("field_key").notNull(), // Internal key for the field (e.g., "customer_name", "loan_amount", "course_name")
  fieldLabel: text("field_label").notNull(), // Display label (e.g., "Customer Name", "Loan Amount", "Course Name")
  fieldType: text("field_type").notNull().default("text"), // 'text' | 'number' | 'email' | 'phone' | 'currency'
  isRequired: boolean("is_required").notNull().default(false), // Whether this field is required for lead creation
  isDefault: boolean("is_default").notNull().default(false), // Whether this is a default/system field
  isEnabled: boolean("is_enabled").notNull().default(true), // Whether to extract this field
  displayOrder: integer("display_order").notNull().default(0), // Order in which to display the field
  defaultCrmFieldKey: text("default_crm_field_key"), // Optional default CRM field name for auto-mapping suggestions (e.g., "Name", "Mobile", "CompanyName")
  allowedValues: jsonb("allowed_values").$type<string[]>(), // Optional list of allowed values — AI will pick only from these
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessFieldKeyIdx: index("whatsapp_lead_fields_business_key_idx").on(table.businessAccountId, table.fieldKey),
}));

export const insertWhatsappLeadFieldSchema = createInsertSchema(whatsappLeadFields).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// WhatsApp Lead Field Types
export type InsertWhatsappLeadField = z.infer<typeof insertWhatsappLeadFieldSchema>;
export type WhatsappLeadField = typeof whatsappLeadFields.$inferSelect;

// WhatsApp Settings Types
export type InsertWhatsappSettings = z.infer<typeof insertWhatsappSettingsSchema>;
export type WhatsappSettings = typeof whatsappSettings.$inferSelect;

// WhatsApp Lead Types
export type InsertWhatsappLead = z.infer<typeof insertWhatsappLeadSchema>;
export type WhatsappLead = typeof whatsappLeads.$inferSelect;

// WhatsApp Lead Attachment Types
export type InsertWhatsappLeadAttachment = z.infer<typeof insertWhatsappLeadAttachmentSchema>;
export type WhatsappLeadAttachment = typeof whatsappLeadAttachments.$inferSelect;

// ============================================================================
// WhatsApp Structured Flows - Configurable conversation flows
// ============================================================================

// WhatsApp Flows - Define reusable conversation flows
export const whatsappFlows = pgTable("whatsapp_flows", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // Flow name (e.g., "Lead Capture Flow")
  description: text("description"), // Optional description
  isActive: text("is_active").notNull().default("false"), // 'true' | 'false' - Only one flow can be active per business
  triggerKeyword: text("trigger_keyword"), // Optional keyword to trigger this flow (e.g., "hi", "start")
  fallbackToAI: text("fallback_to_ai").notNull().default("true"), // 'true' | 'false' - Fallback to AI when user goes off-script
  adaptiveMode: text("adaptive_mode").notNull().default("false"), // 'true' | 'false' - Understand configured choices and early documents
  sessionTimeout: integer("session_timeout").default(30), // Session timeout in minutes (default 30)
  completionMessage: text("completion_message").default("Thank you! Your information has been recorded."),
  repeatMode: text("repeat_mode").notNull().default("once"), // 'once' | 'loop' - Whether users can repeat the flow after completion
  verificationRuleSetId: varchar("verification_rule_set_id"), // Optional FK → verificationRuleSets.id. When set, finalizeSessionCompletion runs verification automatically.
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertWhatsappFlowSchema = createInsertSchema(whatsappFlows).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// WhatsApp Flow Steps - Individual steps within a flow
export const whatsappFlowSteps = pgTable("whatsapp_flow_steps", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  flowId: varchar("flow_id").notNull().references(() => whatsappFlows.id, { onDelete: "cascade" }),
  stepKey: text("step_key").notNull(), // Unique key within flow (e.g., "start", "select_store", "capture_lead")
  stepOrder: integer("step_order").notNull().default(0), // Order for display/editing
  type: text("type").notNull().default("text"), // 'text' | 'buttons' | 'list' | 'input' | 'end'
  prompt: text("prompt").notNull(), // Message to send to user
  options: jsonb("options").$type<{
    buttons?: { id: string; title: string }[]; // For button type (max 3)
    dropdownItems?: { id: string; title: string; value: string; followUpPrompt?: string }[]; // For dropdown type (max 10). `title` shown to user, `value` stored in lead field.
    sections?: { title: string; rows: { id: string; title: string; description?: string }[] }[]; // For list type
    buttonText?: string; // For list type - the main button text
    inputValidation?: string; // For input type - regex or validation type
    requiredFields?: string[]; // For text/input type - required fields that must be collected
    selectedFields?: { fieldKey: string; fieldLabel: string; isRequired: boolean }[]; // All selected fields with required/optional flag
    copyFields?: { [buttonId: string]: { from: string; to: string }[] }; // Button tap copies answers (Journey tune-up)
    onlyIfFilled?: string[]; // ask the step only when all these fields have a value
    skipIfFilled?: string[]; // skip the step when all these fields have a value
  }>(), // Options for interactive messages
  nextStepMapping: jsonb("next_step_mapping").$type<{
    [optionId: string]: string; // Maps option ID to next step key
  }>(), // Conditional next step based on user selection
  defaultNextStep: text("default_next_step"), // Default next step if no mapping matches
  saveToField: text("save_to_field"), // Field name to save user response (e.g., "store_name", "customer_name")
  paused: boolean("paused").notNull().default(false),
  // The lead goes to the CRM only once the person has moved past this step or finished the journey
  // (whatsapp_flow_sessions.crm_step_passed_at). One step per flow at most.
  crmSyncAfter: boolean("crm_sync_after").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertWhatsappFlowStepSchema = createInsertSchema(whatsappFlowSteps).omit({
  id: true,
  createdAt: true,
});

// WhatsApp Flow Sessions - Track user progress through a flow
export const whatsappFlowSessions = pgTable("whatsapp_flow_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  flowId: varchar("flow_id").notNull().references(() => whatsappFlows.id, { onDelete: "cascade" }),
  senderPhone: text("sender_phone").notNull(), // User's WhatsApp phone number
  currentStepKey: text("current_step_key").notNull(), // Current step in the flow
  status: text("status").notNull().default("active"), // 'active' | 'completed' | 'expired' | 'abandoned'
  collectedData: jsonb("collected_data").$type<Record<string, any>>().default({}), // Data collected during flow
  lastMessageAt: timestamp("last_message_at").notNull().defaultNow(),
  expiresAt: timestamp("expires_at"), // Session expiry time (e.g., 24 hours)
  crmStepPassedAt: timestamp("crm_step_passed_at"), // when the person moved past the flow's "send to CRM after" step
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  businessSenderStatusIdx: index("whatsapp_flow_sessions_business_sender_status_idx").on(table.businessAccountId, table.senderPhone, table.status),
  statusLastMessageIdx: index("whatsapp_flow_sessions_status_last_message_idx").on(table.status, table.lastMessageAt),
}));

export const insertWhatsappFlowSessionSchema = createInsertSchema(whatsappFlowSessions).omit({
  id: true,
  createdAt: true,
});

// WhatsApp Flow Types
export type InsertWhatsappFlow = z.infer<typeof insertWhatsappFlowSchema>;
export type WhatsappFlow = typeof whatsappFlows.$inferSelect;

export type InsertWhatsappFlowStep = z.infer<typeof insertWhatsappFlowStepSchema>;
export type WhatsappFlowStep = typeof whatsappFlowSteps.$inferSelect;

export type InsertWhatsappFlowSession = z.infer<typeof insertWhatsappFlowSessionSchema>;
export type WhatsappFlowSession = typeof whatsappFlowSessions.$inferSelect;

// ============================================================================
// Configurable Verification Engine (Task #5)
// Generic rule-set driven engine for verifying lead documents against
// admin-defined rules. First demo use case: Jain Online student admission.
// ============================================================================

export const verificationRuleSets = pgTable("verification_rule_sets", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // e.g. "Student Admission — Jain Online"
  description: text("description"),
  isActive: boolean("is_active").notNull().default(true),
  isSystemSeed: boolean("is_system_seed").notNull().default(false), // Seeded by platform; can be cloned but not deleted
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessIdx: index("verification_rule_sets_business_idx").on(table.businessAccountId),
  businessNameUnique: uniqueIndex("verification_rule_sets_business_name_unique").on(table.businessAccountId, table.name),
}));

export const verificationRules = pgTable("verification_rules", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  ruleSetId: varchar("rule_set_id").notNull().references(() => verificationRuleSets.id, { onDelete: "cascade" }),
  ruleType: text("rule_type").notNull(), // 'cross_field' | 'threshold' | 'chronology' | 'presence'
  name: text("name").notNull(), // Human label, e.g. "Name must match across docs"
  config: jsonb("config").notNull(), // Rule-type-specific JSON config (see executors)
  severity: text("severity").notNull().default("warning"), // 'info' | 'warning' | 'blocker'
  messageTemplate: text("message_template").notNull(), // Supports {field}, {values}, {docs} substitution
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  ruleSetIdx: index("verification_rules_rule_set_idx").on(table.ruleSetId),
}));

export const insertVerificationRuleSetSchema = createInsertSchema(verificationRuleSets).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertVerificationRuleSchema = createInsertSchema(verificationRules).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertVerificationRuleSet = z.infer<typeof insertVerificationRuleSetSchema>;
export type VerificationRuleSet = typeof verificationRuleSets.$inferSelect;
export type InsertVerificationRule = z.infer<typeof insertVerificationRuleSchema>;
export type VerificationRule = typeof verificationRules.$inferSelect;

// =====================================================================
// WhatsApp Marketing Campaigns (gated by businessAccounts.whatsappMarketingEnabled)
// =====================================================================

// Reusable contact groups (CSV-imported audiences)
export const contactGroups = pgTable("contact_groups", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").default(""),
  contactCount: integer("contact_count").notNull().default(0), // Cached count for fast listing
  // Default country code for this group (digits only, e.g. "91", "1", "44").
  // null = "Mixed" — every phone in the group must already include its own
  // country code. At campaign send time, 10-digit phones in groups with a
  // default code get the code prepended before being shipped to MSG91.
  defaultCountryCode: text("default_country_code"),
  // 'static' = a fixed list (imported, typed in, or pulled once from leads / a workbook).
  // 'dynamic' = a saved segment: its contacts are recomputed from `rules` whenever a campaign
  // is sent (see contactGroupService.resolveAudienceContacts). Existing groups are 'static'.
  audienceType: text("audience_type").notNull().default("static"),
  // Where the audience's people come from, for 'dynamic' audiences and for static audiences
  // built from leads (so "Refresh from leads" can re-run the same filter). null = manual list.
  rules: jsonb("rules").$type<AudienceRules | null>(),
  lastRefreshedAt: timestamp("last_refreshed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Lead filter used by "audience from leads" and by dynamic lead segments. */
export interface AudienceLeadFilter {
  channels?: string[];          // website | whatsapp | instagram | facebook (empty = all enabled)
  lastNDays?: number | null;    // created in the last N days (wins over from/to)
  from?: string | null;         // ISO date (inclusive)
  to?: string | null;           // ISO date (inclusive)
  status?: string | null;       // channel lead status (e.g. WhatsApp lead "new")
  topic?: string | null;        // website lead topic of interest (tag)
  search?: string | null;       // matches name / email / phone / message
}

export interface AudienceContactCondition {
  field: string;                // "name" | "phone" | "attr:<key>"
  op: "equals" | "not_equals" | "contains" | "not_contains" | "is_empty" | "not_empty";
  value?: string;
}

export interface AudienceContactFilter {
  groupIds?: string[];          // static audiences to draw from (empty = all static audiences)
  match?: "all" | "any";
  conditions?: AudienceContactCondition[];
}

export type AudienceRules =
  | { source: "leads"; leads: AudienceLeadFilter }
  | { source: "contacts"; contacts: AudienceContactFilter };

export const insertContactGroupSchema = createInsertSchema(contactGroups).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// Individual contacts inside a contact group
export const contactGroupContacts = pgTable("contact_group_contacts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  groupId: varchar("group_id").notNull().references(() => contactGroups.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  phone: text("phone").notNull(), // Normalized phone digits only
  name: text("name").default(""),
  attributes: jsonb("attributes").$type<Record<string, string>>().default({}), // Extra CSV columns (city, etc.) usable as template params
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  groupIdx: index("contact_group_contacts_group_idx").on(table.groupId),
  bizGroupIdx: index("contact_group_contacts_biz_group_idx").on(table.businessAccountId, table.groupId),
}));

export const insertContactGroupContactSchema = createInsertSchema(contactGroupContacts).omit({
  id: true,
  createdAt: true,
});

// Approved WhatsApp templates (synced from MSG91 or created in-app)
export const whatsappTemplates = pgTable("whatsapp_templates", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // MSG91 template name (e.g. "promo_offer")
  language: text("language").notNull().default("en"),
  category: text("category").notNull().default("MARKETING"), // 'MARKETING' | 'UTILITY' | 'AUTHENTICATION'
  bodyText: text("body_text").notNull().default(""), // Body with {{1}}, {{2}} placeholders
  headerType: text("header_type").default("none"), // 'none' | 'text' | 'image' | 'document' | 'video'
  headerText: text("header_text").default(""),
  headerMediaUrl: text("header_media_url").default(""),
  footerText: text("footer_text").default(""),
  buttons: jsonb("buttons").$type<{ type: string; text: string; url?: string; phone?: string }[]>().default([]),
  paramCount: integer("param_count").notNull().default(0), // Number of {{N}} body params
  status: text("status").notNull().default("draft"), // 'draft' | 'pending' | 'approved' | 'rejected'
  msg91TemplateId: text("msg91_template_id"), // External MSG91 template id once submitted
  namespace: text("namespace"), // WABA template namespace (required by MSG91 send payload)
  rejectionReason: text("rejection_reason"),
  // When the approval status was last confirmed and how: 'provider' (checked with the
  // WhatsApp provider) | 'user_confirmed' (the business confirmed it is approved). null = never.
  statusCheckedAt: timestamp("status_checked_at"),
  statusSource: text("status_source"),
  sourceType: text("source_type").notNull().default("manual"), // 'manual' | 'msg91'
  sourceWhatsappNumber: text("source_whatsapp_number"), // Normalized business number used for MSG91 sync
  deletedAt: timestamp("deleted_at"), // Soft delete preserves campaign/automation history
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessActiveIdx: index("whatsapp_templates_business_active_idx").on(table.businessAccountId, table.deletedAt),
  businessSourceNumberIdx: index("whatsapp_templates_business_source_number_idx").on(
    table.businessAccountId,
    table.sourceType,
    table.sourceWhatsappNumber,
  ),
  msg91ScopedIdentityUnique: uniqueIndex("whatsapp_templates_msg91_scoped_identity_unique")
    .on(
      table.businessAccountId,
      table.sourceWhatsappNumber,
      table.name,
      table.language,
    )
    .where(sql`${table.sourceType} = 'msg91' AND ${table.sourceWhatsappNumber} IS NOT NULL`),
}));

export const insertWhatsappTemplateSchema = createInsertSchema(whatsappTemplates).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

/**
 * Reply classification config — defined PER CAMPAIGN, not hardcoded.
 *
 * This is what makes the campaign engine industry-agnostic. A debt-collection
 * campaign defines PTP / Can't Pay / Callback; an event campaign defines
 * Confirmed / Declined / Tentative. The AI classifier, the outcomes dashboard
 * and the CSV export all read this config at runtime, so supporting a new
 * vertical requires campaign config only — never a code change.
 */
export interface ClassificationCaptureField {
  fieldKey: string;                       // machine key, e.g. "ptp_date"
  fieldLabel: string;                     // human label, e.g. "Promised Payment Date"
  fieldType: "text" | "date" | "boolean"; // drives extraction hint + dashboard formatting
}
export interface ReplyClassification {
  key: string;          // stable machine key stored on the recipient row, e.g. "PTP"
  label: string;        // display label, e.g. "Promise to Pay"
  description: string;  // shown to the LLM classifier to disambiguate categories
  captureFields?: ClassificationCaptureField[]; // extra structured fields to extract
}

export interface AiWorkbookColumn {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "boolean";
  source: "system" | "ai" | "operator";
  editable: boolean;
  // Only set on a custom-linked workbook's own column: tells linking/refresh
  // which campaign-defined field should feed this column's values. Absent
  // means the column is plain manual data, untouched by campaign sync.
  campaignMapping?: { source: AiWorkbookCampaignResultMapping["source"]; format: AiWorkbookCampaignResultMapping["format"] } | null;
}

export interface AiWorkbookRow {
  id: string;
  sourceRecipientId?: string;
  values: Record<string, string | number | boolean | null>;
  aiValues?: Record<string, string | number | boolean | null>;
  updatedAt?: string;
}

export interface AiWorkbookSheet {
  id: string;
  name: string;
  kind: "recipients" | "outcomes" | "custom";
  columns: AiWorkbookColumn[];
  rows: AiWorkbookRow[];
}

/**
 * A user-confirmed instruction for writing a campaign recipient result into a
 * workbook column. The source vocabulary is deliberately closed; an AI helper
 * may suggest a mapping, but only application code performs the final write.
 */
export interface AiWorkbookCampaignResultMapping {
  destinationColumnKey: string;
  source:
    | "outcome_label"
    | "outcome_key"
    | "delivery_status"
    | "callback_required"
    | "callback_reason"
    | "customer_feedback"
    | "reply_count"
    | "first_reply_at"
    | "classified_at"
    | `capture:${string}`;
  format: "text" | "yes_no" | "iso_date" | "date" | "number";
  overwrite: "if_empty" | "always";
}

// Marketing campaign — a planned send to one or more groups
export const marketingCampaigns = pgTable("marketing_campaigns", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  campaignType: text("campaign_type").notNull().default("one_time"), // one_time | automation
  templateId: varchar("template_id").notNull().references(() => whatsappTemplates.id, { onDelete: "restrict" }),
  templateParams: jsonb("template_params").$type<string[]>().default([]), // Static param values OR placeholders like "{{name}}" mapping to contact attributes
  groupIds: jsonb("group_ids").$type<string[]>().notNull().default([]), // Target contact groups
  // Optional live audience definition for recurring campaign blueprints.  These
  // are deliberately separate from groupIds: executions snapshot recipients
  // into a generated group, while a blueprint always re-reads this workbook.
  recipientSourceType: text("recipient_source_type"), // ai_workbook | contact_groups
  // The database migration owns this FK. Keeping the Drizzle field unlinked
  // avoids a circular inferred type with whatsappAiWorkbooks.sourceCampaignId.
  recipientWorkbookId: varchar("recipient_workbook_id"),
  recipientWorkbookSheetId: text("recipient_workbook_sheet_id"),
  recipientPhoneColumn: text("recipient_phone_column"),
  recipientNameColumn: text("recipient_name_column").default(""),
  recipientRecordKeyColumn: text("recipient_record_key_column"),
  recipientDateColumn: text("recipient_date_column"),
  recipientDateOffsetDays: integer("recipient_date_offset_days").notNull().default(0),
  recipientStatusColumn: text("recipient_status_column").default(""),
  recipientEligibleStatuses: jsonb("recipient_eligible_statuses").$type<string[]>().default([]),
  // Only these imported fields may be placed in Campaign AI prompts.
  recipientAiAllowedFields: jsonb("recipient_ai_allowed_fields").$type<string[]>().default([]),
  status: text("status").notNull().default("draft"), // 'draft' | 'scheduled' | 'sending' | 'completed' | 'cancelled' | 'failed'
  scheduledAt: timestamp("scheduled_at"), // When to send (null = send now once started)
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  totalRecipients: integer("total_recipients").notNull().default(0),
  sentCount: integer("sent_count").notNull().default(0),
  failedCount: integer("failed_count").notNull().default(0),
  repliedCount: integer("replied_count").notNull().default(0),
  optedOutCount: integer("opted_out_count").notNull().default(0),
  // Campaign-specific AI negotiation config
  aiEnabled: text("ai_enabled").notNull().default("true"), // 'true' | 'false'
  // With AI replies off: 'true' starts the business's WhatsApp journey (the one switched on) when
  // someone first replies, so the reply can become a lead. 'false' leaves replies to the usual
  // WhatsApp replies (journey only if it would start anyway, keyword replies, AI).
  replyStartsJourney: text("reply_starts_journey").notNull().default("false"),
  aiAgentName: text("ai_agent_name").default("Sales Agent"),
  aiSystemPrompt: text("ai_system_prompt").default(""), // Custom negotiation persona/instructions
  aiUseFaqs: text("ai_use_faqs").notNull().default("true"),
  aiUseDocs: text("ai_use_docs").notNull().default("true"),
  aiUseProducts: text("ai_use_products").notNull().default("true"),
  aiKnowledgeDocIds: jsonb("ai_knowledge_doc_ids").$type<string[]>().default([]), // Optional: scope to specific training docs
  // Reply classification — campaign-defined outcome categories. Empty array =
  // broadcast-only campaign, classification step is skipped entirely.
  replyClassifications: jsonb("reply_classifications").$type<ReplyClassification[]>().default([]),
  // Cost controls
  aiDailyTokenBudget: integer("ai_daily_token_budget").notNull().default(50000), // Per-day token cap for this campaign's AI replies
  aiMaxRepliesPerRecipient: integer("ai_max_replies_per_recipient").notNull().default(20), // Hard cap on AI turns per contact
  aiTokensUsedToday: integer("ai_tokens_used_today").notNull().default(0),
  aiUsageDate: text("ai_usage_date"), // YYYY-MM-DD bucket for daily reset
  // Liveness
  heartbeatAt: timestamp("heartbeat_at"), // Bumped each send-loop tick; powers stuck-campaign detection
  // Quiet hours (optional). Both null = send at any time (the original behaviour).
  // "HH:mm" in quietHoursTimezone (null = Asia/Kolkata). A start later than the
  // end is an overnight window, e.g. 21:00 → 09:00.
  quietHoursStart: text("quiet_hours_start"),
  quietHoursEnd: text("quiet_hours_end"),
  quietHoursTimezone: text("quiet_hours_timezone"),
  // Why a campaign with status 'paused' is paused ('quiet_hours'). The scheduler
  // resumes it once the reason no longer applies.
  pauseReason: text("pause_reason"),
  pausedAt: timestamp("paused_at"),
  // A/B test (optional). variantSplitPercent = share of recipients (1-99) that get
  // template B; null = no test, everyone gets templateId.
  variantBTemplateId: varchar("variant_b_template_id").references(() => whatsappTemplates.id, { onDelete: "set null" }),
  variantBTemplateParams: jsonb("variant_b_template_params").$type<string[]>().default([]),
  variantSplitPercent: integer("variant_split_percent"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  recipientWorkbookIdx: index("marketing_campaigns_recipient_workbook_idx").on(table.businessAccountId, table.recipientWorkbookId),
  statusIdx: index("marketing_campaigns_status_idx").on(table.status),
}));

export const insertMarketingCampaignSchema = createInsertSchema(marketingCampaigns).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  startedAt: true,
  completedAt: true,
  totalRecipients: true,
  sentCount: true,
  failedCount: true,
  repliedCount: true,
  optedOutCount: true,
});

// Campaign automations create ordinary marketing campaign executions from a
// reusable draft campaign blueprint. Legacy upload/workbook definitions remain
// supported for backward compatibility.
export const whatsappCampaignAutomations = pgTable("whatsapp_campaign_automations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  sourceType: text("source_type").notNull().default("upload"), // upload | ai_workbook | campaign_blueprint
  sourceCampaignId: varchar("source_campaign_id").references(() => marketingCampaigns.id, { onDelete: "set null" }),
  sourceWorkbookId: varchar("source_workbook_id").references(() => whatsappAiWorkbooks.id, { onDelete: "set null" }),
  sourceWorkbookSheetId: text("source_workbook_sheet_id"),
  sourceGroupIds: jsonb("source_group_ids").$type<string[]>().default([]),
  templateId: varchar("template_id").notNull().references(() => whatsappTemplates.id, { onDelete: "restrict" }),
  templateParams: jsonb("template_params").$type<string[]>().default([]),
  phoneColumn: text("phone_column").notNull(),
  nameColumn: text("name_column").default(""),
  recordKeyColumn: text("record_key_column").notNull(),
  dateColumn: text("date_column").notNull(),
  // A negative number targets dates before the configured field; a positive
  // number targets dates after it. For example, -3 means "three days before due date".
  dateOffsetDays: integer("date_offset_days").notNull().default(0),
  statusColumn: text("status_column").default(""),
  eligibleStatuses: jsonb("eligible_statuses").$type<string[]>().default([]),
  defaultCountryCode: text("default_country_code").notNull().default("91"),
  // 'review' creates an awaiting-review run; 'automatic' schedules it as soon
  // as a valid daily upload has been processed.
  sendMode: text("send_mode").notNull().default("review"),
  sendTime: text("send_time").notNull().default("10:00"), // HH:mm in timezone
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  enabled: boolean("enabled").notNull().default(true),
  // Automatic daily runs. Off by default so existing automations keep the
  // manual "Validate -> Create run" flow. When on, the automation scheduler
  // validates and creates the run itself at sendTime (in `timezone`) on the
  // chosen weekdays (0 = Sunday ... 6 = Saturday; empty = every day).
  scheduleEnabled: boolean("schedule_enabled").notNull().default(false),
  scheduleDays: jsonb("schedule_days").$type<number[]>().default([]),
  // When the schedule was last switched on. A day whose send time was already
  // past at that moment is not back-filled.
  scheduleActivatedAt: timestamp("schedule_activated_at"),
  deletedAt: timestamp("deleted_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessIdx: index("wa_automation_business_idx").on(table.businessAccountId),
  businessCampaignIdx: index("wa_automation_business_campaign_idx").on(table.businessAccountId, table.sourceCampaignId),
  businessEnabledIdx: index("wa_automation_business_enabled_idx").on(table.businessAccountId, table.enabled),
  businessDeletedIdx: index("wa_automation_business_deleted_idx").on(table.businessAccountId, table.deletedAt),
}));

// Every spreadsheet upload is an immutable run. It links to the generated
// contact group and ordinary marketing campaign so operators can audit the
// exact audience and delivery outcome without storing the source workbook.
export const whatsappCampaignAutomationRuns = pgTable("whatsapp_campaign_automation_runs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  automationId: varchar("automation_id").notNull().references(() => whatsappCampaignAutomations.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  campaignId: varchar("campaign_id").references(() => marketingCampaigns.id, { onDelete: "set null" }),
  contactGroupId: varchar("contact_group_id").references(() => contactGroups.id, { onDelete: "set null" }),
  sourceFileName: text("source_file_name").notNull(),
  sourceType: text("source_type").notNull().default("upload"), // upload | ai_workbook | campaign_blueprint
  // Blueprint provenance is an immutable audit snapshot. The original campaign
  // may later be renamed or deleted without rewriting historical runs.
  sourceCampaignId: varchar("source_campaign_id"),
  sourceCampaignName: text("source_campaign_name"),
  sourceCampaignUpdatedAt: timestamp("source_campaign_updated_at"),
  // Run provenance is an immutable audit snapshot, not a live relationship.
  // These identifiers deliberately remain after a workbook is permanently deleted.
  sourceWorkbookId: varchar("source_workbook_id"),
  sourceWorkbookVersionId: varchar("source_workbook_version_id"),
  sourceWorkbookSheetId: text("source_workbook_sheet_id"),
  sourceWorkbookName: text("source_workbook_name"),
  sourceWorkbookVersionNumber: integer("source_workbook_version_number"),
  sourceWorkbookRevision: integer("source_workbook_revision"),
  sourceWorkbookSheetName: text("source_workbook_sheet_name"),
  sourceGroupIds: jsonb("source_group_ids").$type<string[]>().default([]),
  sourceGroupNames: jsonb("source_group_names").$type<string[]>().default([]),
  // Immutable run evidence. Workbooks can edit a version in place and generated
  // contact groups can later be removed, so provenance IDs alone are insufficient.
  sourceSnapshot: jsonb("source_snapshot").$type<{
    columns: { key: string; label: string }[];
    recipients: {
      rowNumber: number;
      recordKey: string;
      phone: string;
      name: string;
      attributes: Record<string, string>;
    }[];
  }>(),
  blueprintSnapshot: jsonb("blueprint_snapshot").$type<Record<string, unknown>>(),
  status: text("status").notNull().default("awaiting_review"), // awaiting_review | scheduled | failed | cancelled
  scheduledAt: timestamp("scheduled_at"),
  totalRows: integer("total_rows").notNull().default(0),
  eligibleRows: integer("eligible_rows").notNull().default(0),
  excludedRows: integer("excluded_rows").notNull().default(0),
  invalidRows: integer("invalid_rows").notNull().default(0),
  duplicateRows: integer("duplicate_rows").notNull().default(0),
  errorMessage: text("error_message"),
  approvedAt: timestamp("approved_at"),
  // 'manual' (Validate -> Create run) or 'schedule' (created by the scheduler).
  trigger: text("trigger").notNull().default("manual"),
  // For scheduled runs: the local date (YYYY-MM-DD in the automation timezone)
  // the run belongs to. Unique per automation, so a day can never get two runs.
  scheduleRunDate: text("schedule_run_date"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  automationCreatedIdx: index("wa_automation_runs_automation_created_idx").on(table.automationId, table.createdAt),
  businessStatusIdx: index("wa_automation_runs_business_status_idx").on(table.businessAccountId, table.status),
  automationScheduleDateUniq: uniqueIndex("wa_automation_runs_automation_schedule_date_uniq").on(table.automationId, table.scheduleRunDate),
}));

// One row per automation per scheduled day: the scheduler's atomic claim and
// its readable history. The unique (automation, run_date) key is what makes the
// scheduler safe across restarts and across several server instances: only the
// instance whose INSERT wins goes on to validate and create the run.
export const whatsappCampaignAutomationScheduleAttempts = pgTable("whatsapp_campaign_automation_schedule_attempts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  automationId: varchar("automation_id").notNull().references(() => whatsappCampaignAutomations.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  runDate: text("run_date").notNull(), // YYYY-MM-DD in the automation timezone
  scheduledFor: timestamp("scheduled_for").notNull(),
  // running | created | skipped | failed
  status: text("status").notNull().default("running"),
  // scheduled | awaiting_review | nothing_due | validation_failed | missed | interrupted | campaigns_off | needs_upload
  outcome: text("outcome"),
  reason: text("reason"),
  runId: varchar("run_id").references(() => whatsappCampaignAutomationRuns.id, { onDelete: "set null" }),
  eligibleRows: integer("eligible_rows").notNull().default(0),
  claimedBy: text("claimed_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  finishedAt: timestamp("finished_at"),
}, (table) => ({
  automationDateUniq: uniqueIndex("wa_automation_schedule_attempts_automation_date_uniq").on(table.automationId, table.runDate),
  businessCreatedIdx: index("wa_automation_schedule_attempts_business_created_idx").on(table.businessAccountId, table.createdAt),
  statusIdx: index("wa_automation_schedule_attempts_status_idx").on(table.status, table.createdAt),
}));

// Stable business record keys (for example loan-id + installment-id) prevent
// repeated daily uploads from dispatching the same automation event twice.
export const whatsappCampaignAutomationDispatches = pgTable("whatsapp_campaign_automation_dispatches", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  automationId: varchar("automation_id").notNull().references(() => whatsappCampaignAutomations.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  runId: varchar("run_id").notNull().references(() => whatsappCampaignAutomationRuns.id, { onDelete: "restrict" }),
  recordKey: text("record_key").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  automationKeyUniq: uniqueIndex("wa_automation_dispatches_automation_key_uniq").on(table.automationId, table.recordKey),
  runIdx: index("wa_automation_dispatches_run_idx").on(table.runId),
}));

// Per-recipient row for a campaign (one per phone)
export const marketingCampaignRecipients = pgTable("marketing_campaign_recipients", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  campaignId: varchar("campaign_id").notNull().references(() => marketingCampaigns.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  groupId: varchar("group_id").references(() => contactGroups.id, { onDelete: "set null" }),
  phone: text("phone").notNull(), // Normalized phone
  name: text("name").default(""),
  attributes: jsonb("attributes").$type<Record<string, string>>().default({}),
  status: text("status").notNull().default("pending"), // 'pending' | 'claimed' | 'queued' | 'sent' | 'delivered' | 'read' | 'failed' | 'expired' | 'opted_out' | 'replied'
  // Status lifecycle (industry-standard, mirrors Twilio / Infobip / Meta Cloud API):
  //   pending  → claimed → queued → sent → delivered → read → replied
  //                                     ↘ failed
  //                       (queued)  → expired (no provider confirmation within TTL)
  // 'queued'  = MSG91 returned 2xx and gave us a UUID; provider has accepted but Meta has NOT confirmed yet
  // 'sent'    = Meta confirmed acceptance via async delivery webhook (reportType ~ "sent"/"submitted")
  // 'expired' = Stuck in 'queued' beyond TTL (24h) — provider never sent a status update; treated as failure
  msg91MessageId: text("msg91_message_id"),
  errorMessage: text("error_message"),
  // Raw provider (MSG91) response payload from the send call. Stored so we
  // can debug "did this actually send?" questions without depending on log
  // file rotation. Populated on both success and documented-error responses.
  providerResponse: jsonb("provider_response"),
  // Canonical international phone (digits only, no +) actually shipped to
  // MSG91 — the result of applying the contact group's default country code
  // to `phone`. Persisted so inbound webhooks (which always carry the full
  // international sender number) can match the right recipient even when
  // `phone` itself is the local 10-digit form pasted into the contact group.
  sendPhone: text("send_phone"),
  sentAt: timestamp("sent_at"),
  deliveredAt: timestamp("delivered_at"),
  readAt: timestamp("read_at"),
  firstReplyAt: timestamp("first_reply_at"),
  replyCount: integer("reply_count").notNull().default(0),
  aiReplyCount: integer("ai_reply_count").notNull().default(0), // # AI replies sent to this recipient
  claimedAt: timestamp("claimed_at"), // When a worker claimed this row for sending; powers stale-claim recovery
  // ── Outcome tracking ──────────────────────────────────────────────────────
  // Populated by the AI classifier after each inbound reply. `primaryClassification`
  // holds a `key` from the owning campaign's replyClassifications list; `dispositionData`
  // holds that classification's captureFields (e.g. { ptp_date: "2026-09-05" }).
  // callbackRequired is promoted to a first-class column because "this person needs
  // a human" is universal across every vertical and drives an operational queue.
  primaryClassification: text("primary_classification"),
  dispositionData: jsonb("disposition_data").$type<Record<string, string>>().default({}),
  callbackRequired: boolean("callback_required").notNull().default(false),
  callbackReason: text("callback_reason"),
  customerFeedback: text("customer_feedback"), // verbatim customer statement, captured regardless of classification
  classifiedAt: timestamp("classified_at"),
  // A/B test arm this recipient was assigned at snapshot time ('A' | 'B'); null = no test.
  variant: text("variant"),
  // When the provider accepted the campaign message (follow-up timers count from here).
  dispatchedAt: timestamp("dispatched_at"),
  // ── Campaign replies: human takeover / handover ───────────────────────────
  // aiPaused: the campaign AI must not auto-reply to this customer (staff took
  // over, or the AI handed over to a human). needsHuman: shown + filterable in
  // Campaign replies until staff resume the AI or mark it handled.
  aiPaused: boolean("ai_paused").notNull().default(false),
  aiPausedAt: timestamp("ai_paused_at"),
  aiPausedReason: text("ai_paused_reason"), // 'staff' | 'handover'
  needsHuman: boolean("needs_human").notNull().default(false),
  needsHumanReason: text("needs_human_reason"),
  needsHumanAt: timestamp("needs_human_at"),
  handoverSentAt: timestamp("handover_sent_at"), // the one polite handover message was sent
  staffLastReadAt: timestamp("staff_last_read_at"), // powers the "Unread" filter
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  campaignIdx: index("mkt_recipients_campaign_idx").on(table.campaignId),
  bizPhoneIdx: index("mkt_recipients_biz_phone_idx").on(table.businessAccountId, table.phone),
  bizSentAtIdx: index("mkt_recipients_biz_sent_at_idx").on(table.businessAccountId, table.sentAt),
  campaignStatusIdx: index("mkt_recipients_campaign_status_idx").on(table.campaignId, table.status),
  msg91MsgIdx: index("mkt_recipients_msg91_msg_idx").on(table.businessAccountId, table.msg91MessageId),
  bizSendPhoneIdx: index("mkt_recipients_biz_send_phone_idx").on(table.businessAccountId, table.sendPhone),
  // Campaign replies inbox: threads with a reply, newest first, across campaigns.
  bizFirstReplyIdx: index("mkt_recipients_biz_first_reply_idx").on(table.businessAccountId, table.firstReplyAt),
}));

export const insertMarketingCampaignRecipientSchema = createInsertSchema(marketingCampaignRecipients).omit({
  id: true,
  createdAt: true,
});

// Follow-up steps: "if no reply within N hours, send template X". One row per
// step (stepNumber 1, 2, …); step n waits for step n-1 to have been sent.
export const marketingCampaignFollowUps = pgTable("marketing_campaign_follow_ups", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  campaignId: varchar("campaign_id").notNull().references(() => marketingCampaigns.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  stepNumber: integer("step_number").notNull().default(1),
  delayHours: integer("delay_hours").notNull().default(24),
  templateId: varchar("template_id").notNull().references(() => whatsappTemplates.id, { onDelete: "restrict" }),
  templateParams: jsonb("template_params").$type<string[]>().default([]),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  campaignStepUnique: uniqueIndex("mkt_follow_ups_campaign_step_unique").on(table.campaignId, table.stepNumber),
}));

// One row per (follow-up step, recipient). The unique index is the idempotency
// guard: a worker inserts the row BEFORE sending, so a step is never sent twice.
export const marketingCampaignFollowUpSends = pgTable("marketing_campaign_follow_up_sends", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  followUpId: varchar("follow_up_id").notNull().references(() => marketingCampaignFollowUps.id, { onDelete: "cascade" }),
  campaignId: varchar("campaign_id").notNull().references(() => marketingCampaigns.id, { onDelete: "cascade" }),
  recipientId: varchar("recipient_id").notNull().references(() => marketingCampaignRecipients.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("sending"), // sending | sent | failed | skipped
  msg91MessageId: text("msg91_message_id"),
  errorMessage: text("error_message"),
  sendPhone: text("send_phone"),
  sentAt: timestamp("sent_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  followUpRecipientUnique: uniqueIndex("mkt_follow_up_sends_step_recipient_unique").on(table.followUpId, table.recipientId),
  campaignIdx: index("mkt_follow_up_sends_campaign_idx").on(table.campaignId),
}));

// Log of "Send test to my phone" messages. Never a campaign recipient; also the
// source of the per-business hourly limit.
export const marketingCampaignTestSends = pgTable("marketing_campaign_test_sends", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  campaignId: varchar("campaign_id").references(() => marketingCampaigns.id, { onDelete: "set null" }),
  templateId: varchar("template_id").references(() => whatsappTemplates.id, { onDelete: "set null" }),
  userId: varchar("user_id"),
  phone: text("phone").notNull(),
  status: text("status").notNull().default("sending"), // sending | sent | failed
  msg91MessageId: text("msg91_message_id"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  bizCreatedIdx: index("mkt_test_sends_biz_created_idx").on(table.businessAccountId, table.createdAt),
}));

export type MarketingCampaignFollowUp = typeof marketingCampaignFollowUps.$inferSelect;
export type MarketingCampaignFollowUpSend = typeof marketingCampaignFollowUpSends.$inferSelect;

// AI conversation transcript — every inbound + AI outbound for a campaign recipient
export const marketingCampaignMessages = pgTable("marketing_campaign_messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  campaignId: varchar("campaign_id").notNull().references(() => marketingCampaigns.id, { onDelete: "cascade" }),
  recipientId: varchar("recipient_id").notNull().references(() => marketingCampaignRecipients.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  direction: text("direction").notNull(), // 'outbound_template' | 'outbound_ai' | 'outbound_staff' (manual reply by the business) | 'inbound'
  body: text("body").notNull().default(""),
  metadata: jsonb("metadata").$type<Record<string, any>>().default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  recipientCreatedIdx: index("mkt_messages_recipient_created_idx").on(table.recipientId, table.createdAt),
  campaignCreatedIdx: index("mkt_messages_campaign_created_idx").on(table.campaignId, table.createdAt),
}));

// Editable, versioned spreadsheet workspaces built from campaign recipients and outcomes.
// Campaign rows remain immutable; workbook versions hold independent snapshots and operator edits.
export const whatsappAiWorkbooks = pgTable("whatsapp_ai_workbooks", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").default(""),
  sourceCampaignId: varchar("source_campaign_id").references(() => marketingCampaigns.id, { onDelete: "set null" }),
  status: text("status").notNull().default("active"), // active | archived
  // Last time linked campaign results were checked/pulled into this workbook (auto or manual).
  lastSyncedAt: timestamp("last_synced_at"),
  // Touched by the editor every minute while someone has unsaved changes, so the automatic
  // result sync never creates a new version underneath an open edit.
  editingHeartbeatAt: timestamp("editing_heartbeat_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessUpdatedIdx: index("wa_ai_workbooks_business_updated_idx").on(table.businessAccountId, table.updatedAt),
  sourceCampaignIdx: index("wa_ai_workbooks_source_campaign_idx").on(table.sourceCampaignId),
}));

export const whatsappAiWorkbookVersions = pgTable("whatsapp_ai_workbook_versions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  workbookId: varchar("workbook_id").notNull().references(() => whatsappAiWorkbooks.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  sourceCampaignId: varchar("source_campaign_id").references(() => marketingCampaigns.id, { onDelete: "set null" }),
  versionNumber: integer("version_number").notNull(),
  revision: integer("revision").notNull().default(1),
  source: text("source").notNull().default("manual"), // campaign | manual | import | duplicate
  sourceFileName: text("source_file_name"),
  sheets: jsonb("sheets").$type<AiWorkbookSheet[]>().notNull().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  workbookVersionUniq: uniqueIndex("wa_ai_workbook_versions_workbook_version_uniq").on(table.workbookId, table.versionNumber),
  workbookCreatedIdx: index("wa_ai_workbook_versions_workbook_created_idx").on(table.workbookId, table.createdAt),
  businessIdx: index("wa_ai_workbook_versions_business_idx").on(table.businessAccountId),
}));

/**
 * Connects one workbook tab/audience to a later campaign without mutating the
 * campaign's immutable recipient snapshot. `rowIdsByPhone` is captured when
 * the audience is created, before contact-group de-duplication.
 */
export const whatsappAiWorkbookCampaignLinks = pgTable("whatsapp_ai_workbook_campaign_links", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  workbookId: varchar("workbook_id").notNull().references(() => whatsappAiWorkbooks.id, { onDelete: "cascade" }),
  workbookVersionId: varchar("workbook_version_id").notNull().references(() => whatsappAiWorkbookVersions.id, { onDelete: "restrict" }),
  contactGroupId: varchar("contact_group_id").notNull().references(() => contactGroups.id, { onDelete: "cascade" }),
  campaignId: varchar("campaign_id").references(() => marketingCampaigns.id, { onDelete: "set null" }),
  sheetId: text("sheet_id").notNull(),
  mappings: jsonb("mappings").$type<AiWorkbookCampaignResultMapping[]>().notNull().default([]),
  rowIdsByPhone: jsonb("row_ids_by_phone").$type<Record<string, string>>().notNull().default({}),
  status: text("status").notNull().default("audience_ready"), // audience_ready | campaign_attached | synced
  lastSyncedAt: timestamp("last_synced_at"),
  lastSyncedVersionId: varchar("last_synced_version_id").references(() => whatsappAiWorkbookVersions.id, { onDelete: "set null" }),
  syncedRowCount: integer("synced_row_count").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  workbookCreatedIdx: index("wa_ai_workbook_campaign_links_workbook_created_idx").on(table.workbookId, table.createdAt),
  groupIdx: index("wa_ai_workbook_campaign_links_group_idx").on(table.contactGroupId),
  campaignIdx: index("wa_ai_workbook_campaign_links_campaign_idx").on(table.campaignId),
  businessIdx: index("wa_ai_workbook_campaign_links_business_idx").on(table.businessAccountId),
}));

// Persistent webhook idempotency store — replaces in-memory dedup so it works across pods/restarts
export const webhookEvents = pgTable("webhook_events", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  source: text("source").notNull(), // 'msg91' | other providers in future
  providerId: text("provider_id").notNull(), // Provider's unique message/event id (uuid, requestId, etc.)
  kind: text("kind").default("inbound"), // 'inbound' | 'delivery' | 'read' | 'failed' | 'sender_dedup'
  receivedAt: timestamp("received_at").notNull().defaultNow(),
  // Set once the event was handled; a claim left unfinished (crash/restart) can be taken over by a retry.
  processedAt: timestamp("processed_at"),
}, (table) => ({
  uniq: uniqueIndex("webhook_events_biz_source_pid_uniq").on(table.businessAccountId, table.source, table.providerId),
  receivedIdx: index("webhook_events_received_idx").on(table.receivedAt),
}));

export const insertMarketingCampaignMessageSchema = createInsertSchema(marketingCampaignMessages).omit({
  id: true,
  createdAt: true,
});

// STOP keyword opt-out registry (per business)
export const whatsappOptOuts = pgTable("whatsapp_opt_outs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  phone: text("phone").notNull(), // Normalized digits-only phone
  reason: text("reason").default("user_stop"), // 'user_stop' | 'manual' | 'bounce'
  campaignId: varchar("campaign_id").references(() => marketingCampaigns.id, { onDelete: "set null" }), // Campaign that triggered the opt-out (if any)
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  businessPhoneIdx: index("whatsapp_opt_outs_business_phone_idx").on(table.businessAccountId, table.phone),
}));

export const insertWhatsappOptOutSchema = createInsertSchema(whatsappOptOuts).omit({
  id: true,
  createdAt: true,
});

// Marketing types
export type InsertContactGroup = z.infer<typeof insertContactGroupSchema>;
export type ContactGroup = typeof contactGroups.$inferSelect;
export type InsertContactGroupContact = z.infer<typeof insertContactGroupContactSchema>;
export type ContactGroupContact = typeof contactGroupContacts.$inferSelect;
export type InsertWhatsappTemplate = z.infer<typeof insertWhatsappTemplateSchema>;
export type WhatsappTemplate = typeof whatsappTemplates.$inferSelect;
export type InsertMarketingCampaign = z.infer<typeof insertMarketingCampaignSchema>;
export type MarketingCampaign = typeof marketingCampaigns.$inferSelect;
export type WhatsappCampaignAutomation = typeof whatsappCampaignAutomations.$inferSelect;
export type WhatsappCampaignAutomationRun = typeof whatsappCampaignAutomationRuns.$inferSelect;
export type WhatsappCampaignAutomationScheduleAttempt = typeof whatsappCampaignAutomationScheduleAttempts.$inferSelect;
export type InsertMarketingCampaignRecipient = z.infer<typeof insertMarketingCampaignRecipientSchema>;
export type MarketingCampaignRecipient = typeof marketingCampaignRecipients.$inferSelect;
export type InsertMarketingCampaignMessage = z.infer<typeof insertMarketingCampaignMessageSchema>;
export type MarketingCampaignMessage = typeof marketingCampaignMessages.$inferSelect;
export type WhatsappAiWorkbook = typeof whatsappAiWorkbooks.$inferSelect;
export type WhatsappAiWorkbookVersion = typeof whatsappAiWorkbookVersions.$inferSelect;
export type WhatsappAiWorkbookCampaignLink = typeof whatsappAiWorkbookCampaignLinks.$inferSelect;
export type InsertWhatsappOptOut = z.infer<typeof insertWhatsappOptOutSchema>;
export type WhatsappOptOut = typeof whatsappOptOuts.$inferSelect;

// Chat Menu Configuration - Welcome screen settings
export const chatMenuConfigs = pgTable("chat_menu_configs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  enabled: text("enabled").notNull().default("false"), // 'true' | 'false' - Enable menu mode (vs direct chat)
  welcomeMessage: text("welcome_message").default("Hi! How can I help you today?"),
  avatarUrl: text("avatar_url"), // Optional custom avatar for menu screen
  quickChips: jsonb("quick_chips").$type<{ label: string; emoji?: string; action: string; actionValue?: string }[]>().default([]), // Quick action chips at top
  footerText: text("footer_text"), // Optional footer text (e.g., "Are you an existing customer? Login")
  footerLinkText: text("footer_link_text"), // Link text in footer
  footerLinkUrl: text("footer_link_url"), // Link URL in footer
  persistentCtaEnabled: text("persistent_cta_enabled").notNull().default("false"), // Show persistent CTA button
  persistentCtaLabel: text("persistent_cta_label").default("Talk to Counsellor"),
  persistentCtaIcon: text("persistent_cta_icon").default("phone"), // Icon name
  persistentCtaAction: text("persistent_cta_action").default("chat"), // 'chat' | 'url' | 'phone' | 'lead_form'
  persistentCtaValue: text("persistent_cta_value"), // URL or phone number
  persistentCtaStyle: text("persistent_cta_style").default("chatbox"), // 'chatbox' | 'plain'
  chatInsteadStyle: text("chat_instead_style").default("plain"), // 'chatbox' | 'plain'
  leadFormFields: text("lead_form_fields").default("name,phone"), // Comma-separated field names for lead form: 'name', 'phone', 'email'
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertChatMenuConfigSchema = createInsertSchema(chatMenuConfigs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// Chat Menu Items - Hierarchical menu structure
export const chatMenuItems = pgTable("chat_menu_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  parentId: varchar("parent_id"), // Parent menu item ID for hierarchy (null for root items)
  title: text("title").notNull(),
  subtitle: text("subtitle"), // Description shown below title
  icon: text("icon").default("folder"), // Lucide icon name
  iconBgColor: text("icon_bg_color").default("#E0E7FF"), // Icon background color
  iconColor: text("icon_color").default("#4F46E5"), // Icon color
  sortOrder: integer("sort_order").notNull().default(0),
  itemType: text("item_type").notNull().default("navigate"), // 'navigate' | 'chat' | 'url' | 'phone' | 'form' | 'detail'
  actionValue: text("action_value"), // URL, phone, journey ID, or submenu ID based on itemType
  leadFormFields: text("lead_form_fields"), // JSON config for lead form fields when itemType is 'lead_form'
  isActive: text("is_active").notNull().default("true"), // 'true' | 'false'
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertChatMenuItemSchema = createInsertSchema(chatMenuItems).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// Chat Menu Item Details - Rich content for detail views
export const chatMenuItemDetails = pgTable("chat_menu_item_details", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  menuItemId: varchar("menu_item_id").notNull().references(() => chatMenuItems.id, { onDelete: "cascade" }),
  tabs: jsonb("tabs").$type<{ id: string; label: string; content: string }[]>().default([]), // Tabbed content
  tags: jsonb("tags").$type<{ label: string; color?: string }[]>().default([]), // Tags like "3 Years", "Popular"
  headerLinks: jsonb("header_links").$type<{ icon?: string; label: string; url: string }[]>().default([]), // Links like "Download Brochure"
  actionButtons: jsonb("action_buttons").$type<{ label: string; icon?: string; action: string; actionValue?: string; variant?: string }[]>().default([]), // CTA buttons
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertChatMenuItemDetailSchema = createInsertSchema(chatMenuItemDetails).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertVisitorDailyStatsSchema = createInsertSchema(visitorDailyStats).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// Chat Menu Types
export type InsertChatMenuConfig = z.infer<typeof insertChatMenuConfigSchema>;
export type ChatMenuConfig = typeof chatMenuConfigs.$inferSelect;

export type InsertChatMenuItem = z.infer<typeof insertChatMenuItemSchema>;
export type ChatMenuItem = typeof chatMenuItems.$inferSelect;

export type InsertChatMenuItemDetail = z.infer<typeof insertChatMenuItemDetailSchema>;
export type ChatMenuItemDetail = typeof chatMenuItemDetails.$inferSelect;

export type InsertVisitorDailyStats = z.infer<typeof insertVisitorDailyStatsSchema>;
export type VisitorDailyStats = typeof visitorDailyStats.$inferSelect;

export type InsertAccountGroupJourney = z.infer<typeof insertAccountGroupJourneySchema>;
export type AccountGroupJourney = typeof accountGroupJourneys.$inferSelect;
export type InsertAccountGroupJourneyStep = z.infer<typeof insertAccountGroupJourneyStepSchema>;
export type AccountGroupJourneyStep = typeof accountGroupJourneySteps.$inferSelect;

export type AccountGroupExtraSettings = typeof accountGroupExtraSettings.$inferSelect;

// Instagram Settings table (per business account)
export const instagramSettings = pgTable("instagram_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().unique().references(() => businessAccounts.id, { onDelete: "cascade" }),
  instagramEnabled: text("instagram_enabled").notNull().default("true"), // 'true' | 'false' - master toggle for Instagram AI Agent
  igAccountId: text("ig_account_id"), // Instagram Professional Account ID (IG_ID)
  igAccessToken: text("ig_access_token"), // Encrypted Instagram User Access Token (long-lived)
  tokenInvalidAt: timestamp("token_invalid_at"), // Set when Meta rejected the token (expired / revoked); cleared when a new token is saved
  tokenInvalidReason: text("token_invalid_reason"), // Meta's error message at that time
  appSecret: text("app_secret"), // Encrypted Meta App Secret for webhook signature validation
  webhookVerifyToken: text("webhook_verify_token"), // Token for Meta webhook verification challenge
  autoReplyEnabled: text("auto_reply_enabled").notNull().default("false"), // 'true' | 'false' - enable AI auto-reply to Instagram DMs
  leadCaptureEnabled: text("lead_capture_enabled").notNull().default("true"), // 'true' | 'false' - enable/disable auto lead capture from flows
  commentAutoReplyEnabled: text("comment_auto_reply_enabled").notNull().default("false"), // 'true' | 'false' - enable AI auto-reply to Instagram comments
  commentReplyMode: text("comment_reply_mode").notNull().default("all"), // 'all' | 'keyword_only' - reply to all or only keyword-triggered comments
  commentTriggerKeywords: jsonb("comment_trigger_keywords"), // Array of trigger keywords: ["price", "link", "info"]
  commentReplyDelay: numeric("comment_reply_delay", { precision: 4, scale: 0 }).notNull().default("5"), // Seconds to wait before replying
  commentMaxRepliesPerPost: numeric("comment_max_replies_per_post", { precision: 4, scale: 0 }).notNull().default("50"), // Max auto-replies per post
  commentIgnoreOwnReplies: text("comment_ignore_own_replies").notNull().default("true"), // 'true' | 'false' - skip own account comments
  commentAutoDmEnabled: text("comment_auto_dm_enabled").notNull().default("false"), // 'true' | 'false' - auto-DM commenters
  commentDmMode: text("comment_dm_mode").notNull().default("all"), // 'all' | 'keyword_only'
  commentDmTriggerKeywords: jsonb("comment_dm_trigger_keywords"), // Keywords that trigger auto-DM
  commentDmTemplate: text("comment_dm_template"), // Custom instructions for AI DM content
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertInstagramSettingsSchema = createInsertSchema(instagramSettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// Instagram Messages table (stores DM history)
export const instagramMessages = pgTable("instagram_messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  senderId: text("sender_id").notNull(), // Instagram-scoped ID of the user
  senderUsername: text("sender_username"), // Instagram username (if available from profile API)
  messageText: text("message_text"), // Text content of the message
  direction: text("direction").notNull().default("incoming"), // 'incoming' | 'outgoing'
  igMessageId: text("ig_message_id"), // Meta's message ID for deduplication
  messageType: text("message_type").notNull().default("text"), // 'text' | 'image' | 'story_mention' | 'story_reply'
  mediaUrl: text("media_url"), // URL for media attachments
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("idx_ig_messages_business_sender").on(table.businessAccountId, table.senderId),
  index("idx_ig_messages_ig_msg_id").on(table.igMessageId),
]);

export const insertInstagramMessageSchema = createInsertSchema(instagramMessages).omit({
  id: true,
  createdAt: true,
});

// Instagram Comments table (stores comment auto-reply history)
export const instagramComments = pgTable("instagram_comments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  postId: text("post_id"), // Instagram media ID
  commentId: text("comment_id"), // Instagram comment ID (for deduplication)
  commentText: text("comment_text"), // The comment content
  commenterUsername: text("commenter_username"), // Who commented
  commenterId: text("commenter_id"), // Instagram user ID of commenter
  replyText: text("reply_text"), // AI-generated reply
  replyCommentId: text("reply_comment_id"), // The reply's Instagram comment ID
  status: text("status").notNull().default("pending"), // 'pending' | 'replied' | 'skipped' | 'failed'
  dmStatus: text("dm_status"), // 'sent' | 'failed' | null (no DM attempted)
  dmText: text("dm_text"), // AI-generated DM text that was sent
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("idx_ig_comments_business").on(table.businessAccountId),
  index("idx_ig_comments_comment_id").on(table.commentId),
  index("idx_ig_comments_post_id").on(table.businessAccountId, table.postId),
]);

export const insertInstagramCommentSchema = createInsertSchema(instagramComments).omit({
  id: true,
  createdAt: true,
});

export type InsertInstagramSettings = z.infer<typeof insertInstagramSettingsSchema>;
export type InstagramSettings = typeof instagramSettings.$inferSelect;
export type InsertInstagramMessage = z.infer<typeof insertInstagramMessageSchema>;
export type InstagramMessage = typeof instagramMessages.$inferSelect;
export type InsertInstagramComment = z.infer<typeof insertInstagramCommentSchema>;
export type InstagramComment = typeof instagramComments.$inferSelect;

// ============================================================================
// Instagram Conversation Flows - Configurable conversation flows for Instagram DMs
// ============================================================================

export const instagramFlows = pgTable("instagram_flows", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  isActive: text("is_active").notNull().default("false"),
  triggerKeyword: text("trigger_keyword"),
  fallbackToAI: text("fallback_to_ai").notNull().default("true"),
  sessionTimeout: integer("session_timeout").default(30),
  completionMessage: text("completion_message").default("Thank you! Your information has been recorded."),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertInstagramFlowSchema = createInsertSchema(instagramFlows).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const instagramFlowSteps = pgTable("instagram_flow_steps", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  flowId: varchar("flow_id").notNull().references(() => instagramFlows.id, { onDelete: "cascade" }),
  stepKey: text("step_key").notNull(),
  stepOrder: integer("step_order").notNull().default(0),
  type: text("type").notNull().default("text"),
  prompt: text("prompt").notNull(),
  options: jsonb("options").$type<{
    buttons?: { id: string; title: string }[];
    inputValidation?: string;
    requiredFields?: string[];
    selectedFields?: { fieldKey: string; fieldLabel: string; isRequired: boolean }[];
  }>(),
  nextStepMapping: jsonb("next_step_mapping").$type<{
    [optionId: string]: string;
  }>(),
  defaultNextStep: text("default_next_step"),
  saveToField: text("save_to_field"),
  paused: boolean("paused").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertInstagramFlowStepSchema = createInsertSchema(instagramFlowSteps).omit({
  id: true,
  createdAt: true,
});

export const instagramFlowSessions = pgTable("instagram_flow_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  flowId: varchar("flow_id").notNull().references(() => instagramFlows.id, { onDelete: "cascade" }),
  senderId: text("sender_id").notNull(),
  currentStepKey: text("current_step_key").notNull(),
  status: text("status").notNull().default("active"),
  collectedData: jsonb("collected_data").$type<Record<string, any>>().default({}),
  lastMessageAt: timestamp("last_message_at").notNull().defaultNow(),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertInstagramFlowSessionSchema = createInsertSchema(instagramFlowSessions).omit({
  id: true,
  createdAt: true,
});

export type InsertInstagramFlow = z.infer<typeof insertInstagramFlowSchema>;
export type InstagramFlow = typeof instagramFlows.$inferSelect;

export type InsertInstagramFlowStep = z.infer<typeof insertInstagramFlowStepSchema>;
export type InstagramFlowStep = typeof instagramFlowSteps.$inferSelect;

export type InsertInstagramFlowSession = z.infer<typeof insertInstagramFlowSessionSchema>;
export type InstagramFlowSession = typeof instagramFlowSessions.$inferSelect;

// ============================================================================
// Instagram Leads - Lead capture from Instagram DM flows
// ============================================================================

export const instagramLeads = pgTable("instagram_leads", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  senderId: text("sender_id").notNull(),
  senderUsername: text("sender_username"),
  flowSessionId: varchar("flow_session_id"),
  extractedData: jsonb("extracted_data").$type<Record<string, any>>().default({}),
  status: text("status").notNull().default("new"),
  // CRM sync tracking — same meaning as the matching columns on `leads` / `whatsapp_leads`.
  leadsquaredSyncStatus: text("leadsquared_sync_status"), // null | 'pending' | 'synced' | 'failed' | 'needs_attention' | 'permanently_failed'
  leadsquaredSyncedAt: timestamp("leadsquared_synced_at"),
  leadsquaredLeadId: text("leadsquared_lead_id"),
  leadsquaredSyncError: text("leadsquared_sync_error"),
  leadsquaredSyncPayload: jsonb("leadsquared_sync_payload"),
  leadsquaredRetryCount: integer("leadsquared_retry_count").notNull().default(0),
  leadsquaredNextRetryAt: timestamp("leadsquared_next_retry_at"), // retry due / stale 'pending' claim deadline
  salesforceSyncStatus: text("salesforce_sync_status"), // null | 'pending' | 'synced' | 'failed'
  salesforceSyncedAt: timestamp("salesforce_synced_at"),
  salesforceLeadId: text("salesforce_lead_id"),
  salesforceSyncError: text("salesforce_sync_error"),
  salesforceSyncStartedAt: timestamp("salesforce_sync_started_at"), // when the current 'pending' claim was taken
  customCrmSyncStatus: text("custom_crm_sync_status"), // null | 'pending' | 'synced' | 'failed' (retry state in custom_crm_sync_payload._crmSync)
  customCrmLeadId: text("custom_crm_lead_id"),
  customCrmSyncError: text("custom_crm_sync_error"),
  customCrmSyncPayload: jsonb("custom_crm_sync_payload"),
  customCrmSyncedAt: timestamp("custom_crm_synced_at"),
  receivedAt: timestamp("received_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessReceivedIdx: index("instagram_leads_business_received_idx").on(table.businessAccountId, table.receivedAt),
  // CRM retry workers look up leads by sync status.
  lsqRetryIdx: index("instagram_leads_lsq_retry_idx").on(table.leadsquaredSyncStatus, table.leadsquaredNextRetryAt),
  customCrmStatusIdx: index("instagram_leads_custom_crm_status_idx").on(table.customCrmSyncStatus),
}));

export const insertInstagramLeadSchema = createInsertSchema(instagramLeads).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const instagramLeadFields = pgTable("instagram_lead_fields", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  fieldKey: text("field_key").notNull(),
  fieldLabel: text("field_label").notNull(),
  fieldType: text("field_type").notNull().default("text"),
  isRequired: boolean("is_required").notNull().default(false),
  isDefault: boolean("is_default").notNull().default(false),
  isEnabled: boolean("is_enabled").notNull().default(true),
  displayOrder: integer("display_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessFieldKeyIdx: index("instagram_lead_fields_business_key_idx").on(table.businessAccountId, table.fieldKey),
}));

export const insertInstagramLeadFieldSchema = createInsertSchema(instagramLeadFields).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertInstagramLead = z.infer<typeof insertInstagramLeadSchema>;
export type InstagramLead = typeof instagramLeads.$inferSelect;

export type InsertInstagramLeadField = z.infer<typeof insertInstagramLeadFieldSchema>;
export type InstagramLeadField = typeof instagramLeadFields.$inferSelect;

// ============================================================================
// Master AI Settings (singleton table for superadmin-level AI provider config)
// ============================================================================

export const leadsquaredUrlExtractionCache = pgTable("leadsquared_url_extraction_cache", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  url: text("url").notNull(),
  businessAccountId: varchar("business_account_id").notNull(),
  university: text("university"),
  product: text("product"),
  extractedAt: timestamp("extracted_at").notNull().defaultNow(),
}, (table) => ({
  urlBusinessUnique: unique("url_business_unique").on(table.url, table.businessAccountId),
}));

export type LeadsquaredUrlExtractionCache = typeof leadsquaredUrlExtractionCache.$inferSelect;

export const leadsquaredUrlRules = pgTable("leadsquared_url_rules", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull(),
  urlPattern: text("url_pattern").notNull(),
  university: text("university"),
  product: text("product"),
  isEnabled: text("is_enabled").notNull().default("true"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  urlPatternBusinessUnique: unique("url_pattern_business_unique").on(table.urlPattern, table.businessAccountId),
}));

export type LeadsquaredUrlRule = typeof leadsquaredUrlRules.$inferSelect;

export const masterAiSettings = pgTable("master_ai_settings", {
  id: integer("id").primaryKey().default(1),
  primaryProvider: text("primary_provider").notNull().default("openai"),
  primaryApiKey: text("primary_api_key"),
  primaryModel: text("primary_model").notNull().default("gpt-4o-mini"),
  fallbackProvider: text("fallback_provider").notNull().default("gemini"),
  fallbackApiKey: text("fallback_api_key"),
  fallbackModel: text("fallback_model").notNull().default("gemini-1.5-flash"),
  masterEnabled: boolean("master_enabled").notNull().default(false),
  /** Whose OpenAI key pays: "own", "missing" (master for accounts without a key), "all"; null = from master_enabled. */
  keyMode: text("key_mode"),
  fallbackEnabled: boolean("fallback_enabled").notNull().default(true),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type MasterAiSettings = typeof masterAiSettings.$inferSelect;
export type InsertMasterAiSettings = typeof masterAiSettings.$inferInsert;

// ============================================================================
// Facebook AI Agent - Settings, Messages, Comments, Flows, Leads
// ============================================================================

export const facebookSettings = pgTable("facebook_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().unique().references(() => businessAccounts.id, { onDelete: "cascade" }),
  facebookEnabled: text("facebook_enabled").notNull().default("true"),
  pageId: text("page_id"),
  pageAccessToken: text("page_access_token"),
  tokenInvalidAt: timestamp("token_invalid_at"), // Set when Meta rejected the token (expired / revoked); cleared when a new token is saved
  tokenInvalidReason: text("token_invalid_reason"), // Meta's error message at that time
  appSecret: text("app_secret"),
  webhookVerifyToken: text("webhook_verify_token"),
  autoReplyEnabled: text("auto_reply_enabled").notNull().default("false"),
  leadCaptureEnabled: text("lead_capture_enabled").notNull().default("true"),
  commentAutoReplyEnabled: text("comment_auto_reply_enabled").notNull().default("false"),
  commentReplyMode: text("comment_reply_mode").notNull().default("all"),
  commentTriggerKeywords: jsonb("comment_trigger_keywords"),
  commentReplyDelay: numeric("comment_reply_delay", { precision: 4, scale: 0 }).notNull().default("5"),
  commentMaxRepliesPerPost: numeric("comment_max_replies_per_post", { precision: 4, scale: 0 }).notNull().default("50"),
  commentIgnoreOwnReplies: text("comment_ignore_own_replies").notNull().default("true"),
  commentAutoDmEnabled: text("comment_auto_dm_enabled").notNull().default("false"),
  commentDmMode: text("comment_dm_mode").notNull().default("all"),
  commentDmTriggerKeywords: jsonb("comment_dm_trigger_keywords"),
  commentDmTemplate: text("comment_dm_template"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertFacebookSettingsSchema = createInsertSchema(facebookSettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const facebookMessages = pgTable("facebook_messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  senderId: text("sender_id").notNull(),
  senderName: text("sender_name"),
  messageText: text("message_text"),
  direction: text("direction").notNull().default("incoming"),
  fbMessageId: text("fb_message_id"),
  messageType: text("message_type").notNull().default("text"),
  mediaUrl: text("media_url"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("idx_fb_messages_business_sender").on(table.businessAccountId, table.senderId),
  index("idx_fb_messages_fb_msg_id").on(table.fbMessageId),
]);

export const insertFacebookMessageSchema = createInsertSchema(facebookMessages).omit({
  id: true,
  createdAt: true,
});

export const facebookComments = pgTable("facebook_comments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  postId: text("post_id"),
  commentId: text("comment_id"),
  commentText: text("comment_text"),
  commenterName: text("commenter_name"),
  commenterId: text("commenter_id"),
  replyText: text("reply_text"),
  replyCommentId: text("reply_comment_id"),
  status: text("status").notNull().default("pending"),
  dmStatus: text("dm_status"),
  dmText: text("dm_text"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("idx_fb_comments_business").on(table.businessAccountId),
  index("idx_fb_comments_comment_id").on(table.commentId),
  index("idx_fb_comments_post_id").on(table.businessAccountId, table.postId),
]);

export const insertFacebookCommentSchema = createInsertSchema(facebookComments).omit({
  id: true,
  createdAt: true,
});

export const facebookFlows = pgTable("facebook_flows", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  isActive: text("is_active").notNull().default("false"),
  triggerKeyword: text("trigger_keyword"),
  fallbackToAI: text("fallback_to_ai").notNull().default("true"),
  sessionTimeout: integer("session_timeout").default(30),
  completionMessage: text("completion_message").default("Thank you! Your information has been recorded."),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertFacebookFlowSchema = createInsertSchema(facebookFlows).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const facebookFlowSteps = pgTable("facebook_flow_steps", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  flowId: varchar("flow_id").notNull().references(() => facebookFlows.id, { onDelete: "cascade" }),
  stepKey: text("step_key").notNull(),
  stepOrder: integer("step_order").notNull().default(0),
  type: text("type").notNull().default("text"),
  prompt: text("prompt").notNull(),
  options: jsonb("options").$type<{
    buttons?: { id: string; title: string }[];
    inputValidation?: string;
    requiredFields?: string[];
    selectedFields?: { fieldKey: string; fieldLabel: string; isRequired: boolean }[];
  }>(),
  nextStepMapping: jsonb("next_step_mapping").$type<{
    [optionId: string]: string;
  }>(),
  defaultNextStep: text("default_next_step"),
  saveToField: text("save_to_field"),
  paused: boolean("paused").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertFacebookFlowStepSchema = createInsertSchema(facebookFlowSteps).omit({
  id: true,
  createdAt: true,
});

export const facebookFlowSessions = pgTable("facebook_flow_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  flowId: varchar("flow_id").notNull().references(() => facebookFlows.id, { onDelete: "cascade" }),
  senderId: text("sender_id").notNull(),
  currentStepKey: text("current_step_key").notNull(),
  status: text("status").notNull().default("active"),
  collectedData: jsonb("collected_data").$type<Record<string, any>>().default({}),
  lastMessageAt: timestamp("last_message_at").notNull().defaultNow(),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertFacebookFlowSessionSchema = createInsertSchema(facebookFlowSessions).omit({
  id: true,
  createdAt: true,
});

export const facebookLeads = pgTable("facebook_leads", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  senderId: text("sender_id").notNull(),
  senderName: text("sender_name"),
  flowSessionId: varchar("flow_session_id"),
  extractedData: jsonb("extracted_data").$type<Record<string, any>>().default({}),
  status: text("status").notNull().default("new"),
  // CRM sync tracking — same meaning as the matching columns on `leads` / `whatsapp_leads`.
  leadsquaredSyncStatus: text("leadsquared_sync_status"), // null | 'pending' | 'synced' | 'failed' | 'needs_attention' | 'permanently_failed'
  leadsquaredSyncedAt: timestamp("leadsquared_synced_at"),
  leadsquaredLeadId: text("leadsquared_lead_id"),
  leadsquaredSyncError: text("leadsquared_sync_error"),
  leadsquaredSyncPayload: jsonb("leadsquared_sync_payload"),
  leadsquaredRetryCount: integer("leadsquared_retry_count").notNull().default(0),
  leadsquaredNextRetryAt: timestamp("leadsquared_next_retry_at"), // retry due / stale 'pending' claim deadline
  salesforceSyncStatus: text("salesforce_sync_status"), // null | 'pending' | 'synced' | 'failed'
  salesforceSyncedAt: timestamp("salesforce_synced_at"),
  salesforceLeadId: text("salesforce_lead_id"),
  salesforceSyncError: text("salesforce_sync_error"),
  salesforceSyncStartedAt: timestamp("salesforce_sync_started_at"), // when the current 'pending' claim was taken
  customCrmSyncStatus: text("custom_crm_sync_status"), // null | 'pending' | 'synced' | 'failed' (retry state in custom_crm_sync_payload._crmSync)
  customCrmLeadId: text("custom_crm_lead_id"),
  customCrmSyncError: text("custom_crm_sync_error"),
  customCrmSyncPayload: jsonb("custom_crm_sync_payload"),
  customCrmSyncedAt: timestamp("custom_crm_synced_at"),
  receivedAt: timestamp("received_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessReceivedIdx: index("facebook_leads_business_received_idx").on(table.businessAccountId, table.receivedAt),
  // CRM retry workers look up leads by sync status.
  lsqRetryIdx: index("facebook_leads_lsq_retry_idx").on(table.leadsquaredSyncStatus, table.leadsquaredNextRetryAt),
  customCrmStatusIdx: index("facebook_leads_custom_crm_status_idx").on(table.customCrmSyncStatus),
}));

export const insertFacebookLeadSchema = createInsertSchema(facebookLeads).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const facebookLeadFields = pgTable("facebook_lead_fields", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  fieldKey: text("field_key").notNull(),
  fieldLabel: text("field_label").notNull(),
  fieldType: text("field_type").notNull().default("text"),
  isRequired: boolean("is_required").notNull().default(false),
  isDefault: boolean("is_default").notNull().default(false),
  isEnabled: boolean("is_enabled").notNull().default(true),
  displayOrder: integer("display_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  businessFieldKeyIdx: index("facebook_lead_fields_business_key_idx").on(table.businessAccountId, table.fieldKey),
}));

export const insertFacebookLeadFieldSchema = createInsertSchema(facebookLeadFields).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertFacebookSettings = z.infer<typeof insertFacebookSettingsSchema>;
export type FacebookSettings = typeof facebookSettings.$inferSelect;
export type InsertFacebookMessage = z.infer<typeof insertFacebookMessageSchema>;
export type FacebookMessage = typeof facebookMessages.$inferSelect;
export type InsertFacebookComment = z.infer<typeof insertFacebookCommentSchema>;
export type FacebookComment = typeof facebookComments.$inferSelect;
export type InsertFacebookFlow = z.infer<typeof insertFacebookFlowSchema>;
export type FacebookFlow = typeof facebookFlows.$inferSelect;
export type InsertFacebookFlowStep = z.infer<typeof insertFacebookFlowStepSchema>;
export type FacebookFlowStep = typeof facebookFlowSteps.$inferSelect;
export type InsertFacebookFlowSession = z.infer<typeof insertFacebookFlowSessionSchema>;
export type FacebookFlowSession = typeof facebookFlowSessions.$inferSelect;
export type InsertFacebookLead = z.infer<typeof insertFacebookLeadSchema>;
export type FacebookLead = typeof facebookLeads.$inferSelect;
export type InsertFacebookLeadField = z.infer<typeof insertFacebookLeadFieldSchema>;
export type FacebookLeadField = typeof facebookLeadFields.$inferSelect;

// Custom CRM Settings - Configurable CRM integration for any in-house CRM API
export const customCrmSettings = pgTable("custom_crm_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }).unique(),
  enabled: boolean("enabled").notNull().default(false),
  name: text("name").notNull().default("Custom CRM"),
  apiBaseUrl: text("api_base_url"),
  apiEndpoint: text("api_endpoint"),
  httpMethod: text("http_method").notNull().default("POST"),
  contentType: text("content_type").notNull().default("form-data"),
  authType: text("auth_type").notNull().default("none"),
  authKey: text("auth_key"),
  authHeaderName: text("auth_header_name"),
  autoSyncEnabled: boolean("auto_sync_enabled").notNull().default(false),
  // WhatsApp leads: tell the staff member who shared the lead what the LOS said (in the same chat).
  notifyStaffRejected: boolean("notify_staff_rejected").notNull().default(false),
  notifyStaffAccepted: boolean("notify_staff_accepted").notNull().default(false),
  callbackUrl: text("callback_url"),
  relayUrl: text("relay_url"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertCustomCrmSettingsSchema = createInsertSchema(customCrmSettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertCustomCrmSettings = z.infer<typeof insertCustomCrmSettingsSchema>;
export type CustomCrmSettings = typeof customCrmSettings.$inferSelect;

// Custom CRM Field Mappings - Map CRM fields to WhatsApp lead data
export const customCrmFieldMappings = pgTable("custom_crm_field_mappings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  crmField: text("crm_field").notNull(),
  sourceType: text("source_type").notNull(),
  sourceField: text("source_field"),
  customValue: text("custom_value"),
  displayName: text("display_name").notNull(),
  isEnabled: text("is_enabled").notNull().default("true"),
  sortOrder: integer("sort_order").notNull().default(0),
  isAutoManaged: boolean("is_auto_managed").notNull().default(false), // True when created by auto-sync from lead fields; user-edited mappings set this to false
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertCustomCrmFieldMappingSchema = createInsertSchema(customCrmFieldMappings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertCustomCrmFieldMapping = z.infer<typeof insertCustomCrmFieldMappingSchema>;
export type CustomCrmFieldMapping = typeof customCrmFieldMappings.$inferSelect;

export const crmStoreCredentials = pgTable("crm_store_credentials", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  dealerName: text("dealer_name").notNull(),
  storeName: text("store_name").notNull(),
  city: text("city"),
  storeId: integer("store_id"),
  sid: text("sid").notNull(),
  secret: text("secret").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  // Dealers & Stores sheet (shared/storeSheet.ts): names customers see in the journey
  // (default to dealer_name / store_name) and the store's EMI schemes.
  displayDealerName: text("display_dealer_name"),
  displayStoreName: text("display_store_name"),
  emiSchemes: jsonb("emi_schemes").notNull().default(sql`'[]'::jsonb`),
  showInJourney: boolean("show_in_journey").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertCrmStoreCredentialSchema = createInsertSchema(crmStoreCredentials).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertCrmStoreCredential = z.infer<typeof insertCrmStoreCredentialSchema>;
export type CrmStoreCredential = typeof crmStoreCredentials.$inferSelect;

// One row per upload in the LOS layout (server/services/storeSheetLosImport.ts): what it changed and
// the stores' values before it, for undo. Only the newest few are kept; secrets stay encrypted.
export const storeSheetImports = pgTable("store_sheet_imports", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  summary: jsonb("summary").notNull().default(sql`'{}'::jsonb`), // LosImportSummary
  snapshot: jsonb("snapshot").notNull().default(sql`'{}'::jsonb`), // { before: rows, addedIds, savedAt }
  createdByName: text("created_by_name"),
  undoneAt: timestamp("undone_at"),
  undoneByName: text("undone_by_name"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("store_sheet_imports_account_idx").on(table.businessAccountId, table.createdAt),
]);

// ==========================================
// Per-business messaging (SMS/OTP) credentials
// ==========================================
// Holds MSG91 credentials + OTP SMS template body per business. When a row
// exists for a business, the OTP service uses these credentials in place of
// the platform-level MSG91_* env vars. The auth key is encrypted at rest
// (AES-256-GCM via encryptionService); sender_id / template_id / template
// body are non-secret. Expand-only: every column is nullable so adding a
// row never breaks existing widgets that rely on env-var defaults.
export const messagingCredentials = pgTable("messaging_credentials", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  provider: text("provider").notNull().default('msg91'),
  msg91AuthKeyEncrypted: text("msg91_auth_key_encrypted"),
  msg91SenderId: text("msg91_sender_id"),
  msg91TemplateId: text("msg91_template_id"),
  otpTemplateBody: text("otp_template_body"),
  // Task #3: WhatsApp OTP delivery (alternative to SMS).
  // whatsappOtpTemplateName = name of an approved authentication-category
  // template in Meta Business Manager (one-time-password component). Nullable.
  // otpChannelPreference: 'sms' | 'whatsapp' | 'both'. Default 'sms' for
  // backward compatibility — existing businesses continue using MSG91 SMS.
  whatsappOtpTemplateName: text("whatsapp_otp_template_name"),
  otpChannelPreference: text("otp_channel_preference").default('sms'),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("idx_messaging_credentials_business").on(table.businessAccountId, table.provider),
]);

export const insertMessagingCredentialSchema = createInsertSchema(messagingCredentials).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertMessagingCredential = z.infer<typeof insertMessagingCredentialSchema>;
export type MessagingCredential = typeof messagingCredentials.$inferSelect;

// ==========================================
// Cross-Platform Customer Identity Graph
// ==========================================

export const customerProfiles = pgTable("customer_profiles", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  normalizedPhone: varchar("normalized_phone"),
  normalizedEmail: varchar("normalized_email"),
  displayName: varchar("display_name"),
  city: varchar("city"),
  firstSeenPlatform: varchar("first_seen_platform").notNull(),
  lastActivePlatform: varchar("last_active_platform").notNull(),
  lastActiveAt: timestamp("last_active_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("idx_cp_business_phone").on(table.businessAccountId, table.normalizedPhone),
  index("idx_cp_business_email").on(table.businessAccountId, table.normalizedEmail),
  uniqueIndex("idx_cp_unique_phone").on(table.businessAccountId, table.normalizedPhone).where(sql`normalized_phone IS NOT NULL`),
  uniqueIndex("idx_cp_unique_email").on(table.businessAccountId, table.normalizedEmail).where(sql`normalized_email IS NOT NULL`),
]);

export const insertCustomerProfileSchema = createInsertSchema(customerProfiles).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertCustomerProfile = z.infer<typeof insertCustomerProfileSchema>;
export type CustomerProfile = typeof customerProfiles.$inferSelect;

export const customerIdentities = pgTable("customer_identities", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  profileId: varchar("profile_id").notNull().references(() => customerProfiles.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  platform: varchar("platform").notNull(),
  platformUserId: varchar("platform_user_id").notNull(),
  verified: boolean("verified").notNull().default(false),
  // Phone this identity is PROVEN to belong to (last 10 digits, see normalizePhone) and how:
  // 'whatsapp_sender' (the WhatsApp number itself), 'handoff_code' (website → WhatsApp ref code),
  // 'otp' (website phone verified by OTP). Cross-channel memory is shared only between identities
  // verified for the same phone (crossPlatformMemoryService).
  verifiedPhone: varchar("verified_phone"),
  verifiedVia: varchar("verified_via"),
  lastSeenAt: timestamp("last_seen_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("idx_ci_unique_platform_user").on(table.businessAccountId, table.platform, table.platformUserId),
  index("idx_ci_profile").on(table.profileId),
]);

export const insertCustomerIdentitySchema = createInsertSchema(customerIdentities).omit({
  id: true,
  createdAt: true,
});

export type InsertCustomerIdentity = z.infer<typeof insertCustomerIdentitySchema>;
export type CustomerIdentity = typeof customerIdentities.$inferSelect;

export const customerMemorySnapshots = pgTable("customer_memory_snapshots", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  profileId: varchar("profile_id").notNull().references(() => customerProfiles.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  platform: varchar("platform").notNull(),
  summary: text("summary").notNull(),
  profileFacts: jsonb("profile_facts").$type<Record<string, any>>(),
  openIntents: text("open_intents"),
  journeyStage: varchar("journey_stage"),
  lastMessageAt: timestamp("last_message_at"),
  turnsSinceRefresh: integer("turns_since_refresh").notNull().default(0),
  snapshotVersion: integer("snapshot_version").notNull().default(1),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("idx_cms_unique_profile_platform").on(table.profileId, table.platform),
  index("idx_cms_business").on(table.businessAccountId),
]);

export const insertCustomerMemorySnapshotSchema = createInsertSchema(customerMemorySnapshots).omit({
  id: true,
  updatedAt: true,
});

export type InsertCustomerMemorySnapshot = z.infer<typeof insertCustomerMemorySnapshotSchema>;
export type CustomerMemorySnapshot = typeof customerMemorySnapshots.$inferSelect;

export const customerMergeAudit = pgTable("customer_merge_audit", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  survivorProfileId: varchar("survivor_profile_id").notNull(),
  mergedProfileId: varchar("merged_profile_id").notNull(),
  mergeReason: varchar("merge_reason"),
  mergedData: jsonb("merged_data"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("idx_cma_business").on(table.businessAccountId),
  index("idx_cma_survivor").on(table.survivorProfileId),
]);

/**
 * Website → WhatsApp hand-off: one row per click on a WhatsApp button in the website chat / launcher
 * (the click tracking), carrying a short ref code put in the pre-filled WhatsApp text. When the
 * customer's WhatsApp message arrives with that code, the row is marked used (the conversion) and
 * the WhatsApp number is linked to the website conversation it came from.
 */
export const whatsappHandoffs = pgTable("whatsapp_handoffs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  code: varchar("code", { length: 12 }).notNull(), // 6 chars, no 0/O/1/I
  source: varchar("source", { length: 20 }).notNull(), // 'header' | 'launcher' | 'product' | 'menu'
  conversationId: varchar("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
  visitorToken: text("visitor_token"),
  websiteLeadId: varchar("website_lead_id").references(() => leads.id, { onDelete: "set null" }),
  productId: varchar("product_id"),
  topic: text("topic"),
  targetNumber: varchar("target_number", { length: 20 }), // digits the wa.me link opens
  connectedNumber: boolean("connected_number").notNull().default(false), // target is the WhatsApp AI number
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"), // first WhatsApp message carrying the code
  lastUsedAt: timestamp("last_used_at"),
  whatsappPhone: varchar("whatsapp_phone", { length: 20 }), // sender digits that used the code
  pageUrl: text("page_url"), // the page the visitor clicked the WhatsApp button on
  rejectedCount: integer("rejected_count").notNull().default(0), // uses from another number (not linked)
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("whatsapp_handoffs_business_code_idx").on(table.businessAccountId, table.code),
  index("whatsapp_handoffs_business_created_idx").on(table.businessAccountId, table.createdAt),
  index("whatsapp_handoffs_business_phone_idx").on(table.businessAccountId, table.whatsappPhone),
  index("whatsapp_handoffs_conversation_idx").on(table.conversationId),
  index("whatsapp_handoffs_website_lead_idx").on(table.websiteLeadId),
]);

export type WhatsappHandoff = typeof whatsappHandoffs.$inferSelect;

// Shared WhatsApp number: a linked account sends from the owner account's number (MSG91 key, number,
// integrated number ID and 24-hour template are read from the owner), and messages to that number
// arriving on the owner's webhook are routed to the right account (see services/whatsapp/sharedNumber.ts).
export const whatsappNumberShares = pgTable("whatsapp_number_shares", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  ownerAccountId: varchar("owner_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  linkedAccountId: varchar("linked_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  tag: varchar("tag", { length: 16 }).notNull(), // landing-page tag, e.g. "SYM-BBA" in "(SYM-BBA)"
  linkMessage: text("link_message"), // text before the tag in the landing-page link; null = the default
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("whatsapp_number_shares_linked_idx").on(table.linkedAccountId), // an account uses at most one shared number
  uniqueIndex("whatsapp_number_shares_tag_idx").on(table.tag),
  index("whatsapp_number_shares_owner_idx").on(table.ownerAccountId),
]);

export type WhatsappNumberShare = typeof whatsappNumberShares.$inferSelect;

// Journey tune-up (WhatsApp journey page): what one click changed, kept so it can be undone.
export const journeyTuneups = pgTable("journey_tuneups", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  flowId: varchar("flow_id").notNull().references(() => whatsappFlows.id, { onDelete: "cascade" }),
  appliedBy: text("applied_by"),
  appliedAt: timestamp("applied_at").notNull().defaultNow(),
  undoneAt: timestamp("undone_at"),
  snapshot: jsonb("snapshot").notNull(), // settings as they were before, for undo
  changes: jsonb("changes").notNull(), // what was changed, in words
}, (table) => [
  index("journey_tuneups_flow_idx").on(table.flowId, table.appliedAt),
]);

export const smartReplies = pgTable("smart_replies", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  channel: varchar("channel").notNull(),
  keywords: text("keywords").notNull(),
  responseText: text("response_text").notNull(),
  responseUrl: text("response_url"),
  priority: integer("priority").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("idx_sr_business_channel").on(table.businessAccountId, table.channel),
]);

export const insertSmartReplySchema = createInsertSchema(smartReplies).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const conversationAnalysisCache = pgTable("conversation_analysis_cache", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: text("business_account_id").notNull(),
  conversationCount: integer("conversation_count").notNull(),
  analysisResult: text("analysis_result").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("idx_cac_business_account").on(table.businessAccountId),
]);

export const conversationCategorySettings = pgTable("conversation_category_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  categories: jsonb("categories").$type<{ name: string; subcategories: string[] }[]>().notNull().default([]),
  allowOtherCategory: boolean("allow_other_category").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("idx_ccs_business_account").on(table.businessAccountId),
]);

export const documentTypes = pgTable("document_types", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  name: text("name").notNull(),
  isSystemDefault: boolean("is_system_default").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  promptTemplate: text("prompt_template"),
  extractionFields: jsonb("extraction_fields").$type<{ key: string; label: string; required: boolean; formatRegex?: string; formatDescription?: string }[]>().notNull().default([]),
  validationRules: jsonb("validation_rules").$type<{ duplicateCheck?: boolean; duplicateField?: string }>(),
  leadFieldMappings: jsonb("lead_field_mappings").$type<{ extractionFieldKey: string; leadFieldKey: string }[]>().notNull().default([]),
  confirmationRequired: text("confirmation_required"), // null = inherit global, 'always' = always confirm, 'never' = never confirm
  scanModel: text("scan_model"), // null = default 'gpt-4o-mini', or 'gpt-4o-mini' | 'gpt-4o' — primary OpenAI vision model used to scan/extract this document type
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("idx_doc_types_business_key").on(table.businessAccountId, table.key),
]);

export const insertDocumentTypeSchema = createInsertSchema(documentTypes).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const documentTypePromptHistory = pgTable("document_type_prompt_history", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  documentTypeId: varchar("document_type_id").notNull().references(() => documentTypes.id, { onDelete: "cascade" }),
  promptTemplate: text("prompt_template"),
  extractionFields: jsonb("extraction_fields").$type<{ key: string; label: string; required: boolean; formatRegex?: string; formatDescription?: string }[]>().notNull().default([]),
  validationRules: jsonb("validation_rules").$type<{ duplicateCheck?: boolean; duplicateField?: string }>(),
  version: integer("version").notNull(),
  changedBy: varchar("changed_by"),
  changedAt: timestamp("changed_at").notNull().defaultNow(),
});

export const k12Subjects = pgTable("k12_subjects", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  language: text("language").notNull().default("en"),
  grade: text("grade"),
  board: text("board"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const k12Chapters = pgTable("k12_chapters", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  subjectId: varchar("subject_id").notNull().references(() => k12Subjects.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const k12Topics = pgTable("k12_topics", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  chapterId: varchar("chapter_id").notNull().references(() => k12Chapters.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  videoUrl: text("video_url"),
  videoTranscript: text("video_transcript"),
  mediaDuration: integer("media_duration"),
  revisionNotesHtml: text("revision_notes_html"),
  revisionNotesImageUrl: text("revision_notes_image_url"),
  externalRefId: text("external_ref_id"),
  tags: jsonb("tags").$type<string[]>().default([]),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const k12Questions = pgTable("k12_questions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  topicId: varchar("topic_id").notNull().references(() => k12Topics.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  questionHtml: text("question_html").notNull(),
  questionType: text("question_type").notNull().default("objective"),
  options: jsonb("options").$type<{ text: string; isCorrect: boolean }[]>().notNull().default([]),
  solutionHtml: text("solution_html"),
  difficulty: integer("difficulty").default(5),
  marks: integer("marks").default(1),
  externalRefId: text("external_ref_id"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const k12TopicNotes = pgTable("k12_topic_notes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  topicId: varchar("topic_id").notNull().references(() => k12Topics.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  title: text("title").notNull().default("Revision Notes"),
  content: text("content").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const k12TopicVideos = pgTable("k12_topic_videos", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  topicId: varchar("topic_id").notNull().references(() => k12Topics.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  title: text("title").notNull().default("Video"),
  videoUrl: text("video_url").notNull(),
  transcript: text("transcript"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type K12Subject = typeof k12Subjects.$inferSelect;
export type K12Chapter = typeof k12Chapters.$inferSelect;
export type K12Topic = typeof k12Topics.$inferSelect;
export type K12Question = typeof k12Questions.$inferSelect;
export type K12TopicNote = typeof k12TopicNotes.$inferSelect;
export type K12TopicVideo = typeof k12TopicVideos.$inferSelect;

export const jobs = pgTable("jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  requirements: text("requirements"),
  location: text("location"),
  salaryMin: numeric("salary_min", { precision: 12, scale: 2 }),
  salaryMax: numeric("salary_max", { precision: 12, scale: 2 }),
  currency: text("currency").default("INR"),
  jobType: text("job_type").notNull().default("full-time"),
  experienceLevel: text("experience_level"),
  department: text("department"),
  skills: jsonb("skills").$type<string[]>().default([]),
  textEmbedding: vector1536("text_embedding"),
  externalRefId: text("external_ref_id"),
  source: text("source").notNull().default("manual"),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const jobApplicants = pgTable("job_applicants", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
  resumeUrl: text("resume_url"),
  resumeText: text("resume_text"),
  skills: jsonb("skills").$type<string[]>().default([]),
  experienceSummary: text("experience_summary"),
  source: text("source").notNull().default("manual"),
  conversationId: varchar("conversation_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const jobApplications = pgTable("job_applications", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  jobId: varchar("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
  applicantId: varchar("applicant_id").notNull().references(() => jobApplicants.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("new"),
  matchScore: numeric("match_score", { precision: 5, scale: 2 }),
  appliedAt: timestamp("applied_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertJobSchema = createInsertSchema(jobs);
export const insertJobApplicantSchema = createInsertSchema(jobApplicants);
export const insertJobApplicationSchema = createInsertSchema(jobApplications);

export type Job = typeof jobs.$inferSelect;
export type InsertJob = typeof jobs.$inferInsert;
export type JobApplicant = typeof jobApplicants.$inferSelect;
export type InsertJobApplicant = typeof jobApplicants.$inferInsert;
export type JobApplication = typeof jobApplications.$inferSelect;
export type InsertJobApplication = typeof jobApplications.$inferInsert;

// Demo Orders table — self-contained order data for demo/presentation purposes
export const demoOrders = pgTable("demo_orders", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  orderId: text("order_id").notNull(), // e.g., #LB1023
  customerName: text("customer_name").notNull(),
  customerPhone: text("customer_phone"),
  customerEmail: text("customer_email"),
  productName: text("product_name").notNull(),
  productDescription: text("product_description"),
  productImageUrl: text("product_image_url"),
  amount: numeric("amount", { precision: 10, scale: 2 }),
  status: text("status").notNull().default("confirmed"), // confirmed | processing | shipped | out_for_delivery | delivered | return_requested | cancelled
  courier: text("courier"), // e.g., Delhivery, DTDC, BlueDart
  trackingNumber: text("tracking_number"),
  estimatedDelivery: date("estimated_delivery"),
  orderDate: date("order_date"),
  items: jsonb("items").$type<Array<{ name: string; quantity: number; price: number }>>().default([]),
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertDemoOrderSchema = createInsertSchema(demoOrders).omit({ id: true, createdAt: true, updatedAt: true });
export type DemoOrder = typeof demoOrders.$inferSelect;
export type InsertDemoOrder = z.infer<typeof insertDemoOrderSchema>;

// ============================================================================
// TopScholar curriculum chatbot (client-hosted RAG), scoped to the TopScholar
// business account. These are OUR tables; they may live in the local DB (stand-in)
// or be bootstrapped into the client's content DB later via config (connection string).
// Expand-only: all new columns are nullable or defaulted.
// ============================================================================

// Admin-uploaded mapping: cp_id -> human-readable board / medium / grade (display-only).
// The cp_id is the hard partition key; board/medium/grade are reverse-derived for display.
export const topscholarCpMappings = pgTable("topscholar_cp_mappings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  cpId: text("cp_id").notNull(),
  board: text("board"),
  medium: text("medium"),
  grade: text("grade"),
  subject: text("subject"), // CMS-provided subject name (expand-only; nullable for legacy rows)
  subjectId: text("subject_id"), // CMS-provided subject id (expand-only; nullable for legacy rows)
  label: text("label"), // optional precomputed display label, e.g. "9 · CBSE · Mathematics"
  cpName: text("cp_name"), // human name from the Content Bundle API (e.g. "6th CBSE Mathematics")
  planId: text("plan_id"), // the Plan ID whose content-bundle resolved to this cp_id (for re-sync traceability)
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  cpUnique: uniqueIndex("topscholar_cp_mappings_account_cp_idx").on(table.businessAccountId, table.cpId),
}));

// Saved master list of Plan IDs that drive ingestion via the Content Bundle API.
// A scheduled worker (and the "Sync now" action) fetch these plans, split each by cp_id,
// embed and store the content. lastCpId/lastCpName/status are filled in after each run.
export const topscholarPlanIds = pgTable("topscholar_plan_ids", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  planId: text("plan_id").notNull(),
  enabled: text("enabled").notNull().default("true"), // 'true' | 'false' - include in scheduled / sync-now runs
  lastStatus: text("last_status").notNull().default("idle"), // 'idle' | 'syncing' | 'completed' | 'failed'
  lastError: text("last_error"),
  lastCpId: text("last_cp_id"), // cp_id this plan resolved to on the last run
  lastCpName: text("last_cp_name"),
  lastSyncedAt: timestamp("last_synced_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  planUnique: uniqueIndex("topscholar_plan_ids_account_plan_idx").on(table.businessAccountId, table.planId),
}));

// Plan -> cp_id resolution snapshot. The Content Bundle API returns MULTIPLE cp_ids
// under one Plan ID; this records that one-to-many relationship together with a
// content-count snapshot (notes/transcripts/questions/pdfs) so the admin can list
// every cp_id under a plan with its counts and label without re-fetching. The
// "Resolve" action refreshes these rows; this supersedes the singular
// lastCpId/lastCpName fields on topscholarPlanIds (kept, logically deprecated).
export const topscholarPlanCpResolutions = pgTable("topscholar_plan_cp_resolutions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  planId: text("plan_id").notNull(),
  cpId: text("cp_id").notNull(),
  cpName: text("cp_name"),
  board: text("board"),
  medium: text("medium"),
  grade: text("grade"),
  subject: text("subject"), // CMS-provided subject name (expand-only; nullable for legacy rows)
  subjectId: text("subject_id"), // CMS-provided subject id (expand-only; nullable for legacy rows)
  label: text("label"), // precomputed display label, e.g. "9 · CBSE · Mathematics"
  noteCount: integer("note_count").notNull().default(0),
  transcriptCount: integer("transcript_count").notNull().default(0),
  questionCount: integer("question_count").notNull().default(0),
  pdfCount: integer("pdf_count").notNull().default(0),
  lastResolvedAt: timestamp("last_resolved_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  planCpUnique: uniqueIndex("topscholar_plan_cp_resolutions_account_plan_cp_idx").on(table.businessAccountId, table.planId, table.cpId),
  planIdx: index("topscholar_plan_cp_resolutions_account_plan_idx").on(table.businessAccountId, table.planId),
}));

// Embedded curriculum content chunks. Vector search is always filtered by (businessAccountId, cpId).
export const topscholarContentChunks = pgTable("topscholar_content_chunks", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull(),
  cpId: text("cp_id").notNull(),
  contentType: text("content_type").notNull(), // 'note' | 'transcript' | 'ebook_page' | 'question'
  subject: text("subject"),
  subjectId: text("subject_id"), // CMS-provided subject id (expand-only; nullable for legacy rows)
  chapter: text("chapter"),
  title: text("title"),
  // Grade scope (see topscholar/contentDb.ts)
  board: text("board"),
  medium: text("medium"),
  grade: text("grade"),
  contentHtml: text("content_html"), // original HTML+MathML for notes / rich rendering
  contentText: text("content_text").notNull(), // plain text used for embedding + display
  sourceRef: text("source_ref"), // e.g. cms object id / page id / question id
  mediaUrl: text("media_url"), // associated image (S3 JPEG) or video URL
  embedding: vector1536("embedding"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
  contentHash: text("content_hash"), // hash of source content to skip re-embedding unchanged chunks
  syncVersion: text("sync_version"), // full-sync run that wrote this row; NULL for sample/batch/legacy rows (see topscholarContentSync.activeSyncVersion)
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  accountCpIdx: index("topscholar_chunks_account_cp_idx").on(table.businessAccountId, table.cpId),
  accountCpTypeIdx: index("topscholar_chunks_account_cp_type_idx").on(table.businessAccountId, table.cpId, table.contentType),
  scopeIdx: index("topscholar_chunks_scope_idx").on(table.businessAccountId, table.board, table.medium, table.grade, table.subject, table.cpId),
  embeddingHnsw: index("topscholar_chunks_embedding_hnsw").using("hnsw", table.embedding.op("vector_cosine_ops")),
}));

// Per cp_id ingestion/sync state for admin visibility and idempotent re-runs.
export const topscholarContentSync = pgTable("topscholar_content_sync", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  cpId: text("cp_id").notNull(),
  status: text("status").notNull().default("idle"), // 'idle' | 'syncing' | 'completed' | 'failed' | 'cancelled'
  chunkCount: integer("chunk_count").notNull().default(0),
  noteCount: integer("note_count").notNull().default(0),
  transcriptCount: integer("transcript_count").notNull().default(0),
  ebookPageCount: integer("ebook_page_count").notNull().default(0),
  questionCount: integer("question_count").notNull().default(0),
  mediaCount: integer("media_count").notNull().default(0),
  syncMode: text("sync_mode").notNull().default("full"), // 'sample' | 'full' - sample uses regular API (instant), full uses OpenAI Batch API (50% cheaper, async)
  storeType: text("store_type").notNull().default("pgvector"), // 'pgvector' | 'mongodb' - where embeddings were written for this run
  processedCount: integer("processed_count").notNull().default(0), // chunks embedded+stored so far (for live progress)
  totalCount: integer("total_count").notNull().default(0), // total chunks targeted this run
  embedJobId: varchar("embed_job_id"), // active topscholarEmbedJobs.id while a full (batch) sync is in flight; NULL when idle/completed
  // Swap-in resync: the sync_version whose chunks are live for students. A direct full
  // sync writes a new version beside the old one and only switches this (then deletes
  // the old rows) once every chunk has landed. NULL => unversioned rows are live.
  activeSyncVersion: text("active_sync_version"),
  lastError: text("last_error"),
  lastSyncedAt: timestamp("last_synced_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  syncUnique: uniqueIndex("topscholar_content_sync_account_cp_idx").on(table.businessAccountId, table.cpId),
}));

// Async embedding jobs for FULL sync via the OpenAI Batch API. A full sync of one
// cp_id creates exactly one job. The job may map to MULTIPLE OpenAI batches when a
// cp_id has more chunks than a single batch allows (>~45k); each batch's lifecycle
// is tracked inside the `batches` JSON array. A background poller advances jobs from
// submitted -> completed, surviving server restarts.
export const topscholarEmbedJobs = pgTable("topscholar_embed_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  cpId: text("cp_id").notNull(),
  status: text("status").notNull().default("preparing"), // 'preparing' | 'submitted' | 'in_progress' | 'completed' | 'failed' | 'cancelled'
  storeType: text("store_type").notNull().default("pgvector"), // 'pgvector' | 'mongodb' - destination once embeddings return
  syncMode: text("sync_mode").notNull().default("full"),
  totalCount: integer("total_count").notNull().default(0),
  completedCount: integer("completed_count").notNull().default(0),
  // [{ batchId, inputFileId, outputFileId, status, count }]
  batches: jsonb("batches").$type<Array<{ batchId: string; inputFileId: string; outputFileId: string | null; status: string; count: number }>>().notNull().default([]),
  error: text("error"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  jobAccountCpIdx: index("topscholar_embed_jobs_account_cp_idx").on(table.businessAccountId, table.cpId),
  jobStatusIdx: index("topscholar_embed_jobs_status_idx").on(table.status),
}));

// Staged chunk records awaiting embeddings from an in-flight Batch API job. Holds
// the full chunk payload (minus the embedding) so that when the batch completes —
// possibly hours later, possibly after a restart — we can join custom_id -> embedding
// and write the final documents to the destination store. Cleared once the job lands.
export const topscholarEmbedStaging = pgTable("topscholar_embed_staging", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  jobId: varchar("job_id").notNull().references(() => topscholarEmbedJobs.id, { onDelete: "cascade" }),
  customId: text("custom_id").notNull(), // matches the JSONL custom_id, format `${jobId}__${index}`
  businessAccountId: varchar("business_account_id").notNull(),
  cpId: text("cp_id").notNull(),
  contentType: text("content_type").notNull(),
  subject: text("subject"),
  subjectId: text("subject_id"),
  chapter: text("chapter"),
  title: text("title"),
  contentHtml: text("content_html"),
  contentText: text("content_text").notNull(),
  sourceRef: text("source_ref"),
  mediaUrl: text("media_url"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
  contentHash: text("content_hash"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  stagingJobIdx: index("topscholar_embed_staging_job_idx").on(table.jobId),
  stagingCustomIdx: index("topscholar_embed_staging_custom_idx").on(table.jobId, table.customId),
}));

// A durable, admin-triggered Plan-level full-sync run. The worker resolves the
// current CP IDs for a plan before creating the child work records below, so the
// UI can show stable progress and safely resume after a process restart.
export const topscholarPlanRuns = pgTable("topscholar_plan_runs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  planId: text("plan_id").notNull(),
  requestedCpId: text("requested_cp_id"), // null = complete Plan; set = targeted CP maintenance run
  mode: text("mode").notNull().default("full"),
  status: text("status").notNull().default("queued"), // 'queued' | 'resolving' | 'running' | 'completed' | 'failed' | 'cancelled'
  totalCpIds: integer("total_cp_ids").notNull().default(0),
  completedCpIds: integer("completed_cp_ids").notNull().default(0),
  failedCpIds: integer("failed_cp_ids").notNull().default(0),
  activeCpId: text("active_cp_id"),
  error: text("error"),
  leaseOwner: text("lease_owner"),
  leaseExpiresAt: timestamp("lease_expires_at"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  accountPlanUpdatedIdx: index("topscholar_plan_runs_account_plan_updated_idx").on(table.businessAccountId, table.planId, table.updatedAt),
  accountStatusIdx: index("topscholar_plan_runs_account_status_idx").on(table.businessAccountId, table.status),
  activePlanUnique: uniqueIndex("topscholar_plan_runs_active_plan_unique")
    .on(table.businessAccountId, table.planId)
    .where(sql`${table.requestedCpId} IS NULL AND ${table.status} IN ('queued', 'resolving', 'running')`),
  activeCpUnique: uniqueIndex("topscholar_plan_runs_active_cp_unique")
    .on(table.businessAccountId, table.planId, table.requestedCpId)
    .where(sql`${table.requestedCpId} IS NOT NULL AND ${table.status} IN ('queued', 'resolving', 'running')`),
}));

// One durable work item per resolved CP ID inside a Plan run. Raw curriculum
// content deliberately never lives here: the worker fetches it only when it is
// ready to process the CP ID, preserving the client-data isolation guarantee.
export const topscholarPlanRunItems = pgTable("topscholar_plan_run_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  runId: varchar("run_id").notNull().references(() => topscholarPlanRuns.id, { onDelete: "cascade" }),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  planId: text("plan_id").notNull(),
  cpId: text("cp_id").notNull(),
  status: text("status").notNull().default("queued"), // 'queued' | 'running' | 'submitted' | 'completed' | 'failed' | 'cancelled'
  attempts: integer("attempts").notNull().default(0),
  error: text("error"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  runCpUnique: uniqueIndex("topscholar_plan_run_items_run_cp_idx").on(table.runId, table.cpId),
  runStatusIdx: index("topscholar_plan_run_items_run_status_idx").on(table.runId, table.status),
  accountCpIdx: index("topscholar_plan_run_items_account_cp_idx").on(table.businessAccountId, table.cpId),
}));

// One short-lived worker lease per account. It ensures a horizontally scaled
// app cannot process two direct client-database CP IDs for the same tenant at
// once, while allowing unrelated accounts to make progress independently.
export const topscholarPlanSyncLeases = pgTable("topscholar_plan_sync_leases", {
  businessAccountId: varchar("business_account_id").primaryKey().references(() => businessAccounts.id, { onDelete: "cascade" }),
  owner: text("owner").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertTopscholarPlanIdSchema = createInsertSchema(topscholarPlanIds).omit({ id: true, createdAt: true, updatedAt: true });
export type TopscholarPlanId = typeof topscholarPlanIds.$inferSelect;
export type InsertTopscholarPlanId = typeof topscholarPlanIds.$inferInsert;

export const insertTopscholarPlanCpResolutionSchema = createInsertSchema(topscholarPlanCpResolutions).omit({ id: true, createdAt: true, updatedAt: true });
export type TopscholarPlanCpResolution = typeof topscholarPlanCpResolutions.$inferSelect;
export type InsertTopscholarPlanCpResolution = typeof topscholarPlanCpResolutions.$inferInsert;

export const insertTopscholarCpMappingSchema = createInsertSchema(topscholarCpMappings).omit({ id: true, createdAt: true, updatedAt: true });
export const insertTopscholarContentChunkSchema = createInsertSchema(topscholarContentChunks).omit({ id: true, createdAt: true, updatedAt: true });
export const insertTopscholarContentSyncSchema = createInsertSchema(topscholarContentSync).omit({ id: true, createdAt: true, updatedAt: true });

export type TopscholarCpMapping = typeof topscholarCpMappings.$inferSelect;
export type InsertTopscholarCpMapping = typeof topscholarCpMappings.$inferInsert;
export type TopscholarContentChunk = typeof topscholarContentChunks.$inferSelect;
export type InsertTopscholarContentChunk = typeof topscholarContentChunks.$inferInsert;
export type TopscholarContentSync = typeof topscholarContentSync.$inferSelect;
export type InsertTopscholarContentSync = typeof topscholarContentSync.$inferInsert;
export type TopscholarEmbedJob = typeof topscholarEmbedJobs.$inferSelect;
export type InsertTopscholarEmbedJob = typeof topscholarEmbedJobs.$inferInsert;
export type TopscholarEmbedStaging = typeof topscholarEmbedStaging.$inferSelect;
export type InsertTopscholarEmbedStaging = typeof topscholarEmbedStaging.$inferInsert;
export type TopscholarPlanRun = typeof topscholarPlanRuns.$inferSelect;
export type InsertTopscholarPlanRun = typeof topscholarPlanRuns.$inferInsert;
export type TopscholarPlanRunItem = typeof topscholarPlanRunItems.$inferSelect;
export type InsertTopscholarPlanRunItem = typeof topscholarPlanRunItems.$inferInsert;

// ---- Answer checking pilot (super admin › Answer checking) ----------------------------------
// The AI reads a student's handwritten answer and marks it against a saved marking scheme.
// Rules and types live in shared/answerCheck.ts.

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

// One row per account: what the random question picks from, per-subject rules, teacher thresholds.
export const answerCheckSettings = pgTable("answer_check_settings", {
  businessAccountId: varchar("business_account_id").primaryKey().references(() => businessAccounts.id, { onDelete: "cascade" }),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}), // AnswerCheckSettings
  updatedBy: varchar("updated_by"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Marking schemes, one row per version: a question's current scheme is its highest version.
// A check keeps the id of the version it was marked with, so old marks stay explainable.
export const answerMarkingSchemes = pgTable("answer_marking_schemes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  questionKey: text("question_key").notNull(), // "cms:<cpId>:<question id>" or "custom:<hash of the question text>"
  version: integer("version").notNull().default(1),
  source: text("source").notNull().default("custom"), // 'cms' | 'custom'
  questionText: text("question_text").notNull(),
  modelAnswer: text("model_answer").notNull().default(""),
  modelAnswerByAi: boolean("model_answer_by_ai").notNull().default(false),
  questionKind: text("question_kind"), // QuestionKind
  board: text("board"),
  medium: text("medium"),
  grade: text("grade"),
  subject: text("subject"),
  chapter: text("chapter"),
  maxMarks: numeric("max_marks", { precision: 5, scale: 1 }).notNull(),
  scheme: jsonb("scheme").$type<Record<string, unknown>>().notNull().default({}), // MarkingScheme
  status: text("status").notNull().default("ai_draft"), // 'ai_draft' | 'approved'
  createdBy: varchar("created_by"),
  approvedBy: varchar("approved_by"),
  approvedAt: timestamp("approved_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("answer_marking_schemes_question_version_idx").on(table.businessAccountId, table.questionKey, table.version),
]);

// An assessment (a mock test paper): its numbered questions, each with marks, a model answer and
// its own answer key (answer_marking_schemes). Students' answer sheets are answer_papers rows
// with this assessment_id.
export const answerAssessments = pgTable("answer_assessments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  mockTestId: text("mock_test_id"), // the client's Mock Test ID, when it has one
  board: text("board"),
  medium: text("medium"),
  grade: text("grade"),
  subject: text("subject"),
  questions: jsonb("questions").$type<Record<string, unknown>[]>().notNull().default([]), // [{ number, questionKey }]
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("answer_assessments_account_idx").on(table.businessAccountId, table.createdAt),
]);

// A whole answer sheet: the paper's questions, the student's pages (answer_check_images with
// paper_id), what the AI read from them and which part answers which question. Each question's
// answer then becomes an answer_checks row with this paper_id.
export const answerPapers = pgTable("answer_papers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  title: text("title").notNull().default(""),
  studentLabel: text("student_label").notNull().default(""),
  assessmentId: varchar("assessment_id").references(() => answerAssessments.id, { onDelete: "cascade" }), // the assessment this sheet answers
  rollNo: text("roll_no"),
  pageHashes: jsonb("page_hashes").$type<string[]>().notNull().default([]), // to spot a page uploaded twice
  status: text("status").notNull().default("reading"), // 'writing' | 'reading' | 'checked' | 'failed'
  source: text("source").notNull().default("upload"), // 'upload' | 'practice'
  questions: jsonb("questions").$type<Record<string, unknown>[]>().notNull().default([]), // [{ number, questionKey }]
  reading: jsonb("reading").$type<Record<string, unknown>>(), // { segments[], pages, notes }
  matching: jsonb("matching").$type<Record<string, unknown>>(), // { answers[], unassigned[], notAttempted[] }
  practice: jsonb("practice").$type<Record<string, unknown>>(), // practice sheet: what was written per question
  costUsd: numeric("cost_usd", { precision: 10, scale: 5 }).notNull().default("0"),
  durationMs: integer("duration_ms"),
  error: text("error"),
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("answer_papers_account_created_idx").on(table.businessAccountId, table.createdAt),
  index("answer_papers_assessment_idx").on(table.assessmentId),
]);

// One checked answer (an upload, or a practice answer the AI wrote at a known level).
export const answerChecks = pgTable("answer_checks", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  schemeId: varchar("scheme_id").references(() => answerMarkingSchemes.id, { onDelete: "set null" }),
  questionKey: text("question_key").notNull(),
  batchId: varchar("batch_id"), // checks started together ("Run full test")
  paperId: varchar("paper_id").references(() => answerPapers.id, { onDelete: "cascade" }), // answer found in a whole answer sheet
  questionNumber: text("question_number"), // the question's number on that paper
  status: text("status").notNull().default("checking"), // 'checking' | 'done' | 'needs_teacher' | 'failed'
  source: text("source").notNull().default("upload"), // 'upload' | 'practice'
  practiceLevel: text("practice_level"), // PracticeLevel, for practice answers
  practiceText: text("practice_text"), // what the practice answer says (written by the AI)
  expectedMarks: numeric("expected_marks", { precision: 5, scale: 1 }), // marks a practice answer was written to earn
  studentLabel: text("student_label").notNull().default(""),
  maxMarks: numeric("max_marks", { precision: 5, scale: 1 }).notNull(),
  readText: text("read_text"), // what the AI read from the photos
  reading: jsonb("reading").$type<Record<string, unknown>>(), // { legibility, unclear[], blank, notes }
  result: jsonb("result").$type<Record<string, unknown>>(), // MarkResult + feedback, missing points, confidence
  aiMarks: numeric("ai_marks", { precision: 5, scale: 1 }),
  aiWritten: jsonb("ai_written").$type<Record<string, unknown>>(), // { percent, status, confidence, signals }
  teacherReasons: jsonb("teacher_reasons").$type<string[]>().notNull().default([]),
  teacherMarks: numeric("teacher_marks", { precision: 5, scale: 1 }),
  teacherComment: text("teacher_comment"),
  teacherBy: varchar("teacher_by"),
  teacherAt: timestamp("teacher_at"),
  history: jsonb("history").$type<Record<string, unknown>[]>().notNull().default([]), // earlier markings (re-checks)
  model: text("model"),
  costUsd: numeric("cost_usd", { precision: 10, scale: 5 }).notNull().default("0"),
  durationMs: integer("duration_ms"),
  error: text("error"),
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("answer_checks_account_created_idx").on(table.businessAccountId, table.createdAt),
  index("answer_checks_question_idx").on(table.businessAccountId, table.questionKey),
  index("answer_checks_batch_idx").on(table.batchId),
  index("answer_checks_paper_idx").on(table.paperId),
]);

// Photos: the student's answer pages and the marked sheet, and the pictures (diagrams, figures) that
// belong to a question or its model answer. Kept in the private R2 bucket when one is configured,
// else in the database (never in the public bucket).
export const answerCheckImages = pgTable("answer_check_images", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  checkId: varchar("check_id").references(() => answerChecks.id, { onDelete: "cascade" }), // one answer's photos and marked sheet
  paperId: varchar("paper_id").references(() => answerPapers.id, { onDelete: "cascade" }), // or a whole answer sheet's pages
  questionKey: text("question_key"), // or a question's own pictures (answer_marking_schemes.question_key)
  businessAccountId: varchar("business_account_id").notNull(),
  kind: text("kind").notNull(), // 'answer' | 'marked' | 'paper_page' | 'question_picture' | 'answer_picture'
  position: integer("position").notNull().default(0),
  storageRef: text("storage_ref"), // r2private://… when stored in R2
  data: bytea("data"), // when stored in the database
  contentType: text("content_type").notNull().default("image/jpeg"),
  byteSize: integer("byte_size").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("answer_check_images_check_idx").on(table.checkId),
  index("answer_check_images_paper_idx").on(table.paperId),
  index("answer_check_images_question_idx").on(table.businessAccountId, table.questionKey),
]);

export type AnswerCheckSettingsRow = typeof answerCheckSettings.$inferSelect;
export type AnswerMarkingSchemeRow = typeof answerMarkingSchemes.$inferSelect;
export type AnswerCheckRow = typeof answerChecks.$inferSelect;
export type AnswerCheckImageRow = typeof answerCheckImages.$inferSelect;
export type AnswerPaperRow = typeof answerPapers.$inferSelect;
export type AnswerAssessmentRow = typeof answerAssessments.$inferSelect;

// Design Studio (shared/designStudio.ts): the brand's design kit, one row per account.
export const designStudioSettings = pgTable("design_studio_settings", {
  businessAccountId: varchar("business_account_id").primaryKey().references(() => businessAccounts.id, { onDelete: "cascade" }),
  settings: jsonb("settings").$type<DesignStudioSettings>().notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Design Studio: one row each time a shopper starts designing. It becomes a design request when
// the shopper asks the brand to make a design (requested_at set, lead linked).
export const designSessions = pgTable("design_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessAccountId: varchar("business_account_id").notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  conversationId: varchar("conversation_id"),
  visitorToken: text("visitor_token"),
  leadId: varchar("lead_id"), // contact details live on the lead only
  choices: jsonb("choices").$type<DesignChoices>().notNull().default({}),
  designs: jsonb("designs").$type<DesignImage[]>().notNull().default([]),
  chosenDesignId: text("chosen_design_id"),
  priceLow: integer("price_low"),
  priceHigh: integer("price_high"),
  renderCount: integer("render_count").notNull().default(0),
  status: text("status").notNull().default("started"), // 'started' | 'designed' | 'requested' | 'contacted' | 'quoted' | 'ordered' | 'closed'
  requestNote: text("request_note"), // the shopper's note with the request (size, date needed)
  staffNotes: text("staff_notes"),
  pageUrl: text("page_url"),
  shareToken: text("share_token"), // "Share with family": the link's secret, made when the shopper first shares
  votes: jsonb("votes").$type<DesignVote[]>().notNull().default([]), // family votes given through the shared link
  requestedAt: timestamp("requested_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("design_sessions_account_created_idx").on(table.businessAccountId, table.createdAt),
  index("design_sessions_account_requested_idx").on(table.businessAccountId, table.requestedAt),
  uniqueIndex("design_sessions_share_token_idx").on(table.shareToken),
]);

export type DesignStudioSettingsRow = typeof designStudioSettings.$inferSelect;
export type DesignSessionRow = typeof designSessions.$inferSelect;
