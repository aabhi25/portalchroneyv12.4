/**
 * What an LOS / CRM reply means, in plain words: used for the WhatsApp message to the staff
 * member who shared the lead, and for the reason shown on the lead in the portal.
 * Never names the lender — it is always "your LOS".
 */

export type LosReplyCode =
  | "name_mismatch"
  | "gender_missing"
  | "invalid_scheme"
  | "loan_amount"
  | "store_login"
  | "store_setup"
  | "temporary"
  | "other";

export interface LosReply {
  code: LosReplyCode;
  /** Plain-language reason. */
  reason: string;
  /** What the staff member should do. */
  whatToDo: string;
  /** What the admin should do (shown on the lead in the portal). */
  adminWhatToDo: string;
  /** Only the admin can fix it (store setup, scheme list). */
  forAdmin: boolean;
  /** A problem on the LOS side (server error, timeout) — not the lead's details. */
  temporary: boolean;
}

/** The LOS's own words, without our error code prefix, HTTP status and retry notes. */
export function cleanLosText(raw: string | null | undefined): string {
  return String(raw || "")
    .replace(/^CRM_SYNC_ERROR\[[^\]]*\]:\s*/i, "")
    .replace(/\s*\(gave up after \d+ attempts[^)]*\)/i, "")
    .replace(/\s*\(HTTP \d+[^)]*\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

const TECHNICAL = /\b(SQL|mysql|Connection:|Host:|Database:|Array to string|stack|exception|ECONN|ETIMEDOUT|socket|gateway|Service Unavailable|Internal Server Error)\b/i;

export function describeLosReply(raw: string | null | undefined): LosReply {
  const text = String(raw || "");
  const clean = cleanLosText(text);
  const kind = (/^CRM_SYNC_ERROR\[([^\]]*)\]/i.exec(text)?.[1] || "").toLowerCase();

  if (/name\s*mismatch/i.test(clean) && /pan/i.test(clean)) {
    return { code: "name_mismatch", reason: "the name doesn't match the PAN records.", whatToDo: "check the name on the PAN card and share the lead again.", adminWhatToDo: "Check the customer's name against the PAN card, correct it, then use Sync.", forAdmin: false, temporary: false };
  }
  if (/gender/i.test(clean)) {
    return { code: "gender_missing", reason: "the customer's gender is missing.", whatToDo: "share the lead again with a clear photo of the Aadhaar front (gender is printed there).", adminWhatToDo: "Re-read the Aadhaar (or add the gender), then use Sync.", forAdmin: false, temporary: false };
  }
  if (/scheme/i.test(clean) && /loan\s*amount|amount/i.test(clean)) {
    return { code: "loan_amount", reason: "this EMI scheme doesn't allow this loan amount.", whatToDo: "share the lead again with a different amount or scheme.", adminWhatToDo: "Change the loan amount or EMI scheme, then use Sync.", forAdmin: false, temporary: false };
  }
  if (/invalid\s*scheme|scheme\s*code/i.test(clean)) {
    return { code: "invalid_scheme", reason: "the EMI scheme chosen isn't active in your LOS.", whatToDo: "share the lead again with another scheme. Your admin has been told to check this scheme.", adminWhatToDo: "Check this scheme ID in Dealers & Stores with your LOS team.", forAdmin: true, temporary: false };
  }
  if (/not\s*authori[sz]ed|forbidden|invalid\s*(checksum|sid|secret)/i.test(clean)) {
    return { code: "store_login", reason: "this store isn't set up correctly in your LOS (its SID or secret wasn't accepted).", whatToDo: "nothing needed from you. Your admin has been told, and the lead will be sent again once it's fixed.", adminWhatToDo: "Check this store's SID and secret in Dealers & Stores, then use Send again there.", forAdmin: true, temporary: false };
  }
  if (kind === "store_not_mapped" || /dealers\s*&\s*stores|no SID\/secret|matched store credential/i.test(clean)) {
    return { code: "store_setup", reason: "this store isn't set up for your LOS yet.", whatToDo: "nothing needed from you. Your admin has been told.", adminWhatToDo: "Add or fix this store in Dealers & Stores, then use Sync.", forAdmin: true, temporary: false };
  }
  if (kind === "network_error" || kind === "unknown" || TECHNICAL.test(clean) || /something went wrong|try again later|timed? ?out|no response/i.test(clean)) {
    return { code: "temporary", reason: "your LOS is having a problem right now.", whatToDo: "nothing needed from you.", adminWhatToDo: "Use Sync to try again later.", forAdmin: false, temporary: true };
  }
  const shown = clean.length > 200 ? `${clean.slice(0, 197)}…` : clean;
  return {
    code: "other",
    reason: shown ? (/[.!?]$/.test(shown) ? shown : `${shown}.`) : "your LOS gave no reason.",
    whatToDo: "check the details and share the lead again, or contact your admin.",
    adminWhatToDo: "Check the lead's details, then use Sync.",
    forAdmin: false, temporary: false,
  };
}

/** "Rahul S. (…3210)" — first name, surname initial and the mobile's last 4 digits. */
export function leadLabel(name?: string | null, mobile?: string | null): string {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  const person = words.length === 0 ? "" : words.length === 1 ? cap(words[0]) : `${cap(words[0])} ${words[words.length - 1].charAt(0).toUpperCase()}.`;
  const digits = String(mobile || "").replace(/\D/g, "");
  const tail = digits.length >= 4 ? `(…${digits.slice(-4)})` : "";
  return [person, tail].filter(Boolean).join(" ") || "this lead";
}

export type StaffNoticeKind = "accepted" | "rejected" | "trying" | "gave_up";

/** The WhatsApp message to staff. `label` comes from leadLabel(). */
export function staffNoticeText(kind: StaffNoticeKind, label: string, opts: { reply?: LosReply; applicationId?: string | null } = {}): string {
  const who = label === "this lead" ? "this lead" : `the lead for *${label}*`;
  switch (kind) {
    case "accepted":
      return `✅ Your LOS accepted ${who}.${opts.applicationId ? ` Application ${opts.applicationId}.` : ""}`;
    case "trying":
      return `⏳ Your LOS is having a problem right now, so ${who} wasn't sent yet. We'll keep trying and let you know.`;
    case "gave_up":
      return `❌ ${who.charAt(0).toUpperCase() + who.slice(1)} couldn't be sent: your LOS kept having a problem.\nWhat to do: nothing needed from you. Your admin has been told and can send it again.`;
    case "rejected": {
      const r = opts.reply!;
      return `❌ Your LOS didn't accept ${who}.\nReason: ${r.reason.charAt(0).toUpperCase() + r.reason.slice(1)}\nWhat to do: ${r.whatToDo.charAt(0).toUpperCase() + r.whatToDo.slice(1)}`;
    }
  }
}

/** The reason shown on a lead in the portal: plain words, what to do, then the LOS's own words. */
export function adminLosReason(raw: string | null | undefined): string | null {
  const r = describeLosReply(raw);
  if (r.code === "other") return null;
  const said = cleanLosText(raw);
  const reason = r.reason.charAt(0).toUpperCase() + r.reason.slice(1);
  return `${reason} ${r.adminWhatToDo}${said && r.code !== "temporary" ? ` (LOS said: "${said.length > 160 ? said.slice(0, 157) + "…" : said}")` : ""}`;
}
