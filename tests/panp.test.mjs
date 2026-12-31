// Checks for /pa-np/ (PA & NP Boards Practice): the app keeps its own storage and cache names, the service worker and the
// feedback version agree, every shell file the page loads exists, the manifest matches the bank, each subject has a
// study guide, and no sign-up or sync code is shipped. Usage: node tests/surgery.test.mjs
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "pa-np");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const require = createRequire(import.meta.url);
let pass = 0, bad = 0;
const test = (name, fn) => { try { fn(); pass++; } catch (e) { bad++; console.error("FAIL " + name + ": " + e.message); } };

const html = read("index.html"), sw = read("sw.js");
const js = readdirSync(join(ROOT, "js")).filter((f) => f.endsWith(".js"));

test("own storage prefix, never the USMLE app's", () => {
  for (const f of js) assert.ok(!/["'`]tbq\.v1\./.test(read("js/" + f)), f + " uses tbq.v1.");
  assert.match(read("js/store.js"), /const PREFIX = "tbpn\.v1\."/);
  for (const f of js) assert.ok(!/["'`]tbsg\.v1\./.test(read("js/" + f)), f + " uses the surgery app's prefix");
});
test("service worker cache names and version", () => {
  const shell = sw.match(/var SHELL = "([^"]+)"/)[1];
  assert.match(shell, /^tbpn-shell-v\d+$/);
  assert.equal(require(join(ROOT, "js", "feedback.js")).APP_VERSION, shell);
  assert.ok(!/tbq-shell|tbq-data|tbsg-|tbem-/.test(sw));
});
test("every script and stylesheet the page loads exists", () => {
  const refs = [...html.matchAll(/(?:src|href)="((?:js\/)?[a-z-]+\.(?:js|css))(?:\?v=\d+)?"/g)].map((m) => m[1]);
  assert.ok(refs.length > 15);
  for (const r of refs) assert.ok(existsSync(join(ROOT, r)), r + " missing");
});
test("page identity and disclaimer", () => {
  assert.match(html, /<link rel="canonical" href="https:\/\/tebscribe\.com\/pa-np\/" \/>/);
  assert.match(html, /PANCE is a registered trademark of the National Commission on Certification of Physician Assistants \(NCCPA\)\. ANCC is a registered trademark of the American Nurses Credentialing Center\. Neither organization, nor the Nurse Practitioner Certification Board \(NPCB\), is affiliated with or sponsors or endorses this site\./);
  assert.ok(!/ABSITE|American Board of Surgery|ABEM|Emergency Medicine|oral board/i.test(html));
  for (const f of js) assert.ok(!/ABSITE|ABEM|American Board of Emergency|oral\.js|practice_oral_case/.test(read("js/" + f)), f + " still mentions another exam");
  assert.ok(!existsSync(join(ROOT, "js", "oral.js")) && !existsSync(join(ROOT, "oral.css")));
  assert.ok(!/tb-track\.js/.test(html), "the app has its own allowlisted events");
  assert.match(html, /tb-consent\.js\?v=\d+" data-ga="G-1XZK7XBL67"/);
});
test("no sign-up or sync code, no review API", () => {
  assert.ok(!existsSync(join(ROOT, "js", "signup.js")) && !existsSync(join(ROOT, "js", "sync.js")));
  for (const f of js) assert.ok(!/tebiq\.com\/api/.test(read("js/" + f)), f + " calls a tebIQ API");
  assert.equal(JSON.parse(read("data/config.json")).reviewApi, "");
});
test("manifest, exam layout and guides", () => {
  const m = JSON.parse(read("data/manifest.json")), ex = m.exam.pance, fx = m.exam.fnp;
  assert.deepEqual([ex.blocks, ex.blockSize, ex.blockSeconds, ex.breakSeconds], [5, 60, 3600, 2700]);
  assert.deepEqual(ex.days.map((d) => [d.id, d.tag, d.items, d.blocks]), [["exam1", "form-1", 300, 5], ["exam2", "form-2", 300, 5]]);
  assert.deepEqual(fx.days.map((d) => [d.id, d.tag, d.items, d.blockSeconds]), [["exam1", "form-1", 175, 12600], ["exam1-150", "form-1", 150, 10800], ["exam2", "form-2", 175, 12600], ["exam2-150", "form-2", 150, 10800]]);
  
  const systems = new Set(), bySys = { pance: new Set(), fnp: new Set() }, perForm = { "pance:form-1": 0, "pance:form-2": 0, "fnp:form-1": 0, "fnp:form-2": 0 };
  for (const f of m.files) for (const q of JSON.parse(read("data/" + f.file))) { systems.add(q.system); bySys[q.step].add(q.system); for (const t of q.tags) if (q.step + ":" + t in perForm) perForm[q.step + ":" + t]++; }
  assert.deepEqual(perForm, { "pance:form-1": 300, "pance:form-2": 300, "fnp:form-1": 175, "fnp:form-2": 175 }, "each practice exam is a complete form");
  const guides = JSON.parse(read("data/guides.json")).guides;
  assert.deepEqual(guides.map((g) => g.system).sort(), [...systems].sort());
  for (const g of guides) {
    assert.ok(g.mustKnow.length >= 8 && g.mnemonics.length >= 2 && g.tools.length >= 2 && g.traps.length >= 3, g.system);
    for (const mn of g.mnemonics) if (mn.type === "acronym") {
      const letters = mn.text.toUpperCase().replace(/[^A-Z0-9]/g, "");
      assert.equal(mn.meaning.map((x) => (x.match(/[A-Za-z0-9]/) || [""])[0].toUpperCase()).join(""), letters, g.system + " " + mn.text);
    }
    assert.ok(!/<[a-z/][^>]*>/i.test(JSON.stringify(g)), g.system + " has markup");
  }
  for (const st of ["pance", "fnp"]) assert.deepEqual(m.blueprint[st].areas.flatMap((a) => a.systems).sort(), [...bySys[st]].sort(), st + " blueprint covers its systems");
});
test("two exams wired in", () => {
  const st = read("js/store.js");
  assert.match(st, /const STEPS = \["pance", "fnp"\]/);
  assert.match(read("js/analytics.js"), /step === "pance" \|\| step === "fnp"/);
});
test("web app manifest", () => {
  const w = JSON.parse(read("manifest.webmanifest"));
  assert.equal(w.scope, "/pa-np/"); assert.equal(w.start_url.split("?")[0].split("#")[0], "/pa-np/");
  for (const i of w.icons) assert.ok(existsSync(join(ROOT, i.src.replace(/^\/pa-np\//, ""))), i.src);
});
console.log(`pa-np tests: ${pass}/${pass + bad} passed, ${bad} failing`);
process.exit(bad ? 1 : 0);
