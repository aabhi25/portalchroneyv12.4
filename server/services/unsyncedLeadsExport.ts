/**
 * Super admin → account group → Unsynced leads → Download: a PDF or Excel (CSV) file of the leads the
 * page picked (its filters, order and top N), with the columns chosen in the pop-up. Full contact
 * details, like the page. The page reads missing courses first (POST …/unsynced-leads/courses).
 */
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db";
import { accountGroups, leadStories } from "@shared/schema";
import {
  EXPORT_COLUMN_LABEL, EXPORT_MAX_LEADS, UNSYNCED_REASON_LABEL,
  type ExportColumn, type UnsyncedExportRequest,
} from "@shared/unsyncedLeadsExport";
import { listGroupUnsyncedLeads, type UnsyncedLeadRow } from "./groupUnsyncedLeads";

interface StoryBits { summary: string | null; nextStep: string | null; given: string[]; asked: string[] }

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()) : []);

/** The call brief: what they told us, what they asked, then what to do on the call. */
function callBrief(story: StoryBits | undefined): string {
  if (!story) return "";
  return [
    story.given.length ? `Gave: ${story.given.join("; ")}` : null,
    story.asked.length ? `Asked: ${story.asked.join("; ")}` : null,
    story.nextStep ? `On the call: ${story.nextStep}` : null,
  ].filter(Boolean).join("\n");
}

const TEMPERATURE: Record<string, string> = { hot: "Hot", warm: "Warm", cold: "Cold" };

function when(v: string | null): string {
  if (!v) return "";
  return new Date(v).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function cell(col: ExportColumn, r: UnsyncedLeadRow, story: StoryBits | undefined): string {
  switch (col) {
    case "name": return r.name || "";
    case "mobile": return r.phone || "";
    case "whatsapp": return r.whatsapp || (r.channel === "whatsapp" ? r.phone || "" : "");
    case "email": return r.email || "";
    case "course": return r.course || "";
    case "score": return r.score ? String(r.score.score) : "";
    case "temperature": return r.score ? TEMPERATURE[r.score.temperature] || "" : "";
    case "why": return r.score ? [...r.score.reasons.up.map(x => `+ ${x}`), ...r.score.reasons.down.map(x => `- ${x}`)].join("\n") : "";
    case "summary": return story?.summary || "";
    case "nextStep": return callBrief(story);
    case "account": return r.accountName;
    case "channel": return r.channel === "whatsapp" ? "WhatsApp" : "Website";
    case "date": return when(r.createdAt);
    case "status": return UNSYNCED_REASON_LABEL[r.reason];
    case "error": return r.error || "";
    case "topics": return r.topics.join(", ");
  }
}

/** The PDF's built-in font only has Western letters: common signs are swapped, other scripts dropped. */
export function pdfText(v: string): string {
  const swapped = v
    .replace(/[–—−]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/·/g, ",")
    .replace(/₹/g, "Rs ")
    .replace(/▲/g, "+")
    .replace(/▼/g, "-");
  // eslint-disable-next-line no-control-regex
  const kept = swapped.replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ]/g, "").replace(/[ \t]{2,}/g, " ").trim();
  return kept || (v.trim() ? "(not in English letters)" : "");
}

function csvFile(columns: ExportColumn[], rows: UnsyncedLeadRow[], stories: Map<string, StoryBits>): Buffer {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [
    columns.map(c => esc(EXPORT_COLUMN_LABEL[c])).join(","),
    ...rows.map(r => columns.map(c => esc(cell(c, r, stories.get(`${r.channel}:${r.id}`)).replace(/\n/g, " · "))).join(",")),
  ];
  return Buffer.from("﻿" + lines.join("\n"), "utf8");
}

/** Wider columns for long text, narrow ones for numbers and badges (relative weights). */
const WEIGHT: Record<ExportColumn, number> = {
  name: 1.3, mobile: 1.1, whatsapp: 1.1, email: 1.6, course: 1.5, score: 0.7, temperature: 0.85, why: 2, summary: 3,
  nextStep: 2.6, account: 1.2, channel: 0.8, date: 1.1, status: 1.1, error: 1.6, topics: 1.4,
};

