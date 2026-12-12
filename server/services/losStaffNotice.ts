/**
 * Tells the staff member who shared a WhatsApp lead what the LOS said, in the same chat:
 * accepted, not accepted (reason + what to do), or "having a problem, we'll keep trying".
 *
 * - Off unless the account turns it on (Custom CRM settings: notify_staff_rejected / _accepted).
 * - Each outcome is told once (whatsapp_leads.los_staff_notice); a repeat Sync with the same
 *   result says nothing.
 * - Only inside WhatsApp's 24-hour window: never a template. Outside it the outcome stays on the
 *   lead in the portal.
 */
import { createHash } from "crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../db";
import { customCrmSettings, whatsappLeads, whatsappSettings } from "@shared/schema";
import { describeLosReply, leadLabel, staffNoticeText, type StaffNoticeKind } from "@shared/losReplies";

export interface LosOutcome {
  success: boolean;
  skipped?: string;
  message: string;
  outcome?: "synced" | "partial" | "failed";
  applicationId?: string | null;
  retryScheduledAt?: string | null;
}

/** Overridable in tests — never send real WhatsApp messages from a test. */
export const losNoticeDeps = {
  async send(businessAccountId: string, phone: string, text: string): Promise<{ success: boolean; skipped?: string; error?: string }> {
    const { isSessionActive } = await import("./whatsappSessionService");
    if (!(await isSessionActive(businessAccountId, phone))) return { success: false, skipped: "outside_24h_window" };
    const [own] = await db.select().from(whatsappSettings).where(eq(whatsappSettings.businessAccountId, businessAccountId)).limit(1);
    const { withSharedNumber } = await import("./whatsapp/sharedNumber");
    const settings = await withSharedNumber(businessAccountId, own);
    if (!settings) return { success: false, error: "WhatsApp is not connected" };
    const { whatsappAutoReplyService } = await import("./whatsappAutoReplyService");
    return whatsappAutoReplyService.sendFlowResponse(settings, phone, { type: "text", text });
  },
};

/** Which message this outcome calls for, or null for none. */
export function noticeFor(result: LosOutcome): { kind: StaffNoticeKind; key: string } | null {
  if (result.skipped) return null;
  if (result.success) return { kind: "accepted", key: "accepted" };
  // The LOS has the application; only documents are still going — nothing for staff to do yet.
  if (result.outcome === "partial" && result.retryScheduledAt) return null;
  const reply = describeLosReply(result.message);
  if (result.retryScheduledAt) return { kind: "trying", key: "trying" };
  if (reply.temporary) return { kind: "gave_up", key: "gave_up" };
  const detail = reply.code === "other" ? `:${createHash("sha1").update(reply.reason).digest("hex").slice(0, 10)}` : "";
  return { kind: "rejected", key: `rejected:${reply.code}${detail}` };
}

export async function notifyStaffOfLosOutcome(leadId: string, result: LosOutcome): Promise<{ sent: boolean; reason: string }> {
  const notice = noticeFor(result);
  if (!notice) return { sent: false, reason: "no message for this outcome" };

  const [lead] = await db.select().from(whatsappLeads).where(eq(whatsappLeads.id, leadId)).limit(1);
  if (!lead?.senderPhone) return { sent: false, reason: "no chat to tell" };
  const [settings] = await db.select({ rejected: customCrmSettings.notifyStaffRejected, accepted: customCrmSettings.notifyStaffAccepted })
    .from(customCrmSettings).where(eq(customCrmSettings.businessAccountId, lead.businessAccountId)).limit(1);
  if (!settings) return { sent: false, reason: "not configured" };

  const previous = (lead.losStaffNotice as { key?: string; kind?: string } | null) || null;
  const allowed = notice.kind === "accepted"
    // Accepted is always told when staff were promised an answer: "we'll keep trying", or
    // "the lead will be sent again once it's fixed" (store SID/secret).
    ? settings.accepted || (settings.rejected && (previous?.kind === "trying" || previous?.key === "rejected:store_login"))
    : settings.rejected;
  if (!allowed) return { sent: false, reason: "switched off" };

  // Claim this outcome: only one caller tells it, and only once.
  const record = { key: notice.key, kind: notice.kind, at: new Date().toISOString() };
  const claimed = await db.update(whatsappLeads)
    .set({ losStaffNotice: record })
    .where(and(eq(whatsappLeads.id, leadId), sql`(${whatsappLeads.losStaffNotice}->>'key') IS DISTINCT FROM ${notice.key}`))
    .returning({ id: whatsappLeads.id });
  if (claimed.length === 0) return { sent: false, reason: "already told" };

  const extracted = (lead.extractedData as Record<string, any>) || {};
  const label = leadLabel(lead.customerName || extracted.customer_name, lead.customerPhone || extracted.customer_phone || extracted.mobile);
  const text = staffNoticeText(notice.kind, label, { reply: describeLosReply(result.message), applicationId: result.applicationId });
  const sent = await losNoticeDeps.send(lead.businessAccountId, lead.senderPhone, text);
  await db.update(whatsappLeads)
    .set({ losStaffNotice: { ...record, sent: sent.success, ...(sent.success ? {} : { notSent: sent.skipped || sent.error || "failed" }) } })
    .where(eq(whatsappLeads.id, leadId));
  console.log(`[LOS notice] Lead ${leadId}: ${notice.kind} (${notice.key}) ${sent.success ? "sent" : `not sent — ${sent.skipped || sent.error}`}`);
  return { sent: sent.success, reason: sent.success ? notice.key : (sent.skipped || sent.error || "send failed") };
}

