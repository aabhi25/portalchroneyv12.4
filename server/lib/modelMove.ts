/**
 * Sends every OpenAI chat call of a job to the model chosen for that job (Super Admin › AI providers
 * › AI models, shared/aiModelMove.ts), whatever model the code names, and corrects the settings the
 * newer models take differently:
 *   - max_tokens → max_completion_tokens; reasoning_effort "none" (no thinking, so no extra delay,
 *     and the only setting gpt-6-luna takes with tools in Chat Completions);
 *   - temperature / top_p are kept while a model takes them: one that refuses is remembered.
 * Safety nets, whatever is chosen: a key that can't use the model (or a model that has closed) is
 * answered by the next one in the job's chain, and that is remembered for an hour.
 * Kept free of DB imports; services/modelMoveSettings.ts loads the saved choices.
 */
import { createHash } from "crypto";
import { AI_JOBS, AI_JOB_OLD_MODEL, defaultModelMove, effectiveModel, modelClosed, recommendedModel, type AiJob, type ModelMoveSettings } from "@shared/aiModelMove";

export type { AiJob } from "@shared/aiModelMove";

export const LUNA = "gpt-6-luna";
/** Takes no tools in Chat Completions: a call with tools goes to Luna instead. */
export const TERRA = "gpt-6.1-terra";

/**
 * Phone answers: on 32 real call prompts (2026-11-24) it spoke and used its tools like gpt-4.1-mini
 * and started as fast; gpt-6-luna kept offering the callback again and hung up without a goodbye.
 */
export const PHONE_MODEL = "gpt-5.6-luna";

/**
 * The chat models this router manages: a call naming one of them goes to its job's model. Any other
 * model (Gemini, a model a feature picks for itself) is sent as written.
 */
const MANAGED = new Set([
  "gpt-4o-mini", "gpt-4.1-mini", "gpt-4o", "gpt-4.1",
  LUNA, TERRA, "gpt-5.6-luna", "gpt-5.6-terra", "gpt-5.4-mini", "gpt-5.2",
]);
/** Last resort per job, not on the closing list. */
const SPARE: Record<string, string> = { chat: "gpt-5.6-luna", small: "gpt-5.6-luna", precise: "gpt-5.6-terra", phone: LUNA, tutor: "gpt-5.6-luna" };
/** A model refused by a key: the ones to try next (a closing model's replacement, a new model's predecessor). */
const NEXT_AFTER_REFUSAL: Record<string, string[]> = {
  [LUNA]: ["gpt-4o-mini", "gpt-5.6-luna"],
  [TERRA]: ["gpt-4o", "gpt-5.6-terra"],
  "gpt-5.6-luna": [LUNA, "gpt-4o-mini"],
  "gpt-5.6-terra": [TERRA, "gpt-4o"],
  "gpt-5.4-mini": [LUNA, "gpt-4o-mini"],
  "gpt-4o-mini": [LUNA, "gpt-5.6-luna"],
  "gpt-4.1-mini": [LUNA, "gpt-5.6-luna"],
  "gpt-4o": [TERRA, "gpt-5.6-terra"],
  "gpt-4.1": [TERRA, "gpt-5.6-terra"],
};
/** Terra takes no tools in Chat Completions: its tool-taking sibling. */
const WITH_TOOLS: Record<string, string> = { [TERRA]: LUNA, "gpt-5.6-terra": "gpt-5.6-luna" };
/** Newer models known to take reasoning_effort "none". */
const NO_THINKING = /^gpt-(6-luna|6-sol|6\.1-terra|5\.6-|5\.4|5\.2|5\.1)/;
/** Room for the thinking of a model that can't switch it off. */
const THINKING_ROOM = 2000;
const UNAVAILABLE_MS = 60 * 60 * 1000;

let settings: ModelMoveSettings = defaultModelMove();
/** Tests only: calls go out exactly as written (pretend OpenAIs that answer by model name). */
let asWritten = false;

