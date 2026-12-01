/**
 * Automatic "Re-read documents" after a CRM refusal: Caprion's LOS refuses a lead without a
 * gender; two minutes later the worker reads the lead's photos again, fills the gender from the
 * Aadhaar front and sends the lead once more. Once per lead, never for refusals photos can't fix,
 * never again after its own re-send, and no re-send when nothing new was read.
 * Fake OpenAI, fake CRM relay, fake photo storage — no real network calls.
 *
 *   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55611/postgres?sslmode=disable \
 *   DOC_TEST_DB=1 npx tsx server/services/__tests__/documentRereadRetry.integration.test.ts
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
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

// Fake Caprion LOS behind the relay: refuses an applicant without a gender; "Store Problem"
// leads are refused for their store; "Always Refused" is refused whatever it sends.
const creates: { name: string; gender: string | null }[] = [];
const crm = http.createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    const send = (status: number, body: any) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.method === 'GET' && req.url?.startsWith('/files/')) { res.writeHead(200, { 'Content-Type': 'image/jpeg' }); res.end(Buffer.from('img')); return; }
    if (req.method === 'POST' && req.url === '/relay') {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const path = new URL(body.targetUrl).pathname;
      const fields = body.fields || JSON.parse(body.body || '{}');
      if (path === '/api/create') {
        creates.push({ name: fields.full_name, gender: fields.gender || null });
        if (fields.full_name === 'Store Problem') return send(417, { success: 0, message: 'Invalid store id for this scheme' });
        if (fields.full_name === 'Always Refused') return send(417, { success: 0, message: 'Please provide gender of applicant.' });
        if (!fields.gender) return send(417, { success: 0, message: 'Please provide gender of applicant.' });
        return send(200, { success: 1, data: { ApplicationId: `APP-${creates.length}`, ApplicantId: `APL-${creates.length}` } });
      }
      if (path.endsWith('/UploadDocument') || path.endsWith('/AddBankingDetails')) return send(200, { success: 1 });
    }
    send(404, {});
  });
});

async function main() {
  await new Promise<void>(r => crm.listen(0, '127.0.0.1', r));
  const port = (crm.address() as AddressInfo).port;
  const fakeAi = await startFakeOpenAI();
  process.env.OPENAI_BASE_URL = fakeAi.baseUrl;
  const realFetch = globalThis.fetch;
  globalThis.fetch = ((input: any, init?: any) => {
    const u = new URL(typeof input === 'string' ? input : input.url);
    if (u.hostname === 'files.crm-test.example') return realFetch(`http://127.0.0.1:${port}${u.pathname}`, init);
    if (u.hostname !== '127.0.0.1') throw new Error(`test attempted a real network call to ${u.hostname}`);
    return realFetch(input, init);
  }) as typeof fetch;

  const { db } = await import('../../db');
  const schema = await import('@shared/schema');
  const { eq, and } = await import('drizzle-orm');
  const { encrypt } = await import('../encryptionService');
  const { documentTypeService } = await import('../documentTypeService');
  const { DOC_AI_TIMEOUTS } = await import('../documentIdentificationService');
  DOC_AI_TIMEOUTS.gpt4oMs = 4000; DOC_AI_TIMEOUTS.miniMs = 4000;
  const reread = await import('../leadDocumentReread');
  reread.rereadIo.loadPhoto = async (p: string) => Buffer.from((p.split('/').pop() || '').replace(/\.jpg$/, ''));
  const { syncWhatsappLeadToCustomCrm } = await import('../customCrmService');
  const worker = await import('../documentRereadRetryWorker');

  const [acct] = await db.insert(schema.businessAccounts).values({ name: 'Auto Reread Co', website: 'https://example.com', openaiApiKey: 'sk-test-fake', whatsappEnabled: 'true' } as any).returning();
  await documentTypeService.getDocumentTypes(acct.id);
  await db.update(schema.documentTypes).set({
    extractionFields: [
      { key: 'aadhaar_number', label: 'Aadhaar Number', required: true, formatRegex: '^\\d{12}$' },
      { key: 'address', label: 'Address', required: true },
      { key: 'gender', label: 'Gender', required: false },
    ],
    leadFieldMappings: [
      { extractionFieldKey: 'aadhaar_number', leadFieldKey: 'aadhaar' },
      { extractionFieldKey: 'address', leadFieldKey: 'permanent_address' },
      { extractionFieldKey: 'gender', leadFieldKey: 'gender' },
    ],
  } as any).where(and(eq(schema.documentTypes.businessAccountId, acct.id), eq(schema.documentTypes.key, 'aadhaar')));
  (documentTypeService as any).invalidateCache(acct.id);
  await db.insert(schema.whatsappLeadFields).values({ businessAccountId: acct.id, fieldKey: 'gender', fieldLabel: 'Gender', allowedValues: ['Male', 'Female'] } as any);
  await db.insert(schema.customCrmSettings).values({
    businessAccountId: acct.id, enabled: true, autoSyncEnabled: true, name: 'Caprion',
    apiBaseUrl: 'https://crm.crm-test.example', apiEndpoint: '/api/create',
    authType: 'checksum_caprion', contentType: 'form-data', relayUrl: `http://127.0.0.1:${port}`,
  } as any);
  for (const [i, [crmField, sourceField]] of ([['full_name', 'lead.customerName'], ['aadhaar_number', 'extracted.aadhaar'], ['gender', 'extracted.gender']] as const).entries()) {
    await db.insert(schema.customCrmFieldMappings).values({ businessAccountId: acct.id, crmField, sourceType: 'dynamic', sourceField, displayName: crmField, sortOrder: i } as any);
  }
  await db.insert(schema.crmStoreCredentials).values({ businessAccountId: acct.id, dealerName: 'Dealer', storeName: 'Test Store', sid: 'SID-1', secret: encrypt('store-secret') } as any);

  const makeLead = async (name: string, photos: [string, string | null][]) => {
    const [l] = await db.insert(schema.whatsappLeads).values({
      businessAccountId: acct.id, senderPhone: '919800000000', customerName: name, customerPhone: '9800000001', status: 'completed',
      extractedData: { store_name: 'Test Store', dealer_name: 'Dealer', aadhaar: VALID, permanent_address: '12 MG Road, Pune, Maharashtra 411001' },
    } as any).returning();
    for (const [scenario, cat] of photos) {
      await db.insert(schema.whatsappLeadAttachments).values({ leadId: l.id, businessAccountId: acct.id, filePath: `https://files.crm-test.example/files/${scenario}.jpg`, fileName: `${scenario}.jpg`, mimeType: 'image/jpeg', documentCategory: cat } as any);
    }
    return l.id;
  };
  const read = async (id: string) => {
    const [l] = await db.select().from(schema.whatsappLeads).where(eq(schema.whatsappLeads.id, id));
    return { ...l, data: (l.extractedData || {}) as Record<string, any>, meta: ((l.customCrmSyncPayload as any)?._crmSync || {}) as any };
  };
  const inThreeMinutes = () => new Date(Date.now() + 3 * 60_000);
  const candidateIds = async (at: Date) => (await worker.findAutoRereadCandidates(at)).map(c => c.leadId);

  // A: the reported case — refused for gender; the front photo has it.
  const A = await makeLead('Gender Missing', [['front_checksum_gender', null], ['back_side', 'aadhaar']]);
  {
    const r = await syncWhatsappLeadToCustomCrm(A, { source: 'flow_completed' });
    const l = await read(A);
    expect(r.status === 'failed' && l.meta.errorKind === 'permanent' && /gender/i.test(l.customCrmSyncError || ''), "first send refused for the gender (permanent)", { status: r.status, kind: l.meta.errorKind, err: l.customCrmSyncError });
    expect(!(await candidateIds(new Date())).includes(A), "not picked up before two minutes have passed");
    expect((await candidateIds(inThreeMinutes())).includes(A), "picked up two minutes after the refusal");
  }
  {
    const out = await worker.autoRereadLead(acct.id, A);
    const l = await read(A);
    expect(out?.filled.join() === 'gender' && out?.resent, "gender filled from the front photo, lead sent again", out);
    expect(l.customCrmSyncStatus === 'synced' && l.data.gender === 'Male', "lead now synced with gender Male", { status: l.customCrmSyncStatus, gender: l.data.gender });
    expect(creates.filter(c => c.name === 'Gender Missing').map(c => c.gender).join('|') === '|Male', "CRM saw one refused and one accepted create (with gender)", creates);
    expect(l.data._autoDocReread?.resent === true && l.data._autoDocReread?.filled?.[0] === 'gender', "the automatic re-read is recorded on the lead", l.data._autoDocReread);
    const atts = await db.select().from(schema.whatsappLeadAttachments).where(eq(schema.whatsappLeadAttachments.leadId, A));
    expect(atts.every(a => a.documentCategory === 'aadhaar'), "the front photo is now in Uploaded Documents", atts.map(a => a.documentCategory));
    expect(await worker.autoRereadLead(acct.id, A) === null, "never twice for one lead");
  }

  // B: refused for its store → photos can't fix it, never picked.
  const B = await makeLead('Store Problem', [['front_checksum_gender', null]]);
  await syncWhatsappLeadToCustomCrm(B, { source: 'flow_completed' });
  expect(!(await candidateIds(inThreeMinutes())).includes(B), "a store/scheme refusal is not re-read", (await read(B)).customCrmSyncError);

  // C: refused, but the photos give nothing new (only the back) → read once, not sent again.
  const C = await makeLead('Back Only', [['back_side', 'aadhaar']]);
  await syncWhatsappLeadToCustomCrm(C, { source: 'flow_completed' });
  {
    const before = creates.filter(c => c.name === 'Back Only').length;
    const out = await worker.autoRereadLead(acct.id, C);
    const l = await read(C);
    expect(out && out.filled.length === 0 && !out.resent, "nothing new on the photos → not sent again", out);
    expect(creates.filter(c => c.name === 'Back Only').length === before && l.customCrmSyncStatus === 'failed', "the CRM wasn't called again", l.customCrmSyncStatus);
    expect(!(await candidateIds(inThreeMinutes())).includes(C), "and it isn't picked up again");
  }

  // D: the re-send is refused again → no loop.
  const D = await makeLead('Always Refused', [['front_checksum_gender', null], ['back_side', 'aadhaar']]);
  await syncWhatsappLeadToCustomCrm(D, { source: 'flow_completed' });
  {
    const out = await worker.autoRereadLead(acct.id, D);
    const l = await read(D);
    expect(out?.resent && l.customCrmSyncStatus === 'failed' && l.meta.source === worker.AUTO_REREAD_SOURCE, "re-sent once, refused again", { out, status: l.customCrmSyncStatus, source: l.meta.source });
    expect(!(await candidateIds(new Date(Date.now() + 10 * 60_000))).includes(D), "a lead refused after its automatic re-send is not picked up again");
  }

  // E: a refusal older than a day isn't swept up (e.g. on the first deploy).
  const E = await makeLead('Old Refusal', [['front_checksum_gender', null]]);
  await syncWhatsappLeadToCustomCrm(E, { source: 'flow_completed' });
  expect(!(await candidateIds(new Date(Date.now() + 25 * 60 * 60_000))).includes(E), "refusals older than a day are left alone");

  fakeAi.close(); crm.close();
  if (failed > 0) { console.error(`\n${failed} check(s) failed.`); process.exit(1); }
  console.log("\nAll automatic re-read checks passed.");
  process.exit(0);
}

main().catch(err => { console.error(err); process.exit(1); });
