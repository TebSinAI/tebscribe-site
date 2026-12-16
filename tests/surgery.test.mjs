// Checks for /surgery/ (ABSITE Practice): the app keeps its own storage and cache names, the service worker and the
// feedback version agree, every shell file the page loads exists, the manifest matches the bank, each subject has a
// study guide, and no sign-up or sync code is shipped. Usage: node tests/surgery.test.mjs
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "surgery");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const require = createRequire(import.meta.url);
let pass = 0, bad = 0;
const test = (name, fn) => { try { fn(); pass++; } catch (e) { bad++; console.error("FAIL " + name + ": " + e.message); } };

const html = read("index.html"), sw = read("sw.js");
const js = readdirSync(join(ROOT, "js")).filter((f) => f.endsWith(".js"));

test("own storage prefix, never the USMLE app's", () => {
  for (const f of js) assert.ok(!/["'`]tbq\.v1\./.test(read("js/" + f)), f + " uses tbq.v1.");
  assert.match(read("js/store.js"), /const PREFIX = "tbsg\.v1\."/);
});
test("service worker cache names and version", () => {
  const shell = sw.match(/var SHELL = "([^"]+)"/)[1];
  assert.match(shell, /^tbsg-shell-v\d+$/);
  assert.equal(require(join(ROOT, "js", "feedback.js")).APP_VERSION, shell);
  assert.ok(!/tbq-shell|tbq-data/.test(sw));
});
test("every script and stylesheet the page loads exists", () => {
  const refs = [...html.matchAll(/(?:src|href)="((?:js\/)?[a-z-]+\.(?:js|css))(?:\?v=\d+)?"/g)].map((m) => m[1]);
  assert.ok(refs.length > 15);
  for (const r of refs) assert.ok(existsSync(join(ROOT, r)), r + " missing");
});
test("page identity and disclaimer", () => {
  assert.match(html, /<link rel="canonical" href="https:\/\/tebscribe\.com\/surgery\/" \/>/);
  assert.match(html, /registered trademark of the American Board of Surgery, Inc\., which is not affiliated with and does not sponsor or endorse this site/);
  assert.ok(!/USMLE Practice|IMG roadmap|step-1\//.test(html));
  assert.ok(!/tb-track\.js/.test(html), "the app has its own allowlisted events");
  assert.match(html, /tb-consent\.js\?v=\d+" data-ga="G-1XZK7XBL67"/);
});
test("no sign-up or sync code, no review API", () => {
  assert.ok(!existsSync(join(ROOT, "js", "signup.js")) && !existsSync(join(ROOT, "js", "sync.js")));
  for (const f of js) assert.ok(!/tebiq\.com\/api/.test(read("js/" + f)), f + " calls a tebIQ API");
  assert.equal(JSON.parse(read("data/config.json")).reviewApi, "");
});
test("manifest, exam layout and guides", () => {
  const m = JSON.parse(read("data/manifest.json")), ex = m.exam.absite;
  assert.deepEqual([ex.blocks, ex.blockSize, ex.blockSeconds, ex.breakSeconds], [2, 125, 9000, 2700]);
  const total = m.files.reduce((n, f) => n + f.count, 0);
  assert.ok(total >= ex.blocks * ex.blockSize, "bank smaller than one full exam");
  const systems = new Set();
  for (const f of m.files) for (const q of JSON.parse(read("data/" + f.file))) systems.add(q.system);
  const guides = JSON.parse(read("data/guides.json")).guides;
  assert.deepEqual(guides.map((g) => g.system).sort(), [...systems].sort());
  for (const g of guides) {
    assert.ok(g.mustKnow.length >= 8 && g.mnemonics.length >= 4 && g.tools.length >= 2 && g.traps.length >= 3, g.system);
    for (const mn of g.mnemonics) if (mn.type === "acronym") {
      const letters = mn.text.toUpperCase().replace(/[^A-Z0-9]/g, "");
      assert.equal(mn.meaning.map((x) => (x.match(/[A-Za-z0-9]/) || [""])[0].toUpperCase()).join(""), letters, g.system + " " + mn.text);
    }
    assert.ok(!/<[a-z/][^>]*>/i.test(JSON.stringify(g)), g.system + " has markup");
  }
  const areas = m.blueprint.absite.areas.flatMap((a) => a.systems).sort();
  assert.deepEqual(areas, [...systems].sort());
});
test("web app manifest", () => {
  const w = JSON.parse(read("manifest.webmanifest"));
  assert.equal(w.scope, "/surgery/"); assert.equal(w.start_url.split("?")[0].split("#")[0], "/surgery/");
  for (const i of w.icons) assert.ok(existsSync(join(ROOT, i.src.replace(/^\/surgery\//, ""))), i.src);
});
console.log(`surgery tests: ${pass}/${pass + bad} passed, ${bad} failing`);
process.exit(bad ? 1 : 0);
