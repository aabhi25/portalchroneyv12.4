/**
 * Staff share the next customer's documents before typing anything (Caprion WA):
 *  - a document with no journey running starts the journey (adaptive, no trigger word) and is read;
 *  - a PAN sent first is not turned away by the Aadhaar step: it is filed under the PAN step;
 *  - two photos sent together start one journey, not two;
 *  - a journey with a trigger word, or not adaptive, does not start on a document (as before);
 *  - once the documents are in, the journey asks its first question and later skips the upload steps.
 *
 *   DOC_TEST_DB=1 DATABASE_URL=postgresql://…@127.0.0.1:<port>/postgres npx tsx server/services/__tests__/documentFirstJourney.integration.test.ts
 */
import { startFakeOpenAI, fakeTiming } from "./helpers/fakeOpenAIKyc";

let failed = 0;
function expect(cond: any, label: string, detail?: unknown) {
  if (!cond) { failed++; console.error(`✗ ${label}${detail !== undefined ? ` — got: ${JSON.stringify(detail)}` : ''}`); } else { console.log(`✓ ${label}`); }
}

const url = process.env.DATABASE_URL || '';
if (process.env.DOC_TEST_DB !== '1' || !/@(127\.0\.0\.1|localhost)[:/]/.test(url)) {
  console.log('Set DOC_TEST_DB=1 with a local DATABASE_URL to run these checks.');
  process.exit(0);
}

