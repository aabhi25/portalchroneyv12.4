/**
 * Journey tune-up: one click on the WhatsApp journey page makes documents fill in more answers,
 * so staff are asked fewer questions. Every change is found from the journey's own field names
 * and document types (nothing is tied to one account), shown before it is applied, and can be undone.
 *
 *  1. Bank statement reads the IFSC too, and fills the journey's account number + IFSC fields. If the AI
 *     can't read them the statement is still accepted and the details question asks staff to type them.
 *  2. The bank statement upload moves to just before the step that asks for those fields.
 *  3. "Is the current address the same as on Aadhaar?" Yes copies the Aadhaar address, pincode,
 *     city and state into the current-address step's fields (that step is then skipped); No asks them.
 *  4. Clearer wording for a few known prompts, and "SelfEmployed" shown as "Self-employed" (value kept).
 */
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "../db";
import { documentTypes, journeyTuneups, whatsappFlows, whatsappFlowSteps } from "@shared/schema";

type Step = typeof whatsappFlowSteps.$inferSelect;
type DocType = typeof documentTypes.$inferSelect;
type Field = { key: string; label: string; required: boolean; formatRegex?: string; formatDescription?: string };
type Mapping = { extractionFieldKey: string; leadFieldKey: string };

export interface TuneUpChange {
  id: string;
  title: string;
  detail: string;
}

export interface TuneUpState {
  changes: TuneUpChange[];
  lastApplied: { id: string; appliedAt: string; appliedBy: string | null; changes: TuneUpChange[] } | null;
}

export class TuneUpError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const SAME_ADDRESS_FIELD = "address_same_as_aadhaar";
const SAME_YES = "addr_same_yes";
const SAME_NO = "addr_same_no";

/** Known prompts and their clearer wording (matched ignoring case, spaces and end punctuation). */
const WORDING: { from: string; to: string }[] = [
  { from: "Kindly share your aadhaar", to: "Share the customer's Aadhaar card (front and back)" },
  { from: "Please share your PAN", to: "Share the customer's PAN card" },
  { from: "Please select your store name", to: "Select the store" },
  { from: "Please upload bank statement", to: "Upload the customer's bank statement. If the PDF has a password, send the password next" },
  { from: "Please enter the customer's occupation", to: "Select the customer's occupation" },
];
const OPTION_TITLES: Record<string, string> = { selfemployed: "Self-employed" };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
const fieldKeys = (step: Step): string[] => {
  const o = (step.options || {}) as any;
  const keys = new Set<string>();
  for (const k of o.requiredFields || []) if (typeof k === "string") keys.add(k);
  for (const f of o.selectedFields || []) if (f?.fieldKey) keys.add(f.fieldKey);
  return Array.from(keys);
};
const isAccountField = (k: string) => /^account(no|num|number)$/.test(norm(k)) || norm(k) === "bankaccountnumber";
const isIfscField = (k: string) => norm(k).startsWith("ifsc");
const uploadsDoc = (step: Step, docKey: string) =>
  step.type === "upload" && ((step.options as any)?.documentTypes || []).some((d: any) => norm(d?.docType || "") === norm(docKey));

interface Plan {
  changes: TuneUpChange[];
  docUpdates: { doc: DocType; extractionFields: Field[]; leadFieldMappings: Mapping[] }[];
  stepUpdates: Map<string, { stepOrder?: number; prompt?: string; options?: any }>;
  newStep: { stepKey: string; stepOrder: number; prompt: string; options: any } | null;
}

async function loadFlow(businessAccountId: string, flowId: string) {
  const [flow] = await db.select().from(whatsappFlows)
    .where(and(eq(whatsappFlows.id, flowId), eq(whatsappFlows.businessAccountId, businessAccountId))).limit(1);
  if (!flow) throw new TuneUpError("Journey not found", 404);
  const steps = await db.select().from(whatsappFlowSteps).where(eq(whatsappFlowSteps.flowId, flowId))
    .orderBy(whatsappFlowSteps.stepOrder);
  const docs = await db.select().from(documentTypes).where(eq(documentTypes.businessAccountId, businessAccountId));
  return { flow, steps, docs };
}

