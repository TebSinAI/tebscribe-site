// Builds the exam pages from _tools/exam-prep/exams.mjs, the question pools and the study-guide sources.
//   node _tools/exam-prep/build.mjs
// Writes: <dir>/{index.html, exam.js, sw.js, manifest.webmanifest} for each exam, exams/index.html (the list),
//   exam-prep/data/<exam>.json (bank manifest), exam-prep/data/<pool>/guides.json,
//   exam-prep/data/<pool>/<subject>-2.json (questions reused from the USMLE bank, chosen in picks-*.json, sentences updated in wording.json).
// Do not edit those files by hand.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EXAMS } from "./exams.mjs";
import { SYSTEMS, TYPES, typesOf, AUDIENCES } from "./taxonomy.mjs";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..", ".."), DATA = join(ROOT, "exam-prep", "data");
const ASSET_V = 2;   // bump with VERSION in exam-prep/sw-core.js when js or css changes
const UPDATED = "2026-12-25";
const J = (f) => JSON.parse(readFileSync(f, "utf8"));
const out = (f, s) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, s); };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ---- 1. questions reused from the USMLE bank ----
const src = new Map();
const IMG = join(ROOT, "IMG", "practice", "data");
for (const f of readdirSync(IMG).filter((x) => /^step[23].*\.json$/.test(x))) for (const q of J(join(IMG, f))) src.set(q.id, q);
const reused = { pn: {}, im: {} }, skipped = [];
const WORDING = J(join(HERE, "wording.json"));   // { "<USMLE id>": [[old sentence, new sentence], …] }: guideline updates made here only
const reword = (id, text) => (WORDING[id] || []).reduce((t, [a, b]) => {
  const x = JSON.stringify(a).slice(1, -1);
  if (!t.includes(x)) throw new Error("wording.json: sentence not found in " + id + ": " + a);
  return t.replace(x, () => JSON.stringify(b).slice(1, -1));
}, text);
for (const f of readdirSync(HERE).filter((x) => /^picks-.*\.json$/.test(x))) for (const [id, p] of Object.entries(J(join(HERE, f)))) {
  const q = src.get(id);
  if (!q) { skipped.push(id + " (unknown id)"); continue; }
  for (const pool of ["pn", "im"]) {
    const sys = p[pool];
    if (!sys) continue;
    if (!SYSTEMS[pool][sys] || !TYPES[p.type]) { skipped.push(`${id} (${pool}:${sys}/${p.type})`); continue; }
    const c = JSON.parse(JSON.stringify(q));
    c.id = pool + "-" + q.id; c.step = pool; c.system = sys; c.discipline = p.type;
    c.exams = pool === "im" ? ["im"] : (p.exams || []).filter((x) => AUDIENCES.pn.includes(x));
    if (!c.exams.length) { skipped.push(id + " (no exams)"); continue; }
    c.tags = (c.tags || []).filter((t) => !/^step\d|^img-/.test(t));
    delete c.explanation.imgNote; delete c.glossary;
    const text = reword(q.id, JSON.stringify(c)).replace(/\s*—\s*/g, ", ");
    if (/\b(USMLE|international (medical )?graduate|IMGs?\b)/.test(text)) { skipped.push(id + " (mentions the USMLE or IMGs)"); continue; }
    (reused[pool][sys] = reused[pool][sys] || []).push(JSON.parse(text));
  }
}
for (const pool of ["pn", "im"]) for (const [sys, list] of Object.entries(reused[pool])) out(join(DATA, pool, sys + "-2.json"), JSON.stringify(list.sort((a, b) => (a.id < b.id ? -1 : 1)), null, 1) + "\n");

// ---- 2. study guides ----
for (const pool of Object.keys(SYSTEMS)) {
  const dir = join(HERE, "guides", pool);
  const guides = Object.keys(SYSTEMS[pool]).filter((s) => existsSync(join(dir, s + ".json"))).map((s) => J(join(dir, s + ".json")));
  out(join(DATA, pool, "guides.json"), JSON.stringify({ version: 1, updated: UPDATED, note: "Original study guides drafted with AI assistance; awaiting physician review. For study only.", guides }, null, 1) + "\n");
}

