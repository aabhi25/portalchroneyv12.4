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
 * Course: the person's answer to a journey question about the course / programme / specialisation
 * (website), or the WhatsApp lead details with such a key or label. When there is none, the chat's
 * topics are given instead (website).
 */
import { and, asc, desc, eq, gte, inArray, lt, or, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import { storage } from "../storage";
import { journeyResponses, journeySteps, leads, whatsappLeadFields, whatsappLeads } from "@shared/schema";
import { leadHasContact } from "../lib/leadContact";

export type UnsyncedReason = "not_sent" | "failed" | "sending" | "waiting_journey" | "invalid_phone" | "not_qualified" | "no_crm";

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
  /** Chat topics, shown when no course answer was found. */
  topics: string[];
  createdAt: string | null;
  reason: UnsyncedReason;
  error: string | null;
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
    let count = 0;

    // ── Website leads ─────────────────────────────────────────────────────────
    const web = await db.select({
      id: leads.id, name: leads.name, phone: leads.phone, email: leads.email, createdAt: leads.createdAt,
      conversationId: leads.conversationId, topics: leads.topicsOfInterest,
      status: leads.leadsquaredSyncStatus, error: leads.leadsquaredSyncError,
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
        topics: Array.isArray(l.topics) ? l.topics.filter(t => typeof t === "string" && !/^via\b/i.test(t)) : [],
        createdAt: iso(l.createdAt),
        reason: websiteCrm ? reasonFor(l.status) : "no_crm",
        error: websiteCrm ? l.error || null : null,
      });
      count++;
    }

    // ── WhatsApp leads (only when WhatsApp is on for the account) ─────────────
    if (member.businessAccount?.whatsappEnabled === "true") {
      const draftsOut = await isQualificationRequired(accountId);
      const wa = await db.select({
        id: whatsappLeads.id, name: whatsappLeads.customerName, senderName: whatsappLeads.senderName,
        phone: whatsappLeads.customerPhone, senderPhone: whatsappLeads.senderPhone, email: whatsappLeads.customerEmail,
        extracted: whatsappLeads.extractedData, receivedAt: whatsappLeads.receivedAt,
        status: whatsappLeads.leadsquaredSyncStatus, error: whatsappLeads.leadsquaredSyncError,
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
          topics: [],
          createdAt: iso(l.receivedAt),
          reason: whatsappCrm ? reasonFor(l.status) : "no_crm",
          error: whatsappCrm ? l.error || null : null,
        });
        count++;
      }
    }

    accounts.push({ businessAccountId: accountId, name: accountName, crmReady: websiteCrm || whatsappCrm, count });
  }

  rows.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  return { rows: rows.slice(0, MAX_ROWS), total: rows.length, truncated: rows.length > MAX_ROWS, accounts };
}
