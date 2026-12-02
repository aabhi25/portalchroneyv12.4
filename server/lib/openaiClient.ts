import OpenAI, { type ClientOptions } from "openai";
import { getRequestContext, currentBusinessAccountId, currentRoute, sanitizeId } from "./requestContext";
import { billedModel, jobOf, planChatBody, rescuingFetch, type AiJob } from "./modelMove";
import { getBackupProvider, payingOpenAIKey } from "./masterKey";

/**
 * Shared OpenAI client factory.
 *
 * The SDK default is a 10-minute timeout with 2 retries, so one hung upstream
 * call can pin a request (and whatever it holds, e.g. a DB connection or a
 * WhatsApp webhook worker) for ~30 minutes. Every client in server/ should be
 * built here (or pass an explicit `timeout`) — see
 * scripts/check-openai-timeouts.mjs.
 *
 * Note on semantics (openai-node v6): `timeout` covers the time until response
 * headers arrive. For non-streaming calls that is the whole generation; for
 * `stream: true` it is the time to first byte, the stream itself is not cut.
 *
 * ── Automatic AI usage (cost) tracking ────────────────────────────────────
 * Clients built here record token usage for chat.completions.create,
 * responses.create and embeddings.create into ai_usage_events (via
 * aiUsageLogger), so every OpenAI call is costed, not only the ones that log
 * explicitly. Attribution:
 *   - business account: `businessAccountId` option, else the request/job
 *     context (server/lib/requestContext.ts: req.user's active account, webhook
 *     route params, the widget's businessAccountId, or runWithContext in
 *     workers). ai_usage_events.business_account_id is NOT NULL, so calls with
 *     no known account are skipped and counted in getUsageTrackingStats().
 *   - feature label (metadata.feature): `feature` option, else the context's
 *     feature, else "unlabeled:<file that created the client>".
 * Streams: when the caller did not ask for usage, `stream_options.include_usage`
 * is added and the extra usage-only final chunk is swallowed (and the `usage:
 * null` field removed from the other chunks), so callers see exactly the chunks
 * they would have seen. A stream abandoned before its end records nothing.
 *
 * Opt out (the call site records usage itself — prevents double counting):
 *   - whole client: createOpenAI({ ..., trackUsage: false })
 *   - single call:  withoutUsageTracking(() => client.chat.completions.create(...))
 * See scripts/check-openai-usage.mjs.
 *
 * ── Models that are closing ───────────────────────────────────────────────
 * Chat calls may be answered by a newer model than the one named at the call site, per job
 * (modelMove.ts); usage is recorded under the model that answered. `job` names the client's job
 * when it can't be told from the call; `modelMove: false` leaves a client's calls exactly as written.
 *
 * ── Whose key pays ────────────────────────────────────────────────────────
 * The key a client was built with is replaced at the moment each call is sent when Super Admin ›
 * AI providers says the master key pays (masterKey.ts: for accounts without their own key, or for
 * every account), so a cached client follows a change. `masterKey: false` keeps the key as given
 * (testing a typed key).
 *
 * ── The backup for chat replies ───────────────────────────────────────────
 * A chat reply (job "chat": website, WhatsApp, Instagram, Facebook; streamed or not) that OpenAI
 * refuses for the key (401), a used-up quota or rate limit (429), an outage (5xx) or no answer at
 * all is sent once more to the backup provider when one is switched on (masterKey.ts), Gemini's
 * OpenAI-compatible endpoint by default. The caller sees the backup's answer as if OpenAI gave it.
 */
export const OPENAI_TIMEOUTS = {
  /** Short classification / translation / small JSON outputs. */
  default: 60_000,
  /** Vision calls on user images (download by OpenAI + analysis). */
  vision: 90_000,
  /** Customer-facing chat replies (streaming and tool-calling) and conversation analysis. */
  chat: 120_000,
  /** Long generations over large inputs (website analysis, URL training). */
  longGeneration: 180_000,
  /** Large document (PDF) extraction and Batch API file uploads/downloads. */
  document: 300_000,
} as const;

export const DEFAULT_OPENAI_TIMEOUT_MS = OPENAI_TIMEOUTS.default;
export const DEFAULT_OPENAI_MAX_RETRIES = 1;

/** Matches aiUsageLogger's UsageCategory (kept as a string union to avoid importing the DB here). */
export type TrackedUsageCategory =
  | "chat" | "website_analysis" | "document_analysis" | "image_search" | "voice_mode" | "rag_embeddings";

