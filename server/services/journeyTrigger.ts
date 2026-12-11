/**
 * When a visitor's message may start a website journey (form), and when the AI should answer the
 * message first.
 *
 * Live chats (Jaro, Dec 2026) showed the journey swallowing real questions: trigger words were
 * matched as plain text ("hi" inside "which", "nahi", "this"), checked on every message of a chat,
 * and a visitor asking "What is the course fee?" got the journey's welcome menu instead of the fee.
 */

/** Words that are only a greeting / an acknowledgement: as a trigger they need the whole message to be just that. */
const GENERIC_TRIGGER_WORDS = new Set([
  'hi', 'hii', 'hiii', 'hello', 'helo', 'hey', 'heyy', 'hlo', 'hy', 'hyy',
  'yes', 'y', 'ya', 'yeah', 'yup', 'ok', 'okay', 'okk', 'k', 'no', 'haan', 'ha', 'han', 'ji', 'hmm',
  'thanks', 'thank you', 'good morning', 'good evening', 'namaste',
]);

function normalise(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKC')
    // Emoji and punctuation become spaces, letters/digits of every script stay.
    .replace(new RegExp('[^\\p{L}\\p{N}\\p{M}&+]+', 'gu'), ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function words(text: string): string[] {
  const n = normalise(text);
  return n ? n.split(' ') : [];
}

export function isGenericTriggerWord(keyword: string): boolean {
  return GENERIC_TRIGGER_WORDS.has(normalise(keyword));
}

/**
 * Does the trigger word (or phrase) appear in the message? Whole words only, any order for a
 * phrase ("mba online" matches "Online MBA"). A greeting-like trigger ("hi", "yes") only matches a
 * message that is just that greeting.
 */
export function triggerMatches(message: string, keyword: string): boolean {
  const kw = words(keyword);
  if (kw.length === 0) return false;
  const msg = words(message);
  if (msg.length === 0) return false;
  if (GENERIC_TRIGGER_WORDS.has(kw.join(' '))) {
    // "Hi", "hi!!", "Hi there", "hello sir" — a greeting, not a sentence that happens to contain it.
    return msg.length <= kw.length + 2 && kw.every((w, i) => msg[i] === w);
  }
  const set = new Set(msg);
  return kw.every(w => set.has(w) || (w.length >= 3 && msg.some(m => m === `${w}s` || `${m}s` === w)));
}

const QUESTION_WORDS = /^(what|whats|how|when|where|which|who|why|is|are|can|could|do|does|did|will|would|should|shall|may|kya|kitni|kitna|kitne|kab|kaise|kaha|kahan|kaun|kyu|kyon|konsa|kaunsa|kis|tell|explain|share|send|give|provide|need|want|please|pls|plz)$/;
const INFO_WORDS = /\b(fee|fees|feez|cost|costs|price|pricing|emi|emis|loan|instal+ments?|scholarships?|discount|duration|years?|months?|eligib\w*|criteria|syllabus|curriculum|subjects?|placements?|salary|jobs?|ugc|aicte|naac|approved|approval|valid|recogni\w*|accredit\w*|admissions?|deadline|last date|exams?|entrance|brochure|documents?|batch|session|intake|classes|lectures|certificate|campus|offline|refund|hostel)\b/;

/**
 * The visitor asked something the AI should answer (a question, or a request for information),
 * rather than just picking a topic or greeting. A number reply to a numbered menu the bot just
 * showed ("1" under "1. Fees Details 2. No-Cost EMI …") counts too: the AI reads that menu.
 */
export function asksSomething(message: string, lastBotText?: string | null): boolean {
  const raw = message.trim();
  if (!raw) return false;
  const n = normalise(raw);
  const w = n ? n.split(' ') : [];
  if (/^\d{1,2}$/.test(n)) {
    return !!lastBotText && new RegExp(`(^|\\s)${n}[.)]\\s*\\S`).test(lastBotText);
  }
  if (w.length === 0) return false;
  if (GENERIC_TRIGGER_WORDS.has(n)) return false;
  if (raw.includes('?')) return true;
  if (QUESTION_WORDS.test(w[0])) return w.length >= 2;
  return INFO_WORDS.test(n);
}

/** A short command-like message ("check eligibility", "MBA brochure") rather than a sentence or a question. */
export function isShortCommand(message: string): boolean {
  const w = words(message);
  return w.length > 0 && w.length <= 4 && !message.includes('?') && !QUESTION_WORDS.test(w[0]);
}

/**
 * "1" typed under a numbered list the bot just showed ("1. Fees Details / 2. No-Cost EMI …"):
 * the text of that item, so the AI answers "Fees Details" rather than reading "1" as a (bad)
 * mobile number. Looks at the bot's latest bubbles, newest first, and uses the newest one that
 * has a numbered list (opening nudges often show two lists; the last one shown is the one under
 * the visitor's eyes). Null when the message isn't a bare number or no list has that number.
 */
export function numberedListPick(message: string, recentBotTexts: Array<string | null | undefined>): string | null {
  const m = message.trim().match(/^(\d{1,2})[.)]?$/);
  if (!m) return null;
  const n = Number(m[1]);
  for (let i = recentBotTexts.length - 1; i >= 0; i--) {
    const items = numberedItems(recentBotTexts[i] || '');
    if (items.size === 0) continue;
    return items.get(n) ?? null;
  }
  return null;
}

function numberedItems(text: string): Map<number, string> {
  const items = new Map<number, string>();
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(\d{1,2})[.)]\s+(.+?)\s*$/);
    if (!m) continue;
    const label = m[2].replace(/\*\*/g, '').replace(/[\s.:;,–-]+$/, '').trim();
    if (label && !items.has(Number(m[1]))) items.set(Number(m[1]), label);
  }
  // A single "1." line is a sentence, not a menu.
  return items.size >= 2 ? items : new Map();
}

/**
 * A "yes" / "ok" / "no" that answers the question the AI just asked ("Are you exploring it for
 * career growth?" → "Yes") — not a request to start a form. A bubble that itself says
 * 'Reply "YES" and our team will assist you' still lets "yes" start the form.
 */
export function answersBotQuestion(message: string, lastBotText?: string | null): boolean {
  if (!lastBotText) return false;
  const n = normalise(message);
  if (!n || !GENERIC_TRIGGER_WORDS.has(n)) return false;
  if (/\breply\s+(with\s+)?["'“‘]?\s*(yes|ok|hi)\b/i.test(lastBotText)) return false;
  // The question has to be at the end of the bubble (its last ~two sentences).
  return lastBotText.trim().slice(-220).includes('?');
}