// ---- 3. one page per exam ----
const UTM = readFileSync(join(ROOT, "surgery", "index.html"), "utf8").match(/<script>\n\/\* Campaign tags[\s\S]*?<\/script>/)[0];
const CSS = ["practice", "exam", "sim", "views", "report", "learn", "guides"], JS = ["store", "report", "analytics", "app", "grow", "exam", "sim", "views", "report-ui", "learn", "guides", "memorize", "feedback"];
const counts = {};
const head = (o) => `<!DOCTYPE html>
<html lang="en" data-tb-nav-pad-off>
<head>
${UTM}
<meta name="referrer" content="strict-origin-when-cross-origin" />
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.desc)}" />
<link rel="canonical" href="https://tebscribe.com/${o.dir}/" />
<meta property="og:title" content="${esc(o.title)}" />
<meta property="og:description" content="${esc(o.desc)}" />
<meta property="og:type" content="website" />
<meta property="og:url" content="https://tebscribe.com/${o.dir}/" />
<meta property="og:image" content="https://tebscribe.com/assets/og-image.png" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="theme-color" content="#06070C" />
<meta name="color-scheme" content="dark light" />
<link rel="icon" type="image/png" sizes="32x32" href="/exam-prep/icons/favicon-32.png" />
<link rel="apple-touch-icon" href="/exam-prep/icons/apple-touch-icon.png" />`;
const site = `<script src="/tb-nav.js?v=2"></script>
<script defer src="/tb-consent.js?v=4" data-ga="G-1XZK7XBL67"></script>
<script defer src="/tb-beacon.js" data-property="tebscribe"></script>`;
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;