export interface UsageTrackingOptions {
  /** false: this client's calls are not recorded (the caller logs usage itself). Default true. */
  trackUsage?: boolean;
  /** Feature label stored in ai_usage_events.metadata.feature. */
  feature?: string;
  /** Account to bill when known at construction time (else taken from the request/job context). */
  businessAccountId?: string | null;
  /** Category override (default: "chat" for completions/responses, "rag_embeddings" for embeddings). */
  category?: TrackedUsageCategory;
  /** The job its calls belong to (modelMove.ts); told from each call when left out. */
  job?: AiJob;
  /** false: calls are sent exactly as written (the caller picks its own models). Default true. */
  modelMove?: boolean;
  /** false: the key given is always used, even when the master key pays (testing a typed key). Default true. */
  masterKey?: boolean;
}

export type CreateOpenAIOptions = ClientOptions & UsageTrackingOptions;

/** Resolves the options actually handed to the SDK (exported for tests). */
export function resolveOpenAIOptions(opts: CreateOpenAIOptions = {}): ClientOptions {
  const { trackUsage: _t, feature: _f, businessAccountId: _b, category: _c, job: _j, modelMove: _m, masterKey: _k, ...sdkOpts } = opts;
  return {
    ...sdkOpts,
    timeout: sdkOpts.timeout ?? DEFAULT_OPENAI_TIMEOUT_MS,
    maxRetries: sdkOpts.maxRetries ?? DEFAULT_OPENAI_MAX_RETRIES,
  };
}

/**
 * `new OpenAI(opts)` with a bounded timeout (60s) and 1 retry unless the caller
 * specifies otherwise, plus automatic usage tracking (see above). Works for
 * OpenAI-compatible endpoints too (e.g. the Gemini `baseURL`).
 */
export function createOpenAI(opts: CreateOpenAIOptions = {}): OpenAI {
  // Only OpenAI itself is known to accept stream_options (a 400 from others, e.g. Gemini), and only
  // its models are moved.
  const isOpenAI = !opts.baseURL || /(^|\/\/)(api\.openai\.com|127\.0\.0\.1|localhost)([:/]|$)/.test(opts.baseURL);
  // Assessment picks its own models (services/answerCheck/ai.ts).
  const movesModels = isOpenAI && opts.modelMove !== false && opts.feature !== "answer_checking";
  const sdkOpts = resolveOpenAIOptions(opts);
  // Whose key pays: worked out again for every call (a change reaches clients built earlier).
  const followsMasterKey = isOpenAI && opts.masterKey !== false;
  const writtenKey = typeof sdkOpts.apiKey === "string" ? sdkOpts.apiKey : (process.env.OPENAI_API_KEY || undefined);
  const payingKey = () => (followsMasterKey ? payingOpenAIKey(writtenKey) : null) || writtenKey;
  let fetchFn = sdkOpts.fetch as any;
  if (followsMasterKey) fetchFn = payingKeyFetch(fetchFn, payingKey);
  if (movesModels) fetchFn = rescuingFetch(fetchFn, payingKey);
  if (movesModels) fetchFn = backupFetch(fetchFn);
  const firstKey = payingKey();
  const client: OpenAI = new OpenAI({
    ...sdkOpts,
    ...(firstKey ? { apiKey: firstKey } : {}),
    ...(fetchFn !== sdkOpts.fetch ? { fetch: fetchFn } : {}),
  });
  // Always instrumented: an opted-out client (trackUsage: false) still goes
  // through the monthly budget check; it just doesn't record usage.
  instrumentClient(client, {
    feature: opts.feature,
    businessAccountId: opts.businessAccountId ?? null,
    category: opts.category,
    origin: callerFile(),
    injectStreamUsage: isOpenAI,
    trackUsage: opts.trackUsage !== false,
    movesModels,
    job: opts.job,
  });
  return client;
}

/** Internal header naming a call's job for backupFetch (removed before the call leaves). */
const JOB_HEADER = "x-chroney-ai-job";
/** Statuses a backup can answer: key refused, quota or rate limit, OpenAI down. */
const BACKUP_STATUSES = new Set([401, 429, 500, 502, 503, 504]);
const BACKUP_URL: Record<string, string> = {
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
};
export const backupStats = { used: 0, failed: 0 };

