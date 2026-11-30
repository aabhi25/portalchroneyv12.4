// Super admin MIS: month-to-date and today's figures for every partner (a group, or an account
// outside any group), India time. Leads follow the same rules as every Insights screen
// (server/services/leadSyncCounts.ts): website leads one per person, WhatsApp leads as on
// WhatsApp Insights, leads and chats removed by auto-delete still counted, and "sent to
// LeadSquared" divided by the leads of accounts with LeadSquared on that channel.
import { eq, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import { accountGroupMembers, accountGroups, businessAccounts, widgetSettings } from "@shared/schema";
import { percentOf } from "@shared/leadSyncBreakdown";
import { lsqRankSql } from "./leadSyncCounts";

export interface MtdToday { mtd: number; today: number }

export interface MisChannel {
  leads: MtdToday;
  /** Of those, sent to LeadSquared. */
  sent: MtdToday;
  /** Leads of accounts with LeadSquared on this channel: what the "sent" % divides. */
  leadsOnLsq: MtdToday;
  /** Accounts of the row with LeadSquared on this channel. */
  lsqAccounts: number;
}

export interface MisRow {
  name: string;
  type: "group" | "individual";
  accountCount: number;
  /** Visitors who opened the chat. */
  visitors: MtdToday;
  /** Website leads (kept under this name for older screens). */
  leads: MtdToday;
  /** Website chats, deleted ones included. */
  conversations: MtdToday;
  /** Website leads ÷ visitors who opened the chat, in %. */
  conversionRate: MtdToday;
  website: MisChannel;
  whatsapp: MisChannel;
}

const zero = (): MtdToday => ({ mtd: 0, today: 0 });
const emptyChannel = (): MisChannel => ({ leads: zero(), sent: zero(), leadsOnLsq: zero(), lsqAccounts: 0 });
const add = (a: MtdToday, b: MtdToday) => { a.mtd += b.mtd; a.today += b.today; };
const bump = (m: Map<string, MtdToday>, id: string, v: MtdToday) => { if (!m.has(id)) m.set(id, zero()); add(m.get(id)!, v); };

export function istPeriod(now = new Date()): { todayIST: string; mtdStartIST: string; monthLabel: string; dayLabel: string } {
  const istNow = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const todayIST = istNow.toISOString().split("T")[0];
  const mtdStartIST = `${istNow.getUTCFullYear()}-${String(istNow.getUTCMonth() + 1).padStart(2, "0")}-01`;
  return {
    todayIST,
    mtdStartIST,
    monthLabel: istNow.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }),
    dayLabel: istNow.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }),
  };
}

type PerAccount = Map<string, MtdToday>;
function mapOf(rows: any[], mtdKey = "mtd", todayKey = "today"): PerAccount {
  const m: PerAccount = new Map();
  for (const r of rows) {
    const cur = m.get(r.a) ?? zero();
    cur.mtd += Number(r[mtdKey]) || 0;
    cur.today += Number(r[todayKey]) || 0;
    m.set(r.a, cur);
  }
  return m;
}

