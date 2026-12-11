/**
 * Journey texts sent to people: the person's name filled in, and requests for a call spotted.
 *
 * Live WhatsApp chats (Jaro, Dec 2026) sent "Thanks, ! 😊 You're all set" to people whose name the
 * journey never asked, and answered "Talk to a counsellor" taps with a plain goodbye.
 */

const NAME_FIELDS = ["name", "full_name", "fullName", "first_name", "firstName", "customer_name", "customerName", "student_name", "studentName"];
const NAME_PLACEHOLDER = /\{\{?\s*(?:name|first[_ ]?name|full[_ ]?name|customer[_ ]?name|student[_ ]?name)\s*\}?\}/gi;

/** The person's first name from what the journey collected (or the WhatsApp profile name), if it looks like a name. */
export function firstNameFrom(data: Record<string, any> | null | undefined, profileName?: string | null): string {
  const raw = NAME_FIELDS.map(f => data?.[f]).find(v => typeof v === "string" && v.trim()) || profileName || "";
  const first = String(raw).trim().split(/\s+/)[0] || "";
  // Only real-looking names: letters (any script), 2–20 long.
  if (!new RegExp("^\\p{L}[\\p{L}\\p{M}.'-]{1,19}$", "u").test(first)) return "";
  return first.charAt(0).toUpperCase() + first.slice(1);
}

/**
 * Fills {name} / {{name}} / {first_name} with the person's first name; without a name the
 * placeholder goes and the sentence still reads well ("Thanks, {name}!" → "Thanks!").
 * Also mends texts saved with the name already missing ("Thanks, !" → "Thanks!").
 */
export function personaliseFlowText(text: string, data?: Record<string, any> | null, profileName?: string | null): string {
  if (!text) return text;
  const name = firstNameFrom(data, profileName);
  let out = text.replace(NAME_PLACEHOLDER, name);
  out = out
    .replace(/[ \t]*,[ \t]*([!.?])/g, "$1")      // "Thanks, !" → "Thanks!"
    .replace(new RegExp("(\\p{L})[ \\t]+([!?.,])(?=\\s|$)", "gu"), "$1$2") // "Hi !" → "Hi!"
    .replace(/\b(Hi|Hello|Hey|Dear|Thanks|Thank you)[ \t]*,[ \t]*,/gi, "$1,")
    .replace(/[ \t]{2,}/g, " ");
  return out;
}

/** Someone asking to be called / to talk to a counsellor or expert (typed, or the title of a tapped option). */
export function isCallbackRequest(text: string): boolean {
  const t = (text || "").toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.length > 160) return false;
  if (/\b(don'?t|do not|no|never|mat|nahi|nahin)\s+(call|phone|contact)/.test(t)) return false;
  return (
    /\b(call ?back|call me|give me a call|call kar|call karo|call kijiye|call kare|phone kar|phone karo|ring me)\b/.test(t) ||
    /\b(talk|speak|connect|chat|baat)\b.{0,25}\b(counsell?or|councell?or|counsel+er|counselor|expert|advisor|adviser|agent|executive|someone|person|human|team|representative|admission (team|officer|expert))\b/.test(t) ||
    /\b(counsell?or|counselor|councell?or|expert|advisor|adviser)\b.{0,20}\b(call|talk|speak|connect|baat|chahiye|needed|please)\b/.test(t) ||
    /^(talk|speak) to (a |an |the )?(counsell?or|counselor|expert|advisor)/.test(t) ||
    /\b(request|book|schedule) (a )?(call ?back|call)\b/.test(t) ||
    /(कॉल|फोन|फ़ोन).{0,10}(करो|करें|कीजिए|कर दो|चाहिए)|काउंसलर/.test(text || "")
  );
}

export const CALLBACK_CONFIRMATION = "Thank you! A counsellor will call you shortly on this number. Meanwhile, feel free to ask me anything here.";

/** The journey's own closing text already tells them about a call. */
export function mentionsCall(text: string): boolean {
  return /\b(call|counsell?or|counselor|expert|reach out|get in touch|contact you)\b|कॉल|फोन/i.test(text || "");
}