/** The call's body as the backup provider takes it (Gemini 400s on OpenAI-only settings). */
export function backupBody(body: any, model: string, provider: string): any {
  const b: any = { ...body, model };
  if (provider === "gemini") {
    if (b.max_completion_tokens !== undefined && b.max_tokens === undefined) b.max_tokens = b.max_completion_tokens;
    for (const k of ["max_completion_tokens", "reasoning_effort", "stream_options", "store", "metadata", "prompt_cache_key", "service_tier", "parallel_tool_calls", "user", "verbosity"]) delete b[k];
    // Gemini 2.5+ think, and refuse a temperature other than 1.
    if (/gemini-(2\.[5-9]|[3-9])/.test(model)) delete b.temperature;
  }
  return b;
}

/** fetch that sends a failed chat reply once more to the backup provider. */
function backupFetch(base: FetchLike | undefined): FetchLike {
  const go: FetchLike = (url, init) => (base ?? globalThis.fetch)(url, init);
  return async (url, init) => {
    let job: string | null = null;
    if (init?.headers) {
      const headers = new Headers(init.headers as any);
      job = headers.get(JOB_HEADER);
      if (job) {
        headers.delete(JOB_HEADER);
        init = { ...init, headers };
      }
    }
    const backup = job === "chat" && /\/chat\/completions(\?|$)/.test(String(url)) && typeof init?.body === "string" ? getBackupProvider() : null;
    if (!backup) return go(url, init);
    let failure: string;
    try {
      const res = await go(url, init);
      if (res.ok || !BACKUP_STATUSES.has(res.status)) return res;
      failure = String(res.status);
      // Keep the original answer for the caller if the backup can't help.
      try {
        const answered = await sendToBackup(backup, init, failure);
        if (answered) return answered;
      } catch { /* fall through */ }
      return res;
    } catch (err: any) {
      if (err?.name === "AbortError" || init?.signal?.aborted) throw err;
      failure = err?.code || err?.message || "no answer";
      const answered = await sendToBackup(backup, init, failure).catch(() => null);
      if (answered) return answered;
      throw err;
    }
  };
}

async function sendToBackup(backup: { provider: string; key: string; model: string; url?: string }, init: any, failure: string): Promise<Response | null> {
  let body: any;
  try { body = JSON.parse(init.body); } catch { return null; }
  const headers = new Headers(init.headers as any);
  headers.set("authorization", `Bearer ${backup.key}`);
  for (const h of Array.from(headers.keys())) if (/^(openai-|x-stainless)/i.test(h)) headers.delete(h);
  console.warn(`[AI Backup] chat reply failed at OpenAI (${failure}) — answered by ${backup.provider} ${backup.model}`);
  const res = await (globalThis.fetch)(backup.url ?? BACKUP_URL[backup.provider] ?? BACKUP_URL.gemini, {
    method: "POST",
    headers,
    body: JSON.stringify(backupBody(body, backup.model, backup.provider)),
    signal: init.signal,
  });
  if (res.ok) {
    backupStats.used++;
    return res;
  }
  backupStats.failed++;
  console.error(`[AI Backup] ${backup.provider} also failed (${res.status}): ${(await res.text().catch(() => "")).slice(0, 200)}`);
  return null;
}

type FetchLike = (url: any, init?: any) => Promise<Response>;

/** fetch that sends each call with the key that pays now (the client may have been built before a change). */
function payingKeyFetch(base: FetchLike | undefined, payingKey: () => string | undefined): FetchLike {
  return (url, init) => {
    const key = payingKey();
    if (key) {
      const headers = new Headers(init?.headers as any);
      if (headers.get("authorization") !== `Bearer ${key}`) {
        headers.set("authorization", `Bearer ${key}`);
        init = { ...init, headers };
      }
    }
    return (base ?? globalThis.fetch)(url, init);
  };
}

// ── monthly AI budget (block mode) ───────────────────────────────────────────
//
// When a super admin sets a monthly limit with action "block" and the account's
// month-to-date spend has reached it, every new call made through a client
// built here is refused BEFORE any request is sent to OpenAI, by rejecting with
// AiBudgetExceededError. The decision comes from an in-memory cache owned by
// server/services/aiBudgetService.ts (registered via setAiBudgetGuard), so the
// hot path makes no DB query. Calls with no known business account are never
// blocked, and nothing is blocked while no guard is registered.

export class AiBudgetExceededError extends Error {
  readonly code = "AI_BUDGET_EXCEEDED";
  constructor(
    readonly businessAccountId: string,
    readonly limitUsd: number,
    readonly spentUsd: number,
  ) {
    super(`Monthly AI budget reached for this account ($${spentUsd.toFixed(2)} of $${limitUsd.toFixed(2)})`);
    this.name = "AiBudgetExceededError";
  }
}

