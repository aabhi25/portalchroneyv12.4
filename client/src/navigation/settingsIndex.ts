/**
 * Search over single settings inside a settings screen (not just the screens): each entry opens
 * its screen with ?find=<id>, which scrolls to the card marked data-find="<id>" and rings it.
 * `also` holds old names and the words people use for it, so "message nudges", "proactive" or
 * "auto open" all land on the right card.
 */
import type { HubAccess, HubAreaId } from "./hubAreas";

export interface SettingsIndexEntry {
  /** The data-find mark on the card. */
  id: string;
  label: string;
  area: HubAreaId;
  /** The settings item (screen) it lives on. */
  item: string;
  /** Old names and other words for it. */
  also: string;
  /** Only when this is true for the viewer. */
  visible?: (a: HubAccess) => boolean;
}

const w = (id: string, item: string, label: string, also: string, visible?: (a: HubAccess) => boolean): SettingsIndexEntry =>
  ({ id, area: "website", item, label, also, visible });

export const SETTINGS_INDEX: SettingsIndexEntry[] = [
  w("appearance-colours", "appearance", "Colours & header text", "colors branding theme gradient header title brand colour"),
  w("appearance-button", "appearance", "Chat button style", "button style animation pill bubble launcher icon"),
  w("appearance-size", "appearance", "Size & position", "widget size width height position bottom left right offset"),
  w("appearance-launcher", "appearance", "Open from your own button", "widget launcher custom button"),
  w("avatar-picture", "avatar", "Assistant picture", "avatar photo image icon chat avatar"),
  w("avatar-animated", "avatar", "Animated characters", "animated avatar character boy girl elephant cartoon mascot blink walk lively moving"),
  w("avatar-motion", "avatar", "How lively the character is", "character movement sounds activities just blinks animation calm quiet"),
  w("voice-modes", "voice", "Chat and voice modes", "chat modes voice only voice mode talk"),
  w("voice-input", "voice", "Voice input", "hold to talk push to talk turn taking noisy"),
  w("voice-selection", "voice", "Voice", "voice selection speaker sound accent"),
  w("voice-style", "voice", "Voice orb style", "voice mode style orb circle"),
  w("welcome-message", "behaviour", "Welcome message", "greeting first message hello intro"),
  w("welcome-personality", "behaviour", "Personality", "ai personality tone friendly professional"),
  w("welcome-length", "behaviour", "Reply length", "response length short long concise"),
  w("welcome-languages", "behaviour", "Language picker", "language selector languages hindi translate"),
  w("starters-list", "starters", "Starter questions", "ai conversation starters suggested questions quick questions chips"),
  w("popups-auto-open", "popups", "Chat opens by itself", "auto-open auto open chat open automatically popup open frequency"),
  w("popups-opening-sound", "popups", "Opening sound", "sound chime ding notification sound open sound"),
  w("popups-bubble", "popups", "Nudges above the chat button", "bubble by the chat button proactive engagement proactive bubble proactive nudge message nudges nudges teaser tooltip"),
  w("popups-simple-bubble", "popups", "Quick tips", "simple bubble proactive engagement proactive messages tips message sequence"),
  w("popups-chat-messages", "popups", "Opening messages", "chat messages message nudges timed messages chat nudges first messages"),
  w("popups-row-starters-on-button", "popups", "Starter questions above the chat button", "show on chat bubble starters on pill suggested questions on button"),
  w("popups-center", "popups", "Banner in the middle", "center banner centre banner popup modal overlay"),
  w("popups-second", "popups", "Second banner", "re-engagement banner reengagement second popup"),
  w("popups-inactivity", "popups", '"Still there?" message', "inactivity nudge idle message no reply still there"),
  w("shopping-carousel", "shopping", "Product cards", "product carousel cards products slider"),
  w("shopping-quick-browse", "shopping", "Quick browse buttons", "quick browse categories buttons"),
  w("shopping-compare", "shopping", "Compare products", "product comparison compare"),
  w("shopping-whatsapp", "shopping", "Order on WhatsApp", "whatsapp ordering order button"),
  w("shopping-cart", "shopping", "Add to cart button", "add to cart basket"),
  w("shopping-try-on", "shopping", "Virtual try-on", "try on virtual try-on"),
  w("shopping-visual-search", "shopping", "Photo search match", "visual product search image search photo threshold similarity"),
  w("shopping-product-page", "shopping", "On product pages", "product page ai mode product page mode"),
  w("install-code", "install", "Embed code", "website integration install script snippet embed code wordpress shopify"),
];

export function readFindParam(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("find");
}

export type PopupSection = "auto-open" | "bubble" | "center" | "second" | "inactivity";

/** Which Pop-ups section must be open for a ?find= mark to be on screen. */
export function popupSectionForFind(find: string | null): PopupSection | null {
  switch (find) {
    case "popups-auto-open":
    case "popups-opening-sound":
      return "auto-open";
    case "popups-bubble":
    case "popups-simple-bubble":
    case "popups-chat-messages":
      return "bubble";
    case "popups-center":
      return "center";
    case "popups-second":
      return "second";
    case "popups-inactivity":
      return "inactivity";
    default:
      return null;
  }
}

/** Every word must appear in the label, place or other words. */
export function matchesWords(words: string[], ...texts: (string | undefined)[]): boolean {
  const hay = texts.filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => hay.includes(word));
}

export function searchWords(q: string): string[] {
  return q.trim().toLowerCase().split(/\s+/).filter(Boolean);
}
