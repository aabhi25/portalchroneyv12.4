/**
 * Super admin → Account groups → "Unsynced leads": every website and WhatsApp lead of the group's
 * accounts that is not in LeadSquared yet, with the full mobile number and email (this list is for
 * super admins only, so "Hide contact details from view" does not apply) and the course the person
 * is interested in.
 *
 * "Not in LeadSquared" = any LeadSquared status except 'synced' (never sent, failed, sending,
 * waiting for a journey step, mobile looks wrong, not qualified), plus every lead of an account
 * that has no LeadSquared connection at all.
 *
 * Only people not in LeadSquared at all: a lead is left out when it has no mobile (email only), or
 * when another lead of any account of the group with the same mobile (last 10 digits, website or
 * WhatsApp) is synced. One row per mobile: the newest lead, with the person's other unsynced
 * enquiries listed on it.
 *
 * Course: read by AI from the person's whole history (website chat, WhatsApp, calls, the answers
 * they gave) — the "course" of the lead story (leadTimelineService, cached in lead_stories). The
 * list gives the cached one; the page asks for the rows it shows (ensureCourses), which writes the
 * story only when there is none yet or the chat moved on. Until then: the answer to a journey
 * question about the course (website) or a WhatsApp lead detail like that, else the chat's topics.
 */
import { and, asc, desc, eq, gte, inArray, lt, or, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import { storage } from "../storage";
import { accountGroupMembers, journeyResponses, journeySteps, leadConversations, leadStories, leads, messages, whatsappLeadFields, whatsappLeads } from "@shared/schema";
import { leadHasContact } from "../lib/leadContact";
import { key10 } from "./unifiedLeadsService";
import type { LeadScoreView } from "@shared/leadTimeline";

import type { UnsyncedReason } from "@shared/unsyncedLeadsExport";
export type { UnsyncedReason };

export interface UnsyncedLeadRow {
  id: string;
  channel: "website" | "whatsapp";
  businessAccountId: string;
  accountName: string;
  name: string | null;
  phone: string | null;
  /** WhatsApp number the person wrote from, when it differs from the mobile they gave. */
  whatsapp: string | null;
  email: string | null;
  course: string | null;
  /** The course came from the AI lead story (else from the answers / not known yet). */
  courseByAi: boolean;
  /** The AI story is up to date with the current rule (course, what they told us, call step). */
  storyReady: boolean;
  /** Hot / warm / cold score (leadScoringService) as stored; the page refreshes the rows it shows. */
  score: LeadScoreView | null;
  /** Chat topics, shown when no course answer was found. */
  topics: string[];
  createdAt: string | null;
  reason: UnsyncedReason;
  error: string | null;
  /** The same person's other unsynced leads (same mobile), newest first; this row is the newest. */
  otherEnquiries: { id: string; channel: "website" | "whatsapp"; businessAccountId: string; accountName: string; createdAt: string | null }[];
}

export interface UnsyncedLeadsResult {
  rows: UnsyncedLeadRow[];
  total: number;
  /** More leads matched than MAX_ROWS; the newest MAX_ROWS are returned. */
  truncated: boolean;
  accounts: { businessAccountId: string; name: string; crmReady: boolean; count: number }[];
}

const MAX_ROWS = 3000;

/** Questions / fields that hold the course a person is interested in. */
export const COURSE_HINT = /course|program|programme|speciali[sz]ation|specialisation|degree|stream|branch/i;

function reasonFor(status: string | null | undefined): UnsyncedReason {
  switch (status) {
    case "failed":
    case "permanently_failed":
    case "needs_attention":
      return "failed";
    case "pending":
      return "sending";
    case "waiting_journey":
      return "waiting_journey";
    case "invalid_phone":
      return "invalid_phone";
    case "disqualified":
      return "not_qualified";
    default:
      return "not_sent";
  }
}

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);
const unique = (values: string[]) => Array.from(new Set(values.map(v => v.trim()).filter(Boolean)));
const digits = (v: string | null | undefined) => String(v || "").replace(/\D/g, "");