function buildPlan(steps: Step[], docs: DocType[]): Plan {
  const plan: Plan = { changes: [], docUpdates: [], stepUpdates: new Map(), newStep: null };
  const order = [...steps]; // working order, by stepOrder
  const docByKey = (k: string) => docs.find(d => norm(d.key) === norm(k) && d.isActive);

  // ── 1. Bank statement fills the account number and IFSC ──
  const bank = docByKey("bank_statement");
  const askStep = order.find(s => (s.type === "input" || s.type === "text") && fieldKeys(s).some(k => isAccountField(k) || isIfscField(k)));
  if (bank && askStep) {
    const accountKey = fieldKeys(askStep).find(isAccountField);
    const ifscKey = fieldKeys(askStep).find(isIfscField);
    const fields = [...((bank.extractionFields as Field[]) || [])];
    const mappings = [...((bank.leadFieldMappings as Mapping[]) || [])];
    const added: string[] = [];
    const accountExtract = fields.find(f => /^account(no|num|number)$/.test(norm(f.key)));
    if (accountKey && accountExtract && !mappings.some(m => m.leadFieldKey === accountKey)) {
      mappings.push({ extractionFieldKey: accountExtract.key, leadFieldKey: accountKey });
      added.push("account number");
    }
    if (ifscKey) {
      let ifscExtract = fields.find(f => norm(f.key).startsWith("ifsc"));
      if (!ifscExtract) {
        ifscExtract = { key: "ifsc_code", label: "IFSC Code", required: false, formatDescription: "11 characters, e.g. HDFC0001234" };
        fields.push(ifscExtract);
      }
      if (!mappings.some(m => m.leadFieldKey === ifscKey)) {
        mappings.push({ extractionFieldKey: ifscExtract.key, leadFieldKey: ifscKey });
        added.push("IFSC");
      }
    }
    // The journey asks for the account number anyway, so a statement whose number the AI can't
    // read is still accepted: the details question then asks staff to type it (and the IFSC).
    let madeOptional = false;
    if (accountKey && accountExtract?.required) {
      fields[fields.indexOf(accountExtract)] = { ...accountExtract, required: false };
      madeOptional = true;
    }
    if (added.length > 0 || madeOptional) {
      plan.docUpdates.push({ doc: bank, extractionFields: fields, leadFieldMappings: mappings });
      const what = added.length > 0 ? added : ["account number", ...(ifscKey ? ["IFSC"] : [])];
      plan.changes.push({
        id: "bank-fill",
        title: `Bank statement fills in the ${what.join(" and ")}`,
        detail: `${bank.name} ${added.length > 0 ? `now reads the ${added.join(" and ")} and fills` : "fills"} the journey's "${[accountKey, ifscKey].filter(Boolean).join('", "')}" so staff aren't asked to type them.`
          + (madeOptional ? ` If the AI can't read them, the statement is still accepted and staff are asked to type them in the customer details question (instead of re-uploading).` : ""),
      });
    }

    // ── 2. Upload the bank statement before the step that asks for those details ──
    const bankStep = order.find(s => uploadsDoc(s, "bank_statement"));
    if (bankStep && order.indexOf(bankStep) > order.indexOf(askStep)) {
      order.splice(order.indexOf(bankStep), 1);
      order.splice(order.indexOf(askStep), 0, bankStep);
      plan.changes.push({
        id: "bank-earlier",
        title: "Bank statement is asked before the customer details",
        detail: `"${bankStep.prompt.trim()}" moves up to just before "${askStep.prompt.trim()}", so the details question only lists what is still missing.`,
      });
    }
  }

  // ── 3. "Same as Aadhaar?" before the current-address step ──
  const aadhaar = docByKey("aadhaar");
  const aadhaarMaps = ((aadhaar?.leadFieldMappings as Mapping[]) || []);
  const fromAadhaar = (extractKey: string) => aadhaarMaps.find(m => norm(m.extractionFieldKey) === norm(extractKey))?.leadFieldKey;
  const aadhaarAddress = fromAadhaar("address");
  const addressStep = order.find(s => (s.type === "input" || s.type === "text") &&
    fieldKeys(s).some(k => /(current|correspondence|communication|present)address/.test(norm(k))));
  const alreadyHasCopy = order.some(s => (s.options as any)?.copyFields);
  if (aadhaar && aadhaarAddress && addressStep && !alreadyHasCopy && !fieldKeys(addressStep).includes(aadhaarAddress)) {
    const copies: { from: string; to: string }[] = [];
    for (const k of fieldKeys(addressStep)) {
      const n = norm(k);
      const from = n.includes("address") ? aadhaarAddress
        : n.includes("pin") ? fromAadhaar("pincode")
          : n.includes("city") ? fromAadhaar("city")
            : n.includes("state") ? fromAadhaar("state") : undefined;
      if (from) copies.push({ from, to: k });
    }
    if (copies.length > 0) {
      const usedKeys = new Set(steps.map(s => s.stepKey));
      let n = steps.reduce((m, s) => Math.max(m, Number(s.stepKey) || 0), 0) + 1;
      while (usedKeys.has(String(n))) n++;
      const stepKey = String(n);
      const insertAt = order.indexOf(addressStep);
      plan.newStep = {
        stepKey,
        stepOrder: insertAt,
        prompt: "Is the customer's current address the same as on their Aadhaar card?",
        options: {
          buttons: [{ id: SAME_YES, title: "Yes, same" }, { id: SAME_NO, title: "No, different" }],
          copyFields: { [SAME_YES]: copies },
          onlyIfFilled: [aadhaarAddress],
          skipIfFilled: fieldKeys(addressStep),
        },
      };
      order.splice(insertAt, 0, { id: "__new__", stepKey } as Step);
      plan.changes.push({
        id: "same-address",
        title: 'Ask "Same address as Aadhaar?" before the address details',
        detail: `"Yes, same" fills ${copies.map(c => `"${c.to}"`).join(", ")} from the Aadhaar and skips "${addressStep.prompt.trim()}". "No, different" asks them as today. Not asked when the Aadhaar address couldn't be read.`,
      });
    }
  }

  // ── 4. Wording ──
  const worded: string[] = [];
  for (const s of steps) {
    const w = WORDING.find(x => norm(x.from) === norm(s.prompt));
    const update: { prompt?: string; options?: any } = {};
    if (w && s.prompt.trim() !== w.to) { update.prompt = w.to; worded.push(`"${s.prompt.trim()}" → "${w.to}"`); }
    const items = (s.options as any)?.dropdownItems;
    if (s.type === "dropdown" && Array.isArray(items) && items.some((i: any) => OPTION_TITLES[norm(i.title || "")] && i.title !== OPTION_TITLES[norm(i.title)])) {
      update.options = {
        ...(s.options as any),
        dropdownItems: items.map((i: any) => {
          const t = OPTION_TITLES[norm(i.title || "")];
          return t ? { ...i, title: t, value: i.value || i.title } : i;
        }),
      };
      worded.push(`option "SelfEmployed" shown as "Self-employed" (saved value unchanged)`);
    }
    if (update.prompt || update.options) plan.stepUpdates.set(s.id, { ...plan.stepUpdates.get(s.id), ...update });
  }
  if (worded.length > 0) {
    plan.changes.push({ id: "wording", title: "Clearer wording for staff", detail: worded.join("; ") });
  }

  // New positions for every step whose place changed.
  order.forEach((s, i) => {
    if (s.id === "__new__") return;
    const original = steps.find(x => x.id === s.id)!;
    if (original.stepOrder !== i) plan.stepUpdates.set(s.id, { ...plan.stepUpdates.get(s.id), stepOrder: i });
  });
  return plan;
}

