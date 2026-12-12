import { describeActualDocument, wrongDocumentReply } from "../docNoteWording";

let failed = 0;
const expect = (ok: boolean, what: string, got?: unknown) => {
  console.log(`${ok ? "✓" : "✗"} ${what}${ok ? "" : `  got: ${JSON.stringify(got)}`}`);
  if (!ok) failed++;
};

// Notes the reader really wrote (Caprion WA, Oct–Dec 2026).
const cases: [string, string, string][] = [
  ["actual_type=pan_card, not an Aadhaar card.", "Aadhaar Card", "This looks like a PAN card, not the Aadhaar Card. Please upload a clear photo of the Aadhaar Card."],
  ["actual_type=back_of_aadhaar_card; image is too small to read", "Aadhaar Card", "This looks like the back of the Aadhaar card. Please also upload the front (the side with the photo and name)."],
  ["actual_type=not_pan_card, image shows the back of a card", "PAN Card", "This doesn't look like the PAN Card. Please upload a clear photo of it."],
  ["actual_type=unknown_document; image is not a recognisable ID", "Aadhaar Card", "This doesn't look like the Aadhaar Card. Please upload a clear photo of it."],
  ["actual_type=pan_card; image shows a PAN card", "Aadhaar Card, Bank Statement", "This looks like a PAN card, not the Aadhaar Card or Bank Statement. Please upload a clear photo of the Aadhaar Card or Bank Statement."],
  ["appears to be a selfie", "PAN Card", "This looks like a selfie, not the PAN Card. Please upload a clear photo of the PAN Card."],
  ["image is blurry and unreadable", "PAN Card", "The photo isn't clear enough to read. Please upload a clearer photo of the PAN Card."],
  ["", "Bank Statement", "This doesn't look like the Bank Statement. Please upload a clear photo of it."],
];
for (const [notes, wanted, want] of cases) {
  const got = wrongDocumentReply(notes, wanted);
  expect(got === want, `"${notes || "(no note)"}" → plain reply`, got);
  expect(!/actual_type|_card|=/.test(got), `no internal words for "${notes || "(no note)"}"`, got);
}
expect(describeActualDocument("actual_type=aadhaar_card") === "an Aadhaar card", "plain name for aadhaar_card");
expect(describeActualDocument("actual_type=bank_statement") === "a bank statement", "plain name for bank_statement");
expect(wrongDocumentReply("actual_type=pan_card", "PAN Card").startsWith("This doesn't look like"), "same kind as asked → no 'looks like a PAN card, not the PAN card'");

if (failed) { console.log(`${failed} check(s) failed.`); process.exit(1); }
console.log("All document note wording checks passed.");
