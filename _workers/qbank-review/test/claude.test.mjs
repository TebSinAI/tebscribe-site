// Exercises src/claude.js through the real @anthropic-ai/sdk with a fake fetch (no network).
import test from "node:test";
import assert from "node:assert/strict";
import { createClaude, ClaudeError, FALLBACK_BETA } from "../src/claude.js";

function fakeApi(responses) {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url: String(url), headers: Object.fromEntries(new Headers(init.headers).entries()), body: JSON.parse(init.body) });
    const r = responses.shift();
    if (!r) throw new Error("no more fake responses");
    return new Response(JSON.stringify(r.body), { status: r.status || 200, headers: { "content-type": "application/json", ...(r.headers || {}) } });
  };
  return { fetch, requests };
}
const message = (content, stop_reason = "end_turn", extra = {}) => ({
  body: { id: "msg_1", type: "message", role: "assistant", model: "claude-sonnet-5-5", content, stop_reason, stop_sequence: null, stop_details: null, usage: { input_tokens: 2500, output_tokens: 900 }, ...extra },
});
const solveJson = JSON.stringify({ answer: "B", confidence: "high", justification: "Beta blockade first." });

test("request settings: model, adaptive thinking, effort, structured output, refusal fallback", async () => {
  const api = fakeApi([message([{ type: "thinking", thinking: "", signature: "sig" }, { type: "text", text: solveJson }])]);
  const c = createClaude({ apiKey: "sk-ant-test", model: "claude-sonnet-5-5", fetch: api.fetch, maxRetries: 0 });
  const r = await c.structured({ purpose: "solve", system: "sys", user: "question" });
  assert.equal(r.ok, true);
  assert.deepEqual(r.data, { answer: "B", confidence: "high", justification: "Beta blockade first." });
  assert.deepEqual(r.meta.usage, { input: 2500, output: 900 });
  const req = api.requests[0];
  assert.match(req.url, /\/v1\/messages(\?beta=true)?$/);
  assert.equal(req.body.model, "claude-sonnet-5-5");
  assert.deepEqual(req.body.thinking, { type: "adaptive" });
  assert.equal(req.body.output_config.effort, "high");
  assert.equal(req.body.output_config.format.type, "json_schema");
  assert.equal(req.body.output_config.format.schema.additionalProperties, false);
  assert.equal(req.body.fallbacks, "default");
  assert.match(req.headers["anthropic-beta"], new RegExp(FALLBACK_BETA));
  assert.equal(req.body.max_tokens, 8000);
  assert.equal(req.body.tools, undefined, "the model gets no tools");
  assert.equal(req.body.temperature, undefined);
});

test("refusal is reported before any content is read", async () => {
  const api = fakeApi([message([], "refusal", { stop_details: { type: "refusal", category: "bio", explanation: null } })]);
  const c = createClaude({ apiKey: "k", model: "claude-sonnet-5-5", fetch: api.fetch, maxRetries: 0 });
  const r = await c.structured({ purpose: "solve", system: "s", user: "u" });
  assert.deepEqual([r.ok, r.kind, r.category], [false, "refusal", "bio"]);
});

test("max_tokens: one retry with a doubled budget, then a retryable error", async () => {
  const api = fakeApi([message([{ type: "text", text: '{"answer": "B", "conf' }], "max_tokens"), message([{ type: "text", text: solveJson }])]);
  const c = createClaude({ apiKey: "k", model: "claude-sonnet-5-5", fetch: api.fetch, maxRetries: 0 });
  const r = await c.structured({ purpose: "solve", system: "s", user: "u" });
  assert.equal(r.ok, true);
  assert.deepEqual(api.requests.map((x) => x.body.max_tokens), [8000, 16000]);

  const api2 = fakeApi([message([], "max_tokens"), message([], "max_tokens")]);
  const c2 = createClaude({ apiKey: "k", model: "claude-sonnet-5-5", fetch: api2.fetch, maxRetries: 0 });
  await assert.rejects(c2.structured({ purpose: "solve", system: "s", user: "u" }), (e) => e instanceof ClaudeError && e.code === "max-tokens" && e.retryable);
});