/** Course answers from the website journey, per conversation (oldest first, so the list reads in order). */
async function websiteCourses(conversationIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!conversationIds.length) return out;
  const found = new Map<string, string[]>();
  for (let i = 0; i < conversationIds.length; i += 500) {
    const rows = await db.select({
      conversationId: journeyResponses.conversationId,
      response: journeyResponses.response,
      key: journeySteps.crmFieldKey,
      question: journeySteps.questionText,
    }).from(journeyResponses)
      .innerJoin(journeySteps, eq(journeyResponses.stepId, journeySteps.id))
      .where(inArray(journeyResponses.conversationId, conversationIds.slice(i, i + 500)))
      .orderBy(asc(journeyResponses.createdAt));
    for (const r of rows) {
      if (!r.response?.trim() || !(COURSE_HINT.test(r.key || "") || COURSE_HINT.test(r.question || ""))) continue;
      const list = found.get(r.conversationId) || [];
      list.push(r.response);
      found.set(r.conversationId, list);
    }
  }
  found.forEach((values, id) => out.set(id, unique(values).join(" · ")));
  return out;
}

/** Course from a WhatsApp lead's details: keys or field labels that look like a course. */
function whatsappCourse(extracted: unknown, courseKeys: Set<string>): string | null {
  if (!extracted || typeof extracted !== "object") return null;
  const values: string[] = [];
  for (const [k, v] of Object.entries(extracted as Record<string, unknown>)) {
    if (v === null || v === undefined || typeof v === "object") continue;
    if (COURSE_HINT.test(k) || courseKeys.has(k)) values.push(String(v));
  }
  return unique(values).join(" · ") || null;
}

/** The stored score columns as the page shows them (null until the lead was scored). */
function scoreView(r: { score: number | null; temperature: string | null; fit: string | null; reasons: unknown }): LeadScoreView | null {
  if (r.score == null || (r.temperature !== "hot" && r.temperature !== "warm" && r.temperature !== "cold")) return null;
  const reasons = (r.reasons && typeof r.reasons === "object" ? r.reasons : {}) as Partial<LeadScoreView["reasons"]>;
  return {
    score: r.score,
    temperature: r.temperature,
    fit: r.fit === "good" || r.fit === "partial" ? r.fit : "unknown",
    reasons: { up: reasons.up ?? [], down: reasons.down ?? [], fit: reasons.fit ?? [] },
  };
}

const pickText = (data: Record<string, unknown>, ...keys: string[]) =>
  keys.map(k => data[k]).find(v => typeof v === "string" && v.trim()) as string | undefined;

