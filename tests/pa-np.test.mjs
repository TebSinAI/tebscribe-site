// Checks for /pa/ (PA Boards Practice, PANCE) and /np/ (NP Boards Practice, FNP), two separate apps: each keeps its own
// storage and cache names, the service worker and the feedback version agree, every shell file the page loads exists,
// the manifest matches the bank, each subject has a study guide, and no sign-up or sync code is shipped.
// Usage: node tests/pa-np.test.mjs
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const SITE = join(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, bad = 0;
const test = (name, fn) => { try { fn(); pass++; } catch (e) { bad++; console.error("FAIL " + name + ": " + e.message); } };

const APPS = {
  pa: { step: "pance", other: "fnp", prefix: "tbpa", forms: 300, exam: { blocks: 5, blockSize: 60, blockSeconds: 3600, breakSeconds: 2700 },
    days: [["exam1", "form-1", 300, 3600], ["exam2", "form-2", 300, 3600]],
    tm: /PANCE is a registered trademark of the National Commission on Certification of Physician Assistants \(NCCPA\), which is not affiliated with and does not sponsor or endorse this site\./,
    notIn: /\bFNP\b|ANCC|NPCB|nurse practitioner certification/i },
  np: { step: "fnp", other: "pance", prefix: "tbnp", forms: 175, exam: { blocks: 1, blockSize: 175, blockSeconds: 12600, breakSeconds: 0 },
    days: [["exam1", "form-1", 175, 12600], ["exam1-150", "form-1", 150, 10800], ["exam2", "form-2", 175, 12600], ["exam2-150", "form-2", 150, 10800]],
    tm: /ANCC is a registered trademark of the American Nurses Credentialing Center\. Neither the ANCC nor the Nurse Practitioner Certification Board \(NPCB\) is affiliated with or sponsors or endorses this site\./,
    notIn: /PANCE|NCCPA/ },
};

for (const [app, c] of Object.entries(APPS)) {
  const ROOT = join(SITE, app), read = (f) => readFileSync(join(ROOT, f), "utf8");
  const html = read("index.html"), sw = read("sw.js");
  const js = readdirSync(join(ROOT, "js")).filter((f) => f.endsWith(".js"));
  const P = app + ": ";
  test(P + "own storage prefix", () => {
    for (const f of js) assert.ok(!/["'`](tbq|tbsg|tbem|tbpn|tbpa|tbnp)\.v1\./.test(read("js/" + f).replaceAll('"' + c.prefix + ".v1.", "")), f + " uses another app's prefix");
    assert.match(read("js/store.js"), new RegExp('const PREFIX = "' + c.prefix + '\\.v1\\."'));
  });
  test(P + "service worker cache names and version", () => {
    const shell = sw.match(/var SHELL = "([^"]+)"/)[1];
    assert.match(shell, new RegExp("^" + c.prefix + "-shell-v\\d+$"));
    assert.equal(require(join(ROOT, "js", "feedback.js")).APP_VERSION, shell);
    assert.ok(!/tbq-shell|tbq-data|tbsg-|tbem-|tbpn-/.test(sw));
  });
  test(P + "every script and stylesheet the page loads exists", () => {
    const refs = [...html.matchAll(/(?:src|href)="((?:js\/)?[a-z-]+\.(?:js|css))(?:\?v=\d+)?"/g)].map((m) => m[1]);
    assert.ok(refs.length > 15);
    for (const r of refs) assert.ok(existsSync(join(ROOT, r)), r + " missing");
  });
  test(P + "page identity and disclaimer", () => {
    assert.match(html, new RegExp('<link rel="canonical" href="https://tebscribe\\.com/' + app + '/" />'));
    assert.match(html, c.tm);
    assert.ok(!/ABSITE|American Board of Surgery|ABEM|Emergency Medicine|oral board|pa-np/i.test(html));
    const visible = html.replace(/<p class="tbq-small">[^<]*<a href="\/(pa|np)\/">[^<]*<\/a>\.<\/p>/, "");
    assert.ok(!c.notIn.test(visible), "the page mentions the other exam");
    for (const f of js) {
      const s = read("js/" + f);
      assert.ok(!/ABSITE|ABEM|American Board of Emergency|oral\.js|practice_oral_case|pa-np|PA & NP/.test(s), f + " mentions another app");
      assert.ok(!c.notIn.test(s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(new RegExp("\\b" + c.other + ': "[^"]*"', "g"), "")), f + " mentions the other exam in visible text");
    }
    assert.ok(!/tb-track\.js/.test(html), "the app has its own allowlisted events");
    assert.match(html, /tb-consent\.js\?v=\d+" data-ga="G-1XZK7XBL67"/);
  });
  test(P + "no sign-up or sync code, no review API", () => {
    assert.ok(!existsSync(join(ROOT, "js", "signup.js")) && !existsSync(join(ROOT, "js", "sync.js")));
    for (const f of js) assert.ok(!/tebiq\.com\/api/.test(read("js/" + f)), f + " calls a tebIQ API");
    assert.equal(JSON.parse(read("data/config.json")).reviewApi, "");
  });
  test(P + "manifest, exam layout and guides", () => {
    const m = JSON.parse(read("data/manifest.json"));
    assert.deepEqual(m.steps.map((s) => s.id), [c.step]);
    assert.deepEqual(Object.keys(m.exam), [c.step]);
    const ex = m.exam[c.step];
    assert.deepEqual([ex.blocks, ex.blockSize, ex.blockSeconds, ex.breakSeconds], [c.exam.blocks, c.exam.blockSize, c.exam.blockSeconds, c.exam.breakSeconds]);
    assert.deepEqual(ex.days.map((d) => [d.id, d.tag, d.items, d.blockSeconds || ex.blockSeconds]), c.days);
    const systems = new Set(), perForm = { "form-1": 0, "form-2": 0 };
    for (const f of m.files) for (const q of JSON.parse(read("data/" + f.file))) { assert.equal(q.step, c.step, f.file); systems.add(q.system); for (const t of q.tags) if (t in perForm) perForm[t]++; }
    assert.deepEqual(perForm, { "form-1": c.forms, "form-2": c.forms }, "each practice exam is a complete form");
    assert.deepEqual(readdirSync(join(ROOT, "data")).filter((f) => f.startsWith(c.other + "-")), [], "the other exam's files do not belong here");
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
    assert.deepEqual(m.blueprint[c.step].areas.flatMap((a) => a.systems).sort(), [...systems].sort(), "blueprint covers the systems");
  });
  test(P + "one exam wired in", () => {
    assert.match(read("js/store.js"), new RegExp('const STEPS = \\["' + c.step + '"\\]'));
    assert.match(read("js/analytics.js"), new RegExp('step === "' + c.step + '" \\? step : "mixed"'));
  });
  test(P + "web app manifest", () => {
    const w = JSON.parse(read("manifest.webmanifest"));
    assert.equal(w.id, "/" + app + "/"); assert.equal(w.scope, "/" + app + "/"); assert.equal(w.start_url.split("?")[0].split("#")[0], "/" + app + "/");
    for (const s of w.shortcuts) assert.ok(s.url.startsWith("/" + app + "/"), s.url);
    for (const i of w.icons) assert.ok(existsSync(join(ROOT, i.src)), i.src);
  });
}
console.log(`pa/np tests: ${pass}/${pass + bad} passed, ${bad} failing`);
