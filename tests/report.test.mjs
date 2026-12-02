// Unit tests for IMG/practice/js/report.js (report a problem / contest the answer: records, outbox, status polling,
// pool overrides and set-aside filtering) and the store hooks it uses (setPool, questionFile, registerBackup).
// Run alone: node tests/report.test.mjs      Also run by tests/check-qbank.mjs (default export returns the failure count).
// No network: storage is in memory and fetch is a fake that follows docs/usmle-practice/review-api.md.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const STORE = require("../IMG/practice/js/store.js");
const REPORT = require("../IMG/practice/js/report.js");
const API = "https://review.example.test";

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, map: m };
}
function clock(t = Date.UTC(2026, 11, 2, 9)) { const c = { t, now: () => c.t, add: (ms) => { c.t += ms; } }; return c; }
const L = "ABCDE";
function makeQ(i, extra = {}) {
  const answer = L[i % 5], distractors = {};
  for (const l of L) if (l !== answer) distractors[l] = `Option ${l} would fit a different presentation than the one described here.`;
  return {
    id: `rq-${String(i).padStart(3, "0")}`, step: "step2ck", system: "cardio", discipline: "medicine", topic: `Report topic ${i}`, difficulty: 2, tags: ["fixture"],
    stem: `A ${30 + i}-year-old person comes to the clinic because of a synthetic complaint number ${i} that has lasted for several days. ` +
      "The vital signs are within normal limits and the physical examination shows no abnormalities that matter here.",
    lead: "Which of the following is the most likely diagnosis?", choices: [...L].map((l) => ({ id: l, text: `Choice ${l} for item ${i}` })), answer,
    explanation: { summary: "Tests recognition of a synthetic fixture pattern used only by the unit tests.", correct: "The correct option is tied to the fixture index. ".repeat(4), distractors, pearl: "Fixture pearl: the answer letter follows the index." },
    refs: ["Review: fixture data"], status: "draft-ai", ...extra
  };
}
const FILES = { "manifest.json": { version: 1, files: [{ file: "a.json", count: 6, step: "step2ck", title: "A" }] }, "a.json": [0, 1, 2, 3, 4, 5].map((i) => makeQ(i)) };

// A fake review service, per the contract.
function fakeService() {
  const svc = { calls: [], reports: {}, pool: { version: 1, updatedAt: 0, setAside: [], overrides: {} }, down: false, nextError: null, n: 0 };
  svc.fetch = async (url, init = {}) => {
    const u = new URL(url), body = init.body ? JSON.parse(init.body) : null;
    svc.calls.push({ method: init.method || "GET", path: u.pathname, body, headers: init.headers || {} });
    if (svc.down) throw new TypeError("Failed to fetch");
    const res = (status, data) => ({ ok: status < 400, status, json: async () => data });
    if (svc.nextError) { const e = svc.nextError; svc.nextError = null; return res(e[0], { error: e[1], message: e[2] }); }
    if (u.pathname === "/v1/reports" && init.method === "POST") {
      const id = "rep_" + (++svc.n), token = "tok" + svc.n + "x".repeat(20);
      svc.reports[id] = { id, token, questionId: body.questionId, status: "queued", outcome: null, message: null, change: null, updatedAt: 1 };
      if (!svc.pool.setAside.includes(body.questionId)) svc.pool.setAside.push(body.questionId);
      return res(202, { id, token, status: "queued", questionId: body.questionId });
    }
    if (u.pathname === "/v1/reports/status") {
      return res(200, { items: body.items.map((it) => { const r = svc.reports[it.id]; return r && r.token === it.token ? { ...r, token: undefined } : { id: it.id, status: "not-found" }; }) });
    }
    if (u.pathname === "/v1/pool") return res(200, svc.pool);
    return res(404, { error: "not-found", message: "No such endpoint." });
  };
  return svc;
}