function pdfFile(columns: ExportColumn[], rows: UnsyncedLeadRow[], stories: Map<string, StoryBits>): Buffer {
  const doc = new jsPDF({ orientation: "landscape" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const usable = pageWidth - 20;

  const total = columns.reduce((n, c) => n + WEIGHT[c], 0);
  const columnStyles: Record<number, { cellWidth: number }> = {};
  columns.forEach((c, i) => { columnStyles[i] = { cellWidth: (usable * WEIGHT[c]) / total }; });

  autoTable(doc, {
    // No title or heading lines: the table starts at the top of the first page.
    startY: 10,
    margin: { top: 10, left: 10, right: 10, bottom: 14 },
    head: [columns.map(c => EXPORT_COLUMN_LABEL[c])],
    body: rows.map(r => columns.map(c => pdfText(cell(c, r, stories.get(`${r.channel}:${r.id}`))) || "-")),
    headStyles: { fillColor: [88, 28, 135], fontSize: 8 },
    bodyStyles: { fontSize: columns.length > 9 ? 6.5 : 7.5, overflow: "linebreak", valign: "top" },
    alternateRowStyles: { fillColor: [248, 245, 255] },
    columnStyles,
    rowPageBreak: "avoid",
    didDrawPage: () => {
      const page = doc.getNumberOfPages();
      doc.setFontSize(7.5);
      doc.setTextColor(140);
      doc.text("Contains personal details - handle with care.", 10, pageHeight - 6);
      doc.text(`Page ${page}`, pageWidth - 10, pageHeight - 6, { align: "right" });
    },
  });
  return Buffer.from(doc.output("arraybuffer") as ArrayBuffer);
}

/** Day as 05-12-2026 in India time. */
function indiaDay(d: Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric" })
    .formatToParts(d).map(x => [x.type, x.value]));
  return `${p.day}-${p.month}-${p.year}`;
}

/**
 * "05-12-2026_to_11-12-2026" for the file name: the page's date range (its end is the start of the
 * next day, so one millisecond earlier is the last day); for all time, the oldest and newest lead.
 */
export function fileDates(from: string | null, to: string | null, rows: { createdAt: string | null }[]): string {
  const valid = (v: string | null) => (v && !Number.isNaN(new Date(v).getTime()) ? new Date(v) : null);
  const times = rows.map(r => valid(r.createdAt)).filter((d): d is Date => !!d).map(d => d.getTime());
  const start = valid(from) ?? (times.length ? new Date(Math.min(...times)) : new Date());
  const endExclusive = valid(to);
  const end = endExclusive ? new Date(endExclusive.getTime() - 1) : (times.length ? new Date(Math.max(...times)) : new Date());
  return `${indiaDay(start)}_to_${indiaDay(end)}`;
}

export async function buildUnsyncedLeadsFile(groupId: string, req: UnsyncedExportRequest): Promise<{ file: Buffer; contentType: string; fileName: string } | null> {
  const [group] = await db.select({ name: accountGroups.name }).from(accountGroups).where(eq(accountGroups.id, groupId)).limit(1);
  if (!group) return null;
  const parse = (v: string | null) => {
    if (!v) return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  // The same rows the page has (only the group's accounts), in the page's order.
  const { rows } = await listGroupUnsyncedLeads(groupId, parse(req.from), parse(req.to));
  const byKey = new Map(rows.map(r => [`${r.channel}:${r.id}`, r]));
  const picked = req.leads.slice(0, EXPORT_MAX_LEADS).map(l => byKey.get(`${l.channel}:${l.id}`)).filter((r): r is UnsyncedLeadRow => !!r);

  const stories = new Map<string, StoryBits>();
  if (req.columns.some(c => c === "summary" || c === "nextStep") && picked.length) {
    for (let i = 0; i < picked.length; i += 500) {
      const part = picked.slice(i, i + 500);
      const found = await db.select({
        accountId: leadStories.businessAccountId, key: leadStories.leadKey,
        summary: sql<string | null>`${leadStories.story}->>'summary'`, nextStep: sql<string | null>`${leadStories.story}->>'nextStep'`,
        given: sql<unknown>`${leadStories.story}->'given'`, asked: sql<unknown>`${leadStories.story}->'questions'`,
      }).from(leadStories).where(and(
        inArray(leadStories.leadKey, part.map(r => `${r.channel}:${r.id}`)),
        inArray(leadStories.businessAccountId, Array.from(new Set(part.map(r => r.businessAccountId)))),
      ));
      for (const f of found) stories.set(f.key, { summary: f.summary, nextStep: f.nextStep, given: strings(f.given), asked: strings(f.asked) });
    }
  }

  const fileBase = `lead_${fileDates(req.from, req.to, picked)}`;
  if (req.format === "csv") {
    return { file: csvFile(req.columns, picked, stories), contentType: "text/csv; charset=utf-8", fileName: `${fileBase}.csv` };
  }
  return { file: pdfFile(req.columns, picked, stories), contentType: "application/pdf", fileName: `${fileBase}.pdf` };
}
