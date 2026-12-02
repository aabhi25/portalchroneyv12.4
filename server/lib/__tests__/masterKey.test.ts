/**
 * Whose OpenAI key pays: the key each call is sent with, against a pretend OpenAI.
 * Run: `npx tsx server/lib/__tests__/masterKey.test.ts`
 */
import http from "http";
import type { AddressInfo } from "net";
import { createOpenAI, __setUsageRecorderForTests } from "../openaiClient";
import { __resetMasterKeyForTests, getKeyMode, payingOpenAIKey, setMasterKeyState } from "../masterKey";
import { keyModeOf } from "../../services/masterKeySettings";

let failed = 0;
function expect(cond: any, label: string, detail?: unknown) {
  if (!cond) { failed++; console.error(`✗ ${label}${detail !== undefined ? ` — got: ${JSON.stringify(detail)}` : ""}`); } else { console.log(`✓ ${label}`); }
}

const keysSeen: string[] = [];
const server = http.createServer((req, res) => {
  keysSeen.push(String(req.headers.authorization || "").replace("Bearer ", ""));
  req.resume();
  req.on("end", () => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: "c", object: "chat.completion", created: 1, model: "gpt-6-luna", choices: [{ index: 0, message: { role: "assistant", content: "Hi" }, finish_reason: "stop" }] }));
  });
});
const messages = [{ role: "user" as const, content: "hello" }];

async function main() {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  __setUsageRecorderForTests(async () => {});
  process.env.OPENAI_API_KEY = "sk-server";
  const call = async (opts: any) => {
    await createOpenAI({ baseURL, trackUsage: false, ...opts }).chat.completions.create({ model: "gpt-6-luna", messages });
    return keysSeen[keysSeen.length - 1];
  };

  // ── own keys ──
  __resetMasterKeyForTests();
  expect(await call({ apiKey: "sk-acc" }) === "sk-acc" && await call({}) === "sk-server", "own: the account's key, else the server's");
  setMasterKeyState({ mode: "all", key: null });
  expect(getKeyMode() === "own" && await call({ apiKey: "sk-acc" }) === "sk-acc", "no master key saved: own keys whatever the mode");

  // ── master for accounts without a key ──
  setMasterKeyState({ mode: "missing", key: "sk-master" });
  expect(await call({ apiKey: "sk-acc" }) === "sk-acc", "missing: an account with its own key pays itself");
  expect(await call({ apiKey: "sk-server" }) === "sk-master" && await call({}) === "sk-master", "missing: an account without one (server key) uses the master key");

  // ── master for everyone ──
  setMasterKeyState({ mode: "all", key: "sk-master" });
  expect(await call({ apiKey: "sk-acc" }) === "sk-master", "all: the master key, over the account's own");
  expect(await call({ apiKey: "sk-typed", masterKey: false }) === "sk-typed", "testing a typed key: never replaced");
  const gemini = createOpenAI({ apiKey: "g-key", baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/" });
  expect(gemini.apiKey === "g-key", "a Gemini client keeps its own key");

  // ── a client built before a change follows it ──
  setMasterKeyState({ mode: "own", key: "sk-master" });
  const cached = createOpenAI({ apiKey: "sk-acc", baseURL, trackUsage: false });
  await cached.chat.completions.create({ model: "gpt-6-luna", messages });
  setMasterKeyState({ mode: "all", key: "sk-master" });
  await cached.chat.completions.create({ model: "gpt-6-luna", messages });
  setMasterKeyState({ mode: "own", key: "sk-master" });
  await cached.chat.completions.create({ model: "gpt-6-luna", messages });
  expect(keysSeen.slice(-3).join() === "sk-acc,sk-master,sk-acc", "a cached client: own → master → own as the switch moves", keysSeen.slice(-3));

  // ── the lookup voice and phone calls use ──
  setMasterKeyState({ mode: "missing", key: "sk-master" });
  expect(payingOpenAIKey(null) === "sk-master" && payingOpenAIKey("sk-acc") === "sk-acc", "lookup: missing");
  setMasterKeyState({ mode: "own", key: "sk-master" });
  expect(payingOpenAIKey(null) === null && payingOpenAIKey(" sk-acc ") === "sk-acc", "lookup: own");
  expect(keyModeOf({ keyMode: "missing", masterEnabled: true }) === "missing" && keyModeOf({ keyMode: null, masterEnabled: true }) === "all" && keyModeOf(null) === "own" && keyModeOf({ keyMode: "x" }) === "own", "saved mode, and rows from before modes existed");

  __resetMasterKeyForTests();
  __setUsageRecorderForTests(null);
  server.close();
  if (failed) { console.error(`\n${failed} assertion(s) failed`); process.exit(1); }
  console.log("\nAll masterKey tests passed");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
