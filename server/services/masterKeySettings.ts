/**
 * Loads whose OpenAI key pays (master_ai_settings.key_mode + the master key) and the backup for
 * chat replies into
 * server/lib/masterKey.ts at start-up, every 30 s and right after a change, so every server
 * process follows a change without a restart.
 */
import { liveGeminiModel, setBackupProvider, setMasterKeyState, type KeyMode, KEY_MODES } from "../lib/masterKey";

const REFRESH_MS = 30_000;

/** Saved mode; rows saved before modes existed: master switch on = "all", off = "own". */
export function keyModeOf(row: { keyMode?: string | null; masterEnabled?: boolean | null } | null): KeyMode {
  if (row?.keyMode && (KEY_MODES as readonly string[]).includes(row.keyMode)) return row.keyMode as KeyMode;
  return row?.masterEnabled ? "all" : "own";
}

export async function loadMasterKey(): Promise<void> {
  const { storage } = await import("../storage");
  const row = await storage.getMasterAiSettings();
  setMasterKeyState({ mode: keyModeOf(row), key: row?.primaryApiKey ?? null });
  const provider = row?.fallbackProvider === "openai" ? "openai" : "gemini";
  setBackupProvider(row?.fallbackEnabled && row.fallbackApiKey
    ? { provider, key: row.fallbackApiKey, model: provider === "gemini" ? liveGeminiModel(row.fallbackModel) : (row.fallbackModel || "gpt-6-luna") }
    : null);
}

export async function startMasterKeySettings(): Promise<void> {
  // A failed read keeps the choice as it was.
  const refresh = () => loadMasterKey().catch((err) => console.warn("[MasterKey] settings not read:", err?.message || err));
  await refresh();
  setInterval(refresh, REFRESH_MS).unref();
}
