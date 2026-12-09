// Unit tests for IMG/practice/js/store.js (the practice app's data layer).
// Run alone: node tests/qbank-store.test.mjs      Also run by tests/check-qbank.mjs, which calls the default export
// and adds the returned failure count to its own.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = join(HERE, "..", "IMG", "practice", "data");
const require = createRequire(import.meta.url);
const TBQ = require("../IMG/practice/js/store.js");

// ---------- fixtures ----------
const DAY = 864e5;
function memStorage() {
  const m = new Map();
  const s = {
    quota: false, writes: 0,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      if (s.quota) { const e = new Error("The quota has been exceeded."); e.name = "QuotaExceededError"; e.code = 22; throw e; }
      s.writes++; m.set(k, String(v));
    },
    removeItem: (k) => { m.delete(k); },
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
    map: m
  };
  return s;
}
function clock(start = new Date(2026, 11, 2, 9, 0, 0).getTime()) {
  const c = { t: start, now: () => c.t, addDays: (n) => { c.t += n * DAY; }, addMs: (n) => { c.t += n; } };
  return c;
}
const LETTERS = "ABCDE";
function makeQ(i, step, system, extra = {}) {
  const answer = LETTERS[i % 5];
  const distractors = {};
  for (const l of LETTERS) if (l !== answer) distractors[l] = `Option ${l} would fit a different presentation than the one described here.`;
  return {
    id: `fx-${step === "step1" ? "a" : step === "step2ck" ? "b" : "c"}-${String(i).padStart(3, "0")}`, step, system, discipline: step === "step1" ? "pathology" : "medicine",
    topic: `Synthetic topic ${i}`, difficulty: (i % 3) + 1, tags: i % 4 === 0 ? ["img-focus"] : ["fixture"],
    stem: `A ${30 + i}-year-old person comes to the clinic because of a synthetic complaint number ${i} that has lasted for several days. ` +
      "The vital signs are within normal limits and the physical examination shows no abnormalities that matter here.",
    lead: "Which of the following is the most likely diagnosis?",
    choices: [...LETTERS].map((l) => ({ id: l, text: `Synthetic choice ${l} for item ${i}` })), answer,
    explanation: {
      summary: "Tests recognition of a synthetic fixture pattern used only by the unit tests.",
      correct: "The correct option is tied to the fixture index so that the tests can answer deterministically. ".repeat(2) + "Nothing here is medical content at all.",
      distractors, pearl: "Fixture pearl: the answer letter follows the index."
    },
    refs: ["Review: fixture data"], status: "draft-ai", ...extra
  };
}
function fixtureBank() {
  const q = [];
  let i = 0;
  for (const [system, n] of [["cardio", 8], ["resp", 6], ["renal", 6]]) for (let k = 0; k < n; k++) q.push(makeQ(i++, "step1", system));
  for (const [system, n] of [["gi", 5], ["ethics", 5]]) for (let k = 0; k < n; k++) q.push(makeQ(i++, "step2ck", system));
  return q;
}
const FIX_MANIFEST = {
  version: 1, updated: "2026-12-02",
  files: [
    { file: "s1-a.json", count: 12, step: "step1", title: "Step 1 A" }, { file: "s1-b.json", count: 8, step: "step1", title: "Step 1 B" },
    { file: "s2-a.json", count: 10, step: "step2ck", title: "Step 2 CK A" }, { file: "broken.json", count: 3, step: "step1", title: "Broken" }
  ],
  // Deliberately NOT the real numbers: proves the store reads block layout from config.
  exam: { step1: { label: "Step 1", blocks: 3, blockSize: 5, blockSeconds: 600, breakSeconds: 300 } },
  readiness: { minQuestions: 15 },
  blueprint: { step1: { approximate: true, areas: [{ label: "Cardio", systems: ["cardio"], min: 7, max: 11 }, { label: "Resp + renal", systems: ["resp", "renal"], min: 11, max: 15 }] } }
};
function fixtureFetch() {
  const all = fixtureBank();
  const files = { "data/manifest.json": FIX_MANIFEST, "data/s1-a.json": all.slice(0, 12), "data/s1-b.json": all.slice(12, 20), "data/s2-a.json": all.slice(20) };
  return (url) => (url in files ? Promise.resolve(JSON.parse(JSON.stringify(files[url]))) : Promise.reject(new Error("HTTP 404")));
}
async function fresh(over = {}) {
  const storage = over.storage || memStorage(), c = over.clock || clock();
  const store = TBQ.create({ storage, now: c.now, fetchJson: over.fetchJson || fixtureFetch(), random: over.random });
  const bank = await store.loadBank();
  return { store, storage, clock: c, bank };
}
const reopen = async (ctx) => fresh({ storage: ctx.storage, clock: ctx.clock });
const wrongChoice = (q) => (q.answer === "A" ? "B" : "A");
// Answers every question of a session. pick(q, i) -> true (right) | false (wrong) | null (skip) | {right, confidence, ms, first}
function play(store, session, pick) {
  session.qids.forEach((qid, i) => {
    const q = store.getQuestion(qid);
    let p = pick(q, i);
    if (p === null || p === undefined) return;
    if (typeof p === "boolean") p = { right: p };
    if (p.first) assert.equal(store.recordAnswer(session.id, qid, { selected: p.first }).ok, true);
    const r = store.recordAnswer(session.id, qid, { selected: p.right ? q.answer : wrongChoice(q), elapsedMs: p.ms ?? 60000, confidence: p.confidence ?? null });
    assert.equal(r.ok, true, JSON.stringify(r));
    if (session.mode === "tutor" && p.submit !== false) assert.equal(store.submitQuestion(session.id, qid).ok, true);
  });
}
function run(store, opts, pick) {
  const c = store.createSession(opts);
  assert.equal(c.ok, true, JSON.stringify(c));
  play(store, c.session, pick);
  const f = store.finishSession(c.session.id);
  assert.equal(f.ok, true, JSON.stringify(f));
  return { session: c.session, results: f.results };
}

