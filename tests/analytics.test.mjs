// Unit tests for IMG/practice/js/analytics.js (TBQ.track: anonymous GA4 usage events, sent only with analytics consent).
// Run alone: node tests/analytics.test.mjs      Also run by tests/check-qbank.mjs (default export returns the failure count).
// No browser and no network: a fake window records what would reach window.gtag.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const STORE = require("../IMG/practice/js/store.js");
const A = require("../IMG/practice/js/analytics.js");

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
const GRANTED = JSON.stringify({ analytics: true, decidedAt: "2026-12-01T00:00:00Z", version: 1 });
const DECLINED = JSON.stringify({ analytics: false, decidedAt: "2026-12-01T00:00:00Z", version: 1 });
function fakeWin({ consent = GRANTED, nav = {}, gtag = true, dnt, throwing = false } = {}) {
  const calls = [];
  const w = {
    calls,
    navigator: nav,
    location: { origin: "https://tebscribe.com", pathname: "/IMG/practice/", href: "https://tebscribe.com/IMG/practice/#/exam/s-abc123?x=1" },
    localStorage: throwing ? { getItem() { throw new Error("blocked"); } } : memStorage(consent == null ? {} : { tb_consent: consent })
  };
  if (dnt !== undefined) w.doNotTrack = dnt;
  if (gtag) w.gtag = (...args) => calls.push(args);
  return w;
}
const L = "ABCDE";
function makeQ(i, extra = {}) {
  const answer = L[i % 5], distractors = {};
  for (const l of L) if (l !== answer) distractors[l] = `Option ${l} would fit a different presentation than the one described here.`;
  return {
    id: `aq-${String(i).padStart(3, "0")}`, step: "step2ck", system: i % 2 ? "cardio" : "renal", discipline: "medicine", topic: `Analytics topic ${i}`, difficulty: 2, tags: ["fixture"],
    stem: `A ${30 + i}-year-old person comes to the clinic because of a synthetic complaint number ${i} that has lasted for several days. ` +
      "The vital signs are within normal limits and the physical examination shows no abnormalities that matter here.",
    lead: "Which of the following is the most likely diagnosis?", choices: [...L].map((l) => ({ id: l, text: `Choice ${l} for item ${i}` })), answer,
    explanation: { summary: "Tests recognition of a synthetic fixture pattern used only by the unit tests.", correct: "The correct option is tied to the fixture index. ".repeat(4), distractors, pearl: "Fixture pearl: the answer letter follows the index." },
    refs: ["Review: fixture data"], status: "draft-ai", ...extra
  };
}
const FILES = { "manifest.json": { version: 1, files: [{ file: "a.json", count: 6, step: "step2ck", title: "A" }] }, "a.json": [0, 1, 2, 3, 4, 5].map((i) => makeQ(i)) };
async function setup(winOpts, routeName = "build") {
  let t = Date.UTC(2026, 11, 3, 9);
  const store = STORE.create({ storage: memStorage(), now: () => t, fetchJson: async (u) => structuredClone(FILES[u.replace(/^data\//, "")]) });
  await store.loadBank();
  const win = fakeWin(winOpts);
  const a = A.create({ win, store, route: () => ({ name: routeName }) });
  return { store, win, a, tick: (ms) => { t += ms; } };
}
const events = (win, name) => win.calls.filter((c) => c[0] === "event" && (!name || c[1] === name)).map((c) => c[2]);
const FORBIDDEN = /message|note|install|token|session|email|text|selected|^answer$|proposed/i;
function assertClean(win, extraSecrets = []) {
  for (const c of win.calls) {
    assert.equal(c[0], "event");
    assert.ok(A.EVENTS.includes(c[1]), "unknown event " + c[1]);
    assert.ok(c[1].length <= 40);
    const p = c[2];
    assert.ok(Object.keys(p).length <= 25);
    for (const k of Object.keys(p)) {
      assert.ok(A.PARAMS.includes(k), "unexpected parameter " + k);
      assert.ok(!FORBIDDEN.test(k), "forbidden parameter " + k);
      if (typeof p[k] === "string") assert.ok(p[k].length <= 100);
    }
    const json = JSON.stringify(p);
    assert.ok(!json.includes("#"), "no URL fragment");
    for (const s of extraSecrets) assert.ok(!json.includes(s), "leaked " + s);
  }
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("consent gate: nothing without an Accept, nothing after Decline, sent after Accept", () => {
  for (const [opts, want] of [[{ consent: null }, 0], [{ consent: DECLINED }, 0], [{ consent: "not json" }, 0], [{ consent: JSON.stringify({ analytics: "true" }) }, 0],
    [{ throwing: true }, 0], [{ gtag: false }, 0], [{}, 1]]) {
    const w = fakeWin(opts), a = A.create({ win: w });
    const ok = a.track("practice_view", { view: "home" });
    assert.equal(w.calls.length, want, JSON.stringify(opts));
    assert.equal(ok, want === 1);
  }
  // consent is read at each call: a later Accept starts events, a later Decline stops them, nothing is queued before
  const w = fakeWin({ consent: null }), a = A.create({ win: w });
  a.track("practice_view", { view: "home" });
  w.localStorage.setItem("tb_consent", GRANTED);
  a.track("practice_view", { view: "stats" });
  w.localStorage.setItem("tb_consent", DECLINED);
  a.track("practice_view", { view: "plan" });
  assert.deepEqual(events(w).map((p) => p.view), ["stats"]);
});

test("Do Not Track and Global Privacy Control turn events off even with consent", () => {
  for (const opts of [{ nav: { doNotTrack: "1" } }, { dnt: "1" }, { nav: { msDoNotTrack: "1" } }, { nav: { globalPrivacyControl: true } }, { nav: { doNotTrack: "yes" } }]) {
    const w = fakeWin(opts), a = A.create({ win: w });
    a.track("practice_view", { view: "home" });
    assert.equal(w.calls.length, 0, JSON.stringify(opts));
    assert.equal(A.consentGranted(w), false);
  }
  const w = fakeWin({ nav: { doNotTrack: "0", globalPrivacyControl: false } });
  assert.equal(A.consentGranted(w), true);
});

test("only allowed names and parameters leave; strings and numbers are clamped", () => {
  const w = fakeWin(), a = A.create({ win: w });
  assert.equal(a.track("page_view", { view: "home" }), false, "unknown event names are dropped");
  assert.equal(a.track("practice_secret", {}), false);
  a.track("practice_report_submit", { question_id: "s1-be-001", kind: "wrong-key", route: "service", keep_out: true,
    message: "my private explanation", note: "my note", installId: "inst-123", token: "tok-xyz", sessionId: "s-abc123", email: "doc@example.com",
    step: "bad@value", outcome: "x".repeat(101), seconds: 12.6, minutes: Infinity, answered: 1e12, pool: { a: 1 }, view: ["home"] });
  const [p] = events(w);
  assert.deepEqual(Object.keys(p).sort(), ["answered", "keep_out", "kind", "page_location", "question_id", "route", "seconds"].sort());
  assert.equal(p.seconds, 13);
  assert.equal(p.answered, 1e7);
  assert.equal(p.page_location, "https://tebscribe.com/IMG/practice/", "origin + path only, no #/exam/<id>, no query");
  assertClean(w, ["private", "my note", "inst-123", "tok-xyz", "s-abc123", "example.com"]);
  // never more than 25 parameters
  const all = {}; for (const k of A.PARAMS) all[k] = "v";
  assert.ok(Object.keys(A.sanitize(all)).length <= 25);
  // the "beacon" transport for events sent as the page may close
  a.track("practice_test_finish", { question_count: 2 });
  assert.equal(events(w, "practice_test_finish")[0].transport_type, "beacon");
  // a broken gtag never throws into the app
  const bad = fakeWin(); bad.gtag = () => { throw new Error("boom"); };
  assert.equal(A.create({ win: bad }).track("practice_view", { view: "home" }), false);
});

test("practice_view: route name and step only, never ids", () => {
  const w = fakeWin(), store = { getSession: (id) => (id === "s-1" ? { step: "step3" } : null), getQuestion: (id) => (id === "q1" ? { step: "step1" } : null) };
  let t = 0;
  const a = A.create({ win: w, store, now: () => t });
  a.onRoute({ name: "exam", args: ["s-1"], query: {}, path: "/exam/s-1" }); t += 5000;
  a.onRoute({ name: "question", args: ["q1"], query: { from: "stats" }, path: "/question/q1?from=stats" }); t += 5000;
  a.onRoute({ name: "stats", args: [], query: { step: "all" }, path: "/stats?step=all" }); t += 5000;
  a.onRoute({ name: "evil<script>", args: [], query: {}, path: "/evil" }); t += 5000;
  a.onRoute({ name: "highyield", args: [], query: { step: "step2ck", g: "subject" }, path: "/highyield?step=step2ck&g=subject" });
  a.onRoute({ name: "highyield", args: [], query: { step: "step2ck", g: "subject" }, path: "/highyield?step=step2ck&g=subject" }); // re-render: ignored
  assert.deepEqual(events(w, "practice_view").map((p) => [p.view, p.step]), [["exam", "step3"], ["question", "step1"], ["stats", undefined], ["other", undefined], ["highyield", "step2ck"]]);
  assert.deepEqual(events(w, "practice_highyield_view").map((p) => [p.step, p.group]), [["step2ck", "subject"]]);
  assertClean(w, ["s-1", "q1\""]);
  assert.equal(A.viewParams({ name: "memorize", args: [], query: {} }, store).view, "memorize", "the How to memorize guide is its own view");
});

test("timed test: start, one answered event per answered question at the end, finish with the unanswered count", async () => {
  const { store, win, tick } = await setup({}, "home");
  const r = store.createSession({ step: "step2ck", mode: "timed", timer: true, count: 4, order: "bank" });
  assert.equal(r.ok, true);
  const [start] = events(win, "practice_test_start");
  assert.deepEqual({ ...start, page_location: undefined }, { step: "step2ck", mode: "timed", timed: true, question_count: 4, pool: "all", source: "quickstart", page_location: undefined });
  // practice_start: one per block, step as "1" / "2ck" / "3"
  assert.deepEqual(events(win, "practice_start").map((p) => [p.step, p.mode, p.timed, p.block]), [["2ck", "timed", true, 1]]);
  assert.equal(events(win, "practice_complete").length, 0);
  const s = r.session, q = s.qids;
  store.recordAnswer(s.id, q[0], { selected: s.key[q[0]], elapsedMs: 41400, confidence: 3 });
  store.recordAnswer(s.id, q[1], { selected: s.key[q[1]] === "A" ? "B" : "A", elapsedMs: 70000 });
  store.recordAnswer(s.id, q[2], { selected: s.key[q[2]], elapsedMs: 9000, confidence: 1 });
  store.setNote(s.id, q[0], "my secret note about this question");
  tick(3 * 60000);
  store.tick(s.id, { elapsedMs: 150000, remainingMs: 210000 });
  assert.equal(events(win, "practice_question_answered").length, 0, "nothing until the test ends");
  store.finishSession(s.id);
  const ans = events(win, "practice_question_answered");
  assert.equal(ans.length, 3);
  assert.deepEqual(ans.map((p) => [p.question_id, p.correct, p.confidence, p.seconds, p.first_attempt, p.mode, p.timed, p.step]), [
    [q[0], true, 3, 41, true, "timed", true, "step2ck"], [q[1], false, "none", 70, true, "timed", true, "step2ck"], [q[2], true, 1, 9, true, "timed", true, "step2ck"]]);
  for (const p of ans) { assert.ok(p.system === "cardio" || p.system === "renal"); assert.equal(p.discipline, "medicine"); assert.equal(p.transport_type, "beacon"); }
  const [fin] = events(win, "practice_test_finish");
  assert.equal(fin.question_count, 4); assert.equal(fin.answered, 3); assert.equal(fin.unanswered, 1); assert.equal(fin.correct, 2);
  assert.equal(fin.percent_correct, 50); assert.equal(fin.minutes, 3); assert.equal(fin.mode, "timed"); assert.equal(fin.timed, true);
  assert.deepEqual(events(win, "practice_complete").map((p) => [p.step, p.mode, p.block, p.transport_type]), [["2ck", "timed", 1, "beacon"]]);
  // finishing again sends nothing
  store.finishSession(s.id);
  assert.equal(events(win, "practice_test_finish").length, 1);
  assert.equal(events(win, "practice_complete").length, 1);
  assertClean(win, [s.id, "secret note", "Choice "]);
});

test("tutor test: answered on submit, not again at the end; retry source; flags and backups", async () => {
  const { store, win } = await setup({}, "results");
  const r = store.createSession({ qids: ["aq-001", "aq-002", "aq-003"], mode: "tutor" });
  const s = r.session;
  assert.equal(events(win, "practice_test_start")[0].source, "retry");
  assert.equal(events(win, "practice_test_start")[0].pool, "explicit");
  assert.equal(events(win, "practice_test_start")[0].timed, false);
  store.recordAnswer(s.id, "aq-001", { selected: "B", elapsedMs: 30000, confidence: 2 });
  store.submitQuestion(s.id, "aq-001");
  let ans = events(win, "practice_question_answered");
  assert.equal(ans.length, 1);
  assert.deepEqual([ans[0].question_id, ans[0].correct, ans[0].first_attempt, ans[0].confidence, ans[0].seconds, ans[0].mode], ["aq-001", true, true, 2, 30, "tutor"]);
  store.recordAnswer(s.id, "aq-002", { selected: "A", elapsedMs: 5000 });  // selected, never submitted: not scored, stays unused
  store.setFlag(s.id, "aq-003", true);
  store.finishSession(s.id);
  ans = events(win, "practice_question_answered");
  assert.deepEqual(ans.map((p) => p.question_id), ["aq-001"]);
  const [fin] = events(win, "practice_test_finish");
  assert.deepEqual([fin.answered, fin.unanswered, fin.correct, fin.percent_correct], [1, 2, 1, 33]);
  assert.deepEqual(events(win, "practice_flag").map((p) => [p.question_id, p.on, p.step]), [["aq-003", true, "step2ck"]]);
  store.exportAll();
  store.importAll({ bad: true }, { merge: true });
  assert.deepEqual(events(win, "practice_backup").map((p) => [p.action, p.ok]), [["export", undefined], ["import", false]]);
  assertClean(win, [s.id]);
});

test("no consent: the store works the same and nothing is sent", async () => {
  const { store, win } = await setup({ consent: DECLINED });
  const r = store.createSession({ step: "step2ck", mode: "tutor", count: 2 });
  store.recordAnswer(r.session.id, r.session.qids[0], { selected: "A" });
  assert.equal(store.submitQuestion(r.session.id, r.session.qids[0]).ok, true);
  assert.equal(store.finishSession(r.session.id).ok, true);
  assert.equal(win.calls.length, 0);
});

test("finishEvents: pure, skips already-sent and unanswered questions; Step 3 day", () => {
  const before = { mode: "exam", timed: true, step: "step3", timer: { elapsedMs: 3600000 }, exam: { day: { id: "day2" }, blocks: [{}, {}] },
    items: { a: { selected: "A", submitted: true }, b: { selected: "C" } } };
  const results = { total: 3, answered: 2, omitted: 1, correct: 1, totalMs: 1000,
    items: [{ qid: "a", selected: "A", correct: true, ms: 1000 }, { qid: "b", selected: "C", correct: false, ms: 2000, firstTime: true }, { qid: "c", selected: null }] };
  const ev = A.finishEvents(before, results, null);
  assert.deepEqual(ev.map((e) => e[0]), ["practice_question_answered", "practice_test_finish"]);
  assert.equal(ev[0][1].question_id, "b");
  assert.deepEqual([ev[1][1].day, ev[1][1].minutes, ev[1][1].percent_correct, ev[1][1].unanswered], ["day2", 60, 33, 1]);
  const sp = A.startParams({ mode: "exam", timed: true, step: "step3", qids: [1, 2], exam: { blocks: [{}, {}], day: { id: "day1" } } }, { step: "step3", mode: "exam", day: "day1" }, "build");
  assert.deepEqual([sp.source, sp.day, sp.blocks], ["builder", "day1", 2]);
  assert.equal(A.startParams({ qids: [] }, { fileId: "step2ck-block1.json" }, "home").file, "step2ck-block1");
  assert.equal(A.startParams({ qids: [] }, { fileId: "custom:abc" }, "home").file, "custom");
  assert.equal(A.startParams({ qids: [] }, { step: "step1" }, "start").source, "start_link");
  // the "How do you want to practise?" chooser names its own source; unknown values fall back to the route
  for (const src of ["simulation", "system", "subject", "weakest", "missed"]) assert.equal(A.startParams({ qids: [] }, { source: src }, "home").source, src);
  assert.equal(A.startParams({ qids: [] }, { source: "evil<script>" }, "build").source, "builder");
  assert.equal(A.startParams({ qids: [] }, { source: "weakest", qids: ["a"] }, "home").source, "retry", "a fixed list of ids is still a retry");
  assert.equal(A.startParams({ qids: [] }, { pool: "missed", source: "missed" }, "build").pool, "missed");
});

test("imported questions are sent as question_id \"custom\"", () => {
  const store = { questionFile: (id) => (id === "mine-001" ? "custom:set1" : "a.json"), getQuestion: () => null };
  assert.equal(A.questionIdFor("mine-001", store), "custom");
  assert.equal(A.questionIdFor("s1-be-001", store), "s1-be-001");
  assert.equal(A.questionIdFor("weird id with @", store), "custom");
  const w = fakeWin(), a = A.create({ win: w, store });
  a.track("practice_report_open", { question_id: "mine-001", route: "custom_set" });
  assert.equal(events(w)[0].question_id, "custom");
});

test("reports: submit (sent / queued), result outcomes once each, no text or tokens", async () => {
  const listeners = [];
  const rep = {
    next: null,
    submit(input) { return Promise.resolve(this.next(input)); },
    onChange(fn) { listeners.push(fn); return () => {}; }
  };
  const w = fakeWin(), store = { getQuestion: (id) => ({ step: "step1", id }), questionFile: () => "a.json" };
  A.create({ win: w, store, report: rep });
  const rec = (o) => ({ localId: "l1", id: "srv-1", token: "secret-token", questionId: "s1-be-001", kind: "wrong-key", message: "I think the key is C", keepOut: true, ...o });
  rep.next = () => ({ ok: true, sent: true, queued: false, record: rec({ status: "queued" }) });
  await rep.submit({ questionId: "s1-be-001", message: "I think the key is C" });
  rep.next = () => ({ ok: true, sent: false, queued: true, record: rec({ localId: "l2", keepOut: false, status: "unsent" }) });
  await rep.submit({});
  rep.next = () => ({ ok: false, error: "bad-request" });
  await rep.submit({});
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(events(w, "practice_report_submit").map((p) => [p.question_id, p.kind, p.step, p.route, p.keep_out]),
    [["s1-be-001", "wrong-key", "step1", "service", true], ["s1-be-001", "wrong-key", "step1", "queued_offline", false]]);
  const fire = (e) => listeners.forEach((fn) => fn(e));
  fire({ type: "status", records: [rec({ status: "reviewing" })] });
  fire({ type: "reply", records: [rec({ status: "needs-owner", reply: "A physician will look" })] });
  fire({ type: "reply", records: [rec({ status: "resolved", outcome: "fixed", reply: "You were right" })] });
  fire({ type: "reply", records: [rec({ status: "resolved", outcome: "fixed", reply: "You were right" })] });
  fire({ type: "reply", records: [rec({ localId: "l2", status: "resolved", outcome: "upheld" })] });
  assert.deepEqual(events(w, "practice_report_result").map((p) => p.outcome), ["needs_owner", "fixed", "upheld"]);
  assertClean(w, ["secret-token", "srv-1", "key is C", "physician", "right"]);
});

test("sign-up and Academy events: allowlisted, consent-gated, and never carry an email address", () => {
  const w = fakeWin(), a = A.create({ win: w });
  for (const name of ["practice_signup", "practice_academy_click", "generate_lead", "sign_up"]) assert.ok(A.EVENTS.includes(name), name);
  a.track("sign_up", { method: "practice_app", email: "doc@example.com" });
  assert.deepEqual(events(w, "sign_up").map((p) => Object.keys(p).sort()), [["method", "page_location"]]);
  for (const k of ["placement", "result", "link", "form"]) assert.ok(A.PARAMS.includes(k), k);
  a.track("practice_signup", { placement: "home", result: "ok", email: "doc@example.com" });
  a.track("practice_signup", { placement: "settings", result: "error" });
  a.track("generate_lead", { form: "practice_app", email: "doc@example.com", value: 1, currency: "USD" });
  a.track("practice_academy_click", { link: "spots", placement: "results" });
  a.track("practice_academy_click", { link: "email", placement: "results" });
  // even an email address passed under an allowed name is dropped (SAFE has no "@")
  a.track("practice_signup", { placement: "doc@example.com", result: "ok" });
  assert.deepEqual(events(w, "practice_signup").map((p) => [p.placement, p.result]), [["home", "ok"], ["settings", "error"], [undefined, "ok"]]);
  assert.deepEqual(events(w, "generate_lead").map((p) => Object.keys(p).sort()), [["form", "page_location"]]);
  assert.equal(events(w, "generate_lead")[0].form, "practice_app");
  assert.deepEqual(events(w, "practice_academy_click").map((p) => [p.link, p.placement, p.transport_type]), [["spots", "results", "beacon"], ["email", "results", "beacon"]], "beacon: the spots link leaves the page");
  assertClean(w, ["@", "example.com", "doc"]);
  // declined: nothing at all
  const d = fakeWin({ consent: DECLINED }), b = A.create({ win: d });
  b.track("practice_signup", { placement: "home", result: "ok" });
  b.track("generate_lead", { form: "practice_app" });
  b.track("practice_academy_click", { link: "spots", placement: "results" });
  assert.equal(d.calls.length, 0);
});

export default async function runAll() {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); } catch (e) { failed++; console.error(`FAIL analytics: ${name}\n  ${String((e && e.stack) || e).split("\n").slice(0, 6).join("\n  ")}`); }
  }
  console.log(`analytics tests: ${tests.length - failed}/${tests.length} passed, ${failed} failing`);
  return failed;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit((await runAll()) ? 1 : 0);
