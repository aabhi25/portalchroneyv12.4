/**
 * Journey tune-up on a copy of Caprion WA's lead journey (step layout, field names and document
 * settings only): what it offers, what Apply changes, the "Same address as Aadhaar?" question in a
 * real chat, and Undo putting everything back.
 *
 * Run against a throwaway local database (never the shared or live one):
 *   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55441/postgres?sslmode=disable \
 *   JOURNEY_TUNEUP_TEST_DB=1 npx tsx server/services/__tests__/journeyTuneUp.integration.test.ts
 */
const url = process.env.DATABASE_URL || "";
if (process.env.JOURNEY_TUNEUP_TEST_DB !== "1" || !/@(127\.0\.0\.1|localhost)[:/]/.test(url)) {
  console.error("Refusing to run: set JOURNEY_TUNEUP_TEST_DB=1 and point DATABASE_URL at a local throwaway database.");
  process.exit(1);
}
delete process.env.OPENAI_API_KEY;

let failed = 0;
function expect(cond: any, label: string, detail?: unknown) {
  if (!cond) { failed++; console.error(`✗ ${label}${detail !== undefined ? ` — got: ${JSON.stringify(detail)}` : ""}`); } else { console.log(`✓ ${label}`); }
}

async function main() {
  const { db } = await import("../../db");
  const schema = await import("@shared/schema");
  const { eq, and, desc } = await import("drizzle-orm");
  const { whatsappFlowService } = await import("../whatsappFlowService");
  const tune = await import("../journeyTuneUp");

  const [acct] = await db.insert(schema.businessAccounts).values({ name: "Tune-up Test", website: "https://example.com" } as any).returning();
  await db.insert(schema.whatsappSettings).values({ businessAccountId: acct.id, msg91AuthKey: "k", msg91IntegratedNumberId: "910000000000", autoReplyEnabled: "true" } as any);
  const [flow] = await db.insert(schema.whatsappFlows).values({ businessAccountId: acct.id, name: "Lead Capture Flow", isActive: "true" } as any).returning();

  const details = ["customer_name", "customer_email", "pan", "aadhaar", "company_name", "monthly_salary", "permanent_address", "loan_amount", "account_no.", "ifsc_code"];
  const address = ["current_address", "correspondence_pincode", "correspondence_city", "correspondence_state"];
  const sel = (keys: string[]) => keys.map(k => ({ fieldKey: k, fieldLabel: k, isRequired: true }));
  const upload = (docType: string, label: string) => ({ documentTypes: [{ label, docType, isMandatory: true }] });
  await db.insert(schema.whatsappFlowSteps).values([
    { stepKey: "1", stepOrder: 0, type: "buttons", prompt: "Do you want to share a lead?", options: { buttons: [{ id: "btn_1", title: "Yes" }, { id: "btn_2", title: "No" }] }, nextStepMapping: { btn_1: "2", btn_2: "end_with_ai" } },
    { stepKey: "2", stepOrder: 1, type: "input", saveToField: "customer_phone", prompt: "Please enter the mobile number of customer", options: { requiredFields: ["customer_phone"], selectedFields: sel(["customer_phone"]) } },
    { stepKey: "3", stepOrder: 2, type: "dropdown", saveToField: "dealer_name", prompt: "Please select the dealer you are purchasing from", options: { dropdownItems: [{ id: "d1", title: "Dealer One", value: "Dealer One" }] } },
    { stepKey: "4", stepOrder: 3, type: "dropdown", saveToField: "dealer_city", prompt: "Please select the city", options: { dropdownItems: [{ id: "mumbai", title: "Mumbai", value: "Mumbai" }] } },
    { stepKey: "5", stepOrder: 4, type: "dropdown", saveToField: "store_name", prompt: "Please select your store name", options: { dropdownItems: [{ id: "s1", title: "Store One", value: "Store One" }] } },
    { stepKey: "6", stepOrder: 5, type: "dropdown", saveToField: "scheme_name", prompt: "Please select the EMI Scheme", options: { dropdownItems: [{ id: "6_1", title: "6/1", value: "32" }] } },
    { stepKey: "7", stepOrder: 6, type: "upload", prompt: " Kindly share your aadhaar", options: upload("aadhaar", "Aadhaar Card") },
    { stepKey: "8", stepOrder: 7, type: "upload", prompt: "Please share your PAN", options: upload("pan", "PAN Card") },
    { stepKey: "9", stepOrder: 8, type: "input", prompt: "Kindly share the following customer details:", options: { requiredFields: details, selectedFields: sel(details) } },
    { stepKey: "10", stepOrder: 9, type: "dropdown", saveToField: "occupation", prompt: "Please enter the customer's occupation", options: { dropdownItems: [{ id: "item_1", title: "Salaried", value: "Salaried" }, { id: "item_2", title: "SelfEmployed", value: "SelfEmployed" }, { id: "item_3", title: "Unemployed", value: "Unemployed" }] } },
    { stepKey: "11", stepOrder: 10, type: "text", prompt: "Please enter the following details", options: { requiredFields: address, selectedFields: sel(address) } },
    { stepKey: "12", stepOrder: 11, type: "upload", prompt: "Please upload bank statement", options: upload("bank_statement", "Bank Statement") },
  ].map(s => ({ ...s, flowId: flow.id })) as any);
  await db.insert(schema.documentTypes).values([
    { businessAccountId: acct.id, key: "aadhaar", name: "Aadhaar Card", extractionFields: [{ key: "aadhaar_number", label: "Aadhaar Number", required: true }, { key: "address", label: "Address", required: true }, { key: "gender", label: "Gender", required: true }, { key: "pincode", label: "Pin Code", required: false }, { key: "city", label: "City", required: false }, { key: "state", label: "State", required: false }],
      leadFieldMappings: [{ leadFieldKey: "aadhaar", extractionFieldKey: "aadhaar_number" }, { leadFieldKey: "permanent_address", extractionFieldKey: "address" }, { leadFieldKey: "gender", extractionFieldKey: "gender" }, { leadFieldKey: "city", extractionFieldKey: "city" }, { leadFieldKey: "pincode", extractionFieldKey: "pincode" }, { leadFieldKey: "state", extractionFieldKey: "state" }] },
    { businessAccountId: acct.id, key: "pan", name: "PAN Card", extractionFields: [{ key: "pan_number", label: "PAN Number", required: true }, { key: "full_name", label: "Full Name", required: true }, { key: "dob", label: "Date of Birth", required: true }],
      leadFieldMappings: [{ leadFieldKey: "customer_name", extractionFieldKey: "full_name" }, { leadFieldKey: "pan", extractionFieldKey: "pan_number" }, { leadFieldKey: "date_of_birth", extractionFieldKey: "dob" }] },
    { businessAccountId: acct.id, key: "bank_statement", name: "Bank Statement", extractionFields: [{ key: "account_number", label: "Account Number", required: true }], leadFieldMappings: [] },
  ] as any);

  const stepsNow = async () => db.select().from(schema.whatsappFlowSteps).where(eq(schema.whatsappFlowSteps.flowId, flow.id)).orderBy(schema.whatsappFlowSteps.stepOrder);
  const docNow = async (key: string) => (await db.select().from(schema.documentTypes).where(and(eq(schema.documentTypes.businessAccountId, acct.id), eq(schema.documentTypes.key, key))))[0];
  const before = { steps: await stepsNow(), bank: await docNow("bank_statement") };

  // ── What it offers ──
  let state = await tune.getTuneUpState(acct.id, flow.id);
  expect(state.changes.map(c => c.id).join() === "bank-fill,bank-earlier,same-address,wording", "offers the 4 changes", state.changes.map(c => c.id));
  expect(state.lastApplied === null, "nothing to undo yet");
  for (const c of state.changes) console.log(`   · ${c.title} — ${c.detail}`);

  {
    const { documentTypeService } = await import("../documentTypeService");
    const before = await (whatsappFlowService as any).isDocTypeComplete({}, "bank_statement", acct.id, 1);
    expect(before === false, "before: a statement with no account number read is not accepted", before);
    documentTypeService.clearCache(acct.id);
  }
  // ── Apply ──
  await tune.applyTuneUp(acct.id, flow.id, "tester");
  const steps = await stepsNow();
  expect(steps.map(s => s.stepKey).join() === "1,2,3,4,5,6,7,8,12,9,10,13,11", "order: bank statement after PAN, new question before address", steps.map(s => s.stepKey));
  expect(steps.every((s, i) => s.stepOrder === i), "step orders are 0…12 with no gaps");
  const bank = await docNow("bank_statement");
  expect((bank.extractionFields as any[]).some(f => f.key === "ifsc_code" && !f.required), "bank statement reads IFSC (optional)");
  expect((bank.extractionFields as any[]).some(f => f.key === "account_number" && f.required === false), "account number no longer required on the statement");
  {
    // A real statement whose numbers the AI couldn't read is accepted (no re-upload loop)…
    const { documentTypeService } = await import("../documentTypeService");
    documentTypeService.clearCache(acct.id);
    const complete = await (whatsappFlowService as any).isDocTypeComplete({}, "bank_statement", acct.id, 1);
    expect(complete === true, "statement with nothing read still counts as received", complete);
    // …and the details question then asks staff for both.
    const detailsStep = (await stepsNow()).find(s => s.stepKey === "9")!;
    const ask = (whatsappFlowService as any).buildStepResponse(detailsStep, { customer_name: "Test Person", pan: "ABCDE1234F", aadhaar: "123412341234", permanent_address: "x" });
    expect(/account/i.test(ask?.text || "") && /ifsc/i.test(ask?.text || ""), "details question asks for account no. and IFSC", ask?.text);
    const askFilled = (whatsappFlowService as any).buildStepResponse(detailsStep, { customer_name: "Test Person", pan: "ABCDE1234F", aadhaar: "123412341234", permanent_address: "x", "account_no.": "1", ifsc_code: "HDFC0001234" });
    expect(!/account|ifsc/i.test(askFilled?.text || ""), "…but not when the statement filled them", askFilled?.text);
  }
  const maps = (bank.leadFieldMappings as any[]).map(m => `${m.extractionFieldKey}>${m.leadFieldKey}`).join();
  expect(maps === "account_number>account_no.,ifsc_code>ifsc_code", "bank statement fills account_no. and ifsc_code", maps);
  const same = steps.find(s => s.stepKey === "13")!;
  expect(same.type === "buttons" && same.saveToField === "address_same_as_aadhaar", "new Yes/No step saved as address_same_as_aadhaar");
  const copies = ((same.options as any).copyFields.addr_same_yes as any[]).map(c => `${c.from}>${c.to}`).join();
  expect(copies === "permanent_address>current_address,pincode>correspondence_pincode,city>correspondence_city,state>correspondence_state", "Yes copies the Aadhaar address fields", copies);
  expect(steps.find(s => s.stepKey === "7")!.prompt === "Share the customer's Aadhaar card (front and back)", "Aadhaar wording");
  expect(steps.find(s => s.stepKey === "12")!.prompt.startsWith("Upload the customer's bank statement"), "bank statement wording");
  const occ = (steps.find(s => s.stepKey === "10")!.options as any).dropdownItems[1];
  expect(occ.title === "Self-employed" && occ.value === "SelfEmployed", "Self-employed shown, SelfEmployed still saved", occ);
  state = await tune.getTuneUpState(acct.id, flow.id);
  expect(state.changes.length === 0 && state.lastApplied?.changes.length === 4, "after apply: nothing left, undo available", state);
  let threw = false;
  try { await tune.applyTuneUp(acct.id, flow.id, "tester"); } catch { threw = true; }
  expect(threw, "applying twice is refused");

  // ── In a chat ──
  const send = (phone: string, text: string, tap = false) => whatsappFlowService.processMessage(acct.id, phone, text, undefined, tap);
  const sessionOf = async (phone: string) => (await db.select().from(schema.whatsappFlowSessions)
    .where(and(eq(schema.whatsappFlowSessions.businessAccountId, acct.id), eq(schema.whatsappFlowSessions.senderPhone, phone)))
    .orderBy(desc(schema.whatsappFlowSessions.createdAt)).limit(1))[0];
  const fromDocs = {
    customer_phone: "9000000000", dealer_name: "Dealer One", dealer_city: "Mumbai", store_name: "Store One", scheme_name: "32",
    customer_name: "Test Person", pan: "ABCDE1234F", aadhaar: "123412341234", permanent_address: "12 Test Road, Andheri",
    pincode: "400053", city: "Mumbai", state: "Maharashtra", "account_no.": "1234567890", ifsc_code: "HDFC0001234",
    customer_email: "t@example.com", company_name: "Acme", monthly_salary: "50000", loan_amount: "100000",
  };
  const atOccupation = async (phone: string, data: Record<string, any>) => {
    const r = await send(phone, "hi");
    expect(r.handled, `${phone}: journey starts`);
    const s = await sessionOf(phone);
    await db.update(schema.whatsappFlowSessions).set({ currentStepKey: "10", collectedData: data }).where(eq(schema.whatsappFlowSessions.id, s.id));
    return send(phone, "item_1", true);
  };

  {
    const P = "919200000001";
    let r = await atOccupation(P, { ...fromDocs });
    expect(r.response?.type === "buttons" && /same as on their Aadhaar/.test(r.response.text), "after occupation: asks 'same as Aadhaar?'", r.response);
    r = await send(P, "addr_same_yes", true);
    expect(r.flowCompleted, "Yes, same → address skipped, journey done", r.response?.text);
    const d = r.collectedData || (await sessionOf(P)).collectedData as any;
    expect(d.current_address === "12 Test Road, Andheri" && d.correspondence_pincode === "400053" && d.correspondence_city === "Mumbai" && d.correspondence_state === "Maharashtra",
      "Yes copies address, pincode, city, state", d);
    expect(d.address_same_as_aadhaar === "Yes, same", "answer saved", d.address_same_as_aadhaar);
  }
  {
    const P = "919200000002";
    await atOccupation(P, { ...fromDocs });
    const r = await send(P, "addr_same_no", true);
    expect(!r.flowCompleted && /Current Address|current_address/i.test(r.response?.text || ""), "No, different → asks the address details", r.response?.text);
    const d = (await sessionOf(P)).collectedData as any;
    expect(!d.current_address, "No copies nothing", d.current_address);
  }
  {
    const P = "919200000003";
    const { permanent_address, ...noAddress } = fromDocs;
    const r = await atOccupation(P, noAddress);
    expect(!/same as on their Aadhaar/.test(r.response?.text || "") && /current_address|Current Address|following details/i.test(r.response?.text || ""),
      "Aadhaar address not read → question skipped, address asked", r.response?.text);
  }
  {
    // Someone who already typed the address (e.g. a chat that was past this point) isn't asked again.
    const P = "919200000004";
    const r = await atOccupation(P, { ...fromDocs, current_address: "x", correspondence_pincode: "1", correspondence_city: "y", correspondence_state: "z" });
    expect(r.flowCompleted, "address already filled → no question, journey done", r.response?.text);
  }

  // ── Undo ──
  await tune.undoTuneUp(acct.id, flow.id);
  const undone = await stepsNow();
  const shape = (ss: any[]) => ss.map(s => `${s.stepKey}|${s.stepOrder}|${s.prompt}|${JSON.stringify(s.options)}`).join("\n");
  expect(shape(undone) === shape(before.steps), "undo: steps exactly as before (new step removed)");
  const bankBack = await docNow("bank_statement");
  expect(JSON.stringify(bankBack.extractionFields) === JSON.stringify(before.bank.extractionFields) && JSON.stringify(bankBack.leadFieldMappings) === "[]", "undo: bank statement settings as before");
  state = await tune.getTuneUpState(acct.id, flow.id);
  expect(state.changes.length === 4 && state.lastApplied === null, "after undo: the 4 changes are offered again", state.changes.length);

  // ── A journey without these fields gets nothing ──
  const [other] = await db.insert(schema.whatsappFlows).values({ businessAccountId: acct.id, name: "Menu", isActive: "false" } as any).returning();
  await db.insert(schema.whatsappFlowSteps).values({ flowId: other.id, stepKey: "1", stepOrder: 0, type: "buttons", prompt: "Hi! How can we help?", options: { buttons: [{ id: "a", title: "Fees" }] } } as any);
  expect((await tune.getTuneUpState(acct.id, other.id)).changes.length === 0, "a plain menu journey is offered nothing");

  console.log(failed ? `\n${failed} check(s) failed` : "\nAll journey tune-up checks passed.");
  process.exit(failed ? 1 : 0);
}

main().catch(err => { console.error(err); process.exit(1); });
