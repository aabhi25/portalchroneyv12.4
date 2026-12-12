/**
 * LOS outcome messages to staff in WhatsApp: plain reasons for every real LOS reply seen on
 * production, one message per outcome, the switches, empty leads never sent, and the
 * Dealers & Stores "Send again" for a refused store. Real SQL, fake LOS, no WhatsApp sends.
 *
 *   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55441/postgres?sslmode=disable \
 *   LOS_NOTICE_TEST_DB=1 npx tsx server/services/__tests__/losStaffNotice.integration.test.ts
 */
import http from "http";
import crypto from "crypto";
import type { AddressInfo } from "net";

const url = process.env.DATABASE_URL || "";
if (process.env.LOS_NOTICE_TEST_DB !== "1" || !/@(127\.0\.0\.1|localhost)[:/]/.test(url)) {
  console.error("Refusing to run: set LOS_NOTICE_TEST_DB=1 and point DATABASE_URL at a local throwaway database.");
  process.exit(1);
}
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString("hex");
delete process.env.OPENAI_API_KEY;
delete process.env.CUSTOM_CRM_RELAY_SECRET;

let failed = 0;
function expect(cond: any, label: string, detail?: unknown) {
  if (!cond) { failed++; console.error(`✗ ${label}${detail !== undefined ? ` — got: ${JSON.stringify(detail)}` : ""}`); } else { console.log(`✓ ${label}`); }
}

// Fake LOS behind a fake relay: the reply depends on the applicant's name.
const replies: Record<string, { status: number; body: any }> = {};
const server = http.createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", c => chunks.push(c));
  req.on("end", () => {
    if (req.method === "POST" && req.url === "/relay") {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const fields = body.fields || JSON.parse(body.body || "{}");
      if (new URL(body.targetUrl).pathname === "/api/create") {
        const r = replies[fields.full_name] || { status: 200, body: { success: 1, data: { ApplicationId: "APP-77", ApplicantId: "APL-77" } } };
        res.writeHead(r.status, { "Content-Type": "application/json" });
        return res.end(JSON.stringify(r.body));
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ success: 1 }));
    }
    res.writeHead(404); res.end("{}");
  });
});

