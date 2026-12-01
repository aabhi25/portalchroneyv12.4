/**
 * "Re-read documents" for a WhatsApp lead: reads every document photo already stored for the lead
 * again (the Aadhaar front that was set aside, the back, the PAN…), works out which lead fields the
 * photos give, and shows staff a preview. Applying it fills only the fields the lead doesn't have
 * yet — nothing the customer confirmed is changed — and tags photos that were never tagged so they
 * show in Uploaded Documents. The CRM send afterwards is the normal per-lead sync.
 *
 * Nothing is sent to the customer. The read runs in the background (several photos can take a
 * minute, longer than a request may wait behind the proxy); the dashboard checks back for it.
 */
import { and, eq } from "drizzle-orm";
import type { Readable } from "stream";
import { db } from "../db";
import { whatsappLeads, whatsappLeadAttachments, whatsappFlowSessions, whatsappFlowSteps, whatsappLeadFields } from "@shared/schema";
import { r2Storage } from "./r2StorageService";
import { documentIdentificationService } from "./documentIdentificationService";
import { documentTypeService, type DocumentTypeConfig } from "./documentTypeService";

const IMAGE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);
// Same budget the WhatsApp flow gives one photo (classify + quick read + strong read).
const PER_PHOTO_LIMIT_MS = 110_000;
const PARALLEL_PHOTOS = 3;
// A finished read can be applied for this long; after that it is read again.
const PREVIEW_TTL_MS = 30 * 60_000;

export interface RereadPhoto {
  attachmentId: string;
  fileName: string | null;
  /** Document the photo was read as, or null when it isn't one of the journey's documents. */
  documentType: string | null;
  documentLabel: string | null;
  side: string | null;
  /** Labels of the fields read from this photo. */
  fieldsRead: string[];
  /** Fields the photo shows but that failed their checks (e.g. an Aadhaar number with a misread digit). */
  fieldsUnreadable: string[];
  problem?: string;
  /** Untagged before this read, so it is hidden from Uploaded Documents; applying tags it. */
  wasUntagged: boolean;
}

export interface RereadChange {
  leadField: string;
  label: string;
  value: string;
  /** fill: the lead has no value yet; same: already this value; differs: the lead has another value (kept). */
  status: "fill" | "same" | "differs";
  current?: string;
  fromDocument: string;
}

export interface RereadPreview {
  leadId: string;
  photos: RereadPhoto[];
  changes: RereadChange[];
  /** Stored files that are not photos (PDFs) — not read again. */
  skippedFiles: number;
  readAt: string;
}

type Job =
  | { status: "running"; startedAt: number }
  | { status: "done"; preview: RereadPreview; finishedAt: number }
  | { status: "failed"; error: string; finishedAt: number };

const jobs = new Map<string, Job>();
const jobKey = (businessAccountId: string, leadId: string) => `${businessAccountId}:${leadId}`;