for (const e of EXAMS) {
  const systems = SYSTEMS[e.pool], files = [];
  let total = 0;
  const per = {};
  for (const sys of Object.keys(systems)) for (const [suffix, extra] of [["", ""], ["-2", ": second set"]]) {
    const f = join(DATA, e.pool, sys + suffix + ".json");
    if (!existsSync(f)) continue;
    const n = J(f).filter((q) => q.exams.includes(e.audience)).length;
    if (n) { files.push({ file: sys + suffix + ".json", count: n, step: e.id, title: systems[sys] + extra }); total += n; per[sys] = (per[sys] || 0) + n; }
  }
  counts[e.id] = total;
  const manifest = { version: 1, updated: UPDATED, steps: [{ id: e.id, label: e.name }], exam: { [e.id]: { label: e.name, ...e.exam, note: `From ${e.owner}, checked ${e.checked}: ${e.format}.` } }, readiness: { minQuestions: 100 }, files };
  if (e.areas) manifest.blueprint = { [e.id]: { approximate: true, source: e.outline, note: e.areasNote ? e.areasNote : e.pool === "im" ? "Percentages from the published outline. \"Outpatient, geriatric and multispecialty care\" is the sum of dermatology, geriatrics, obstetrics and gynecology, allergy, ophthalmology, and otolaryngology and dental medicine. Ethics, statistics, safety and palliative care run through every subject; the outline's \"miscellaneous\" share is shown for them." : "Percentages from the published content blueprint, by organ system.", areas: Object.entries(e.areas).map(([s, w]) => ({ label: systems[s], systems: [s], min: (e.ranges || {})[s] ? e.ranges[s][0] : w, max: (e.ranges || {})[s] ? e.ranges[s][1] : w })) } };
  out(join(DATA, e.id + ".json"), JSON.stringify(manifest, null, 1) + "\n");

  const pace = Math.round(e.exam.blockSeconds / e.exam.blockSize);
  const cfg = { id: e.id, dir: e.dir, audience: e.audience, name: e.name, the: e.the, app: e.app, prefix: `tbx.${e.id}.v1.`, manifest: `/exam-prep/data/${e.id}.json`, data: `/exam-prep/data/${e.pool}/`, systems, types: typesOf(e.pool), pace,
    owner: e.owner, trademark: e.trademark, checked: e.checked, source: `From ${e.ownerShort}, checked ${e.checked}.`, facts: e.facts, links: e.links, outline: e.outline, results: e.results, dateHint: e.dateHint, stages: e.stages,
    noOutline: e.noOutline || "This site has no content-outline weights for this exam.",
    about: `${e.app} by TebScribe is a free practice tool for ${e.learners} preparing for ${e.the} (${e.long}). It has practice questions and a study guide for each subject. It needs no account and it has no paid tier.` };
  out(join(ROOT, e.dir, "exam.js"), `// Written by _tools/exam-prep/build.mjs. Do not edit.\nwindow.TB_EXAM = ${JSON.stringify(cfg, null, 1)};\n`);
  out(join(ROOT, e.dir, "sw.js"), `// Offline support for /${e.dir}/. Written by _tools/exam-prep/build.mjs; the code is in /exam-prep/sw-core.js.\nself.TB_SW_ID = "${e.id}";\nimportScripts("/exam-prep/sw-core.js");\n`);
  const icon = (f, s, p) => ({ src: `/exam-prep/icons/${f}`, sizes: s, type: "image/png", purpose: p });
  const sc = [{ src: "/exam-prep/icons/icon-192.png", sizes: "192x192" }];
  out(join(ROOT, e.dir, "manifest.webmanifest"), JSON.stringify({ name: e.app + " by TebScribe", short_name: e.app, description: `Free ${e.name} practice questions and study guides for ${e.learners}. Exam-style timing, an explanation for every choice, weak-subject drills and memory aids. Works offline. No ads.`,
    id: `/${e.dir}/`, start_url: `/${e.dir}/?utm_source=pwa&utm_medium=homescreen#/home`, scope: `/${e.dir}/`, display: "standalone", orientation: "any", background_color: "#0B1B33", theme_color: "#0B1B33", lang: "en", dir: "ltr", categories: ["education", "medical"],
    icons: [icon("icon-192.png", "192x192", "any"), icon("icon-512.png", "512x512", "any"), icon("maskable-512.png", "512x512", "maskable")],
    shortcuts: [{ name: "Start a test", short_name: "New test", url: `/${e.dir}/?utm_source=pwa&utm_medium=shortcut#/build`, icons: sc }, { name: "Study guides", short_name: "Guides", url: `/${e.dir}/?utm_source=pwa&utm_medium=shortcut#/guides`, icons: sc }] }, null, 2) + "\n");

  const nGuides = Object.keys(systems).length, full = Math.min(total, e.exam.blocks * e.exam.blockSize) === e.exam.blocks * e.exam.blockSize;
  if (!full) console.warn(`NOTE ${e.id}: ${total} questions, fewer than one full exam`);
  const weights = e.areas ? `<p>The published outline gives each subject a share of the exam, and the simulation here follows it. Each name opens the study guide:</p>
  <ul>
${Object.entries(e.areas).sort((a, b) => b[1] - a[1]).map(([s, w]) => `   <li><a href="#/guides/${s}">${esc(systems[s])}</a>: ${(e.ranges || {})[s] ? e.ranges[s].join(" to ") : w}%</li>`).join("\n")}
  </ul>${e.areasNote ? `\n  <p class="tbq-small">${esc(e.areasNote)}</p>` : ""}` : `<p>The published outline is by task, not by body system, so the subjects here are for study. Each name opens the study guide:</p>
  <ul>
${Object.entries(systems).map(([s, l]) => `   <li><a href="#/guides/${s}">${esc(l)}</a></li>`).join("\n")}
  </ul>`;
  out(join(ROOT, e.dir, "index.html"), `${head(e)}
<link rel="manifest" href="manifest.webmanifest" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-title" content="${esc(e.app)}" />
<meta name="apple-mobile-web-app-status-bar-style" content="black" />
${ld({ "@context": "https://schema.org", "@type": "WebApplication", name: e.app + " by TebScribe", alternateName: e.app, url: `https://tebscribe.com/${e.dir}/`, description: `Free practice questions and study guides for ${e.the} (${e.long}), for ${e.learners}. Original questions drafted with AI assistance; not yet reviewed by a physician. Runs in the browser with no account. For study practice only. ${e.trademark}`, applicationCategory: "EducationalApplication", operatingSystem: "Any (web browser)", browserRequirements: "Requires JavaScript", inLanguage: "en", isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, audience: { "@type": "EducationalAudience", educationalRole: "student", audienceType: e.group }, isPartOf: { "@type": "WebSite", name: "TebScribe", url: "https://tebscribe.com/" }, publisher: { "@type": "Organization", name: "TebScribe LLC", url: "https://tebscribe.com" } })}
${site}
${CSS.map((c) => `<link rel="stylesheet" href="/exam-prep/css/${c}.css?v=${ASSET_V}" />`).join("\n")}
</head>
<body>
<a class="tbq-skip" href="#tbq-app">Skip to the practice app</a>

<main id="tbq-app" tabindex="-1">
 <!-- Static intro: what a reader or a search engine gets without JavaScript. app.js lifts it into the Home view.
      Written by _tools/exam-prep/build.mjs. -->
 <section id="tbq-intro" class="tbq-intro">
  <div class="tbq-intro__hero">
  <div class="tbq-intro__main">
  <p class="tbq-crumb"><span class="tbq-crumb__back"><a href="/exams/">&larr; All exams</a> · </span><a href="#/guides">Study guides by subject</a></p>
  <h1>${esc(e.h1)}</h1>
  <p class="tbq-lede"><strong class="tbq-start">Start now. No sign-up, no ads, no cost.</strong> ${total} original practice questions for the ${esc(e.long)}, with exam-style timing, an explanation for every choice, memory aids and ${nGuides} study guides. Add it to your phone&#39;s home screen and it works offline, between patients or on the train.</p>
  </div>
  <div class="tbq-intro__side">
  <p class="tbq-ask">All we ask is honest feedback: tell us what works, what doesn't and what you need next. <a href="#/feedback">Tell us what you need</a>.</p>

  <noscript>
   <p class="tbq-banner tbq-banner--warning">This practice tool needs JavaScript to run tests and save your progress. Turn JavaScript on in your browser and reload this page. To send us feedback, email <a href="mailto:support@tebscribe.com?subject=${encodeURIComponent(e.name + " practice feedback")}">support@tebscribe.com</a>.</p>
  </noscript>
  </div>
  </div>

  <div class="tbq-intro__more">
  <section class="tbq-intro__part" aria-labelledby="the-exam">
  <h2 id="the-exam">What the exam looks like</h2>
  <p>${esc(e.facts)}</p>
  <p class="tbq-small">Source: ${e.links.map(([t, u]) => `<a href="${esc(u)}" rel="noopener">${esc(t)}</a>`).join(" · ")}, checked ${e.checked}. Formats change, so confirm on the official page.</p>
  </section>

  <section class="tbq-intro__part" aria-labelledby="subjects">
  <h2 id="subjects">Subjects and study guides</h2>
  ${weights}
  </section>

  <section class="tbq-intro__part" aria-labelledby="whats-in">
  <h2 id="whats-in">What is in it</h2>
  <ul>
   <li><strong>Study guides.</strong> One for each subject: where to focus for this exam, must-know facts, memory aids, compare tables, decision pathways and common traps. <a href="#/guides">Open the study guides</a>.</li>
   <li><strong>An exam simulation.</strong> ${esc(e.format.charAt(0).toUpperCase() + e.format.slice(1))}. It is TebScribe&#39;s own practice screen, not the official software.</li>
   <li><strong>Build your own test.</strong> Choose the subjects and question types, the number of questions, when to see the explanations, and whether a timer runs.</li>
   <li><strong>An explanation for every question.</strong> Why the answer is right, why each other choice is wrong, the high-yield points and what to review next.</li>
   <li><strong>Your own performance view.</strong> Accuracy by subject and question type, shown as a range, plus a study plan built from your exam date, the reviews that are due and the questions you missed.</li>
   <li><strong>Saved in this browser only.</strong> No account and no sign-up. Your answers and notes stay on this device, and you can export a backup file, move it to another device or delete everything at any time. Only if you accepted analytics on the site&#39;s cookie banner, the app also sends anonymous usage counts to Google Analytics (which questions were answered and whether correctly, test starts and finishes, reported questions, and the choices ticked on the feedback form), with no notes, written text or personal details. No ads, and we never sell your data.</li>
   <li><strong>Works offline.</strong> Add it to your home screen from the browser (<a href="#/install">how</a>). After the first visit it works without a connection, except in private windows.</li>
   <li><strong>${esc(e.extra[0])}</strong> ${e.extra[1]}</li>
  </ul>
  </section>

  <section class="tbq-intro__part" aria-labelledby="how-made">
  <h2 id="how-made">How the questions were made, and what this is not</h2>
  <ul>
   <li><strong>Drafted with AI, not yet physician-reviewed.</strong> All questions are original. An independent AI reader checked each one a second time. Unless a question says so, no physician has reviewed it yet, and it carries the label &ldquo;Draft: awaiting physician review&rdquo;. Drafts can contain mistakes: check anything that looks wrong against a current reference, and report it.</li>
${e.shared === undefined ? `   <li><strong>Shared questions.</strong> Some questions also appear in TebScribe&#39;s <a href="/IMG/practice/">USMLE practice</a>, where the same medicine is tested.</li>
` : e.shared ? `   <li><strong>Shared questions.</strong> ${e.shared}</li>
` : ""}   <li><strong>Not official.</strong> ${esc(e.trademark)}</li>
   <li><strong>Not real exam questions.</strong> Nothing here is copied or recalled from an actual examination.</li>
   <li><strong>Not a score predictor.</strong> The tool does not estimate your score or your chance of passing.</li>
   <li><strong>Not medical advice.</strong> It is for study practice only and must not be used to make decisions about patient care.</li>
  </ul>
  </section>
  </div>
 </section>
</main>

<div id="tbq-status" class="tbq-vh" role="status" aria-live="polite"></div>
<div id="tbq-overlays"></div>

<footer class="tbq-foot"><p>${esc(e.app)} by TebScribe is for study only and is not medical advice. ${esc(e.trademark)} <a href="/exams/">All exams</a> · <a href="/">TebScribe</a> · <a href="#" data-tb-consent-open>Your Privacy Choices</a></p></footer>

<script defer src="exam.js?v=${ASSET_V}"></script>
${JS.map((j) => `<script defer src="/exam-prep/js/${j}.js?v=${ASSET_V}"></script>`).join("\n")}
</body>
</html>
`);
}

// ---- 4. the list of every exam ----
const EX = { surgery: "Surgery residents", mcat: "Pre-medical students" };
const groups = [...new Set(EXAMS.map((e) => e.group))].map((g) => [g, EXAMS.filter((e) => e.group === g).map((e) => [`/${e.dir}/`, e.name, `${e.long}. ${counts[e.id]} questions, ${Object.keys(SYSTEMS[e.pool]).length} study guides, simulation: ${e.format.replace(/ \(.*/, "")}.`])]);
groups.push([EX.surgery, [["/surgery/", "ABSITE", "American Board of Surgery In-Training Examination. 817 questions, 17 study guides and a two-session simulation."]]]);
groups.push(["Medical students and international graduates", [["/IMG/practice/", "USMLE", "Step 1, Step 2 CK and Step 3 practice with full-length exams."]]]);
groups.push([EX.mcat, [["/mcat/", "MCAT", "Full-length simulator and a CARS trainer."]]]);
const hub = { dir: "exams", title: "Free Exam Practice: Nurses, PAs, NPs, Residents | TebScribe", desc: "Free practice questions and study guides for the NCLEX, CEN, CMSRN, PANCE, PANRE, AANP and ANCC FNP, IM-ITE, ABIM, ABSITE, USMLE and MCAT. No cost." };
out(join(ROOT, "exams", "index.html"), `${head(hub)}
${ld({ "@context": "https://schema.org", "@type": "CollectionPage", name: "Free medical exam practice by TebScribe", url: "https://tebscribe.com/exams/", description: hub.desc, isPartOf: { "@type": "WebSite", name: "TebScribe", url: "https://tebscribe.com/" }, mainEntity: { "@type": "ItemList", itemListElement: groups.flatMap((g) => g[1]).map((x, i) => ({ "@type": "ListItem", position: i + 1, name: x[1] + " practice", url: "https://tebscribe.com" + x[0] })) } })}
${site.replace("<script defer", `<script defer src="/tb-track.js?v=1"></script>\n<script defer`)}
<link rel="stylesheet" href="/exam-prep/css/practice.css?v=${ASSET_V}" />
<link rel="stylesheet" href="/exam-prep/css/guides.css?v=${ASSET_V}" />
</head>
<body>
<main>
 <div class="tbq-page tbq-page--wide tbq-stack--lg">
  <header class="tbq-stack--sm">
   <p class="tbq-crumb"><a href="/">&larr; TebScribe</a></p>
   <h1 class="tbq-h1">Free exam practice, by who you are</h1>
   <p class="tbq-lede">Original practice questions with an explanation for every choice, timed simulations and study guides. No sign-up, no ads, no cost. Choose your exam.</p>
  </header>
${groups.map(([g, list]) => `  <section class="tbq-stack">
   <h2 class="tbq-h2">${esc(g)}</h2>
   <ul class="tbg-grid">
${list.map(([u, n, d]) => `    <li><a class="tbq-card tbq-card--link tbg-card" href="${u}"><span class="tbg-card__t">${esc(n)}</span><span class="tbq-small tbq-muted">${esc(d)}</span></a></li>`).join("\n")}
   </ul>
  </section>`).join("\n")}
  <p class="tbq-small tbq-muted">Questions are drafted with AI assistance and labelled drafts until a physician has reviewed them. For study only, not medical advice. TebScribe is independent: none of the organizations that own these exams is affiliated with, sponsors or endorses this site.</p>
 </div>
</main>
<footer class="tbq-foot"><p><a href="/">TebScribe</a> · <a href="/apps.html">All apps</a> · <a href="#" data-tb-consent-open>Your Privacy Choices</a></p></footer>
</body>
</html>
`);
if (skipped.length) console.log("skipped: " + skipped.join(", "));
console.log("questions per exam " + JSON.stringify(counts));