/** True for AiBudgetExceededError (also when wrapped as another error's `cause`). */
export function isAiBudgetExceededError(err: unknown): err is AiBudgetExceededError {
  let e: any = err;
  for (let i = 0; e && i < 5; i++, e = e.cause) {
    if (e instanceof AiBudgetExceededError || e?.code === "AI_BUDGET_EXCEEDED") return true;
  }
  return false;
}

export interface AiBudgetDecision {
  blocked: boolean;
  limitUsd?: number;
  spentUsd?: number;
}

export interface AiBudgetGuard {
  /** Synchronous from cache when warm; a promise only while the cache has never loaded. */
  check(businessAccountId: string): AiBudgetDecision | Promise<AiBudgetDecision>;
}

let budgetGuard: AiBudgetGuard | null = null;

export const budgetStats = { blocked: 0, guardErrors: 0 };

/** Registered by aiBudgetService (null unregisters: nothing is blocked). */
export function setAiBudgetGuard(guard: AiBudgetGuard | null): void {
  budgetGuard = guard;
}

// ── usage tracking internals ─────────────────────────────────────────────────

export interface UsageRecord {
  businessAccountId: string;
  category: TrackedUsageCategory;
  model: string;
  tokensInput: number;
  tokensOutput: number;
  tokensInputCached: number;
  tokensInputAudio: number;
  tokensOutputAudio: number;
  /** Input tokens OpenAI charged for remembering (GPT-5.6 and later); left out when none. */
  tokensInputCacheWrite?: number;
  metadata: Record<string, unknown>;
}

export type UsageRecorder = (rec: UsageRecord) => Promise<void>;

const defaultRecorder: UsageRecorder = async (rec) => {
  // Lazy import: aiUsageLogger pulls in the DB; the factory must stay importable without it.
  const { aiUsageLogger } = await import("../services/aiUsageLogger");
  await aiUsageLogger.logUsage(rec);
};

let recorder: UsageRecorder = defaultRecorder;
const pending = new Set<Promise<void>>();

export const usageTrackingStats = {
  recorded: 0,
  skippedNoAccount: 0,
  skippedNoUsage: 0,
  optedOut: 0,
  errors: 0,
};

export function getUsageTrackingStats() {
  return { ...usageTrackingStats };
}

/** Test hook: swap the recorder (null restores the aiUsageLogger one). */
export function __setUsageRecorderForTests(r: UsageRecorder | null): void {
  recorder = r ?? defaultRecorder;
}

/** Waits for in-flight usage writes (tests / shutdown). */
export async function flushUsageRecords(): Promise<void> {
  while (pending.size) await Promise.allSettled(Array.from(pending));
}

interface InstrumentConfig {
  feature?: string;
  businessAccountId: string | null;
  category?: TrackedUsageCategory;
  origin: string;
  injectStreamUsage: boolean;
  /** false: budget check only, no usage recording (default true). */
  trackUsage?: boolean;
  movesModels?: boolean;
  job?: AiJob;
}

type Api = "chat.completions" | "responses" | "embeddings";

interface CallInfo {
  api: Api;
  businessAccountId: string | null;
  feature: string;
  category: TrackedUsageCategory;
  route?: string;
  requestId?: string;
  model: string;
  stream: boolean;
}

interface ExtractedUsage {
  tokensInput: number;
  tokensOutput: number;
  tokensInputCached: number;
  tokensInputAudio: number;
  tokensOutputAudio: number;
  tokensInputCacheWrite?: number;
}

const INSTRUMENTED = Symbol.for("chroney.openaiUsageTracked");

/** Exported for tests: instruments an existing client instance in place. */
export function instrumentClient(client: OpenAI, cfg: InstrumentConfig): OpenAI {
  if ((client as any)[INSTRUMENTED]) return client;
  Object.defineProperty(client, INSTRUMENTED, { value: true });
  patchCreate((client as any).chat?.completions, "chat.completions", cfg, () => (client as any).apiKey);
  patchCreate((client as any).responses, "responses", cfg);
  patchCreate((client as any).embeddings, "embeddings", cfg);
  return client;
}

