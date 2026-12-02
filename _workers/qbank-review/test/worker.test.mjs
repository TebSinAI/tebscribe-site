// The Worker entry point end to end: fetch + waitUntil, and the scheduled handler, with a stubbed global fetch
// standing in for the public site and the Claude API (through the real SDK). No network.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { memoryKV, loadFile, report, correctionOf } from "./helpers.mjs";
import { _resetBankMemo } from "../src/bank.js";

const SITE = "https://site.worker.test";
const Q = "s2-med-001";

function install(script) {
  const bank = loadFile("step2ck-medicine.json").slice(0, 4);
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input.url;
    if (url === `${SITE}/IMG/practice/data/manifest.json`) return Response.json({ files: [{ file: "step2ck-medicine.json", count: bank.length }] });
    if (url === `${SITE}/IMG/practice/data/step2ck-medicine.json`) return Response.json(bank);
    if (url.startsWith("https://api.anthropic.com/v1/messages")) {
      const body = JSON.parse(init.body);
      calls.push(body);
      const next = script.shift();
      if (next === "reject") return Response.json({ type: "error", error: { type: "invalid_request_error", message: "test" } }, { status: 400 });
      const data = typeof next === "function" ? next(body) : next;
      return Response.json({ id: "msg", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [{ type: "text", text: JSON.stringify(data) }], stop_reason: "end_turn", stop_sequence: null, stop_details: null, usage: { input_tokens: 1, output_tokens: 1 } });
    }
    throw new Error("unexpected fetch " + url);
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}

function envFor(kv) {
  return { BUCKET: kv, ANTHROPIC_API_KEY: "sk-ant-fake", ADMIN_TOKEN: "worker-admin-token-0123456789", SITE_ORIGIN: SITE, ALLOWED_ORIGINS: "https://tebscribe.com" };
}

test("worker fetch: report accepted, reviewed in waitUntil through the SDK, status readable", async () => {
  _resetBankMemo();
  const q = loadFile("step2ck-medicine.json")[0];
  const stub = install([
    { verdict: "flawed", reasoning: "r", issues: [], correctedQuestion: correctionOf(q), changeSummary: "Clarified.", keyChanged: false, messageToLearner: "Thank you, corrected." },
    { answer: q.answer, confidence: "high", justification: "j" },
    { keyCorrect: true, singleBestAnswer: true, materialFlaw: false, flaws: [], assessment: "ok" },
  ]);
  try {
    const kv = memoryKV();
    const env = envFor(kv);
    const pending = [];
    const ctx = { waitUntil: (p) => pending.push(p) };
    const res = await worker.fetch(new Request("https://w.test/v1/reports", { method: "POST", headers: { origin: "https://tebscribe.com", "content-type": "application/json", "cf-connecting-ip": "203.0.113.9" }, body: JSON.stringify(report(Q)) }), env, ctx);
    assert.equal(res.status, 202);
    const rep = await res.json();
    await Promise.all(pending);
    assert.equal(stub.calls.length, 3);
    assert.equal(stub.calls[0].model, "claude-sonnet-5-5");
    const st = await worker.fetch(new Request("https://w.test/v1/reports/status", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: [{ id: rep.id, token: rep.token }] }) }), env, ctx);
    const item = (await st.json()).items[0];
    assert.equal(item.outcome, "fixed");
    const pool = await (await worker.fetch(new Request("https://w.test/v1/pool"), env, ctx)).json();
    assert.equal(pool.overrides[Q].rev, 2);
    const adm = await worker.fetch(new Request("https://w.test/v1/admin/reports?status=fixed", { headers: { authorization: "Bearer worker-admin-token-0123456789" } }), env, ctx);
    assert.equal((await adm.json()).items.length, 1);
  } finally { stub.restore(); }
});

test("worker scheduled: picks up a queued report and a stuck reviewing one", async () => {
  _resetBankMemo();
  const stub = install([
    "reject", "reject", // the immediate runs fail; the records are then reset below
    { verdict: "sound", reasoning: "r", issues: [], messageToLearner: "It stands." },
    { verdict: "sound", reasoning: "r", issues: [], messageToLearner: "It stands." },
  ]);
  try {
    const kv = memoryKV();
    const env = envFor(kv);
    const early = [];
    const ignore = { waitUntil: (p) => early.push(p) };
    const r1 = await (await worker.fetch(new Request("https://w.test/v1/reports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(report(Q)) }), env, ignore)).json();
    const r2 = await (await worker.fetch(new Request("https://w.test/v1/reports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(report("s2-med-002")) }), env, ignore)).json();
    await Promise.all(early);
    // Reset: r1 waiting in the queue, r2 left in "reviewing" with an expired lease (an interrupted run).
    for (const [id, patch] of [[r1.id, { status: "queued", attempts: 0 }], [r2.id, { status: "reviewing", leaseUntil: Date.now() - 1000, attempts: 1 }]]) {
      const rec = JSON.parse(await kv.get(`rep:${id}`));
      Object.assign(rec, patch, { review: null });
      await kv.put(`rep:${id}`, JSON.stringify(rec));
      await kv.put(`qu:${String(rec.createdAt).padStart(13, "0")}:${id}`, "1");
    }
    const tasks = [];
    await worker.scheduled({ cron: "*/10 * * * *", scheduledTime: Date.now() }, env, { waitUntil: (p) => tasks.push(p) });
    await Promise.all(tasks);
    for (const id of [r1.id, r2.id]) assert.equal(JSON.parse(await kv.get(`rep:${id}`)).outcome, "upheld");
  } finally { stub.restore(); }
});
