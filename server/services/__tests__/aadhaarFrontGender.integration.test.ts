/**
 * Aadhaar front whose number fails the checksum, and the gender a lender's LOS needs.
 * Caprion WA, 29 Nov 2026: the quick model misread the number on a clear front, the checksum
 * caught it, the strong model then read only the gender, and the whole photo was thrown away
 * because gender is optional in the account's Aadhaar setup. The back completed the Aadhaar
 * without a gender and the LOS refused the lead ("Please provide gender of applicant").
 *
 * Now: a photo that gave anything is kept; the retry prompt doesn't repeat the wrong number;
 * and when gender is required but only the back was read, the customer may send the front or
 * just answer Male / Female. Fake OpenAI server, fake media.
 *
 *   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55611/postgres?sslmode=disable \
 *   DOC_TEST_DB=1 npx tsx server/services/__tests__/aadhaarFrontGender.integration.test.ts
 */
import { VALID, MISREAD, startFakeOpenAI, calls, isStrongModel } from "./helpers/fakeOpenAIKyc";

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
  const { parseGenderAnswer } = await import("../whatsappFlowService");
  expect(parseGenderAnswer('Male') === 'Male' && parseGenderAnswer('gender_female') === 'Female', "button ids and titles → gender");
  expect(parseGenderAnswer(' female ') === 'Female' && parseGenderAnswer('M') === 'Male' && parseGenderAnswer('महिला') === 'Female', "typed answers (any case, Hindi) → gender");
  expect(parseGenderAnswer('my name is Asha') === null && parseGenderAnswer('') === null && parseGenderAnswer('malefemale') === null, "anything else → not a gender answer");

  const { describeFailuresForRetry, maskDigits } = await import("../documentIdentificationService");
  const reason = describeFailuresForRetry([{ field: 'aadhaar_number', label: 'Aadhaar Number', value: MISREAD, expected: 'checksum failed', reason: 'format' }]);
  expect(!reason.includes(MISREAD) && /checksum failed/.test(reason), "retry reason leaves out the rejected Aadhaar number", reason);
  expect(maskDigits(`read ${MISREAD.slice(0, 4)} ${MISREAD.slice(4, 8)} ${MISREAD.slice(8)} ok`) === `read ****${MISREAD.slice(8)} ok`, "log notes show only the last 4 digits");

  const fake = await startFakeOpenAI();
  process.env.OPENAI_BASE_URL = fake.baseUrl;

  const { db } = await import("../../db");
  const schema = await import("@shared/schema");
  const { eq, and } = await import("drizzle-orm");
  const { whatsappFlowService } = await import("../whatsappFlowService");
  const { documentTypeService } = await import("../documentTypeService");
  (whatsappFlowService as any).sendFlowText = async () => {};
  const { DOC_AI_TIMEOUTS } = await import("../documentIdentificationService");
  DOC_AI_TIMEOUTS.gpt4oMs = 4000;
  DOC_AI_TIMEOUTS.miniMs = 4000;

  // Set up like Caprion WA: number + address required, gender required or not, every Aadhaar confirmed.
  const makeAccount = async (name: string, genderRequired: boolean) => {
    const [acct] = await db.insert(schema.businessAccounts).values({ name, website: 'https://example.com', openaiApiKey: 'sk-test-fake' } as any).returning();
    await documentTypeService.getDocumentTypes(acct.id);
    await db.update(schema.documentTypes).set({
      confirmationRequired: 'always',
      extractionFields: [
        { key: 'aadhaar_number', label: 'Aadhaar Number', required: true, formatRegex: '^\\d{12}$', formatDescription: '12-digit number' },
        { key: 'address', label: 'Address', required: true },
        { key: 'gender', label: 'Gender', required: genderRequired },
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
    const [flow] = await db.insert(schema.whatsappFlows).values({ businessAccountId: acct.id, name: 'KYC', isActive: 'true' } as any).returning();
    await db.insert(schema.whatsappFlowSteps).values({
      flowId: flow.id, stepKey: 'upload_aadhaar', stepOrder: 1, type: 'upload', prompt: 'Kindly share your aadhaar',
      options: { documentTypes: [{ docType: 'aadhaar', label: 'Aadhaar Card', isMandatory: true }] },
    } as any);
    await db.insert(schema.whatsappFlowSteps).values({
      flowId: flow.id, stepKey: 'upload_pan', stepOrder: 2, type: 'upload', prompt: 'Please share your PAN',
      options: { documentTypes: [{ docType: 'pan', label: 'PAN Card', isMandatory: true }] },
    } as any);
    return { acct, flow };
  };
  const optional = await makeAccount('Gender optional', false);
  const required = await makeAccount('Gender required', true);

  type Ctx = Awaited<ReturnType<typeof makeAccount>>;
  const newCustomer = async (c: Ctx, phone: string) => {
    await db.insert(schema.whatsappFlowSessions).values({
      businessAccountId: c.acct.id, flowId: c.flow.id, senderPhone: phone, currentStepKey: 'upload_aadhaar', status: 'active', collectedData: {}, lastMessageAt: new Date(),
    } as any);
  };
  const mediaUrl = (phone: string, scenario: string) => `https://media.example/${phone}/${scenario}.jpg`;
  const send = async (c: Ctx, phone: string, scenario: string) => {
    const r = await whatsappFlowService.processImageUpload(c.acct.id, phone, mediaUrl(phone, scenario), `${scenario}.jpg`, Buffer.from(scenario));
    return r.response as any || {};
  };
  const say = async (c: Ctx, phone: string, text: string, interactive: boolean) => {
    const r = await whatsappFlowService.processMessage(c.acct.id, phone, text, undefined, interactive);
    return r.response as any || {};
  };
  const sessionData = async (c: Ctx, phone: string) => {
    const [s] = await db.select().from(schema.whatsappFlowSessions)
      .where(and(eq(schema.whatsappFlowSessions.businessAccountId, c.acct.id), eq(schema.whatsappFlowSessions.senderPhone, phone)));
    return { step: s?.currentStepKey, data: (s?.collectedData || {}) as Record<string, any> };
  };
  const sides = (data: Record<string, any>) => (data._documentState?.aadhaar?.pages || []).map((p: any) => p.side).join('+');

  // A: the reported case (gender optional, as Caprion is set up today): front with a misread
  // number, then the back.
  const A = '919000000401';
  await newCustomer(optional, A);
  {
    calls.length = 0;
    const r = await send(optional, A, 'front_checksum_gender');
    const strongCall = calls.find(c => c.kind === 'strict' && isStrongModel(c.model) && c.scenario === 'front_checksum_gender');
    expect(!!strongCall, "the misread number goes to the stronger model", calls.map(c => c.model));
    expect(strongCall && !strongCall.system.includes(MISREAD), "retry prompt doesn't show the wrong number");
    expect(strongCall && /failed its checksum/.test(strongCall.system) && /best reading of all 12 digits/.test(strongCall.system), "retry prompt asks for a fresh full reading");
    expect(/send the \*back\*/i.test(r.text || '') && /number is printed there too/.test(r.text || ''), "asks for the back (it shows the number too)", r.text);
    const { data } = await sessionData(optional, A);
    expect(sides(data) === 'front', "the front photo is kept", sides(data));
    expect(/^male$/i.test(data._documentState?.aadhaar?.mergedData?.gender || ''), "the gender read from the front is kept", data._documentState?.aadhaar?.mergedData);
  }
  {
    const r = await send(optional, A, 'back_side');
    expect(r.type === 'buttons' && /Aadhaar Number/.test(r.text) && /Gender: MALE/i.test(r.text), "back completes the Aadhaar → confirmation includes the gender", r.text);
    const { data } = await sessionData(optional, A);
    expect(sides(data) === 'front+back', "both photos kept with the Aadhaar", sides(data));
    const doc = data._collectedDocuments?.aadhaar || {};
    const urls = [doc.sourceMediaUrl, ...(doc.additionalPhotos || []).map((p: any) => p.sourceMediaUrl)];
    expect(urls[0] === mediaUrl(A, 'front_checksum_gender') && urls[1] === mediaUrl(A, 'back_side'), "both photos listed under the Aadhaar (Uploaded Documents)", urls);
    expect(data._documentState?.aadhaar?.mergedData?.aadhaar_number === VALID, "number taken from the back", null);
  }
  {
    await say(optional, A, 'doc_confirm', true);
    const { data, step } = await sessionData(optional, A);
    expect(/^male$/i.test(data.gender || '') && step === 'upload_pan', "confirming fills the lead's gender and moves on", { gender: data.gender, step });
  }

  // B: a front that gives nothing at all is still turned away, and nothing is kept.
  const B = '919000000402';
  await newCustomer(optional, B);
  {
    const r = await send(optional, B, 'front_checksum_nothing');
    expect(/couldn't read the Aadhaar number on this photo/i.test(r.text || ''), "unreadable front with nothing else → asked again", r.text);
    const { data } = await sessionData(optional, B);
    expect(sides(data) === '', "nothing kept from it", sides(data));
  }

  // C: gender required, only the back sent → asks for the front or a Male/Female answer; a tap completes it.
  const C = '919000000403';
  await newCustomer(required, C);
  {
    const r = await send(required, C, 'back_side');
    expect(r.type === 'buttons' && /reply \*Male\* or \*Female\*/.test(r.text) && /\*front\*/.test(r.text), "back alone → asks for the front or the gender, with buttons", r);
    expect((r.buttons || []).map((b: any) => b.title).join('/') === 'Male/Female', "Male / Female buttons", r.buttons);
    const { data } = await sessionData(required, C);
    expect(data._documentState?.aadhaar?.status === 'processing', "Aadhaar not complete without the gender", data._documentState?.aadhaar?.status);
  }
  {
    const r = await say(required, C, 'Male', true);
    expect(r.type === 'buttons' && /Gender: Male/.test(r.text || '') && /Aadhaar Number/.test(r.text || ''), "tapping Male → confirmation with the gender", r.text);
    const { data } = await sessionData(required, C);
    expect(sides(data) === 'back', "the answer is not counted as another photo", sides(data));
    expect(!(data._collectedDocuments?.aadhaar?.additionalPhotos || []).length, "Uploaded Documents lists the back once", data._collectedDocuments?.aadhaar);
  }
  {
    await say(required, C, 'doc_confirm', true);
    const { data, step } = await sessionData(required, C);
    expect(data.gender === 'Male' && step === 'upload_pan', "confirmed → gender on the lead, next step", { gender: data.gender, step });
  }

  // D: gender required, typed answer instead of a tap.
  const D = '919000000404';
  await newCustomer(required, D);
  {
    await send(required, D, 'back_side');
    const r = await say(required, D, 'female', false);
    expect(/Gender: Female/.test(r.text || ''), "typing 'female' → confirmation with the gender", r.text);
  }

  // E: gender required, back then the front → the front's gender completes it (no question).
  const E = '919000000405';
  await newCustomer(required, E);
  {
    await send(required, E, 'back_side');
    const r = await send(required, E, 'front_side');
    expect(r.type === 'buttons' && /Gender: Female/.test(r.text || '') && !/reply \*Male\*/.test(r.text || ''), "front after the back → confirmation with its gender", r.text);
    const { data } = await sessionData(required, E);
    expect(sides(data) === 'back+front', "both photos kept", sides(data));
  }

  // F: gender required, the reported order: unreadable-number front, then the back → complete with the front's gender.
  const F = '919000000406';
  await newCustomer(required, F);
  {
    await send(required, F, 'front_checksum_gender');
    const r = await send(required, F, 'back_side');
    expect(r.type === 'buttons' && /Gender: MALE/i.test(r.text || '') && !/reply \*Male\*/.test(r.text || ''), "front (number unread) then back → complete, gender from the front", r.text);
  }

  // G: a gender answer when no gender is being asked for does nothing special.
  const G = '919000000407';
  await newCustomer(optional, G);
  {
    const r = await say(optional, G, 'Male', false);
    const { data } = await sessionData(optional, G);
    expect(!data._documentState?.aadhaar?.mergedData?.gender, "'Male' with no Aadhaar in progress isn't taken as the Aadhaar's gender", r.text);
  }

  fake.close();
  if (failed > 0) { console.error(`\n${failed} check(s) failed.`); process.exit(1); }
  console.log("\nAll Aadhaar front + gender checks passed.");
  process.exit(0);
}

main().catch(err => { console.error(err); process.exit(1); });