function patchCreate(resource: any, api: Api, cfg: InstrumentConfig, apiKey?: () => unknown) {
  if (!resource || typeof resource.create !== "function") return;
  const original = resource.create;
  const send = trackedCreateFn(resource, original, api, cfg);
  const tracked = cfg.movesModels && api === "chat.completions"
    ? (body: any, options?: any) => send(planChatBody(body, {
        job: cfg.job,
        accountId: sanitizeId(cfg.businessAccountId) ?? currentBusinessAccountId(),
        apiKey: apiKey?.(),
      }), { ...options, headers: { ...(options?.headers || {}), [JOB_HEADER]: jobOf(body, cfg.job) } })
    : send;
  resource.create = function budgetedCreate(this: unknown, body: any, options?: any) {
    const guard = budgetGuard;
    const accountId = guard ? sanitizeId(cfg.businessAccountId) ?? currentBusinessAccountId() : null;
    if (!guard || !accountId) return tracked(body, options);
    let decision: AiBudgetDecision | Promise<AiBudgetDecision> | null;
    try {
      decision = guard.check(accountId);
    } catch {
      budgetStats.guardErrors++;
      decision = null; // fail open: a broken guard must not take AI down
    }
    if (decision && typeof (decision as Promise<AiBudgetDecision>).then === "function") {
      // Cold cache (first call after start): wait for it once, then decide.
      return (decision as Promise<AiBudgetDecision>)
        .catch((): AiBudgetDecision => { budgetStats.guardErrors++; return { blocked: false }; })
        .then((d) => {
          if (d.blocked) throw budgetError(accountId, d);
          return tracked(body, options);
        });
    }
    const d = decision as AiBudgetDecision | null;
    if (d?.blocked) return Promise.reject(budgetError(accountId, d));
    return tracked(body, options);
  };
}

function budgetError(accountId: string, d: AiBudgetDecision): AiBudgetExceededError {
  budgetStats.blocked++;
  return new AiBudgetExceededError(accountId, d.limitUsd ?? 0, d.spentUsd ?? 0);
}

function trackedCreateFn(resource: any, original: any, api: Api, cfg: InstrumentConfig) {
  return function trackedCreate(body: any, options?: any) {
    const ctx = getRequestContext();
    if (cfg.trackUsage === false) return original.call(resource, body, options);
    if (ctx?.trackUsage === false) {
      usageTrackingStats.optedOut++;
      return original.call(resource, body, options);
    }
    const stream = body?.stream === true;
    const route = currentRoute();
    const info: CallInfo = {
      api,
      businessAccountId: sanitizeId(cfg.businessAccountId) ?? currentBusinessAccountId(),
      feature: cfg.feature || ctx?.feature || `unlabeled:${route && cfg.origin === "unknown" ? route : cfg.origin}`,
      category: cfg.category ?? (api === "embeddings" ? "rag_embeddings" : "chat"),
      route,
      requestId: ctx?.requestId,
      model: typeof body?.model === "string" ? body.model : "unknown",
      stream,
    };

    let callBody = body;
    let injected = false;
    if (stream && api === "chat.completions" && cfg.injectStreamUsage && !body?.stream_options?.include_usage) {
      callBody = { ...body, stream_options: { ...(body.stream_options || {}), include_usage: true } };
      injected = true;
    }

    const p = original.call(resource, callBody, options);
    const onResult = (result: any) => {
      try {
        if (stream) return instrumentStream(result, info, injected);
        info.model = billedModel(info.model, result?.model);
        record(info, extractUsage(api, result?.usage));
      } catch {
        usageTrackingStats.errors++;
      }
      return result;
    };
    // Keep the SDK's APIPromise (withResponse()/asResponse() keep working).
    if (p && typeof p._thenUnwrap === "function") return p._thenUnwrap(onResult);
    return Promise.resolve(p).then(onResult);
  };
}

function instrumentStream(stream: any, info: CallInfo, injected: boolean) {
  if (!stream || typeof stream.iterator !== "function") return stream;
  const makeIterator = stream.iterator;
  stream.iterator = function () {
    return trackedIterator(makeIterator.call(stream), info, injected);
  };
  return stream;
}

