// Unit tests for mcat/js/store.js: lazy loading, session building (passages stay whole, form counts and times),
// custom pools, retest, spaced repetition intervals, CARS daily passage + streak, finish/scoring, export/import.
// Run: node tests/mcat-store.test.mjs      No browser, no network: in-memory storage and a fake clock.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const S = require("../mcat/js/store.js");

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, _m: m };
}
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// Fixture bank: per science section 14 passages (4-6 questions) + 20 discretes; CARS 11 passages (5-7 questions).
function q(sec, id, pid, i) {
  const answer = "ABCD"[i % 4];
  const ex = { summary: "s", correct: "c", distractors: {}, pearl: "p", highYield: ["a fact", "b fact", "c fact"], mnemonic: { type: "rule", source: "original", text: "Rule", meaning: "A rule that helps." } };
  if (sec === "cars") { ex.qtype = ["inference", "main idea", "weaken"][i % 3]; ex.traps = {}; for (const l of "ABCD") if (l !== answer) ex.traps[l] = l === "A" ? "extreme" : "out-of-scope"; }
  const subj = sec === "cars" ? "cars-humanities" : sec === "ps" ? "psychology" : i % 2 ? "biochemistry" : "physics";
  return { id, step: sec, system: subj, discipline: sec === "cars" ? "foundations" : "reasoning", topic: "Topic " + (i % 5), difficulty: (i % 3) + 1, tags: i % 7 === 0 ? ["high-yield"] : [],
    passageId: pid || undefined, lead: "Which?", choices: "ABCD".split("").map((l) => ({ id: l, text: l + " text" })), answer, explanation: ex, refs: ["r"] };
}
function bank() {
  const files = {}, man = [];
  for (const sec of ["cp", "cars", "bb", "ps"]) {
    const passages = [], questions = []; let n = 1;
    const np = sec === "cars" ? 11 : 14;
    for (let p = 1; p <= np; p++) {
      const pid = `mp-${sec}-${String(p).padStart(3, "0")}`;
      passages.push({ id: pid, section: sec, subject: "x", title: "t", paragraphs: ["a", "b", "c"], map: { mainIdea: "m", paragraphs: ["1", "2", "3"] } });
      const k = sec === "cars" ? 5 + (p % 3) : 4 + (p % 3);
      for (let j = 0; j < k; j++) { questions.push(q(sec, `mc-${sec}-${String(n).padStart(3, "0")}`, pid, n)); n++; }
    }
    if (sec !== "cars") for (let d = 0; d < 20; d++) { questions.push(q(sec, `mc-${sec}-${String(n).padStart(3, "0")}`, null, n)); n++; }
    const f = `mcat-${sec}-1.json`;
    files[f] = { passages, questions };
    man.push({ file: f, section: sec, count: questions.length });
  }
  files["manifest.json"] = { version: 1, files: man };
  return files;
}
const FILES = bank();
let fetched = [];
function makeStore(opts = {}) {
  let t = opts.t ?? Date.UTC(2026, 11, 10, 15);
  const storage = opts.storage || memStorage();
  fetched = [];
  const store = S.create({ storage, now: () => t, random: rnd, fetchJson: async (u) => { fetched.push(u); return structuredClone(FILES[u.replace(/^data\//, "")]); } });
  return { store, storage, setTime: (x) => { t = x; }, time: () => t, addDays: (d) => { t += d * 86400000; } };
}

let failed = 0, passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.error("FAIL " + name + "\n     " + (e && e.stack || e)); }
}
const units = (s) => s.sections.flatMap((x) => x.units);

await test("loads lazily, per section", async () => {
  const { store } = makeStore();
  await store.ensure(["cars"]);
  assert.deepEqual(fetched, ["data/manifest.json", "data/mcat-cars-1.json"]);
  assert.equal(store.questions().every((x) => x.step === "cars"), true);
  await store.ensure(["cars", "cp"]);
  assert.deepEqual(fetched.slice(2), ["data/mcat-cp-1.json"]);
  await store.ensure();
  assert.equal(fetched.length, 5);
  assert.deepEqual(store.bankCounts(), { cp: FILES["manifest.json"].files[0].count, cars: FILES["manifest.json"].files[1].count, bb: FILES["manifest.json"].files[2].count, ps: FILES["manifest.json"].files[3].count });
});

await test("full-length form: 4 sections in order, 10 passages + discretes (59 q, 95 min) and CARS 9 passages, passages whole", async () => {
  const { store } = makeStore();
  await store.ensure();
  const form = store.buildFullExam();
  assert.deepEqual(form.map((x) => x.sec), ["cp", "cars", "bb", "ps"]);
  for (const x of form) {
    const ps = x.units.filter((u) => u.pid), ds = x.units.filter((u) => !u.pid);
    for (const u of ps) {
      // full CARS may drop the last question of a passage to reach 53; otherwise passages are whole
      const all = store.passageQids(u.pid);
      if (x.sec === "cars") { assert.deepEqual(u.qids, all.slice(0, u.qids.length), "passage in order"); assert.ok(all.length - u.qids.length <= 1); }
      else assert.deepEqual(u.qids, all, "passage kept whole and in order");
    }
    if (x.sec === "cars") {
      assert.equal(ps.length, 9); assert.equal(ds.length, 0);
      assert.equal(x.timeSec, x.qids.length === 53 ? 90 * 60 : Math.round(x.qids.length * 90 / 53) * 60);
    } else {
      assert.equal(ps.length, 10);
      assert.equal(x.qids.length, 59, "science section reaches 59 with discretes");
      const pTotal = ps.reduce((n, u) => n + u.qids.length, 0);
      assert.equal(pTotal, 47, "smallest 10-passage total this fixture allows (the form aims at the real ~44)");
      assert.equal(ds.length, 59 - pTotal, "discretes fill up to 59 (15 with ~4.4-question passages)");
      assert.equal(x.timeSec, 95 * 60);
      assert.equal(x.shortened, false);
      // discretes are spread between passages, not all at the end
      const firstD = x.units.findIndex((u) => !u.pid), lastP = x.units.map((u) => !!u.pid).lastIndexOf(true);
      assert.ok(firstD < lastP, "discretes interleaved");
    }
    assert.equal(new Set(x.qids).size, x.qids.length, "no duplicates");
  }
});

await test("half-length: 5 passages + discretes up to ~30 questions (science), 5 passages (CARS); time at the real pace", async () => {
  const { store } = makeStore();
  await store.ensure();
  const cp = store.buildSection("cp", { half: true });
  assert.equal(cp.units.filter((u) => u.pid).length, 5);
  const nd = cp.units.filter((u) => !u.pid).length;
  assert.ok(nd >= 3 && nd <= 8, "3-8 discretes, got " + nd);
  assert.ok(cp.qids.length >= 28 && cp.qids.length <= 31, "about 30 questions, got " + cp.qids.length);
  assert.equal(cp.timeSec, Math.round(cp.qids.length * 95 / 59) * 60);
  assert.ok(cp.timeSec >= 44 * 60 && cp.timeSec <= 50 * 60, "about 47-48 min, got " + cp.timeSec / 60);
  const cars = store.buildSection("cars", { half: true });
  assert.equal(cars.units.length, 5);
  assert.ok(Math.abs(cars.timeSec / 60 - 50) <= 3, "about 50 min, got " + cars.timeSec / 60);
});

await test("5-question passages: 10 passages + 9 discretes keeps 59 questions in 95 minutes", async () => {
  const files = structuredClone(FILES);
  const d = files["mcat-bb-1.json"];
  // trim every passage to exactly 5 questions
  const keep = new Set();
  for (const p of d.passages) d.questions.filter((x) => x.passageId === p.id).slice(0, 5).forEach((x) => keep.add(x.id));
  d.questions = d.questions.filter((x) => !x.passageId || keep.has(x.id));
  d.passages = d.passages.filter((p) => d.questions.filter((x) => x.passageId === p.id).length === 5);
  d.questions = d.questions.filter((x) => !x.passageId || d.passages.some((p) => p.id === x.passageId));
  const s2 = S.create({ storage: memStorage(), random: rnd, fetchJson: async (u) => structuredClone(files[u.replace(/^data\//, "")]) });
  await s2.ensure(["bb"]);
  const f = s2.buildSection("bb");
  assert.equal(f.units.filter((u) => u.pid).length, 10);
  assert.equal(f.qids.length, 59); assert.equal(f.timeSec, 95 * 60); assert.equal(f.shortened, false);
});

await test("short bank: shortened form with scaled time", async () => {
  const { store } = makeStore();
  await store.ensure(["cars"]);
  const files = structuredClone(FILES);
  const s2 = S.create({ storage: memStorage(), random: rnd, fetchJson: async (u) => {
    const d = structuredClone(files[u.replace(/^data\//, "")]);
    if (u.includes("cars-1")) { d.passages = d.passages.slice(0, 4); d.questions = d.questions.filter((x) => d.passages.some((p) => p.id === x.passageId)); }
    return d;
  } });
  await s2.ensure(["cars"]);
  const f = s2.buildSection("cars");
  assert.equal(f.units.length, 4);
  assert.equal(f.shortened, true);
  assert.equal(f.timeSec, Math.round(f.qids.length * 90 / 53) * 60);
});

await test("forms prefer unseen passages", async () => {
  const { store } = makeStore();
  await store.ensure(["cars"]);
  const all = store.passages("cars").map((p) => p.id);
  // answer one question in 9 of the 11 passages
  all.slice(0, 9).forEach((pid) => store.recordAnswer(store.passageQids(pid)[0], "A", 1000));
  const f = store.buildSection("cars");
  const used = f.units.map((u) => u.pid);
  assert.ok(used.includes(all[9]) && used.includes(all[10]), "both unseen passages used");
});

await test("custom: filters, pools, passages stay whole with only matching questions, size by questions or passages", async () => {
  const { store } = makeStore();
  await store.ensure();
  const b = store.buildCustom({ secs: ["cp"], difficulty: [3], size: 12 });
  assert.ok(b.qids.length >= 12 && b.qids.length <= 12 + 6);
  for (const id of b.qids) { const x = store.getQuestion(id); assert.equal(x.step, "cp"); assert.equal(x.difficulty, 3); }
  for (const u of b.units.filter((u) => u.pid)) {
    const order = store.passageQids(u.pid);
    assert.deepEqual(u.qids, order.filter((id) => u.qids.includes(id)), "matching questions in passage order");
    assert.ok(u.qids.every((id) => store.getQuestion(id).difficulty === 3));
  }
  const bp = store.buildCustom({ secs: ["cars"], size: 2, sizeBy: "passages" });
  assert.equal(bp.units.length, 2); assert.ok(bp.units.every((u) => u.pid));
  assert.equal(bp.timeSec, bp.qids.length * 102);
  // pools
  const wrongId = "mc-bb-001", rightId = "mc-bb-002";
  store.recordAnswer(wrongId, store.getQuestion(wrongId).answer === "A" ? "B" : "A", 5000);
  store.recordAnswer(rightId, store.getQuestion(rightId).answer, 5000);
  store.setQuestionFlag("mc-ps-003", true);
  assert.deepEqual(store.buildCustom({ pool: "incorrect", size: 100 }).qids, [wrongId]);
  assert.deepEqual(store.buildCustom({ pool: "flagged", size: 100 }).qids, ["mc-ps-003"]);
  assert.ok(!store.buildCustom({ pool: "unused", size: 1000 }).qids.includes(wrongId));
  const hy = store.buildCustom({ pool: "highyield", size: 1000 }).qids.map(store.getQuestion);
  assert.ok(hy.length && hy.every((x) => x.tags.includes("high-yield") || (x.difficulty >= 2 && ["biochemistry", "biology", "general-chemistry", "psychology"].includes(x.system))));
  assert.equal(store.buildCustom({ secs: ["cp"], subjects: ["sociology"] }).qids.length, 0);
});

await test("sessions: create, end sections with breaks (full exam), finish records answers once and scores", async () => {
  const { store } = makeStore();
  await store.ensure();
  const r = store.createSession({ mode: "full", title: "Full", timed: true, sections: store.buildFullExam() });
  assert.ok(r.ok);
  const s = r.session;
  assert.equal(store.activeId(), s.id);
  assert.equal(s.sections[0].remainingMs, 95 * 60000);
  const q1 = s.sections[0].qids[0], q2 = s.sections[0].qids[1];
  s.answers[q1] = { sel: store.getQuestion(q1).answer, ms: 30000 };
  s.answers[q2] = { sel: store.getQuestion(q2).answer === "A" ? "B" : "A", ms: 20000, flag: 1 };
  assert.equal(store.endSection(s, "user"), "break"); assert.equal(s.breakMs, 10 * 60000);
  assert.equal(store.endSection(s, "time"), "break"); assert.equal(s.breakMs, 30 * 60000);
  assert.equal(s.sections[1].endReason, "time");
  assert.equal(store.endSection(s, "user"), "break"); assert.equal(s.breakMs, 10 * 60000);
  assert.equal(store.endSection(s, "user"), "finished");
  store.saveSession(s);
  const f = store.finishSession(s.id);
  assert.ok(f.ok); assert.equal(f.results.correct, 1); assert.equal(f.results.total, 59 * 3 + s.sections[1].qids.length);
  assert.equal(store.activeId(), null);
  const prog = store.progress();
  assert.equal(prog[q1].a, 1); assert.equal(prog[q1].last, 1); assert.equal(prog[q2].last, 0); assert.equal(prog[q2].f, 1);
  assert.equal(store.finishSession(s.id).already, true);
  assert.equal(store.progress()[q1].a, 1, "not recorded twice");
  assert.equal(store.listSessions()[0].status, "finished");
});

await test("section mode: no breaks between sections; tutor answers are not recorded twice", async () => {
  const { store } = makeStore();
  await store.ensure(["cp"]);
  const r = store.createSession({ mode: "custom", tutor: true, sections: [{ sec: "cp", ...store.buildCustom({ secs: ["cp"], size: 5 }) }] });
  const s = r.session, id = s.sections[0].qids[0];
  s.answers[id] = { sel: "A", ms: 1000, locked: 1, recorded: 1 };
  store.recordAnswer(id, "A", 1000);
  store.saveSession(s);
  store.finishSession(s.id);
  assert.equal(store.progress()[id].a, 1);
  assert.equal(store.createSession({ sections: [] }).ok, false);
});

await test("retest wrong (all / by section / subject), flagged, and a past test reshuffled", async () => {
  const { store } = makeStore();
  await store.ensure();
  const miss = (id) => store.recordAnswer(id, store.getQuestion(id).answer === "A" ? "B" : "A", 1000);
  ["mc-cp-001", "mc-cp-002", "mc-ps-010", "mc-cars-003"].forEach(miss);
  store.recordAnswer("mc-cp-002", store.getQuestion("mc-cp-002").answer, 1000); // fixed on retry
  assert.deepEqual(store.wrongQids().sort(), ["mc-cars-003", "mc-cp-001", "mc-ps-010"]);
  assert.deepEqual(store.wrongQids({ sec: "cp" }), ["mc-cp-001"]);
  assert.deepEqual(store.wrongQids({ subject: "psychology" }), ["mc-ps-010"]);
  store.setQuestionFlag("mc-bb-004", true);
  assert.deepEqual(store.flaggedQids(), ["mc-bb-004"]);
  const ids = store.buildSection("cars").qids;
  const order = [];
  for (let i = 0; i < 6; i++) order.push(store.buildRetest(ids).units.map((u) => u.pid).join());
  const re = store.buildRetest(ids);
  assert.deepEqual([...re.qids].sort(), [...ids].sort(), "same questions");
  for (const u of re.units) assert.deepEqual(u.qids, store.passageQids(u.pid).slice(0, u.qids.length), "passages in order");
  assert.ok(new Set(order).size > 1, "passage order is reshuffled");
});

await test("spaced repetition: 1, 3, 7, 14, 30 days; learned after 3 correct recalls on separate days; a miss resets", async () => {
  const day = 20000;
  let it = S.srsNext(null, false, day);
  assert.equal(it.due, day + 1); assert.equal(it.box, 0); assert.equal(it.learned, false);
  it = S.srsNext(it, true, day + 1); assert.equal(it.due, day + 1 + 3); assert.equal(it.streak, 1);
  const same = S.srsNext(it, true, day + 1); assert.equal(same.streak, 1, "same day does not count twice");
  it = S.srsNext(it, true, day + 4); assert.equal(it.due, day + 4 + 7); assert.equal(it.streak, 2); assert.equal(it.learned, false);
  it = S.srsNext(it, true, day + 11); assert.equal(it.due, day + 11 + 14); assert.equal(it.learned, true);
  it = S.srsNext(it, true, day + 25); assert.equal(it.due, day + 25 + 30);
  it = S.srsNext(it, true, day + 55); assert.equal(it.due, day + 55 + 30, "stays at 30 days");
  it = S.srsNext(it, false, day + 90); assert.equal(it.due, day + 91); assert.equal(it.learned, false); assert.equal(it.streak, 0);
  const fresh = S.srsNext(null, true, day); assert.equal(fresh.due, day + 1); assert.equal(fresh.streak, 1);

  const { store, addDays } = makeStore();
  await store.ensure(["cp"]);
  const id = "mc-cp-005", wrong = store.getQuestion(id).answer === "A" ? "B" : "A";
  store.recordAnswer("mc-cp-006", store.getQuestion("mc-cp-006").answer, 100);
  assert.equal(store.srsGet("q:mc-cp-006"), null, "correct answers never missed are not scheduled");
  store.recordAnswer(id, wrong, 100);
  assert.equal(store.dueCount(), 0, "not due the same day");
  addDays(1); assert.deepEqual(store.dueQids(), [id]);
  store.recordAnswer(id, store.getQuestion(id).answer, 100);
  assert.equal(store.dueCount(), 0);
  addDays(3); assert.equal(store.dueCount(), 1);
  // cards
  store.cardGrade("mc-cp-007", false);
  assert.equal(store.cardState("mc-cp-007").due, store.today() + 1);
});

await test("CARS daily passage is deterministic by date; streak counts consecutive days", async () => {
  const { store, addDays } = makeStore();
  await store.ensure(["cars"]);
  const a = store.carsDailyPid(), b = store.carsDailyPid();
  assert.equal(a, b);
  assert.ok(store.passages("cars").some((p) => p.id === a));
  const days = new Set();
  for (let i = 0; i < 20; i++) days.add(store.carsDailyPid(Date.UTC(2026, 0, 1 + i, 12)));
  assert.ok(days.size > 3, "varies by date");
  assert.equal(store.carsStreak(), 0);
  assert.equal(store.markCarsDaily("s1"), 1);
  assert.equal(store.markCarsDaily("s2"), 1, "second time the same day does not count");
  addDays(1); assert.equal(store.markCarsDaily("s3"), 2);
  addDays(1); assert.equal(store.carsStreak(), 2, "still alive the next day before doing it");
  assert.equal(store.markCarsDaily("s4"), 3);
  addDays(2); assert.equal(store.carsStreak(), 0, "a missed day breaks it");
  assert.equal(store.markCarsDaily("s5"), 1);
  assert.equal(store.carsBest(), 3);
});

await test("CARS trap and question-type tallies", async () => {
  const { store } = makeStore();
  await store.ensure(["cars"]);
  const q = store.questions((x) => x.step === "cars" && x.answer !== "A")[0];
  store.recordAnswer(q.id, "A", 60000);
  const st = store.stats();
  assert.equal(st.traps.extreme, 1);
  assert.equal(st.qtypes[q.explanation.qtype].a, 1);
  assert.equal(st.pace.cars.n, 1);
});

await test("export / import round trip; import rejects foreign files; reset clears only tbm: keys", async () => {
  const { store, storage } = makeStore();
  await store.ensure(["cp"]);
  storage.setItem("tb_consent", "{\"analytics\":true}");
  store.recordAnswer("mc-cp-001", "A", 1000);
  store.setQuestionFlag("mc-cp-002", true);
  store.markCarsDaily("x");
  store.saveSettings({ theme: "light" });
  const r = store.createSession({ mode: "custom", sections: [{ sec: "cp", ...store.buildCustom({ secs: ["cp"], size: 3 }) }] });
  const doc = JSON.parse(JSON.stringify(store.exportAll()));
  assert.equal(doc.app, "tbm");
  assert.ok(Object.keys(doc.data).every((k) => k.startsWith("tbm:")), "only tbm: keys exported");
  const other = makeStore();
  await other.store.ensure(["cp"]);
  assert.equal(other.store.importAll({ app: "other", data: {} }).ok, false);
  assert.equal(other.store.importAll("not json").ok, false);
  const res = other.store.importAll(JSON.stringify(doc));
  assert.ok(res.ok, res.error);
  assert.deepEqual(other.store.progress(), store.progress());
  assert.equal(other.store.getSession(r.session.id).id, r.session.id);
  assert.equal(other.store.settings().theme, "light");
  assert.equal(other.store.carsStreak(), 1);
  assert.deepEqual(other.store.exportAll().data, doc.data);
  store.resetAll();
  assert.deepEqual(store.progress(), {});
  assert.equal(storage.getItem("tb_consent"), "{\"analytics\":true}", "other site keys untouched");
});

await test("full CARS with 6-question passages: one question dropped -> 53 questions, 90 minutes; half length unchanged", async () => {
  const files = structuredClone(FILES);
  // 12 passages of exactly 6 questions (like the real bank)
  const d = files["mcat-cars-1.json"] = { passages: [], questions: [] };
  for (let p = 1; p <= 12; p++) {
    const pid = `mp-cars-6q-${p}`;
    d.passages.push({ id: pid, section: "cars", subject: "x", title: "t", paragraphs: ["a"], map: { mainIdea: "m", paragraphs: ["1"] } });
    for (let j = 0; j < 6; j++) d.questions.push(q("cars", `mc-cars-6q-${p}-${j}`, pid, p * 6 + j));
  }
  const s2 = S.create({ storage: memStorage(), random: rnd, fetchJson: async (u) => structuredClone(files[u.replace(/^data\//, "")]) });
  await s2.ensure(["cars"]);
  for (let i = 0; i < 5; i++) {
    const f = s2.buildSection("cars");
    assert.equal(f.units.length, 9);
    assert.equal(f.qids.length, 53);
    assert.equal(f.timeSec, 90 * 60);
    assert.equal(f.shortened, false);
    assert.equal(f.units.filter((u) => u.qids.length === 5).length, 1, "exactly one passage loses one question");
    for (const u of f.units) assert.deepEqual(u.qids, s2.passageQids(u.pid).slice(0, u.qids.length), "the dropped one is the last");
  }
  const h = s2.buildSection("cars", { half: true });
  assert.equal(h.qids.length, 30, "half length keeps whole passages");
  for (const u of h.units) assert.deepEqual(u.qids, s2.passageQids(u.pid));
});

await test("spaced repetition: a miss and a correct answer the same day keep the item due tomorrow", async () => {
  const day = 20000;
  let it = S.srsNext(null, false, day);
  it = S.srsNext(it, true, day);
  assert.equal(it.box, 0); assert.equal(it.due, day + 1); assert.equal(it.streak, 0);
  it = S.srsNext(it, true, day + 1); assert.equal(it.due, day + 1 + 3); assert.equal(it.streak, 1);
  const again = S.srsNext(it, true, day + 1); assert.equal(again.due, day + 4, "second correct the same day does not advance");
  // learned items stay on the 14- and 30-day reviews (and remain in the due queue)
  it = S.srsNext(it, true, day + 4); it = S.srsNext(it, true, day + 11);
  assert.equal(it.learned, true); assert.equal(it.due, day + 11 + 14);
  const { store, storage, addDays } = makeStore();
  await store.ensure(["cp"]);
  storage.setItem("tbm:srs", JSON.stringify({ "q:mc-cp-001": it }));
  addDays(0);
  const t0 = store.today();
  storage.setItem("tbm:srs", JSON.stringify({ "q:mc-cp-001": { ...it, due: t0 } }));
  assert.deepEqual(store.dueQids(), ["mc-cp-001"], "a learned item comes back for its maintenance review");
});

await test("import: damaged backups are refused without changes; bad saved values fall back to defaults", async () => {
  const { store, storage } = makeStore();
  await store.ensure(["cp"]);
  store.recordAnswer("mc-cp-001", "A", 1000);
  const before = JSON.stringify(store.exportAll().data);
  for (const data of [{ "tbm:sessions": { x: 1 } }, { "tbm:qp": [] }, { "tbm:qp": { a: 5 } }, { "tbm:srs": "x" }, { "tbm:agg": { qtypes: 3 } },
    { "tbm:s:abc": { id: "abc" } }, { "tbm:active": 5 }, { "tbm:settings": [] }]) {
    const r = store.importAll({ app: "tbm", v: 1, data });
    assert.equal(r.ok, false, JSON.stringify(data)); assert.match(r.error, /damaged/);
  }
  assert.equal(JSON.stringify(store.exportAll().data), before, "nothing changed");
  // values already saved with the wrong shape (an older import) do not break the readers
  storage.setItem("tbm:sessions", JSON.stringify({ x: 1 }));
  storage.setItem("tbm:qp", JSON.stringify({ "mc-cp-001": null, "mc-cp-002": { a: 1, c: 1 } }));
  storage.setItem("tbm:agg", JSON.stringify({ qtypes: 5, traps: [], pace: null }));
  storage.setItem("tbm:active", JSON.stringify(7));
  storage.setItem("tbm:settings", JSON.stringify("dark"));
  assert.deepEqual(store.listSessions(), []);
  assert.deepEqual(Object.keys(store.progress()), ["mc-cp-002"]);
  const st = store.stats();
  assert.deepEqual(st.qtypes, {}); assert.deepEqual(st.traps, {});
  assert.equal(store.activeId(), null);
  assert.equal(store.settings().theme, "auto");
});

await test("CARS question-type stats: saved {a, c} is read as {n, c}", async () => {
  const { store, storage } = makeStore();
  storage.setItem("tbm:agg", JSON.stringify({ qtypes: { "main idea": { a: 4, c: 3 }, inference: { n: 2, c: 1 }, weaken: { a: 0, c: 0 } } }));
  const st = store.stats();
  assert.deepEqual(st.qtypes["main idea"], { n: 4, c: 3, a: 4 });
  assert.equal(st.qtypes.inference.n, 2);
  assert.equal(st.qtypes.weaken, undefined, "empty rows dropped");
});

await test("CARS daily: a passage started before midnight counts for the day it was started", async () => {
  const { store, setTime } = makeStore();
  setTime(new Date(2026, 11, 10, 23, 50).getTime());
  const started = store.dateStr();
  assert.equal(store.markCarsDaily("a", started), 1);
  setTime(new Date(2026, 11, 11, 23, 55).getTime());
  const started2 = store.dateStr();
  setTime(new Date(2026, 11, 12, 0, 10).getTime());
  assert.equal(store.markCarsDaily("b", started2), 2, "Dec 11 passage finished on Dec 12 counts for Dec 11");
  assert.equal(store.carsDailyDone(), false, "Dec 12 passage is still to do");
  assert.equal(store.carsStreak(), 2, "streak alive on Dec 12");
  assert.equal(store.markCarsDaily("c"), 3, "then Dec 12 itself");
  // a late finish for an older day after a newer one was done joins the run
  const o = makeStore();
  o.setTime(new Date(2026, 11, 10, 12).getTime()); o.store.markCarsDaily("x");
  o.setTime(new Date(2026, 11, 12, 0, 5).getTime()); assert.equal(o.store.markCarsDaily("y"), 1, "gap: Dec 11 missing");
  assert.equal(o.store.markCarsDaily("z", "2026-12-11"), 3, "Dec 11 finished late fills the gap");
});

await test("retest sessions start with saved flags and clearing one there clears it in progress", async () => {
  const { store } = makeStore();
  await store.ensure(["cp"]);
  store.setQuestionFlag("mc-cp-001", true); store.setQuestionFlag("mc-cp-002", true); store.setQuestionFlag("mc-cp-090", true);
  const b = store.buildRetest(["mc-cp-001", "mc-cp-002"]);
  const r = store.createSession({ mode: "retest", opts: { syncFlags: true }, sections: [{ sec: "cp", units: b.units, qids: b.qids, timeSec: 60 }] });
  const s = r.session;
  assert.equal(s.answers["mc-cp-001"].flag, 1);
  s.answers["mc-cp-001"].flag = 0; store.saveSession(s);
  store.finishSession(s.id);
  assert.deepEqual(store.flaggedQids().sort(), ["mc-cp-002", "mc-cp-090"], "only the un-flagged question in the session is cleared");
  // other sessions never clear flags
  const r2 = store.createSession({ mode: "custom", sections: [{ sec: "cp", units: [{ qid: "mc-cp-090" }], qids: ["mc-cp-090"], timeSec: 60 }] });
  store.finishSession(r2.session.id);
  assert.ok(store.flaggedQids().includes("mc-cp-090"));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