test("schema mismatch is a retryable bad-output error", async () => {
  const api = fakeApi([message([{ type: "text", text: '{"answer": "Z"}' }])]);
  const c = createClaude({ apiKey: "k", model: "claude-sonnet-5-5", fetch: api.fetch, maxRetries: 0 });
  await assert.rejects(c.structured({ purpose: "solve", system: "s", user: "u" }), (e) => e.code === "bad-output" && e.retryable);
});

test("typed API errors are classified (SDK retries first)", async () => {
  const err = (status, type, extra = {}) => ({ status, body: { type: "error", error: { type, message: type, ...extra } } });
  const cases = [
    [err(529, "overloaded_error"), "server", true],
    [err(500, "api_error"), "server", true],
    [err(429, "rate_limit_error"), "rate-limited", true],
    [err(401, "authentication_error"), "auth", false],
    [err(400, "invalid_request_error"), "bad-request", false],
    [err(404, "not_found_error"), "not-found", false],
  ];
  for (const [resp, code, retryable] of cases) {
    const api = fakeApi([resp]);
    const c = createClaude({ apiKey: "k", model: "claude-sonnet-5-5", fetch: api.fetch, maxRetries: 0 });
    await assert.rejects(c.structured({ purpose: "solve", system: "s", user: "u" }), (e) => e instanceof ClaudeError && e.code === code && e.retryable === retryable, code);
  }
  const spend = fakeApi([err(429, "rate_limit_error", { details: { error_code: "enforced_spend_limit_reached" } })]);
  const c = createClaude({ apiKey: "k", model: "claude-sonnet-5-5", fetch: spend.fetch, maxRetries: 0 });
  await assert.rejects(c.structured({ purpose: "solve", system: "s", user: "u" }), (e) => e.code === "spend-cap" && e.pauseUntilTomorrow && !e.retryable);

  // The SDK itself retries a 529 before giving up (maxRetries).
  const api = fakeApi([err(529, "overloaded_error"), message([{ type: "text", text: solveJson }])]);
  const c2 = createClaude({ apiKey: "k", model: "claude-sonnet-5-5", fetch: api.fetch, maxRetries: 2 });
  const r = await c2.structured({ purpose: "solve", system: "s", user: "u" });
  assert.equal(r.ok, true);
  assert.equal(api.requests.length, 2);
});

test("judge output with a corrected question parses through the zod schema", async () => {
  const judge = {
    verdict: "flawed", reasoning: "r", issues: [{ type: "wrong-key", detail: "d" }], changeSummary: "s", keyChanged: false, messageToLearner: "m",
    correctedQuestion: {
      id: "x-001", step: "step1", system: "cardio", discipline: "pathology", topic: "Topic", difficulty: 2, tags: ["a-b"], stem: "s", lead: "l?",
      choices: [{ id: "A", text: "a" }], answer: "A",
      explanation: { summary: "s", correct: "c", distractors: [{ choice: "B", text: "t" }], pearl: "p", highYield: ["h"], mnemonic: { type: "acronym", source: "classic", text: "AB", meaningList: ["Apple", "Banana"] } },
      refs: ["r"], status: "draft-ai",
    },
  };
  const api = fakeApi([message([{ type: "text", text: JSON.stringify(judge) }])]);
  const c = createClaude({ apiKey: "k", model: "claude-sonnet-5-5", fetch: api.fetch, maxRetries: 0 });
  const r = await c.structured({ purpose: "judge", system: "s", user: "u" });
  assert.equal(r.data.correctedQuestion.explanation.mnemonic.meaningList.length, 2);
  assert.equal(api.requests[0].body.max_tokens, 24000);
});