async function* trackedIterator(src: AsyncIterator<any>, info: CallInfo, injected: boolean): AsyncGenerator<any> {
  let usage: any = null;
  try {
    // for-await forwards an early break/return to the SDK iterator (aborts the HTTP stream).
    for await (const chunk of { [Symbol.asyncIterator]: () => src }) {
      if (chunk && typeof chunk === "object") {
        if (chunk.model) info.model = billedModel(info.model, chunk.model);
        if (info.api === "responses") {
          if (chunk.response?.usage && /^response\.(completed|incomplete|failed)$/.test(chunk.type || "")) usage = chunk.response.usage;
        } else if (chunk.usage) {
          usage = chunk.usage;
        }
        if (injected) {
          // The usage-only final chunk exists only because we asked for it.
          if (chunk.usage && (!Array.isArray(chunk.choices) || chunk.choices.length === 0)) continue;
          if ("usage" in chunk) delete chunk.usage;
        }
      }
      yield chunk;
    }
  } finally {
    if (usage) {
      try { record(info, extractUsage(info.api, usage)); } catch { usageTrackingStats.errors++; }
    }
  }
}

function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function extractUsage(api: Api, usage: any): ExtractedUsage | null {
  if (!usage || typeof usage !== "object") return null;
  if (api === "responses") {
    return {
      tokensInput: num(usage.input_tokens),
      tokensOutput: num(usage.output_tokens),
      tokensInputCached: num(usage.input_tokens_details?.cached_tokens),
      tokensInputAudio: 0,
      tokensOutputAudio: 0,
    };
  }
  if (api === "embeddings") {
    return {
      tokensInput: num(usage.prompt_tokens ?? usage.total_tokens),
      tokensOutput: 0,
      tokensInputCached: 0,
      tokensInputAudio: 0,
      tokensOutputAudio: 0,
    };
  }
  const written = num(usage.prompt_tokens_details?.cache_write_tokens);
  return {
    ...(written ? { tokensInputCacheWrite: written } : {}),
    tokensInput: num(usage.prompt_tokens),
    tokensOutput: num(usage.completion_tokens),
    tokensInputCached: num(usage.prompt_tokens_details?.cached_tokens),
    tokensInputAudio: num(usage.prompt_tokens_details?.audio_tokens),
    tokensOutputAudio: num(usage.completion_tokens_details?.audio_tokens),
  };
}

function record(info: CallInfo, usage: ExtractedUsage | null) {
  if (!usage || (usage.tokensInput === 0 && usage.tokensOutput === 0)) {
    usageTrackingStats.skippedNoUsage++;
    return;
  }
  if (!info.businessAccountId) {
    usageTrackingStats.skippedNoAccount++;
    if (process.env.OPENAI_USAGE_DEBUG === "1") {
      console.log(`[AIUsage] skipped (no business account): ${info.feature} ${info.model} in:${usage.tokensInput} out:${usage.tokensOutput}`);
    }
    return;
  }
  usageTrackingStats.recorded++;
  const metadata: Record<string, unknown> = {
    feature: info.feature,
    autoTracked: true,
    api: info.api,
    stream: info.stream,
  };
  if (info.route) metadata.route = info.route;
  if (info.requestId) metadata.requestId = info.requestId;
  const p = recorder({
    businessAccountId: info.businessAccountId,
    category: info.category,
    model: info.model,
    ...usage,
    metadata,
  })
    .catch(() => { usageTrackingStats.errors++; })
    .finally(() => { pending.delete(p); });
  pending.add(p);
}

/**
 * Label for the code that called createOpenAI (best effort, from the stack):
 * "server/services/foo.ts:Foo.bar" under tsx; in the esbuild bundle the file is
 * always dist/index.js, so only the (preserved) function name is kept.
 */
function callerFile(): string {
  const stack = new Error().stack || "";
  for (const line of stack.split("\n").slice(1)) {
    // "at fn (/path with spaces/file.ts:1:2)" or "at /path/file.ts:1:2"
    const m = line.match(/^\s*at (?:async )?(?:(.+?) \((.+):\d+:\d+\)|(.+):\d+:\d+)\s*$/);
    if (!m) continue;
    const fn = (m[1] || "").replace(/^new /, "").replace(/^Object\./, "");
    const file = (m[2] || m[3] || "").replace(/^file:\/\//, "");
    // In the bundle everything is dist/index.js, this file's own functions included.
    if (/^(callerFile|createOpenAI)$/.test(fn)) continue;
    if (/openaiClient\.[cm]?[jt]s$/.test(file) || file.includes("node_modules") || file.startsWith("node:")) continue;
    const idx = file.lastIndexOf("/server/");
    const rel = idx >= 0 ? file.slice(idx + 1) : "";
    if (rel) return fn && fn !== "<anonymous>" ? `${rel}:${fn}` : rel;
    return fn && fn !== "<anonymous>" ? fn : "unknown";
  }
  return "unknown";
}
