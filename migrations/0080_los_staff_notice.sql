ALTER TABLE "custom_crm_settings" ADD COLUMN IF NOT EXISTS "notify_staff_rejected" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "custom_crm_settings" ADD COLUMN IF NOT EXISTS "notify_staff_accepted" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "whatsapp_leads" ADD COLUMN IF NOT EXISTS "los_staff_notice" jsonb;
