/**
 * Automatic "Re-read documents" after the CRM refuses a WhatsApp lead.
 *
 * When the CRM turns a lead down for its data (e.g. Caprion's LOS: "Please provide gender of
 * applicant", HTTP 417), the normal recovery worker never retries it — the same lead would be
 * refused again. Often the missing detail is on a photo the customer already sent (the Aadhaar
 * front that was set aside). About two minutes after such a refusal this worker reads the lead's
 * stored photos again, fills only fields the lead doesn't have, and — only when something was
 * filled — sends the lead to the CRM once more.
 *
 * Once per lead (marker `_autoDocReread` in extracted_data), only refusals from the last day
 * (so old failures aren't swept up on deploy), never for a lead whose application was already
 * created at the CRM, and never for refusals photos can't fix (store set-up, keys/login,
 * schemes, loan amount). Nothing is sent to the customer.
 */
import { sql, eq } from "drizzle-orm";
import { db } from "../db";
import { whatsappLeads } from "@shared/schema";
import { trackTimer } from "../lib/lifecycle";
import { reportError } from "../lib/errorReporter";

const CHECK_INTERVAL_MS = 60_000;
export const REREAD_AFTER_MS = 2 * 60_000;
const LOOKBACK_MS = 24 * 60 * 60_000;
const BATCH_SIZE = 5;
export const AUTO_REREAD_SOURCE = "auto_reread";
// Refusals re-reading photos can't fix.
export const NOT_FIXABLE_BY_PHOTOS = "(store|auth|checksum mismatch|not authori[sz]ed|scheme|loan amount|credential)";

export interface AutoRereadOutcome {
  leadId: string;
  filled: string[];
  resent: boolean;
  result?: string;
}

/** Leads refused by the CRM 2+ minutes ago that may be fixed by reading their photos again. */
export async function findAutoRereadCandidates(now = new Date()): Promise<{ leadId: string; businessAccountId: string }[]> {
  const dueIso = new Date(now.getTime() - REREAD_AFTER_MS).toISOString();
  const sinceIso = new Date(now.getTime() - LOOKBACK_MS).toISOString();
  const res = await db.execute(sql`
    SELECT wl.id AS lead_id, wl.business_account_id
    FROM whatsapp_leads wl
    INNER JOIN custom_crm_settings ccs
      ON ccs.business_account_id = wl.business_account_id
      AND ccs.enabled = true
      AND ccs.auto_sync_enabled = true
    WHERE wl.custom_crm_sync_status = 'failed'
      AND COALESCE(wl.sender_phone, '') NOT LIKE '%***%'
      AND COALESCE(wl.custom_crm_sync_payload->'_crmSync'->>'errorKind', '') = 'permanent'
      AND COALESCE(wl.custom_crm_sync_payload->'_crmSync'->>'created', 'false') <> 'true'
      AND COALESCE(wl.custom_crm_sync_payload->'_crmSync'->>'source', '') <> ${AUTO_REREAD_SOURCE}
      AND (wl.custom_crm_sync_payload->'_crmSync'->>'lastAttemptAt')::timestamptz <= ${dueIso}::timestamptz
      AND (wl.custom_crm_sync_payload->'_crmSync'->>'lastAttemptAt')::timestamptz > ${sinceIso}::timestamptz
      AND NOT (COALESCE(wl.extracted_data, '{}'::jsonb) ? '_autoDocReread')
      AND COALESCE(wl.custom_crm_sync_error, '') !~* ${NOT_FIXABLE_BY_PHOTOS}
      AND EXISTS (
        SELECT 1 FROM whatsapp_lead_attachments a
        WHERE a.lead_id = wl.id AND a.file_path IS NOT NULL AND a.mime_type LIKE 'image/%'
      )
    ORDER BY (wl.custom_crm_sync_payload->'_crmSync'->>'lastAttemptAt')::timestamptz ASC
    LIMIT ${BATCH_SIZE}
  `);
  return (res.rows as { lead_id: string; business_account_id: string }[]).map(r => ({ leadId: r.lead_id, businessAccountId: r.business_account_id }));
}

