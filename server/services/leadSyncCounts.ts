// Leads per channel (website / WhatsApp) for an account and a period: how many reached
// LeadSquared and why the rest didn't, counting leads auto-delete has since removed. One rule
// for every Insights screen (super admin group Insights, group admin, MIS, account Insights, Home).
import { and, eq, gte, inArray, lte, sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import { dataPurgeLog, leads, widgetSettings } from "@shared/schema";
import {
  BUCKET_RANK, channelFromBuckets, deletedLeadBucket, sumChannel,
  type ChannelSync, type ChannelSyncTotals, type SyncBucket,
} from "@shared/leadSyncBreakdown";
import { leadHasContact } from "../lib/leadContact";

/** SQL rank of a LeadSquared status, in BUCKET_RANK order (lower = better). */
export function lsqRankSql(column: SQL) {
  return sql`CASE ${column}
    WHEN 'synced' THEN 0
    WHEN 'pending' THEN 1 WHEN 'waiting' THEN 1 WHEN 'waiting_journey' THEN 1
    WHEN 'invalid_phone' THEN 2
    WHEN 'failed' THEN 3 WHEN 'permanently_failed' THEN 3 WHEN 'needs_attention' THEN 3
    WHEN 'disqualified' THEN 4
    ELSE 5 END`;
}

function bucketsFromRanks(rows: { r: number; n: number }[]): Partial<Record<SyncBucket, number>> {
  const out: Partial<Record<SyncBucket, number>> = {};
  for (const row of rows) {
    const bucket = BUCKET_RANK[Number(row.r)] ?? "not_tried";
    out[bucket] = (out[bucket] ?? 0) + Number(row.n);
  }
  return out;
}

export interface AccountChannels {
  website: ChannelSync;
  whatsapp: ChannelSync;
}

/**
 * One account's website and WhatsApp leads in the period.
 * Website leads are one per person (email, else phone), as on every website lead count;
 * WhatsApp leads are counted like WhatsApp Insights (incoming, not a bare message, qualified
 * when the account asks for PAN + email). Leads removed by auto-delete count with the
 * LeadSquared state they had when removed.
 */
export async function accountChannelSync(accountId: string, from?: Date, to?: Date, opts: { websiteLsqOn?: boolean } = {}): Promise<AccountChannels> {
  const leadConditions = [eq(leads.businessAccountId, accountId), leadHasContact];
  if (from) leadConditions.push(gte(leads.createdAt, from));
  if (to) leadConditions.push(lte(leads.createdAt, to));
  // Same person = same email (ignoring capitals and spaces), else same phone.
  const leadKey = sql`CASE
    WHEN TRIM(COALESCE(${leads.email}, '')) != '' THEN LOWER(TRIM(${leads.email}))
    WHEN TRIM(COALESCE(${leads.phone}, '')) != '' THEN TRIM(${leads.phone})
    ELSE ${leads.id}::text
  END`;
  const webRank = lsqRankSql(sql`${leads.leadsquaredSyncStatus}`);

  const { isQualificationRequired } = await import("./leadQualificationService");
  const qualifiedOnly = await isQualificationRequired(accountId);

  const [webRanks, waRanks, deletedRows, websiteLsqOn, whatsappLsqOn] = await Promise.all([
    // Each person's best LeadSquared state (sent beats waiting beats failed …).
    db.execute<{ r: number; n: number }>(sql`
      SELECT r, count(*)::int AS n FROM (
        SELECT MIN(${webRank}) AS r FROM ${leads} WHERE ${and(...leadConditions)} GROUP BY ${leadKey}
      ) per_person GROUP BY r
    `),
    db.execute<{ r: number; n: number }>(sql`
      SELECT ${lsqRankSql(sql`leadsquared_sync_status`)} AS r, COUNT(*)::int AS n FROM whatsapp_leads
      WHERE business_account_id = ${accountId}
        AND direction = 'incoming' AND status != 'message_only'
        ${qualifiedOnly ? sql`AND qualified_at IS NOT NULL` : sql``}
        ${from ? sql`AND received_at >= ${from}` : sql``}
        ${to ? sql`AND received_at <= ${to}` : sql``}
      GROUP BY 1
    `),
    db.execute<{ t: string; lsq: string | null; synced: boolean; n: number }>(sql`
      SELECT record_type AS t, lsq_status AS lsq, synced, count(DISTINCT record_id)::int AS n FROM ${dataPurgeLog}
      WHERE business_account_id = ${accountId} AND record_type IN ('lead', 'whatsapp_lead') AND count_in_analytics = true
        ${from ? sql`AND captured_at >= ${from}` : sql``}
        ${to ? sql`AND captured_at <= ${to}` : sql``}
      GROUP BY 1, 2, 3
    `),
    opts.websiteLsqOn !== undefined ? Promise.resolve(opts.websiteLsqOn) : websiteLsqEnabled(accountId),
    import("./whatsappLeadLsqSync").then(m => m.whatsappLsqConfigured(accountId)).catch(() => false),
  ]);

  const webBuckets = bucketsFromRanks(webRanks.rows);
  const waBuckets = bucketsFromRanks(waRanks.rows);
  for (const d of deletedRows.rows) {
    const target = d.t === "lead" ? webBuckets : waBuckets;
    const b = deletedLeadBucket(d.lsq, d.synced === true);
    target[b] = (target[b] ?? 0) + Number(d.n);
  }
  return {
    website: channelFromBuckets(webBuckets, websiteLsqOn),
    whatsapp: channelFromBuckets(waBuckets, whatsappLsqOn),
  };
}

async function websiteLsqEnabled(accountId: string): Promise<boolean> {
  const [row] = await db.select({ on: widgetSettings.leadsquaredEnabled }).from(widgetSettings).where(eq(widgetSettings.businessAccountId, accountId));
  return row?.on === "true";
}

/** Several accounts: each one's channels and the group totals. */
export async function channelSyncForAccounts(accountIds: string[], from?: Date, to?: Date): Promise<{
  byAccount: Map<string, AccountChannels>;
  website: ChannelSyncTotals;
  whatsapp: ChannelSyncTotals;
}> {
  const lsqOn = accountIds.length
    ? new Set((await db.select({ id: widgetSettings.businessAccountId }).from(widgetSettings)
      .where(and(inArray(widgetSettings.businessAccountId, accountIds), eq(widgetSettings.leadsquaredEnabled, "true")))).map(r => r.id))
    : new Set<string>();
  const byAccount = new Map<string, AccountChannels>();
  for (const id of accountIds) byAccount.set(id, await accountChannelSync(id, from, to, { websiteLsqOn: lsqOn.has(id) }));
  const all = Array.from(byAccount.values());
  return { byAccount, website: sumChannel(all.map(a => a.website)), whatsapp: sumChannel(all.map(a => a.whatsapp)) };
}

/** Deleted leads only (for list pages, which show leads still stored): per channel, in the period. */
export async function deletedLeadCounts(accountIds: string[], from?: Date, to?: Date): Promise<{ website: number; whatsapp: number }> {
  if (accountIds.length === 0) return { website: 0, whatsapp: 0 };
  const res = await db.execute<{ t: string; n: number }>(sql`
    SELECT record_type AS t, count(DISTINCT record_id)::int AS n FROM ${dataPurgeLog}
    WHERE business_account_id IN (${sql.join(accountIds.map(id => sql`${id}`), sql`, `)})
      AND record_type IN ('lead', 'whatsapp_lead') AND count_in_analytics = true
      ${from ? sql`AND captured_at >= ${from}` : sql``}
      ${to ? sql`AND captured_at <= ${to}` : sql``}
    GROUP BY 1
  `);
  const out = { website: 0, whatsapp: 0 };
  for (const r of res.rows) {
    if (r.t === "lead") out.website += Number(r.n);
    else out.whatsapp += Number(r.n);
  }
  return out;
}