export async function buildMisRows(now = new Date()): Promise<MisRow[]> {
  const { todayIST, mtdStartIST } = istPeriod(now);

  // Archived accounts are left out (server/services/accountArchive.ts); MIS rows carry no account ids to filter later.
  const allAccounts = await db.select({ id: businessAccounts.id, name: businessAccounts.name }).from(businessAccounts).where(isNull(businessAccounts.archivedAt));
  if (allAccounts.length === 0) return [];
  const allMembers = await db.select({ groupId: accountGroupMembers.groupId, businessAccountId: accountGroupMembers.businessAccountId }).from(accountGroupMembers);
  const allGroups = await db.select({ id: accountGroups.id, name: accountGroups.name }).from(accountGroups);

  const accountToGroup = new Map(allMembers.map(m => [m.businessAccountId, m.groupId]));
  const groupNameMap = new Map(allGroups.map(g => [g.id, g.name]));
  const partners: { name: string; accountIds: string[]; type: "group" | "individual" }[] = [];
  const grouped = new Map<string, string[]>();
  for (const acc of allAccounts) {
    const gId = accountToGroup.get(acc.id);
    if (gId) {
      if (!grouped.has(gId)) grouped.set(gId, []);
      grouped.get(gId)!.push(acc.id);
    } else {
      partners.push({ name: acc.name || "Unnamed", accountIds: [acc.id], type: "individual" });
    }
  }
  for (const [gId, ids] of Array.from(grouped)) partners.push({ name: groupNameMap.get(gId) || "Unknown Group", accountIds: ids, type: "group" });

  const isToday = (col: string) => sql.raw(`(${col} >= '${todayIST}'::date AND ${col} < ('${todayIST}'::date + interval '1 day'))`);
  const webRank = lsqRankSql(sql`leadsquared_sync_status`);
  const deletedSent = sql`(lsq_status = 'synced' OR (lsq_status IS NULL AND synced = true))`;

  const [visitorRows, webRows, waRows, convoRows, deletedRows, websiteLsqRows] = await Promise.all([
    db.execute(sql`
      SELECT business_account_id AS a,
        SUM(CASE WHEN date >= ${mtdStartIST} THEN opened_chat_count ELSE 0 END)::int AS mtd,
        SUM(CASE WHEN date = ${todayIST} THEN opened_chat_count ELSE 0 END)::int AS today
      FROM visitor_daily_stats WHERE date >= ${mtdStartIST}
      GROUP BY business_account_id
    `),
    // Website leads, one per person (same email, else same phone); the person's best LeadSquared state decides.
    db.execute(sql`
      SELECT a,
        count(*)::int AS mtd, count(*) FILTER (WHERE r_mtd = 0)::int AS sent_mtd,
        count(r_today)::int AS today, count(*) FILTER (WHERE r_today = 0)::int AS sent_today
      FROM (
        SELECT business_account_id AS a, MIN(${webRank}) AS r_mtd, MIN(${webRank}) FILTER (WHERE ${isToday("created_at")}) AS r_today
        FROM leads
        WHERE created_at >= ${mtdStartIST}::date
          AND (COALESCE(TRIM(phone), '') <> '' OR COALESCE(TRIM(email), '') <> '')
        GROUP BY business_account_id,
          CASE WHEN TRIM(COALESCE(email, '')) != '' THEN LOWER(TRIM(email))
               WHEN TRIM(COALESCE(phone, '')) != '' THEN TRIM(phone)
               ELSE id::text END
      ) per_person GROUP BY a
    `),
    // WhatsApp leads: incoming, not a bare message, qualified when the account asks for PAN + email.
    db.execute(sql`
      SELECT wl.business_account_id AS a,
        count(*)::int AS mtd, count(*) FILTER (WHERE wl.leadsquared_sync_status = 'synced')::int AS sent_mtd,
        count(*) FILTER (WHERE ${isToday("wl.received_at")})::int AS today,
        count(*) FILTER (WHERE ${isToday("wl.received_at")} AND wl.leadsquared_sync_status = 'synced')::int AS sent_today
      FROM whatsapp_leads wl
      WHERE wl.received_at >= ${mtdStartIST}::date
        AND wl.direction = 'incoming' AND wl.status != 'message_only'
        AND NOT (wl.qualified_at IS NULL AND EXISTS (
          SELECT 1 FROM whatsapp_settings ws WHERE ws.business_account_id = wl.business_account_id AND ws.require_pan_email_for_lead = 'true'))
      GROUP BY 1
    `),
    db.execute(sql`
      SELECT business_account_id AS a,
        COUNT(*)::int AS mtd, COUNT(*) FILTER (WHERE ${isToday("created_at")})::int AS today
      FROM conversations WHERE created_at >= ${mtdStartIST}::date
      GROUP BY business_account_id
    `),
    // Removed by auto-delete: counted on the day they came in, with the LeadSquared state they had.
    db.execute(sql`
      SELECT business_account_id AS a, record_type AS t,
        count(DISTINCT record_id)::int AS mtd,
        count(DISTINCT record_id) FILTER (WHERE ${deletedSent})::int AS sent_mtd,
        count(DISTINCT record_id) FILTER (WHERE ${isToday("captured_at")})::int AS today,
        count(DISTINCT record_id) FILTER (WHERE ${isToday("captured_at")} AND ${deletedSent})::int AS sent_today
      FROM data_purge_log
      WHERE count_in_analytics = true AND captured_at >= ${mtdStartIST}::date
        AND record_type IN ('lead', 'whatsapp_lead', 'conversation')
      GROUP BY 1, 2
    `),
    db.select({ id: widgetSettings.businessAccountId }).from(widgetSettings).where(eq(widgetSettings.leadsquaredEnabled, "true")),
  ]);

  const deleted = (t: string) => (deletedRows.rows as any[]).filter(r => r.t === t);
  const visitors = mapOf(visitorRows.rows as any[]);
  const chats = mapOf(convoRows.rows as any[]);
  for (const [a, v] of Array.from(mapOf(deleted("conversation")))) bump(chats, a, v);

  const channel = (live: any[], gone: any[]) => {
    const leads = mapOf(live), sent = mapOf(live, "sent_mtd", "sent_today");
    for (const [a, v] of Array.from(mapOf(gone))) bump(leads, a, v);
    for (const [a, v] of Array.from(mapOf(gone, "sent_mtd", "sent_today"))) bump(sent, a, v);
    return { leads, sent };
  };
  const web = channel(webRows.rows as any[], deleted("lead"));
  const wa = channel(waRows.rows as any[], deleted("whatsapp_lead"));

  // LeadSquared on the channel (or something was sent to it this month).
  const websiteLsq = new Set(websiteLsqRows.map(r => r.id));
  const whatsappLsq = new Set<string>();
  const { whatsappLsqConfigured } = await import("./whatsappLeadLsqSync");
  for (const a of Array.from(wa.leads.keys())) {
    if ((wa.sent.get(a)?.mtd ?? 0) > 0 || await whatsappLsqConfigured(a).catch(() => false)) whatsappLsq.add(a);
  }
  for (const [a, s] of Array.from(web.sent)) if (s.mtd > 0) websiteLsq.add(a);

  const fill = (out: MisChannel, src: { leads: PerAccount; sent: PerAccount }, lsqOn: Set<string>, id: string) => {
    const l = src.leads.get(id) ?? zero();
    add(out.leads, l);
    add(out.sent, src.sent.get(id) ?? zero());
    if (lsqOn.has(id)) { out.lsqAccounts++; add(out.leadsOnLsq, l); }
  };

  const rows = partners.map(p => {
    const row: MisRow = {
      name: p.name, type: p.type, accountCount: p.accountIds.length,
      visitors: zero(), leads: zero(), conversations: zero(), conversionRate: zero(),
      website: emptyChannel(), whatsapp: emptyChannel(),
    };
    for (const id of p.accountIds) {
      add(row.visitors, visitors.get(id) ?? zero());
      add(row.conversations, chats.get(id) ?? zero());
      fill(row.website, web, websiteLsq, id);
      fill(row.whatsapp, wa, whatsappLsq, id);
    }
    row.leads = { ...row.website.leads };
    row.conversionRate = {
      mtd: row.visitors.mtd > 0 ? Number(((row.leads.mtd / row.visitors.mtd) * 100).toFixed(2)) : 0,
      today: row.visitors.today > 0 ? Number(((row.leads.today / row.visitors.today) * 100).toFixed(2)) : 0,
    };
    return row;
  });

  return rows
    .filter(r => r.visitors.mtd > 0 || r.leads.mtd > 0 || r.conversations.mtd > 0 || r.whatsapp.leads.mtd > 0)
    .sort((a, b) => b.visitors.mtd - a.visitors.mtd);
}

