/**
 * Things in a journey that live chats showed go wrong (Jaro, Dec 2026), shown as warnings in the
 * WhatsApp and website journey editors. Nothing here blocks saving.
 */

export type JourneyWarning = { stepId?: string; stepIndex?: number; message: string };

/** Greetings and one-word topics: as a trigger they start the journey for almost everyone. */
const GENERIC_TRIGGERS = new Set([
  "hi", "hii", "hello", "hey", "hy", "hlo", "yes", "yeah", "ya", "ok", "okay", "no", "thanks", "thank you",
  "fee", "fees", "price", "cost", "mba", "course", "courses", "info", "details", "help", "admission", "admissions",
]);

export function isGenericTrigger(keyword: string | null | undefined): boolean {
  return GENERIC_TRIGGERS.has((keyword || "").trim().toLowerCase());
}

/** Universities whose names turned up in other universities' journeys. */
const UNIVERSITIES = [
  "Amity", "Amrita", "Symbiosis", "DY Patil", "D Y Patil", "Manipal", "Sikkim Manipal", "NMIMS", "Jain", "LPU", "Lovely Professional",
  "Chandigarh University", "UPES", "Shoolini", "Vignan", "Galgotias", "Sharda", "Jamia", "IGNOU", "Christ University", "Parul",
  "Kurukshetra", "Bharathidasan", "Mizoram", "Andhra University", "Uttaranchal", "GLA", "Chitkara", "Amrita Vishwa",
  "Dr. D. Y. Patil", "Datta Meghe", "Vivekananda Global", "Noida International", "Integral University", "Annamalai",
];

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * A university named in the text that isn't this account's / journey's. Only checked when the
 * account or journey name itself names a university (so a general account isn't warned).
 */
export function otherUniversityIn(text: string | null | undefined, ownNames: Array<string | null | undefined>): string | null {
  const t = ` ${norm(text || "")} `;
  if (t.trim() === "") return null;
  const own = ` ${norm(ownNames.filter(Boolean).join(" "))} `;
  const ownUni = UNIVERSITIES.filter(u => own.includes(` ${norm(u)} `));
  if (ownUni.length === 0) return null;
  for (const u of UNIVERSITIES) {
    const n = ` ${norm(u)} `;
    if (!t.includes(n)) continue;
    if (own.includes(n)) continue;
    // "Manipal" inside "Sikkim Manipal" for a Sikkim Manipal account, etc.
    if (ownUni.some(o => norm(o).includes(norm(u)) || norm(u).includes(norm(o)))) continue;
    return u;
  }
  return null;
}

/** An option that asks for a person: "Talk to a counsellor", "Request a call back". */
export function isCallbackOption(title: string | null | undefined): boolean {
  const t = (title || "").toLowerCase();
  return /\b(counsell?or|counselor|councell?or|call ?back|call me|talk to (an? )?(expert|advisor|someone)|speak to|request (a )?call|connect (me )?(with|to))\b/.test(t);
}

/** Says a call / a person will follow. */
function mentionsCall(text: string | null | undefined): boolean {
  return /\b(call|counsell?or|counselor|expert|reach out|get in touch|contact you)\b/i.test(text || "");
}

export const DEFAULT_WHATSAPP_COMPLETION = "Thank you! Your information has been recorded.";

type WaStep = {
  id: string; stepKey: string; type: string; prompt?: string | null; options?: any;
  nextStepMapping?: Record<string, string> | null; defaultNextStep?: string | null; paused?: boolean | null;
};
type WaFlow = { name?: string | null; triggerKeyword?: string | null; completionMessage?: string | null };

const choicesOf = (step: WaStep): Array<{ id: string; title: string }> => {
  const o = step.options || {};
  return [
    ...(Array.isArray(o.buttons) ? o.buttons : []),
    ...(Array.isArray(o.dropdownItems) ? o.dropdownItems : []),
    ...(Array.isArray(o.sections) ? o.sections.flatMap((s: any) => s?.rows || []) : []),
  ].filter((c: any) => c && typeof c.title === "string");
};

/** Warnings for a WhatsApp journey (steps in order). */
export function whatsappJourneyWarnings(flow: WaFlow, steps: WaStep[], accountName?: string | null): JourneyWarning[] {
  const out: JourneyWarning[] = [];
  if (isGenericTrigger(flow.triggerKeyword)) {
    out.push({ message: `The start word "${flow.triggerKeyword}" is something almost everyone types, so the journey starts over whenever someone says it. Use a word only your ads or links send (e.g. "MBA-ADMISSION").` });
  }
  const completion = (flow.completionMessage || "").trim();
  if (!completion || completion === DEFAULT_WHATSAPP_COMPLETION) {
    out.push({ message: `The closing message is the default "${DEFAULT_WHATSAPP_COMPLETION}" Say what happens next (e.g. "A counsellor will call you within a day").` });
  }
  const byKey = new Map(steps.map(s => [s.stepKey, s]));
  const nextOf = (i: number, key?: string | null) => (key ? byKey.get(key) : steps.slice(i + 1).find(s => !s.paused)) || null;
  const own = [accountName, flow.name];

  steps.forEach((step, i) => {
    const where = { stepId: step.id, stepIndex: i };
    const uni = otherUniversityIn([step.prompt, ...choicesOf(step).map(c => c.title)].join(" \n "), own);
    if (uni) out.push({ ...where, message: `Step ${i + 1} mentions "${uni}", which looks like another university.` });

    if (!["buttons", "dropdown", "list"].includes(step.type)) return;
    const choices = choicesOf(step);
    const mapping = step.nextStepMapping || {};
    const routed = choices.filter(c => mapping[c.id]);
    if (routed.length > 0) {
      for (const c of choices) {
        if (mapping[c.id]) continue;
        const goes = nextOf(i, step.defaultNextStep);
        out.push({ ...where, message: `Step ${i + 1}: "${c.title}" has no next step set while other options do, so it goes to ${goes ? `step ${steps.indexOf(goes) + 1}` : "the end"}.` });
      }
    }
    for (const c of choices) {
      if (!isCallbackOption(c.title)) continue;
      const next = nextOf(i, mapping[c.id] || step.defaultNextStep);
      const endsHere = !next || next.type === "end";
      const goodbye = next?.type === "end" ? next.prompt : flow.completionMessage;
      if (endsHere && !mentionsCall(goodbye)) {
        out.push({ ...where, message: `Step ${i + 1}: "${c.title}" ends the journey with "${(goodbye || DEFAULT_WHATSAPP_COMPLETION).slice(0, 60)}", which doesn't say a counsellor will call.` });
      }
    }
  });
  return out;
}

type WebStep = { id: string; questionText?: string | null; multipleChoiceOptions?: string | null; toolTrigger?: string | null };
type WebJourney = { name?: string | null; triggerKeywords?: string | null; startFromScratch?: string | null };

/** Warnings for a website journey (steps in order). */
export function websiteJourneyWarnings(journey: WebJourney, steps: WebStep[], accountName?: string | null): JourneyWarning[] {
  const out: JourneyWarning[] = [];
  let keywords: string[] = [];
  try { const k = JSON.parse(journey.triggerKeywords || "[]"); if (Array.isArray(k)) keywords = k.filter((x): x is string => typeof x === "string"); } catch {}
  const generic = Array.from(new Set(keywords.filter(isGenericTrigger).map(k => k.trim())));
  if (generic.length > 0) {
    out.push({ message: `Trigger ${generic.length === 1 ? "word" : "words"} ${generic.map(k => `"${k}"`).join(", ")} ${generic.length === 1 ? "is" : "are"} in most visitors' first message. The AI now answers questions first and then starts the form, but a specific phrase (e.g. "check eligibility") works better.` });
  }
  const own = [accountName, journey.name];
  steps.forEach((step, i) => {
    let options: string[] = [];
    try { const o = JSON.parse(step.multipleChoiceOptions || "[]"); if (Array.isArray(o)) options = o.map(String); } catch {}
    const uni = otherUniversityIn([step.questionText, ...options].join(" \n "), own);
    if (uni) out.push({ stepId: step.id, stepIndex: i, message: `Question ${i + 1} mentions "${uni}", which looks like another university.` });
  });
  return out;
}