async function main() {
  const fake = await startFakeOpenAI();
  process.env.OPENAI_BASE_URL = fake.baseUrl;
  const { db } = await import("../../db");
  const schema = await import("@shared/schema");
  const { eq, and } = await import("drizzle-orm");
  const { whatsappFlowService } = await import("../whatsappFlowService");
  (whatsappFlowService as any).sendFlowText = async () => {};
  (whatsappFlowService as any).waitForMoreUploads = async () => false;
  const { DOC_AI_TIMEOUTS } = await import("../documentIdentificationService");
  DOC_AI_TIMEOUTS.gpt4oMs = 4000;
  DOC_AI_TIMEOUTS.miniMs = 4000;
  fakeTiming.extractionDelayMs = 0;

  const makeAccount = async (name: string, flowExtra: Record<string, any>) => {
    const [acct] = await db.insert(schema.businessAccounts).values({ name, website: 'https://example.com', openaiApiKey: 'sk-test-fake' } as any).returning();
    const [flow] = await db.insert(schema.whatsappFlows).values({ businessAccountId: acct.id, name: 'Lead Capture Flow', isActive: 'true', repeatMode: 'loop', adaptiveMode: 'true', ...flowExtra } as any).returning();
    const step = (stepKey: string, stepOrder: number, type: string, prompt: string, options: any = {}, saveToField?: string) =>
      db.insert(schema.whatsappFlowSteps).values({ flowId: flow.id, stepKey, stepOrder, type, prompt, options, saveToField } as any);
    await step('1', 1, 'buttons', 'Do you want to share a lead?', { buttons: [{ id: 'yes', title: 'Yes' }, { id: 'no', title: 'No' }] }, 'share_lead');
    await step('2', 2, 'input', 'Please enter the mobile number of customer', {}, 'customer_mobile');
    await step('3', 3, 'upload', "Share the customer's Aadhaar card (front and back)", { documentTypes: [{ docType: 'aadhaar', label: 'Aadhaar Card', isMandatory: true }] });
    await step('4', 4, 'upload', "Share the customer's PAN card", { documentTypes: [{ docType: 'pan', label: 'PAN Card', isMandatory: true }] });
    await step('5', 5, 'text', 'Thanks! The lead is shared.');
    return { acct, flow };
  };
  const sessionsOf = async (acctId: string, phone: string) => db.select().from(schema.whatsappFlowSessions)
    .where(and(eq(schema.whatsappFlowSessions.businessAccountId, acctId), eq(schema.whatsappFlowSessions.senderPhone, phone)));
  const send = async (acctId: string, phone: string, scenario: string) =>
    whatsappFlowService.processImageUpload(acctId, phone, `https://media.example/${scenario}.jpg`, `${scenario}.jpg`, Buffer.from(scenario));
  const text = (r: any) => JSON.stringify([r?.preMessages, r?.response] || {});

  // ── Caprion-style journey: adaptive, repeats per lead, no trigger word ──
  const { acct } = await makeAccount('Doc First Test', {});
  const staff = '919000000301';
  {
    const r = await send(acct.id, staff, 'pan_card');
    console.log('  [reply to the PAN]', text(r).slice(0, 300));
    const ss = await sessionsOf(acct.id, staff);
    expect(r.handled, 'a PAN with no journey running is handled (not left to the AI)', r);
    expect(ss.length === 1 && ss[0].status === 'active', 'it started one journey', ss.map(s => s.status));
    const data = (ss[0]?.collectedData || {}) as any;
    const pan = data._documentState?.pan || data._collectedDocuments?.pan;
    expect(!!pan, 'the PAN was read and kept on the new journey', Object.keys(data));
    expect(!/looks like a PAN card, not/i.test(text(r)), 'the PAN is not turned away by the Aadhaar step', text(r));
  }
  {
    const r = await send(acct.id, staff, 'both_sides');
    console.log('  [reply to the Aadhaar]', text(r).slice(0, 300));
    const ss = await sessionsOf(acct.id, staff);
    const data = (ss[0]?.collectedData || {}) as any;
    expect(ss.length === 1, 'the Aadhaar joins the same journey', ss.length);
    expect(!!(data._documentState?.aadhaar || data._collectedDocuments?.aadhaar), 'the Aadhaar was read too', Object.keys(data));
    expect(r.handled, 'the Aadhaar is handled', r);
  }

  // Both documents count as done, so the journey's Aadhaar and PAN steps are skipped later
  // (adaptive journeys skip an upload step whose documents are in).
  {
    const ss = (await sessionsOf(acct.id, staff))[0] as any;
    const steps = await whatsappFlowService.getFlowSteps(ss.flowId);
    const open = (whatsappFlowService as any).uploadStepsStillOpen(steps, ss.collectedData || {});
    expect(open.length === 0, 'no upload step left to ask (Aadhaar and PAN both in)', open.map((x: any) => x.stepKey));
    expect(ss.currentStepKey === '1' && !ss.collectedData?._adaptiveResumeStepKey, 'the journey is back at its first question ("Do you want to share a lead?")', ss.currentStepKey);
  }

  // Two photos together, no journey: one journey only.
  const staff2 = '919000000302';
  await Promise.all([send(acct.id, staff2, 'front_side'), send(acct.id, staff2, 'pan_card')]);
  {
    const ss = await sessionsOf(acct.id, staff2);
    expect(ss.length === 1, 'two photos sent together start one journey', ss.length);
  }

  // ── Journeys that must not start on a document ──
  const { acct: kw } = await makeAccount('Doc First Trigger Word', { triggerKeyword: 'start' });
  {
    const r = await send(kw.id, '919000000303', 'pan_card');
    expect(!r.handled && (await sessionsOf(kw.id, '919000000303')).length === 0, 'a journey with a trigger word does not start on a document', r);
  }
  const { acct: plain } = await makeAccount('Doc First Not Adaptive', { adaptiveMode: 'false' });
  {
    const r = await send(plain.id, '919000000304', 'pan_card');
    expect(!r.handled && (await sessionsOf(plain.id, '919000000304')).length === 0, 'a journey that is not adaptive does not start on a document', r);
  }
  const { acct: once, flow: onceFlow } = await makeAccount('Doc First Once', { repeatMode: 'once' });
  await db.insert(schema.whatsappFlowSessions).values({ businessAccountId: once.id, flowId: onceFlow.id, senderPhone: '919000000305', currentStepKey: '5', status: 'completed', collectedData: {} } as any);
  {
    const r = await send(once.id, '919000000305', 'pan_card');
    expect(!r.handled && (await sessionsOf(once.id, '919000000305')).filter(s => s.status === 'active').length === 0, 'a once-per-person journey already finished does not start again on a document', r);
  }

  fake.close();
  console.log(`\n${failed === 0 ? 'All document-first journey checks passed.' : `${failed} document-first check(s) FAILED.`}`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