// ---------- tests ----------
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("loadBank merges files, reports the broken one, indexes by id", async () => {
  const { store, bank } = await fresh();
  assert.equal(bank.questions.length, 30);
  assert.equal(bank.errors.length, 1);
  assert.equal(bank.errors[0].file, "broken.json");
  assert.equal(bank.byId["fx-a-000"].system, "cardio");
  assert.equal(store.getQuestion("fx-b-025").step, "step2ck");
  assert.equal(store.getQuestion("nope"), null);
  assert.equal(store.getQuestion("constructor"), null);
  assert.equal(store.bank(), bank);
  assert.deepEqual(store.counts(), { total: 30, used: 0, unused: 30, correct: 0, incorrect: 0, missed: 0, flagged: 0, due: 0 });
  assert.equal(store.counts({ step: "step1", systems: ["cardio"] }).total, 8);
  assert.equal(store.counts({ fileId: "s1-b.json" }).total, 8);
  assert.equal(store.files().length, 4);
});
test("loadBank survives a missing manifest", async () => {
  const store = TBQ.create({ storage: memStorage(), fetchJson: () => Promise.reject(new Error("offline")) });
  const b = await store.loadBank();
  assert.equal(b.manifest, null);
  assert.equal(b.questions.length, 0);
  assert.equal(b.errors[0].file, "manifest.json");
  assert.equal(store.createSession({}).error, "no-questions");
});
test("taxonomy labels", async () => {
  const { store } = await fresh();
  const t = store.taxonomy(), lab = (list, id) => list.find((x) => x.id === id).label;
  const want = { cardio: "Cardiovascular", ethics: "Ethics, communication & patient safety", biostats: "Biostatistics & epidemiology", general: "Foundational science",
    "immune-heme": "Blood & immune", "neuro-psych": "Nervous system & behavioral health", "msk-skin": "Musculoskeletal & skin", resp: "Respiratory", renal: "Renal & urinary",
    gi: "Gastrointestinal", repro: "Reproductive & pregnancy", endo: "Endocrine", multisystem: "Multisystem" };
  for (const [id, label] of Object.entries(want)) assert.equal(lab(t.systems, id), label);
  assert.equal(t.systems.length, 13);
  assert.equal(t.disciplines.length, 18);
  assert.equal(lab(t.steps, "step2ck"), "Step 2 CK");
  assert.equal(t.systems.find((x) => x.id === "cardio").count, 8);
  assert.equal(store.label("system", "unknown-thing"), "unknown-thing");
});
test("settings: defaults, validation, persistence", async () => {
  const ctx = await fresh(), { store } = ctx;
  assert.deepEqual(store.getSettings(), { theme: "auto", fontScale: 1, timeMultiplier: 1, secondsPerQuestion: 90, confidencePrompt: true, showGlossary: true, units: "us", dailyGoal: 20, keyboardShortcuts: true, reducedMotion: "auto", showTimer: true, showPace: true, easyRead: false });
  const r = store.setSettings({ theme: "dark", fontScale: 9, timeMultiplier: 1.5, units: "si", bogus: 1, showTimer: false, showPace: "no" });
  assert.equal(r.ok, true);
  assert.deepEqual(r.rejected.sort(), ["bogus", "fontScale", "showPace"]);
  const again = (await reopen(ctx)).store.getSettings();
  assert.equal(again.showTimer, false, "hide-timer preference is a stored setting"); assert.equal(again.showPace, true);
  assert.equal(store.exportAll().data.settings.showTimer, false, "and is part of a backup");
  assert.equal(again.theme, "dark"); assert.equal(again.fontScale, 1); assert.equal(again.timeMultiplier, 1.5); assert.equal(again.units, "si");
  const r2 = store.setSettings({ theme: "contrast", easyRead: true, }); assert.equal(r2.ok, true); assert.equal(store.getSettings().theme, "contrast", "high-contrast theme is valid"); assert.equal(store.getSettings().easyRead, true, "easier reading is a stored setting");
  assert.deepEqual(store.setSettings({ theme: "neon", easyRead: "yes" }).rejected.sort(), ["easyRead", "theme"]); store.setSettings({ theme: "dark", easyRead: false });
});
test("createSession: filters, modes, seeded and interleaved selection", async () => {
  const { store } = await fresh();
  const a = store.createSession({ step: "step1", count: 10, mode: "tutor", seed: 7 });
  assert.equal(a.ok, true);
  assert.equal(a.session.qids.length, 10);
  assert.equal(new Set(a.session.qids).size, 10);
  assert.ok(a.session.qids.every((id) => store.getQuestion(id).step === "step1"));
  assert.equal(a.session.timer.limitMs, null);
  assert.equal(a.session.exam, null);
  const b = store.createSession({ step: "step1", count: 10, mode: "tutor", seed: 7 });
  assert.deepEqual(b.session.qids, a.session.qids, "same seed and same history gives the same draw");
  const c = store.createSession({ step: "step1", count: 10, seed: 8 });
  assert.notDeepEqual(c.session.qids, a.session.qids);
  // interleaving: 9 questions over 3 systems never puts one system twice in a row when it is avoidable
  const d = store.createSession({ step: "step1", count: 20, seed: 3 });
  const sys = d.session.qids.map((id) => store.getQuestion(id).system);
  let repeats = 0;
  for (let i = 1; i < sys.length; i++) if (sys[i] === sys[i - 1]) repeats++;
  assert.equal(repeats, 0, sys.join(","));
  const timed = store.createSession({ systems: ["gi", "ethics"], count: 6, mode: "timed" });
  assert.equal(timed.session.timer.limitMs, 6 * 90 * 1000);
  assert.equal(timed.session.timer.remainingMs, 6 * 90 * 1000);
  assert.equal(store.submitQuestion(timed.session.id, timed.session.qids[0]).error, "not-tutor");
  const big = store.createSession({ systems: ["gi"], count: 50 });
  assert.equal(big.session.qids.length, 5); assert.equal(big.shortfall, 45);
  assert.equal(store.createSession({ systems: ["endo"] }).error, "no-questions");
  const file = store.createSession({ fileId: "s1-b.json" });
  assert.deepEqual(file.session.qids, fixtureBank().slice(12, 20).map((q) => q.id), "a named file comes in bank order");
  assert.equal(store.createSession({ difficulty: [3], count: 30 }).session.qids.every((id) => store.getQuestion(id).difficulty === 3), true);
  assert.equal(store.createSession({ tags: ["img-focus"], count: 30 }).session.qids.length, 8);
});
test("time multiplier scales timed sessions", async () => {
  const { store } = await fresh();
  store.setSettings({ timeMultiplier: 1.5, secondsPerQuestion: 60 });
  assert.equal(store.createSession({ count: 4, mode: "timed" }).session.timer.limitMs, 4 * 60 * 1.5 * 1000);
});
test("pools: unused, incorrect, correct, flagged, due; unseen questions are preferred", async () => {
  const { store, clock: c } = await fresh();
  const first = run(store, { step: "step1", count: 10, mode: "timed", seed: 1 }, (q, i) => i < 6);
  const seen = new Set(first.session.qids);
  assert.deepEqual(store.counts({ step: "step1" }), { total: 20, used: 10, unused: 10, correct: 6, incorrect: 4, missed: 4, flagged: 0, due: 0 });
  const unused = store.createSession({ step: "step1", pool: "unused", count: 20 });
  assert.equal(unused.session.qids.length, 10);
  assert.ok(unused.session.qids.every((id) => !seen.has(id)));
  const inc = store.createSession({ pool: "incorrect", count: 20 });
  assert.deepEqual([...inc.session.qids].sort(), first.session.qids.slice(6).sort());
  const cor = store.createSession({ pool: "correct", count: 20 });
  assert.deepEqual([...cor.session.qids].sort(), first.session.qids.slice(0, 6).sort());
  assert.equal(store.createSession({ pool: "flagged" }).error, "no-questions");
  assert.equal(store.setQuestionFlag(first.session.qids[0], true).ok, true);
  assert.deepEqual(store.createSession({ pool: "flagged" }).session.qids, [first.session.qids[0]]);
  assert.equal(store.createSession({ pool: "due" }).error, "no-questions");
  c.addDays(1);
  assert.deepEqual([...store.createSession({ pool: "due", count: 20 }).session.qids].sort(), first.session.qids.slice(6).sort());
  // "all": the 10 never-seen step 1 questions come before any seen one
  const mixed = store.createSession({ step: "step1", pool: "all", count: 12, seed: 5 });
  assert.equal(mixed.session.qids.filter((id) => !seen.has(id)).length, 10);
});
test("recordAnswer: write-through, first selection and change counting", async () => {
  const { store, storage } = await fresh();
  const s = store.createSession({ count: 3, mode: "timed" }).session, qid = s.qids[0], q = store.getQuestion(qid);
  const before = storage.writes;
  let r = store.recordAnswer(s.id, qid, { selected: "A", elapsedMs: 1000 });
  assert.equal(r.ok, true);
  assert.ok(storage.writes > before, "an answer is written immediately");
  assert.ok(JSON.parse(storage.getItem("tbq.v1.session." + s.id)).items[qid].selected === "A");
  store.recordAnswer(s.id, qid, { selected: "B" });
  store.recordAnswer(s.id, qid, { selected: "B", elapsedMs: 5000 });
  store.recordAnswer(s.id, qid, { selected: null });
  r = store.recordAnswer(s.id, qid, { selected: "C", confidence: 2, struck: ["D", "zz"], highlights: [{ s: 3, e: 9 }] });
  assert.deepEqual({ selected: r.item.selected, first: r.item.first, changes: r.item.changes, elapsedMs: r.item.elapsedMs, confidence: r.item.confidence, struck: r.item.struck },
    { selected: "C", first: "A", changes: 2, elapsedMs: 5000, confidence: 2, struck: ["D"] });
  assert.equal(store.recordAnswer(s.id, qid, { selected: "Z" }).error, "bad-choice");
  assert.equal(store.recordAnswer(s.id, "fx-zzz", { selected: "A" }).error, "not-in-session");
  assert.equal(store.recordAnswer("nope", qid, { selected: "A" }).error, "not-found");
  assert.equal(q.choices.length, 5);
});
test("resume after a simulated reload restores answers, position and timer exactly", async () => {
  const ctx = await fresh(), { store } = ctx;
  const s = store.createSession({ count: 8, mode: "timed", label: "Evening set" }).session;
  store.recordAnswer(s.id, s.qids[0], { selected: "B", elapsedMs: 42000, confidence: 3 });
  store.recordAnswer(s.id, s.qids[1], { selected: "D", elapsedMs: 30500 });
  store.setFlag(s.id, s.qids[1], true);
  store.setPosition(s.id, 2);
  assert.equal(store.tick(s.id, { remainingMs: 611234, elapsedMs: 108766 }).ok, true);
  const again = await reopen(ctx);   // new instance, same storage: what a reload or a crash looks like
  const a = again.store.activeSession();
  assert.equal(a.id, s.id);
  assert.equal(a.label, "Evening set");
  assert.deepEqual(a.qids, s.qids);
  assert.equal(a.position, 2);
  assert.equal(a.timer.remainingMs, 611234);
  assert.equal(a.timer.elapsedMs, 108766);
  assert.equal(a.items[s.qids[0]].selected, "B");
  assert.equal(a.items[s.qids[0]].confidence, 3);
  assert.equal(a.items[s.qids[1]].flag, true);
  assert.equal(again.store.questionStatus(s.qids[1]).flagged, true);
  const list = again.store.listSessions();
  assert.equal(list[0].answered, 2); assert.equal(list[0].status, "active");
  // pause / resume survive too
  assert.equal(again.store.pause(s.id).ok, true);
  assert.equal((await reopen(ctx)).store.activeSession().status, "paused");
  assert.equal(again.store.resume(s.id).ok, true);
  assert.equal(again.store.getSession(s.id).status, "active");
});
test("tutor mode: submit locks the answer and records history immediately", async () => {
  const ctx = await fresh(), { store } = ctx;
  const s = store.createSession({ count: 4, mode: "tutor" }).session, [q0, q1] = s.qids.map((id) => store.getQuestion(id));
  assert.equal(store.submitQuestion(s.id, q0.id).error, "no-answer");
  store.recordAnswer(s.id, q0.id, { selected: q0.answer, elapsedMs: 50000, confidence: 3 });
  const r = store.submitQuestion(s.id, q0.id);
  assert.deepEqual({ ok: r.ok, correct: r.correct, answer: r.answer, firstTime: r.firstTime }, { ok: true, correct: true, answer: q0.answer, firstTime: true });
  assert.equal(store.recordAnswer(s.id, q0.id, { selected: wrongChoice(q0) }).error, "locked");
  assert.equal(store.submitQuestion(s.id, q0.id).already, true);
  store.recordAnswer(s.id, q1.id, { selected: wrongChoice(q1) });
  assert.equal(store.submitQuestion(s.id, q1.id).correct, false);
  // abandoned session: the two submitted answers already count, even after a reload
  const again = (await reopen(ctx)).store;
  assert.equal(again.getHistory(q0.id).firstAttemptCorrect, true);
  assert.equal(again.getHistory(q1.id).firstAttemptCorrect, false);
  assert.equal(again.stats().firstAttempt.n, 2);
  // finishing later does not record them a second time
  const f = again.finishSession(s.id);
  assert.equal(f.results.answered, 2); assert.equal(f.results.omitted, 2);
  assert.equal(again.getHistory(q0.id).n, 1);
  assert.equal(again.stats().today.answered, 2);
});
test("exam mode: block layout from config, block boundaries, break pool", async () => {
  const ctx = await fresh(), { store } = ctx;
  assert.equal(store.createSession({ step: "step2ck", mode: "exam" }).error, "no-exam-config");
  const full = store.createSession({ step: "step1", mode: "exam" });
  assert.equal(full.session.qids.length, 15, "default = blocks x blockSize from the manifest");
  assert.equal(full.session.exam.breakTotalMs, 300000);
  store.deleteSession(full.session.id);
  const s = store.createSession({ step: "step1", mode: "exam", count: 12, seed: 2 }).session;
  assert.deepEqual(s.exam.blocks.map((b) => [b.start, b.end, b.limitMs, b.status]), [[0, 5, 600000, "active"], [5, 10, 600000, "pending"], [10, 12, 240000, "pending"]]);
  assert.equal(s.timer.limitMs, 600000);
  assert.equal(s.exam.breakRemainingMs, 300000);
  const q = (i) => store.getQuestion(s.qids[i]);
  assert.equal(store.recordAnswer(s.id, s.qids[0], { selected: q(0).answer }).ok, true);
  assert.equal(store.recordAnswer(s.id, s.qids[5], { selected: "A" }).error, "block-not-open");
  assert.equal(store.setPosition(s.id, 4).ok, true);
  assert.equal(store.setPosition(s.id, 5).error, "block-not-open");
  assert.equal(store.pause(s.id).error, "exam-no-pause");
  assert.equal(store.tick(s.id, { remainingMs: 123456, blockIndex: 0 }).ok, true);
  assert.equal(store.tick(s.id, { remainingMs: 1, blockIndex: 1 }).error, "block-not-open");
  let n = store.nextBlock(s.id);
  assert.deepEqual({ ok: n.ok, done: n.done, blockIndex: n.blockIndex }, { ok: true, done: false, blockIndex: 1 });
  assert.equal(store.recordAnswer(s.id, s.qids[0], { selected: "B" }).error, "block-locked");
  assert.equal(store.setPosition(s.id, 0).error, "block-locked");
  assert.equal(store.setFlag(s.id, s.qids[0], true).ok, true, "flagging is still allowed");
  store.setBreak(s.id, true);
  store.tick(s.id, { remainingMs: 600000, breakRemainingMs: 200000 });
  // reload in the middle of block 2 on a break
  const again = (await reopen(ctx)).store, a = again.activeSession();
  assert.equal(a.exam.blockIndex, 1); assert.equal(a.exam.onBreak, true); assert.equal(a.exam.breakRemainingMs, 200000);
  assert.equal(a.position, 5); assert.equal(a.timer.limitMs, 600000);
  assert.deepEqual(a.exam.blocks.map((b) => b.status), ["done", "active", "pending"]);
  assert.equal(again.recordAnswer(s.id, s.qids[5], { selected: q(5).answer }).ok, true);
  assert.equal(again.recordAnswer(s.id, s.qids[6], { selected: wrongChoice(q(6)) }).ok, true);
  assert.equal(again.nextBlock(s.id).blockIndex, 2);
  assert.equal(again.getSession(s.id).timer.limitMs, 240000);
  n = again.nextBlock(s.id);
  assert.equal(n.done, true);
  assert.equal(again.recordAnswer(s.id, s.qids[11], { selected: "A" }).error, "block-locked");
  const f = again.finishSession(s.id);
  assert.deepEqual(f.results.blocks, [{ index: 0, total: 5, answered: 1, correct: 1 }, { index: 1, total: 5, answered: 2, correct: 1 }, { index: 2, total: 2, answered: 0, correct: 0 }]);
  assert.equal(f.results.total, 12); assert.equal(f.results.correct, 2); assert.equal(f.results.omitted, 9);
  assert.equal(again.nextBlock(s.id).error, "finished");
});
test("scoring: omitted counts against the session but is not written to history", async () => {
  const ctx = await fresh(), { store } = ctx;
  const { session, results } = run(store, { step: "step1", count: 10, mode: "timed" }, (q, i) => (i < 5 ? true : i < 8 ? false : null));
  assert.deepEqual({ total: results.total, answered: results.answered, omitted: results.omitted, correct: results.correct, incorrect: results.incorrect },
    { total: 10, answered: 8, omitted: 2, correct: 5, incorrect: 5 });
  assert.equal(results.accuracy, 0.5); assert.equal(results.accuracyAnswered, 0.625);
  assert.equal(results.meanSeconds, 60);
  assert.equal(results.items.length, 10);
  assert.deepEqual(results.items[0], { qid: session.qids[0], index: 0, selected: store.getQuestion(session.qids[0]).answer, answer: store.getQuestion(session.qids[0]).answer, correct: true, ms: 60000, confidence: null, flag: false, firstTime: true, changes: 0 });
  assert.equal(results.items[9].selected, null);
  assert.equal(results.bySystem.reduce((n, r) => n + r.n, 0), 10);
  assert.equal(store.getHistory(session.qids[9]), null);
  assert.equal(store.counts({ step: "step1" }).unused, 12);
  assert.equal(store.finishSession(session.id).already, true, "finishing twice is harmless");
  assert.equal(store.getHistory(session.qids[0]).n, 1);
  assert.equal(store.recordAnswer(session.id, session.qids[9], { selected: "A" }).error, "finished");
  // finished sessions are stored compact, and results can be rebuilt after a reload
  const raw = JSON.parse(ctx.storage.getItem("tbq.v1.session." + session.id));
  assert.equal(raw.status, "finished");
  assert.ok(!("struck" in raw.items[session.qids[0]]) && !("highlights" in raw.items[session.qids[0]]) && !("submitted" in raw.items[session.qids[0]]), "empty marks are not stored");
  assert.equal(ctx.storage.getItem("tbq.v1.session." + session.id + ".bak"), null);
  const again = (await reopen(ctx)).store;
  assert.deepEqual(again.getResults(session.id), results);
  assert.equal(again.activeSession(), null);
  const row = again.listSessions()[0];
  assert.deepEqual({ status: row.status, count: row.count, answered: row.answered, correct: row.correct, accuracy: row.accuracy }, { status: "finished", count: 10, answered: 8, correct: 5, accuracy: 0.5 });
});
test("finished sessions keep the learner's strike-outs and highlights (and so do backups)", async () => {
  const ctx = await fresh(), { store } = ctx;
  const c = store.createSession({ step: "step1", count: 3, mode: "timed", seed: 5 }), [a, b, d] = c.session.qids;
  const hl = [{ part: "stem", start: 3, end: 12 }];
  assert.equal(store.recordAnswer(c.session.id, a, { selected: store.getQuestion(a).answer, struck: ["B", "D"], highlights: hl }).ok, true);
  assert.equal(store.recordAnswer(c.session.id, b, { struck: ["C"] }).ok, true);          // marked but never answered
  assert.equal(store.finishSession(c.session.id).ok, true);
  const check = (st) => {
    const s = st.getSession(c.session.id);
    assert.equal(s.status, "finished");
    assert.deepEqual(s.items[a].struck, ["B", "D"]); assert.deepEqual(s.items[a].highlights, hl);
    assert.deepEqual(s.items[b], { struck: ["C"] }, "an omitted question keeps its marks and nothing else");
    assert.equal(s.items[d], undefined);
  };
  check(store);
  check((await reopen(ctx)).store);
  const backup = JSON.parse(JSON.stringify(store.exportAll()));
  const other = await fresh();
  assert.equal(other.store.importAll(backup).ok, true);
  check(other.store);
  assert.equal(other.store.getResults(c.session.id).omitted, 2);
});
test("createSession({qids}): explicit ids, order kept, unknown ids dropped", async () => {
  const { store } = await fresh();
  const ids = ["fx-a-007", "nope", "fx-a-002", 42, "fx-b-021", "fx-a-002"];
  let c = store.createSession({ qids: ids, mode: "tutor" });
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.deepEqual(c.session.qids, ["fx-a-007", "fx-a-002", "fx-b-021"]);
  assert.deepEqual({ requested: c.requested, shortfall: c.shortfall, explicit: c.session.opts.explicit, order: c.session.opts.order }, { requested: 3, shortfall: 0, explicit: true, order: "bank" });
  assert.equal(c.session.key["fx-a-007"], store.getQuestion("fx-a-007").answer);
  // already-answered questions are still delivered, in the order given
  play(store, c.session, () => true); store.finishSession(c.session.id);
  assert.deepEqual(store.createSession({ qids: ids }).session.qids, ["fx-a-007", "fx-a-002", "fx-b-021"]);
  // count trims, filters narrow, order:"random" shuffles the same set
  assert.deepEqual(store.createSession({ qids: ids, count: 2 }).session.qids, ["fx-a-007", "fx-a-002"]);
  assert.deepEqual(store.createSession({ qids: ids, step: "step2ck" }).session.qids, ["fx-b-021"]);
  const all = fixtureBank().map((q) => q.id), r = store.createSession({ qids: all, order: "random", seed: 3 });
  assert.equal(r.session.qids.length, 30); assert.deepEqual([...r.session.qids].sort(), [...all].sort()); assert.notDeepEqual(r.session.qids, all);
  const t = store.createSession({ qids: ids, mode: "timed" });
  assert.equal(t.session.timer.limitMs, 3 * 90000);
  assert.equal(store.createSession({ qids: ["nope", "also-nope"] }).error, "no-questions");
  assert.equal(store.createSession({ qids: [] }).error, "no-questions");
  assert.equal(store.createSession({ qids: "fx-a-007" }).error, "invalid");
  assert.equal(store.createSession({ qids: null, step: "step1", count: 4 }).session.qids.length, 4, "null means not given");
});
test("first attempt is frozen; repeats are reported separately", async () => {
  const { store, clock: c } = await fresh();
  const one = run(store, { fileId: "s2-a.json", mode: "timed" }, (q, i) => i < 4);          // 4/10 first time
  c.addDays(1);
  const two = run(store, { fileId: "s2-a.json", mode: "timed" }, () => true);                // 10/10 on the repeat
  assert.deepEqual(two.results.firstAttempt, { n: 0, correct: 0, accuracy: null });
  assert.deepEqual(two.results.repeat, { n: 10, correct: 10, accuracy: 1 });
  const h = store.getHistory(one.session.qids[9]);
  assert.equal(h.firstAttemptCorrect, false, "a later correct answer never rewrites the first attempt");
  assert.equal(h.n, 2); assert.equal(h.repeatN, 1); assert.equal(h.repeatCorrect, 1);
  assert.deepEqual(h.attempts.map((a) => a.correct), [false, true]);
  assert.equal(h.attempts[1].sessionId, two.session.id); assert.equal(h.attempts[1].mode, "timed");
  const st = store.stats();
  assert.deepEqual({ n: st.firstAttempt.n, correct: st.firstAttempt.correct, accuracy: st.firstAttempt.accuracy }, { n: 10, correct: 4, accuracy: 0.4 });
  assert.deepEqual({ n: st.repeat.n, correct: st.repeat.correct, accuracy: st.repeat.accuracy }, { n: 10, correct: 10, accuracy: 1 });
  assert.equal(store.questionStatus(one.session.qids[9]).status, "correct");
  assert.equal(store.questionStatus(one.session.qids[9]).firstAttemptCorrect, false);
});
test("attempt history is capped at the last 8", async () => {
  const { store, clock: c } = await fresh();
  let qid;
  for (let i = 0; i < 11; i++) { const r = run(store, { fileId: "s1-b.json", mode: "timed" }, () => i > 0); qid = r.session.qids[3]; c.addMs(60000); }
  const h = store.getHistory(qid);
  assert.equal(h.attempts.length, 8); assert.equal(h.n, 11);
  assert.equal(h.firstAttemptCorrect, false); assert.equal(h.repeatN, 10); assert.equal(h.repeatCorrect, 10);
});
test("spaced review: 1 day after a miss, 3 days when unsure, then 7 / 16 / 35 / 80", async () => {
  const { store, clock: c } = await fresh();
  const u = store.util, today = () => u.dayKey(c.now());
  const one = (qid, right, confidence) => {
    const s = store.createSession({ fileId: "s1-a.json", mode: "timed" }).session;
    const q = store.getQuestion(qid);
    store.recordAnswer(s.id, qid, { selected: right ? q.answer : wrongChoice(q), confidence });
    store.finishSession(s.id);
    return store.getHistory(qid).sr;
  };
  const [missed, unsure, sure] = ["fx-a-000", "fx-a-001", "fx-a-002"];
  let sr = one(missed, false, 3);
  assert.equal(sr.intervalDays, 1); assert.equal(sr.due, u.addDays(today(), 1));
  sr = one(unsure, true, 1);
  assert.equal(sr.intervalDays, 3); assert.equal(sr.due, u.addDays(today(), 3));
  const seen = [];
  for (let i = 0; i < 6; i++) { sr = one(sure, true, i % 2 ? 3 : null); seen.push(sr.intervalDays); c.addDays(sr.intervalDays); }
  assert.deepEqual(seen, [7, 16, 35, 80, 180, 180]);
  sr = one(sure, false, 3);
  assert.equal(sr.intervalDays, 1, "a miss sends it back to tomorrow");
  assert.equal(one(sure, true, 2).intervalDays, 7, "and the ladder restarts");
});
test("due questions and due counts move with the calendar", async () => {
  const { store, clock: c } = await fresh();
  const start = c.now();
  // 3 wrong (due +1), 3 unsure-correct (due +3), 4 confident-correct (due +7)
  const { session } = run(store, { step: "step1", count: 10, mode: "timed" }, (q, i) => (i < 3 ? { right: false, confidence: 2 } : i < 6 ? { right: true, confidence: 1 } : { right: true, confidence: 3 }));
  assert.equal(store.dueCount(), 0);
  assert.deepEqual(store.dueQuestions(), []);
  assert.deepEqual([...store.dueQuestions(start + DAY)].sort(), session.qids.slice(0, 3).sort());
  assert.equal(store.dueCount(null, start + 3 * DAY), 6);
  assert.equal(store.dueCount(null, new Date(start + 7 * DAY)), 10);
  assert.equal(store.dueCount(null, store.util.addDays(store.util.dayKey(start), 2)), 3);
  assert.equal(store.dueCount({ step: "step2ck" }, start + 30 * DAY), 0);
  c.addDays(3);
  assert.equal(store.dueCount(), 6);
  assert.equal(store.counts().due, 6);
  assert.deepEqual(store.dueQuestions().slice(0, 3).sort(), session.qids.slice(0, 3).sort(), "most overdue first");
  // a late-evening miss is due the next calendar day, not 24 hours later
  const late = new Date(2027, 0, 10, 23, 30).getTime();
  c.t = late;
  run(store, { step: "step2ck", count: 1, mode: "timed" }, () => false);
  c.t = new Date(2027, 0, 11, 0, 30).getTime();
  assert.equal(store.dueCount({ step: "step2ck" }), 1);
});
test("Wilson interval sanity", async () => {
  const { wilson } = TBQ.util;
  assert.equal(wilson(0, 0), null);
  const [lo, hi] = wilson(8, 10);
  assert.ok(Math.abs(lo - 0.4902) < 0.001 && Math.abs(hi - 0.9433) < 0.001, `${lo} ${hi}`);
  const a = wilson(50, 100);
  assert.ok(Math.abs(a[0] - 0.4038) < 0.001 && Math.abs(a[1] - 0.5962) < 0.001);
  assert.deepEqual(wilson(0, 5)[0], 0); assert.ok(wilson(0, 5)[1] > 0.4 && wilson(0, 5)[1] < 0.5);
  assert.equal(wilson(5, 5)[1], 1); assert.ok(wilson(5, 5)[0] > 0.5 && wilson(5, 5)[0] < 0.6);
  const narrow = wilson(800, 1000), wide = wilson(8, 10);
  assert.ok(narrow[1] - narrow[0] < wide[1] - wide[0]);
  for (const [c, n] of [[1, 3], [7, 9], [30, 40]]) { const w = wilson(c, n); assert.ok(w[0] >= 0 && w[1] <= 1 && w[0] < c / n && c / n < w[1]); }
});
test("stats: breakdowns, time, calibration, answer changes, error causes, weekly trend", async () => {
  const { store, clock: c } = await fresh();
  // step 1, all 20: cardio 8 (6 right), resp 6 (3 right), renal 6 (all right)
  const want = { cardio: 6, resp: 3, renal: 6 }, done = { cardio: 0, resp: 0, renal: 0 };
  const a = run(store, { step: "step1", count: 20, mode: "timed" }, (q) => {
    const right = done[q.system]++ < want[q.system];
    return { right, ms: right ? 40000 : 120000, confidence: right ? 3 : q.system === "cardio" ? 3 : 1, first: q.system === "renal" ? wrongChoice(q) : undefined };
  });
  c.addDays(7);
  const b = run(store, { step: "step2ck", count: 10, mode: "tutor" }, (q, i) => ({ right: i % 2 === 0, ms: 80000, confidence: 2 }));
  const st = store.stats();
  assert.deepEqual({ total: st.total, used: st.used, unused: st.unused }, { total: 30, used: 30, unused: 0 });
  assert.deepEqual({ n: st.firstAttempt.n, correct: st.firstAttempt.correct }, { n: 30, correct: 20 });
  assert.deepEqual(st.firstAttempt.interval, TBQ.util.wilson(20, 30));
  assert.equal(st.repeat.n, 0); assert.equal(st.repeat.accuracy, null); assert.equal(st.repeat.interval, null);
  const sys = Object.fromEntries(st.bySystem.map((r) => [r.id, r]));
  assert.deepEqual({ n: sys.cardio.n, correct: sys.cardio.correct, accuracy: sys.cardio.accuracy, total: sys.cardio.total, label: sys.cardio.label }, { n: 8, correct: 6, accuracy: 0.75, total: 8, label: "Cardiovascular" });
  assert.deepEqual(sys.resp.interval, TBQ.util.wilson(3, 6));
  assert.equal(sys.cardio.meanSeconds, 60);   // (6*40 + 2*120) / 8
  assert.equal(st.bySystem.reduce((n, r) => n + r.n, 0), 30);
  assert.equal(st.byDiscipline.reduce((n, r) => n + r.n, 0), 30);
  assert.deepEqual(st.byStep.map((r) => [r.id, r.n, r.correct]), [["step1", 20, 15], ["step2ck", 10, 5]]);
  assert.deepEqual(st.byDifficulty.map((r) => r.id), [1, 2, 3]);
  assert.equal(st.byDifficulty.reduce((n, r) => n + r.n, 0), 30);
  assert.equal(st.byTag.find((r) => r.id === "img-focus").n, 8);
  // time: 15 at 40 s, 5 at 120 s, 10 at 80 s; target 90 s
  assert.deepEqual(st.time, { n: 30, meanSeconds: 66.7, medianSeconds: 60, targetSeconds: 90, overTargetShare: 0.1667 });
  // calibration: confidence 3 = 15 right + 2 cardio misses; confidence 1 = 3 resp misses; confidence 2 = step 2 (5/10)
  assert.deepEqual(st.calibration.levels.map((l) => [l.confidence, l.n, l.correct]), [[1, 3, 0], [2, 10, 5], [3, 17, 15]]);
  assert.equal(st.calibration.confidentWrong, 2);
  assert.equal(a.results.confidentWrong, 2);
  assert.deepEqual(st.answerChanges, { wrongToRight: 6, rightToWrong: 0, wrongToWrong: 0, total: 6 });
  assert.deepEqual(a.results.changes, { wrongToRight: 6, rightToWrong: 0, wrongToWrong: 0 });
  assert.equal(st.errorCauses.untagged, 10);
  const missed = a.results.items.filter((it) => !it.correct).map((it) => it.qid);
  assert.equal(store.setErrorCause(missed[0], "misread").ok, true);
  assert.equal(store.setErrorCause(missed[1], "knowledge").ok, true);
  assert.equal(store.setErrorCause(missed[2], "nonsense").error, "invalid");
  const causes = store.stats().errorCauses;
  assert.deepEqual({ misread: causes.misread, knowledge: causes.knowledge, untagged: causes.untagged }, { misread: 1, knowledge: 1, untagged: 8 });
  assert.equal(store.questionStatus(missed[0]).errorCause, "misread");
  assert.deepEqual(st.trend.sessions.map((s) => [s.id, s.n, s.correct]), [[a.session.id, 20, 15], [b.session.id, 10, 5]]);
  assert.deepEqual(st.trend.weeks.map((w) => [w.week, w.n, w.correct]), [["2026-W49", 20, 15], ["2026-W50", 10, 5]]);
  // filtered view
  const s1 = store.stats({ step: "step1" });
  assert.deepEqual({ total: s1.total, n: s1.firstAttempt.n, correct: s1.firstAttempt.correct }, { total: 20, n: 20, correct: 15 });
  assert.equal(s1.trend.sessions.length, 1);
  assert.equal(store.stats({ systems: ["resp"] }).firstAttempt.accuracy, 0.5);
});
test("right-to-wrong and wrong-to-wrong answer changes", async () => {
  const { store } = await fresh();
  const s = store.createSession({ fileId: "s1-a.json", count: 3, mode: "timed" }).session;
  const [q0, q1, q2] = s.qids.map((id) => store.getQuestion(id));
  store.recordAnswer(s.id, q0.id, { selected: q0.answer }); store.recordAnswer(s.id, q0.id, { selected: wrongChoice(q0) });
  const others = q1.choices.map((x) => x.id).filter((x) => x !== q1.answer);
  store.recordAnswer(s.id, q1.id, { selected: others[0] }); store.recordAnswer(s.id, q1.id, { selected: others[1] });
  store.recordAnswer(s.id, q2.id, { selected: q2.answer });
  const f = store.finishSession(s.id);
  assert.deepEqual(f.results.changes, { wrongToRight: 0, rightToWrong: 1, wrongToWrong: 1 });
  assert.equal(store.getHistory(q0.id).attempts[0].change, "right-to-wrong");
  assert.deepEqual(store.stats().answerChanges, { wrongToRight: 0, rightToWrong: 1, wrongToWrong: 1, total: 2 });
});
test("weakest areas need a minimum n and are ranked by the interval's upper bound", async () => {
  const { store } = await fresh();
  // gi: 5 answered, all wrong (0%). cardio: 8 answered, 3 right. renal: 6 answered, all right.
  run(store, { systems: ["gi"], count: 5, mode: "timed" }, () => false);
  let i = 0;
  run(store, { systems: ["cardio"], count: 8, mode: "timed" }, () => i++ < 3);
  run(store, { systems: ["renal"], count: 6, mode: "timed" }, () => true);
  const st = store.stats();
  assert.equal(st.bySystem.find((r) => r.id === "gi").accuracy, 0);
  assert.ok(!st.weakest.some((w) => w.id === "gi"), "5 questions is not enough to call an area weak");
  assert.ok(!st.weakest.some((w) => w.id === "renal"));
  assert.deepEqual(st.weakest.filter((w) => w.kind === "system").map((w) => [w.id, w.n]), [["cardio", 8]]);
  assert.ok(st.weakest.every((w) => w.n >= 8));
  // with a lower threshold gi qualifies and ranks first: its upper bound (about 0.43) is below cardio's (about 0.69)
  const loose = store.stats(null, { minN: 5 }).weakest.filter((w) => w.kind === "system").map((w) => w.id);
  assert.deepEqual(loose, ["gi", "cardio", "renal"]);
  // ranking uses the upper bound, not the raw percentage: 0/5 (upper .43) is "less weak" than 2/40 would be,
  // and a 5/8 area does not outrank a 3/8 one.
  const up = (c, n) => TBQ.util.wilson(c, n)[1];
  assert.ok(up(2, 40) < up(0, 5));
  const w = store.stats(null, { minN: 5 }).weakest;
  for (let k = 1; k < w.length; k++) assert.ok(w[k - 1].interval[1] <= w[k].interval[1]);
  assert.equal(store.stats(null, { minN: 5, limit: 1 }).weakest.length, 1);
});
test("readiness describes practice and never returns a score or a pass probability", async () => {
  const { store } = await fresh();
  const scan = (r) => {
    const keys = [];
    (function walk(o) { if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) { keys.push(k); walk(v); } })(r);
    assert.ok(!keys.some((k) => /score|pass|predict|percentile|probab/i.test(k)), "no score-like field: " + keys.join(","));
    assert.ok(!/\b(1[5-9]\d|2\d\d|300)\b/.test(r.message), "no three-digit score in: " + r.message);
    assert.ok(!/pass(ing)? (probability|chance)|likely to pass|you (will|would) (pass|score)|predicted score/i.test(r.message), r.message);
    assert.deepEqual(Object.keys(r).sort(), ["blueprintCoverage", "enoughData", "firstAttemptAccuracy", "interval", "message", "minNeeded", "n", "timedShare"]);
  };
  let r = store.readiness("step1");
  scan(r);
  assert.deepEqual({ enoughData: r.enoughData, minNeeded: r.minNeeded, n: r.n, acc: r.firstAttemptAccuracy, interval: r.interval }, { enoughData: false, minNeeded: 15, n: 0, acc: null, interval: null });
  run(store, { systems: ["cardio"], count: 8, mode: "tutor" }, (q, i) => i < 6);
  r = store.readiness("step1"); scan(r);
  assert.equal(r.enoughData, false); assert.equal(r.n, 8); assert.equal(r.timedShare, 0);
  run(store, { step: "step1", pool: "unused", count: 12, mode: "timed" }, () => true);
  r = store.readiness("step1"); scan(r);
  assert.equal(r.enoughData, true); assert.equal(r.n, 20); assert.equal(r.firstAttemptAccuracy, 0.9);
  assert.deepEqual(r.interval, TBQ.util.wilson(18, 20));
  assert.equal(r.timedShare, 0.6);
  assert.equal(r.blueprintCoverage.approximate, true);
  assert.deepEqual(r.blueprintCoverage.areas.map((a) => [a.systems.join("+"), a.n, a.weight, a.status]), [["cardio", 8, [7, 11], "ok"], ["resp+renal", 12, [11, 15], "ok"]]);
  assert.match(r.message, /not a score prediction/);
  r = store.readiness("step2ck"); scan(r);
  assert.equal(r.n, 0); assert.equal(r.blueprintCoverage, null);
  scan(store.readiness());
});
test("streak tolerates one freeze day per week and today's goal progress", async () => {
  const { store, clock: c } = await fresh();
  const study = (n = 1) => run(store, { count: n, mode: "timed", pool: "all" }, () => true);
  assert.deepEqual(store.stats().streak, { current: 0, longest: 0, studiedToday: false, lastStudyDay: null, usingFreeze: false, freezeAvailable: true });
  study(); c.addDays(1); study();                       // day 1, day 2
  let s = store.stats().streak;
  assert.equal(s.current, 2); assert.equal(s.studiedToday, true);
  c.addDays(1);                                         // day 3: nothing yet
  s = store.stats().streak;
  assert.equal(s.current, 2, "a day that is not over does not break the streak"); assert.equal(s.studiedToday, false);
  c.addDays(1);                                         // day 4: day 3 was missed
  s = store.stats().streak;
  assert.equal(s.current, 2, "one missed day is bridged"); assert.equal(s.usingFreeze, true);
  study();
  s = store.stats().streak;
  assert.equal(s.current, 3); assert.equal(s.freezeAvailable, false);
  c.addDays(1); study();                                // day 5
  assert.equal(store.stats().streak.current, 4);
  c.addDays(2);                                         // day 7: day 6 missed, freeze already used this week
  s = store.stats().streak;
  assert.equal(s.current, 0); assert.equal(s.longest, 4);
  study();
  s = store.stats().streak;
  assert.equal(s.current, 1, "starting again is just a new streak"); assert.equal(s.longest, 4);
  for (let i = 0; i < 6; i++) { c.addDays(1); study(); }  // days 8..13
  c.addDays(2); study();                                // day 15: day 14 missed, more than a week since the last freeze
  s = store.stats().streak;
  assert.equal(s.current, 8); assert.equal(s.longest, 8);
  c.addDays(3);                                         // two missed days in a row are not bridged
  assert.equal(store.stats().streak.current, 0);
  // today's progress against the goal
  store.setSettings({ dailyGoal: 5 });
  assert.deepEqual(store.stats().today, { answered: 0, goal: 5, goalMet: false, remaining: 5 });
  study(3);
  assert.deepEqual(store.stats().today, { answered: 3, goal: 5, goalMet: false, remaining: 2 });
  study(2);
  assert.deepEqual(store.stats().today, { answered: 5, goal: 5, goalMet: true, remaining: 0 });
});
test("study plan re-spreads the remaining questions without guilt wording", async () => {
  const ctx = await fresh(), { store, clock: c } = ctx;
  let p = store.planStatus();
  assert.equal(p.hasPlan, false); assert.equal(p.nextAction.type, "new");
  assert.equal(store.setPlan({ step: "step1", examDate: "12/25/2026" }).error, "invalid");
  const day = store.util.addDays(store.util.dayKey(c.now()), 14);
  assert.equal(store.setPlan({ step: "step1", examDate: day, daysPerWeek: 5, dailyGoal: 4 }).ok, true);
  p = store.planStatus();
  assert.deepEqual({ daysLeft: p.daysLeft, studyDaysLeft: p.studyDaysLeft, unseen: p.unseen, suggestedPerDay: p.suggestedPerDay, onTrack: p.onTrack, dailyGoal: p.dailyGoal, dueToday: p.dueToday },
    { daysLeft: 14, studyDaysLeft: 10, unseen: 20, suggestedPerDay: 2, onTrack: true, dailyGoal: 4, dueToday: 0 });
  assert.deepEqual({ type: p.nextAction.type, count: p.nextAction.count, pool: p.nextAction.pool, mode: p.nextAction.mode }, { type: "new", count: 4, pool: "unused", mode: "timed" });
  assert.match(p.nextAction.label, /4 mixed timed questions/);
  run(store, { step: "step1", pool: "unused", count: 4, mode: "timed" }, (q, i) => i > 1);   // 2 misses
  assert.equal(store.planStatus().nextAction.type, "done");
  c.addDays(9);                                                                                // a week away from the books
  p = store.planStatus();
  assert.deepEqual({ daysLeft: p.daysLeft, studyDaysLeft: p.studyDaysLeft, unseen: p.unseen, suggestedPerDay: p.suggestedPerDay, onTrack: p.onTrack, dueToday: p.dueToday },
    { daysLeft: 5, studyDaysLeft: 4, unseen: 16, suggestedPerDay: 4, onTrack: true, dueToday: 4 });
  assert.equal(p.nextAction.type, "review"); assert.equal(p.nextAction.count, 4); assert.match(p.nextAction.label, /Review 4 due questions/);
  c.addDays(4);
  p = store.planStatus();
  assert.equal(p.suggestedPerDay, 16); assert.equal(p.onTrack, false);
  assert.ok(!/behind|fail|missed your|should have|lazy|!/i.test(p.message), p.message);
  assert.deepEqual((await reopen(ctx)).store.getPlan().examDate, day);
  c.addDays(30);
  assert.equal(store.planStatus().daysLeft, 0);
  assert.equal(store.setPlan(null).ok, true);
  assert.equal((await reopen(ctx)).store.getPlan(), null);
});
test("plan messages use the singular for one question; dueScope names what dueToday covers", async () => {
  const ctx = await fresh(), { store, clock: c } = ctx;
  assert.equal(store.planStatus().dueScope, null);
  store.setPlan({ step: "step1", examDate: store.util.addDays(store.util.dayKey(c.now()), 28), daysPerWeek: 7 });
  let p = store.planStatus();
  assert.equal(p.suggestedPerDay, 1); assert.equal(p.dueScope, "step1");
  assert.match(p.message, /About 1 new question per study day/); assert.ok(!/\b1 new questions\b/.test(p.message), p.message);
  store.setPlan({ examDate: store.util.addDays(store.util.dayKey(c.now()), 7) });
  assert.match(store.planStatus().message, /About 3 new questions per study day/);
  store.setPlan({ dailyGoal: 1, examDate: store.util.addDays(store.util.dayKey(c.now()), 2) });
  p = store.planStatus();
  assert.equal(p.onTrack, false); assert.match(p.message, /about 10 new questions per study day/);
  assert.match(p.nextAction.label, /^1 mixed timed question$/);
  // due numbers: a Step 2 CK miss is not counted in a Step 1 plan's dueToday, but is when there is no plan
  run(store, { step: "step2ck", count: 2, mode: "timed" }, () => false);
  run(store, { step: "step1", count: 1, mode: "timed" }, () => false);
  c.addDays(1);
  assert.equal(store.planStatus().dueToday, 1);
  store.setPlan(null);
  p = store.planStatus();
  assert.deepEqual({ dueToday: p.dueToday, dueScope: p.dueScope }, { dueToday: 3, dueScope: null });
  assert.equal(store.dueCount({ step: "step2ck" }), 2);
});
test("plan: optional USMLE timeline fields are stored, validated and backed up", async () => {
  const ctx = await fresh(), { store } = ctx;
  assert.equal(store.setPlan({ step: "step2ck" }).ok, true);
  assert.deepEqual({ e: store.getPlan().eligibilityEnd, a: store.getPlan().attemptsUsed, n: store.getPlan().timelineNotes }, { e: null, a: null, n: "" });
  const r = store.setPlan({ eligibilityEnd: "2027-06-30", attemptsUsed: 1, timelineNotes: "Permit arrives in May.\r\n<b>Book early</b>" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual({ step: r.plan.step, e: r.plan.eligibilityEnd, a: r.plan.attemptsUsed, n: r.plan.timelineNotes }, { step: "step2ck", e: "2027-06-30", a: 1, n: "Permit arrives in May.\n<b>Book early</b>" });
  assert.equal(store.setPlan({ eligibilityEnd: "30/06/2027" }).error, "invalid");
  assert.equal(store.setPlan({ eligibilityEnd: "2027-02-31" }).error, "invalid");
  assert.equal(store.setPlan({ examDate: "2027-02-31" }).error, "invalid", "an impossible calendar day is refused, not rolled over");
  for (const bad of [5, -1, 1.5, "2"]) assert.equal(store.setPlan({ attemptsUsed: bad }).error, "invalid", String(bad));
  assert.equal(store.getPlan().attemptsUsed, 1, "a refused value changes nothing");
  assert.equal(store.setPlan({ attemptsUsed: 0 }).plan.attemptsUsed, 0);
  assert.equal(store.setPlan({ attemptsUsed: 4 }).plan.attemptsUsed, 4);
  assert.equal(store.setPlan({ timelineNotes: "x".repeat(5000) }).plan.timelineNotes.length, 1000);
  assert.equal(store.setPlan({ examDate: "2027-03-01" }).plan.eligibilityEnd, "2027-06-30", "other fields keep their value");
  const st = store.planStatus();
  assert.equal(st.daysLeft > 0, true);
  const again = (await reopen(ctx)).store.getPlan();
  assert.deepEqual({ e: again.eligibilityEnd, a: again.attemptsUsed, n: again.timelineNotes.length }, { e: "2027-06-30", a: 4, n: 1000 });
  const backup = JSON.parse(JSON.stringify(store.exportAll()));
  assert.equal(backup.data.plan.eligibilityEnd, "2027-06-30");
  const other = await fresh();
  assert.equal(other.store.importAll(backup).ok, true);
  assert.equal(other.store.getPlan().attemptsUsed, 4);
  assert.equal(store.setPlan({ eligibilityEnd: null, attemptsUsed: null, timelineNotes: "" }).ok, true);
  assert.deepEqual({ e: store.getPlan().eligibilityEnd, a: store.getPlan().attemptsUsed, n: store.getPlan().timelineNotes }, { e: null, a: null, n: "" });
});
test("activity() is a cheap copy of the per-day answer log", async () => {
  const ctx = await fresh(), { store, clock: c } = ctx;
  assert.deepEqual(store.activity(), {});
  run(store, { step: "step1", count: 3, mode: "timed" }, () => true);
  c.addDays(2);
  run(store, { step: "step1", count: 2, mode: "tutor" }, () => false);
  const d0 = store.util.dayKey(c.now() - 2 * DAY), d2 = store.util.dayKey(c.now());
  assert.deepEqual(store.activity(), { [d0]: 3, [d2]: 2 });
  assert.deepEqual(store.activity(), store.exportAll().data.activity);
  const copy = store.activity(); copy[d2] = 99;
  assert.equal(store.activity()[d2], 2, "the caller gets a copy");
  assert.deepEqual((await reopen(ctx)).store.activity(), { [d0]: 3, [d2]: 2 });
});
test("export, reset, import round trip", async () => {
  const ctx = await fresh(), { store, clock: c } = ctx;
  store.setSettings({ theme: "dark", dailyGoal: 15 });
  store.setPlan({ step: "step1", examDate: "2027-03-01", daysPerWeek: 6 });
  const a = run(store, { step: "step1", count: 10, mode: "timed" }, (q, i) => ({ right: i % 3 !== 0, confidence: (i % 3) + 1 }));
  c.addDays(1);
  run(store, { count: 6, mode: "tutor" }, (q, i) => i % 2 === 0);
  const open = store.createSession({ count: 5, mode: "timed" }).session;
  store.recordAnswer(open.id, open.qids[0], { selected: "C", elapsedMs: 7000 });
  store.setQuestionNote(a.session.qids[0], "Review the murmur table.");
  store.setQuestionFlag(a.session.qids[1], true);
  assert.equal(store.importQuestions([makeQ(900, "step1", "endo")], { name: "Mine" }).ok, true);
  const backup = store.exportAll();
  assert.equal(backup.format, "tbq-backup"); assert.equal(backup.version, 1);
  const wire = JSON.parse(JSON.stringify(backup));            // as it would come back from a file
  assert.deepEqual(wire, backup, "export is plain JSON");
  const statsBefore = store.stats(), sessionsBefore = store.listSessions();

  assert.equal(store.resetAll().ok, true);
  assert.deepEqual([...ctx.storage.map.keys()].filter((k) => k !== "tbq.v1.meta"), []);
  assert.equal(store.listSessions().length, 0); assert.equal(store.stats().firstAttempt.n, 0); assert.equal(store.getPlan(), null);
  assert.equal(store.getSettings().theme, "auto"); assert.equal(store.customSets().length, 0); assert.equal(store.getQuestion("fx-a-900"), null);

  const bad = [null, [], {}, { format: "tbq-backup", version: 99, data: {} }, { format: "x", version: 1, data: {} }, { format: "tbq-backup", version: 1, data: { history: [] } }, { format: "tbq-backup", version: 1, data: { sessions: {} } }];
  for (const b of bad) assert.equal(store.importAll(b).error, "invalid");
  const r = store.importAll(wire);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.imported, { questions: 16, sessions: 3, customSets: 1 });
  const strip = (x) => ({ ...x, exportedAt: 0 });
  assert.deepEqual(strip(store.exportAll()), strip(backup));
  assert.deepEqual(store.stats(), statsBefore);
  assert.deepEqual(store.listSessions(), sessionsBefore);
  assert.equal(store.getQuestion("fx-a-900").system, "endo");
  // ...and it is really on disk: a new instance sees the same thing
  const again = (await reopen(ctx)).store;
  assert.deepEqual(strip(again.exportAll()), strip(backup));
  assert.equal(again.activeSession().id, open.id);
  assert.equal(again.activeSession().items[open.qids[0]].selected, "C");
  assert.equal(again.getHistory(a.session.qids[0]).note, "Review the murmur table.");
});
test("import with merge unions history instead of replacing it", async () => {
  const one = await fresh(), two = await fresh();
  const a = run(one.store, { fileId: "s1-a.json", count: 4, order: "bank", mode: "timed" }, () => false);       // device 1: first attempts, all wrong
  two.clock.addDays(2);
  run(two.store, { fileId: "s1-a.json", count: 6, order: "bank", mode: "timed" }, () => true);                  // device 2, two days later
  two.store.setSettings({ theme: "light" });
  const r = two.store.importAll(one.store.exportAll(), { merge: true });
  assert.equal(r.ok, true);
  assert.equal(two.store.listSessions().length, 2);
  assert.equal(two.store.getSettings().theme, "light", "merge keeps local settings");
  const h = two.store.getHistory(a.session.qids[0]);
  assert.equal(h.n, 2); assert.equal(h.firstAttemptCorrect, false, "the earlier first attempt wins");
  assert.deepEqual(h.attempts.map((x) => x.correct), [false, true]);
  assert.equal(two.store.getHistory(a.session.qids[5] || "fx-a-005").firstAttemptCorrect, true);
  const st = two.store.stats();
  assert.deepEqual({ n: st.firstAttempt.n, correct: st.firstAttempt.correct, rn: st.repeat.n, rc: st.repeat.correct }, { n: 6, correct: 2, rn: 4, rc: 4 });
  assert.equal(two.store.importAll(one.store.exportAll(), { merge: true }).imported.sessions, 0, "importing the same backup twice adds nothing");
  assert.equal(two.store.getHistory(a.session.qids[0]).n, 2);
});
// Two devices that sync: each change is sent to the other with a merging import, in both directions.
const syncPair = (x, y) => { assert.equal(y.store.importAll(x.store.exportAll(), { merge: true }).ok, true); assert.equal(x.store.importAll(y.store.exportAll(), { merge: true }).ok, true); };
test("merge: the newest change to a note or mark wins, removals included", async () => {
  const one = await fresh(), two = await fresh();
  one.store.setQuestionNote("fx-a-000", "first wording"); one.store.setQuestionFlag("fx-a-001", true); one.store.setQuestionNote("fx-a-002", "delete me");
  syncPair(one, two);
  assert.equal(two.store.getHistory("fx-a-000").note, "first wording"); assert.equal(two.store.questionStatus("fx-a-001").flagged, true);
  // an edit, an unmark and a deleted note on device 1 reach device 2
  one.clock.addMs(5000); two.clock.addMs(5000);
  one.store.setQuestionNote("fx-a-000", "edited wording"); one.store.setQuestionFlag("fx-a-001", false); one.store.setQuestionNote("fx-a-002", "");
  syncPair(one, two);
  for (const d of [one, two]) {
    assert.equal(d.store.getHistory("fx-a-000").note, "edited wording");
    assert.equal(d.store.questionStatus("fx-a-001").flagged, false, "the unmark is not undone by the other device");
    assert.equal(d.store.questionStatus("fx-a-002").note, "", "the deleted note does not come back");
  }
  // both devices write a different note on the same question: the later one wins on both
  one.clock.addMs(1000); one.store.setQuestionNote("fx-a-003", "written first");
  two.clock.addMs(9000); two.store.setQuestionNote("fx-a-003", "written later");
  syncPair(one, two); syncPair(two, one);
  for (const d of [one, two]) assert.equal(d.store.getHistory("fx-a-003").note, "written later");
  // marking again after an unmark wins again
  two.clock.addMs(1000); two.store.setQuestionFlag("fx-a-001", true);
  syncPair(two, one);
  assert.equal(one.store.questionStatus("fx-a-001").flagged, true);
  // the change times survive a reload and a replacing import
  const again = await reopen(one);
  assert.equal(again.store.exportAll().data.history["fx-a-001"].flagAt, two.clock.now());
  const three = await fresh();
  assert.equal(three.store.importAll(one.store.exportAll()).ok, true);
  assert.equal(three.store.exportAll().data.history["fx-a-002"].noteAt > 0, true, "a removal is remembered");
  assert.equal(three.store.notes().some((n) => n.qid === "fx-a-002"), false);
});
test("merge: data saved before change times existed merges the old way, and a timed change beats it", async () => {
  const one = await fresh(), two = await fresh();
  const old = { format: "tbq-backup", version: 1, data: { history: { "fx-a-000": { attempts: [], n: 0, flag: true, note: "old note" } }, sessions: [] } };
  assert.equal(one.store.importAll(old).ok, true); assert.equal(two.store.importAll(old).ok, true);
  two.store.importAll({ format: "tbq-backup", version: 1, data: { history: { "fx-a-001": { attempts: [], n: 0, flag: true } }, sessions: [] } }, { merge: true });
  syncPair(one, two);
  assert.equal(one.store.questionStatus("fx-a-001").flagged, true, "either mark, as before");
  assert.equal(one.store.getHistory("fx-a-000").note, "old note");
  one.clock.addMs(1000); one.store.setQuestionFlag("fx-a-000", false); one.store.setQuestionNote("fx-a-000", "");
  syncPair(one, two);
  assert.equal(two.store.getHistory("fx-a-000"), null, "the timed removal wins over the untimed copy");
});
test("merge: a history reset and a deleted test carry across and stay gone", async () => {
  const one = await fresh(), two = await fresh();
  const a = run(one.store, { fileId: "s1-a.json", count: 4, order: "bank", mode: "timed" }, () => false);
  one.store.setQuestionNote(a.session.qids[0], "keep me");
  syncPair(one, two);
  assert.equal(two.store.getHistory(a.session.qids[0]).n, 1); assert.equal(two.store.listSessions().length, 1);
  one.clock.addMs(60000); two.clock.addMs(60000);
  assert.equal(one.store.resetHistory({ sessions: true }).cleared, 4);
  syncPair(one, two);
  for (const d of [one, two]) {
    assert.equal(d.store.stats().firstAttempt.n, 0, "the reset reached the other device and was not undone");
    assert.equal(d.store.listSessions().length, 0, "the deleted test is gone on both");
    assert.equal(d.store.getHistory(a.session.qids[0]).note, "keep me", "notes survive a reset unless asked");
    assert.equal(d.store.getHistory(a.session.qids[0]).n, 0);
  }
  // an answer given after the reset, on the other device, is kept and counts as a first attempt
  two.clock.addMs(60000);
  run(two.store, { fileId: "s1-a.json", count: 1, order: "bank", mode: "timed" }, () => true);
  syncPair(two, one);
  assert.equal(one.store.getHistory(a.session.qids[0]).firstAttemptCorrect, true); assert.equal(one.store.getHistory(a.session.qids[0]).n, 1);
  assert.equal(one.store.listSessions().length, 1);
  // deleting one test
  const sid = one.store.listSessions()[0].id;
  assert.equal(one.store.deleteSession(sid).ok, true);
  syncPair(one, two);
  assert.equal(two.store.listSessions().length, 0); assert.equal(one.store.listSessions().length, 0);
  assert.equal(Object.keys(one.store.exportAll().data.deleted.sessions).length, 2);
});
test("resetHistory is granular and keeps notes unless asked", async () => {
  const { store } = await fresh();
  run(store, { count: 30, mode: "timed" }, (q, i) => i % 2 === 0);
  store.setQuestionNote("fx-a-000", "keep me"); store.setQuestionFlag("fx-a-001", true);
  assert.equal(store.stats().firstAttempt.n, 30);
  let r = store.resetHistory({ system: "cardio" });
  assert.deepEqual({ ok: r.ok, cleared: r.cleared }, { ok: true, cleared: 8 });
  assert.equal(store.counts({ systems: ["cardio"] }).unused, 8);
  assert.equal(store.stats().firstAttempt.n, 22);
  assert.equal(store.getHistory("fx-a-000").note, "keep me"); assert.equal(store.getHistory("fx-a-000").n, 0);
  assert.equal(store.questionStatus("fx-a-001").flagged, true); assert.equal(store.questionStatus("fx-a-001").status, "unused");
  r = store.resetHistory({ step: "step2ck" });
  assert.equal(r.cleared, 10); assert.equal(store.stats().firstAttempt.n, 12);
  assert.equal(store.resetHistory({ system: "nope" }).error, "invalid");
  assert.equal(store.listSessions().length, 1, "tests stay listed unless sessions:true");
  r = store.resetHistory({ keepNotes: false, keepFlags: false, sessions: true });
  assert.equal(r.cleared, 12); assert.equal(store.getHistory("fx-a-000"), null); assert.equal(store.listSessions().length, 0);
  assert.deepEqual(store.counts(), { total: 30, used: 0, unused: 30, correct: 0, incorrect: 0, missed: 0, flagged: 0, due: 0 });
  // after a reset the next attempt is a first attempt again
  run(store, { fileId: "s1-a.json", count: 1, order: "bank", mode: "timed" }, () => true);
  assert.equal(store.getHistory("fx-a-000").firstAttemptCorrect, true);
  for (let i = 0; i < 5; i++) assert.equal(store.resetHistory().ok, true, "resets are unlimited");
});
test("corrupt storage is recovered from .bak, rebuilt, or dropped without throwing", async () => {
  const ctx = await fresh(), { store, storage } = ctx;
  run(store, { step: "step1", count: 5, mode: "timed" }, () => true);
  const s = store.createSession({ count: 5, mode: "timed" }).session;
  store.recordAnswer(s.id, s.qids[0], { selected: "A" });
  store.recordAnswer(s.id, s.qids[1], { selected: "B" });
  const key = "tbq.v1.session." + s.id;
  // 1. the active session is cut off mid-write: fall back to the previous good copy (one answer older at worst)
  storage.map.set(key, storage.getItem(key).slice(0, 80));
  let again = (await reopen(ctx)).store;
  let a = again.activeSession();
  assert.equal(a.id, s.id); assert.equal(a.items[s.qids[0]].selected, "A");
  assert.deepEqual(again.diagnostics().recovered, [key]);
  assert.equal(again.recordAnswer(s.id, s.qids[1], { selected: "B" }).ok, true);
  // 2. the session index and its backup are both garbage: rebuild from the session keys
  storage.map.set("tbq.v1.sessions", "{nope"); storage.map.set("tbq.v1.sessions.bak", "undefined");
  again = (await reopen(ctx)).store;
  const list = again.listSessions();
  assert.equal(list.length, 2);
  assert.deepEqual(list.map((x) => x.status).sort(), ["active", "finished"]);
  assert.equal(again.activeSession().items[s.qids[1]].selected, "B");
  assert.equal(JSON.parse(storage.getItem("tbq.v1.sessions")).list.length, 2, "the rebuilt index is written back");
  // 3. history corrupt: .bak restores it
  storage.map.set("tbq.v1.history", '{"v":1,"q":');
  storage.map.set("tbq.v1.history.bak", JSON.stringify({ v: 1, q: { "fx-a-000": { attempts: [{ at: 5, selected: "A", correct: true, ms: 1, mode: "timed" }], n: 1 } } }));
  again = (await reopen(ctx)).store;
  assert.equal(again.getHistory("fx-a-000").firstAttemptCorrect, true);
  // 4. everything is junk, including wrong types: no throw, clean defaults, and the app keeps working
  for (const k of [...storage.map.keys()]) storage.map.set(k, k.endsWith(".bak") ? "[1,2" : "\u0000garbage");
  storage.map.set("tbq.v1.settings", '{"theme":"neon","fontScale":"big","dailyGoal":-4}');
  storage.map.set("tbq.v1.history", '{"v":1,"q":{"x":5,"__proto__":{"n":3},"y":{"attempts":"no","n":"many","flag":true}}}');
  again = (await reopen(ctx)).store;
  assert.equal(again.getSettings().theme, "auto"); assert.equal(again.getSettings().dailyGoal, 20);
  assert.deepEqual(again.listSessions(), []); assert.equal(again.activeSession(), null); assert.equal(again.getSession(s.id), null);
  assert.equal(again.stats().firstAttempt.n, 0); assert.equal(again.dueCount(), 0); assert.equal(again.planStatus().hasPlan, false);
  assert.equal(again.questionStatus("y").flagged, true);
  assert.ok(again.diagnostics().lost.length > 0);
  const f = run(again, { count: 3, mode: "timed" }, () => true);
  assert.equal(f.results.correct, 3);
  assert.equal((await reopen(ctx)).store.stats().firstAttempt.n, 3);
});
test("a storage that throws on read never reaches the caller", async () => {
  const boom = { getItem() { throw new Error("SecurityError"); }, setItem() { throw new Error("SecurityError"); }, removeItem() { throw new Error("SecurityError"); } };
  const store = TBQ.create({ storage: boom, fetchJson: fixtureFetch() });
  await store.loadBank();
  const c = store.createSession({ count: 3, mode: "tutor" });
  assert.equal(c.ok, false); assert.equal(c.error, "storage"); assert.equal(c.persisted, false);
  assert.equal(c.session.qids.length, 3, "the session still exists in memory");
  const q = store.getQuestion(c.session.qids[0]);
  assert.equal(store.recordAnswer(c.session.id, q.id, { selected: q.answer }).error, "storage");
  assert.equal(store.submitQuestion(c.session.id, q.id).correct, true);
  assert.equal(store.finishSession(c.session.id).results.correct, 1);
  assert.equal(store.stats().firstAttempt.n, 1);
  assert.equal(typeof store.storageInfo().persistent, "boolean");
  assert.equal(store.resetAll().ok, true);
});
test("quota errors come back as results, keep the answer in memory, and saving resumes later", async () => {
  const ctx = await fresh(), { store, storage } = ctx;
  const s = store.createSession({ count: 4, mode: "timed" }).session;
  const [q0, q1] = s.qids.map((id) => store.getQuestion(id));
  assert.equal(store.recordAnswer(s.id, q0.id, { selected: q0.answer }).ok, true);
  storage.quota = true;
  let r;
  assert.doesNotThrow(() => { r = store.recordAnswer(s.id, q1.id, { selected: q1.answer, elapsedMs: 9000 }); });
  assert.deepEqual({ ok: r.ok, error: r.error, persisted: r.persisted }, { ok: false, error: "quota", persisted: false });
  assert.match(r.message, /storage is full/);
  assert.equal(r.item.selected, q1.answer, "the answer is still returned");
  assert.equal(store.getSession(s.id).items[q1.id].selected, q1.answer, "and kept for this tab");
  assert.equal(store.diagnostics().lastError.error, "quota");
  for (const call of [() => store.tick(s.id, { remainingMs: 5 }), () => store.setSettings({ theme: "dark" }), () => store.setPlan({ step: "step1" }), () => store.setFlag(s.id, q0.id, true),
    () => store.setQuestionNote(q0.id, "n"), () => store.createSession({ count: 2 }), () => store.importQuestions([makeQ(901, "step1", "endo")]), () => store.importAll(store.exportAll(), { merge: true })]) {
    let out; assert.doesNotThrow(() => { out = call(); });
    assert.equal(out.ok, false); assert.equal(out.error, "quota");
  }
  // on disk: only the first answer made it
  assert.equal(JSON.parse(storage.getItem("tbq.v1.session." + s.id)).items[q1.id], undefined);
  storage.quota = false;
  assert.equal(store.tick(s.id, { remainingMs: 1000 }).ok, true, "the next successful write carries everything");
  const f = store.finishSession(s.id);
  assert.equal(f.ok, true); assert.equal(f.results.correct, 2);
  const again = (await reopen(ctx)).store;
  assert.equal(again.getResults(s.id).correct, 2);
  assert.equal(again.getHistory(q1.id).firstAttemptCorrect, true);
});
test("quota: backups are dropped to make room before giving up", async () => {
  const ctx = await fresh(), { store, storage } = ctx;
  const s = store.createSession({ count: 4, mode: "timed" }).session;
  store.recordAnswer(s.id, s.qids[0], { selected: "A" });
  store.recordAnswer(s.id, s.qids[1], { selected: "A" });
  assert.ok([...storage.map.keys()].some((k) => k.endsWith(".bak")));
  // a storage that is "full" for as long as any .bak key exists
  const real = storage.setItem;
  storage.setItem = (k, v) => {
    if (!k.endsWith(".bak") && [...storage.map.keys()].some((x) => x.endsWith(".bak"))) { const e = new Error("full"); e.name = "QuotaExceededError"; throw e; }
    real(k, v);
  };
  const r = store.recordAnswer(s.id, s.qids[2], { selected: "B" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(JSON.parse(storage.getItem("tbq.v1.session." + s.id)).items[s.qids[2]].selected, "B");
});
test("custom question sets: accept a valid set, reject HTML and bad keys", async () => {
  const ctx = await fresh(), { store } = ctx;
  const good = [makeQ(900, "step1", "endo"), makeQ(901, "step2ck", "repro"), makeQ(902, "step1", "endo", { glossary: [{ term: "clinic", plain: "An outpatient office." }] })];
  assert.deepEqual(good.flatMap((q) => store.validateQuestion(q)), []);
  const r = store.importQuestions(good, { name: "Study group block" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual({ name: r.set.name, count: r.set.count, fileId: r.set.fileId }, { name: "Study group block", count: 3, fileId: "custom:" + r.set.id });
  assert.equal(store.customSets().length, 1);
  assert.equal(store.getQuestion("fx-a-900").system, "endo");
  assert.equal(store.counts().total, 33);
  assert.equal(store.files().filter((f) => f.custom).length, 1);
  // honest labels: built-in files and steps do not silently absorb imported questions
  assert.deepEqual(store.files().map((f) => f.count), [12, 8, 10, 0, 3]);
  const tx = store.taxonomy(), s1 = tx.steps.find((x) => x.id === "step1"), endo = tx.systems.find((x) => x.id === "endo");
  assert.deepEqual({ count: s1.count, customCount: s1.customCount, builtInCount: s1.builtInCount }, { count: 22, customCount: 2, builtInCount: 20 });
  assert.deepEqual({ count: endo.count, customCount: endo.customCount, builtInCount: endo.builtInCount }, { count: 2, customCount: 2, builtInCount: 0 });
  assert.equal(tx.systems.find((x) => x.id === "cardio").customCount, 0);
  const s = store.createSession({ fileId: r.set.fileId, mode: "tutor" });
  assert.deepEqual(s.session.qids, ["fx-a-900", "fx-b-901", "fx-a-902"]);
  // survives a reload and is merged by loadBank
  const again = await reopen(ctx);
  assert.equal(again.bank.questions.length, 33);
  assert.equal(again.store.customSets()[0].name, "Study group block");
  assert.equal(again.store.counts({ fileId: r.set.fileId }).total, 3);

  const reject = (q, re, opts) => {
    const out = store.importQuestions(Array.isArray(q) || !q || q.questions ? q : [q], opts);
    assert.equal(out.ok, false, "should be rejected: " + re);
    assert.equal(out.error, "invalid");
    if (re) assert.ok(out.errors.some((e) => re.test(e)), out.errors.join(" | "));
  };
  const base = () => makeQ(950, "step1", "endo");
  reject({ ...base(), stem: base().stem + ' <img src=x onerror="alert(1)">' }, /HTML/);
  reject({ ...base(), explanation: { ...base().explanation, pearl: "Remember this <b>pearl</b> for the exam day." } }, /HTML/);
  reject({ ...base(), choices: base().choices.map((c, i) => (i ? c : { ...c, text: "<script>alert(1)</script>" })) }, /HTML/);
  reject({ ...base(), id: "Bad ID!" }, /id must match/);
  reject({ ...base(), id: "__proto__" }, /id must match/);
  reject({ ...base(), answer: "Z" }, /not a choice id/);
  reject({ ...base(), step: "step9" }, /step/);
  assert.deepEqual(store.validateQuestion({ ...base(), step: "step3" }), [], "step3 is a valid step for custom sets");
  reject({ ...base(), system: "heart" }, /system/);
  reject({ ...base(), difficulty: 7 }, /difficulty/);
  reject({ ...base(), choices: base().choices.slice(0, 2) }, /4-8 choices/);
  reject({ ...base(), choices: base().choices.map((c, i) => ({ ...c, id: "EDCBA"[i] })) }, /choice 0 id/);
  reject({ ...base(), explanation: undefined }, /explanation missing/);
  reject({ ...base(), tags: ["Not Kebab"] }, /tags/);
  reject({ ...base(), glossary: [{ term: "PCP", plain: "Primary care physician." }] }, /glossary term/);
  reject({ ...base(), id: "fx-a-000" }, /already used/);          // clashes with the bank
  reject({ ...base(), id: "fx-a-900" }, /already used/);          // clashes with the earlier custom set
  reject([base(), base()], /already used/);                        // duplicate inside the file
  reject([base(), { ...base(), id: "fx-a-951", answer: "Q" }], /not a choice id/);   // one bad question rejects the set
  reject("nope"); reject(null); reject([]); reject({ questions: "x" }); reject([42], /not an object/);
  assert.equal(store.customSets().length, 1); assert.equal(store.counts().total, 33);
  // skipInvalid keeps the good ones; the object form carries its own name
  const part = store.importQuestions({ name: "Mixed", questions: [base(), { ...base(), id: "fx-a-951", answer: "Q" }] }, { skipInvalid: true });
  assert.equal(part.ok, true); assert.equal(part.set.count, 1); assert.equal(part.set.name, "Mixed"); assert.ok(part.errors.length >= 1 && part.errors.every((e) => /^fx-a-951: /.test(e)));
  assert.equal(store.removeCustomSet(part.set.id).ok, true);
  assert.equal(store.getQuestion("fx-a-950"), null);
  assert.equal(store.removeCustomSet("nope").error, "not-found");
  assert.equal(store.removeCustomSet(r.set.id).ok, true);
  assert.equal(store.counts().total, 30);
  assert.equal((await reopen(ctx)).bank.questions.length, 30);
});
test("the ported validator agrees with tests/check-qbank.mjs", async () => {
  // The official validator runs in a child process: check-qbank.mjs imports this file, so importing it back from
  // here would be a circular import that never settles.
  const officialCounts = (list) => {
    const script = `import { validateQuestion } from ${JSON.stringify(pathToFileURL(join(HERE, "check-qbank.mjs")).href)};
      let s = ""; for await (const c of process.stdin) s += c;
      console.log(JSON.stringify(JSON.parse(s).map((q) => { const m = []; validateQuestion(q, "t", (x) => m.push(x)); return m; })));`;
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], { input: JSON.stringify(list), encoding: "utf8", maxBuffer: 1 << 28 });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const base = makeQ(970, "step1", "cardio");
  const variants = [base, { ...base, stem: "short" }, { ...base, lead: "Diagnosis" }, { ...base, topic: "x" }, { ...base, refs: [] }, { ...base, status: "final" },
    { ...base, table: { headers: ["a", "b"], rows: [["1"]] } }, { ...base, table: { headers: ["a"], rows: [["1"]] } }, { ...base, tags: "x" }, { ...base, stem: base.stem + " <i>x</i>" },
    { ...base, explanation: { ...base.explanation, correct: "too short" } }, { ...base, explanation: { ...base.explanation, distractors: { ...base.explanation.distractors, [base.answer]: "The right answer must not be listed as a distractor." } } },
    { ...base, choices: base.choices.map((c) => ({ ...c, text: "same" })) }, { ...base, explanation: { ...base.explanation, imgNote: "tiny" } }, { ...base, discipline: "magic" },
    { ...base, explanation: { ...base.explanation, pearl: "As covered in First Aid for the USMLE, remember this." } }, { ...base, glossary: [{ term: "clinic" }] },
    { ...base, explanation: { ...base.explanation, pearl: "A Kaplan-Meier curve shows survival over time; first aid is to read the axes." } }];
  const real = [];
  if (existsSync(join(DATA, "manifest.json"))) for (const f of JSON.parse(readFileSync(join(DATA, "manifest.json"), "utf8")).files || []) {
    if (!existsSync(join(DATA, f.file))) continue;
    let list; try { list = JSON.parse(readFileSync(join(DATA, f.file), "utf8")); } catch { continue; }   // a file another author is still writing
    if (Array.isArray(list)) real.push(...list);
  }
  const all = variants.concat(real), official = officialCounts(all);
  all.forEach((q, i) => {
    const ours = TBQ.validateQuestion(q);
    assert.equal(ours.length, official[i].length, `${i < variants.length ? "variant " + i : q && q.id}: ours ${JSON.stringify(ours)} vs official ${JSON.stringify(official[i])}`);
  });
  const validOnes = new Set([0, 7, variants.length - 1]);   // the base question, a well-formed table, the Kaplan-Meier pearl
  official.slice(0, variants.length).forEach((m, i) => assert.equal(m.length === 0, validOnes.has(i), `variant ${i}: ${JSON.stringify(m)}`));
  assert.deepEqual(TBQ.validateQuestion(variants[variants.length - 1]), [], "Kaplan-Meier and plain 'first aid' are allowed");
  assert.equal(TBQ.validateQuestion(variants[variants.length - 3]).length, 1);
});
// ---------- Step 3 and data-driven exams ----------
function step3Fetch({ fip = 7, acm = 5, plain = 3, steps, withQuestions = true } = {}) {
  const base = fixtureBank(), s3 = [];
  let i = 600;
  for (let k = 0; k < fip; k++) s3.push(makeQ(i++, "step3", k % 2 ? "ethics" : "biostats", { tags: ["step3-fip"] }));
  for (let k = 0; k < acm; k++) s3.push(makeQ(i++, "step3", k % 2 ? "cardio" : "gi", { tags: ["step3-acm", "img-focus"] }));
  for (let k = 0; k < plain; k++) s3.push(makeQ(i++, "step3", "renal", { tags: ["fixture"] }));
  const m = JSON.parse(JSON.stringify(FIX_MANIFEST));
  m.files = m.files.filter((f) => f.file !== "broken.json");
  if (withQuestions) m.files.push({ file: "s3-a.json", count: s3.length, step: "step3", title: "Step 3 A" });
  m.exam.step3 = { label: "Step 3", blocks: 4, blockSize: 4, blockSeconds: 400, breakSeconds: 600, excludes: "CCS is not included.", note: "confirm",
    days: [{ id: "day1", short: "Day 1 (FIP)", label: "Day 1: FIP", tag: "step3-fip", tagLabel: "Day 1 topics (FIP)", blocks: 4, items: 16 },
      { id: "day2", short: "Day 2 (ACM)", label: "Day 2: ACM", tag: "step3-acm", blocks: 3, items: 12, breakSeconds: 300 }] };
  if (steps) m.steps = steps;
  const files = { "data/manifest.json": m, "data/s1-a.json": base.slice(0, 12), "data/s1-b.json": base.slice(12, 20), "data/s2-a.json": base.slice(20), "data/s3-a.json": s3 };
  return (url) => (url in files ? Promise.resolve(JSON.parse(JSON.stringify(files[url]))) : Promise.reject(new Error("HTTP 404")));
}
test("step3 is a first-class step: taxonomy, counts, filters, sessions, stats, plan, reset", async () => {
  const { store, bank } = await fresh({ fetchJson: step3Fetch() });
  assert.equal(bank.errors.length, 0);
  const t = store.taxonomy();
  assert.deepEqual(t.steps.map((x) => [x.id, x.label, x.count]), [["step1", "Step 1", 20], ["step2ck", "Step 2 CK", 10], ["step3", "Step 3", 15]]);
  assert.equal(store.label("step", "step3"), "Step 3");
  assert.equal(store.counts({ step: "step3" }).total, 15);
  assert.equal(store.counts({ step: "step3", tags: ["step3-fip"] }).total, 7);
  assert.equal(store.counts({ step: "step3", tags: ["step3-acm"] }).total, 5);
  assert.equal(store.counts({ step: "step3", tags: ["img-focus"] }).total, 5);
  assert.equal(store.files().find((f) => f.id === "s3-a.json").step, "step3");
  assert.deepEqual(TBQ.validateQuestion(makeQ(990, "step3", "cardio", { tags: ["step3-acm"] })), []);
  const r = run(store, { step: "step3", mode: "tutor", count: 6, seed: 4 }, (q, i) => i % 2 === 0);
  assert.equal(r.session.step, "step3");
  assert.ok(r.session.qids.every((id) => store.getQuestion(id).step === "step3"));
  assert.equal(r.results.correct, 3);
  const st = store.stats({ step: "step3" });
  assert.equal(st.total, 15); assert.equal(st.firstAttempt.n, 6);
  assert.deepEqual(store.stats().byStep.map((x) => x.id), ["step1", "step2ck", "step3"]);
  assert.equal(store.stats().byStep.find((x) => x.id === "step3").n, 6);
  assert.equal(store.dueCount({ step: "step3" }, store.util.addDays(store.util.dayKey(Date.UTC(2026, 11, 2, 12)), 400)), 6);
  assert.equal(store.setPlan({ step: "step3", daysPerWeek: 5 }).ok, true);
  assert.equal(store.getPlan().step, "step3");
  const ps = store.planStatus();
  assert.equal(ps.step, "step3"); assert.equal(ps.dueScope, "step3"); assert.equal(ps.unseen, 9);
  assert.equal(store.resetHistory({ step: "step3" }).cleared, 6);
  assert.equal(store.counts({ step: "step3" }).unused, 15);
  const imp = store.importQuestions([makeQ(995, "step3", "endo", { tags: ["step3-fip"] })], { name: "My Step 3" });
  assert.equal(imp.ok, true, JSON.stringify(imp));
  const s3 = store.taxonomy().steps.find((x) => x.id === "step3");
  assert.deepEqual([s3.count, s3.customCount, s3.builtInCount], [16, 1, 15]);
});
test("step3 exam config has days; a day simulation draws its tag first and falls back to the rest of the step", async () => {
  const { store } = await fresh({ fetchJson: step3Fetch() });
  const all = store.examConfig("step3");
  assert.equal(all.days.length, 2); assert.equal(all.day, null); assert.equal(all.excludes, "CCS is not included.");
  assert.deepEqual(all.days.map((d) => [d.id, d.blocks, d.blockSize, d.blockSeconds, d.breakSeconds, d.tag, d.count, d.items]),
    [["day1", 4, 4, 400, 600, "step3-fip", 7, 16], ["day2", 3, 4, 400, 300, "step3-acm", 5, 12]]);
  assert.equal(all.days[0].tagLabel, "Day 1 topics (FIP)"); assert.equal(all.days[1].tagLabel, null);
  const d2 = store.examConfig("step3", "day2");
  assert.deepEqual([d2.day.id, d2.blocks, d2.breakSeconds], ["day2", 3, 300]);
  assert.equal(store.examConfig("step3", "nope").day.id, "day1", "an unknown day is the first day");
  // a one-day exam is unchanged, and has no days
  const one = store.examConfig("step1");
  assert.deepEqual([one.blocks, one.blockSize, one.days.length, one.day, one.excludes], [3, 5, 0, null, ""]);
  assert.equal(store.examConfig("step1", "day2").day, null);
  assert.equal(store.examConfig("step2ck"), null); assert.equal(store.examConfig("nope"), null);
  const tagOf = (s, tag) => s.qids.filter((id) => store.getQuestion(id).tags.includes(tag)).length;
  // enough tagged questions: only that day's questions
  const a = store.createSession({ step: "step3", mode: "exam", day: "day1", blocks: 1, seed: 1 });
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.equal(a.session.qids.length, 4); assert.equal(tagOf(a.session, "step3-fip"), 4);
  assert.deepEqual(a.session.exam.day, { id: "day1", label: "Day 1: FIP", short: "Day 1 (FIP)", tag: "step3-fip", fromTag: 4, filled: 0 });
  assert.equal(a.session.opts.day, "day1"); assert.equal(a.session.step, "step3");
  assert.equal(a.session.exam.breakTotalMs, Math.round(600000 * 1 / 4));
  assert.equal(a.session.exam.blocks[0].limitMs, 400000);
  // too few tagged questions: all of them, then the rest of Step 3 (never another step)
  const b = store.createSession({ step: "step3", mode: "exam", day: "day2", seed: 2 });
  assert.equal(b.session.qids.length, 12, "day 2 = 3 blocks x 4");
  assert.equal(tagOf(b.session, "step3-acm"), 5);
  assert.deepEqual([b.session.exam.day.fromTag, b.session.exam.day.filled], [5, 7]);
  assert.ok(b.session.qids.every((id) => store.getQuestion(id).step === "step3"));
  assert.equal(new Set(b.session.qids).size, 12);
  assert.equal(b.session.exam.blocks.length, 3); assert.equal(b.session.exam.breakTotalMs, 300000);
  // day 1 at full length asks for 16, the step has 15
  const c = store.createSession({ step: "step3", mode: "exam", day: "day1", seed: 3 });
  assert.deepEqual([c.requested, c.session.qids.length, c.shortfall, c.session.exam.day.fromTag, c.session.exam.day.filled], [16, 15, 1, 7, 8]);
  // no day given: the first day; a filter narrows the fallback too
  assert.equal(store.createSession({ step: "step3", mode: "exam", blocks: 1 }).session.exam.day.id, "day1");
  const d = store.createSession({ step: "step3", mode: "exam", day: "day1", systems: ["renal"], blocks: 1, seed: 5 });
  assert.deepEqual([d.session.qids.length, d.session.exam.day.fromTag, d.session.exam.day.filled], [3, 0, 3]);
  // the whole thing runs to results, and a one-day exam has no day
  const e = store.createSession({ step: "step3", mode: "exam", day: "day2", blocks: 2, seed: 6 }).session;
  const answer = (from, to) => e.qids.slice(from, to).forEach((qid) => assert.equal(store.recordAnswer(e.id, qid, { selected: store.getQuestion(qid).answer, elapsedMs: 50000 }).ok, true));
  answer(0, 4);
  assert.equal(store.recordAnswer(e.id, e.qids[5], { selected: "A" }).error, "block-not-open");
  assert.equal(store.nextBlock(e.id).done, false);
  answer(4, 7);
  assert.equal(store.nextBlock(e.id).done, true);
  const res = store.finishSession(e.id).results;
  assert.deepEqual([res.total, res.correct, res.omitted, res.blocks.map((x) => x.correct)], [8, 7, 1, [4, 3]]);
  assert.equal(store.stats({ step: "step3" }).firstAttempt.n, 7);
  assert.equal(store.createSession({ step: "step1", mode: "exam", blocks: 1 }).session.exam.day, undefined);
  assert.equal(store.createSession({ step: "step1", mode: "exam", day: "day2", blocks: 1 }).session.opts.day, null);
});
test("a step with no blueprint and a step with no questions degrade without errors", async () => {
  const { store } = await fresh({ fetchJson: step3Fetch() });
  run(store, { step: "step3", mode: "timed", count: 15 }, (q, i) => i % 3 !== 0);
  const r = store.readiness("step3");
  assert.equal(r.blueprintCoverage, null); assert.equal(r.n, 15); assert.equal(r.enoughData, true);
  assert.ok(r.interval[0] < r.firstAttemptAccuracy && r.firstAttemptAccuracy < r.interval[1]);
  assert.ok(!/content areas/.test(r.message), r.message);
  assert.ok(!/score of|\bpass(ing)? (rate|probab)/i.test(r.message));
  // no questions at all for the step
  const empty = (await fresh({ fetchJson: step3Fetch({ withQuestions: false }) })).store;
  const s3 = empty.taxonomy().steps.find((x) => x.id === "step3");
  assert.deepEqual([s3.label, s3.count, s3.customCount], ["Step 3", 0, 0]);
  assert.deepEqual(empty.counts({ step: "step3" }), { total: 0, used: 0, unused: 0, correct: 0, incorrect: 0, missed: 0, flagged: 0, due: 0 });
  for (const o of [{ step: "step3" }, { step: "step3", mode: "timed" }, { step: "step3", mode: "exam", day: "day1" }, { step: "step3", mode: "exam", day: "day2", blocks: 1 }]) assert.equal(empty.createSession(o).error, "no-questions", JSON.stringify(o));
  assert.equal(empty.listSessions().length, 0, "never an empty test");
  assert.deepEqual(empty.examConfig("step3").days.map((d) => d.count), [0, 0]);
  const e = empty.readiness("step3");
  assert.deepEqual([e.n, e.firstAttemptAccuracy, e.interval, e.blueprintCoverage, e.enoughData], [0, null, null, null, false]);
  const st = empty.stats({ step: "step3" });
  assert.deepEqual([st.total, st.firstAttempt.n, st.bySystem.filter((x) => x.total).length, st.weakest.length], [0, 0, 0, 0]);
  assert.equal(empty.setPlan({ step: "step3", examDate: "2027-03-01" }).ok, true);
  const ps = empty.planStatus();
  assert.deepEqual([ps.step, ps.unseen, ps.nextAction.type, ps.nextAction.count], ["step3", 0, "done", 0]);
  assert.equal(empty.resetHistory({ step: "step3" }).cleared, 0);
});
test("a new exam can be added by data alone (manifest.steps)", async () => {
  const steps = [{ id: "step1", label: "Step 1", page: "step-1/" }, { id: "step3", label: "ignored: built-in label wins", page: "../../evil/" }, { id: "comlex1", label: "COMLEX Level 1", page: "comlex-1/" }, { id: "Bad Id", label: "x" }, null];
  const fetchJson = step3Fetch({ steps });
  const withNew = async (url) => { const v = await fetchJson(url); if (url === "data/s3-a.json") v.slice(0, 4).forEach((q) => { q.step = "comlex1"; }); return v; };
  const ctx = await fresh({ fetchJson: withNew }), { store } = ctx;
  const t = store.taxonomy().steps;
  assert.deepEqual(t.map((x) => [x.id, x.label, x.count, x.page]), [["step1", "Step 1", 20, "step-1/"], ["step2ck", "Step 2 CK", 10, null], ["step3", "Step 3", 11, null], ["comlex1", "COMLEX Level 1", 4, "comlex-1/"]]);
  assert.equal(store.counts({ step: "comlex1" }).total, 4);
  const s = store.createSession({ step: "comlex1", count: 3 });
  assert.equal(s.ok, true); assert.equal(s.session.step, "comlex1");
  assert.equal(store.createSession({ step: "comlex1", mode: "exam" }).error, "no-exam-config");
  assert.equal(store.readiness("comlex1").blueprintCoverage, null);
  assert.deepEqual(store.validateQuestion(makeQ(996, "comlex1", "cardio")), [], "the instance knows the manifest's exams");
  assert.equal(TBQ.validateQuestion(makeQ(996, "comlex1", "cardio")).length, 1, "an instance without that manifest does not");
  assert.equal(store.setPlan({ step: "comlex1" }).ok, true);
  assert.equal((await reopen({ ...ctx, storage: ctx.storage })).store.counts({ step: "step1" }).total, 20);
  assert.equal(store.counts({ step: "nope" }).total, store.counts().total, "an unknown step is no filter, as before");
});
test("subscribe, deleteSession, notes, module shape", async () => {
  const { store } = await fresh();
  const seen = [], off = store.subscribe((e) => seen.push(e.type));
  store.subscribe(() => { throw new Error("a broken listener must not break saving"); });
  const s = store.createSession({ count: 2, mode: "timed" }).session;
  assert.equal(store.setNote(s.id, s.qids[0], "  first note  ").ok, true);
  assert.deepEqual(store.notes(), [{ qid: s.qids[0], note: "  first note  ", flag: false }]);
  store.setNote(null, s.qids[0], "");
  assert.deepEqual(store.notes(), []);
  store.setSettings({ theme: "light" });
  assert.ok(seen.includes("session") && seen.includes("history") && seen.includes("settings"));
  off(); const n = seen.length; store.setSettings({ theme: "dark" }); assert.equal(seen.length, n);
  assert.equal(store.deleteSession(s.id).ok, true);
  assert.equal(store.getSession(s.id), null); assert.equal(store.listSessions().length, 0);
  assert.equal(store.deleteSession(s.id).error, "not-found");
  // returned objects are copies
  const a = store.createSession({ count: 2 }).session; a.qids.length = 0; a.items.x = 1;
  assert.equal(store.getSession(a.id).qids.length, 2);
  const set = store.getSettings(); set.theme = "neon"; assert.notEqual(store.getSettings().theme, "neon");
  assert.equal(typeof TBQ.create, "function"); assert.equal(typeof TBQ.loadBank, "function", "the export is itself a default instance");
  assert.equal(store.PREFIX, "tbq.v1.");
  assert.equal(TBQ.util.isoWeek(new Date(2026, 11, 31).getTime()), "2026-W53"); assert.equal(TBQ.util.isoWeek(new Date(2027, 0, 4).getTime()), "2027-W01");
});
test("store.js is a dependency-free classic script that attaches window.TBQ.store", async () => {
  const src = readFileSync(join(HERE, "..", "IMG", "practice", "js", "store.js"), "utf8");
  assert.ok(!/^\s*(import|export)\s/m.test(src), "must not be an ES module");
  assert.ok(!/\bdocument\./.test(src), "no DOM access");
  assert.ok(!/\?\.|\?\?/.test(src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/"(?:[^"\\]|\\.)*"/g, '""')), "ES2018: no optional chaining / nullish coalescing");
  // run it the way a browser would: no module, a window whose localStorage throws (private mode)
  const win = { get localStorage() { throw new Error("SecurityError"); } };
  new Function("window", "self", "module", src)(win, undefined, undefined);
  assert.equal(typeof win.TBQ.store.createSession, "function");
  assert.deepEqual(win.TBQ.store.storageInfo().kind, "memory");
  assert.equal(win.TBQ.store.storageInfo().persistent, false);
  const ls = memStorage(), win2 = { localStorage: ls, TBQ: { other: 1 } };
  new Function("window", "self", "module", src)(win2, undefined, undefined);
  assert.equal(win2.TBQ.other, 1); assert.equal(win2.TBQ.store.storageInfo().kind, "localStorage");
  win2.TBQ.store.setSettings({ theme: "dark" });
  assert.equal(JSON.parse(ls.getItem("tbq.v1.settings")).theme, "dark");
  assert.ok([...ls.map.keys()].every((k) => k.startsWith("tbq.v1.")));
});
test("shipped data: manifest exam config and blueprint, labs table, real bank end to end", async () => {
  const m = JSON.parse(readFileSync(join(DATA, "manifest.json"), "utf8"));
  assert.equal(m.version, 1); assert.ok(Array.isArray(m.files));
  // Step 3: two days, multiple-choice only, no blueprint weights
  const e3 = m.exam.step3;
  assert.deepEqual({ blockSize: e3.blockSize, blockSeconds: e3.blockSeconds }, { blockSize: 20, blockSeconds: 1800 });
  assert.deepEqual(e3.days.map((d) => [d.id, d.blocks, d.tag, d.items]), [["day1", 12, "step3-fip", 232], ["day2", 9, "step3-acm", 180]]);
  assert.match(e3.note, /confirm at usmle\.org/i); assert.match(e3.excludes, /CCS/); assert.match(e3.excludes, /not included/);
  assert.equal(m.blueprint.step3, undefined, "no blueprint weights for Step 3 unless they are certain");
  assert.deepEqual(m.steps.map((x) => [x.id, x.page]), [["step1", "step-1/"], ["step2ck", "step-2-ck/"], ["step3", "step-3/"]]);
  // the static exam pages state the same layout as the manifest, link into the app on their exam, and say what is missing
  const PRACTICE = join(DATA, "..");
  for (const x of m.steps) {
    const f = join(PRACTICE, x.page, "index.html");
    assert.ok(existsSync(f), x.page + "index.html is missing");
    const html = readFileSync(f, "utf8"), e = m.exam[x.id];
    for (const n of e.days ? e.days.map((d) => d.blocks) : [e.blocks]) assert.ok(html.includes(`>${n} blocks<`) || html.includes(`<dd>${n}<`), `${x.page}: block count ${n} not shown`);
    assert.ok(html.includes(`${e.blockSeconds / 60} minutes`) && html.includes(`${e.breakSeconds / 60} minutes`), x.page + ": block or break time differs from the manifest");
    assert.ok(html.includes(`#/start/${x.id}"`) && html.includes(`#/build?step=${x.id}"`) && html.includes(`#/build?step=${x.id}&amp;mode=exam"`), x.page + ": app links");
    assert.match(html, /usmle\.org/); assert.match(html, /not affiliated with or endorsed by the USMLE program/i);
    assert.ok(!/\b\d+ questions? (in|are|right)\b/.test(html.replace(/<script[\s\S]*?<\/script>/g, "")), x.page + ": question counts must not be hard-coded");
    if (x.id === "step3") assert.match(html, /CCS cases are not included/);
  }
  for (const [step, blocks] of [["step1", 14], ["step2ck", 16]]) {
    const e = m.exam[step];
    assert.deepEqual({ blocks: e.blocks, blockSize: e.blockSize, blockSeconds: e.blockSeconds, breakSeconds: e.breakSeconds }, { blocks, blockSize: 20, blockSeconds: 1800, breakSeconds: 3300 });
    // the format is stated plainly, citing usmle.org with the date it was checked (no "could not confirm" wording)
    assert.match(e.note, /usmle\.org/i); assert.match(e.note, /checked December 5, 2026/); assert.doesNotMatch(e.note, /could not|reported/i);
    const bp = m.blueprint[step], ids = new Set(TBQ.taxonomy().systems.map((s) => s.id));
    assert.equal(bp.approximate, true); assert.match(bp.source, /^https:\/\/www\.usmle\.org\//);
    const used = bp.areas.flatMap((a) => a.systems);
    assert.ok(used.every((s) => ids.has(s)), used.join()); assert.equal(new Set(used).size, used.length, "a system belongs to one area");
    assert.ok(bp.areas.every((a) => a.min > 0 && a.max > a.min && a.label));
  }
  const labs = JSON.parse(readFileSync(join(DATA, "labs.json"), "utf8"));
  assert.match(labs.note, /vary by laboratory/i);
  const rows = labs.groups.flatMap((g) => g.rows);
  assert.ok(rows.length >= 60 && rows.length <= 95, String(rows.length));
  assert.ok(rows.every((r) => r.name && r.us && r.si && Object.keys(r).length === 3));
  assert.deepEqual(labs.groups.map((g) => g.id), ["serum", "hematology", "coagulation", "abg", "endocrine", "urine", "csf", "other"]);
  assert.ok(!/<[a-z/][^>]*>/i.test(JSON.stringify(labs)));
  // the real bank through the real loader (tolerant: other authors may still be adding files)
  const store = TBQ.create({ storage: memStorage(), now: clock().now, fetchJson: async (url) => JSON.parse(readFileSync(join(DATA, "..", url), "utf8")) });
  const bank = await store.loadBank();
  assert.equal(bank.manifest.version, 1);
  const listed = m.files.filter((f) => existsSync(join(DATA, f.file)));
  if (!listed.length) return;
  assert.ok(bank.questions.length > 0);
  // Step 3 on the real bank: works with or without question files (writers may still be adding them)
  assert.equal(store.taxonomy().steps.find((x) => x.id === "step3").label, "Step 3");
  assert.equal(store.readiness("step3").blueprintCoverage, null);
  const have3 = store.counts({ step: "step3" }).total;
  for (const d of e3.days) {
    const s3 = store.createSession({ step: "step3", mode: "exam", day: d.id, blocks: 1 });
    if (!have3) { assert.equal(s3.error, "no-questions"); continue; }
    assert.equal(s3.ok, true, JSON.stringify(s3));
    assert.equal(s3.session.qids.length, Math.min(20, have3));
    assert.equal(s3.session.exam.day.id, d.id);
    assert.equal(s3.session.exam.breakTotalMs, Math.round((d.id === "day2" ? 2700000 : 3300000) / d.blocks));
    assert.ok(s3.session.qids.every((id) => store.getQuestion(id).step === "step3"));
    store.deleteSession(s3.session.id);
  }
  // a full Day 1 form stops at the published 232 items, spread 4 x 20 + 8 x 19, every block a full 30 minutes
  const d1 = e3.days.find((d) => d.id === "day1");
  if (d1 && d1.items && store.counts({ step: "step3", tags: [d1.tag] }).total >= d1.items) {
    const f1 = store.createSession({ step: "step3", mode: "exam", day: "day1" }).session;
    assert.equal(f1.qids.length, d1.items);
    assert.ok(f1.qids.every((id) => store.getQuestion(id).tags.includes(d1.tag)));
    assert.deepEqual(f1.exam.blocks.map((b) => b.end - b.start), [20, 20, 20, 20, 19, 19, 19, 19, 19, 19, 19, 19]);
    assert.ok(f1.exam.blocks.every((b) => b.limitMs === 1800000));
    store.deleteSession(f1.id);
  }
  for (const step of ["step1", "step2ck"]) {
    const have = store.counts({ step }).total;
    if (!have) continue;
    const s = store.createSession({ step, mode: "exam", blocks: 1 });
    assert.equal(s.ok, true, JSON.stringify(s));
    assert.equal(s.session.qids.length, Math.min(20, have));
    assert.equal(s.session.exam.blocks[0].limitMs, Math.round(1800000 * s.session.qids.length / 20));
    assert.equal(s.session.exam.breakTotalMs, Math.round(3300000 / m.exam[step].blocks));
    const r = store.readiness(step);
    assert.ok(r.blueprintCoverage.areas.length >= 10);
  }
  const first = listed[0], f = store.createSession({ fileId: first.file, mode: "tutor" });
  assert.equal(f.ok, true); assert.equal(f.session.qids.length, bank.questions.filter((q) => f.session.qids.includes(q.id)).length);
});

// ---------- timer as its own choice; listQuestions; high-yield and memory-aid validation ----------
test("timer is independent of when explanations show: tutor + timer, end-of-test without a timer", async () => {
  const ctx = await fresh();
  const { store, clock: c } = ctx;
  store.setSettings({ secondsPerQuestion: 60, timeMultiplier: 1.25 });
  // tutor with a clock
  const t = store.createSession({ step: "step1", count: 4, mode: "tutor", timer: true });
  assert.equal(t.ok, true);
  assert.equal(t.session.timed, true); assert.equal(t.session.opts.timer, true);
  assert.equal(t.session.timer.limitMs, 4 * 60 * 1.25 * 1000);
  assert.equal(t.session.label, "Tutor, timed · 4 questions");
  const q0 = store.getQuestion(t.session.qids[0]);
  assert.equal(store.recordAnswer(t.session.id, q0.id, { selected: q0.answer, elapsedMs: 41000 }).ok, true);
  assert.equal(store.submitQuestion(t.session.id, q0.id).correct, true, "a timed tutor test still shows the answer after each question");
  assert.equal(store.tick(t.session.id, { remainingMs: 200000, elapsedMs: 41000 }).ok, true);
  // end-of-test without a clock
  const u = store.createSession({ step: "step1", count: 3, mode: "timed", timer: false });
  assert.equal(u.session.timed, false); assert.equal(u.session.timer.limitMs, null); assert.equal(u.session.timer.remainingMs, null);
  assert.equal(u.session.label, "Untimed, answers at the end · 3 questions");
  assert.equal(store.submitQuestion(u.session.id, u.session.qids[0]).error, "not-tutor", "answers stay hidden until the end");
  const u0 = store.getQuestion(u.session.qids[0]);
  assert.equal(store.recordAnswer(u.session.id, u0.id, { selected: wrongChoice(u0), elapsedMs: 77000 }).ok, true);
  assert.equal(store.tick(u.session.id, { remainingMs: 5, elapsedMs: 80000 }).ok, true);
  // both survive a reload
  const again = await reopen(ctx);
  const t2 = again.store.getSession(t.session.id), u2 = again.store.getSession(u.session.id);
  assert.equal(t2.timed, true); assert.equal(t2.timer.remainingMs, 200000); assert.equal(t2.items[q0.id].submitted, true);
  assert.equal(u2.timed, false); assert.equal(u2.timer.limitMs, null); assert.equal(u2.timer.remainingMs, null, "no countdown is invented for an untimed test");
  assert.equal(u2.timer.elapsedMs, 80000); assert.equal(u2.items[u0.id].selected, wrongChoice(u0));
  const ls = again.store.listSessions();
  assert.equal(ls.find((x) => x.id === t.session.id).timed, true); assert.equal(ls.find((x) => x.id === u.session.id).timed, false);
  // time per question is recorded for analytics, and whether a clock ran is kept on each attempt
  c.addMs(1000);
  const fu = again.store.finishSession(u.session.id), ft = again.store.finishSession(t.session.id);
  assert.equal(fu.results.timed, false); assert.equal(ft.results.timed, true);
  assert.equal(fu.results.items[0].ms, 77000);
  const hu = again.store.getHistory(u0.id), ht = again.store.getHistory(q0.id);
  assert.equal(hu.attempts[0].ms, 77000); assert.equal(hu.attempts[0].timed, false); assert.equal(hu.first.timed, false);
  assert.equal(ht.attempts[0].ms, 41000); assert.equal(ht.attempts[0].timed, true); assert.equal(ht.attempts[0].mode, "tutor");
  assert.equal(again.store.getResults(t.session.id).timed, true);
  // readiness counts "under a clock" by the timer, not by the mode
  const r = again.store.readiness("step1");
  assert.equal(r.n, 2); assert.equal(r.timedShare, 0.5);
  // the exam simulation is always timed
  const ex = again.store.createSession({ step: "step1", mode: "exam", blocks: 1, timer: false });
  assert.equal(ex.session.timed, true); assert.ok(ex.session.timer.limitMs > 0);
  // defaults: tutor untimed, timed with a clock
  assert.equal(again.store.createSession({ count: 2 }).session.timed, false);
  assert.equal(again.store.createSession({ count: 2, mode: "timed" }).session.timed, true);
  assert.equal(again.store.createSession({ count: 2, mode: "tutor", timer: "yes" }).session.timed, false, "a non-boolean timer falls back to the default");
  assert.equal(again.store.modeLabel("exam", false), "Exam simulation");
  assert.equal(again.store.modeLabel("timed"), "Timed"); assert.equal(again.store.modeLabel("tutor"), "Tutor");
});
test("sessions, history and backups from before the timer choice stay readable", async () => {
  const ctx = await fresh();
  const { store, storage } = ctx;
  const a = store.createSession({ count: 3, mode: "timed" }).session, b = store.createSession({ count: 2, mode: "tutor" }).session;
  const done = run(store, { count: 2, mode: "timed" }, () => true);
  // strip the new fields, as an older build would have saved them
  for (const id of [a.id, b.id, done.session.id]) {
    const raw = JSON.parse(storage.map.get("tbq.v1.session." + id)); delete raw.timed; delete raw.opts.timer; if (raw.result) delete raw.result.timed;
    storage.map.set("tbq.v1.session." + id, JSON.stringify(raw)); storage.map.delete("tbq.v1.session." + id + ".bak");
  }
  const idx = JSON.parse(storage.map.get("tbq.v1.sessions")); idx.list.forEach((e) => { delete e.timed; }); storage.map.set("tbq.v1.sessions", JSON.stringify(idx));
  const h = JSON.parse(storage.map.get("tbq.v1.history"));
  for (const id of Object.keys(h.q)) { h.q[id].attempts.forEach((x) => { delete x.timed; }); delete h.q[id].first.timed; }
  storage.map.set("tbq.v1.history", JSON.stringify(h));
  const old = await reopen(ctx);
  assert.equal(old.store.getSession(a.id).timed, true); assert.equal(old.store.getSession(b.id).timed, false);
  assert.equal(old.store.getResults(done.session.id).timed, true);
  const ls = old.store.listSessions();
  assert.equal(ls.find((x) => x.id === a.id).timed, true); assert.equal(ls.find((x) => x.id === b.id).timed, false);
  const qid = done.session.qids[0];
  assert.equal(old.store.getHistory(qid).attempts[0].timed, true, "an old timed-mode attempt counts as timed");
  assert.equal(old.store.readiness("step1").timedShare != null || old.store.readiness("step2ck").timedShare != null, true);
  // an old resumable tutor session still resumes and submits
  const q = old.store.getQuestion(b.qids[0]);
  assert.equal(old.store.recordAnswer(b.id, q.id, { selected: q.answer }).ok, true);
  assert.equal(old.store.submitQuestion(b.id, q.id).ok, true);
  // a backup made by the older build imports and keeps working
  const bak = old.store.exportAll();
  for (const s of bak.data.sessions) { delete s.timed; if (s.opts) delete s.opts.timer; }
  const other = await fresh();
  assert.equal(other.store.importAll(bak).ok, true);
  assert.equal(other.store.getSession(a.id).timed, true); assert.equal(other.store.getSession(b.id).timed, false);
  assert.equal(other.store.getHistory(qid).first.timed, true);
});
test("pool missed = ever answered wrong, including questions later answered right", async () => {
  const { store, clock: c } = await fresh();
  const one = run(store, { systems: ["cardio"], count: 4, order: "bank", mode: "timed" }, (q, i) => i >= 2);   // 1st, 2nd wrong; 3rd, 4th right
  const ids = one.session.qids;
  assert.deepEqual(store.counts({ systems: ["cardio"] }).missed, 2);
  c.addMs(60000);
  run(store, { qids: [ids[0]], mode: "timed" }, () => true);        // corrected: no longer "incorrect", still "missed"
  c.addMs(60000);
  run(store, { qids: [ids[3]], mode: "timed" }, () => false);       // right first, wrong later: now both
  c.addMs(60000);
  run(store, { qids: [ids[3]], mode: "timed" }, () => true);        // and right again: missed only
  const k = store.counts({ systems: ["cardio"] });
  assert.equal(k.incorrect, 1, "only the 2nd is wrong on the last try");
  assert.equal(k.missed, 3, "1st (corrected), 2nd and 4th (wrong on a repeat) were wrong at some point");
  assert.ok(k.missed >= k.incorrect);
  assert.deepEqual(store.listQuestions({ systems: ["cardio"] }, { pool: "missed" }).sort(), [ids[0], ids[1], ids[3]].sort());
  assert.deepEqual(store.listQuestions({ systems: ["cardio"] }, { pool: "incorrect" }), [ids[1]]);
  const s = store.createSession({ pool: "missed", count: 50, mode: "tutor" });
  assert.deepEqual(s.session.qids.slice().sort(), [ids[0], ids[1], ids[3]].sort());
  assert.equal(s.session.opts.pool, "missed");
  assert.equal(store.label("pool", "missed"), "Ever answered wrong");
  assert.equal(store.label("pool", "incorrect"), "Wrong on my last try");
  assert.ok(store.taxonomy().pools.some((p) => p.id === "missed"));
  // the attempt list is capped at 8, but a wrong first attempt is never forgotten
  const q0 = ids[0];
  for (let i = 0; i < 9; i++) { c.addMs(60000); run(store, { qids: [q0], mode: "timed" }, () => true); }
  assert.equal(store.getHistory(q0).attempts.every((a) => a.correct), true);
  assert.ok(store.listQuestions({}, { pool: "missed" }).includes(q0));
  // survives a backup round trip
  const ctx2 = await fresh();
  assert.equal(ctx2.store.importAll(store.exportAll()).ok, true);
  assert.equal(ctx2.store.counts({ systems: ["cardio"] }).missed, 3);
});
test("weakestFilter: weakest systems / subjects as an any-of filter; plain message without enough history", async () => {
  const { store } = await fresh();
  let w = store.weakestFilter("step1");
  assert.equal(w.enough, false); assert.equal(w.filter, null); assert.equal(w.best, null); assert.equal(w.minN, 8);
  assert.match(w.message, /^Answer at least 8 questions in an area to find your weakest\./);
  run(store, { systems: ["gi"], count: 5, mode: "timed" }, () => false);
  w = store.weakestFilter(null);
  assert.equal(w.enough, false);
  assert.deepEqual([w.best.kind, w.best.id, w.best.n], ["system", "gi", 5], "a tie (gi and medicine, 5 each) goes to the system");
  assert.match(w.message, /most-answered area is Gastrointestinal, with 5\.$/);
  // cardio 8 answered, 2 right; renal 6 answered all right; resp 6 answered, 3 right
  let i = 0, j = 0;
  run(store, { systems: ["cardio"], count: 8, mode: "timed" }, () => i++ < 2);
  run(store, { systems: ["renal"], count: 6, mode: "timed" }, () => true);
  run(store, { systems: ["resp"], count: 6, mode: "timed" }, () => j++ < 3);
  w = store.weakestFilter("step1", { minN: 6, areas: 2, kinds: ["system"] });
  assert.equal(w.enough, true);
  assert.deepEqual(w.areas.map((a) => a.id), ["cardio", "resp"], "same order as stats().weakest");
  assert.deepEqual(w.areas.map((a) => a.id), store.stats({ step: "step1" }, { minN: 6 }).weakest.filter((x) => x.kind === "system").slice(0, 2).map((x) => x.id));
  assert.deepEqual(w.filter, { step: "step1", areas: ["system:cardio", "system:resp"] });
  assert.equal(w.count, 14); assert.equal(store.counts(w.filter).total, 14);
  assert.equal(w.label, "Weakest areas: Cardiovascular and Respiratory");
  // any-of across kinds: a system OR a discipline
  assert.equal(store.counts({ areas: ["system:gi", "discipline:pathology"] }).total, 25);
  assert.equal(store.counts({ areas: ["subject:pathology"] }).total, 20, "subject: is an alias of discipline:");
  assert.equal(store.counts({ areas: ["bogus"] }).total, 30, "an unreadable area key is ignored");
  // default: both kinds, 3 areas, minN 8 -> pathology (20 answered) and cardio (8)
  const d = store.weakestFilter("step1");
  assert.ok(d.enough && d.areas.every((a) => a.n >= 8));
  assert.deepEqual(d.areas.map((a) => a.kind + ":" + a.id).sort(), ["discipline:pathology", "system:cardio"]);
  // a session from it stays in those areas and prefers never-answered and missed questions over right ones
  const s = store.createSession(Object.assign({ count: 6, mode: "tutor", prefer: w.prefer, seed: 4 }, w.filter));
  assert.equal(s.ok, true);
  assert.ok(s.session.qids.every((id) => ["cardio", "resp"].includes(store.getQuestion(id).system)));
  assert.equal(s.session.opts.prefer, "missed");
  assert.deepEqual(s.session.opts.areas, ["system:cardio", "system:resp"]);
  const st = (id) => store.questionStatus(id).status;
  assert.ok(s.session.qids.every((id) => st(id) !== "correct"), "6 places, 9 missed (6 cardio + 3 resp): no question answered right is taken");
  const all = store.createSession(Object.assign({ count: 14, mode: "tutor", prefer: "missed" }, w.filter));
  assert.equal(all.session.qids.length, 14);
  // with unseen questions in the area: alternates unseen and missed
  const ctx2 = await fresh(), s2 = ctx2.store;
  let k = 0;
  run(s2, { systems: ["cardio"], count: 4, order: "bank", mode: "timed" }, () => k++ < 1);   // 1 right, 3 wrong, 4 unseen
  const mix = s2.createSession({ systems: ["cardio"], count: 4, prefer: "missed", seed: 9 });
  const kinds = mix.session.qids.map((id) => s2.questionStatus(id).status).sort();
  assert.deepEqual(kinds, ["incorrect", "incorrect", "unused", "unused"]);
  const plain = s2.createSession({ systems: ["cardio"], count: 4, seed: 9 });
  assert.ok(plain.session.qids.every((id) => s2.questionStatus(id).status === "unused"), "without prefer, never-answered questions come first");
});
test("exam simulation honours system and subject filters: 30-minute style blocks of the filtered questions, breaks scaled", async () => {
  const { store } = await fresh();
  const sys = store.createSession({ step: "step1", systems: ["cardio"], mode: "exam", blocks: 3 });
  assert.equal(sys.ok, true);
  assert.equal(sys.session.qids.length, 8); assert.equal(sys.shortfall, 7);
  assert.ok(sys.session.qids.every((id) => store.getQuestion(id).system === "cardio"));
  assert.deepEqual(sys.session.exam.blocks.map((b) => [b.start, b.end, b.limitMs]), [[0, 5, 600000], [5, 8, 360000]]);
  assert.equal(sys.session.exam.breakTotalMs, 200000, "2 of 3 blocks: two thirds of the break pool");
  store.deleteSession(sys.session.id);
  const sub = store.createSession({ step: "step2ck", disciplines: ["medicine"], mode: "exam" });
  assert.equal(sub.error, "no-exam-config", "no layout for step2ck in the fixture manifest");
  const sub1 = store.createSession({ step: "step1", disciplines: ["pathology"], mode: "exam", blocks: 2, seed: 3 });
  assert.equal(sub1.session.qids.length, 10);
  assert.ok(sub1.session.qids.every((id) => store.getQuestion(id).discipline === "pathology"));
  const weak = store.createSession({ step: "step1", areas: ["system:resp", "system:renal"], mode: "exam" });
  assert.equal(weak.session.qids.length, 12);
  assert.ok(weak.session.qids.every((id) => ["resp", "renal"].includes(store.getQuestion(id).system)));
  assert.equal(weak.session.exam.blocks.length, 3);
});
test("listQuestions: filter + pool, most recent first", async () => {
  const { store, clock: c } = await fresh();
  assert.deepEqual(store.listQuestions({ systems: ["gi"] }), fixtureBank().filter((q) => q.system === "gi").map((q) => q.id));
  assert.deepEqual(store.listQuestions({ systems: ["gi"] }, { pool: "incorrect" }), []);
  const one = run(store, { systems: ["cardio"], count: 4, order: "bank", mode: "timed" }, (q, i) => i % 2 === 1);   // 2nd and 4th right
  c.addMs(60000);
  const two = run(store, { qids: [one.session.qids[1]], mode: "timed" }, () => false);                             // 2nd now wrong
  const missed = store.listQuestions({ systems: ["cardio"] }, { pool: "incorrect", sort: "recent" });
  assert.deepEqual(missed.slice().sort(), [one.session.qids[0], one.session.qids[1], one.session.qids[2]].sort());
  assert.equal(missed[0], two.session.qids[0], "the most recently answered comes first");
  assert.deepEqual(store.listQuestions({ systems: ["cardio"] }, { pool: "correct" }), [one.session.qids[3]]);
  assert.deepEqual(store.listQuestions({ disciplines: ["medicine"], step: "step1" }), []);
  // "Try these again" = a new test from exactly those ids, with the learner's mode and timer
  const again = store.createSession({ qids: missed, mode: "timed", timer: false, label: "Cardiovascular · try again" });
  assert.deepEqual(again.session.qids, missed); assert.equal(again.session.timed, false); assert.equal(again.session.mode, "timed");
});
function officialProblems(list) {
  const script = `import { validateQuestion } from ${JSON.stringify(pathToFileURL(join(HERE, "check-qbank.mjs")).href)};
    let s = ""; for await (const c of process.stdin) s += c;
    console.log(JSON.stringify(JSON.parse(s).map((q) => { const m = []; validateQuestion(q, "t", (x) => m.push(x)); return m; })));`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], { input: JSON.stringify(list), encoding: "utf8", maxBuffer: 1 << 28 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
test("high-yield points and memory aids: the store validator agrees with tests/check-qbank.mjs", async () => {
  const base = makeQ(980, "step1", "cardio");
  const hy = ["Wide pulse pressure with a diastolic murmur points to aortic regurgitation.", "Bounding pulses and head bobbing are classic signs of it.", "Afterload reduction helps; the definitive fix is valve replacement."];
  const ex = (extra) => ({ ...base, explanation: { ...base.explanation, ...extra } });
  const acr = { type: "acronym", source: "classic", text: "MUDPILES", meaning: ["Methanol", "Uremia", "Diabetic ketoacidosis", "Propylene glycol", "Iron or isoniazid", "Lactic acidosis", "Ethylene glycol", "Salicylates"] };
  const img = { type: "image", source: "original", text: "A leaky bucket", meaning: "Blood falls back into the ventricle in diastole, like water from a leaking bucket.", note: "Pair it with the wide pulse pressure." };
  const variants = [
    ex({ highYield: hy }), ex({ highYield: hy, mnemonic: acr }), ex({ highYield: hy, mnemonic: img }), ex({ mnemonic: { ...img, type: "phrase" } }),
    ex({ highYield: hy.slice(0, 2) }), ex({ highYield: hy.concat(hy.slice(0, 1)) }), ex({ highYield: [hy[0], hy[1], "too short"] }), ex({ highYield: "one string" }),
    ex({ highYield: [hy[0], hy[1], "x".repeat(241)] }), ex({ highYield: hy.concat(["a".repeat(20), "b".repeat(20), "c".repeat(20), "d".repeat(20)]) }),
    ex({ mnemonic: "MUDPILES" }), ex({ mnemonic: { ...acr, type: "rhyme" } }), ex({ mnemonic: { ...acr, source: "web" } }), ex({ mnemonic: { ...acr, text: "M" } }),
    ex({ mnemonic: { ...acr, text: "MUDPILEZ" } }), ex({ mnemonic: { ...acr, meaning: "Methanol and friends" } }), ex({ mnemonic: { ...acr, meaning: ["Methanol"] } }),
    ex({ mnemonic: { ...img, meaning: "short" } }), ex({ mnemonic: { ...img, meaning: ["Blood falls back into the ventricle"] } }), ex({ mnemonic: { ...img, note: "x" } }),
    ex({ mnemonic: { ...acr, text: "M-U-D P.I.L.E.S" } }), ex({ mnemonic: { ...acr, text: "x".repeat(91) } }), ex({ mnemonic: { ...acr, meaning: acr.meaning.map((m, i) => (i ? m : "M")) } })
  ];
  const official = officialProblems(variants);
  variants.forEach((q, i) => assert.equal(TBQ.validateQuestion(q).length, official[i].length, `variant ${i}: ours ${JSON.stringify(TBQ.validateQuestion(q))} vs official ${JSON.stringify(official[i])}`));
  const valid = new Set([0, 1, 2, 3, 20]);
  official.forEach((m, i) => assert.equal(m.length === 0, valid.has(i), `variant ${i}: ${JSON.stringify(m)}`));
  // and a custom set carrying them imports, keeps them, and one bad memory aid rejects the set
  const { store } = await fresh();
  const good = { ...variants[1], id: "my-hy-001" }, bad = { ...variants[14], id: "my-hy-002" };
  const r = store.importQuestions([good]);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(store.getQuestion("my-hy-001").explanation.mnemonic.meaning, acr.meaning);
  const no = store.importQuestions([{ ...bad }]);
  assert.equal(no.ok, false); assert.match(no.errors.join(" "), /first letters/);
});

test("tutor mode: a picked but never submitted answer is not scored and stays unused (matches the End-test dialog)", async () => {
  const ctx = await fresh(), { store } = ctx;
  const before = store.counts().unused;
  const s = store.createSession({ count: 5, mode: "tutor", seed: 3 }).session, q = s.qids.map((id) => store.getQuestion(id));
  // Q1 submitted (right); Q2-Q4 picked but never submitted (one right, two wrong); Q5 untouched
  store.recordAnswer(s.id, q[0].id, { selected: q[0].answer }); assert.equal(store.submitQuestion(s.id, q[0].id).ok, true);
  store.recordAnswer(s.id, q[1].id, { selected: q[1].answer });
  store.recordAnswer(s.id, q[2].id, { selected: wrongChoice(q[2]) });
  store.recordAnswer(s.id, q[3].id, { selected: wrongChoice(q[3]) });
  assert.equal(store.listSessions().find((x) => x.id === s.id).answered, 1, "the resume card counts submitted answers only");
  const f = store.finishSession(s.id);
  assert.equal(f.ok, true);
  assert.deepEqual({ answered: f.results.answered, omitted: f.results.omitted, correct: f.results.correct, total: f.results.total }, { answered: 1, omitted: 4, correct: 1, total: 5 });
  assert.equal(f.results.items[1].selected, null, "an unsubmitted pick is shown as not answered");
  assert.equal(f.results.items[1].correct, false);
  [1, 2, 3, 4].forEach((i) => assert.equal(store.getHistory(q[i].id), null, "no history for unsubmitted questions"));
  assert.equal(store.questionStatus(q[1].id).status, "unused");
  assert.equal(store.counts().unused, before - 1, "only the submitted question left the Unused pool");
  assert.equal(store.stats().today.answered, 1, "Home counts the same one answer");
  assert.equal(store.stats().firstAttempt.n, 1, "Performance counts the same one answer");
  assert.equal(store.listSessions().find((x) => x.id === s.id).answered, 1);
  // timed (end-of-test) mode is unchanged: a selected answer is the answer
  const t = store.createSession({ count: 2, mode: "timed", seed: 5 }).session, tq = store.getQuestion(t.qids[0]);
  store.recordAnswer(t.id, tq.id, { selected: tq.answer });
  assert.equal(store.finishSession(t.id).results.answered, 1);
});
test("exam mode: answers in a closed block count at once, even if the simulation is never finished", async () => {
  const ctx = await fresh(), { store } = ctx;
  // a partial simulation is never labelled "full simulation" (the fixture's Step 1 exam has 3 blocks)
  const part = store.createSession({ step: "step1", mode: "exam", blocks: 1, label: "Step 1 full simulation" }).session;
  assert.equal(part.label, "Step 1 simulation, 1 block"); store.deleteSession(part.id);
  const whole = store.createSession({ step: "step1", mode: "exam", label: "Step 1 full simulation" }).session;
  assert.equal(whole.label, "Step 1 full simulation"); store.deleteSession(whole.id);
  const unused0 = store.counts({ step: "step1" }).unused;
  const s = store.createSession({ step: "step1", mode: "exam", count: 12, seed: 2 }).session;
  const q = (i) => store.getQuestion(s.qids[i]);
  store.recordAnswer(s.id, s.qids[0], { selected: q(0).answer, elapsedMs: 30000 });
  store.recordAnswer(s.id, s.qids[1], { selected: wrongChoice(q(1)), elapsedMs: 40000 });
  assert.equal(store.getHistory(s.qids[0]), null, "nothing is recorded while the block is still open");
  const n = store.nextBlock(s.id);
  assert.equal(n.ok, true); assert.equal(n.recorded, 2);
  // the unfinished simulation now counts everywhere
  const again = (await reopen(ctx)).store;
  assert.equal(again.getHistory(s.qids[0]).firstAttemptCorrect, true);
  assert.equal(again.getHistory(s.qids[1]).firstAttemptCorrect, false);
  assert.equal(again.counts({ step: "step1" }).unused, unused0 - 2);
  assert.equal(again.stats().today.answered, 2);
  assert.equal(again.stats().firstAttempt.n, 2);
  assert.equal(again.activeSession().id, s.id, "the simulation can still be resumed");
  // a new test from the Unused pool does not serve them again
  const other = again.createSession({ step: "step1", pool: "unused", count: 50, mode: "tutor" }).session;
  assert.equal(other.qids.includes(s.qids[0]), false); assert.equal(other.qids.includes(s.qids[1]), false);
  again.deleteSession(other.id);
  // block 2 answer, then finish: block-1 answers are not recorded twice
  again.recordAnswer(s.id, s.qids[5], { selected: q(5).answer });
  again.nextBlock(s.id);
  const f = again.finishSession(s.id);
  assert.equal(f.results.answered, 3); assert.equal(f.results.correct, 2);
  assert.equal(f.results.firstAttempt.n, 3, "the block-1 answers are still first attempts in the results");
  assert.equal(again.getHistory(s.qids[0]).n, 1);
  assert.equal(again.stats().today.answered, 3);
});

// ---------- runner ----------
export default async function runAll() {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); } catch (e) { failed++; console.error(`FAIL store: ${name}\n  ${String((e && e.stack) || e).split("\n").slice(0, 6).join("\n  ")}`); }
  }
  console.log(`store tests: ${tests.length - failed}/${tests.length} passed, ${failed} failing`);
  return failed;
}
if (process.argv[1] && process.argv[1].endsWith("qbank-store.test.mjs")) process.exit((await runAll()) ? 1 : 0);
