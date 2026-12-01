/**
 * "Re-read documents" on a WhatsApp lead: the stored photos are read again, the preview lists
 * what each photo gave and which empty lead fields it fills; applying fills only empty fields
 * (a different value already on the lead is kept) and tags a recognised photo that was never
 * tagged. Fake OpenAI server, fake photo storage, nothing sent to WhatsApp.
 *
 *   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55611/postgres?sslmode=disable \
 *   DOC_TEST_DB=1 npx tsx server/services/__tests__/leadDocumentReread.integration.test.ts
 */
import { VALID, startFakeOpenAI } from "./helpers/fakeOpenAIKyc";

const url = process.env.DATABASE_URL || '';
if (process.env.DOC_TEST_DB !== '1' || !/@(127\.0\.0\.1|localhost)[:/]/.test(url)) {
  console.error('Refusing to run: set DOC_TEST_DB=1 and point DATABASE_URL at a local throwaway database.');
  process.exit(1);
}

let failed = 0;
function expect(cond: any, label: string, detail?: unknown) {
  if (!cond) { failed++; console.error(`✗ ${label}${detail !== undefined ? ` — got: ${JSON.stringify(detail)}` : ''}`); } else { console.log(`✓ ${label}`); }
}

async function main() {
  const fake = await startFakeOpenAI();
  process.env.OPENAI_BASE_URL = fake.baseUrl;

  const { db } = await import("../../db");
  const schema = await import("@shared/schema");
  const { eq, and } = await import("drizzle-orm");
  const { documentTypeService } = await import("../documentTypeService");
  const { DOC_AI_TIMEOUTS } = await import("../documentIdentificationService");
  DOC_AI_TIMEOUTS.gpt4oMs = 4000;
  DOC_AI_TIMEOUTS.miniMs = 4000;
  const reread = await import("../leadDocumentReread");
  // Stored photos: the scenario id is the last part of the storage path.
  const loaded: string[] = [];
  reread.rereadIo.loadPhoto = async (filePath: string) => { loaded.push(filePath); return Buffer.from(filePath.split('/').pop() || ''); };

  const [acct] = await db.insert(schema.businessAccounts).values({ name: 'Reread Test', website: 'https://example.com', openaiApiKey: 'sk-test-fake', whatsappEnabled: 'true' } as any).returning();
  await documentTypeService.getDocumentTypes(acct.id);
  await db.update(schema.documentTypes).set({
    confirmationRequired: 'always',
    extractionFields: [
      { key: 'aadhaar_number', label: 'Aadhaar Number', required: true, formatRegex: '^\\d{12}$' },
      { key: 'address', label: 'Address', required: true },
      { key: 'gender', label: 'Gender', required: false },
      { key: 'pincode', label: 'Pin Code', required: false },
      { key: 'city', label: 'City', required: false },
      { key: 'state', label: 'State', required: false },
    ],
    leadFieldMappings: [
      { extractionFieldKey: 'aadhaar_number', leadFieldKey: 'aadhaar' },
      { extractionFieldKey: 'address', leadFieldKey: 'permanent_address' },
      { extractionFieldKey: 'gender', leadFieldKey: 'gender' },
    ],
  } as any).where(and(eq(schema.documentTypes.businessAccountId, acct.id), eq(schema.documentTypes.key, 'aadhaar')));
  (documentTypeService as any).invalidateCache(acct.id);
  await db.insert(schema.whatsappLeadFields).values({ businessAccountId: acct.id, fieldKey: 'gender', fieldLabel: 'Gender', allowedValues: ['Male', 'Female'] } as any);

  const [flow] = await db.insert(schema.whatsappFlows).values({ businessAccountId: acct.id, name: 'KYC', isActive: 'true' } as any).returning();
  await db.insert(schema.whatsappFlowSteps).values({
    flowId: flow.id, stepKey: 'upload_aadhaar', stepOrder: 1, type: 'upload', prompt: 'Kindly share your aadhaar',
    options: { documentTypes: [{ docType: 'aadhaar', label: 'Aadhaar Card', isMandatory: true }] },
  } as any);
  const [session] = await db.insert(schema.whatsappFlowSessions).values({
    businessAccountId: acct.id, flowId: flow.id, senderPhone: '919000000501', currentStepKey: 'upload_aadhaar', status: 'completed', collectedData: {}, lastMessageAt: new Date(),
  } as any).returning();

  // The reported lead: number and address on the lead (from the back), no gender; the front untagged.
  const [lead] = await db.insert(schema.whatsappLeads).values({
    businessAccountId: acct.id, senderPhone: '919000000501', customerName: 'Test Customer', flowSessionId: session.id,
    extractedData: { aadhaar: VALID, permanent_address: 'Old Address Line, Somewhere', customer_name: 'Test Customer' },
  } as any).returning();
  const addAtt = async (scenario: string, mimeType: string, category: string | null, minutes: number) => {
    const [row] = await db.insert(schema.whatsappLeadAttachments).values({
      leadId: lead.id, businessAccountId: acct.id, fileName: `${scenario}.jpg`, mimeType, filePath: `r2private://test/${scenario}`,
      documentCategory: category, createdAt: new Date(Date.UTC(2026, 10, 29, 7, minutes)),
    } as any).returning();
    return row;
  };
  const front = await addAtt('front_checksum_gender', 'image/jpeg', null, 12);
  const back = await addAtt('back_side', 'image/jpeg', 'aadhaar', 13);
  const selfie = await addAtt('not_a_doc', 'image/jpeg', null, 14);
  await addAtt('statement', 'application/pdf', 'bank_statement', 15);

  // Preview (background read, checked until done).
  const started = reread.startReread(acct.id, lead.id);
  expect(started.status === 'running', "the read starts in the background");
  let job = reread.getReread(acct.id, lead.id);
  for (let i = 0; i < 100 && job?.status === 'running'; i++) { await new Promise(r => setTimeout(r, 100)); job = reread.getReread(acct.id, lead.id); }
  expect(job?.status === 'done', "the read finishes", job);
  if (job?.status !== 'done') { fake.close(); process.exit(1); }
  const p = job.preview;

  expect(p.photos.length === 3 && p.skippedFiles === 1 && !loaded.some(f => f.includes('statement')), "3 photos read, the PDF left alone", { photos: p.photos.length, skipped: p.skippedFiles });
  const fp = p.photos.find(x => x.attachmentId === front.id)!;
  expect(fp.documentType === 'aadhaar' && fp.wasUntagged && fp.fieldsRead.includes('Gender') && fp.fieldsUnreadable.includes('Aadhaar Number'), "front: Aadhaar, untagged, gender read, number couldn't be read", fp);
  const bp = p.photos.find(x => x.attachmentId === back.id)!;
  expect(bp.documentType === 'aadhaar' && !bp.wasUntagged && bp.fieldsRead.includes('Address'), "back: Aadhaar address read", bp);
  const sp = p.photos.find(x => x.attachmentId === selfie.id)!;
  expect(!sp.documentType && /Not one of the documents|Nothing could be read/.test(sp.problem || ''), "a photo that isn't a document is reported, not used", sp);

  const byField = Object.fromEntries(p.changes.map(c => [c.leadField, c]));
  expect(byField.gender?.status === 'fill' && byField.gender?.value === 'Male', "gender will be filled, matched to the field's choice (MALE → Male)", byField.gender);
  expect(byField.permanent_address?.status === 'differs' && byField.permanent_address?.current === 'Old Address Line, Somewhere', "a different address already on the lead is shown, not replaced", byField.permanent_address);
  expect(byField.aadhaar?.status === 'same', "the matching Aadhaar number is 'same'", byField.aadhaar);
  {
    const [l] = await db.select().from(schema.whatsappLeads).where(eq(schema.whatsappLeads.id, lead.id));
    expect(!(l.extractedData as any).gender, "the preview changes nothing on the lead", l.extractedData);
  }

  // Apply.
  const applied = await reread.applyReread(acct.id, lead.id);
  expect(applied.filled.length === 1 && applied.filled[0].leadField === 'gender', "applying fills only the gender", applied.filled);
  expect(applied.tagged === 1, "one photo newly tagged (the front)", applied.tagged);
  const [after] = await db.select().from(schema.whatsappLeads).where(eq(schema.whatsappLeads.id, lead.id));
  const data = after.extractedData as Record<string, any>;
  expect(data.gender === 'Male' && data.permanent_address === 'Old Address Line, Somewhere' && data.aadhaar === VALID, "lead: gender filled, address and number unchanged", data);
  const atts = await db.select().from(schema.whatsappLeadAttachments).where(eq(schema.whatsappLeadAttachments.leadId, lead.id));
  const cat = (id: string) => atts.find(a => a.id === id)?.documentCategory;
  expect(cat(front.id) === 'aadhaar' && cat(back.id) === 'aadhaar' && !cat(selfie.id), "front now in Uploaded Documents; the non-document photo stays untagged", atts.map(a => [a.fileName, a.documentCategory]));

  // Applying again needs a fresh read.
  let refused = '';
  try { await reread.applyReread(acct.id, lead.id); } catch (e: any) { refused = e.message; }
  expect(/re-read the documents again/i.test(refused), "a second apply without a new read is refused", refused);

  // Another account can't read this lead.
  const [other] = await db.insert(schema.businessAccounts).values({ name: 'Other', website: 'https://example.org', openaiApiKey: 'sk-test-fake', whatsappEnabled: 'true' } as any).returning();
  let notFound = '';
  try { await reread.buildRereadPreview(other.id, lead.id); } catch (e: any) { notFound = e.message; }
  expect(notFound === 'Lead not found', "another account's lead → not found", notFound);

  fake.close();
  if (failed > 0) { console.error(`\n${failed} check(s) failed.`); process.exit(1); }
  console.log("\nAll re-read documents checks passed.");
  process.exit(0);
}

main().catch(err => { console.error(err); process.exit(1); });