async function setup(opts = {}) {
  const storage = opts.storage || memStorage(), c = opts.clock || clock(), svc = opts.svc || fakeService();
  const store = STORE.create({ storage, now: c.now, fetchJson: async (u) => structuredClone(FILES[u.replace(/^data\//, "")]) });
  let online = true;
  const configFetch = async (url, init) => {
    if (String(url).startsWith("data/config.json")) {
      if (opts.configFails) throw new TypeError("offline");
      return { ok: true, status: 200, json: async () => ({ reviewApi: opts.api === undefined ? API : opts.api }) };
    }
    return svc.fetch(url, init);
  };
  const report = REPORT.create({ storage, now: c.now, store, fetch: configFetch, online: () => online, crypto: { getRandomValues: (a) => { for (let i = 0; i < a.length; i++) a[i] = (seq++ * 37 + 11) & 255; return a; } } });
  if (!opts.noBank) await store.loadBank();
  if (!opts.noConfig) await report.loadConfig();
  return { storage, c, svc, store, report, setOnline: (v) => { online = v; } };
}

let seq = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("cleanRecord keeps the known fields and drops junk", () => {
  const { cleanRecord } = REPORT._pure;
  assert.equal(cleanRecord(null), null);
  assert.equal(cleanRecord({ kind: "wrong-key" }), null);
  const r = cleanRecord({ questionId: "q-1", kind: "nonsense", proposedAnswer: "Z", selected: "C", message: "x".repeat(3000), status: "weird", evil: "<b>", read: false });
  assert.equal(r.kind, "other"); assert.equal(r.proposedAnswer, null); assert.equal(r.selected, "C"); assert.equal(r.message.length, 2000);
  assert.equal(r.status, "unsent"); assert.equal(r.read, false); assert.equal(r.keepOut, true); assert.ok(!("evil" in r));
});

test("install id: generated once, 16-64 chars of [A-Za-z0-9_-], stable", async () => {
  const { report, storage } = await setup();
  const a = report.installId(), b = report.installId();
  assert.match(a, /^[A-Za-z0-9_-]{16,64}$/); assert.equal(a, b);
  assert.equal(JSON.parse(storage.getItem("tbq.v1.report.install")), a);
});

test("submit sends exactly the contract body, stores {id, token}, keeps the question out of new tests", async () => {
  const { report, store, svc, storage } = await setup();
  const r = await report.submit({ questionId: "rq-002", kind: "wrong-key", proposedAnswer: "B", selected: "D", message: "  The key should be B.  ", keepOut: true });
  assert.equal(r.ok, true); assert.equal(r.sent, true);
  const post = svc.calls.find((x) => x.path === "/v1/reports");
  assert.deepEqual(Object.keys(post.body).sort(), ["appVersion", "installId", "kind", "message", "proposedAnswer", "questionId", "selected"]);
  assert.deepEqual({ ...post.body, installId: "*" }, { questionId: "rq-002", kind: "wrong-key", proposedAnswer: "B", selected: "D", message: "The key should be B.", installId: "*", appVersion: "3" });
  assert.equal(post.headers["Content-Type"], "application/json");
  const saved = JSON.parse(storage.getItem("tbq.v1.reports")).list[0];
  assert.equal(saved.id, "rep_1"); assert.ok(saved.token.length > 10); assert.equal(saved.status, "queued"); assert.equal(saved.questionId, "rq-002");
  assert.deepEqual(store.pool().exclude, ["rq-002"]);
  const s = store.createSession({ count: 50 });
  assert.equal(s.ok, true); assert.ok(!s.session.qids.includes("rq-002")); assert.equal(s.session.qids.length, 5);
  // explicit ids are filtered too
  const t = store.createSession({ qids: ["rq-002", "rq-003"] });
  assert.deepEqual(t.session.qids, ["rq-003"]);
});

test("validation: kind required, 'other' needs text, custom questions and an unconfigured service are refused", async () => {
  const { report, store, svc } = await setup();
  assert.equal((await report.submit({ questionId: "rq-001" })).error, "bad-request");
  assert.equal((await report.submit({ questionId: "rq-001", kind: "other", message: "  " })).error, "bad-request");
  const imp = store.importQuestions([makeQ(40, { id: "my-own-001" })], { name: "Mine" });
  assert.equal(imp.ok, true, JSON.stringify(imp.errors));
  assert.equal(report.canReport("my-own-001").reason, "custom");
  assert.equal((await report.submit({ questionId: "my-own-001", kind: "typo" })).error, "custom");
  assert.equal(svc.calls.filter((x) => x.path === "/v1/reports").length, 0);
  const off = await setup({ api: "" });
  assert.equal(off.report.configured(), false);
  assert.equal(off.report.canReport("rq-001").reason, "not-configured");
  assert.equal((await off.report.submit({ questionId: "rq-001", kind: "typo" })).ok, false);
});

test("outbox: offline report waits, network failure backs off, back online it is sent; a 4xx marks it failed", async () => {
  const { report, svc, c, setOnline, store } = await setup();
  setOnline(false);
  assert.equal(report.canReport("rq-001").reason, "offline");
  const r = await report.submit({ questionId: "rq-001", kind: "outdated", keepOut: true });
  assert.equal(r.ok, true); assert.equal(r.queued, true); assert.equal(report.list()[0].status, "unsent");
  assert.deepEqual(store.pool().exclude, ["rq-001"], "kept out while waiting to send");
  setOnline(true); svc.down = true;
  let f = await report.flush();
  assert.equal(f.sent, 0); assert.equal(report.list()[0].status, "unsent"); assert.ok(report.list()[0].nextTry > c.now());
  svc.down = false;
  f = await report.flush();                 // still inside the backoff window
  assert.equal(f.sent, 0);
  c.add(31000);
  f = await report.flush();
  assert.equal(f.sent, 1); assert.equal(report.list()[0].status, "queued"); assert.equal(report.list()[0].id, "rep_1");
  // rate-limited stays in the outbox, bad-request does not
  svc.nextError = [429, "rate-limited", "Too many reports. Try again later."];
  const r2 = await report.submit({ questionId: "rq-003", kind: "typo" });
  assert.equal(r2.queued, true); assert.equal(report.list()[0].status, "unsent");
  svc.nextError = [400, "unknown-question", "That question is not in the published bank."];
  const r3 = await report.submit({ questionId: "rq-004", kind: "typo" });
  assert.equal(r3.sent, false); assert.equal(r3.queued, false); assert.equal(report.list()[0].status, "failed");
  assert.ok(!store.pool().exclude.includes("rq-004"), "a failed report does not keep the question out");
});

test("poll: reviewing -> resolved/upheld gives an unread reply, an event, and the question back in the pool", async () => {
  const { report, svc, store } = await setup();
  await report.submit({ questionId: "rq-002", kind: "wrong-key", proposedAnswer: "B", keepOut: true });
  const events = [];
  report.onChange((e) => events.push(e));
  svc.reports.rep_1.status = "reviewing";
  let p = await report.poll();
  assert.equal(p.ok, true); assert.equal(p.changed.length, 1); assert.equal(p.replied.length, 0);
  assert.equal(report.list()[0].status, "reviewing"); assert.equal(report.unreadCount(), 0);
  const call = svc.calls.filter((x) => x.path === "/v1/reports/status").pop();
  assert.deepEqual(call.body, { items: [{ id: "rep_1", token: report.list()[0].token }] });
  Object.assign(svc.reports.rep_1, { status: "resolved", outcome: "upheld", message: "C is right because...\n\nSecond paragraph.", updatedAt: 5 });
  svc.pool.setAside = [];
  p = await report.poll();
  assert.equal(p.replied.length, 1);
  const rec = report.list()[0];
  assert.equal(rec.status, "resolved"); assert.equal(rec.outcome, "upheld"); assert.equal(rec.reply, "C is right because...\n\nSecond paragraph."); assert.equal(rec.read, false);
  assert.equal(report.unreadCount(), 1);
  assert.ok(events.some((e) => e.type === "reply"));
  assert.ok(!store.pool().exclude.includes("rq-002"), "resolved: no longer kept out");
  await report.fetchPool(true);
  assert.deepEqual(store.pool().exclude, []);
  assert.ok(store.createSession({ count: 50 }).session.qids.includes("rq-002"));
  report.markRead(rec.localId);
  assert.equal(report.unreadCount(), 0);
  // nothing open any more: no further status calls (an upheld report is not polled again)
  const before = svc.calls.length;
  await report.poll();
  assert.equal(svc.calls.length, before);
});

test("needs-owner and not-found are handled; toPoll keeps a fixed report for 14 days", async () => {
  const { report, svc, c } = await setup();
  await report.submit({ questionId: "rq-001", kind: "two-answers" });
  Object.assign(svc.reports.rep_1, { status: "needs-owner", message: "The physician will look at this." });
  await report.poll();
  assert.equal(report.list()[0].status, "needs-owner"); assert.equal(report.list()[0].read, false);
  assert.equal(REPORT._pure.toPoll(report.list(), c.now()).length, 1, "needs-owner is still polled");
  delete svc.reports.rep_1;
  await report.poll();
  assert.equal(report.list()[0].status, "not-found");
  const fixed = [{ id: "r", token: "t", status: "resolved", outcome: "fixed", updatedAt: c.now() - 13 * 864e5 }, { id: "s", token: "t", status: "resolved", outcome: "fixed", updatedAt: c.now() - 15 * 864e5 }];
  assert.deepEqual(REPORT._pure.toPoll(fixed, c.now()).map((r) => r.id), ["r"]);
});

test("poolEffects: overrides marked with their revision, setAside excluded, the learner's keep-in choice honoured, custom never overridden", () => {
  const { poolEffects } = REPORT._pure;
  const pool = { setAside: ["a", "b", "c"], overrides: { x: { rev: 2, at: 9, summary: "Key changed to B.", question: { id: "wrong", stem: "s" } }, custom1: { rev: 1, question: {} } } };
  const records = [{ questionId: "b", status: "queued", keepOut: false }, { questionId: "d", status: "unsent", keepOut: true }, { questionId: "e", status: "resolved", keepOut: true }];
  const fx = poolEffects(pool, records, (id) => id !== "custom1");
  assert.deepEqual(Object.keys(fx.overrides), ["x"]);
  assert.equal(fx.overrides.x.id, "x"); assert.deepEqual(fx.overrides.x.correction, { rev: 2, at: 9, summary: "Key changed to B." });
  assert.deepEqual(fx.exclude.sort(), ["a", "c", "d"]);
});

test("store.setPool: override replaces by id in place, keeps file and position, reverts; past sessions keep their key", async () => {
  const { store } = await setup({ noConfig: true });
  const past = store.createSession({ fileId: "a.json" }).session;
  const orig = store.getQuestion("rq-003"), pos = store.bank().questions.indexOf(orig);
  const fixedQ = { ...makeQ(3), answer: "B", correction: { rev: 2, at: 1, summary: "Answer key corrected to B." } };
  const events = [];
  store.subscribe((e) => events.push(e.type));
  assert.equal(store.setPool({ overrides: { "rq-003": fixedQ, "not-in-bank": fixedQ } }).changed, true);
  assert.equal(store.getQuestion("rq-003").answer, "B");
  assert.equal(store.bank().questions[pos].correction.summary, "Answer key corrected to B.");
  assert.equal(store.questionFile("rq-003"), "a.json");
  assert.equal(store.bank().questions.length, 6);
  assert.deepEqual(store.files().map((f) => f.count), [6]);
  assert.ok(events.includes("bank"));
  assert.equal(store.getSession(past.id).key["rq-003"], orig.answer, "a past test keeps the key it was scored with");
  assert.equal(store.createSession({ qids: ["rq-003"] }).session.key["rq-003"], "B", "new tests use the corrected key");
  // reapplied on a forced reload of the bank
  await store.loadBank({ force: true });
  assert.equal(store.getQuestion("rq-003").answer, "B");
  // a malformed override is ignored, and dropping the override restores the original
  store.setPool({ overrides: { "rq-003": { id: "rq-003" } } });
  assert.equal(store.getQuestion("rq-003").answer, orig.answer);
  assert.equal(store.getQuestion("rq-003").correction, undefined);
  assert.equal(store.setPool({ overrides: {} }).changed, false);
});

test("pool: fetched at most once a minute, cached for offline, overrides reach the bank at the next load", async () => {
  const storage = memStorage(), c = clock(), svc = fakeService();
  svc.pool.overrides = { "rq-001": { rev: 2, at: 7, summary: "Clarified the stem.", question: { ...makeQ(1), stem: makeQ(1).stem + " Corrected." } } };
  const a = await setup({ storage, clock: c, svc });
  await a.report.fetchPool();
  await a.report.fetchPool();
  assert.equal(svc.calls.filter((x) => x.path === "/v1/pool").length, 1);
  c.add(61000);
  await a.report.fetchPool();
  assert.equal(svc.calls.filter((x) => x.path === "/v1/pool").length, 2);
  assert.match(a.store.getQuestion("rq-001").stem, /Corrected\.$/);
  assert.equal(a.store.getQuestion("rq-001").correction.summary, "Clarified the stem.");
  // a new page load, offline: the cached pool is applied before the bank loads
  const b = await setup({ storage, clock: c, svc: fakeService(), noBank: true, configFails: true });
  b.setOnline(false);
  b.report.applyPool();
  await b.store.loadBank();
  assert.match(b.store.getQuestion("rq-001").stem, /Corrected\.$/);
  assert.equal(b.report.configured(), true, "config came from the cached copy");
});

test("config: an empty reviewApi means not deployed; bad values are rejected", async () => {
  const { validApi } = REPORT._pure;
  assert.equal(validApi(""), ""); assert.equal(validApi("javascript:alert(1)"), ""); assert.equal(validApi("https://x.example/api/"), "https://x.example/api/");
  const { report } = await setup({ api: "" });
  assert.equal(report.configured(), false);
  const r = await report.fetchPool(true);
  assert.equal(r.ok, false);
});

test("backup: reports ride along in exportAll and come back with importAll (replace and merge)", async () => {
  const a = await setup();
  await a.report.submit({ questionId: "rq-002", kind: "wrong-key", proposedAnswer: "B" });
  const backup = a.store.exportAll();
  assert.equal(backup.data.ext.reports.list.length, 1);
  assert.equal(backup.data.ext.reports.list[0].id, "rep_1");
  const b = await setup({ svc: a.svc });   // one service: report ids are unique
  await b.report.submit({ questionId: "rq-004", kind: "typo" });
  const merged = b.store.importAll(JSON.parse(JSON.stringify(backup)), { merge: true });
  assert.equal(merged.ok, true);
  assert.deepEqual(b.report.list().map((r) => r.questionId).sort(), ["rq-002", "rq-004"]);
  const c2 = await setup();
  await c2.report.submit({ questionId: "rq-005", kind: "typo" });
  assert.equal(c2.store.importAll(JSON.parse(JSON.stringify(backup))).ok, true);
  assert.deepEqual(c2.report.list().map((r) => r.questionId), ["rq-002"]);
  assert.equal(c2.report.installId(), a.report.installId(), "a full restore keeps the install id, so replies still match");
  // a backup without ext (older app) still imports
  const old = JSON.parse(JSON.stringify(backup)); delete old.data.ext;
  assert.equal(c2.store.importAll(old, { merge: true }).ok, true);
  // reset clears the reports too
  c2.store.resetAll();
  assert.equal(c2.report.list().length, 0);
});

export default async function runAll() {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); } catch (e) { failed++; console.error(`FAIL report: ${name}\n  ${String((e && e.stack) || e).split("\n").slice(0, 6).join("\n  ")}`); }
  }
  console.log(`report tests: ${tests.length - failed}/${tests.length} passed, ${failed} failing`);
  return failed;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit((await runAll()) ? 1 : 0);
