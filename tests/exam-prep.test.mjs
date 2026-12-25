// Checks for the exam pages built on /exam-prep/ (PANCE, PANRE, AANP FNP, ANCC FNP, IM-ITE, ABIM): the generated files are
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
await test("the list of exams links every page", () => { const h = read("exams/index.html"); for (const e of EXAMS) assert.ok(h.includes(`href="/${e.dir}/"`), e.dir); });
console.log(`exam-prep tests: ${pass}/${pass + bad} passed, ${bad} failing`);
process.exit(bad ? 1 : 0);