export async function listGroupUnsyncedLeads(groupId: string, from: Date | null, to: Date | null): Promise<UnsyncedLeadsResult> {
  const members = await storage.getGroupMembers(groupId);
  const { isLeadSquaredConfigured } = await import("./crmLeadSync");
  const { whatsappLsqConnection } = await import("./whatsappLeadLsqSync");
  const { isQualificationRequired } = await import("./leadQualificationService");

  const rows: UnsyncedLeadRow[] = [];
  const accounts: UnsyncedLeadsResult["accounts"] = [];

  for (const member of members) {
    const accountId = member.businessAccountId;
    const accountName = member.businessAccount?.name || accountId;
    const settings = await storage.getWidgetSettings(accountId);
    const websiteCrm = isLeadSquaredConfigured(settings as any);
    const whatsappCrm = isLeadSquaredConfigured(whatsappLsqConnection(settings) as any);

    // ── Website leads ─────────────────────────────────────────────────────────
    const web = await db.select({
      id: leads.id, name: leads.name, phone: leads.phone, email: leads.email, createdAt: leads.createdAt,
      conversationId: leads.conversationId, topics: leads.topicsOfInterest,
      status: leads.leadsquaredSyncStatus, error: leads.leadsquaredSyncError,
      score: leads.engagementScore, temperature: leads.leadTemperature, fit: leads.leadFit, reasons: leads.scoreReasons,
    }).from(leads).where(and(
      eq(leads.businessAccountId, accountId),
      leadHasContact,
      or(isNull(leads.leadsquaredSyncStatus), sql`${leads.leadsquaredSyncStatus} <> 'synced'`),
      ...(from ? [gte(leads.createdAt, from)] : []),
      ...(to ? [lt(leads.createdAt, to)] : []),
    )).orderBy(desc(leads.createdAt)).limit(MAX_ROWS + 1);

    const courses = await websiteCourses(unique(web.map(l => l.conversationId || "")));
    for (const l of web) {
      rows.push({
        id: l.id,
        channel: "website",
        businessAccountId: accountId,
        accountName,
        name: l.name || null,
        phone: l.phone || null,
        whatsapp: null,
        email: l.email || null,
        course: (l.conversationId && courses.get(l.conversationId)) || null,
        courseByAi: false,
        storyReady: false,
        score: scoreView(l),
        topics: Array.isArray(l.topics) ? l.topics.filter(t => typeof t === "string" && !/^via\b/i.test(t)) : [],
        createdAt: iso(l.createdAt),
        reason: websiteCrm ? reasonFor(l.status) : "no_crm",
        error: websiteCrm ? l.error || null : null,
        otherEnquiries: [],
      });
    }

    // ── WhatsApp leads (only when WhatsApp is on for the account) ─────────────
    if (member.businessAccount?.whatsappEnabled === "true") {
      const draftsOut = await isQualificationRequired(accountId);
      const wa = await db.select({
        id: whatsappLeads.id, name: whatsappLeads.customerName, senderName: whatsappLeads.senderName,
        phone: whatsappLeads.customerPhone, senderPhone: whatsappLeads.senderPhone, email: whatsappLeads.customerEmail,
        extracted: whatsappLeads.extractedData, receivedAt: whatsappLeads.receivedAt,
        status: whatsappLeads.leadsquaredSyncStatus, error: whatsappLeads.leadsquaredSyncError,
        score: whatsappLeads.engagementScore, temperature: whatsappLeads.leadTemperature, fit: whatsappLeads.leadFit, reasons: whatsappLeads.scoreReasons,
      }).from(whatsappLeads).where(and(
        eq(whatsappLeads.businessAccountId, accountId),
        sql`${whatsappLeads.status} <> 'message_only'`,
        or(isNull(whatsappLeads.leadsquaredSyncStatus), sql`${whatsappLeads.leadsquaredSyncStatus} <> 'synced'`),
        ...(from ? [gte(whatsappLeads.receivedAt, from)] : []),
        ...(to ? [lt(whatsappLeads.receivedAt, to)] : []),
        ...(draftsOut ? [sql`${whatsappLeads.qualifiedAt} IS NOT NULL`] : []),
      )).orderBy(desc(whatsappLeads.receivedAt)).limit(MAX_ROWS + 1);

      const fields = wa.length
        ? await db.select({ key: whatsappLeadFields.fieldKey, label: whatsappLeadFields.fieldLabel }).from(whatsappLeadFields)
          .where(eq(whatsappLeadFields.businessAccountId, accountId))
        : [];
      const courseKeys = new Set(fields.filter(f => COURSE_HINT.test(f.label || "")).map(f => f.key));

      for (const l of wa) {
        const data = (l.extracted && typeof l.extracted === "object" ? l.extracted : {}) as Record<string, unknown>;
        const phone = l.phone || pickText(data, "phone", "customer_phone", "mobile") || l.senderPhone || null;
        const sameNumber = digits(phone).slice(-10) === digits(l.senderPhone).slice(-10);
        rows.push({
          id: l.id,
          channel: "whatsapp",
          businessAccountId: accountId,
          accountName,
          name: l.name || pickText(data, "name", "customer_name", "full_name") || l.senderName || null,
          phone,
          whatsapp: l.senderPhone && !sameNumber ? l.senderPhone : null,
          email: l.email || pickText(data, "email", "customer_email") || null,
          course: whatsappCourse(data, courseKeys),
          courseByAi: false,
          storyReady: false,
          score: scoreView(l),
          topics: [],
          createdAt: iso(l.receivedAt),
          reason: whatsappCrm ? reasonFor(l.status) : "no_crm",
          error: whatsappCrm ? l.error || null : null,
          otherEnquiries: [],
        });
      }
    }

    accounts.push({ businessAccountId: accountId, name: accountName, crmReady: websiteCrm || whatsappCrm, count: 0 });
  }

  rows.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  const people = await onePerPerson(rows, members.map(m => m.businessAccountId));
  for (const a of accounts) a.count = people.filter(r => r.businessAccountId === a.businessAccountId).length;
  const shown = people.slice(0, MAX_ROWS);
  await applyStoryCourses(shown);
  return { rows: shown, total: people.length, truncated: people.length > MAX_ROWS, accounts };
}

