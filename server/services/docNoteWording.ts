/**
 * The document reader's validation notes are written for us ("actual_type=pan_card, not an
 * Aadhaar card."), not for the person on WhatsApp. This turns them into a plain reply, and
 * never passes the raw note through.
 */

const KINDS: [RegExp, string][] = [
  [/back[_\s-]*(side[_\s-]*)?of[_\s-]*(the[_\s-]*)?aadh?aa?r|aadh?aa?r[_\s-]*back/i, "the back of an Aadhaar card"],
  [/front[_\s-]*(side[_\s-]*)?of[_\s-]*(the[_\s-]*)?aadh?aa?r|aadh?aa?r[_\s-]*front/i, "the front of an Aadhaar card"],
  [/aadh?aa?r/i, "an Aadhaar card"],
  [/(^|[^a-z])pan([^a-z]|$)|pan[_\s-]*card/i, "a PAN card"],
  [/bank[_\s-]*statement|passbook/i, "a bank statement"],
  [/cheque|check[_\s-]*leaf/i, "a cheque"],
  [/passport/i, "a passport"],
  [/driv(ing|er)[_\s-]*licen[cs]e|\bdl\b/i, "a driving licence"],
  [/voter/i, "a voter ID card"],
  [/salary[_\s-]*slip|payslip/i, "a salary slip"],
  [/selfie|photo of a person|portrait/i, "a selfie"],
  [/blank/i, "a blank page"],
  [/screenshot/i, "a screenshot"],
];

/** What the reader says the picture actually is, in plain words (null when it doesn't say). */
export function describeActualDocument(notes: string | null | undefined): string | null {
  const text = String(notes || "");
  if (!text.trim()) return null;
  // Prefer what follows "actual_type=" (the reader's own label), else the whole note.
  const m = text.match(/actual_type\s*=\s*([a-z0-9_\-\s]+)/i);
  const label = m ? m[1] : text;
  if (/^\s*(not[_\s-]|unknown|other|none|unclear)/i.test(label)) return null;
  for (const [re, plain] of KINDS) if (re.test(label)) return plain;
  if (!m) {
    // Free text: "appears to be …" / "looks like …"
    const said = text.match(/(?:appears to be|looks like|is)\s+(?:a|an|the)\s+([^.;,]+)/i)?.[1] || "";
    for (const [re, plain] of KINDS) if (re.test(said)) return plain;
  }
  return null;
}

const UNCLEAR = /blur|unclear|not clear|illegible|unreadable|too dark|cut off|cropped|glare|out of focus|low quality/i;

/**
 * The reply when a picture isn't the document asked for. `wanted` is the step's list of
 * document names, e.g. "Aadhaar Card" or "Aadhaar Card, PAN Card".
 */
export function wrongDocumentReply(notes: string | null | undefined, wanted: string): string {
  const actual = describeActualDocument(notes);
  // "Aadhaar Card, PAN Card" → "Aadhaar Card or PAN Card"
  const names = String(wanted || "").split(/\s*,\s*/).filter(Boolean);
  const wantedText = names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}` : names[0] || "required document";
  if (actual === "the back of an Aadhaar card" && /aadh?aa?r/i.test(wantedText)) {
    return "This looks like the back of the Aadhaar card. Please also upload the front (the side with the photo and name).";
  }
  if (actual && !sameKind(actual, wantedText)) {
    return `This looks like ${actual}, not the ${wantedText}. Please upload a clear photo of the ${wantedText}.`;
  }
  if (UNCLEAR.test(String(notes || ""))) {
    return `The photo isn't clear enough to read. Please upload a clearer photo of the ${wantedText}.`;
  }
  return `This doesn't look like the ${wantedText}. Please upload a clear photo of it.`;
}

function sameKind(actual: string, wanted: string): boolean {
  const key = (s: string) => /aadh?aa?r/i.test(s) ? "aadhaar" : /(^|[^a-z])pan([^a-z]|$)/i.test(s) ? "pan" : /bank/i.test(s) ? "bank" : s.toLowerCase();
  return wanted.split(/,\s*/).some(w => key(w) === key(actual));
}