// ── Dealers & Stores: stores the LOS refused ─────────────────────────────────

export interface StoreLosProblem {
  storeId: string;
  dealer: string;
  store: string;
  code: "store_login" | "invalid_scheme";
  scheme: string | null;
  leads: number;
  lastAt: string;
}

async function refusedLeads(businessAccountId: string) {
  const { crmStoreCredentials } = await import("@shared/schema");
  const { describeLosReply } = await import("@shared/losReplies");
  const res = await db.execute(sql`
    SELECT id, custom_crm_sync_error AS err, custom_crm_sync_payload->'_crmSync'->>'storeCredentialId' AS store_id,
           extracted_data->>'scheme_name' AS scheme, updated_at
    FROM whatsapp_leads
    WHERE business_account_id = ${businessAccountId} AND custom_crm_sync_status = 'failed'
      AND updated_at > NOW() - INTERVAL '90 days'
  `);
  const stores = await db.select().from(crmStoreCredentials).where(eq(crmStoreCredentials.businessAccountId, businessAccountId));
  const byId = new Map(stores.map(s => [s.id, s]));
  return (res.rows as any[]).map(r => ({
    id: String(r.id), storeId: r.store_id as string | null, scheme: (r.scheme as string | null) || null,
    at: new Date(r.updated_at), code: describeLosReply(r.err).code, store: r.store_id ? byId.get(r.store_id) : undefined,
  })).filter(r => (r.code === "store_login" || r.code === "invalid_scheme") && r.store);
}

/** Stores whose SID/secret or EMI scheme the LOS refused in the last 90 days (for the Dealers & Stores page). */
export async function storeLosProblems(businessAccountId: string): Promise<StoreLosProblem[]> {
  const groups = new Map<string, StoreLosProblem>();
  for (const r of await refusedLeads(businessAccountId)) {
    const scheme = r.code === "invalid_scheme" ? r.scheme : null;
    const key = `${r.storeId}|${r.code}|${scheme ?? ""}`;
    const g = groups.get(key) || {
      storeId: r.storeId!, dealer: r.store!.displayDealerName || r.store!.dealerName, store: r.store!.displayStoreName || r.store!.storeName,
      code: r.code as StoreLosProblem["code"], scheme, leads: 0, lastAt: r.at.toISOString(),
    };
    g.leads++;
    if (r.at.toISOString() > g.lastAt) g.lastAt = r.at.toISOString();
    groups.set(key, g);
  }
  return Array.from(groups.values()).sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** After the admin fixed a store's SID/secret: send its refused leads again (staff are told the result). */
export async function resendStoreLeads(businessAccountId: string, storeId: string): Promise<{ tried: number; accepted: number; failed: number }> {
  const ids = (await refusedLeads(businessAccountId)).filter(r => r.storeId === storeId && r.code === "store_login").map(r => r.id);
  const { syncWhatsappLeadToCustomCrm } = await import("./customCrmService");
  let accepted = 0;
  for (const id of ids) {
    const result = await syncWhatsappLeadToCustomCrm(id, { source: "store_fixed", force: true });
    if (result.success) accepted++;
  }
  return { tried: ids.length, accepted, failed: ids.length - accepted };
}
