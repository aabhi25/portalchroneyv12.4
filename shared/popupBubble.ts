/**
 * The bubble above the closed chat button (Website chat › Settings › Pop-ups). Two kinds share the
 * spot and only one runs at a time (public/widget.js): a Simple bubble (proactiveNudge*: a short
 * tip, clicking opens a new chat) and Chat messages (messageNudge*: up to 3 messages that become
 * the start of the chat). There is no column for the choice: it is read from the two switches,
 * so every account keeps exactly what its visitors saw before this screen existed.
 */
import { hasMessageNudgeText, normalizeMessageNudgeItems, type MessageNudgeItem } from "./messageNudges";

export type BubbleStyle = "off" | "simple" | "chat";

const on = (v: unknown) => v === true || v === "true";

/** Chat messages win while their switch is on (the widget skips the Simple bubble then). */
export function bubbleStyleOf(s: { messageNudgeEnabled?: unknown; proactiveNudgeEnabled?: unknown }): BubbleStyle {
  if (on(s.messageNudgeEnabled)) return "chat";
  // The Simple bubble's switch is on unless it was turned off ("true" by default).
  if (s.proactiveNudgeEnabled === undefined || s.proactiveNudgeEnabled === null) return "simple";
  return on(s.proactiveNudgeEnabled) ? "simple" : "off";
}

/** The two switches for a choice. Choosing one style switches the other off. */
export function bubbleSwitchesFor(style: BubbleStyle): { messageNudgeEnabled: boolean; proactiveNudgeEnabled: boolean } {
  return { messageNudgeEnabled: style === "chat", proactiveNudgeEnabled: style === "simple" };
}

/**
 * A group's choice in its Extra settings, published to every account in the group.
 * "own" leaves each account's bubble as it is.
 */
export type GroupBubbleStyle = "own" | "chat" | "off";

/** Groups saved before the choice existed: Chat messages if they were on and written, else each account's own. */
export function groupBubbleStyleOf(g: { bubbleStyle?: string | null; messageNudgeEnabled?: unknown; messageNudgeItems?: unknown }): GroupBubbleStyle {
  if (g.bubbleStyle === "own" || g.bubbleStyle === "chat" || g.bubbleStyle === "off") return g.bubbleStyle;
  return on(g.messageNudgeEnabled) && hasMessageNudgeText(g.messageNudgeItems) ? "chat" : "own";
}

/**
 * What publishing a group's bubble choice writes to each member account's widget settings:
 * "chat" sends the group's Chat messages and switches them on (only when some are written, since
 * none would show nothing), "off" switches both kinds off, "own" changes nothing.
 */
export function groupBubblePublishFields(style: GroupBubbleStyle, items: unknown): {
  messageNudgeEnabled?: string; proactiveNudgeEnabled?: string; messageNudgeItems?: MessageNudgeItem[];
} {
  if (style === "off") return { messageNudgeEnabled: "false", proactiveNudgeEnabled: "false" };
  if (style === "chat" && hasMessageNudgeText(items)) return { messageNudgeEnabled: "true", messageNudgeItems: normalizeMessageNudgeItems(items) };
  return {};
}