/** Last 10 digits of a lead's mobile numbers (the one they gave, the WhatsApp one); short ones are not mobiles. */
function mobileKeys(r: UnsyncedLeadRow): string[] {
  return unique([r.phone, r.whatsapp].map(v => digits(v)).filter(d => d.length >= 8).map(d => d.slice(-10)));
}

/** Mobiles (last 10 digits) that some lead of these accounts already has in LeadSquared. */
async function syncedMobiles(accountIds: string[], keys: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!accountIds.length || !keys.length) return out;
  for (let i = 0; i < keys.length; i += 1000) {
    const part = keys.slice(i, i + 1000);
    const list = sql.join(part.map(k => sql`${k}`), sql`, `);
    const web = await db.select({ key: sql<string>`${key10(sql`${leads.phone}`)}` }).from(leads).where(and(
      inArray(leads.businessAccountId, accountIds),
      eq(leads.leadsquaredSyncStatus, "synced"),
      sql`${key10(sql`${leads.phone}`)} IN (${list})`,
    ));
    web.forEach(r => out.add(r.key));
    const wa = await db.select({
      customer: sql<string>`${key10(sql`${whatsappLeads.customerPhone}`)}`,
      sender: sql<string>`${key10(sql`${whatsappLeads.senderPhone}`)}`,
    }).from(whatsappLeads).where(and(
      inArray(whatsappLeads.businessAccountId, accountIds),
      eq(whatsappLeads.leadsquaredSyncStatus, "synced"),
      or(sql`${key10(sql`${whatsappLeads.customerPhone}`)} IN (${list})`, sql`${key10(sql`${whatsappLeads.senderPhone}`)} IN (${list})`),
    ));
    wa.forEach(r => { out.add(r.customer); out.add(r.sender); });
  }
  return out;
}

/**
 * Leaves out leads with no mobile and people already in LeadSquared (another lead with that mobile
 * is synced), then keeps one row per mobile: the newest (rows come newest first), the rest listed on it.
 */
async function onePerPerson(rows: UnsyncedLeadRow[], accountIds: string[]): Promise<UnsyncedLeadRow[]> {
  const withMobile = rows.map(r => ({ r, keys: mobileKeys(r) })).filter(x => x.keys.length);
  const synced = await syncedMobiles(accountIds, unique(withMobile.flatMap(x => x.keys)));
  const byKey = new Map<string, UnsyncedLeadRow>();
  const out: UnsyncedLeadRow[] = [];
  for (const { r, keys } of withMobile) {
    if (keys.some(k => synced.has(k))) continue;
    const first = keys.map(k => byKey.get(k)).find(Boolean);
    if (first) {
      first.otherEnquiries.push({ id: r.id, channel: r.channel, businessAccountId: r.businessAccountId, accountName: r.accountName, createdAt: r.createdAt });
      keys.forEach(k => { if (!byKey.has(k)) byKey.set(k, first); });
      continue;
    }
    keys.forEach(k => byKey.set(k, r));
    out.push(r);
  }
  return out;
}

