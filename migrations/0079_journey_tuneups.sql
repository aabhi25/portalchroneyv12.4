CREATE TABLE IF NOT EXISTS "journey_tuneups" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_account_id" varchar NOT NULL REFERENCES "business_accounts"("id") ON DELETE CASCADE,
	"flow_id" varchar NOT NULL REFERENCES "whatsapp_flows"("id") ON DELETE CASCADE,
	"applied_by" text,
	"applied_at" timestamp DEFAULT now() NOT NULL,
	"undone_at" timestamp,
	"snapshot" jsonb NOT NULL,
	"changes" jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "journey_tuneups_flow_idx" ON "journey_tuneups" ("flow_id","applied_at");
