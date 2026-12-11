/**
 * Journey fixes from the Jaro chat review (Dec 2026), against a throwaway database:
 * - website: trigger words match whole words only and don't start a form inside a mid-chat question;
 * - WhatsApp: typed menu answers ("HR", "2", "check eligibility") are understood;
 * - WhatsApp: after finishing or pausing a journey, the next message goes to the AI (no welcome
 *   again) unless they ask to restart; a tap on an old button carries on from that question;
 * - WhatsApp: one off-topic nudge, then the journey steps aside quietly;
 * - WhatsApp: "Talk to counsellor" / "call me" is saved, answered with a call promise, and flagged
 *   for the CRM; {name} is filled in and "Thanks, !" never goes out;
 * - WhatsApp: a list that fails to send goes as numbered text;
 * - lead score: a call request makes the lead hot.
 *
 *   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55601/postgres?sslmode=disable \
 *   JOURNEY_FIXES_TEST_DB=1 npx tsx server/services/__tests__/journeyChatFixes.integration.test.ts
 */
const url = process.env.DATABASE_URL || "";
if (process.env.JOURNEY_FIXES_TEST_DB !== "1" || !/@(127\.0\.0\.1|localhost)[:/]/.test(url)) {
  console.error("Refusing to run: set JOURNEY_FIXES_TEST_DB=1 and point DATABASE_URL at a local throwaway database.");
  process.exit(1);
}
// No AI in this test: every AI step must fall back to its plain behaviour.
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
  const { journeyService } = await import("../journeyService");
  const { whatsappAutoReplyService } = await import("../whatsappAutoReplyService");
  const { scoreFromSignals } = await import("../leadScoringService");

  // ── Website: when a message starts a journey ──────────────────────────────
  {
    const [acct] = await db.insert(schema.businessAccounts).values({ name: "Web Journey Test", website: "https://example.com" } as any).returning();
    const [journey] = await db.insert(schema.conversationJourneys).values({
      businessAccountId: acct.id, name: "Fee form", journeyType: "form", status: "active", triggerMode: "auto",
      triggerKeywords: JSON.stringify(["fee", "hi", "yes", "check eligibility"]),
    } as any).returning();
    const newChat = async () => (await db.insert(schema.conversations).values({ businessAccountId: acct.id, title: "t" } as any).returning())[0];

    let c = await newChat();
    expect(await journeyService.pickJourneyToStart(c.id, acct.id, "which specialisation is best?") === null, 'website: "hi" inside "which" starts nothing');
    expect(await journeyService.pickJourneyToStart(c.id, acct.id, "nahi chahiye") === null, 'website: "hi" inside "nahi" starts nothing');
    expect((await journeyService.pickJourneyToStart(c.id, acct.id, "Hi!"))?.journeyId === journey.id, 'website: a plain "Hi!" starts the journey');
    expect((await journeyService.pickJourneyToStart(c.id, acct.id, "What is the fee?"))?.journeyId === journey.id, "website: first-message fee question picks the journey (the AI answers first)");

    c = await newChat();
    await db.insert(schema.messages).values([
      { conversationId: c.id, role: "user", content: "tell me about the online MBA" },
      { conversationId: c.id, role: "assistant", content: "Sure! It's a two-year programme…" },
    ] as any);
    expect(await journeyService.pickJourneyToStart(c.id, acct.id, "and what is the fee for this course?") === null, "website: mid-chat question with a trigger word doesn't start the form");
    expect((await journeyService.pickJourneyToStart(c.id, acct.id, "and what is the fee for this course?", { afterAnswer: true }))?.journeyId === journey.id, "website: …but it starts after the AI has answered it");
    expect((await journeyService.pickJourneyToStart(c.id, acct.id, "check eligibility"))?.journeyId === journey.id, "website: a short command mid-chat still starts the form");

    // "Yes" answering the AI's own question carries on the chat; "Reply YES" bubbles still start the form.
    c = await newChat();
    const t0 = Date.now() - 60_000;
    await db.insert(schema.messages).values([
      { conversationId: c.id, role: "user", content: "Hospital & healthcare mgmt", createdAt: new Date(t0) },
      { conversationId: c.id, role: "assistant", content: "It builds leadership skills for the healthcare sector. Are you exploring it for career growth?", createdAt: new Date(t0 + 1000) },
    ] as any);
    expect(await journeyService.pickJourneyToStart(c.id, acct.id, "Yes") === null, 'website: "Yes" to the AI\'s question doesn\'t start the form');
    await db.insert(schema.messages).values({ conversationId: c.id, role: "assistant", content: 'Fees, EMI, syllabus and more.\n\nReply "YES" and our admission team will assist you further.', createdAt: new Date(t0 + 2000) } as any);
    expect((await journeyService.pickJourneyToStart(c.id, acct.id, "YES"))?.journeyId === journey.id, 'website: "YES" under a \'Reply "YES"\' bubble starts the form');
    c = await newChat();
    await db.insert(schema.messages).values({ conversationId: c.id, role: "assistant", content: "Which specialisation would you like to explore?" } as any);
    expect((await journeyService.pickJourneyToStart(c.id, acct.id, "yes"))?.journeyId === journey.id, 'website: "yes" before the AI has replied (only opening nudges) still starts the form');
  }

  // ── Website: a number typed under a numbered list ─────────────────────────
  {
    const { numberedListPick, answersBotQuestion } = await import("../journeyTrigger");
    const specs = "Explore the Online MBA specialisations:\n\n1. Marketing\n2. Finance\n3. HR Management\n\nWhich specialisation would you like to explore?";
    const info = "Here's everything you may want to know:\n\n1. Fees Details\n2. No Cost EMI\n3. Admission Documents";
    expect(numberedListPick("1", [specs, info]) === "Fees Details", 'website: "1" picks from the list shown last', numberedListPick("1", [specs, info]));
    expect(numberedListPick("2.", [specs]) === "Finance", 'website: "2." picks Finance');
    expect(numberedListPick("9", [specs, info]) === null, "website: a number not in the list picks nothing");
    expect(numberedListPick("9876543210", [info]) === null, "website: a mobile number is never a list pick");
    expect(numberedListPick("1", ["Step 1. Fill the form to apply."]) === null, "website: a single numbered sentence isn't a menu");
    expect(numberedListPick("2", [info, "Sure, the fee is ₹3,70,000."]) === "No Cost EMI", "website: the newest bubble with a list counts");
    expect(answersBotQuestion("ok", "Would you like the EMI options?"), "answersBotQuestion: ok to a question");
    expect(!answersBotQuestion("fees", "Would you like the EMI options?"), "answersBotQuestion: a topic word isn't an answer");
    expect(!answersBotQuestion("yes", "Here are the fees. Thanks for asking."), "answersBotQuestion: no question asked");
  }

  // ── WhatsApp journey set-up ───────────────────────────────────────────────
  const [acct] = await db.insert(schema.businessAccounts).values({ name: "WA Journey Test", website: "https://example.com" } as any).returning();
  await db.insert(schema.whatsappSettings).values({ businessAccountId: acct.id, msg91AuthKey: "test-key", msg91IntegratedNumberId: "910000000000", autoReplyEnabled: "true" } as any);
  const [flow] = await db.insert(schema.whatsappFlows).values({
    businessAccountId: acct.id, name: "MBA", isActive: "true", repeatMode: "loop", completionMessage: "Thanks, {name}! You're all set 😊",
  } as any).returning();
  await db.insert(schema.whatsappFlowSteps).values([
    { flowId: flow.id, stepKey: "welcome", stepOrder: 1, type: "buttons", prompt: "Hi! How can we help?", saveToField: "interest",
      options: { buttons: [{ id: "elig", title: "Check eligibility" }, { id: "fees", title: "Fee details" }, { id: "talk", title: "Talk to counsellor" }] },
      nextStepMapping: { elig: "spec", fees: "spec", talk: "bye" } },
    { flowId: flow.id, stepKey: "spec", stepOrder: 2, type: "dropdown", prompt: "Which specialisation?", saveToField: "specialisation",
      options: { dropdownItems: [{ id: "mkt", title: "Marketing Management" }, { id: "fin", title: "Finance" }, { id: "hr", title: "Human Resource Management" }] },
      defaultNextStep: "bye" },
    { flowId: flow.id, stepKey: "bye", stepOrder: 3, type: "end", prompt: "Thanks, ! 😊 You're all set" },
  ] as any);
  const latestSession = async (phone: string) => (await db.select().from(schema.whatsappFlowSessions)
    .where(and(eq(schema.whatsappFlowSessions.businessAccountId, acct.id), eq(schema.whatsappFlowSessions.senderPhone, phone)))
    .orderBy(desc(schema.whatsappFlowSessions.createdAt)).limit(1))[0];
  const send = (phone: string, text: string, tap = false) => whatsappFlowService.processMessage(acct.id, phone, text, undefined, tap);

  // ── Typed menu answers ────────────────────────────────────────────────────
  {
    const P = "919100000001";
    let r = await send(P, "hello");
    expect(r.handled && r.response?.type === "buttons", "welcome menu for a new person", r.response?.type);
    r = await send(P, "check eligibility");
    expect(r.handled && /specialisation/i.test(r.response?.text || ""), 'typed "check eligibility" picks the button', r.response?.text);
    r = await send(P, "HR");
    expect(r.flowCompleted && (r.collectedData?.specialisation === "Human Resource Management"), 'typed "HR" picks Human Resource Management', r.collectedData);
    expect(r.response?.text === "Thanks! 😊 You're all set", '"Thanks, !" is mended', r.response?.text);

    // Finished a moment ago: their next message goes to the AI, not the welcome menu again.
    r = await send(P, "what is the fee?");
    expect(!r.handled && r.shouldFallbackToAI, "after finishing, a question goes to the AI (no restart)", r);
    r = await send(P, "restart");
    expect(r.handled && r.response?.type === "buttons", '"restart" starts the journey again', r.response?.type);
    r = await send(P, "2");
    expect(r.handled && /specialisation/i.test(r.response?.text || ""), 'typed "2" picks the second button', r.response?.text);
  }

  // ── Counsellor tap and {name} ─────────────────────────────────────────────
  {
    const P = "919100000002";
    await send(P, "hi");
    const r = await send(P, "talk", true);
    expect(r.flowCompleted && r.callbackRequested, "counsellor tap finishes and is flagged for the CRM", { done: r.flowCompleted, cb: r.callbackRequested });
    expect(/counsellor will call/i.test(r.response?.text || ""), "counsellor tap gets a call promise, not a goodbye", r.response?.text);
    expect(r.collectedData?.callback_requested === "Yes", "callback_requested saved with the journey answers", r.collectedData);

    // An old "Check eligibility" tap from the welcome message: carry on from that question.
    const r2 = await send(P, "elig", true);
    expect(r2.handled && /specialisation/i.test(r2.response?.text || ""), "old button tap resumes the journey at that question", r2.response?.text);
  }

  // ── Off-topic: one nudge, then the journey steps aside; "call me" ─────────
  {
    const P = "919100000003";
    await send(P, "hi");
    await send(P, "Check eligibility");
    let r = await send(P, "what about placements");
    expect(r.handled && r.response?.type === "text", "first off-topic message gets a reply with a nudge", r);
    r = await send(P, "and the duration");
    expect(!r.handled && r.shouldFallbackToAI && !r.response, "second off-topic message: the AI answers, no 'paused the form' text", r);
    const s = await latestSession(P);
    expect(s.status === "expired" && (s.collectedData as any)?._ended === "paused", "the journey is marked paused", { status: s.status, ended: (s.collectedData as any)?._ended });
    r = await send(P, "ok thanks");
    expect(!r.handled && r.shouldFallbackToAI, "after a pause, the next message isn't the welcome again", r);
    r = await send(P, "fin", true);
    expect(r.flowCompleted && r.collectedData?.specialisation === "Finance", "old dropdown tap after the pause carries on", r.collectedData);

    const Q = "919100000004";
    await send(Q, "hi");
    await send(Q, "Check eligibility");
    r = await send(Q, "please call me");
    expect(r.flowCompleted && r.callbackRequested && /counsellor will call/i.test(r.response?.text || ""), 'typed "please call me" ends the journey with a call promise', r);
  }

  // ── A list that fails to send goes as numbered text ───────────────────────
  {
    const sent: string[] = [];
    const svc = whatsappAutoReplyService as any;
    const origList = svc.sendInteractiveList, origText = svc.sendWhatsAppMessage, origStore = svc.storeOutgoingMessage;
    svc.sendInteractiveList = async () => ({ success: false, error: "MSG91 returned 502 (not JSON)" });
    svc.sendWhatsAppMessage = async (_s: any, _p: string, text: string) => { sent.push(text); return { success: true }; };
    svc.storeOutgoingMessage = async () => {};
    const [settings] = await db.select().from(schema.whatsappSettings).where(eq(schema.whatsappSettings.businessAccountId, acct.id));
    const r = await whatsappAutoReplyService.sendFlowResponse(settings, "919100000005", {
      type: "list", text: "Which specialisation?", buttonText: "Select",
      sections: [{ title: "Options", rows: [{ id: "mkt", title: "Marketing Management" }, { id: "fin", title: "Finance" }] }],
    });
    svc.sendInteractiveList = origList; svc.sendWhatsAppMessage = origText; svc.storeOutgoingMessage = origStore;
    expect(r.success && /1\. Marketing Management\n2\. Finance/.test(sent[0] || ""), "failed list goes as numbered text", sent[0]);
  }

  // ── Lead score ────────────────────────────────────────────────────────────
  {
    const base = {
      now: new Date(), lastActivityAt: new Date(), sharedDetails: false, hasPhone: true, hasEmail: false, hasName: false, phoneConfirmed: true,
      enquiryCount: 1, websiteChats: 0, buyingQuestion: false, interest: null, callsAnswered: 0, callsUnanswered: 0, lastOutcome: null,
      followUpRead: false, followUpFailed: false, whatsappReplies: 1, movedToWhatsapp: false,
    } as any;
    expect(scoreFromSignals(base).temperature !== "hot", "without a call request the lead isn't hot");
    const s = scoreFromSignals({ ...base, callbackRequested: true });
    expect(s.temperature === "hot" && s.reasons.up.includes("Asked for a counsellor call"), "a call request makes the lead hot", s);
  }

  console.log(failed ? `\n${failed} check(s) failed` : "\nAll journey fix checks passed.");
  process.exit(failed ? 1 : 0);
}

main().catch(err => { console.error(err); process.exit(1); });
