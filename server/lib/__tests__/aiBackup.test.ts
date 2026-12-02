/**
 * The backup for chat replies: a reply OpenAI can't give is answered by the backup provider,
 * against a pretend OpenAI and a pretend Gemini. Run: `npx tsx server/lib/__tests__/aiBackup.test.ts`
 */
import http from "http";
import type { AddressInfo } from "net";
import { createOpenAI, __setUsageRecorderForTests, backupBody } from "../openaiClient";
import { __resetMasterKeyForTests, liveGeminiModel, setBackupProvider } from "../masterKey";
import { __resetModelMoveForTests } from "../modelMove";

let failed = 0;
function expect(cond: any, label: string, detail?: unknown) {
  if (!cond) { failed++; console.error(`✗ ${label}${detail !== undefined ? ` — got: ${JSON.stringify(detail)}` : ""}`); } else { console.log(`✓ ${label}`); }
}

let openaiStatus = 200;
const openaiSeen: any[] = [];
const geminiSeen: { body: any; auth: string; job: string | undefined }[] = [];
let geminiStatus = 200;

function reply(res: http.ServerResponse, body: any, text: string, model: string) {
  if (body.stream) {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 1, model, choices: [{ index: 0, delta: { content: text }, finish_reason: null }] })}\n\n`);
    res.end("data: [DONE]\n\n");
    return;
  }
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ id: "c", object: "chat.completion", created: 1, model, choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }] }));
}

const openai = http.createServer((req, res) => {
  let raw = ""; req.on("data", (c) => { raw += c; });
  req.on("end", () => {
    const body = JSON.parse(raw);
    openaiSeen.push({ body, job: req.headers["x-chroney-ai-job"] });
    if (openaiStatus !== 200) { res.writeHead(openaiStatus, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { message: "quota", type: "insufficient_quota" } })); return; }
    reply(res, body, "from openai", body.model);
  });
});
const gemini = http.createServer((req, res) => {
  let raw = ""; req.on("data", (c) => { raw += c; });
  req.on("end", () => {
    const body = JSON.parse(raw);
    geminiSeen.push({ body, auth: String(req.headers.authorization), job: req.headers["x-chroney-ai-job"] as string | undefined });
    if (geminiStatus !== 200) { res.writeHead(geminiStatus); res.end("{}"); return; }
    reply(res, body, "from gemini", body.model);
  });
});

const messages = [{ role: "user" as const, content: "hello" }];
const tools = [{ type: "function" as const, function: { name: "get_products", parameters: { type: "object", properties: {} } } }];

async function main() {
  await Promise.all([openai, gemini].map((s) => new Promise<void>((r) => s.listen(0, "127.0.0.1", () => r()))));
  const baseURL = `http://127.0.0.1:${(openai.address() as AddressInfo).port}/v1`;
  const geminiUrl = `http://127.0.0.1:${(gemini.address() as AddressInfo).port}/chat/completions`;
  __setUsageRecorderForTests(async () => {});
  __resetModelMoveForTests();
  const chat = () => createOpenAI({ apiKey: "sk-acc", baseURL, job: "chat", maxRetries: 0 });
  const reset = () => { openaiSeen.length = 0; geminiSeen.length = 0; openaiStatus = 200; geminiStatus = 200; };

  // ── off ──
  __resetMasterKeyForTests(); reset(); openaiStatus = 429;
  let status = 0;
  await chat().chat.completions.create({ model: "gpt-4o-mini", messages }).catch((e: any) => { status = e.status; });
  expect(status === 429 && geminiSeen.length === 0, "no backup switched on: the error reaches the caller", status);
  expect(openaiSeen[0]?.job === undefined, "the internal job header never leaves the server");

  // ── on ──
  setBackupProvider({ provider: "gemini", key: "g-key", model: "gemini-2.5-flash", url: geminiUrl });
  reset(); openaiStatus = 429;
  const r = await chat().chat.completions.create({ model: "gpt-4o-mini", messages, tools, max_tokens: 100, temperature: 0.7 });
  const g = geminiSeen[0];
  expect(r.choices[0].message.content === "from gemini", "quota used up: the backup answers", r.choices[0].message.content);
  expect(g?.auth === "Bearer g-key" && g.body.model === "gemini-2.5-flash" && g.body.tools?.length === 1 && g.body.max_tokens === 100 && g.body.reasoning_effort === undefined && g.body.max_completion_tokens === undefined && g.body.temperature === undefined && g.job === undefined, "…with the backup's key and model, tools kept, OpenAI-only settings removed", g);

  reset(); openaiStatus = 503;
  let text = "";
  for await (const c of await chat().chat.completions.create({ model: "gpt-4o-mini", messages, stream: true })) text += c.choices[0]?.delta?.content || "";
  expect(text === "from gemini" && geminiSeen[0].body.stream === true && geminiSeen[0].body.stream_options === undefined, "OpenAI down: a streamed reply streams from the backup", { text, body: geminiSeen[0]?.body });

  reset(); openaiStatus = 401;
  const r401 = await chat().chat.completions.create({ model: "gpt-4o-mini", messages });
  expect(r401.choices[0].message.content === "from gemini", "a wrong key: the backup answers");

  reset(); openaiStatus = 400;
  status = 0;
  await chat().chat.completions.create({ model: "gpt-4o-mini", messages }).catch((e: any) => { status = e.status; });
  expect(status === 400 && geminiSeen.length === 0, "a mistake in the call itself (400) is not sent to the backup", status);

  reset(); openaiStatus = 429;
  status = 0;
  await createOpenAI({ apiKey: "sk-acc", baseURL, maxRetries: 0 }).chat.completions.create({ model: "gpt-4o-mini", messages }).catch((e: any) => { status = e.status; });
  expect(status === 429 && geminiSeen.length === 0, "a background job (no tools, not a chat client) has no backup", status);

  reset(); openaiStatus = 429; geminiStatus = 500;
  status = 0;
  await chat().chat.completions.create({ model: "gpt-4o-mini", messages }).catch((e: any) => { status = e.status; });
  expect(status === 429 && geminiSeen.length === 1, "the backup fails too: the caller sees OpenAI's own error", status);

  reset();
  const ok = await chat().chat.completions.create({ model: "gpt-4o-mini", messages });
  expect(ok.choices[0].message.content === "from openai" && geminiSeen.length === 0, "OpenAI answering: the backup is never asked");

  // ── shapes ──
  expect(backupBody({ model: "x", max_completion_tokens: 50, temperature: 0.3 }, "gemini-2.0-flash", "gemini").temperature === 0.3, "an older Gemini keeps its temperature");
  expect(backupBody({ model: "x", reasoning_effort: "none" }, "gpt-6-luna", "openai").reasoning_effort === "none", "an OpenAI backup gets the call as it is");
  expect(liveGeminiModel("gemini-1.5-flash") === "gemini-2.5-flash" && liveGeminiModel("gemini-2.5-pro") === "gemini-2.5-pro" && liveGeminiModel(null) === "gemini-2.5-flash", "a retired Gemini model answers as 2.5 Flash");

  __resetMasterKeyForTests();
  __setUsageRecorderForTests(null);
  openai.close(); gemini.close();
  if (failed) { console.error(`\n${failed} assertion(s) failed`); process.exit(1); }
  console.log("\nAll AI backup tests passed");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
