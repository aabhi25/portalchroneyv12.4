import assert from "node:assert/strict";
import { normalizeMessageNudgeItems, shownMessageNudges } from "@shared/messageNudges";
import { bubbleStyleOf, bubbleSwitchesFor, groupBubbleStyleOf, groupBubblePublishFields } from "@shared/popupBubble";

// The bubble choice is read from the two switches: Chat messages win, the Simple bubble is on by default.
assert.equal(bubbleStyleOf({ messageNudgeEnabled: "true", proactiveNudgeEnabled: "true" }), "chat");
assert.equal(bubbleStyleOf({ messageNudgeEnabled: "false" }), "simple");
assert.equal(bubbleStyleOf({ messageNudgeEnabled: false, proactiveNudgeEnabled: false }), "off");
assert.deepEqual(bubbleSwitchesFor("off"), { messageNudgeEnabled: false, proactiveNudgeEnabled: false });
assert.deepEqual(bubbleSwitchesFor("simple"), { messageNudgeEnabled: false, proactiveNudgeEnabled: true });
// Groups saved before the choice: Chat messages only if on and written.
const written = [{ message: "Hi", delay: 5 }];
assert.equal(groupBubbleStyleOf({ bubbleStyle: null, messageNudgeEnabled: "true", messageNudgeItems: written }), "chat");
assert.equal(groupBubbleStyleOf({ bubbleStyle: null, messageNudgeEnabled: "true", messageNudgeItems: [] }), "own");
assert.equal(groupBubbleStyleOf({ bubbleStyle: "off", messageNudgeEnabled: "true", messageNudgeItems: written }), "off");
assert.deepEqual(groupBubblePublishFields("own", written), {});
assert.deepEqual(groupBubblePublishFields("chat", []), {});
assert.deepEqual(groupBubblePublishFields("off", written), { messageNudgeEnabled: "false", proactiveNudgeEnabled: "false" });
assert.equal(groupBubblePublishFields("chat", written).messageNudgeEnabled, "true");

// Always three slots, so a message keeps its number.
assert.equal(normalizeMessageNudgeItems(null).length, 3);
assert.equal(normalizeMessageNudgeItems([{ message: "a", delay: 5 }, {}, {}, { message: "d", delay: 5 }]).length, 3);
// The first message may show right away (0 s); the others wait at least 5 s after the one before.
assert.deepEqual(normalizeMessageNudgeItems([{ message: "a ", delay: -3 }])[0], { message: "a ", delay: 0 });
assert.deepEqual(normalizeMessageNudgeItems([{ message: "a ", delay: 1 }])[0], { message: "a ", delay: 1 });
assert.equal(normalizeMessageNudgeItems([{ message: "a", delay: 0 }, { message: "b", delay: 0 }])[1].delay, 5);
assert.equal(normalizeMessageNudgeItems([{ message: "a", delay: 999 }])[0].delay, 120);
assert.equal(normalizeMessageNudgeItems([{ message: "x".repeat(600), delay: 10 }])[0].message.length, 500);
assert.equal(normalizeMessageNudgeItems([{ message: 5, delay: "soon" }])[0].delay, 20);

const items = [{ message: " one ", delay: 5 }, { message: "   ", delay: 5 }, { message: "three", delay: 5 }];
// Only the numbers asked for, in the business's order, without empty slots or unknown numbers.
assert.deepEqual(shownMessageNudges(items, [2, 0, 1, 7, "0"]), [{ index: 0, text: "one" }, { index: 2, text: "three" }]);
assert.deepEqual(shownMessageNudges(items, []), []);
assert.deepEqual(shownMessageNudges(items, "0"), []);
assert.deepEqual(shownMessageNudges(null, [0]), []);

console.log("messageNudges tests passed");