/** Claims the lead for its one automatic re-read (several server instances may run this). */
async function claimAutoReread(leadId: string): Promise<boolean> {
  const marker = JSON.stringify({ startedAt: new Date().toISOString() });
  const res = await db.execute(sql`
    UPDATE whatsapp_leads
    SET extracted_data = COALESCE(extracted_data, '{}'::jsonb) || jsonb_build_object('_autoDocReread', ${marker}::jsonb)
    WHERE id = ${leadId}
      AND custom_crm_sync_status = 'failed'
      AND NOT (COALESCE(extracted_data, '{}'::jsonb) ? '_autoDocReread')
    RETURNING id
  `);
  return res.rows.length > 0;
}

async function recordOutcome(leadId: string, outcome: Record<string, unknown>) {
  await db.execute(sql`
    UPDATE whatsapp_leads
    SET extracted_data = jsonb_set(COALESCE(extracted_data, '{}'::jsonb), '{_autoDocReread}',
          COALESCE(extracted_data->'_autoDocReread', '{}'::jsonb) || ${JSON.stringify({ ...outcome, finishedAt: new Date().toISOString() })}::jsonb)
    WHERE id = ${leadId}
  `);
}

/** One lead: re-read its photos, fill blanks, re-send if something was filled. */
export async function autoRereadLead(businessAccountId: string, leadId: string): Promise<AutoRereadOutcome | null> {
  if (!(await claimAutoReread(leadId))) return null;
  const { buildRereadPreview, applyRereadPreview } = await import("./leadDocumentReread");
  try {
    const preview = await buildRereadPreview(businessAccountId, leadId);
    const { filled, tagged } = await applyRereadPreview(businessAccountId, leadId, preview);
    const filledKeys = filled.map(f => f.leadField);
    if (filledKeys.length === 0) {
      await recordOutcome(leadId, { filled: [], tagged, resent: false });
      console.log(`[Auto Re-read] Lead ${leadId}: photos read again, nothing new to fill — not sent again`);
      return { leadId, filled: [], resent: false };
    }
    // Still refused and not touched by anyone meanwhile? Send once more. force: the refusal
    // marked it "don't retry"; skipSynced: never re-push a lead someone synced in the meantime.
    const [current] = await db.select({ status: whatsappLeads.customCrmSyncStatus }).from(whatsappLeads).where(eq(whatsappLeads.id, leadId)).limit(1);
    if (current?.status !== "failed") {
      await recordOutcome(leadId, { filled: filledKeys, tagged, resent: false, note: `status changed to ${current?.status}` });
      return { leadId, filled: filledKeys, resent: false };
    }
    const { syncWhatsappLeadToCustomCrm } = await import("./customCrmService");
    const result = await syncWhatsappLeadToCustomCrm(leadId, { source: AUTO_REREAD_SOURCE, force: true, skipSynced: true, requireAutoSync: true });
    const outcome = result.skipped ? `skipped: ${result.skipped}` : String(result.status);
    await recordOutcome(leadId, { filled: filledKeys, tagged, resent: !result.skipped, result: outcome });
    console.log(`[Auto Re-read] Lead ${leadId}: filled ${filledKeys.join(", ")} → sent again: ${outcome}`);
    return { leadId, filled: filledKeys, resent: !result.skipped, result: outcome };
  } catch (err: any) {
    await recordOutcome(leadId, { error: String(err?.message || err).slice(0, 200) }).catch(() => {});
    console.error(`[Auto Re-read] Lead ${leadId} failed:`, err?.message || err);
    return { leadId, filled: [], resent: false, result: "error" };
  }
}

export class DocumentRereadRetryWorker {
  private intervalId: NodeJS.Timeout | null = null;
  private isProcessing = false;

  start() {
    if (this.intervalId) return;
    console.log("[Auto Re-read] Worker started (every 60s; re-reads photos 2 min after a CRM refusal)");
    trackTimer(setTimeout(() => this.tick(), CHECK_INTERVAL_MS));
    this.intervalId = setInterval(() => this.tick(), CHECK_INTERVAL_MS);
  }

  stop() {
    if (this.intervalId) clearInterval(this.intervalId);
    this.intervalId = null;
  }

  async tick() {
    if (this.isProcessing) return;
    this.isProcessing = true;
    try {
      const candidates = await findAutoRereadCandidates();
      for (const c of candidates) await autoRereadLead(c.businessAccountId, c.leadId);
    } catch (err) {
      console.error("[Auto Re-read] Worker error:", err);
      reportError(err, { source: "worker:document-reread-retry" });
    } finally {
      this.isProcessing = false;
    }
  }
}

export const documentRereadRetryWorker = new DocumentRereadRetryWorker();
