CREATE TABLE IF NOT EXISTS "widget_embed_hosts" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_account_id" varchar NOT NULL,
	"host" text NOT NULL,
	"last_page_url" text,
	"first_seen_at" timestamp DEFAULT now() NOT NULL,
	"last_seen_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "widget_embed_hosts" ADD CONSTRAINT "widget_embed_hosts_business_account_id_business_accounts_id_fk" FOREIGN KEY ("business_account_id") REFERENCES "public"."business_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "widget_embed_hosts_business_host_idx" ON "widget_embed_hosts" USING btree ("business_account_id","host");
--> statement-breakpoint
-- Start from the page addresses already saved with website leads, WhatsApp-button clicks and
-- Design Studio sessions, so sites the chat ran on before this change show up at once.
-- Same exclusions as server/services/embedHosts.ts (our own and test hosts).
INSERT INTO "widget_embed_hosts" ("business_account_id", "host", "last_page_url", "first_seen_at", "last_seen_at")
SELECT DISTINCT ON (s.business_account_id, s.host)
  s.business_account_id, s.host, s.page, min(s.at) OVER w, max(s.at) OVER w
FROM (
  SELECT u.business_account_id,
    regexp_replace(lower(substring(u.url from '^https?://([^/:?#]+)')), '^www\.', '') AS host,
    left(substring(u.url from '^(https?://[^?#]*)'), 500) AS page,
    u.at
  FROM (
    SELECT business_account_id, source_url AS url, created_at AS at FROM leads WHERE source_url ~* '^https?://'
    UNION ALL
    SELECT business_account_id, page_url, created_at FROM whatsapp_handoffs WHERE page_url ~* '^https?://'
    UNION ALL
    SELECT business_account_id, page_url, created_at FROM design_sessions WHERE page_url ~* '^https?://'
  ) u
) s
WHERE s.host LIKE '%.%'
  AND s.host !~ '^[0-9.]+$'
  AND s.host !~ '(^|\.)(aichroney\.com|chroney\.ai|localhost|local|test|example|invalid|internal|lan|example\.com|example\.org|example\.net|replit\.dev|repl\.co|replit\.app|ngrok\.io|ngrok-free\.app|ngrok\.app|ngrok\.dev|trycloudflare\.com|loca\.lt|translate\.goog|googleusercontent\.com|archive\.org|codepen\.io|cdpn\.io|jsfiddle\.net|codesandbox\.io|csb\.app|stackblitz\.com|webcontainer\.io)$'
  AND s.host NOT IN (SELECT lower(custom_domain) FROM agencies WHERE custom_domain IS NOT NULL)
  AND EXISTS (SELECT 1 FROM business_accounts b WHERE b.id = s.business_account_id)
WINDOW w AS (PARTITION BY s.business_account_id, s.host)
ORDER BY s.business_account_id, s.host, s.at DESC
ON CONFLICT ("business_account_id", "host") DO NOTHING;
