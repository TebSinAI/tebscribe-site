// Checks for the exam pages built on /exam-prep/ (PA, NP, internal medicine and nursing exams): the generated files are
// up to date, each page keeps its own storage and caches, the real store loads each bank, a full simulation has the right
// shape and follows the outline, and every subject has a study guide. Usage: node tests/exam-prep.test.mjs
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { EXAMS } from "../_tools/exam-prep/exams.mjs";
import { SYSTEMS } from "../_tools/exam-prep/taxonomy.mjs";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(import.meta.url);
const read = (f) => readFileSync(join(ROOT, f), "utf8");
let pass = 0, bad = 0;
const test = async (name, fn) => { try { await fn(); pass++; } catch (e) { bad++; console.error("FAIL " + name + ": " + e.message); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, keys: () => [...m.keys()] }; };

await test("shared code: no leftovers from the ABSITE app, versions agree", () => {
  for (const f of readdirSync(join(ROOT, "exam-prep/js"))) assert.ok(!/ABSITE(?!, USMLE)|American Board of Surgery|tbsg/.test(read("exam-prep/js/" + f)), f);
  const v = read("exam-prep/sw-core.js").match(/var VERSION = "([^"]+)"/)[1];
  assert.match(read("exam-prep/js/feedback.js"), new RegExp(`APP_VERSION = "tbx-shell-${v}"`));
});
const prefixes = new Set();
for (const e of EXAMS) {
  const html = read(e.dir + "/index.html");
  const sandbox = { window: {} }; vm.runInNewContext(read(e.dir + "/exam.js"), sandbox);
  const cfg = JSON.parse(JSON.stringify(sandbox.window.TB_EXAM));
  await test(e.id + ": page identity, disclaimer and files", () => {
    assert.match(html, new RegExp(`<link rel="canonical" href="https://tebscribe.com/${e.dir}/" />`));
    assert.ok(html.includes("not affiliated with and does not sponsor or endorse this site"));
    assert.ok(html.includes("awaiting physician review") && !/undefined|\[object/.test(html));
    for (const m of html.matchAll(/(?:src|href)="(\/exam-prep\/[^"?]+)/g)) assert.ok(existsSync(join(ROOT, m[1])), m[1]);
    assert.ok(!prefixes.has(cfg.prefix)); prefixes.add(cfg.prefix);
    assert.match(read(e.dir + "/sw.js"), new RegExp(`TB_SW_ID = "${e.id}"`));
    assert.equal(JSON.parse(read(e.dir + "/manifest.webmanifest")).scope, `/${e.dir}/`);
    assert.ok(cfg.trademark && cfg.facts && cfg.links.length);
  });
  await test(e.id + ": bank, simulation and guides", async () => {
    globalThis.TB_EXAM = cfg;
    delete require.cache[require.resolve("../exam-prep/js/store.js")];
    const storage = mem(), S = require("../exam-prep/js/store.js").create({ storage, fetchJson: async (u) => JSON.parse(read(u.replace(/^\//, ""))) });
    await S.loadBank();
    assert.deepEqual(S.bank().errors, []);
    const m = JSON.parse(read(`exam-prep/data/${e.id}.json`)), want = m.files.reduce((n, f) => n + f.count, 0), full = e.exam.blocks * e.exam.blockSize;
    assert.equal(S.counts({ step: e.id }).total, want, "run node _tools/exam-prep/build.mjs");
    assert.ok(html.includes(want + " original practice questions"), "question count on the page");
    assert.ok(want >= full, `bank of ${want} is smaller than one exam of ${full}`);
    const r = S.createSession({ step: e.id, mode: "exam", seed: 7 });
    assert.ok(r.ok, r.message);
    assert.equal(new Set(r.session.qids).size, full);
    assert.deepEqual(r.session.exam.blocks.map((b) => b.end - b.start), Array(e.exam.blocks).fill(e.exam.blockSize));
    assert.equal(r.session.exam.blocks[0].limitMs, e.exam.blockSeconds * 1000);
    if (e.areas) {
      assert.equal(Object.values(e.areas).reduce((a, b) => a + b, 0), 100);
      const have = {}, bank = {};
      for (const id of r.session.qids) have[S.getQuestion(id).system] = (have[S.getQuestion(id).system] || 0) + 1;
      for (const q of S.bank().questions) bank[q.system] = (bank[q.system] || 0) + 1;
      for (const [s, w] of Object.entries(e.areas)) assert.ok((have[s] || 0) >= Math.min(bank[s] || 0, Math.floor(full * w / 100)), `${s}: ${have[s]} in the simulation, outline ${w}%`);
    }
    for (const q of S.bank().questions) assert.equal(q.step, e.id);
    assert.ok(storage.keys().every((k) => k.startsWith(cfg.prefix)));
    const guides = JSON.parse(read(cfg.data.slice(1) + "guides.json")).guides;
    assert.deepEqual(guides.map((g) => g.system), Object.keys(SYSTEMS[e.pool]));
    for (const g of guides) assert.ok(g.focus[e.audience].length >= 3 && S.counts({ step: e.id, systems: [g.system] }).total >= 8, g.system);
  });
}
await test("select-all questions: stored in order, all or nothing, building the set is not an answer change", async () => {
  const cfg = (() => { const s = { window: {} }; vm.runInNewContext(read("nclex-rn/exam.js"), s); return JSON.parse(JSON.stringify(s.window.TB_EXAM)); })();
  globalThis.TB_EXAM = cfg;
  delete require.cache[require.resolve("../exam-prep/js/store.js")];
  const storage = mem(), S = require("../exam-prep/js/store.js").create({ storage, fetchJson: async (u) => JSON.parse(read(u.replace(/^\//, ""))) });
  await S.loadBank();
  const all = S.bank().questions, many = all.filter((q) => q.answer.length > 1);
  assert.ok(many.length / all.length > 0.2, `only ${many.length} select-all questions`);
  const r = S.createSession({ step: "nclexrn", mode: "tutor", pool: "all", count: all.length, seed: 3 });
  assert.ok(r.ok, r.message);
  const sid = r.session.id, ids = r.session.qids.filter((id) => S.getQuestion(id).answer.length > 1), one = r.session.qids.find((id) => S.getQuestion(id).answer.length === 1);
  const q = S.getQuestion(ids[0]), a = q.answer;
  for (let i = 1; i <= a.length; i++) assert.ok(S.recordAnswer(sid, q.id, { selected: a.slice(0, i) }).ok);
  let x = S.submitQuestion(sid, q.id); assert.equal(x.correct, true); assert.equal(x.selected, a);
  assert.equal(S.getSession(sid).items[q.id].changes, 0);
  const p = S.getQuestion(ids[1]); S.recordAnswer(sid, p.id, { selected: p.answer.slice(0, -1) });
  x = S.submitQuestion(sid, p.id); assert.equal(x.correct, false, "part of the set is not correct");
  assert.equal(S.recordAnswer(sid, ids[2], { selected: "BA" }).ok, false, "out of order");
  assert.equal(S.recordAnswer(sid, ids[2], { selected: "AA" }).ok, false, "repeated letter");
  assert.equal(S.recordAnswer(sid, one, { selected: "AB" }).ok, false, "two letters on a one-answer question");
  assert.equal(S.getHistory(q.id).attempts[0].selected, a);
});
await test("the list of exams links every page", () => { const h = read("exams/index.html"); for (const e of EXAMS) assert.ok(h.includes(`href="/${e.dir}/"`), e.dir); });
console.log(`exam-prep tests: ${pass}/${pass + bad} passed, ${bad} failing`);
process.exit(bad ? 1 : 0);