async function lastApplied(businessAccountId: string, flowId: string) {
  const [row] = await db.select().from(journeyTuneups)
    .where(and(eq(journeyTuneups.businessAccountId, businessAccountId), eq(journeyTuneups.flowId, flowId), isNull(journeyTuneups.undoneAt)))
    .orderBy(desc(journeyTuneups.appliedAt)).limit(1);
  return row || null;
}

export async function getTuneUpState(businessAccountId: string, flowId: string): Promise<TuneUpState> {
  const { steps, docs } = await loadFlow(businessAccountId, flowId);
  const plan = buildPlan(steps, docs);
  const last = await lastApplied(businessAccountId, flowId);
  return {
    changes: plan.changes,
    lastApplied: last ? {
      id: last.id,
      appliedAt: last.appliedAt.toISOString(),
      appliedBy: last.appliedBy,
      changes: (last.changes as TuneUpChange[]) || [],
    } : null,
  };
}

async function clearCaches(businessAccountId: string) {
  const { whatsappFlowService } = await import("./whatsappFlowService");
  const { documentTypeService } = await import("./documentTypeService");
  whatsappFlowService.invalidateFlowCache(businessAccountId);
  documentTypeService.clearCache(businessAccountId);
}

export async function applyTuneUp(businessAccountId: string, flowId: string, appliedBy: string | null): Promise<{ applied: TuneUpChange[] }> {
  const { steps, docs } = await loadFlow(businessAccountId, flowId);
  const plan = buildPlan(steps, docs);
  if (plan.changes.length === 0) throw new TuneUpError("This journey has nothing left to tune up");

  const snapshot = {
    steps: steps.filter(s => plan.stepUpdates.has(s.id)).map(s => ({ id: s.id, stepOrder: s.stepOrder, prompt: s.prompt, options: s.options })),
    docs: plan.docUpdates.map(u => ({ id: u.doc.id, extractionFields: u.doc.extractionFields, leadFieldMappings: u.doc.leadFieldMappings })),
    createdStepIds: [] as string[],
  };

  await db.transaction(async (tx) => {
    for (const u of plan.docUpdates) {
      await tx.update(documentTypes)
        .set({ extractionFields: u.extractionFields, leadFieldMappings: u.leadFieldMappings, updatedAt: new Date() })
        .where(and(eq(documentTypes.id, u.doc.id), eq(documentTypes.businessAccountId, businessAccountId)));
    }
    for (const [id, update] of Array.from(plan.stepUpdates)) {
      await tx.update(whatsappFlowSteps).set(update)
        .where(and(eq(whatsappFlowSteps.id, id), eq(whatsappFlowSteps.flowId, flowId)));
    }
    if (plan.newStep) {
      const [created] = await tx.insert(whatsappFlowSteps).values({
        flowId,
        stepKey: plan.newStep.stepKey,
        stepOrder: plan.newStep.stepOrder,
        type: "buttons",
        prompt: plan.newStep.prompt,
        options: plan.newStep.options,
        saveToField: SAME_ADDRESS_FIELD,
      }).returning({ id: whatsappFlowSteps.id });
      snapshot.createdStepIds.push(created.id);
    }
    await tx.insert(journeyTuneups).values({
      businessAccountId, flowId, appliedBy, snapshot, changes: plan.changes,
    });
  });
  await clearCaches(businessAccountId);
  return { applied: plan.changes };
}