const isPresent = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";
const normDocKey = (k: string) => String(k || "").toLowerCase().replace(/_card$/, "");
const sameValue = (a: unknown, b: unknown) =>
  String(a ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "") === String(b ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const humanize = (key: string) => key.replace(/[_-]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());

async function streamToBuffer(body: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

/** Test hook: how a stored photo is loaded (R2 in production). */
export const rereadIo = {
  loadPhoto: async (filePath: string): Promise<Buffer | null> => {
    const stored = await r2Storage.getObjectStream(filePath);
    if (!stored.success || !stored.body) return null;
    return streamToBuffer(stored.body);
  },
};

/** Document types the lead's journey asked for (upload steps), else the account's active ones. */
async function journeyDocumentTypes(businessAccountId: string, flowSessionId: string | null): Promise<string[]> {
  if (flowSessionId) {
    const [session] = await db
      .select({ flowId: whatsappFlowSessions.flowId })
      .from(whatsappFlowSessions)
      .where(eq(whatsappFlowSessions.id, flowSessionId))
      .limit(1);
    if (session?.flowId) {
      const steps = await db.select().from(whatsappFlowSteps).where(eq(whatsappFlowSteps.flowId, session.flowId));
      const keys = new Set<string>();
      for (const step of steps) {
        if (step.type !== "upload") continue;
        for (const d of ((step.options as any)?.documentTypes || []) as { docType?: string }[]) {
          if (d?.docType) keys.add(d.docType);
        }
      }
      if (keys.size > 0) return Array.from(keys);
    }
  }
  const all = await documentTypeService.getDocumentTypes(businessAccountId);
  return all.filter(d => d.isActive).map(d => d.key);
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

/** Reads the lead's stored photos again and works out what they give. Writes nothing. */
export async function buildRereadPreview(businessAccountId: string, leadId: string): Promise<RereadPreview> {
  const [lead] = await db
    .select()
    .from(whatsappLeads)
    .where(and(eq(whatsappLeads.id, leadId), eq(whatsappLeads.businessAccountId, businessAccountId)))
    .limit(1);
  if (!lead) throw new Error("Lead not found");

  const attachments = await db
    .select()
    .from(whatsappLeadAttachments)
    .where(and(eq(whatsappLeadAttachments.leadId, leadId), eq(whatsappLeadAttachments.businessAccountId, businessAccountId)));
  const isPhoto = (a: typeof attachments[number]) => !!a.filePath && IMAGE_TYPES.has(String(a.mimeType || "").toLowerCase().split(";")[0].trim());
  const photos = attachments.filter(isPhoto).sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
  const skippedFiles = attachments.length - photos.length;

  const allowed = await journeyDocumentTypes(businessAccountId, lead.flowSessionId);
  const configs = new Map<string, DocumentTypeConfig>();
  const configFor = async (docType: string) => {
    const k = normDocKey(docType);
    if (!configs.has(k)) {
      const cfg = await documentTypeService.getDocumentTypeByKey(businessAccountId, docType)
        || await documentTypeService.getDocumentTypeByKey(businessAccountId, k);
      if (cfg) configs.set(k, cfg);
    }
    return configs.get(k);
  };

  console.log(`[Lead Re-read] Lead ${leadId}: reading ${photos.length} photo(s) again (${skippedFiles} other file(s) skipped), documents: ${allowed.join(", ")}`);

  type Read = { photo: RereadPhoto; docKey: string | null; data: Record<string, any> };
  const reads = await mapLimit(photos, PARALLEL_PHOTOS, async (att): Promise<Read> => {
    const photo: RereadPhoto = {
      attachmentId: att.id,
      fileName: att.fileName,
      documentType: null,
      documentLabel: null,
      side: null,
      fieldsRead: [],
      fieldsUnreadable: [],
      wasUntagged: !att.documentCategory,
    };
    try {
      const buffer = await rereadIo.loadPhoto(att.filePath!);
      if (!buffer || buffer.length === 0) return { photo: { ...photo, problem: "Couldn't open the stored photo" }, docKey: null, data: {} };
      const mime = String(att.mimeType || "image/jpeg").toLowerCase().split(";")[0].trim();
      const dataUrl = `data:${mime === "image/jpg" ? "image/jpeg" : mime};base64,${buffer.toString("base64")}`;
      // A photo the journey already tagged is read as that document (no classifier guess).
      const tagged = att.documentCategory ? allowed.find(k => normDocKey(k) === normDocKey(att.documentCategory!)) : undefined;
      const scope = tagged ? [tagged] : allowed;
      let timer: NodeJS.Timeout | undefined;
      const result = await Promise.race([
        documentIdentificationService.identifyDocument(businessAccountId, dataUrl, undefined, scope),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timed out")), PER_PHOTO_LIMIT_MS); }),
      ]).finally(() => clearTimeout(timer));

      const docKey = result.documentType && result.documentType !== "unknown" ? normDocKey(result.documentType) : null;
      if (!docKey || !allowed.some(k => normDocKey(k) === docKey)) {
        return { photo: { ...photo, problem: "Not one of the documents this journey asks for" }, docKey: null, data: {} };
      }
      const cfg = await configFor(docKey);
      const labelOf = (key: string) => cfg?.extractionFields.find(f => f.key === key)?.label || humanize(key);
      const data: Record<string, any> = {};
      for (const [k, v] of Object.entries(result.extractedData || {})) if (isPresent(v)) data[k] = String(v).trim();
      photo.documentType = docKey;
      photo.documentLabel = cfg?.name || humanize(docKey);
      photo.side = result.side || null;
      photo.fieldsRead = Object.keys(data).filter(k => !cfg || cfg.extractionFields.some(f => f.key === k)).map(labelOf);
      photo.fieldsUnreadable = (result._validationFailures || []).filter(f => !isPresent(data[f.field])).map(f => labelOf(f.field));
      if (photo.fieldsRead.length === 0) {
        // Nothing read: don't call it an Aadhaar/PAN (it may not be one) and don't use it.
        return { photo: { ...photo, documentType: null, documentLabel: null, problem: "Nothing could be read from this photo" }, docKey: null, data: {} };
      }
      return { photo, docKey, data };
    } catch (err: any) {
      console.warn(`[Lead Re-read] Lead ${leadId}: photo ${att.id} could not be read: ${err?.message}`);
      return { photo: { ...photo, problem: "Reading this photo failed — try again later" }, docKey: null, data: {} };
    }
  });

  // One set of details per document; two photos of one document that disagree on a field
  // (two different numbers) leave that field out rather than pick one.
  const byDoc = new Map<string, { data: Record<string, string>; conflicts: Set<string> }>();
  for (const r of reads) {
    if (!r.docKey) continue;
    const entry = byDoc.get(r.docKey) || { data: {}, conflicts: new Set<string>() };
    for (const [k, v] of Object.entries(r.data)) {
      if (isPresent(entry.data[k]) && !sameValue(entry.data[k], v)) entry.conflicts.add(k);
      else if (!isPresent(entry.data[k])) entry.data[k] = v;
    }
    byDoc.set(r.docKey, entry);
  }

  const leadFieldRows = await db
    .select({ key: whatsappLeadFields.fieldKey, label: whatsappLeadFields.fieldLabel, allowed: whatsappLeadFields.allowedValues })
    .from(whatsappLeadFields)
    .where(eq(whatsappLeadFields.businessAccountId, businessAccountId));
  const leadFieldInfo = new Map(leadFieldRows.map(r => [r.key, r]));
  const current = (lead.extractedData as Record<string, any>) || {};

  const changes: RereadChange[] = [];
  for (const [docKey, entry] of Array.from(byDoc.entries())) {
    const cfg = await configFor(docKey);
    for (const mapping of cfg?.leadFieldMappings || []) {
      const raw = entry.data[mapping.extractionFieldKey];
      if (!isPresent(raw) || entry.conflicts.has(mapping.extractionFieldKey)) continue;
      if (changes.some(c => c.leadField === mapping.leadFieldKey)) continue;
      const info = leadFieldInfo.get(mapping.leadFieldKey);
      // Match the lead field's own choices ("MALE" → "Male") when it has them.
      const choices = Array.isArray(info?.allowed) ? (info!.allowed as unknown[]).map(String) : [];
      const value = choices.find(c => sameValue(c, raw)) || String(raw);
      const existing = current[mapping.leadFieldKey];
      const status: RereadChange["status"] = !isPresent(existing) ? "fill" : sameValue(existing, value) ? "same" : "differs";
      changes.push({
        leadField: mapping.leadFieldKey,
        label: info?.label || humanize(mapping.leadFieldKey),
        value,
        status,
        current: isPresent(existing) ? String(existing) : undefined,
        fromDocument: cfg?.name || humanize(docKey),
      });
    }
  }

  const order = { fill: 0, differs: 1, same: 2 } as const;
  changes.sort((a, b) => order[a.status] - order[b.status]);
  console.log(`[Lead Re-read] Lead ${leadId}: ${changes.filter(c => c.status === "fill").length} field(s) to fill, ${changes.filter(c => c.status === "differs").length} differ (kept)`);
  return { leadId, photos: reads.map(r => r.photo), changes, skippedFiles, readAt: new Date().toISOString() };
}

/** Starts a background read for the lead (or keeps the one already running). */
export function startReread(businessAccountId: string, leadId: string): Job {
  const key = jobKey(businessAccountId, leadId);
  const existing = jobs.get(key);
  if (existing?.status === "running") return existing;
  const job: Job = { status: "running", startedAt: Date.now() };
  jobs.set(key, job);
  buildRereadPreview(businessAccountId, leadId)
    .then(preview => { jobs.set(key, { status: "done", preview, finishedAt: Date.now() }); })
    .catch(err => {
      console.error(`[Lead Re-read] Lead ${leadId} failed:`, err?.message);
      jobs.set(key, { status: "failed", error: err?.message === "Lead not found" ? "Lead not found" : "Couldn't re-read the documents. Please try again.", finishedAt: Date.now() });
    });
  return job;
}

export function getReread(businessAccountId: string, leadId: string): Job | null {
  const job = jobs.get(jobKey(businessAccountId, leadId));
  if (!job) return null;
  if (job.status !== "running" && Date.now() - job.finishedAt > PREVIEW_TTL_MS) {
    jobs.delete(jobKey(businessAccountId, leadId));
    return null;
  }
  return job;
}

/**
 * Fills the lead fields the finished read found that are still empty on the lead (never changes
 * a value already there) and tags untagged photos that were recognised. Returns what changed.
 */
export async function applyReread(businessAccountId: string, leadId: string): Promise<{ filled: { leadField: string; label: string; value: string }[]; tagged: number }> {
  const job = getReread(businessAccountId, leadId);
  if (!job || job.status !== "done") throw new Error("Please re-read the documents again first");
  const result = await applyRereadPreview(businessAccountId, leadId, job.preview);
  jobs.delete(jobKey(businessAccountId, leadId));
  return result;
}

/** Fills empty lead fields and tags recognised untagged photos from a finished read. */
export async function applyRereadPreview(businessAccountId: string, leadId: string, preview: RereadPreview): Promise<{ filled: { leadField: string; label: string; value: string }[]; tagged: number }> {

  const [lead] = await db
    .select()
    .from(whatsappLeads)
    .where(and(eq(whatsappLeads.id, leadId), eq(whatsappLeads.businessAccountId, businessAccountId)))
    .limit(1);
  if (!lead) throw new Error("Lead not found");

  const current = { ...((lead.extractedData as Record<string, any>) || {}) };
  const filled: { leadField: string; label: string; value: string }[] = [];
  for (const c of preview.changes) {
    if (c.status !== "fill" || isPresent(current[c.leadField])) continue;
    current[c.leadField] = c.value;
    filled.push({ leadField: c.leadField, label: c.label, value: c.value });
  }

  const update: Record<string, any> = {};
  if (filled.length > 0) {
    update.extractedData = current;
    const name = filled.find(f => f.leadField === "customer_name");
    if (name && !isPresent(lead.customerName)) update.customerName = name.value;
    update.updatedAt = new Date();
    await db.update(whatsappLeads).set(update).where(and(eq(whatsappLeads.id, leadId), eq(whatsappLeads.businessAccountId, businessAccountId)));
  }

  let tagged = 0;
  for (const p of preview.photos) {
    if (!p.wasUntagged || !p.documentType || p.problem) continue;
    const rows = await db
      .update(whatsappLeadAttachments)
      .set({ documentCategory: p.documentType, caption: p.documentLabel })
      .where(and(eq(whatsappLeadAttachments.id, p.attachmentId), eq(whatsappLeadAttachments.leadId, leadId)))
      .returning({ id: whatsappLeadAttachments.id });
    tagged += rows.length;
  }

  console.log(`[Lead Re-read] Lead ${leadId}: filled ${filled.map(f => f.leadField).join(", ") || "nothing"}, tagged ${tagged} photo(s)`);
  return { filled, tagged };
}
