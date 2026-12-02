/**
 * Which OpenAI model does each job (Super Admin › AI providers › AI models). The code keeps naming
 * the model it was written for; server/lib/modelMove.ts sends every call of a job to the model
 * chosen for that job. OpenAI is closing the older models (deprecations page, read 2026-11-24):
 * a closing model can still be chosen until its closing day, then the job's recommended one answers.
 */

export const AI_JOBS = ["small", "precise", "chat", "phone", "tutor", "speak", "hear"] as const;
export type AiJob = (typeof AI_JOBS)[number];

/** The model chosen for one job. */
export interface JobModel { model: string }
export type ModelMoveSettings = Record<AiJob, JobModel>;

export const AI_JOB_INFO: Record<AiJob, { label: string; what: string }> = {
  chat: { label: "Chat replies", what: "Website, WhatsApp, Instagram and Facebook replies" },
  small: { label: "Background and small jobs", what: "Summaries, categories, language, spam, lead story, insights, training, journey answers" },
  precise: { label: "Documents, photos and builders", what: "Document checks, scanned pages, photo questions, invoices, journey and gift finder builder" },
  phone: { label: "AI phone calls", what: "What the assistant says on a call" },
  tutor: { label: "AI Tutor", what: "Lesson plans and what the teacher says" },
  speak: { label: "Speaking (OpenAI voices)", what: "Website voice, video calls, tutor and phone calls on an OpenAI voice, and the backup for ElevenLabs" },
  hear: { label: "Hearing on website voice", what: "Turning a visitor's speech into text (phone calls always use the newest one)" },
};

/** Order the jobs are shown in. */
export const AI_JOB_ORDER: AiJob[] = ["chat", "small", "precise", "phone", "tutor", "speak", "hear"];

/**
 * The models a job can use, recommended first. Only models that do the job: a call with tools
 * can't go to Terra (no tools in Chat Completions), speaking and hearing take audio models.
 */
export const AI_JOB_MODELS: Record<AiJob, string[]> = {
  chat: ["gpt-6-luna", "gpt-5.6-luna", "gpt-5.4-mini", "gpt-4o-mini"],
  small: ["gpt-6-luna", "gpt-5.6-luna", "gpt-5.4-mini", "gpt-4o-mini"],
  precise: ["gpt-6.1-terra", "gpt-5.6-terra", "gpt-6-luna", "gpt-4o", "gpt-4.1"],
  phone: ["gpt-5.6-luna", "gpt-6-luna", "gpt-4.1-mini"],
  tutor: ["gpt-6-luna", "gpt-5.6-luna", "gpt-4.1-mini"],
  speak: ["gpt-realtime-2.1-mini", "gpt-4o-mini-tts"],
  hear: ["gpt-transcribe", "gpt-4o-mini-transcribe"],
};

/** The closing model each job was written for (what an older saved "old" switch meant). */
export const AI_JOB_OLD_MODEL: Record<AiJob, string> = {
  chat: "gpt-4o-mini", small: "gpt-4o-mini", precise: "gpt-4o", phone: "gpt-4.1-mini", tutor: "gpt-4.1-mini",
  speak: "gpt-4o-mini-tts", hear: "gpt-4o-mini-transcribe",
};

/** Why a model is offered, shown next to it. */
export const MODEL_NOTE: Record<string, string> = {
  "gpt-6-luna": "fast, takes tools",
  "gpt-6.1-terra": "most careful, no tools",
  "gpt-5.6-luna": "takes tools, best on phone calls",
  "gpt-5.6-terra": "careful, no tools",
  "gpt-5.4-mini": "small and cheap",
  "gpt-realtime-2.1-mini": "natural voice",
  "gpt-transcribe": "best hearing",
};

export const recommendedModel = (job: AiJob) => AI_JOB_MODELS[job][0];

/** Closing day (UTC date) of the models named in the code or offered in a list. */
export const MODEL_CLOSES: Record<string, string> = {
  "gpt-3.5-turbo": "2026-10-23", "o1": "2026-10-23", "o3-mini": "2026-10-23", "o4-mini": "2026-10-23",
  "gpt-5": "2026-12-11", "gpt-5-mini": "2026-12-11", "gpt-5-nano": "2026-12-11", "o3": "2026-12-11",
  "gpt-4o-mini-tts": "2027-01-06",
  "gpt-4o": "2027-01-14", "gpt-4o-mini": "2027-01-14", "gpt-4.1": "2027-01-14", "gpt-4.1-mini": "2027-01-14",
  "gpt-4o-transcribe": "2027-02-26", "gpt-4o-mini-transcribe": "2027-02-26",
  "gpt-5.1": "2027-04-01", "gpt-5.4-nano": "2027-04-01",
};

export function modelClosed(model: string, now = Date.now()): boolean {
  const day = MODEL_CLOSES[model];
  return !!day && now >= Date.parse(`${day}T00:00:00Z`);
}

/** "14 Jan 2027" for a closing model, else "". */
export function closingDayLabel(model: string): string {
  const day = MODEL_CLOSES[model];
  return day ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";
}

/** The model that really answers a job: the chosen one, or the recommended one once it has closed. */
export function effectiveModel(settings: ModelMoveSettings, job: AiJob, now = Date.now()): string {
  const chosen = settings[job]?.model;
  return chosen && !modelClosed(chosen, now) ? chosen : recommendedModel(job);
}

/** Until something is saved: every job on its recommended model (what every job used before this screen changed). */
export function defaultModelMove(): ModelMoveSettings {
  return Object.fromEntries(AI_JOBS.map((j) => [j, { model: recommendedModel(j) }])) as unknown as ModelMoveSettings;
}

/**
 * Saved settings, anything missing or not offered for its job put back to the default. Settings
 * saved before models were chosen by name ({ mode: "new" | "old" | "accounts" }) keep their meaning:
 * new → the recommended model, old (and "some accounts", whose other accounts were on old) → the old one.
 */
export function readModelMove(value: unknown): ModelMoveSettings {
  const out = defaultModelMove();
  if (!value || typeof value !== "object") return out;
  for (const job of AI_JOBS) {
    const v = (value as Record<string, any>)[job];
    if (!v || typeof v !== "object") continue;
    if (typeof v.model === "string" && AI_JOB_MODELS[job].includes(v.model)) out[job] = { model: v.model };
    else if (v.mode === "old" || v.mode === "accounts") out[job] = { model: AI_JOB_OLD_MODEL[job] };
  }
  return out;
}
