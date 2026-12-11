/**
 * Typed answers to a menu question (WhatsApp list / buttons, website choice steps).
 *
 * People often type an option instead of tapping it: "marketing" for "Marketing Management",
 * "no thank you" for "No, Thank You", "1" for the first option, "HR wala", "manav sansadhan".
 * Live chats (Jaro, Dec 2026) treated all of these as off-topic and asked again.
 */
import { createOpenAI } from "../lib/openaiClient";

export interface ChoiceOption { id: string; title: string; value?: string | null }

const SYNONYMS: Array<[RegExp, string]> = [
  [/\bmgmt\b|\bmgt\b/g, "management"],
  [/\bhr\b|\bhrm\b/g, "human resource"],
  [/\bresources\b/g, "resource"],
  [/\bscm\b/g, "supply chain"],
  [/\bib\b/g, "international business"],
  [/\bba\b(?= analytics)|\bbusiness analytic\b/g, "business analytics"],
  [/\bops\b/g, "operations"],
  [/\bai ?ml\b/g, "ai ml"],
  [/\bfinal yr\b/g, "final year"],
  [/\bpls\b|\bplz\b/g, "please"],
  [/\bthanks\b|\bthanku\b|\bthank u\b|\bthnx\b/g, "thank you"],
  [/\bcounselor\b|\bcounseller\b|\bcouncellor\b|\bcouncillor\b/g, "counsellor"],
  [/\bfees\b|\bfee structure\b/g, "fee"],
  [/\bdetail\b/g, "details"],
];

export function normaliseChoice(text: string): string {
  let t = (text || "")
    .toLowerCase()
    .normalize("NFKC")
    .replace(/&/g, " and ")
    .replace(new RegExp("[^\\p{L}\\p{N}\\p{M}]+", "gu"), " ")
    .replace(/\s+/g, " ")
    .trim();
  for (const [re, to] of SYNONYMS) t = t.replace(re, to);
  return t.replace(/\s+/g, " ").trim();
}

const FILLER = new Set(["i", "im", "am", "a", "an", "the", "want", "wanna", "need", "would", "like", "to", "in", "for", "my", "me", "please", "option", "choose", "select", "is", "it", "of", "and", "mujhe", "chahiye", "wala", "wali"]);

function contentWords(t: string): string[] {
  return t.split(" ").filter(w => w && !FILLER.has(w));
}

/**
 * The option a typed answer clearly names, without AI: exact text, an option number, or words that
 * fit exactly one option. null when it is not clear.
 */
export function matchChoiceLocally<T extends ChoiceOption>(message: string, options: T[]): T | null {
  if (!options.length) return null;
  const raw = (message || "").trim();
  if (!raw) return null;
  const msg = normaliseChoice(raw);
  if (!msg) return null;
  const labels = options.map(o => [normaliseChoice(o.title), normaliseChoice(o.value || ""), normaliseChoice(o.id)] as const);

  const exact = options.filter((_, i) => labels[i].some(l => l && l === msg));
  if (exact.length === 1) return exact[0];

  // "1", "2." , "option 3", "3rd"
  const num = msg.match(/^(?:option |no |number )?(\d{1,2})(?:st|nd|rd|th)?$/);
  if (num) {
    const n = Number(num[1]);
    return n >= 1 && n <= options.length ? options[n - 1] : null;
  }

  const msgWords = contentWords(msg);
  if (!msgWords.length || msgWords.length > 8) return null;
  const msgSet = new Set(msgWords);

  // Everything the person typed is part of one option ("marketing" → "Marketing Management").
  const contains = options.filter((_, i) => labels[i].some(l => {
    if (!l) return false;
    const words = new Set(contentWords(l));
    return msgWords.every(w => words.has(w));
  }));
  if (contains.length === 1) return contains[0];

  // One option's words all appear in what they typed ("I want finance please" → "Finance").
  const within = options.filter((_, i) => labels[i].some(l => {
    const words = contentWords(l);
    return words.length > 0 && words.every(w => msgSet.has(w));
  }));
  if (within.length === 1) return within[0];
  if (within.length > 1) {
    // The longest option wins only when it is strictly the most specific ("Business Analytics" over "Business").
    const sized = within.map(o => ({ o, n: contentWords(normaliseChoice(o.title)).length })).sort((a, b) => b.n - a.n);
    if (sized[0].n > sized[1].n) return sized[0].o;
  }
  return null;
}

/**
 * Ask the AI which option a typed answer means (other words, spelling mistakes, Hindi / Hinglish /
 * other Indian languages). Returns an option only when the model is sure; never guesses on a
 * question or an unrelated message.
 */
export async function matchChoiceWithAI<T extends ChoiceOption>(opts: {
  businessAccountId: string;
  apiKey: string;
  question: string;
  message: string;
  options: T[];
}): Promise<T | null> {
  const { businessAccountId, apiKey, question, message, options } = opts;
  if (!options.length || !message.trim() || message.length > 200) return null;
  const list = options.map((o, i) => `${i + 1}. ${o.title}${o.value && o.value !== o.title ? ` (${o.value})` : ""}`).join("\n");
  const prompt = `A customer was asked a multiple-choice question on WhatsApp/website chat and typed a reply instead of tapping an option.

QUESTION: "${question.slice(0, 600)}"
OPTIONS:
${list}

CUSTOMER TYPED: "${message}"

Which option does the customer mean? They may use other words, short forms, spelling mistakes, Hindi, Hinglish or another language (e.g. "manav sansadhan" = Human Resource, "HR wala" = Human Resource Management, "nahi" = No).
- Pick an option ONLY if the reply clearly means exactly one option.
- If the reply is a question, a request (e.g. "send fees", "call me"), unrelated, or could mean several options, answer 0.
Return ONLY JSON: {"option": <number, 0 if none>, "sure": true|false}`;
  try {
    const client = createOpenAI({ businessAccountId, apiKey, timeout: 8000 });
    const res = await client.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
      temperature: 0,
      max_tokens: 30,
      response_format: { type: "json_object" },
    });
    const parsed = JSON.parse(res.choices[0]?.message?.content || "{}");
    const n = Number(parsed.option);
    if (parsed.sure === true && Number.isInteger(n) && n >= 1 && n <= options.length) return options[n - 1];
  } catch (err: any) {
    console.warn("[Choice match] AI option match failed:", err?.message || err);
  }
  return null;
}

/** Worth asking the AI: short enough to be an answer, not obviously a question. */
export function mayBeTypedChoice(message: string): boolean {
  const t = (message || "").trim();
  if (!t || t.length > 80 || t.includes("?")) return false;
  return t.split(/\s+/).length <= 6;
}