async function main() {
  const L = await import("@shared/losReplies");

  // ── Every LOS reply seen on production (Caprion WA, Oct–Dec 2026) ──
  const real: [string, string][] = [
    ["CRM_SYNC_ERROR[json_error]: Name mismatch with PAN, please check the details shared. (HTTP 400 Bad Request)", "name_mismatch"],
    ["CRM_SYNC_ERROR[json_error]: Invalid Scheme Code Found (HTTP 400 Bad Request)", "invalid_scheme"],
    ["CRM_SYNC_ERROR[json_error]: Please provide gender of applicant. (HTTP 417 Expectation Failed)", "gender_missing"],
    ["CRM_SYNC_ERROR[json_error]: This scheme does not allow given loan amount. (HTTP 417 Expectation Failed)", "loan_amount"],
    ["CRM_SYNC_ERROR[json_error]: Not authorized to make this request (HTTP 403 Forbidden)", "store_login"],
    ['CRM_SYNC_ERROR[store_not_mapped]: store "X" is not in Dealers & Stores (or matches more than one row). Fix it in Dealers & Stores, then use Sync.', "store_setup"],
    ["CRM_SYNC_ERROR[json_error]: Array to string conversion (Connection: mastermysql, Host: rds.example.in, Port: 3306, Database: x, SQL: insert into `los_appl", "temporary"],
    ["CRM_SYNC_ERROR[json_error]: Something went wrong. Please try again later. (HTTP 400 Bad Request)", "temporary"],
    ["CRM_SYNC_ERROR[network_error]: no response within 30s — the application may have been created. Check the CRM before syncing again.", "temporary"],
    ["Caprion auth requires a matched store credential", "store_setup"],
    ["CRM_SYNC_ERROR[json_error]: Applicant age must be between 21 and 60 (HTTP 400 Bad Request)", "other"],
  ];
  for (const [raw, code] of real) {
    const r = L.describeLosReply(raw);
    expect(r.code === code, `reply → ${code}: ${raw.slice(22, 70)}`, r.code);
    const text = L.staffNoticeText("rejected", "Rahul S. (…3210)", { reply: r });
    expect(!/caprion|HTTP|CRM_SYNC|SQL|mysql/i.test(text), `  staff text is plain (no lender name, codes or SQL): ${code}`, text);
  }
  expect(L.describeLosReply(real[10][0]).reason === "Applicant age must be between 21 and 60.", "unknown reply shows the LOS's own words, cleaned");
  expect(L.leadLabel("rahul kumar sharma", "+91 98765 43210") === "Rahul S. (…3210)", "label: first name, surname initial, last 4 digits");
  expect(L.leadLabel(null, null) === "this lead", "label without details");
  const sample = L.staffNoticeText("rejected", "Rahul S. (…3210)", { reply: L.describeLosReply(real[0][0]) });
  expect(sample === "❌ Your LOS didn't accept the lead for *Rahul S. (…3210)*.\nReason: The name doesn't match the PAN records.\nWhat to do: Check the name on the PAN card and share the lead again.", "rejection message wording", sample);
  expect(L.staffNoticeText("accepted", "Rahul S. (…3210)", { applicationId: "12345" }) === "✅ Your LOS accepted the lead for *Rahul S. (…3210)*. Application 12345.", "accepted wording");
  expect(/^Check this store's SID and secret/.test(L.adminLosReason(real[4][0]) || "") === false && /SID or secret/.test(L.adminLosReason(real[4][0]) || ""), "portal reason for store login", L.adminLosReason(real[4][0]));

  // ── With the database and a fake LOS ──
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  const realFetch = globalThis.fetch;
  globalThis.fetch = ((input: any, init?: any) => {
    const u = new URL(typeof input === "string" ? input : input.url);
    if (u.hostname !== "127.0.0.1") throw new Error(`test attempted a real network call to ${u.hostname}`);
    return realFetch(input, init);
  }) as typeof fetch;

  const { db } = await import("../../db");
  const schema = await import("@shared/schema");
  const { eq, sql } = await import("drizzle-orm");
  const { encrypt } = await import("../encryptionService");
  const svc = await import("../customCrmService");
  const notice = await import("../losStaffNotice");

  const sent: { phone: string; text: string }[] = [];
  notice.losNoticeDeps.send = async (_acct, phone, text) => { sent.push({ phone, text }); return { success: true }; };

  const [acct] = await db.insert(schema.businessAccounts).values({ name: "LOS Notice Test", website: "https://example.com" } as any).returning();
  await db.insert(schema.customCrmSettings).values({
    businessAccountId: acct.id, enabled: true, autoSyncEnabled: true, name: "LOS",
    apiBaseUrl: "https://crm.crm-test.example", apiEndpoint: "/api/create",
    authType: "checksum_caprion", contentType: "form-data", relayUrl: `http://127.0.0.1:${port}`,
  } as any);
  await db.insert(schema.customCrmFieldMappings).values({ businessAccountId: acct.id, crmField: "full_name", sourceType: "dynamic", sourceField: "lead.customerName", displayName: "full_name", sortOrder: 0 } as any);
  const [store] = await db.insert(schema.crmStoreCredentials).values({ businessAccountId: acct.id, dealerName: "Dealer", storeName: "Test Store", sid: "SID-1", secret: encrypt("store-secret") } as any).returning();
  const setSwitches = (rejected: boolean, accepted: boolean) => db.update(schema.customCrmSettings)
    .set({ notifyStaffRejected: rejected, notifyStaffAccepted: accepted } as any).where(eq(schema.customCrmSettings.businessAccountId, acct.id));
  const STAFF = "919800000000";
  const makeLead = async (name: string | null, extra: Record<string, any> = { store_name: "Test Store", dealer_name: "Dealer" }) => {
    const [l] = await db.insert(schema.whatsappLeads).values({
      businessAccountId: acct.id, senderPhone: STAFF, customerName: name, customerPhone: name ? "9876543210" : null, status: "completed", extractedData: name ? extra : {},
    } as any).returning();
    return l.id as string;
  };
  const sync = (id: string, opts: any = {}) => svc.syncWhatsappLeadToCustomCrm(id, { source: "test", ...opts });
  const lastSent = () => sent[sent.length - 1]?.text || "";

  // Switches off (default): nothing is sent.
  replies["Rahul Sharma"] = { status: 400, body: { success: 0, message: "Name mismatch with PAN, please check the details shared." } };
  let id = await makeLead("Rahul Sharma");
  let r = await sync(id);
  expect(!r.success && sent.length === 0, "switches off: rejected lead, no message", r.message);

  await setSwitches(true, false);
  id = await makeLead("Rahul Sharma");
  r = await sync(id);
  expect(sent.length === 1 && sent[0].phone === STAFF && lastSent().startsWith("❌ Your LOS didn't accept the lead for *Rahul S. (…3210)*") && /PAN records/.test(lastSent()), "rejected → staff told why", lastSent());
  r = await sync(id, { force: true });
  expect(sent.length === 1, "manual Sync with the same rejection → no second message");

  // Fixed and sent again: accepted. Accepted switch off → not told (they weren't promised an answer).
  delete replies["Rahul Sharma"];
  r = await sync(id, { force: true });
  expect(r.success && sent.length === 1, "accepted with 'also when accepted' off → no message");

  await setSwitches(true, true);
  id = await makeLead("Gita Patel");
  r = await sync(id);
  expect(r.success && lastSent() === "✅ Your LOS accepted the lead for *Gita P. (…3210)*. Application APP-77.", "accepted → ✅ message with application", lastSent());

  // LOS down: "we'll keep trying", then accepted on the retry (told even with accepted off).
  await setSwitches(true, false);
  replies["Tom Down"] = { status: 503, body: { success: 0, message: "Service Unavailable" } };
  id = await makeLead("Tom Down");
  const before = sent.length;
  r = await sync(id);
  expect(!r.success && r.retryScheduledAt && lastSent().startsWith("⏳ Your LOS is having a problem right now"), "LOS down → ⏳ we'll keep trying", { msg: r.message, text: lastSent() });
  r = await sync(id, { force: true });
  expect(sent.length === before + 1, "still down on the retry → no second ⏳");
  delete replies["Tom Down"];
  r = await sync(id, { force: true });
  expect(r.success && lastSent().startsWith("✅ Your LOS accepted the lead for *Tom D."), "back up → ✅ even with accepted off (they were promised)", lastSent());

  // Store login refused → shown on Dealers & Stores; Send again after the fix.
  replies["Sana Khan"] = { status: 403, body: { success: 0, message: "Not authorized to make this request" } };
  id = await makeLead("Sana Khan");
  r = await sync(id);
  expect(/SID or secret wasn't accepted/.test(lastSent()) && /admin has been told/.test(lastSent()), "store login refused → staff told the admin will fix it", lastSent());
  let problems = await notice.storeLosProblems(acct.id);
  expect(problems.some(p => p.storeId === store.id && p.code === "store_login" && p.leads === 1), "Dealers & Stores lists the refused store", problems);
  delete replies["Sana Khan"];
  const resend = await notice.resendStoreLeads(acct.id, store.id);
  expect(resend.tried === 1 && resend.accepted === 1, "Send again → accepted", resend);
  expect(lastSent().startsWith("✅ Your LOS accepted the lead for *Sana K."), "…and staff hear it was accepted", lastSent());
  problems = await notice.storeLosProblems(acct.id);
  expect(!problems.some(p => p.code === "store_login"), "store no longer listed once its leads are accepted", problems);

  // Empty lead (staff tapped "No"): never sent, nobody told.
  const n = sent.length;
  id = await makeLead(null);
  r = await sync(id, { force: true });
  expect(r.skipped === "not_eligible" && sent.length === n, "empty lead → not sent, no message", r);
  const [emptyRow] = await db.select().from(schema.whatsappLeads).where(eq(schema.whatsappLeads.id, id));
  expect(emptyRow.customCrmSyncStatus === null, "empty lead keeps no failed status", emptyRow.customCrmSyncStatus);

  // Outside WhatsApp's 24-hour window: not sent, recorded.
  notice.losNoticeDeps.send = async () => ({ success: false, skipped: "outside_24h_window" });
  replies["Late Lead"] = { status: 400, body: { success: 0, message: "Invalid Scheme Code Found" } };
  id = await makeLead("Late Lead");
  await sync(id);
  const [late] = await db.select().from(schema.whatsappLeads).where(eq(schema.whatsappLeads.id, id));
  expect((late.losStaffNotice as any)?.sent === false && (late.losStaffNotice as any)?.notSent === "outside_24h_window", "outside 24h → not sent, noted on the lead", late.losStaffNotice);
  void sql;

  server.close();
  console.log(failed ? `\n${failed} check(s) failed` : "\nAll LOS notice checks passed.");
  process.exit(failed ? 1 : 0);
}

main().catch(err => { console.error(err); process.exit(1); });