/** Every row added up (the Total line). */
export function misTotals(rows: MisRow[]): Omit<MisRow, "name" | "type" | "accountCount"> {
  const t = { visitors: zero(), leads: zero(), conversations: zero(), conversionRate: zero(), website: emptyChannel(), whatsapp: emptyChannel() };
  for (const r of rows) {
    add(t.visitors, r.visitors); add(t.leads, r.leads); add(t.conversations, r.conversations);
    for (const ch of ["website", "whatsapp"] as const) {
      add(t[ch].leads, r[ch].leads); add(t[ch].sent, r[ch].sent); add(t[ch].leadsOnLsq, r[ch].leadsOnLsq);
      t[ch].lsqAccounts += r[ch].lsqAccounts;
    }
  }
  t.conversionRate = {
    mtd: t.visitors.mtd > 0 ? Number(((t.leads.mtd / t.visitors.mtd) * 100).toFixed(2)) : 0,
    today: t.visitors.today > 0 ? Number(((t.leads.today / t.visitors.today) * 100).toFixed(2)) : 0,
  };
  return t;
}

/** "2 (20%)" this month, or "No LSQ" when no account of the row sends this channel to LeadSquared. */
export function misSentText(ch: MisChannel): string {
  return ch.lsqAccounts === 0 ? "No LSQ" : `${ch.sent.mtd.toLocaleString("en-IN")} (${percentOf(ch.sent.mtd, ch.leadsOnLsq.mtd)})`;
}
