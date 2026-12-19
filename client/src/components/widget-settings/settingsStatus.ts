import { bubbleStyleOf } from "@shared/popupBubble";
import { normalizeMessageNudgeItems } from "@shared/messageNudges";

const on = (v: unknown) => v === true || v === "true";
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function startersOf(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((s) => typeof s === "string" && s.trim());
  if (typeof raw !== "string" || !raw.trim()) return [];
  try { return startersOf(JSON.parse(raw)); } catch { return []; }
}

/**
 * One grey line under some items on the Website chat settings home, from the saved settings,
 * so a business sees what is on without opening each screen.
 */
export function websiteSettingsStatus(s: Record<string, unknown> | undefined): Record<string, { text: string; warning?: boolean }> {
  if (!s) return {};
  const out: Record<string, { text: string; warning?: boolean }> = {};

  const style = bubbleStyleOf(s);
  const chatWritten = normalizeMessageNudgeItems(s.messageNudgeItems).filter((i) => i.message.trim()).length;
  const autoOpen = s.autoOpenChat && s.autoOpenChat !== "off" && s.autoOpenChat !== "false";
  const others = [autoOpen, on(s.centerBannerEnabled), on(s.reengagementBannerEnabled), on(s.inactivityNudgeEnabled), on(s.showStartersOnPill)].filter(Boolean).length;
  const bubble = style === "off" ? "No nudges" : style === "simple" ? "Quick tips" : chatWritten ? `Opening messages (${chatWritten})` : "Opening messages, none written";
  out.popups = { text: `${bubble}${others ? ` · ${plural(others, "more pop-up")} on` : ""}`, warning: style === "chat" && !chatWritten };

  const starters = startersOf(s.conversationStarters);
  out.starters = !on(s.conversationStartersEnabled ?? "true") ? { text: "Off" } : { text: starters.length ? plural(starters.length, "question") : "None written yet" };

  if (s.chatMode === "voice-only") out.voice = { text: "Voice only" };
  else if (s.chatMode === "chat-only") out.voice = { text: "Voice off" };
  return out;
}