// Saving, against a test database: MESSAGE_NUDGE_TEST_DB=1 and DATABASE_URL.
if (process.env.MESSAGE_NUDGE_TEST_DB) {
  const { storage } = await import("../../storage");
  const { saveShownMessageNudges } = await import("../messageNudgeService");
  const { pool } = await import("../../db");
  const { rows: [{ id: businessAccountId }] } = await pool.query("SELECT id FROM business_accounts LIMIT 1");
  const { rows: [{ id: otherBusinessId }] } = await pool.query("SELECT id FROM business_accounts WHERE id <> $1 LIMIT 1", [businessAccountId]);
  const before = await storage.getWidgetSettings(businessAccountId);
  const conversation = await storage.createConversation({ businessAccountId, title: "Message nudge test" });
  const otherChat = await storage.createConversation({ businessAccountId: otherBusinessId, title: "Message nudge test" });
  const texts = async () => (await storage.getMessagesByConversation(conversation.id, businessAccountId)).map((m) => m.content);
  try {
    const nudgeItems = [{ message: "First **one**", delay: 5 }, { message: "Second\nline", delay: 5 }, { message: "Third", delay: 5 }];

    // Off: nothing is saved.
    await storage.upsertWidgetSettings(businessAccountId, { messageNudgeEnabled: "false", messageNudgeItems: nudgeItems });
    assert.deepEqual(await saveShownMessageNudges(businessAccountId, conversation.id, [0]), []);
    assert.deepEqual(await texts(), []);

    await storage.upsertWidgetSettings(businessAccountId, { messageNudgeEnabled: "true", messageNudgeItems: nudgeItems });
    // Another business's chat, and a spam chat: nothing is saved.
    assert.deepEqual(await saveShownMessageNudges(businessAccountId, otherChat.id, [0]), []);
    assert.deepEqual(await saveShownMessageNudges(businessAccountId, "temp_x", [0]), []);
    // Only the messages shown, with the text from the settings.
    assert.deepEqual(await saveShownMessageNudges(businessAccountId, conversation.id, [0, 1]), ["First **one**", "Second\nline"]);
    assert.deepEqual(await texts(), ["First **one**", "Second\nline"]);
    // A chat that has messages already is left alone.
    assert.deepEqual(await saveShownMessageNudges(businessAccountId, conversation.id, [2]), []);
    assert.deepEqual(await texts(), ["First **one**", "Second\nline"]);
    // A journey that starts every chat waits: the first reply doesn't answer its question, which is asked now.
    const { journeyOrchestrator } = await import("../journeyOrchestrator");
    const { journeyService } = await import("../journeyService");
    const [{ id: startupJourney }] = (await pool.query(
      "INSERT INTO conversation_journeys (business_account_id, name, journey_type, status, start_from_scratch) VALUES ($1, 'Nudge start-up', 'form', 'active', 'true') RETURNING id",
      [businessAccountId],
    )).rows;
    await pool.query("INSERT INTO journey_steps (journey_id, step_order, question_text, question_type, multiple_choice_options) VALUES ($1, 0, 'Which course?', 'radio', '[\"MBA\",\"MCA\"]')", [startupJourney]);
    const startupRun = async (firstQuestionHidden: boolean, message: string) => {
      const chat = await storage.createConversation({ businessAccountId, title: "Message nudge test" });
      const result = await journeyOrchestrator.processUserMessageEngineDriven(chat.id, `nudge-test-${chat.id}`, businessAccountId, message, { firstQuestionHidden });
      const state = await journeyService.getJourneyState(chat.id);
      const { rows: answers } = await pool.query("SELECT 1 FROM journey_responses WHERE conversation_id = $1", [chat.id]);
      await pool.query("DELETE FROM conversations WHERE id = $1", [chat.id]);
      return { result, state, answers: answers.length };
    };
    try {
      journeyService.invalidateJourneyCache(businessAccountId);
      const hidden = await startupRun(true, "YES");
      assert.equal(hidden.result.formStep?.questionText, "Which course?");
      assert.equal(hidden.answers, 0);
      assert.equal(hidden.state?.triggerMessage, undefined); // A plain yes leaves the AI nothing to answer later.
      assert.equal((await startupRun(true, "What are the fees?")).state?.triggerMessage, "What are the fees?");
      // Without nudges the first question was the greeting, so this message is its answer.
      assert.equal((await startupRun(false, "MBA")).answers, 1);
    } finally {
      await pool.query("DELETE FROM conversation_journeys WHERE id = $1", [startupJourney]);
      journeyService.invalidateJourneyCache(businessAccountId);
    }

    // Publishing from a group.
    const { rows: [{ id: groupId }] } = await pool.query("INSERT INTO account_groups (name, owner_user_id) SELECT 'Message nudge test', id FROM users LIMIT 1 RETURNING id");
    try {
      await pool.query("INSERT INTO account_group_members (group_id, business_account_id) VALUES ($1, $2)", [groupId, businessAccountId]);
      // A group with no messages leaves the account's own alone.
      await storage.upsertGroupExtraSettings(groupId, { messageNudgeEnabled: "false", messageNudgeItems: normalizeMessageNudgeItems(null) });
      await storage.publishGroupExtraSettingsToMembers(groupId);
      let account = await storage.getWidgetSettings(businessAccountId);
      assert.equal(account?.messageNudgeEnabled, "true");
      assert.equal(shownMessageNudges(account?.messageNudgeItems, [0])[0].text, "First **one**");
      // A group with messages replaces them; "Each account's own" leaves them; "Off" turns both bubbles off everywhere.
      await storage.upsertGroupExtraSettings(groupId, { bubbleStyle: "chat", messageNudgeEnabled: "true", messageNudgeItems: [{ message: "From the group", delay: 15 }] });
      await storage.publishGroupExtraSettingsToMembers(groupId);
      account = await storage.getWidgetSettings(businessAccountId);
      assert.deepEqual(normalizeMessageNudgeItems(account?.messageNudgeItems)[0], { message: "From the group", delay: 15 });
      await storage.upsertGroupExtraSettings(groupId, { bubbleStyle: "own", messageNudgeEnabled: "false" });
      await storage.publishGroupExtraSettingsToMembers(groupId);
      account = await storage.getWidgetSettings(businessAccountId);
      assert.equal(account?.messageNudgeEnabled, "true");
      await storage.upsertGroupExtraSettings(groupId, { bubbleStyle: "off" });
      await storage.publishGroupExtraSettingsToMembers(groupId);
      account = await storage.getWidgetSettings(businessAccountId);
      assert.equal(account?.messageNudgeEnabled, "false");
      assert.equal(account?.proactiveNudgeEnabled, "false");
    } finally {
      await pool.query("DELETE FROM account_groups WHERE id = $1", [groupId]);
    }
    console.log("messageNudges database tests passed");
  } finally {
    await storage.upsertWidgetSettings(businessAccountId, {
      // Publishing also copies these from the group.
      responseLength: before?.responseLength,
      autoOpenChat: before?.autoOpenChat,
      openingSoundEnabled: before?.openingSoundEnabled,
      openingSoundStyle: before?.openingSoundStyle,
      inactivityNudgeEnabled: before?.inactivityNudgeEnabled,
      inactivityNudgeDelay: before?.inactivityNudgeDelay,
      inactivityNudgeMessage: before?.inactivityNudgeMessage,
      smartNudgeEnabled: before?.smartNudgeEnabled,
      messageNudgeEnabled: before?.messageNudgeEnabled ?? "false",
      messageNudgeItems: before?.messageNudgeItems ?? null,
      proactiveNudgeEnabled: before?.proactiveNudgeEnabled ?? "true",
    });
    await pool.query("DELETE FROM messages WHERE conversation_id = ANY($1)", [[conversation.id, otherChat.id]]);
    await pool.query("DELETE FROM conversations WHERE id = ANY($1)", [[conversation.id, otherChat.id]]);
    await pool.end();
  }
  process.exit(0); // storage keeps timers running
}