export function setModelMoveSettings(next: ModelMoveSettings): void {
  asWritten = false;
  settings = next;
}
export function getModelMoveSettings(): ModelMoveSettings {
  return settings;
}

/** The model that answers a job now (the chosen one, or the recommended one once it has closed). */
export function jobModel(job: AiJob): string {
  return effectiveModel(settings, job);
}

/**
 * Whether a job is on a model that is not closing (speaking: the realtime voice; hearing:
 * gpt-transcribe). `accountId` is kept for older callers; the choice is the same for every account.
 */
export function jobMoved(job: AiJob, _accountId?: string | null): boolean {
  return jobModel(job) !== AI_JOB_OLD_MODEL[job];
}

export const moveStats = { moved: 0, rescued: 0 };

// ── what a key or model can't do, learned from refusals ──────────────────────

const unavailable = new Map<string, number>();
const noTemperature = new Set<string>();

export function __useOldModelsForTests(): void {
  settings = Object.fromEntries(AI_JOBS.map((j) => [j, { model: AI_JOB_OLD_MODEL[j] }])) as unknown as ModelMoveSettings;
  asWritten = true;
}

export function __resetModelMoveForTests(): void {
  asWritten = false;
  settings = defaultModelMove();
  unavailable.clear();
  noTemperature.clear();
}

const keyId = (apiKey: unknown) => createHash("sha256").update(String(apiKey || "")).digest("base64").slice(0, 16);

function isUnavailable(model: string, apiKey: unknown): boolean {
  const until = unavailable.get(`${keyId(apiKey)}|${model}`);
  return !!until && until > Date.now();
}

function markUnavailable(model: string, apiKey: unknown): void {
  if (unavailable.size > 5000) unavailable.clear();
  unavailable.set(`${keyId(apiKey)}|${model}`, Date.now() + UNAVAILABLE_MS);
}

// ── planning a call ──────────────────────────────────────────────────────────

const newStyle = (model: string) => /^gpt-([5-9]|\d\d)/.test(model) || /^o\d/.test(model);

function hasImage(body: any): boolean {
  return Array.isArray(body?.messages) && body.messages.some((m: any) =>
    Array.isArray(m?.content) && m.content.some((p: any) => p?.type === "image_url"));
}

/** The job a call belongs to: said by the client, else told from the model and what it carries. */
export function jobOf(body: any, declared?: AiJob): AiJob {
  const model = String(body?.model || "");
  if (declared === "chat" && model === "gpt-4.1-mini") return "phone";
  if (model === "gpt-4o" || model === "gpt-4.1") return "precise"; // a chat's photo answer too
  if (declared) return declared;
  const tools = Array.isArray(body?.tools) && body.tools.length > 0;
  // A photo sent to a small model is a quick look (product photo, WhatsApp picture), not a document check.
  if (hasImage(body) && !/mini|luna/.test(model)) return "precise";
  return tools ? "chat" : "small";
}

/** The models to try for a call, in order: the job's model, then its safety nets. */
export function modelChain(body: any, job: AiJob, _accountId?: string | null): string[] {
  const asked = String(body?.model || "");
  if (asWritten || !MANAGED.has(asked) || job === "speak" || job === "hear") return [asked];
  const tools = Array.isArray(body?.tools) && body.tools.length > 0;
  const chain = [jobModel(job), AI_JOB_OLD_MODEL[job], recommendedModel(job), SPARE[job] ?? LUNA]
    .map((m) => (tools ? WITH_TOOLS[m] ?? m : m));
  return Array.from(new Set(chain)).filter((m) => !modelClosed(m));
}

