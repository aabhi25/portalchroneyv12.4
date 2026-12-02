/**
 * Whose OpenAI key pays (Super Admin › AI providers › Keys):
 *   - "own":     each account's own key (an account without one uses the server's key);
 *   - "missing": the master key for accounts without their own key (instead of the server's key);
 *   - "all":     the master key for every account, over their own keys (kept, used again when off).
 * createOpenAI (openaiClient.ts) applies it to every OpenAI call at the moment it is sent, so cached
 * clients follow a change too; voice and phone calls get it through getBusinessAccountOpenAIKey.
 * Kept free of DB imports; services/masterKeySettings.ts loads the saved choice.
 */
export const KEY_MODES = ["own", "missing", "all"] as const;
export type KeyMode = (typeof KEY_MODES)[number];

let mode: KeyMode = "own";
let masterKey: string | null = null;

export function setMasterKeyState(next: { mode: KeyMode; key: string | null }): void {
  mode = next.mode;
  masterKey = next.key?.trim() || null;
}

export function getKeyMode(): KeyMode {
  return masterKey ? mode : "own";
}

const serverKey = () => process.env.OPENAI_API_KEY || process.env.AI_INTEGRATIONS_OPENAI_API_KEY || "";

/**
 * The key that pays for a call made with `accountKey` (the account's own key, or the server's key
 * when the account has none, or nothing).
 */
export function payingOpenAIKey(accountKey: string | null | undefined): string | null {
  const key = typeof accountKey === "string" ? accountKey.trim() : "";
  if (!masterKey || mode === "own") return key || null;
  if (mode === "all") return masterKey;
  return !key || key === serverKey() ? masterKey : key;
}

// ── the backup for chat replies ─────────────────────────────────────────────

export interface BackupProvider { provider: "gemini" | "openai"; key: string; model: string; /** Tests only. */ url?: string }
let backup: BackupProvider | null = null;

/** On only with a key; null switches it off. */
export function setBackupProvider(next: BackupProvider | null): void {
  backup = next && next.key.trim() ? { ...next, key: next.key.trim() } : null;
}

export function getBackupProvider(): BackupProvider | null {
  return backup;
}

/** Google retired the Gemini 1.5 models: a backup saved with one answers with 2.5 Flash. */
export function liveGeminiModel(model: string | null | undefined): string {
  const m = (model || "").trim();
  return !m || /^gemini-1\./.test(m) ? "gemini-2.5-flash" : m;
}

/** Tests only. */
export function __resetMasterKeyForTests(): void {
  mode = "own";
  masterKey = null;
  backup = null;
}