export async function undoTuneUp(businessAccountId: string, flowId: string): Promise<{ undone: TuneUpChange[] }> {
  await loadFlow(businessAccountId, flowId);
  const last = await lastApplied(businessAccountId, flowId);
  if (!last) throw new TuneUpError("There is no tune-up to undo");
  const snap = last.snapshot as {
    steps: { id: string; stepOrder: number; prompt: string; options: any }[];
    docs: { id: string; extractionFields: any; leadFieldMappings: any }[];
    createdStepIds: string[];
  };
  await db.transaction(async (tx) => {
    for (const id of snap.createdStepIds || []) {
      await tx.delete(whatsappFlowSteps).where(and(eq(whatsappFlowSteps.id, id), eq(whatsappFlowSteps.flowId, flowId)));
    }
    for (const s of snap.steps || []) {
      await tx.update(whatsappFlowSteps).set({ stepOrder: s.stepOrder, prompt: s.prompt, options: s.options })
        .where(and(eq(whatsappFlowSteps.id, s.id), eq(whatsappFlowSteps.flowId, flowId)));
    }
    for (const d of snap.docs || []) {
      await tx.update(documentTypes)
        .set({ extractionFields: d.extractionFields, leadFieldMappings: d.leadFieldMappings, updatedAt: new Date() })
        .where(and(eq(documentTypes.id, d.id), eq(documentTypes.businessAccountId, businessAccountId)));
    }
    await tx.update(journeyTuneups).set({ undoneAt: new Date() }).where(eq(journeyTuneups.id, last.id));
  });
  await clearCaches(businessAccountId);
  return { undone: (last.changes as TuneUpChange[]) || [] };
}