/** The call's body with the settings `model` takes. */
export function bodyFor(model: string, body: any): any {
  const b = { ...body, model };
  if (!newStyle(model)) {
    if (b.max_completion_tokens !== undefined) {
      b.max_tokens = b.max_completion_tokens;
      delete b.max_completion_tokens;
    }
    delete b.reasoning_effort;
    return b;
  }
  if (b.reasoning_effort === undefined && NO_THINKING.test(model)) b.reasoning_effort = "none";
  const thinking = b.reasoning_effort !== "none";
  if (b.max_tokens !== undefined) {
    b.max_completion_tokens = b.max_tokens + (thinking ? THINKING_ROOM : 0);
    delete b.max_tokens;
  }
  if (thinking || noTemperature.has(model)) {
    delete b.temperature;
    delete b.top_p;
  }
  return b;
}

/** The body to send: the first model of the chain this key is not known to lack. */
export function planChatBody(body: any, opts: { job?: AiJob; accountId?: string | null; apiKey?: unknown }): any {
  if (!body || typeof body.model !== "string") return body;
  const chain = modelChain(body, jobOf(body, opts.job), opts.accountId);
  const model = chain.find((m) => !isUnavailable(m, opts.apiKey)) ?? chain[0] ?? body.model;
  if (model === body.model && !newStyle(model)) return body;
  if (model !== body.model) moveStats.moved++;
  return bodyFor(model, body);
}

// ── refusals ─────────────────────────────────────────────────────────────────

const refusesModel = (status: number, text: string) =>
  (status === 403 || status === 404) && /model/i.test(text) ||
  status === 400 && /model/i.test(text) && /(does not exist|not found|deprecated|shut ?down|no longer|not supported|do not have access)/i.test(text);

const refusesTemperature = (status: number, text: string) => status === 400 && /temperature|top_p/i.test(text) && /unsupported|not supported|does not support/i.test(text);

type FetchLike = (url: any, init?: any) => Promise<Response>;

/** fetch that answers a refused chat call with the next setting or model (a working one is untouched). */
export function rescuingFetch(base: FetchLike | undefined, apiKey: () => unknown): FetchLike {
  const go: FetchLike = (url, init) => (base ?? globalThis.fetch)(url, init);
  return async (url, init) => {
    let res = await go(url, init);
    if (res.ok || typeof init?.body !== "string" || !/\/chat\/completions(\?|$)/.test(String(url))) return res;
    for (let tries = 0; tries < 4 && (res.status === 400 || res.status === 403 || res.status === 404); tries++) {
      const text = await res.clone().text().catch(() => "");
      let body: any;
      try { body = JSON.parse(init.body); } catch { return res; }
      let next: any = null;
      if (refusesTemperature(res.status, text) && (body.temperature !== undefined || body.top_p !== undefined)) {
        noTemperature.add(body.model);
        next = { ...body };
        delete next.temperature;
        delete next.top_p;
      } else if (refusesModel(res.status, text)) {
        markUnavailable(body.model, apiKey());
        // A new model falls back to the one it replaced; a closing model to its replacement.
        const tools = Array.isArray(body.tools) && body.tools.length > 0;
        const chain = (NEXT_AFTER_REFUSAL[body.model] ?? [])
          .map((m) => (tools ? WITH_TOOLS[m] ?? m : m))
          .filter((m) => m !== body.model && !modelClosed(m) && !isUnavailable(m, apiKey()));
        if (chain[0]) {
          next = bodyFor(chain[0], body);
          console.warn(`[ModelMove] ${body.model} refused (${res.status}) — answered by ${chain[0]}`);
        }
      }
      if (!next) return res;
      moveStats.rescued++;
      init = { ...init, body: JSON.stringify(next) };
      res = await go(url, init);
      if (res.ok) return res;
    }
    return res;
  };
}

/** The model a call was really answered by: OpenAI's reply names it (dated for older models). */
export function billedModel(asked: string, answeredBy: unknown): string {
  const name = typeof answeredBy === "string" ? answeredBy.replace(/-\d{4}-\d{2}-\d{2}$/, "") : "";
  if (!name || name === asked) return asked;
  const known = MANAGED;
  return known.has(name) ? name : asked;
}