/** Courses the AI lead story already found, and whether the story is up to date (one query per 500 rows). */
async function applyStoryCourses(rows: UnsyncedLeadRow[]): Promise<void> {
  const { STORY_RULE } = await import("./leadTimelineService");
  for (let i = 0; i < rows.length; i += 500) {
    const part = rows.slice(i, i + 500);
    const stories = await db.select({
      accountId: leadStories.businessAccountId, key: leadStories.leadKey,
      course: sql<string | null>`${leadStories.story}->>'course'`, rule: sql<string | null>`${leadStories.story}->>'storyRule'`,
    })
      .from(leadStories)
      .where(inArray(leadStories.leadKey, part.map(r => `${r.channel}:${r.id}`)));
    const byKey = new Map(stories.map(s => [`${s.accountId}|${s.key}`, s]));
    for (const r of part) {
      const found = byKey.get(`${r.businessAccountId}|${r.channel}:${r.id}`);
      r.storyReady = Number(found?.rule ?? 0) >= STORY_RULE;
      const course = found?.course;
      if (course?.trim()) {
        r.course = course.trim();
        r.courseByAi = true;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// One lead: belongs to the group? Its course by AI, and its chat for the pop-up.
// ---------------------------------------------------------------------------

export type LeadRef = { channel: "website" | "whatsapp"; id: string };

/** The lead's account, when the lead belongs to one of the group's accounts. */
export async function groupLeadAccount(groupId: string, ref: LeadRef): Promise<string | null> {
  const [row] = ref.channel === "website"
    ? await db.select({ accountId: leads.businessAccountId }).from(leads).where(eq(leads.id, ref.id)).limit(1)
    : await db.select({ accountId: whatsappLeads.businessAccountId }).from(whatsappLeads).where(eq(whatsappLeads.id, ref.id)).limit(1);
  if (!row) return null;
  const [member] = await db.select({ id: accountGroupMembers.id }).from(accountGroupMembers)
    .where(and(eq(accountGroupMembers.groupId, groupId), eq(accountGroupMembers.businessAccountId, row.accountId))).limit(1);
  return member ? row.accountId : null;
}

export interface CourseResult extends LeadRef { course: string | null; score: LeadScoreView | null; status: "ready" | "no_key" | "nothing" | "not_found" }

/**
 * Writes the AI lead story where it is missing or out of date (a few at a time), then scores the lead
 * again (the course it found counts), and returns course + score.
 */
export async function ensureCourses(groupId: string, refs: LeadRef[]): Promise<CourseResult[]> {
  const { ensureLeadStory } = await import("./leadTimelineService");
  const { rescoreWebsiteLeads, rescoreWhatsappLeads } = await import("./leadScoringService");
  const rescore = async (accountId: string, ref: LeadRef): Promise<LeadScoreView | null> => {
    try {
      const map = ref.channel === "website" ? await rescoreWebsiteLeads(accountId, [ref.id]) : await rescoreWhatsappLeads(accountId, [ref.id]);
      return (map.get(ref.id) as LeadScoreView | undefined) ?? null;
    } catch (err: any) {
      console.warn("[Unsynced leads] score failed:", err?.message);
      return null;
    }
  };
  const out: CourseResult[] = [];
  const queue = [...refs];
  const worker = async () => {
    for (let ref = queue.shift(); ref; ref = queue.shift()) {
      try {
        const accountId = await groupLeadAccount(groupId, ref);
        if (!accountId) { out.push({ ...ref, course: null, score: null, status: "not_found" }); continue; }
        let course: string | null = null;
        let status: CourseResult["status"] = "no_key";
        try {
          const res = await ensureLeadStory(accountId, ref);
          course = res.story?.course?.trim() || null;
          status = res.status;
        } catch (err: any) {
          console.warn("[Unsynced leads] course failed:", err?.message);
        }
        out.push({ ...ref, course, score: await rescore(accountId, ref), status });
      } catch (err: any) {
        console.warn("[Unsynced leads] lead failed:", err?.message);
        out.push({ ...ref, course: null, score: null, status: "no_key" });
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return out;
}

export interface ChatMessage { from: "lead" | "business"; text: string; at: string | null }
export interface LeadChat {
  name: string | null;
  phone: string | null;
  email: string | null;
  channel: "website" | "whatsapp";
  story: { summary: string | null; course: string | null; nextStep: string | null } | null;
  messages: ChatMessage[];
  /** Older messages were left out (MAX_CHAT newest are shown). */
  more: boolean;
}

const MAX_CHAT = 400;

/** The whole chat of a lead (website: its chats; WhatsApp: everything with that number), oldest first. */
export async function leadChat(accountId: string, ref: LeadRef): Promise<LeadChat | null> {
  const { readableChatText } = await import("./whatsappInteractiveText");
  let base: Omit<LeadChat, "story" | "messages" | "more">;
  let list: ChatMessage[] = [];
  let more = false;
  if (ref.channel === "website") {
    const [lead] = await db.select().from(leads).where(and(eq(leads.businessAccountId, accountId), eq(leads.id, ref.id))).limit(1);
    if (!lead) return null;
    base = { name: lead.name, phone: lead.phone, email: lead.email, channel: "website" };
    const linked = await db.select({ id: leadConversations.conversationId }).from(leadConversations)
      .where(and(eq(leadConversations.businessAccountId, accountId), eq(leadConversations.leadId, lead.id)));
    const convIds = unique([lead.conversationId || "", ...linked.map(l => l.id)]);
    if (convIds.length) {
      const rows = await db.select({ role: messages.role, content: messages.content, at: messages.createdAt }).from(messages)
        .where(inArray(messages.conversationId, convIds)).orderBy(desc(messages.createdAt)).limit(MAX_CHAT + 1);
      more = rows.length > MAX_CHAT;
      list = rows.slice(0, MAX_CHAT).reverse()
        .filter(m => (m.role === "user" || m.role === "assistant") && m.content?.trim())
        .map(m => ({ from: m.role === "user" ? "lead" : "business", text: m.content, at: iso(m.at) }));
    }
  } else {
    const [lead] = await db.select().from(whatsappLeads).where(and(eq(whatsappLeads.businessAccountId, accountId), eq(whatsappLeads.id, ref.id))).limit(1);
    if (!lead) return null;
    const data = (lead.extractedData && typeof lead.extractedData === "object" ? lead.extractedData : {}) as Record<string, unknown>;
    base = {
      name: lead.customerName || pickText(data, "name", "customer_name", "full_name") || lead.senderName,
      phone: lead.customerPhone || lead.senderPhone,
      email: lead.customerEmail || pickText(data, "email", "customer_email") || null,
      channel: "whatsapp",
    };
    const key = digits(lead.senderPhone).slice(-10);
    if (key.length >= 8) {
      const rows = await db.select({ raw: whatsappLeads.rawMessage, direction: whatsappLeads.direction, at: whatsappLeads.receivedAt }).from(whatsappLeads)
        .where(and(eq(whatsappLeads.businessAccountId, accountId), sql`${key10(sql`${whatsappLeads.senderPhone}`)} = ${key}`))
        .orderBy(desc(whatsappLeads.receivedAt)).limit(MAX_CHAT + 1);
      more = rows.length > MAX_CHAT;
      list = rows.slice(0, MAX_CHAT).reverse()
        .map(m => ({ from: (m.direction === "outgoing" ? "business" : "lead") as ChatMessage["from"], text: readableChatText(m.raw, new Map()) || "", at: iso(m.at) }))
        .filter(m => m.text.trim());
    }
  }
  const [story] = await db.select({ story: leadStories.story }).from(leadStories)
    .where(and(eq(leadStories.businessAccountId, accountId), eq(leadStories.leadKey, `${ref.channel}:${ref.id}`))).limit(1);
  const s = story?.story as Record<string, any> | undefined;
  return {
    ...base,
    story: s ? { summary: s.summary ?? null, course: s.course ?? null, nextStep: s.nextStep ?? null } : null,
    messages: list,
    more,
  };
}
