/* views.js — dashboard views for /pa-np/ (PA & NP Boards Practice): home, build, stats, plan, browse, settings, help.
 * Classic deferred script, loaded after store.js and app.js. No dependencies. Every number shown comes from
 * TBQ.store; every learner- or file-supplied string is rendered as text (ui.el never sets innerHTML).
 *
 * Links out to the test screens owned by exam.js: #/exam/<id> #/results/<id> #/review/<id> #/question/<id>.
 * Deep link into the test builder (used by "practice this" buttons):
 *   #/build?step=qe&mode=timed&timer=on&pool=incorrect&systems=hpb,breast&disciplines=management&tags=<tag>
 *          &difficulty=2,3&count=20&fileId=<file>.json&day=<id>   (day: only for an exam whose manifest layout has days; the QE has none)
 *   mode: tutor (explanations after each question) | timed (explanations at the end) | exam;  timer: on | off (not for
 *   exam). Without timer, tutor starts untimed and timed starts with a clock.
 *   pool: all | unused | incorrect ("Wrong on my last try") | missed ("Ever answered wrong") | flagged | due
 *   areas=system:hpb,discipline:management   any-of area filter (the weakest-areas preset fills it)
 *   preset=simulation|system|subject|weakest|missed   applies a "How do you want to practice?" choice (see waysData):
 *     simulation = exam mode, all systems, as many blocks as the bank supports (up to the official length);
 *     system / subject = that chip group, scrolled to and focused; weakest = TBQ.store.weakestFilter (prefer missed);
 *     missed = pool missed (add pool=incorrect for "only wrong on my last try"). Tests started from a preset pass
 *     createSession({ source }) for practice_test_start (simulation | system | subject | weakest | missed).
 * Home and the builder both show the chooser; on Home "My weakest areas" starts at once with the last builder choices.
 * Performance drill-down (#/stats?area=system:hpb&step=qe) and the High-yield review (#/highyield) are in learn.js.
 * Study guides (#/guides, #/guides/<system id>) are in guides.js; this file only links to them.
 * WORDS ON SCREEN: the store's "systems" are shown as "subjects" (Breast, Vascular, ...) and its "disciplines" as
 * "question types" (Applied science, Clinical management, ...). Ids, routes and analytics values keep the store's names
 * (preset=system = by subject; preset=subject = by question type).
 * Opening the app on one exam (this app has one, "qe"; the code still takes the list from the store):
 *   /pa-np/?step=qe            app home with that exam chosen (the parameter is removed from the address)
 *   #/build?step=qe              the builder on that exam; also remembers the exam
 *   #/start/qe                   remembers the exam, starts a 10-question tutor test and opens it
 * "Remembering the exam" = prefs step + statsStep, so Home, New test, Performance and (without a saved plan) Study
 * plan all open on it. The list of exams always comes from TBQ.store.taxonomy().steps; nothing here names one.
 * Device-only UI memory (last-used builder choices, chosen step) lives in localStorage "tbpn.v1.ui".
 */
(function () {
  "use strict";
  var T = (window.TBQ = window.TBQ || {}), ui = T.ui, S = T.store;
  // The one sentence about usage counts (js/analytics.js), used in Settings and Help. Keep it in step with index.html.
  // (This app has no email sign-up and no sync, so there is no sentence about those.)
  var USAGE_NOTE = "Only if you accepted analytics on the site's cookie banner, the app also sends anonymous usage counts to Google Analytics (which questions were answered and whether correctly, test starts and finishes, reported questions, and the choices ticked on the feedback form), with no notes, written text or personal details.";
  // "Tell us what you need" (js/feedback.js, #/feedback): a quiet one-line link, or nothing if that script did not load.
  function fbLine(lead, placement) { return T.feedback && typeof T.feedback.line === "function" ? T.feedback.line(lead, placement) : null; }
  if (!ui || !S) return;
  var h = ui.el, uid = 0, MIN_N = 8, PAGE = 25;
  var CAVEAT = "From the certifying boards (nccpa.net, nursingworld.org, aanpcert.org), checked December 31, 2026.";
  var MULTS = [1, 1.25, 1.5, 2];

  /* ───────────── small helpers ───────────── */
  function plural(n, w, many) { return n + " " + (n === 1 ? w : many || w + "s"); }
  function pct(x) { return ui.fmtPct(x); }
  function css(x) { return Math.max(0, Math.min(100, Math.round(x * 1000) / 10)) + "%"; }
  function rangeText(iv) { return iv ? pct(iv[0]) + " to " + pct(iv[1]) : "no range yet"; }
  function mins(sec) {
    var m = Math.round(sec / 60), hh = Math.floor(m / 60), r = m % 60;
    if (m < 1) return plural(Math.round(sec), "second");
    return (hh ? plural(hh, "hour") + (r ? " " : "") : "") + (r || !hh ? plural(r, "minute") : "");
  }
  /* exact: "7 minutes 30 seconds", "1 hour 5 minutes" (the builder's time summary must not round 7:30 up to 8 minutes) */
  function dur(sec) {
    sec = Math.round(sec);
    var hh = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60, out = [];
    if (hh) out.push(plural(hh, "hour"));
    if (m) out.push(plural(m, "minute"));
    if (s || !out.length) out.push(plural(s, "second"));
    return out.join(" ");
  }
  function secs(s) { return s == null || !isFinite(s) ? "–" : Math.round(s) + " s"; }
  function multLabel(m) { return m + "×"; }
  function modeName(mode, timed) { return typeof S.modeLabel === "function" ? S.modeLabel(mode, timed) : S.label("mode", mode); }
  function dayDate(day) { var p = String(day).split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function fmtDay(day, o) { try { return dayDate(day).toLocaleDateString("en", o || { weekday: "short", day: "numeric", month: "short" }); } catch (e) { return day; } }
  function fmtDate(ms) { try { return new Date(ms).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return ""; } }
  function today() { return S.util.dayKey(Date.now()); }
  function prefs() { try { var v = JSON.parse(localStorage.getItem("tbpn.v1.ui") || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
  function savePrefs(patch) { try { var p = prefs(); Object.keys(patch).forEach(function (k) { p[k] = patch[k]; }); localStorage.setItem("tbpn.v1.ui", JSON.stringify(p)); } catch (e) {} }
  function stepIds() { return S.taxonomy().steps.map(function (s) { return s.id; }); }
  function defaultStep() {
    var p = prefs().step, plan = S.getPlan(), steps = S.taxonomy().steps, ids = stepIds();
    if (ids.indexOf(p) > -1) return p;
    if (plan && plan.step && ids.indexOf(plan.step) > -1) return plan.step;
    /* nothing chosen yet: the first exam that has questions */
    var first = steps.filter(function (s) { return s.count > 0; })[0];
    return first ? first.id : ids[0];
  }
  /* the learner (or a ?step= / #/start link) picked an exam: Home, New test, Performance and Plan follow it */
  function chooseExam(step) { if (stepIds().indexOf(step) > -1) { savePrefs({ step: step, statsStep: step }); return true; } return false; }
  /* /pa-np/?step=qe : read once, drop it from the address, apply when the first view renders (bank loaded) */
  var pendingExam = null;
  try {
    var sp0 = new URLSearchParams(location.search);
    pendingExam = sp0.get("step");
    if (pendingExam !== null) { sp0.delete("step"); var rest0 = sp0.toString(); history.replaceState(history.state, "", location.pathname + (rest0 ? "?" + rest0 : "") + location.hash); }
  } catch (e) {}
  function consumeExam() { if (pendingExam) { var v = pendingExam; pendingExam = null; chooseExam(v); } }
  function noQs(step) { return "No " + S.label("step", step) + " questions are loaded yet."; }
  /* segmented-control options for the exams; an exam without questions says so instead of showing a bare 0 */
  function stepOpts(withCounts) {
    return S.taxonomy().steps.map(function (s) { return { id: s.id, label: s.label + (!s.count ? " (no questions yet)" : withCounts ? " (" + countLabel(s) + ")" : "") }; });
  }
  function listWords(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  /* links to each exam's own page (manifest.steps[].page). The QE has no such page here, so this returns null. */
  function examLinks(lead) {
    var pages = S.taxonomy().steps.filter(function (s) { return s.page; });
    if (!pages.length) return null;
    return h("nav.tbq-exams", { "aria-label": "Exam pages" }, h("span.tbq-muted", null, lead || "About each exam:"),
      pages.map(function (s) { return h("a", { href: s.page }, s.label); }));
  }
  /* "134 + 3 imported": built-in questions and the learner's own imported ones are never added up silently */
  function countLabel(x) { return x.customCount ? (x.builtInCount ? x.builtInCount + " + " : "") + x.customCount + " imported" : String(x.count); }
  function importedNote(x) { return x.customCount ? "Includes " + x.customCount + " you imported" : ""; }
  function perQuestion(step) { var e = examCfg(step); return e && e.blockSize ? Math.round(e.blockSeconds / e.blockSize) : 72; }
  function manifest() { var b = S.bank(); return (b && b.manifest) || {}; }
  function examCfg(step, day) { return typeof S.examConfig === "function" ? S.examConfig(step, day) : null; }
  function page(root, mod) { var p = h("div.tbq-page.tbq-stack--lg" + (mod ? ".tbq-page--" + mod : "")); root.appendChild(p); return p; }
  function card(title, kids) {
    var c = h("section.tbq-card.tbq-card--flat.tbq-stack", null, title ? h("h2.tbq-card__title", null, title) : null);
    (kids || []).forEach(function (k) { if (k) c.appendChild(typeof k === "string" ? h("p", null, k) : k); });
    return c;
  }
  function p(text, cls) { return h("p" + (cls ? "." + cls.split(" ").join(".") : ""), null, text); }
  function small(text) { return h("p.tbq-small.tbq-muted", null, text); }
  function btn(label, kind, onclick, icon) { return h("button.tbq-btn.tbq-btn--" + (kind || "secondary"), { type: "button", onclick: onclick }, icon ? ui.icon(icon, { size: 18 }) : null, label); }
  function link(label, href, kind, icon) { return h("a.tbq-btn.tbq-btn--" + (kind || "secondary"), { href: href }, icon ? ui.icon(icon, { size: 18 }) : null, label); }
  function stat(label, value, sub) { return h("div.tbq-stat", null, h("div.tbq-stat__label", null, label), h("div.tbq-stat__value", null, value), sub ? h("div.tbq-stat__sub", null, sub) : null); }
  function meter(iv, acc, label) {
    if (!iv) return null;
    return h("span.tbq-meter", { role: "img", "aria-label": label + ": likely range " + rangeText(iv), style: { "--tbq-lo": css(iv[0]), "--tbq-hi": css(iv[1]) } },
      h("span.tbq-meter__band"), acc == null ? null : h("span.tbq-meter__mark", { style: { "--tbq-at": css(acc) } }));
  }
  function seg(legend, opts, value, onChange, hint) {
    var name = "tbqv-r" + (++uid), box = h("div.tbq-seg"), inputs = [];
    opts.forEach(function (o) {
      var inp = h("input", { type: "radio", name: name, value: String(o.id), checked: o.id === value });
      inp.addEventListener("change", function () { if (inp.checked) onChange(o.id); });
      inputs.push({ id: o.id, el: inp });
      box.appendChild(h("label", null, inp, h("span", null, o.label)));
    });
    var hintEl = h("span.tbq-hint", null, hint || "");
    var fs = h("fieldset.tbq-field", null, h("legend", null, legend), box, hintEl);
    fs.set = function (v) { inputs.forEach(function (i) { i.el.checked = i.id === v; }); };
    fs.hint = function (t) { hintEl.textContent = t || ""; };
    return fs;
  }
  function stepper(label, value, min, max, step, onChange, o) {
    o = o || {};
    var id = "tbqv-n" + (++uid), cur = value, lim = { min: min, max: max };
    var input = h("input", { type: "number", id: id, inputmode: "numeric", min: min, max: max, step: step, value: String(value) });
    var minus = h("button", { type: "button", "aria-label": "Fewer: " + label }, "−"), plus = h("button", { type: "button", "aria-label": "More: " + label }, "+");
    function set(v, quiet) {
      v = Math.round(Number(v));
      if (!isFinite(v)) v = cur;
      v = Math.max(lim.min, Math.min(lim.max, v));
      cur = v; input.value = String(v);
      minus.disabled = v <= lim.min; plus.disabled = v >= lim.max;
      if (!quiet) onChange(v);
    }
    minus.addEventListener("click", function () { set(cur - step); });
    plus.addEventListener("click", function () { set(cur + step); });
    input.addEventListener("change", function () { set(input.value); });
    var hintEl = h("span.tbq-hint", null, o.hint || "");
    var f = h("div.tbq-field", null, h("label.tbq-label", { for: id }, label),
      h("div.tbq-row", null, h("div.tbq-stepper", null, minus, input, plus), o.unit ? h("span.tbq-muted", null, o.unit) : null, o.after || null), hintEl);
    f.set = function (v) { set(v, true); };
    f.limits = function (mn, mx) { lim.min = mn; lim.max = Math.max(mn, mx); input.min = mn; input.max = lim.max; set(cur, true); };
    f.hint = function (t) { hintEl.textContent = t || ""; };
    f.value = function () { return cur; };
    set(value, true);
    return f;
  }
  function check(label, checked, onChange) {
    var inp = h("input", { type: "checkbox", checked: !!checked });
    inp.addEventListener("change", function () { onChange(inp.checked); });
    var l = h("label.tbq-choice", null, inp, h("span", null, label));
    l.input = inp;
    return l;
  }
  function select(label, opts, value, onChange, hint) {
    var id = "tbqv-s" + (++uid), sel = h("select.tbq-select", { id: id });
    function fill(list, v) {
      sel.textContent = "";
      list.forEach(function (o) { sel.appendChild(h("option", { value: o.id, selected: String(o.id) === String(v) }, o.label)); });
      sel.value = String(v);
      if (sel.selectedIndex < 0) sel.selectedIndex = 0;
    }
    fill(opts, value);
    sel.addEventListener("change", function () { onChange(sel.value); });
    var f = h("div.tbq-field", null, h("label.tbq-label", { for: id }, label), sel, hint ? h("span.tbq-hint", null, hint) : null);
    f.fill = fill; f.sel = sel;
    return f;
  }
  function startTest(ctx, opts) {
    var r = S.createSession(opts);
    if (!r || !r.ok) { ui.toast((r && r.message) || "The test could not be started.", { kind: "error" }); return false; }
    if (r.persisted === false) ui.toast("This test could not be saved on this device. Storage may be full. Export a backup in Settings.", { kind: "warning", timeout: 0 });
    /* an exam simulation's last block is simply shorter (the builder already says how many questions it has) */
    else if (r.shortfall > 0 && r.session.mode !== "exam") ui.toast("Only " + plural(r.session.qids.length, "question") + " matched, so this test is shorter than you asked for.", { kind: "info" });
    ctx.go("/exam/" + r.session.id);
    return true;
  }
  /* Full-length practice exams (manifest exam days with a form tag), one group per exam (PANCE, FNP): on Home for everyone */
  function boardsCard(ctx, id) {
    var groups = stepIds().map(function (step) {
      var ex = examCfg(step), days = ex ? ex.days.filter(function (d) { return d.tag && d.count; }) : [];
      if (!days.length) return null;
      return h("div.tbq-stack--sm.tbqv-formgroup", null, h("h3.tbq-h3", null, S.label("step", step)), days.map(function (d) {
        var shape = d.blocks > 1 ? plural(d.blocks, "block") + " of " + mins(d.blockSeconds) + (d.breakSeconds ? ", up to " + mins(d.breakSeconds) + " of breaks" : "") : "one " + mins(d.blockSeconds) + " session";
        return h("div.tbqv-form", null,
          h("div", null, h("strong", null, d.label), h("span.tbq-small.tbq-muted", null, " · " + plural(d.items || d.count, "question") + ", " + shape)),
          h("div.tbq-row", null,
            btn("Start full exam", "primary", function () { startTest(ctx, { step: step, mode: "exam", day: d.id, label: S.label("step", step) + " " + d.label + ": full simulation", source: "simulation" }); }, "play"),
            btn("Tutor mode", "secondary", function () { startTest(ctx, { step: step, mode: "tutor", tags: [d.tag], count: Math.min(40, d.count), label: S.label("step", step) + " " + d.label + ": tutor set" }); })));
      }));
    }).filter(Boolean);
    return h("section.tbq-card.tbq-stack--sm.tbqv-boards", { "aria-labelledby": id },
      h("h2.tbq-card__title", { id: id }, "Full-length practice exams"),
      groups.length ? p("Each practice exam is a complete form built to the published content blueprint and timed like the real exam. Tutor mode gives 40 questions from that form with explanations after each answer.", "tbq-small") : p("The full practice exams are still loading or being written.", "tbq-small tbq-muted"),
      groups);
  }
  function storageBanner() {
    var info = S.storageInfo(), d = S.diagnostics();
    if (!info.persistent) return ui.banner("warning", "This browser is not letting the app save to this device (private browsing can cause this). Your answers will be lost when you close this tab.");
    if (d.lost && d.lost.length) return ui.banner("warning", "Some saved data on this device could not be read and was skipped. If you have a backup file, you can import it in Settings.");
    return null;
  }
  function poolCount(c, pool) { return pool === "all" ? c.total : c[pool] || 0; }
  function buildHref(o) {
    var parts = [];
    Object.keys(o).forEach(function (k) { if (o[k] != null && o[k] !== "") parts.push(k + "=" + encodeURIComponent(o[k])); });
    return "#/build" + (parts.length ? "?" + parts.join("&") : "");
  }
  /* is the automatic report review service switched on (js/report.js)? Without it, reports go by email. */
  function reviewOn() { try { return !!(T.report && typeof T.report.configured === "function" && T.report.configured()); } catch (e) { return false; } }
  /* How the questions are made. Keep in step with index.html (one plain paragraph everywhere). */
  var REVIEW_NOTE = "All questions are original. They were drafted with AI assistance. No physician, PA or NP has reviewed them yet. Questions will be marked when a clinician reviews them.";
  function draftNote() {
    return REVIEW_NOTE + " If something looks wrong, check it against a current reference and report it.";
  }
  /* The required trademark line. Keep it word for word, in step with index.html and manifest.json. */
  var TRADEMARK = "PANCE is a registered trademark of the National Commission on Certification of Physician Assistants (NCCPA). ANCC is a registered trademark of the American Nurses Credentialing Center. Neither organization, nor the Nurse Practitioner Certification Board (NPCB), is affiliated with or sponsors or endorses this site.";
  /* The PANCE and FNP formats, checked on the boards' websites. Keep in step with data/manifest.json (exam note) and index.html. */
  var FORMAT_CHECKED = "checked December 31, 2026";
  var OUTLINES = { pance: "https://www.nccpa.net/pance-content-blueprint/", fnp: "https://www.nursingworld.org/our-certifications/family-nurse-practitioner/" };
  function outlineUrl(step) { return OUTLINES[step] || OUTLINES.pance; }
  var FORMAT_LINKS = [["PANCE (NCCPA)", "https://www.nccpa.net/become-certified/"], ["PANCE content blueprint", OUTLINES.pance], ["FNP-BC (ANCC)", OUTLINES.fnp], ["FNP (NPCB)", "https://www.aanpcert.org/certify/exam-overview/"]];
  var EXAM_FACTS = {
    pance: "The PANCE (Physician Assistant National Certifying Examination) is the certification exam for new physician assistants, given by the NCCPA year-round at Pearson test centers. It has 300 multiple-choice questions in 5 blocks of 60, with 60 minutes per block, 45 minutes of break time to use between blocks as you choose, and a 15-minute tutorial. Content follows the 2025 blueprint: 15 content areas led by cardiovascular (11%), pulmonary (9%), gastrointestinal and musculoskeletal (8% each), and 7 task areas such as formulating the most likely diagnosis (18%), history and physical exam (16%), clinical intervention (16%) and pharmacotherapy (15%). 12 to 15% of questions involve children and 8 to 10% cover general surgery.",
    fnp: "Family nurse practitioners certify with one of two boards. The NPCB (formerly AANPCB) FNP exam has 150 multiple-choice questions (135 scored) in 3 hours, organized by practice domain (assess 32%, diagnose 27%, plan 27%, evaluate 15%) across the life span, with about 30% older adults. The ANCC FNP-BC exam has 175 questions (150 scored) in 3.5 hours, organized by domain (assessment 17%, diagnosis 17%, planning 19%, implementation 33%, evaluation 13%) with body systems, drug classes and age groups as secondary classifications. Both use four answer options. This app's FNP practice exams have 175 questions; the 150-question format uses 150 of them."
  };
  function examFacts(step) { return step ? EXAM_FACTS[step] || "" : stepIds().map(function (st) { return EXAM_FACTS[st]; }).filter(Boolean).join(" "); }
  /* "Study guides" (js/guides.js, #/guides and #/guides/<system id>): one guide per subject */
  var GUIDES_TEXT = "One guide for each subject: must-know facts, memory aids, compare tables, decision pathways and common traps.";
  function guideHref(systemId) { return "#/guides" + (systemId ? "/" + encodeURIComponent(systemId) : ""); }
  function guidesCard(id) {
    return h("section.tbq-card.tbq-card--flat.tbq-stack--sm.tbqv-guides", { "aria-labelledby": id, "data-tbqv-guides": "" }, h("h2.tbq-card__title", { id: id }, "Study guides"),
      p(GUIDES_TEXT), h("div.tbq-row", null, link("Open the study guides", guideHref(), "secondary", "book")));
  }
  function formatSource(lead) {
    return h("p.tbq-small.tbq-muted", null, (lead || "Exam formats from the certifying boards, " + FORMAT_CHECKED + ":") + " ",
      FORMAT_LINKS.map(function (l, i) { return [i ? " · " : "", h("a", { href: l[1], rel: "noopener" }, l[0])]; }), ".");
  }

  /* ───────────── "How do you want to practice?" (Home and the builder) ─────────────
     Five ways in, with live counts for one exam. Each returns { id, title, n (badge), sub, off (reason when it cannot
     be used), alt: { label, id } (a secondary choice), weak (store.weakestFilter result) }. The caller decides what a
     pick does: Home opens the builder preset (#/build?preset=<id>) or starts directly; the builder applies the preset. */
  var WAYS = ["simulation", "system", "subject", "weakest", "missed"];
  function areaIds(step, kind) { var list = kind === "systems" ? S.taxonomy().systems : S.taxonomy().disciplines; return list.filter(function (x) { var f = { step: step }; f[kind] = [x.id]; return S.counts(f).total > 0; }); }
  function simBlocks(step, ex, total) { return ex ? Math.max(1, Math.min(ex.blocks, Math.ceil(total / ex.blockSize))) : 0; }
  function weakOf(step) { return typeof S.weakestFilter === "function" ? S.weakestFilter(step, { areas: 3, minN: MIN_N }) : { enough: false, minN: MIN_N, message: "", areas: [] }; }
  function lastChoices() {
    var b = prefs().build || {}, mode = b.mode === "timed" ? "timed" : "tutor";
    return { mode: mode, timer: typeof b.timer === "boolean" ? b.timer : mode === "timed" };
  }
  function choiceWords(c) { return (c.mode === "timed" ? "explanations at the end" : "explanations after each question") + ", " + (c.timer ? "timer on" : "no timer"); }
  function waysData(step) {
    var all = S.counts({ step: step }), ex = examCfg(step, ""), name = S.label("step", step), none = all.total ? null : noQs(step);
    var sys = areaIds(step, "systems"), sub = areaIds(step, "disciplines"), weak = weakOf(step), last = lastChoices();
    var blocks = simBlocks(step, ex, all.total), nq = ex ? Math.min(all.total, blocks * ex.blockSize) : 0, out = [];
    out.push({ id: "simulation", title: "Full simulated exam", n: ex && all.total ? plural(blocks, "block") : "",
      sub: !ex ? "" : blocks >= ex.blocks ? plural(blocks, "timed block") + " of up to " + ex.blockSize + " questions, " + mins(ex.blockSeconds) + " each, with break time. Like test day."
        : plural(blocks, "timed block") + " (" + plural(nq, "question") + "), " + mins(ex.blockSeconds) + " each, with break time. The real exam has " + ex.blocks + "; the bank has enough " + name + " questions for " + blocks + " so far.",
      short: !ex ? "" : blocks >= ex.blocks ? "Timed blocks with breaks, like test day." : blocks + " of " + ex.blocks + " blocks: what the bank has so far.",
      off: none || (ex ? null : "Exam simulation is not set up for " + name + " yet.") });
    out.push({ id: "system", title: "By subject", n: plural(sys.length, "subject"),
      sub: "Choose one or more, such as " + listWords(sys.slice(0, 2).map(function (x) { return x.label; })) + ". As practice, or as a timed simulation.", short: "Pick subjects. Practice or a timed simulation.", off: none });
    out.push({ id: "subject", title: "By question type", n: plural(sub.length, "question type"),
      sub: "Choose one or more, such as " + listWords(sub.slice(0, 2).map(function (x) { return x.label; })) + ". As practice, or as a timed simulation.", short: "Pick question types. Practice or a timed simulation.", off: none });
    out.push({ id: "weakest", title: "My weakest areas", n: weak.enough ? plural(weak.count, "question") : "", weak: weak,
      sub: weak.enough ? listWords(weak.areas.map(function (a) { return a.label + " (" + pct(a.accuracy) + ")"; })) + ". " + plural(Math.min(20, weak.count), "question") + " in one tap, new and missed ones first; " + choiceWords(last) + "." : "",
      short: weak.enough ? listWords(weak.areas.map(function (a) { return a.label; })) + ". Starts at once." : "",
      off: none || (weak.enough ? null : "Answer at least " + weak.minN + " questions in an area to find your weakest."),
      alt: !none && !weak.enough ? { id: "mixed", label: "Start a mixed test instead" } : null });
    out.push({ id: "missed", title: "Everything I got wrong", n: all.missed ? plural(all.missed, "question") : "",
      sub: "Every " + name + " question you have answered wrong at least once, even if you got it right later.",
      short: "Wrong at least once, even if right later.",
      off: none || (all.missed ? null : "Nothing answered wrong yet. Questions you miss collect here."),
      alt: all.incorrect ? { id: "incorrect", label: "Only wrong on my last try (" + all.incorrect + ")" } : null });
    return out;
  }
  /* the chooser itself; onPick(id) for a usable choice, onPick(alt.id) for a secondary one; pressed = selected id (builder) */
  function waysBox(step, onPick, o) {
    o = o || {};
    var box = h("div.tbqv-ways" + (o.compact ? ".tbqv-ways--compact" : ""), { role: "group", "aria-label": "How do you want to practice?" });
    waysData(step).forEach(function (w) {
      var off = !!w.off, main = h("button.tbqv-way__main", { type: "button", "data-way": w.id, "aria-disabled": off ? "true" : null, "aria-pressed": o.pressable ? String(o.pressed === w.id) : null },
        h("span.tbqv-way__head", null, h("span.tbqv-way__title", null, w.title), w.n && !off ? h("span.tbqv-way__n", null, w.n) : null),
        h("span.tbqv-way__sub", null, off ? w.off : o.compact && w.short ? (o.pressable ? w.short.replace(" Starts at once.", "") : w.short) : w.sub));
      main.addEventListener("click", function () { if (off) { if (o.announce) o.announce(w.off); return; } onPick(w.id, w); });
      var alt = w.alt ? h("button.tbq-btn.tbq-btn--quiet.tbq-btn--sm.tbqv-way__alt", { type: "button", "data-way-alt": w.alt.id }, w.alt.label) : null;
      if (alt) alt.addEventListener("click", function () { onPick(w.alt.id, w); });
      box.appendChild(h("div.tbqv-way" + (off ? ".tbqv-way--off" : ""), { "data-way-card": w.id }, main, alt));
    });
    return box;
  }
  /* Home: what a pick does. Simulation, system, subject and "everything wrong" open the builder preset; weakest starts at once. */
  function homePick(ctx, step) {
    return function (id, w) {
      if (id === "weakest") {
        var wk = w.weak, last = lastChoices();
        startTest(ctx, Object.assign({}, wk.filter, { mode: last.mode, timer: last.timer, count: Math.min(20, wk.count), prefer: "missed", label: wk.label, source: "weakest" }));
      } else if (id === "mixed") {
        var l2 = lastChoices(), n = Math.min(20, S.counts({ step: step }).total);
        startTest(ctx, { step: step, mode: l2.mode, timer: l2.timer, count: n, label: S.label("step", step) + " mixed test" });
      } else if (id === "incorrect") ctx.go(buildHref({ step: step, preset: "missed", pool: "incorrect" }).slice(1));
      else ctx.go(buildHref({ step: step, preset: id }).slice(1));
    };
  }

  /* ───────────── home ───────────── */
  function quickStarts(ctx, step, set, timerPref) {
    var all = S.counts({ step: step }), box = h("div.tbq-grid.tbqv-quick");
    var perQ = set.secondsPerQuestion * set.timeMultiplier, ex = examCfg(step), stepLabel = S.label("step", step);
    function timeNote(n) { return mins(n * perQ) + (set.timeMultiplier !== 1 ? " with your " + multLabel(set.timeMultiplier) + " extra time" : ""); }
    /* the Timer choice above the tiles: "suggested" keeps each tile's own default */
    function tm(suggested) { return timerPref === "on" ? true : timerPref === "off" ? false : suggested; }
    function clockNote(n, suggested) { return tm(suggested) ? "Timer on: " + timeNote(n) + "." : "No timer."; }
    function tile(title, sub, n, why, action) {
      var off = n <= 0;
      var b = h("button.tbq-card.tbq-card--flat.tbq-card--link.tbqv-tile", { type: "button", "aria-disabled": off ? "true" : null },
        h("span.tbqv-tile__title", null, title), h("span.tbqv-tile__sub", null, off ? why : sub));
      b.addEventListener("click", function () { if (off) ctx.announce(why); else action(); });
      box.appendChild(b);
    }
    if (!all.total) {
      box.appendChild(h("div.tbq-card.tbq-card--flat.tbq-stack--sm.tbqv-none", null, h("p", null, h("strong", null, noQs(step))),
        p("Questions are still being added. You can also import your own question set in Settings.", "tbq-muted")));
      return box;
    }
    var n20 = Math.min(20, all.total), n10 = Math.min(10, all.total), nDue = Math.min(20, all.due), nBad = Math.min(20, all.incorrect);
    tile(n20 + " questions, timed", "A short mixed block. Mixed subjects, explanations at the end. " + clockNote(n20, true), n20, "No " + stepLabel + " questions are loaded.",
      function () { startTest(ctx, { step: step, mode: "timed", timer: tm(true), count: n20, label: stepLabel + (tm(true) ? " timed block" : " untimed block") }); });
    tile(n10 + "-question micro-block", "For a gap between cases. Explanations at the end. " + clockNote(n10, true), n10, "No " + stepLabel + " questions are loaded.",
      function () { startTest(ctx, { step: step, mode: "timed", timer: tm(true), count: n10, label: stepLabel + " micro-block" }); });
    var a = h("a.tbq-card.tbq-card--flat.tbq-card--link.tbqv-tile", { href: buildHref({ step: step, mode: "exam" }) },
      h("span.tbqv-tile__title", null, "Exam simulation"),
      h("span.tbqv-tile__sub", null, ex ? (ex.days.length ? listWords(ex.days.map(function (d) { return d.short; })).replace(/ and /, " or ") + ". " : "") + "Blocks of up to " + ex.blockSize + " questions, " + mins(ex.blockSeconds) + " each, with break time, as on the real exam. You choose how many blocks." : "Blocks with breaks. You choose how many."));
    if (ex) box.appendChild(a);
    tile("Review due", plural(all.due, stepLabel + " question") + " due today. Spaced review brings back what you are about to forget. " + clockNote(nDue, false), nDue,
      "No " + stepLabel + " questions are due today. Questions you answer come back here later.", function () { startTest(ctx, { step: step, mode: "tutor", timer: tm(false), pool: "due", count: nDue, label: "Review due" }); });
    tile("Retry my incorrects", plural(all.incorrect, stepLabel + " question") + " you missed last time. " + clockNote(nBad, false), nBad,
      "No missed questions for " + stepLabel + " right now.", function () { startTest(ctx, { step: step, mode: "tutor", timer: tm(false), pool: "incorrect", count: nBad, label: "Retry incorrects" }); });
    return box;
  }
  function sessionRow(ctx, s, rerender) {
    var done = s.status === "finished";
    var meta = [modeName(s.mode, s.timed), s.step ? S.label("step", s.step) : null, fmtDate(s.createdAt)].filter(Boolean).join(" · ");
    var score = done ? (s.correct != null ? s.correct + " of " + s.count + " correct (" + pct(s.accuracy) + ")" : "Finished")
      : (s.status === "paused" ? "Paused" : "Not finished") + ": " + s.answered + " of " + s.count + " answered";
    var name = s.label || "Test";
    var actions = done
      ? [h("a.tbq-btn.tbq-btn--secondary.tbq-btn--sm", { href: "#/results/" + s.id, "aria-label": "Results: " + name + ", " + fmtDate(s.createdAt) }, "Results"),
         h("a.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { href: "#/review/" + s.id, "aria-label": "Review answers: " + name + ", " + fmtDate(s.createdAt) }, "Review")]
      : [h("a.tbq-btn.tbq-btn--secondary.tbq-btn--sm", { href: "#/exam/" + s.id, "aria-label": "Resume: " + name }, "Resume"),
         h("button.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { type: "button", "aria-label": "Delete unfinished test: " + name, onclick: function () {
           ui.confirm("This deletes the unfinished test \"" + name + "\". Answers you already submitted in it stay in your history.", { title: "Delete this unfinished test?", okLabel: "Delete test", danger: true })
             .then(function (ok) { if (ok) { S.deleteSession(s.id); ctx.announce("Test deleted."); rerender(); } });
         } }, "Delete")];
    return h("li.tbqv-item", null, h("div.tbqv-item__main", null, h("div.tbqv-item__title", null, name), h("div.tbq-small.tbq-muted", null, meta), h("div.tbq-small", null, score)), h("div.tbq-row", null, actions));
  }
  /* " · Timed · 3 of 10 answered", without repeating what the test's name already says ("Timed · 10 questions") */
  function resumeMeta(active, answered) {
    var mode = modeName(active.mode, active.timed), label = String(active.label || "").toLowerCase();
    var parts = [mode && label.indexOf(String(mode).toLowerCase()) < 0 ? mode : null, answered + " of " + active.qids.length + " answered", active.status === "paused" ? "paused" : null];
    return parts.filter(Boolean).map(function (x) { return " · " + x; }).join("");
  }
  function bankLine() {
    return S.taxonomy().steps.map(function (s) { var c = S.counts({ step: s.id }); return s.label + ": " + plural(c.total, "question") + (s.customCount ? " (" + s.customCount + " imported by you)" : "") + ", " + c.unused + " unused"; }).join(". ") + ".";
  }
  function renderHome(root, params, ctx) {
    var st = S.stats(), sessions = S.listSessions(), set = S.getSettings(), step = defaultStep();
    var rerender = function () { ctx.go(params.path); };
    var stale = ctx.intro && ctx.intro.querySelector("[data-tbqv-cta]");
    if (stale) stale.remove();

    if (!sessions.length && !st.firstAttempt.n && !st.used) {
      /* first visit: the static intro stays, with one clear action under its first paragraph */
      var pick = step, total = function () { return Math.min(10, S.counts({ step: pick }).total); };
      var go = btn("Start 10 practice questions", "primary", function () {
        if (!total()) { ui.toast(noQs(pick), { kind: "info" }); return; }
        savePrefs({ step: pick });
        startTest(ctx, { step: pick, mode: "tutor", count: total(), label: "First practice" });
      }, "play");
      var ways0 = h("div");
      var drawWays0 = function () { ways0.textContent = ""; ways0.appendChild(waysBox(pick, homePick(ctx, pick), { compact: true, announce: ctx.announce })); };
      var cta = h("div.tbq-card.tbq-stack.tbqv-cta", { "data-tbqv-cta": "" },
        /* one exam in this app (QE): the exam choice only shows if the bank ever holds more than one */
        stepIds().length > 1 ? seg("Which exam are you studying for?", stepOpts(false), pick, function (v) { pick = v; savePrefs({ step: v }); go.setAttribute("aria-disabled", total() ? "false" : "true"); drawWays0(); }) : null,
        h("div.tbq-row", null, go, link("Build your own test", "#/build", "secondary"), link("Study guides", guideHref(), "secondary", "book")),
        h("section.tbq-stack--sm.tbqv-waysec", { "aria-labelledby": "tbqv-ways0" }, h("h2#tbqv-ways0", null, "How do you want to practice?"), ways0),
        small("The first test is untimed and shows the explanation after each answer. No account is needed. " + bankLine()),
        storageBanner());
      /* "How to use this" sits beside the start card on wide screens (the intro's side column), under it on phones */
      var how0 = h("section.tbq-card.tbq-card--flat.tbq-stack--sm.tbqv-how", { "aria-labelledby": "tbqv-how0" },
        h("h2#tbqv-how0", null, "How to use this"),
        h("ol.tbqv-steps", null,
          h("li", null, h("strong", null, "Answer a short mixed block on most days. "), "Ten or twenty questions is enough. Mixing subjects works better than finishing one subject at a time."),
          h("li", null, h("strong", null, "Read every explanation. "), "Also for the questions you got right. Mark how sure you were, so the app can show you where you are certain but wrong."),
          h("li", null, h("strong", null, "Come back for the reviews that are due. "), "Missed questions return the next day, and correct ones return after longer and longer gaps.")));
      drawWays0();
      var body = ctx.intro || page(root, "narrow");
      var lede = body.querySelector(".tbq-lede");
      if (lede) lede.parentNode.insertBefore(cta, lede.nextSibling); else body.appendChild(cta);
      /* side column of the static intro (wide screens): how to use it, then the study guides */
      var side = body.querySelector(".tbq-intro__side") || body, guides0 = guidesCard("tbqv-guides0");
      if (side === body) { body.appendChild(how0); body.appendChild(guides0); } else { side.insertBefore(guides0, side.firstChild); side.insertBefore(how0, guides0); }
      if (ctx.intro) root.appendChild(ctx.intro); else body.insertBefore(h("h1.tbq-h1", null, "Free PA and NP board practice"), body.firstChild);
      /* the static intro carries the "All we ask" line with the feedback link; without it, add one */
      var fb0 = ctx.intro && ctx.intro.querySelector('a[href="#/feedback"]') ? null : fbLine("Free, with no sign-up. All we ask is honest feedback.", "home");
      if (fb0) body.appendChild(fb0);
      /* "Add to home screen" (js/grow.js), under the start card. There is no sign-up card in this app. */
      var inst0 = T.grow ? T.grow.installCard() : null;
      var grow0 = inst0 ? h("div.tbqv-grow0", null, inst0) : null;
      if (grow0) cta.parentNode.insertBefore(grow0, cta.nextSibling);
      var boards0 = boardsCard(ctx, "tbqv-boards0");
      cta.parentNode.insertBefore(boards0, cta.nextSibling);
      return function () { cta.remove(); how0.remove(); guides0.remove(); boards0.remove(); if (grow0) grow0.remove(); if (fb0) fb0.remove(); if (inst0) inst0.remove(); };
    }

    /* returning learner */
    var pg0 = page(root, "wide"), ps = S.planStatus(), active = S.activeSession(), sb = storageBanner();
    /* wide screens: a rail (resume, today, study guides, install) beside the practice choices; phones: one column, same order */
    var rail = h("div.tbqv-home__rail.tbq-stack--lg"), pg = h("div.tbqv-home__main.tbq-stack--lg");
    pg0.appendChild(h("header.tbq-stack--sm", null, h("h1.tbq-h1", null, "Your practice"), p("Everything here is saved on this device only.", "tbq-muted"),
      fbLine("Free, with no sign-up. All we ask is honest feedback: what works, what doesn't and what you need next.", "home")));
    if (sb) pg0.appendChild(sb);
    pg0.appendChild(h("div.tbqv-home", null, rail, pg));
    if (active) {
      var answered = Object.keys(active.items || {}).filter(function (k) { var it = active.items[k]; return it && it.selected && (active.mode !== "tutor" || it.submitted); }).length;  /* tutor: only submitted answers count, as in the store */
      rail.appendChild(h("section.tbq-card.tbq-stack.tbqv-resume", null, h("h2.tbq-card__title", null, "Pick up where you stopped"),
        h("p", null, h("strong", null, active.label || "Test"), resumeMeta(active, answered)),
        h("div.tbq-row", null, link("Resume test", "#/exam/" + active.id, "primary", "play"))));
    }
    /* today */
    var t = st.today, sk = st.streak, na = ps.nextAction, streak;
    if (sk.current > 0) streak = "Study streak: " + plural(sk.current, "day") + "." + (sk.usingFreeze ? " Yesterday was a rest day, and the streak continues." : "") + (sk.studiedToday ? "" : " One question today keeps it going.");
    else streak = "No streak is running right now. That is fine: one question today starts a new one.";
    if (sk.longest > sk.current) streak += " Longest so far: " + plural(sk.longest, "day") + ".";
    var todayCard = h("section.tbq-card.tbq-card--flat.tbq-stack", null, h("h2.tbq-card__title", null, "Today"),
      h("div.tbq-stack--sm", null,
        h("p", null, h("strong", null, t.answered + " of " + t.goal), " questions answered today" + (t.goalMet ? ". Today's goal is met." : ".")),
        h("span.tbq-progress" + (t.goalMet ? ".tbq-progress--ok" : ""), { role: "progressbar", "aria-label": "Today's goal", "aria-valuemin": "0", "aria-valuemax": String(t.goal), "aria-valuenow": String(Math.min(t.answered, t.goal)), style: { "--tbq-v": css(Math.min(1, t.answered / t.goal)) } })),
      p(streak, "tbq-small tbq-muted"));
    var actRow = h("div.tbq-row");
    if (na && na.count > 0 && na.pool) {
      todayCard.appendChild(h("p", null, h("strong", null, "Suggested next: "), na.label + "."));
      actRow.appendChild(btn(na.type === "review" ? "Start review" : "Start", active ? "secondary" : "primary", function () {
        /* a review covers what the number beside it covers: the plan's Step, or everything when there is no plan */
        startTest(ctx, { step: na.type === "review" ? ps.dueScope || undefined : ps.step || step, pool: na.pool, mode: na.mode || "tutor", count: na.count, label: na.type === "review" ? "Review due" : na.type === "redo" ? "Retry incorrects" : undefined });
      }, "play"));
    } else if (na) todayCard.appendChild(h("p", null, na.label + "."));
    actRow.appendChild(link(ps.hasPlan ? "Study plan" : "Set an exam date", "#/plan", "quiet", "calendar"));
    var dueWhere = ps.dueScope ? " for " + S.label("step", ps.dueScope) + " (the exam in your study plan)" : stepIds().length > 1 ? ", counting all exams" : "";
    todayCard.appendChild(h("p.tbq-small.tbq-muted", null, plural(ps.dueToday, "review") + " due today" + dueWhere + ". " + (ps.message || "")));
    todayCard.appendChild(actRow);
    rail.appendChild(todayCard);
    /* Study guides, then "Add to home screen" (js/grow.js), right under Today */
    rail.appendChild(guidesCard("tbqv-guides1"));
    var inst1 = T.grow ? T.grow.installCard() : null;
    if (inst1) rail.appendChild(inst1);

    /* how do you want to practice? (the five ways in) + quick starts, both for the exam chosen here */
    var waysEl = h("div"), quickBox = h("div"), quick = h("section.tbq-stack", null, h("h2.tbq-h2", null, "Quick start"));
    var qTimer = ["suggested", "on", "off"].indexOf(prefs().quickTimer) > -1 ? prefs().quickTimer : "suggested";
    function drawQuick() {
      quickBox.textContent = ""; quickBox.appendChild(quickStarts(ctx, step, set, qTimer));
      waysEl.textContent = ""; waysEl.appendChild(waysBox(step, homePick(ctx, step), { compact: true, announce: ctx.announce }));
    }
    pg.appendChild(boardsCard(ctx, "tbqv-boards1"));
    pg.appendChild(h("section.tbq-stack.tbqv-waysec", { "aria-labelledby": "tbqv-ways" }, h("h2.tbq-h2#tbqv-ways", null, "How do you want to practice?"),
      stepIds().length > 1 ? seg("Exam", stepOpts(true), step, function (v) { step = v; savePrefs({ step: v }); drawQuick(); ctx.announce("Practice choices and quick starts now use " + S.label("step", v) + "."); }) : null,
      waysEl));
    quick.appendChild(seg("Timer", [{ id: "suggested", label: "Suggested" }, { id: "on", label: "On" }, { id: "off", label: "Off" }], qTimer, function (v) {
      qTimer = v; savePrefs({ quickTimer: v }); drawQuick(); ctx.announce(v === "on" ? "Quick starts are timed." : v === "off" ? "Quick starts have no timer." : "Quick starts use the suggested timer.");
    }, "Suggested: a timer for the blocks, no timer when you see the explanation after each question."));
    quick.appendChild(quickBox);
    quick.appendChild(formatSource("The exam simulation's block size, block time and break time follow the published PANCE and FNP formats, " + FORMAT_CHECKED + ":"));
    quick.appendChild(h("div.tbq-row", null, link("Build your own test", "#/build", "secondary", "plus"), link("Performance", "#/stats", "quiet", "chart"), link("Study guides", guideHref(), "quiet", "book"), link("How to memorize", "#/memorize", "quiet", "book")));
    drawQuick();
    pg.appendChild(quick);

    /* bank */
    var tiles = h("div.tbq-grid.tbq-grid--3");
    S.taxonomy().steps.forEach(function (s) { var c = S.counts({ step: s.id }); tiles.appendChild(stat(s.label + " questions", String(c.total), c.total ? (s.customCount ? importedNote(s) + " · " : "") + c.unused + " unused · " + c.incorrect + " to retry" : "No questions yet")); });
    pg.appendChild(h("section.tbq-stack", null, h("h2.tbq-h2", null, "In the question bank"), tiles, examLinks(), small(draftNote())));

    /* recent tests */
    var recent = h("section.tbq-stack", null, h("h2.tbq-h2", null, "Recent tests"));
    if (sessions.length) {
      var shown = 5, list = h("ul.tbqv-list");
      var fill = function () { list.textContent = ""; sessions.slice(0, shown).forEach(function (s) { list.appendChild(sessionRow(ctx, s, rerender)); }); };
      fill();
      recent.appendChild(list);
      if (sessions.length > shown) {
        var more = btn("Show all " + sessions.length + " tests", "quiet", function () { shown = sessions.length; fill(); more.remove(); ctx.announce("Showing all tests."); });
        recent.appendChild(more);
      }
    } else recent.appendChild(p("No tests yet. Pick a quick start above.", "tbq-muted"));
    pg.appendChild(recent);
    rail.appendChild(h("p.tbq-small.tbqv-more", null, h("a", { href: "#/more" }, "Apps by Dr. C"), " · ", h("a", { href: "#/install" }, "Add to home screen")));
  }

  /* ───────────── build (new test) ───────────── */
  var MODE_HELP = {
    tutor: "You see the answer and the explanation after each question.",
    timed: "Answers and explanations come after you finish the test, like the real exam.",
    exam: "Timed sessions with a break between them, as on test day. The clock does not stop, and a finished session cannot be reopened."
  };
  var POOL_LIST = ["all", "unused", "incorrect", "missed", "flagged", "due"];
  function csv(v) { return v ? String(v).split(",").map(function (s) { return s.trim(); }).filter(Boolean) : []; }
  function renderBuild(root, params, ctx) {
    var tax = S.taxonomy(), set = S.getSettings(), saved = prefs().build || {}, q = params.query || {}, bank = S.bank();
    var o = {
      step: defaultStep(), mode: "tutor", pool: "all", systems: [], disciplines: [], tags: [], difficulty: [], count: 20, blocks: 2,
      order: "random", fileId: "", day: "", spq: set.secondsPerQuestion, mult: set.timeMultiplier, timer: null, areas: [], preset: null
    };
    ["step", "mode", "pool", "count", "blocks", "order", "day", "timer"].forEach(function (k) { if (saved[k] != null) o[k] = saved[k]; });
    if (!Object.keys(q).length) ["systems", "disciplines", "tags", "difficulty", "fileId"].forEach(function (k) { if (saved[k] != null) o[k] = saved[k]; });
    else { o.pool = "all"; }
    if (q.step) { o.step = q.step; chooseExam(q.step); }
    if (q.day) o.day = String(q.day);
    if (q.mode) { o.mode = q.mode; if (!q.timer) o.timer = null; }
    if (q.timer === "on" || q.timer === "off") o.timer = q.timer === "on";
    if (q.pool) o.pool = q.pool;
    if (q.systems) o.systems = csv(q.systems);
    if (q.disciplines) o.disciplines = csv(q.disciplines);
    if (q.tags) o.tags = csv(q.tags);
    if (q.difficulty) o.difficulty = csv(q.difficulty).map(Number);
    if (q.count) o.count = parseInt(q.count, 10) || o.count;
    if (q.fileId) o.fileId = q.fileId;
    if (q.areas) o.areas = csv(q.areas);
    if (WAYS.indexOf(q.preset) > -1) o.preset = q.preset;
    /* sanitise */
    if (stepIds().indexOf(o.step) < 0) o.step = stepIds()[0];
    if (!MODE_HELP[o.mode]) o.mode = "tutor";
    /* explanations (tutor = after each question, timed = at the end) and the timer are two separate choices; a
       remembered or linked mode without a timer choice gets the usual default: tutor untimed, end-of-test timed */
    o.explain = o.mode === "timed" ? "timed" : "tutor";
    if (typeof o.timer !== "boolean") o.timer = o.mode === "timed";
    if (POOL_LIST.indexOf(o.pool) < 0) o.pool = "all";
    if (o.order !== "bank") o.order = "random";
    function known(list, ids) { return (Array.isArray(ids) ? ids : []).filter(function (id) { return list.some(function (x) { return x.id === id; }); }); }
    o.systems = known(tax.systems, o.systems); o.disciplines = known(tax.disciplines, o.disciplines); o.difficulty = known(tax.difficulties, o.difficulty);
    o.tags = (Array.isArray(o.tags) ? o.tags : []).filter(function (x) { return typeof x === "string"; });
    o.areas = o.areas.filter(function (x) { return /^(system|discipline):[a-z0-9-]{1,40}$/.test(x); });
    o.count = Math.max(1, Math.min(2000, parseInt(o.count, 10) || 20)); o.blocks = Math.max(1, parseInt(o.blocks, 10) || 2);
    if (o.fileId && !S.files().some(function (f) { return f.id === o.fileId; })) o.fileId = "";
    if (o.fileId && !q.step && !S.counts({ step: o.step, fileId: o.fileId }).total) {
      /* a set from another exam: follow the set */
      stepIds().forEach(function (id) { if (S.counts({ step: id, fileId: o.fileId }).total > S.counts({ step: o.step, fileId: o.fileId }).total) o.step = id; });
    }

    if (!o.fileId && !q.step && (q.systems || q.disciplines || q.tags)) {
      /* a "practice this" link without an exam (from the "All" performance view): open the exam that has the most
         questions for that area, so the area is not silently empty (matters only if the bank ever holds more than one exam) */
      var areaCount = function (id) { var f = { step: id }; if (o.systems.length) f.systems = o.systems; if (o.disciplines.length) f.disciplines = o.disciplines; if (o.tags.length) f.tags = o.tags; return S.counts(f).total; };
      stepIds().forEach(function (id) { if (areaCount(id) > areaCount(o.step)) o.step = id; });
    }
    /* never keep a filter the page cannot show: drop systems / disciplines that have no questions in this exam */
    ["systems", "disciplines"].forEach(function (kind) {
      o[kind] = o[kind].filter(function (id) { var f = { step: o.step }; f[kind] = [id]; return S.counts(f).total > 0; });
    });

    function filter(skip) {
      var f = { step: o.step };
      if (skip !== "systems" && o.systems.length) f.systems = o.systems;
      if (skip !== "disciplines" && o.disciplines.length) f.disciplines = o.disciplines;
      if (skip !== "tags" && o.tags.length) f.tags = o.tags;
      if (skip !== "difficulty" && o.difficulty.length) f.difficulty = o.difficulty;
      if (o.fileId) f.fileId = o.fileId;
      if (o.areas.length) f.areas = o.areas;
      return f;
    }
    function facet(kind, id) { var f = filter(kind); f[kind] = [id]; return poolCount(S.counts(f), o.pool); }
    function tagList() {
      var n = {}, out = [];
      ((bank && bank.questions) || []).forEach(function (qq) { if (qq.step === o.step) (qq.tags || []).forEach(function (t) { n[t] = (n[t] || 0) + 1; }); });
      /* fixed first: the exam's day tags, if its layout has days (the QE has none), then the common ones */
      var lead = dayTags().map(function (d) { return d.tag; });
      var rank = function (t) { var i = lead.indexOf(t); return i < 0 ? lead.length : i; };
      Object.keys(n).forEach(function (t) { if (lead.indexOf(t) > -1 || n[t] >= 5 || o.tags.indexOf(t) > -1) out.push(t); });
      out.sort(function (a, b) { return rank(a) - rank(b) || n[b] - n[a] || (a < b ? -1 : 1); });
      return out.slice(0, 10);
    }
    function dayTags() { var e = examCfg(o.step); return e ? e.days.filter(function (d) { return d.tag; }) : []; }
    function tagLabel(t) {
      var d = dayTags().filter(function (x) { return x.tag === t; })[0];
      return d ? d.tagLabel || d.short + " topics" : t.replace(/-/g, " ");
    }

    var pg = page(root, "narrow"), updaters = [];
    pg.appendChild(h("header.tbq-stack--sm", null, h("h1.tbq-h1", null, "New test"), p("Choose what to practice. Your last choices are remembered on this device.", "tbq-muted")));
    var active = S.activeSession();
    if (active) pg.appendChild(ui.banner("info", h("p", null, "You have an unfinished test (" + (active.label || "Test") + "). ", h("a", { href: "#/exam/" + active.id }, "Resume it"), ", or start a new one below. Both are kept.")));

    /* "How do you want to practice?": presets on top of the usual choices. Simulation = exam mode, all subjects, as many
       blocks as the bank supports (up to the official length). System (shown as "subject") / subject (shown as
       "question type") = that chip group, focused; the kind of
       test is kept, so it can be practice or a simulation. Weakest = store.weakestFilter (an any-of area filter that
       prefers new and missed questions). Everything wrong = pool "missed" (or "incorrect" for the last-try choice).
       Weakest and everything wrong switch an exam simulation back to a practice test; Explanations and Timer are kept. */
    var waysWrap = h("div");
    function drawWays() { waysWrap.textContent = ""; waysWrap.appendChild(waysBox(o.step, function (id) { applyPreset(id, true); }, { pressable: true, compact: true, pressed: o.preset, announce: ctx.announce })); }
    function clearFilters() { o.systems = []; o.disciplines = []; o.tags = []; o.difficulty = []; o.areas = []; o.fileId = ""; }
    function applyPreset(id, byClick) {
      var ex = examCfg(o.step, ""), msg = "";
      if (id === "simulation") {
        clearFilters(); o.pool = "all"; o.mode = "exam"; o.blocks = ex ? ex.blocks : o.blocks;
        msg = "Full simulated exam chosen. Check the number of blocks, then press Start test.";
      } else if (id === "system" || id === "subject") {
        var keep = id === "system" ? "systems" : "disciplines";
        var kept = o[keep];
        clearFilters(); o[keep] = kept; o.pool = "all";
        msg = (id === "system" ? "Choose one or more subjects." : "Choose one or more question types.") + (o.mode === "exam" ? " The test is an exam simulation." : "");
      } else if (id === "weakest") {
        var w = weakOf(o.step);
        if (!w.enough) { ctx.announce(w.message); return; }
        clearFilters(); o.areas = w.filter.areas.slice(); o.pool = "all"; o.count = Math.min(20, w.count);
        if (o.mode === "exam") o.mode = o.explain;
        msg = w.label + ". Press Start test.";
      } else if (id === "missed" || id === "incorrect") {
        clearFilters(); o.pool = id; id = "missed";
        if (o.mode === "exam") o.mode = o.explain;
        msg = (o.pool === "missed" ? "Questions you have ever answered wrong." : "Questions that were wrong on your last try.") + " Press Start test.";
      } else return;
      o.preset = id;
      kindSeg.set(o.mode === "exam" ? "exam" : "practice");
      change();
      if (byClick) { ctx.announce(msg); if (id === "system" || id === "subject") focusGroup(id === "system" ? sysField : disField); }
    }
    function focusGroup(fs) {
      fs.scrollIntoView({ block: "center" });
      var b = fs.querySelector(".tbqv-chips .tbq-chip:not([aria-pressed=true])") || fs.querySelector(".tbq-chip");
      if (b) b.focus({ preventScroll: true });
      fs.classList.add("tbqv-focus");
      setTimeout(function () { fs.classList.remove("tbqv-focus"); }, 2400);
    }
    /* the weakest-areas filter, shown above the chips while it is on */
    var areasBox = h("div.tbqv-areas", { hidden: true });
    function drawAreas() {
      areasBox.textContent = "";
      areasBox.hidden = !o.areas.length;
      if (!o.areas.length) return;
      areasBox.appendChild(h("p", null, h("strong", null, "Your weakest areas: "), listWords(o.areas.map(function (k) { var a = k.split(":"); return S.label(a[0], a[1]); })) + "."));
      areasBox.appendChild(h("p.tbq-small.tbq-muted", null, "Questions from any of these areas. New questions and ones you missed come first. Ranked by first-try accuracy, counting areas with at least " + MIN_N + " answers."));
      areasBox.appendChild(btn("Clear weakest areas", "quiet", function () { o.areas = []; if (o.preset === "weakest") o.preset = null; change(); ctx.announce("Weakest areas cleared."); }));
    }

    /* chip groups: an empty selection means "all" */
    function chips(kind, legend, allLabel, items, labelOf) {
      var row = h("div.tbq-row.tbqv-chips"), refs = [];
      var all = h("button.tbq-chip", { type: "button" }, allLabel);
      all.addEventListener("click", function () { o[kind] = []; change(); });
      row.appendChild(all);
      function make(id) {
        var count = h("span.tbqv-chip__n"), b = h("button.tbq-chip", { type: "button" }, h("span", null, labelOf(id)), count);
        b.addEventListener("click", function () { var i = o[kind].indexOf(id); if (i > -1) o[kind].splice(i, 1); else o[kind].push(id); change(); });
        row.appendChild(b);
        return { id: id, b: b, count: count };
      }
      function setItems(list) { refs.forEach(function (r) { r.b.remove(); }); refs = list.map(make); }
      setItems(items());
      var fs = h("fieldset.tbq-field", null, h("legend", null, legend), row);
      updaters.push(function (stepChanged) {
        if (stepChanged) setItems(items());
        all.setAttribute("aria-pressed", o[kind].length ? "false" : "true");
        refs.forEach(function (r) {
          var n = facet(kind, r.id), on = o[kind].indexOf(r.id) > -1;
          r.count.textContent = String(n);
          r.b.setAttribute("aria-pressed", on ? "true" : "false");
          r.b.setAttribute("aria-label", labelOf(r.id) + ", " + plural(n, "question"));
          r.b.classList.toggle("tbqv-chip--none", !n && !on);
        });
      });
      return fs;
    }
    function inStep(kind, list) { return function () { return list.filter(function (x) { var f = { step: o.step }; f[kind] = [x.id]; return S.counts(f).total > 0; }).map(function (x) { return x.id; }); }; }

    var oneExam = stepIds().length < 2;   /* this app has one exam (QE): the Exam choice is hidden */
    var stepSeg = seg("Exam", stepOpts(false), o.step, function (v) { o.step = v; o.systems = []; o.disciplines = []; o.tags = []; o.areas = []; if (o.preset === "weakest") o.preset = null; if (o.fileId && o.fileId.indexOf("custom:") !== 0) o.fileId = ""; chooseExam(v); change(true); });
    var kindSeg = seg("Kind of test", [{ id: "practice", label: "Practice test" }, { id: "exam", label: "Exam simulation" }], o.mode === "exam" ? "exam" : "practice",
      function (v) { o.mode = v === "exam" ? "exam" : o.explain; if (o.preset === "simulation" && v !== "exam") o.preset = null; change(); });
    var explainSeg = seg("Explanations", [{ id: "tutor", label: "After each question" }, { id: "timed", label: "At the end of the test" }], o.explain,
      function (v) { o.explain = v; o.mode = v; change(); });
    var timerSeg = seg("Timer", [{ id: true, label: "On" }, { id: false, label: "Off" }], o.timer, function (v) { o.timer = v; change(); });
    var modeSeg = h("div.tbq-stack", null, kindSeg, explainSeg, timerSeg);
    modeSeg.hint = function () {
      var exam = o.mode === "exam";
      kindSeg.hint(exam ? MODE_HELP.exam + " The exam simulation is always timed." : "Practice test: you choose when to see explanations and whether a clock runs.");
      explainSeg.hint(MODE_HELP[o.explain]);
      timerSeg.hint(o.timer ? "One clock for the whole test, from the time per question below." : "No countdown. The test screen shows the time you have used, and you can hide it.");
      explainSeg.hidden = exam; timerSeg.hidden = exam;
    };
    var poolBox = h("div.tbq-choices"), poolRefs = [], poolName = "tbqv-pool" + (++uid);
    POOL_LIST.forEach(function (id) {
      var inp = h("input", { type: "radio", name: poolName, value: id, checked: o.pool === id }), n = h("strong");
      inp.addEventListener("change", function () { if (inp.checked) { o.pool = id; change(); } });
      poolBox.appendChild(h("label.tbq-choice", null, inp, h("span", null, S.label("pool", id) + " ", n)));
      poolRefs.push({ id: id, n: n, inp: inp });
    });
    var poolField = h("fieldset.tbq-field", null, h("legend", null, "Which questions"), poolBox,
      h("span.tbq-hint", null, "Unused = never answered. Wrong on my last try = your most recent answer was wrong. Ever answered wrong = wrong at least once, even if you got it right later. Due = spaced review says it is time to see it again."));
    var sysField = chips("systems", "Subjects", "All subjects", inStep("systems", tax.systems), function (id) { return S.label("system", id); });
    var disField = chips("disciplines", "Question types", "All question types", inStep("disciplines", tax.disciplines), function (id) { return S.label("discipline", id); });
    var tagField = chips("tags", "Topics and tags", "Any tag", tagList, tagLabel);
    var dayTagHint = h("span.tbq-hint");
    tagField.appendChild(dayTagHint);
    /* exam day (only for an exam whose simulation is split into days; the QE is not, so this stays hidden) */
    var dayBox = h("div"), dayHint = h("span.tbq-hint"), daySeg = null, excl = h("div");
    function drawDays(ex) {
      dayBox.textContent = ""; daySeg = null;
      if (!ex || !ex.days.length) return;
      daySeg = seg("Practice exam", ex.days.map(function (d) { return { id: d.id, label: d.short }; }), o.day, function (v) { o.day = v; change(); });
      daySeg.appendChild(dayHint);
      dayBox.appendChild(daySeg);
    }
    var diffField = chips("difficulty", "Difficulty", "Any difficulty", function () { return tax.difficulties.map(function (d) { return d.id; }); }, function (id) { return S.label("difficulty", id); });
    function fileOpts() {
      return [{ id: "", label: "All question sets" }].concat(S.files().filter(function (f) { return f.custom || f.step === o.step; }).map(function (f) { return { id: f.id, label: f.title + " (" + (f.custom ? "your set, " : "") + (f.count || 0) + ")" }; }));
    }
    var fileField = select("Question set", fileOpts(), o.fileId, function (v) { o.fileId = v; change(); }, "Optional. Limit the test to one file, such as one subject's set or a set you imported.");

    var presets = h("div.tbq-row"), presetBtns = [10, 20, 40].map(function (n) {
      var b = h("button.tbq-chip", { type: "button" }, String(n));
      b.addEventListener("click", function () { o.count = n; change(); });
      presets.appendChild(b);
      return { n: n, b: b };
    });
    var countField = stepper("Number of questions", o.count, 1, 2000, 1, function (v) { o.count = v; change(); }, { after: presets });
    var blockField = stepper("Number of blocks", o.blocks, 1, 99, 1, function (v) { o.blocks = v; change(); });
    var spqField = stepper("Time per question", o.spq, 30, 600, 15, function (v) { o.spq = v; change(); }, { unit: "seconds" });
    var multSeg = seg("Extra time", MULTS.map(function (m) { return { id: m, label: multLabel(m) }; }), o.mult, function (v) { o.mult = v; change(); },
      "Extra time: for approved accommodations, or while you build speed. 1× is standard time.");
    var orderSeg = seg("Order", [{ id: "random", label: "Mixed" }, { id: "bank", label: "Bank order" }], o.order, function (v) { o.order = v; change(); },
      "Mixed is recommended. Switching between subjects feels harder, but studies of learning show it helps you remember and tell similar conditions apart. The real exam is mixed too.");

    var simNote = h("p.tbq-small.tbqv-simnote");
    /* the visible count updates at once; screen readers hear it from a quieter, debounced live region */
    var summary = h("p.tbqv-summary"), summarySr = h("span.tbq-vh", { role: "status" }), reason = h("p.tbq-hint.tbq-hint--error", { id: "tbqv-reason" }), timeNote = h("p.tbq-small.tbq-muted");
    var start = btn("Start test", "primary", function () {
      if (start.getAttribute("aria-disabled") === "true") { ctx.announce(reason.textContent); return; }
      var patch = {};
      if (o.spq !== set.secondsPerQuestion) patch.secondsPerQuestion = o.spq;
      if (o.mult !== set.timeMultiplier) patch.timeMultiplier = o.mult;
      if (Object.keys(patch).length) S.setSettings(patch);
      remember();
      var opts = filter();
      opts.mode = o.mode; opts.pool = o.pool; opts.order = o.order;
      if (o.mode !== "exam") opts.timer = o.timer;
      if (o.fileId) opts.fileId = o.fileId;
      if (o.areas.length) opts.prefer = "missed";
      var src = sourceNow();
      if (src) opts.source = src;
      if (src === "weakest") opts.label = "Weakest areas";
      else if (src === "missed") opts.label = o.pool === "missed" ? "Ever answered wrong" : "Wrong on my last try";
      else if ((src === "system" || src === "subject") && (o.systems.length || o.disciplines.length)) {
        var names = o.systems.map(function (id) { return S.label("system", id); }).concat(o.disciplines.map(function (id) { return S.label("discipline", id); }));
        opts.label = (names.length > 2 ? names.slice(0, 2).join(", ") + " and " + (names.length - 2) + " more" : names.join(" and ")) + (o.mode === "exam" ? " simulation" : "");
      } else if (src === "simulation") {
        var exFull = examCfg(o.step, "");
        opts.label = S.label("step", o.step) + (exFull && state.blocks >= exFull.blocks ? " full simulation" : " simulation, " + plural(state.blocks, "block"));
      }
      if (o.mode === "exam") {
        opts.blocks = state.blocks;
        var exNow = examCfg(o.step, o.day);
        if (exNow && exNow.day) { opts.day = exNow.day.id; opts.label = S.label("step", o.step) + " " + exNow.day.short + " simulation"; }
      } else opts.count = state.count;
      startTest(ctx, opts);
    }, "play");
    start.classList.add("tbq-btn--block");
    start.setAttribute("aria-describedby", "tbqv-reason");
    var state = { available: 0, count: 0, blocks: 0 };
    /* the chooser's source for practice_test_start, only while the choices still fit it */
    function sourceNow() {
      var p = o.preset;
      if (p === "simulation") return o.mode === "exam" && !o.systems.length && !o.disciplines.length && !o.areas.length ? "simulation" : null;
      if (p === "weakest") return o.areas.length ? "weakest" : null;
      if (p === "missed") return o.pool === "missed" || o.pool === "incorrect" ? "missed" : null;
      if (p === "system" || p === "subject") return p;
      return null;
    }
    function remember() { savePrefs({ step: o.step, build: { step: o.step, mode: o.mode, timer: o.timer, pool: o.pool, systems: o.systems, disciplines: o.disciplines, tags: o.tags, difficulty: o.difficulty, count: o.count, blocks: o.blocks, order: o.order, fileId: o.fileId, day: o.day } }); }
    var sayCountSr = ui.debounce(function (t) { summarySr.textContent = t; }, 400);
    function sayCount(t) { summary.textContent = t; sayCountSr(t); }
    sayCount.cancel = function () { sayCountSr.cancel(); };

    function change(stepChanged) {
      var exAll = examCfg(o.step), exam = o.mode === "exam";
      simNote.textContent = "";
      if (exAll && exAll.days.length && !exAll.days.some(function (d) { return d.id === o.day; })) o.day = exAll.days[0].id;
      var c = S.counts(filter()), avail = poolCount(c, o.pool), ex = examCfg(o.step, o.day), day = ex && ex.day;
      state.available = avail;
      if (stepChanged) {
        fileField.fill(fileOpts(), o.fileId); stepSeg.set(o.step); drawDays(exAll); drawWays();
        var dts = dayTags();
        dayTagHint.textContent = dts.length ? listWords(dts.map(function (d) { return tagLabel(d.tag); })) + " = questions written for that day of " + S.label("step", o.step) + "." : "";
        dayTagHint.hidden = !dts.length;
      }
      if (daySeg) daySeg.set(o.day);
      dayBox.hidden = !(exam && day);
      excl.textContent = "";
      if (exam && ex && ex.excludes) excl.appendChild(ui.banner("info", ex.excludes));
      updaters.forEach(function (fn) { fn(stepChanged); });
      drawAreas();
      waysWrap.querySelectorAll("[data-way]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-way") === o.preset)); });
      poolRefs.forEach(function (r) { r.n.textContent = "(" + poolCount(c, r.id) + ")"; r.inp.checked = r.id === o.pool; });
      modeSeg.hint();
      var clock = exam || o.timer;
      countField.hidden = exam; blockField.hidden = !exam; spqField.hidden = exam || !o.timer; multSeg.hidden = !clock; orderSeg.hidden = exam;
      var why = "", text;
      if (!avail) {
        why = o.pool === "due" ? "Nothing is due for review with these choices. Reviews appear after you answer questions."
          : o.pool === "incorrect" ? "No questions that were wrong on your last try match these choices."
          : o.pool === "missed" ? "Nothing you have answered wrong matches these choices. Questions you miss collect here."
          : o.pool === "flagged" ? "No flagged questions match these choices. Flag a question during a test to find it here."
          : o.pool === "unused" ? "No unused questions match these choices. Choose \"All questions\" or widen the subjects."
          : "No questions match these choices. Remove a filter.";
        if (!S.counts({ step: o.step }).total) why = noQs(o.step) + (oneExam ? "" : " Choose another exam.");
      }
      if (exam && !ex) why = "Exam simulation is not set up for this exam yet.";
      if (exam && ex) {
        var maxBlocks = Math.max(1, Math.min(ex.blocks, Math.ceil(avail / ex.blockSize)));
        blockField.limits(1, maxBlocks);
        state.blocks = Math.min(o.blocks, maxBlocks); blockField.set(state.blocks);
        var nq = Math.min(avail, state.blocks * ex.blockSize);
        var whole = day ? "On the real exam, " + S.label("step", o.step) + " " + day.short + " has " + ex.blocks + " multiple-choice blocks" + (day.items ? " (" + day.items + " questions)" : "") : "The full " + S.label("step", o.step) + " exam has " + ex.blocks + " blocks";
        blockField.hint("Each block has up to " + ex.blockSize + " questions and " + mins(ex.blockSeconds * o.mult) + ". " + whole + " and " + mins(ex.breakSeconds) + " of break time. " + CAVEAT + " With these choices you can build up to " + plural(maxBlocks, "block") + ".");
        if (day) {
          var note;
          if (o.tags.length) note = "Your tag filter applies to this test as well.";
          else {
            var fd = filter(); fd.tags = [day.tag];
            var tagged = day.tag ? poolCount(S.counts(fd), o.pool) : 0;
            note = plural(tagged, "question") + " written for this day " + (tagged === 1 ? "matches" : "match") + " your choices." + (tagged < nq ? " That is fewer than this test needs, so the rest comes from other " + S.label("step", o.step) + " questions." : "");
          }
          dayHint.textContent = day.label + ". " + note;
        }
        text = plural(avail, "question") + " match. This test: " + plural(state.blocks, "block") + ", " + plural(nq, "question") + ".";
        var filtered = o.systems.length || o.disciplines.length || o.tags.length || o.difficulty.length || o.areas.length || o.fileId || o.pool !== "all";
        if (maxBlocks < ex.blocks) {
          simNote.textContent = "Shorter than a full exam: " + plural(maxBlocks, "block") + " at most instead of " + ex.blocks + ", because " + (filtered ? "only " + plural(avail, "question") + " match your choices." : "the bank has " + plural(avail, S.label("step", o.step) + " question") + " so far.");
        } else if (filtered) simNote.textContent = "A simulation of only the questions you chose: the same block time and break rules as test day.";
        else simNote.textContent = "";
        /* as the engine times blocks: full blocks get the block time, a short last block proportional time (store.js) */
        var fullB = Math.floor(nq / ex.blockSize), remQ = nq - fullB * ex.blockSize;
        var testSec = fullB * ex.blockSeconds + (remQ ? (remQ >= 0.95 * ex.blockSize ? ex.blockSeconds : ex.blockSeconds * remQ / ex.blockSize) : 0);
        timeNote.textContent = dur(testSec * o.mult) + " of test time" + (o.mult !== 1 ? " at " + multLabel(o.mult) : "") + ", plus breaks.";
      } else {
        countField.limits(1, Math.max(1, avail));
        state.count = Math.min(o.count, Math.max(1, avail)); countField.set(state.count);
        presetBtns.forEach(function (pb) { pb.b.disabled = pb.n > avail; pb.b.setAttribute("aria-pressed", state.count === pb.n ? "true" : "false"); });
        countField.hint(avail ? "Up to " + avail + " with these choices." : "");
        text = plural(avail, "question") + " match." + (avail ? " This test: " + plural(state.count, "question") + "." : "");
        timeNote.textContent = o.timer ? dur(state.count * o.spq * o.mult) + " in total: " + o.spq + " seconds per question" + (o.mult !== 1 ? " × " + o.mult : "") + ". The exam allows about " + perQuestion(o.step) + " seconds per question."
          : "No timer. Time per question is still recorded so you can see your pace.";
      }
      simNote.hidden = !simNote.textContent;
      if (clock && (o.spq !== set.secondsPerQuestion || o.mult !== set.timeMultiplier)) timeNote.textContent += " Your time choices are saved as your new default.";
      reason.textContent = why;
      if (why) start.setAttribute("aria-disabled", "true"); else start.removeAttribute("aria-disabled");
      sayCount(text);
      remember();
    }

    pg.appendChild(h("section.tbq-card.tbq-card--flat.tbq-stack.tbqv-waysec", { "aria-labelledby": "tbqv-ways-b" }, h("h2.tbq-card__title#tbqv-ways-b", null, "How do you want to practice?"),
      p("A shortcut to the choices below. You can still change anything before you start.", "tbq-small tbq-muted"), waysWrap));
    stepSeg.hidden = oneExam;
    pg.appendChild(card(oneExam ? "1. Kind of test" : "1. Exam and kind of test", [stepSeg, modeSeg, simNote, dayBox, excl]));
    pg.appendChild(card("2. Questions", [areasBox, poolField, sysField, disField, tagField, diffField, fileField]));
    pg.appendChild(card("3. Length and time", [countField, blockField, spqField, multSeg, orderSeg, timeNote]));
    var startBar = h("div.tbq-card.tbqv-startbar", null, summary, summarySr, start, reason);
    pg.appendChild(startBar);
    change(true);
    if (o.preset) {
      /* from Home's chooser or a link: apply it once the page exists (system / subject also scroll to their chips) */
      var pre = o.preset === "missed" && q.pool === "incorrect" ? "incorrect" : o.preset;
      if (pre === "weakest" && o.areas.length) { change(); } else applyPreset(pre, false);
      if (o.preset === "system" || o.preset === "subject") setTimeout(function () { if (ctx.isCurrent()) focusGroup(o.preset === "system" ? sysField : disField); }, 80);
    }
    /* the start bar is pinned above the tab bar: tell the shell its height (--tbq-viewbar, see practice.css) so
       toasts and the site consent banner sit above it instead of covering the Start button */
    var docEl = document.documentElement, ro = null, lastH = -1;
    function measureBar() {
      var pinned = getComputedStyle(startBar).position === "sticky", hh = pinned ? Math.ceil(startBar.getBoundingClientRect().height) + 8 : 0;
      if (hh !== lastH) { lastH = hh; docEl.style.setProperty("--tbq-viewbar", hh + "px"); }
    }
    measureBar();
    if (window.ResizeObserver) { ro = new ResizeObserver(measureBar); ro.observe(startBar); }
    window.addEventListener("resize", measureBar);
    return function () { sayCount.cancel(); if (ro) ro.disconnect(); window.removeEventListener("resize", measureBar); docEl.style.removeProperty("--tbq-viewbar"); };
  }

  /* ───────────── stats (performance) ───────────── */
  function sortableTable(caption, cols, rows, initial) {
    var sort = { key: initial, dir: -1 }, tbody = h("tbody"), ths = {};
    var head = h("tr", null, cols.map(function (c) {
      var th = h("th", { scope: "col", class: (c.num ? "tbq-num" : "") + (c.sort ? "" : " tbqv-nosort") || null });
      if (c.sort) {
        var b = h("button.tbqv-sort", { type: "button" }, c.label, h("span.tbqv-sort__dir", { "aria-hidden": "true" }));
        b.addEventListener("click", function () { if (sort.key === c.key) sort.dir = -sort.dir; else { sort.key = c.key; sort.dir = c.first || 1; } draw(); });
        th.appendChild(b);
      } else th.textContent = c.label;
      ths[c.key] = th;
      return th;
    }));
    function draw() {
      var col = cols.filter(function (c) { return c.key === sort.key; })[0];
      var list = rows.slice().sort(function (a, b) {
        var x = col.sort(a), y = col.sort(b);
        if (x == null && y == null) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
      });
      cols.forEach(function (c) {
        if (!c.sort) return;
        if (c.key === sort.key) ths[c.key].setAttribute("aria-sort", sort.dir > 0 ? "ascending" : "descending"); else ths[c.key].removeAttribute("aria-sort");
        ths[c.key].querySelector(".tbqv-sort__dir").textContent = c.key === sort.key ? (sort.dir > 0 ? "▲" : "▼") : "";
      });
      tbody.textContent = "";
      list.forEach(function (r) { tbody.appendChild(h("tr", null, cols.map(function (c, i) { return i ? h("td", { class: c.num ? "tbq-num" : null, "data-label": c.label }, c.cell(r)) : h("th", { scope: "row" }, c.cell(r)); }))); });
    }
    draw();
    return h("div.tbq-table-wrap", null, h("table.tbq-table.tbqv-table.tbqv-cards.tbqv-cards--sort", null, h("caption", null, caption), h("thead", null, head), tbody));
  }
  function areaTable(caption, rows, kind, step) {
    var areaKind = kind === "systems" ? "system" : "subject";
    return sortableTable(caption, [
      { key: "label", label: kind === "systems" ? "Subject" : "Question type", sort: function (r) { return r.label.toLowerCase(); }, cell: function (r) {
        if (!T.learn) return r.label;
        return h("a.tbqv-arealink", { href: "#/stats?area=" + areaKind + ":" + r.id + "&step=" + (step || "all"), "aria-label": r.label + ": show your questions in this area" }, r.label);
      } },
      { key: "n", label: "Answered", num: true, first: -1, sort: function (r) { return r.n; }, cell: function (r) { return r.n + " of " + r.total; } },
      { key: "ok", label: "Correct", num: true, first: 1, sort: function (r) { return r.n ? r.correct / r.n : null; }, cell: function (r) {
        if (!r.n) return "–";
        return h("span", null, h("strong", null, r.correct + " of " + r.n), " (" + pct(r.correct / r.n) + ")", r.n < MIN_N ? h("span.tbqv-few", null, " few") : null);
      } },
      { key: "acc", label: "First-attempt accuracy", first: 1, sort: function (r) { return r.n >= MIN_N ? r.accuracy : null; }, cell: function (r) {
        if (!r.n) return h("span.tbq-muted", null, "Not started");
        if (r.n < MIN_N) return h("span.tbq-muted", null, "Not enough questions yet (" + r.n + " of " + MIN_N + ")");
        return h("div.tbqv-acc", null, h("span", null, h("strong", null, pct(r.accuracy)), " · range " + rangeText(r.interval)), meter(r.interval, r.accuracy, r.label));
      } },
      { key: "time", label: "Mean time", num: true, first: -1, sort: function (r) { return r.n ? r.meanSeconds : null; }, cell: function (r) { return r.n ? secs(r.meanSeconds) : "–"; } },
      { key: "go", label: kind === "systems" ? "Practice and study" : "Practice", cell: function (r) {
        var q = { step: step }; q[kind] = r.id;
        var go = h("a.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { href: buildHref(q), "aria-label": "Practice " + r.label }, "Practice");
        /* each subject (store "system") has a study guide: #/guides/<system id> (js/guides.js) */
        return kind === "systems" ? h("span.tbq-row.tbqv-golinks", null, go, h("a.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { href: guideHref(r.id), "data-tbqv-guide": r.id, "aria-label": "Study guide: " + r.label }, "Study guide")) : go;
      } }
    ], rows.filter(function (r) { return r.total > 0; }), "n");
  }
  function trendChart(points, what) {
    var NS = "http://www.w3.org/2000/svg", wrap = h("div.tbqv-chart"), read = h("p.tbq-small.tbqv-chart__read", { "aria-hidden": "true" }), sel = points.length - 1;
    function s(tag, attrs, text) { var n = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); }); if (text != null) n.textContent = text; return n; }
    function describe(pt) { return pt.long + ": " + pct(pt.acc) + " (" + pt.correct + " of " + plural(pt.n, "question") + (pt.iv ? ", likely range " + rangeText(pt.iv) : "") + ")"; }
    function draw() {
      var W = Math.max(240, Math.floor(wrap.clientWidth || 600)), H = 190, L = 40, R = 14, top = 12, B = 26, n = points.length;
      var x = function (i) { return n === 1 ? L + (W - L - R) / 2 : L + 14 + (W - L - R - 28) * i / (n - 1); }, y = function (v) { return top + (H - top - B) * (1 - v); };
      var last = points[n - 1];
      var svg = s("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": what + ", " + plural(n, "point") + ". Latest: " + describe(last) + ". The table below has every value." });
      [0, 0.25, 0.5, 0.75, 1].forEach(function (v) {
        svg.appendChild(s("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "tbqv-chart__grid" + (v === 0 ? " tbqv-chart__grid--base" : "") }));
        if (v === 0 || v === 0.5 || v === 1) svg.appendChild(s("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end", class: "tbqv-chart__tick" }, Math.round(v * 100) + "%"));
      });
      points.forEach(function (pt, i) { if (pt.iv) svg.appendChild(s("line", { x1: x(i), x2: x(i), y1: y(pt.iv[1]), y2: y(pt.iv[0]), class: "tbqv-chart__range" })); });
      if (n > 1) svg.appendChild(s("polyline", { points: points.map(function (pt, i) { return x(i) + "," + y(pt.acc); }).join(" "), class: "tbqv-chart__line" }));
      points.forEach(function (pt, i) { svg.appendChild(s("circle", { cx: x(i), cy: y(pt.acc), r: i === sel ? 6.5 : 4.5, class: "tbqv-chart__dot" + (i === sel ? " tbqv-chart__dot--on" : "") })); });
      svg.appendChild(s("text", { x: x(0), y: H - 6, "text-anchor": n === 1 ? "middle" : "start", class: "tbqv-chart__tick" }, points[0].short));
      if (n > 1) svg.appendChild(s("text", { x: x(n - 1), y: H - 6, "text-anchor": "end", class: "tbqv-chart__tick" }, last.short));
      var band = n === 1 ? W - L - R : (W - L - R - 28) / (n - 1);
      points.forEach(function (pt, i) {
        var hit = s("rect", { x: x(i) - band / 2, y: 0, width: band, height: H, fill: "transparent" });
        var pick = function () { if (sel !== i) { sel = i; draw(); } };
        hit.addEventListener("pointerenter", pick); hit.addEventListener("click", pick);
        svg.appendChild(hit);
      });
      wrap.textContent = ""; wrap.appendChild(svg);
      read.textContent = describe(points[sel]);
    }
    var onResize = ui.debounce(draw, 150);
    window.addEventListener("resize", onResize);
    var box = h("div.tbq-stack--sm", null, wrap, read);
    box.draw = draw;
    box.destroy = function () { onResize.cancel(); window.removeEventListener("resize", onResize); };
    return box;
  }
  function plainTable(caption, head, rows, numFrom) {
    return h("div.tbq-table-wrap", null, h("table.tbq-table.tbqv-cards" + (head.length === 2 ? ".tbqv-cards--two" : ""), null, h("caption", null, caption),
      h("thead", null, h("tr", null, head.map(function (t, i) { return h("th", { scope: "col", class: i >= (numFrom || 1) ? "tbq-num" : null }, t); }))),
      h("tbody", null, rows.map(function (r) { return h("tr", null, r.map(function (c, i) { return i ? h("td", { class: i >= (numFrom || 1) ? "tbq-num" : null, "data-label": head[i] }, c) : h("th", { scope: "row" }, c); })); }))));
  }
  function renderStats(root, params, ctx) {
    /* #/stats?area=system:hpb&step=qe : one area's questions (learn.js) */
    if (params.query && params.query.area && T.learn) { var areaOut = T.learn.renderStatsArea(root, params, ctx); if (areaOut !== false) return areaOut; }
    if (params.query && params.query.step) chooseExam(params.query.step);
    var pg = page(root), step = (params.query && params.query.step) || prefs().statsStep || defaultStep(), body = h("div.tbq-stack--lg"), cleanups = [];
    if (step !== "all" && stepIds().indexOf(step) < 0) step = defaultStep();
    var oneExam = stepIds().length < 2;   /* one exam (QE): no "All / exam" choice, the page is always about it */
    if (oneExam) step = stepIds()[0];
    pg.appendChild(h("header.tbq-stack--sm", null, h("h1.tbq-h1", null, "Performance"),
      p("How your practice is going, from the answers saved on this device. Ranges are shown instead of single numbers, because a few questions cannot give an exact figure.", "tbq-muted")));
    if (!oneExam) pg.appendChild(seg("Show", [{ id: "all", label: "All" }].concat(stepOpts(false)), step, function (v) { step = v; savePrefs({ statsStep: v }); draw(); ctx.announce("Showing " + (v === "all" ? "all exams" : S.label("step", v)) + "."); }));
    pg.appendChild(body);

    function draw() {
      cleanups.forEach(function (fn) { fn(); }); cleanups = [];
      body.textContent = "";
      var one = step !== "all", f = one ? { step: step } : null, st = S.stats(f, { minN: MIN_N, limit: 5 }), fa = st.firstAttempt, name = one ? S.label("step", step) : "all exams";
      if (!fa.n) {
        body.appendChild(h("div.tbq-card.tbq-card--flat.tbqv-emptycard", null, h("div.tbq-empty__icon", null, ui.icon("chart", { size: 28 })), h("h2.tbq-h2", null, "No answers yet for " + name),
          p("Answer a few questions and this page fills in: accuracy as a range, your weaker areas, your pace and how well your confidence matches your answers.", "tbq-muted"),
          one && !S.counts({ step: step }).total ? p(noQs(step) + (oneExam ? "" : " Choose another exam above.")) : h("div.tbq-row", null, link("Start a test", buildHref(one ? { step: step } : {}), "primary", "play"))));
        return;
      }
      /* headline */
      var rep = st.repeat;
      body.appendChild(h("section.tbq-card.tbq-card--flat.tbq-stack", null, h("h2.tbq-card__title", null, "First-attempt accuracy"),
        h("div.tbqv-headline", null, h("div.tbqv-big", null, pct(fa.accuracy)),
          h("div.tbq-stack--sm", null, meter(fa.interval, fa.accuracy, "First-attempt accuracy"),
            h("p", null, "Likely range ", h("strong", null, rangeText(fa.interval)), ". Based on " + plural(fa.n, "question") + " answered for the first time (" + fa.correct + " correct)."))),
        small("Only your first try at each question counts here. The range shows how sure the number is: it gets narrower as you answer more questions. " + st.used + " of " + st.total + " questions in the bank used; that share is not a measure of progress."),
        h("div.tbq-grid.tbq-grid--3", null,
          stat("Repeat attempts", rep.n ? pct(rep.accuracy) : "–", rep.n ? rep.correct + " of " + rep.n + " correct. Shown apart, because a second try is easier." : "None yet. Second tries are shown apart."),
          stat("Mean time per question", secs(st.time.meanSeconds), st.time.n ? "Median " + secs(st.time.medianSeconds) : null),
          st.calibration.levels.some(function (l) { return l.n > 0; }) ? stat("Certain but wrong", String(st.calibration.confidentWrong), "Answers marked Certain that were incorrect") : null)));

      /* readiness */
      var ready = h("section.tbq-card.tbq-card--flat.tbq-stack", null, h("h2.tbq-card__title", null, "Am I ready?"));
      if (!one) ready.appendChild(p("Choose one exam above to see this for that exam.", "tbq-muted"));
      else {
        var r = S.readiness(step);
        ready.appendChild(p(r.message));
        if (!r.enoughData) {
          ready.appendChild(h("div.tbq-stack--sm", null,
            h("p.tbq-small", null, h("strong", null, r.n + " of " + r.minNeeded), " first attempts for " + name + ". " + plural(Math.max(0, r.minNeeded - r.n), "more question") + " needed before this page describes your practice with a narrower range."),
            h("span.tbq-progress", { role: "progressbar", "aria-label": "Questions answered toward the minimum", "aria-valuemin": "0", "aria-valuemax": String(r.minNeeded), "aria-valuenow": String(Math.min(r.n, r.minNeeded)), style: { "--tbq-v": css(Math.min(1, r.n / r.minNeeded)) } })));
        }
        if (r.n) {
          ready.appendChild(h("div.tbq-stack--sm", null, meter(r.interval, r.firstAttemptAccuracy, "First-attempt accuracy for " + name),
            h("p.tbq-small", null, "Range ", h("strong", null, rangeText(r.interval)), " · plain number " + pct(r.firstAttemptAccuracy) + " · " + plural(r.n, "question") + (r.timedShare != null ? " · " + pct(r.timedShare) + " of them under a clock" : ""))));
        }
        ready.appendChild(h("div.tbq-grid.tbq-grid--2", null,
          h("div", null, h("h3.tbq-h3", null, "What this tells you"), h("ul.tbq-small", null, h("li", null, "How often you were right on a first try in this question set."), h("li", null, "How wide the uncertainty still is."), h("li", null, "Which content areas you have not practiced yet."))),
          h("div", null, h("h3.tbq-h3", null, "What it does not tell you"), h("ul.tbq-small", null, h("li", null, "It is not a predicted PANCE or FNP score or pass chance. This tool has no data linking these questions to real exam results."), h("li", null, "These are draft practice questions, not official ones."), h("li", null, "Your real result comes only from the certifying board.")))));
      }
      body.appendChild(ready);

      /* weakest */
      var weak = h("section.tbq-card.tbq-card--flat.tbq-stack", null, h("h2.tbq-card__title", null, "Weakest areas"));
      if (st.weakest.length) {
        weak.appendChild(small("Ranked by the top of each range, so an area is not called weak after a few unlucky questions."));
        weak.appendChild(h("ul.tbqv-list", null, st.weakest.map(function (w) {
          var q = one ? { step: step } : {}; q[w.kind === "system" ? "systems" : "disciplines"] = w.id;
          return h("li.tbqv-item", null, h("div.tbqv-item__main.tbq-stack--sm", null,
            h("div.tbqv-item__title", null, w.label, " ", h("span.tbq-chip", null, w.kind === "system" ? "Subject" : "Question type"), w.belowOverall ? h("span.tbq-chip.tbq-chip--warn", null, "Below your overall range") : null),
            meter(w.interval, w.accuracy, w.label),
            h("div.tbq-small.tbq-muted", null, pct(w.accuracy) + " · range " + rangeText(w.interval) + " · " + plural(w.n, "question"))),
            h("div.tbq-row", null, h("a.tbq-btn.tbq-btn--secondary.tbq-btn--sm", { href: buildHref(q), "aria-label": "Practice this: " + w.label }, "Practice this"),
              w.kind === "system" ? h("a.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { href: guideHref(w.id), "data-tbqv-guide": w.id, "aria-label": "Study guide: " + w.label }, "Study guide") : null));
        })));
        if (one) weak.appendChild(h("div.tbq-row", null, link("Practice my weakest areas together", buildHref({ step: step, preset: "weakest" }), "secondary", "play")));
      } else weak.appendChild(p("Not enough questions in any one area yet. An area is listed after " + MIN_N + " first attempts in it. Mixed blocks will get you there.", "tbq-muted"));
      body.appendChild(weak);

      /* tables */
      var missedN = S.counts(f || {}).incorrect;
      body.appendChild(h("section.tbq-stack", null, h("h2.tbq-h2", null, "By subject and by question type"),
        small("First attempts only. \"few\" = fewer than " + MIN_N + " answered, too few to judge. Select an area to see the questions you missed. Each subject has a study guide."),
        areaTable("By subject", st.bySystem, "systems", one ? step : null), areaTable("By question type", st.byDiscipline, "disciplines", one ? step : null),
        T.learn ? h("div.tbq-card.tbq-card--flat.tbqv-hylink", null, h("div.tbq-stack--sm", null, h("h3.tbq-h3", null, "High-yield review"),
          p(missedN ? "The high-yield points and memory aids from the " + plural(missedN, "question") + " you got wrong on your most recent try, in one printable page." : "When you miss a question, its high-yield points and memory aids collect here, in one printable page.", "tbq-small")),
          h("a.tbq-btn.tbq-btn--secondary", { href: "#/highyield?step=" + step }, "Open High-yield review")) : null));

      /* coverage */
      var cov = h("section.tbq-card.tbq-card--flat.tbq-stack", null, h("h2.tbq-card__title", null, "Coverage against the exam outline"));
      var rc = one ? S.readiness(step).blueprintCoverage : null, bp = one && manifest().blueprint ? manifest().blueprint[step] : null;
      if (!one) cov.appendChild(p("Choose one exam above to compare your practice with that exam's content outline.", "tbq-muted"));
      else if (!rc || !rc.areas.length) cov.appendChild(p("This site has no content-outline weights for " + name + ", so this comparison is not shown. The official content outline is on the certifying board's website.", "tbq-muted"));
      else {
        cov.appendChild(h("p.tbq-small", null, h("span.tbq-chip.tbq-chip--warn", null, "Approximate"), step === "fnp" ? " The FNP boards publish domains and age groups, not body-system weights, so these system weights are this site's estimate for primary care. Compare with the " : " The exam weights are the published PANCE blueprint content weights. Confirm against the ", h("a", { href: outlineUrl(step), rel: "noopener" }, step === "fnp" ? "official FNP content outline" : "official PANCE blueprint"), "."));
        cov.appendChild(plainTable("Share of your first attempts compared with the exam weight", ["Content area", "Exam weight", "Your practice", "Questions"], rc.areas.map(function (a) {
          return [a.label, a.weight[0] != null ? a.weight[0] + "–" + a.weight[1] + "%" : "–", a.n ? pct(a.share) : "None yet", a.status === "thin" ? a.n + " (few)" : String(a.n)];
        })));
        if (bp && bp.note) cov.appendChild(small(bp.note));
      }
      body.appendChild(cov);

      /* time */
      var tm = st.time, ex = one ? examCfg(step) : null, pace = ex ? Math.round(ex.blockSeconds / ex.blockSize) : null;
      body.appendChild(h("section.tbq-card.tbq-card--flat.tbq-stack", null, h("h2.tbq-card__title", null, "Time per question and pace"),
        tm.n ? h("div.tbq-grid.tbq-grid--3", null, stat("Mean", secs(tm.meanSeconds)), stat("Median", secs(tm.medianSeconds), "Half of your answers were faster"), stat("Your target", secs(tm.targetSeconds), "From your time settings"), stat("Over target", pct(tm.overTargetShare), "Share of first attempts slower than the target"))
          : p("No timings recorded yet.", "tbq-muted"),
        small((pace ? "The exam allows about " + pace + " seconds per question (" + ex.blockSize + " questions in " + mins(ex.blockSeconds) + "). " + CAVEAT + " " : "") + "It is fine to be slower at first. Add timed blocks as your exam date gets closer, so the pace is not new on test day.")));

      /* trend */
      var tr = h("section.tbq-card.tbq-card--flat.tbq-stack", null, h("h2.tbq-card__title", null, "Trend")), mode = "weeks", holder = h("div.tbq-stack");
      var weeks = st.trend.weeks.slice(-12).map(function (w) { var m = /^(\d+)-W(\d+)$/.exec(w.week) || [0, "", w.week]; return { short: "Week " + +m[2], long: "Week " + +m[2] + ", " + m[1], acc: w.accuracy, iv: w.interval, n: w.n, correct: w.correct }; });
      var tests = st.trend.sessions.filter(function (x) { return x.n > 0; }).slice(-12).map(function (x) { return { short: fmtDate(x.at).replace(/ \d{4}$/, ""), long: (x.label || "Test") + ", " + fmtDate(x.at), acc: x.accuracy, iv: S.util.wilson(x.correct, x.n), n: x.n, correct: x.correct }; });
      function drawTrend() {
        cleanups.forEach(function (fn) { fn(); }); cleanups = [];
        holder.textContent = "";
        var pts = mode === "weeks" ? weeks : tests;
        if (!pts.length) { holder.appendChild(p(mode === "weeks" ? "No weekly data yet." : "No finished tests yet. Finish a test to see it here.", "tbq-muted")); return; }
        var ch = trendChart(pts, mode === "weeks" ? "First-attempt accuracy by week" : "Score by finished test");
        holder.appendChild(ch);
        holder.appendChild(small("Dots are the plain number. The vertical bars show the likely range. Select a point to read it." + (pts.length < 3 ? " With so few points, do not read a direction into this yet." : "")));
        holder.appendChild(h("details.tbqv-details", null, h("summary", null, "Show these numbers as a table"),
          plainTable(mode === "weeks" ? "First-attempt accuracy by week" : "Score by finished test", [mode === "weeks" ? "Week" : "Test", "Questions", "Correct", "Accuracy", "Likely range"], pts.map(function (x) { return [x.long, String(x.n), String(x.correct), pct(x.acc), rangeText(x.iv)]; }))));
        ch.draw();
        cleanups.push(ch.destroy);
      }
      tr.appendChild(seg("Show trend by", [{ id: "weeks", label: "Week (first attempts)" }, { id: "tests", label: "Finished test" }], mode, function (v) { mode = v; drawTrend(); }));
      tr.appendChild(holder);
      body.appendChild(tr);
      drawTrend();

      /* calibration */
      var cal = st.calibration, rated = cal.levels.reduce(function (a, l) { return a + l.n; }, 0);
      var calCard = h("section.tbq-card.tbq-card--flat.tbq-stack", null, h("h2.tbq-card__title", null, "Confidence"));
      if (!rated) calCard.appendChild(p("No confidence ratings yet. When a test asks how sure you are, answer it: the most useful number here is how often you were certain and still wrong." + (S.getSettings().confidencePrompt ? "" : " The confidence question is turned off in Settings."), "tbq-muted"));
      else {
        calCard.appendChild(h("div.tbqv-headline", null, h("div.tbqv-big", null, String(cal.confidentWrong)), h("p", null, h("strong", null, "certain but wrong. "), "These are the most valuable questions to review: you did not know that you did not know. Guesses you got right are worth a second look too.")));
        calCard.appendChild(plainTable("First attempts by how sure you were", ["Confidence", "Questions", "Correct", "Accuracy"], cal.levels.map(function (l) { return [l.label, String(l.n), String(l.correct), l.n >= MIN_N ? pct(l.accuracy) : l.n ? "Not enough yet" : "–"]; })));
        if (cal.unrated) calCard.appendChild(small(plural(cal.unrated, "first attempt") + " had no confidence rating."));
      }
      body.appendChild(calCard);

      /* answer changes */
      var ch = st.answerChanges, take;
      if (!ch.total) take = "No changed answers recorded yet.";
      else if (ch.total < 5) take = "Too few changes to say anything yet.";
      else if (ch.wrongToRight > ch.rightToWrong) take = "So far, changing your answer has helped you more often than it has hurt. Change an answer when you can name a reason, such as a detail you missed.";
      else if (ch.wrongToRight < ch.rightToWrong) take = "So far, changing your answer has hurt you more often than it has helped. Before you change, name the reason. If it is only a feeling, keep your first answer.";
      else take = "So far, changing your answer has helped and hurt you equally often. Change only when you can name a reason.";
      body.appendChild(h("section.tbq-card.tbq-card--flat.tbq-stack", null, h("h2.tbq-card__title", null, "When you changed your answer"),
        h("div.tbq-grid.tbq-grid--3", null, stat("Wrong to right", String(ch.wrongToRight), "The change helped"), stat("Right to wrong", String(ch.rightToWrong), "The change hurt"), stat("Wrong to wrong", String(ch.wrongToWrong), "No difference")),
        p(take)));

      /* error causes */
      var ec = st.errorCauses, causes = S.taxonomy().errorCauses, tagged = causes.reduce(function (a, c) { return a + (ec[c.id] || 0); }, 0);
      var ecCard = h("section.tbq-card.tbq-card--flat.tbq-stack", null, h("h2.tbq-card__title", null, "Why you missed questions"));
      if (!tagged) ecCard.appendChild(p("No causes marked yet. When you review a missed question, mark why you missed it. Knowing the cause tells you what to fix: knowledge, reading or timing.", "tbq-muted"));
      else ecCard.appendChild(h("ul.tbqv-bars", null, causes.map(function (c) {
        var n = ec[c.id] || 0;
        return h("li", null, h("span.tbqv-bars__label", null, c.label), h("span.tbq-progress", { "aria-hidden": "true", style: { "--tbq-v": css(n / tagged) } }), h("span.tbqv-bars__n", null, String(n)));
      })));
      if (ec.untagged) ecCard.appendChild(small(plural(ec.untagged, "missed question") + " with no cause marked yet."));
      body.appendChild(ecCard);
    }
    draw();
    return function () { cleanups.forEach(function (fn) { fn(); }); };
  }

  /* ───────────── plan ───────────── */
  function renderPlan(root, params, ctx) {
    var pg = page(root, "narrow"), out = h("div.tbq-stack--lg"), plan = S.getPlan(), set = S.getSettings();
    var o = { step: (plan && plan.step) || defaultStep(), examDate: (plan && plan.examDate) || "", daysPerWeek: (plan && plan.daysPerWeek) || 6, dailyGoal: (plan && plan.dailyGoal) || set.dailyGoal };
    pg.appendChild(h("header.tbq-stack--sm", null, h("h1.tbq-h1", null, "Study plan"), p("Tell the app your exam date and how much you can study. It spreads the remaining questions over the days you have. Everything is optional and you can change it at any time.", "tbq-muted")));
    var dateId = "tbqv-date", dateErr = h("span.tbq-hint.tbq-hint--error", { id: "tbqv-date-err" });
    var date = h("input.tbq-input", { type: "date", id: dateId, min: today(), value: o.examDate, "aria-describedby": "tbqv-date-hint tbqv-date-err" });
    function save(msg) {
      var r = S.setPlan({ step: o.step, examDate: o.examDate || null, daysPerWeek: o.daysPerWeek, dailyGoal: o.dailyGoal });
      if (!r.ok) { dateErr.textContent = r.message || "The plan could not be saved."; return; }
      dateErr.textContent = "";
      savePrefs({ step: o.step });
      draw();
      ctx.announce(msg || "Plan saved.");
    }
    date.addEventListener("change", function () {
      if (date.value && date.value < today()) { dateErr.textContent = "That date is in the past. Choose your exam date, or leave it empty."; return; }
      o.examDate = date.value; save();
    });
    var clear = btn("Clear plan", "quiet", function () {
      ui.confirm("This removes your exam date, study days and daily goal. Your answers and history are not touched.", { title: "Clear the study plan?", okLabel: "Clear plan" }).then(function (ok) {
        if (!ok) return;
        S.setPlan(null); ctx.announce("Plan cleared."); ctx.go(params.path);
      });
    });
    var clearRow = h("div.tbq-row", null, clear), unsaved = small("Nothing is saved until you change something above.");
    pg.appendChild(card("Your plan", [
      stepIds().length > 1 ? seg("Exam", stepOpts(false), o.step, function (v) { o.step = v; save(); }) : null,
      h("div.tbq-field", null, h("label.tbq-label", { for: dateId }, "Exam date"), date, h("span.tbq-hint", { id: "tbqv-date-hint" }, "Optional. The PANCE is offered year-round; FNP candidates test within their approved testing window. Leave it empty if you do not know your date yet."), dateErr),
      stepper("Study days per week", o.daysPerWeek, 1, 7, 1, function (v) { o.daysPerWeek = v; save(); }, { unit: "days", hint: "Any days. A rest day each week is a good idea." }),
      stepper("Daily goal", o.dailyGoal, 1, 500, 5, function (v) { o.dailyGoal = v; save(); }, { unit: "questions", hint: "A goal you can keep on a working day is better than a large one you cannot." }),
      clearRow, unsaved
    ]));

    /* The store's plan can also hold eligibilityEnd / attemptsUsed / timelineNotes (a licensing-exam timeline from the app
       this one was copied from). The QE has no eligibility period or attempt limit, so nothing here shows or edits them. */
    pg.appendChild(out);

    function draw() {
      out.textContent = "";
      var ps = S.planStatus(), st = S.stats(), cur = S.getSettings(), step = ps.step || o.step, f = ps.hasPlan && !ps.dueScope ? null : { step: step };
      clearRow.hidden = !ps.hasPlan; unsaved.hidden = ps.hasPlan;
      var tiles = h("div.tbq-grid.tbq-grid--3");
      if (ps.daysLeft != null) { tiles.appendChild(stat("Days left", String(ps.daysLeft), "Until " + fmtDay(ps.examDate, { day: "numeric", month: "short", year: "numeric" }))); tiles.appendChild(stat("Study days left", String(ps.studyDaysLeft), "At " + plural(o.daysPerWeek, "day") + " a week")); }
      if (ps.suggestedPerDay != null) tiles.appendChild(stat("Suggested per study day", String(ps.suggestedPerDay), "New questions, to see all " + ps.unseen + " unused in time"));
      else if (ps.unseen != null) {
        /* without a saved plan the store counts every exam: show the exam chosen above instead, and say which one it is */
        var unusedHere = ps.step ? ps.unseen : S.counts({ step: step }).unused;
        tiles.appendChild(stat("Unused questions", String(unusedHere), S.label("step", step) + " only"));
      }
      tiles.appendChild(stat("Reviews due today", String(ps.dueToday), "From spaced review" + (ps.dueScope ? ", " + S.label("step", ps.dueScope) : stepIds().length > 1 ? ", all exams" : "")));
      tiles.appendChild(stat("Answered today", ps.answeredToday + " of " + ps.dailyGoal, ps.answeredToday >= ps.dailyGoal ? "Today's goal is met" : "Daily goal"));
      var na = ps.nextAction, status = h("section.tbq-card.tbq-card--flat.tbq-stack", null, h("h2.tbq-card__title", null, "Where you are"), tiles, p(ps.message));
      if (ps.onTrack === true) status.appendChild(h("p", null, h("span.tbq-chip.tbq-chip--ok", null, "On track"), " Your daily goal covers the questions that are left."));
      else if (ps.onTrack === false) status.appendChild(h("p", null, h("span.tbq-chip.tbq-chip--accent", null, "Tight"), " The remaining questions need more than your daily goal. You do not have to see every question: mixed blocks and your weaker areas matter more than finishing the bank."));
      if (na && na.count > 0 && na.pool) status.appendChild(h("p", null, h("strong", null, "Suggested next: "), na.label + "."));
      if (na && na.count > 0 && na.pool) status.appendChild(h("div.tbq-row", null, btn(na.type === "review" ? "Start review" : "Start", "primary", function () { startTest(ctx, { step: na.type === "review" ? ps.dueScope || undefined : step, pool: na.pool, mode: na.mode || "tutor", count: na.count }); }, "play")));
      else if (na) status.appendChild(p(na.label + ".", "tbq-muted"));
      out.appendChild(status);

      /* week */
      var t = today(), dow = (dayDate(t).getDay() + 6) % 7, act = {};
      try { act = S.activity() || {}; } catch (e) {}
      /* the first day this device recorded an answer: earlier days are not "rest days" */
      var firstDay = Object.keys(act).filter(function (k) { return act[k] > 0; }).sort()[0] || t;
      var rows = [];
      for (var i = 0; i < 7; i++) {
        var d = S.util.addDays(t, i - dow), isToday = d === t, text;
        if (d < t) text = act[d] ? plural(act[d], "question") + " answered" : d < firstDay ? "Before you started" : "Rest day";
        else if (isToday) text = ps.answeredToday + " of " + ps.dailyGoal + " answered · " + plural(ps.dueToday, "review") + " due";
        else { var nd = S.dueCount(f, d) - S.dueCount(f, S.util.addDays(d, -1)); text = nd > 0 ? plural(nd, "review") + " coming due" : "No reviews coming due yet"; }
        if (ps.examDate === d) text = "Exam day. " + text;
        rows.push(h("li" + (isToday ? ".tbqv-week__today" : ""), isToday ? { "aria-current": "date" } : null, h("span.tbqv-week__day", null, fmtDay(d) + (isToday ? " (today)" : "")), h("span.tbqv-week__what", null, text)));
      }
      out.appendChild(h("section.tbq-card.tbq-card--flat.tbq-stack", null, h("h2.tbq-card__title", null, "This week"), h("ul.tbqv-week", null, rows),
        small((ps.suggestedPerDay != null && ps.unseen ? "On a study day: about " + plural(ps.suggestedPerDay, "new question") + ", plus the reviews that are due. " : "") + "A missed day is not a failure. The plan spreads what is left over the days that remain." + (st.streak.current > 1 ? " Current streak: " + plural(st.streak.current, "day") + "." : ""))));

      /* pacing ramp */
      var weeksLeft = ps.daysLeft != null ? ps.daysLeft / 7 : null, stage = weeksLeft == null ? -1 : weeksLeft > 8 ? 0 : weeksLeft > 4 ? 1 : 2;
      var stages = [{ when: "More than 8 weeks before the exam", m: 1.5 }, { when: "4 to 8 weeks before", m: 1.25 }, { when: "The last 4 weeks", m: 1 }];
      var ramp = h("section.tbq-card.tbq-card--flat.tbq-stack", null, h("h2.tbq-card__title", null, "Optional: start with extra time, then tighten"),
        p("If long vignettes are still slow for you, you can begin with extra time and move toward standard time as the exam gets closer. This is a suggestion, not a rule. Nothing changes unless you choose it."),
        h("ul.tbqv-list", null, stages.map(function (sg, i) {
          var on = cur.timeMultiplier === sg.m;
          return h("li.tbqv-item" + (i === stage ? ".tbqv-item--now" : ""), null, h("div.tbqv-item__main", null, h("div.tbqv-item__title", null, sg.when, i === stage ? h("span.tbq-chip.tbq-chip--accent", null, "You are here") : null),
            h("div.tbq-small.tbq-muted", null, multLabel(sg.m) + " time" + (sg.m === 1 ? " (standard exam pace)" : ""))),
            on ? h("span.tbq-chip.tbq-chip--ok", null, "In use") : btn("Use " + multLabel(sg.m), "secondary", function () { S.setSettings({ timeMultiplier: sg.m }); ctx.announce("Extra time set to " + multLabel(sg.m) + "."); draw(); }));
        })),
        small("Your current setting is " + multLabel(cur.timeMultiplier) + ". If you have approved test accommodations, keep the time you were approved for. " + (weeksLeft == null ? "Add an exam date to see which stage you are in." : "")));
      ramp.querySelectorAll(".tbq-btn").forEach(function (b) { b.classList.add("tbq-btn--sm"); });
      out.appendChild(ramp);
    }
    draw();
  }

  /* ───────────── browse ───────────── */
  /* Other names for the same condition, so a disease name finds the questions filed under its cause and the other way
     round ("beriberi" finds the thiamine items). Each group is one idea; U.K. spellings are included.
     Terms of 3 letters or fewer only match as whole words. */
  var SYNONYMS = [
    ["beriberi", "thiamine", "vitamin b1", "wernicke", "korsakoff"], ["scurvy", "vitamin c", "ascorbic"], ["pellagra", "niacin", "vitamin b3"],
    ["rickets", "osteomalacia", "vitamin d"], ["cobalamin", "vitamin b12", "b12", "pernicious"], ["folate", "folic acid"],
    ["heart attack", "myocardial infarction", "stemi", "nstemi", "acute coronary"], ["stroke", "cerebrovascular", "cva"],
    ["high blood pressure", "hypertension", "hypertensive"], ["diabetes", "diabetic", "hyperglycemia", "hyperglycaemia"], ["dka", "ketoacidosis"],
    ["tb", "tuberculosis"], ["pulmonary embolism", "pulmonary embolus", "thromboembolism", "dvt", "deep vein thrombosis", "vte"],
    ["heart failure", "chf", "cardiac failure"], ["copd", "emphysema", "chronic bronchitis"], ["afib", "atrial fibrillation"],
    ["lupus", "sle"], ["rheumatoid", "ra"], ["uti", "urinary tract infection", "cystitis", "pyelonephritis"], ["gerd", "reflux"],
    ["ibd", "crohn", "ulcerative colitis"], ["pid", "pelvic inflammatory"], ["adhd", "attention deficit"], ["ptsd", "post traumatic", "posttraumatic"],
    ["ocd", "obsessive"], ["ckd", "chronic kidney"], ["aki", "acute kidney injury", "acute renal failure"], ["kidney", "renal"], ["hiv", "aids"],
    ["hcc", "hepatocellular"], ["dic", "disseminated intravascular"], ["down syndrome", "trisomy 21"], ["kidney stone", "nephrolithiasis", "renal colic", "urolithiasis"],
    ["gout", "urate", "uric acid"], ["preeclampsia", "pre eclampsia", "eclampsia", "hellp"], ["miscarriage", "spontaneous abortion"],
    ["hyperthyroidism", "graves", "thyrotoxicosis"], ["hypothyroidism", "hashimoto", "myxedema", "myxoedema"], ["cushing", "hypercortisolism"],
    ["addison", "adrenal insufficiency"], ["seizure", "epilepsy", "convulsion", "status epilepticus"], ["sepsis", "septic"],
    ["anemia", "anaemia"], ["tumor", "tumour"], ["edema", "oedema"], ["pediatric", "paediatric"], ["diarrhea", "diarrhoea"],
    ["hemorrhage", "haemorrhage", "bleeding"], ["esophag", "oesophag"], ["estrogen", "oestrogen"], ["leukemia", "leukaemia"], ["hematology", "haematology"],
    ["gynecology", "gynaecology"], ["orthopedic", "orthopaedic"], ["ischemia", "ischaemia", "ischemic", "ischaemic"], ["fetal", "foetal", "fetus", "foetus"]
  ];
  var synIndex = null;
  function synonymsOf(word) {
    if (!synIndex) {
      synIndex = Object.create(null);
      SYNONYMS.forEach(function (g) { g.forEach(function (t) { synIndex[t] = (synIndex[t] || []).concat(g); }); });
    }
    var out = [word];
    Object.keys(synIndex).forEach(function (t) { if (t === word || (word.length >= 4 && t.indexOf(word) === 0)) out = out.concat(synIndex[t]); });
    return out.filter(function (x, i) { return out.indexOf(x) === i; });
  }
  /* the query as a list of alternatives per term; known phrases ("heart attack") stay one term */
  function searchTerms(raw) {
    var qs = " " + String(raw || "").toLowerCase().replace(/[-\u2010-\u2014]/g, " ").replace(/\s+/g, " ").trim() + " ", out = [];
    SYNONYMS.forEach(function (g) { g.forEach(function (t) {
      if (t.indexOf(" ") > -1 && qs.indexOf(" " + t + " ") > -1) { out.push(synonymsOf(t)); qs = qs.replace(" " + t + " ", " "); }
    }); });
    return out.concat(qs.split(" ").filter(Boolean).map(synonymsOf));
  }
  /* a term matches at the start of a word ("esophag" finds "esophagitis"); short terms and terms ending in a digit
     must match the whole word ("vitamin b1" does not find "vitamin b12") */
  var termRe = Object.create(null);
  function termHit(hay, term, typed) {
    /* what the learner typed (4+ letters) may match anywhere, as before: "cardio" finds "echocardiogram" */
    if (typed && term.length > 3 && !/[0-9]$/.test(term)) return hay.indexOf(term) > -1;
    var re = termRe[term];
    if (!re) {
      var t = term.replace(/[^a-z0-9 ]/g, "");
      re = termRe[term] = new RegExp("(^|[^a-z0-9])" + t + (t.length <= 3 || /[0-9]$/.test(t) ? "([^a-z0-9]|$)" : ""));
    }
    return re.test(hay);
  }
  /* what the search looks at: topic, tags, the question text (stem and lead) and the glossary terms; never the
     answer choices or the explanation, so a search does not give the answer away */
  var hayCache = typeof WeakMap === "function" ? new WeakMap() : null;
  function searchText(q) {
    var v = hayCache && hayCache.get(q);
    if (v) return v;
    v = [q.topic, (q.tags || []).join(" "), q.stem, q.lead, (Array.isArray(q.glossary) ? q.glossary.map(function (g) { return g && g.term; }).join(" ") : "")]
      .join(" ").toLowerCase().replace(/[-\u2010-\u2014]/g, " ");
    if (hayCache) hayCache.set(q, v);
    return v;
  }
  var browseState = { step: "", system: "", discipline: "", status: "", q: "", page: 0, hide: false };
  function renderBrowse(root, params, ctx) {
    var pg = page(root), b = browseState, bank = S.bank(), all = (bank && bank.questions) || [], tax = S.taxonomy();
    var list = h("ul.tbqv-list.tbqv-qlist"), info = h("p.tbq-small.tbq-muted", { role: "status" }), pager = h("div.tbq-row.tbq-row--between"), emptyBox = h("div");
    if (params.query && params.query.status) { b.status = params.query.status; b.page = 0; }
    pg.appendChild(h("header.tbq-stack--sm", null, h("h1.tbq-h1", null, "Browse questions"), p("Every question in the bank. Search looks at topics, tags and the question text, and knows common other names for a condition (for example, beriberi finds thiamine deficiency). It does not search the answers or explanations.", "tbq-muted"),
      T.learn ? h("p", null, h("a", { href: "#/highyield" }, "High-yield review"), ": the key points and memory aids from the questions you missed, on one page.") : null));
    var searchId = "tbqv-search", search = h("input.tbq-input", { type: "search", id: searchId, value: b.q, placeholder: "For example: beriberi, anemia, consent", autocomplete: "off", enterkeyhint: "search" });
    search.addEventListener("input", ui.debounce(function () { b.q = search.value; b.page = 0; draw(true); }, 200));
    function opt(first, items) { return [{ id: "", label: first }].concat(items.filter(function (x) { return x.count == null || x.count > 0; }).map(function (x) { return { id: x.id, label: x.label + (x.count != null ? " (" + countLabel(x) + ")" : "") }; })); }
    function sel(label, key, opts) { return select(label, opts, b[key], function (v) { b[key] = v; b.page = 0; draw(true); }); }
    var hide = check("Hide topics of questions I have not answered", b.hide, function (v) { b.hide = v; draw(); });
    pg.appendChild(h("section.tbq-card.tbq-card--flat.tbq-stack", { "aria-label": "Filters" },
      h("div.tbq-field", null, h("label.tbq-label", { for: searchId }, "Search questions"), search),
      h("div.tbqv-filters", null,
        sel("Exam", "step", opt("All exams", tax.steps)), sel("Subject", "system", opt("All subjects", tax.systems)), sel("Question type", "discipline", opt("All question types", tax.disciplines)),
        sel("Status", "status", [{ id: "", label: "Any status" }, { id: "unused", label: "Unused" }, { id: "correct", label: "Correct" }, { id: "incorrect", label: "Incorrect" }, { id: "flagged", label: "Flagged" }, { id: "note", label: "Has a note" }, { id: "due", label: "Due for review" }])),
      hide,
      h("div.tbq-row", null, btn("Clear filters", "quiet", function () { b.step = b.system = b.discipline = b.status = b.q = ""; b.page = 0; ctx.go(params.name); }))));
    pg.appendChild(h("section.tbq-stack", { "aria-label": "Questions" }, info, list, emptyBox, pager));

    function draw(announce) {
      var words = searchTerms(b.q);
      var found = all.filter(function (q) {
        if (b.step && q.step !== b.step) return false;
        if (b.system && q.system !== b.system) return false;
        if (b.discipline && q.discipline !== b.discipline) return false;
        if (words.length) {
          var hay = searchText(q);
          for (var i = 0; i < words.length; i++) if (!words[i].some(function (t, j) { return termHit(hay, t, j === 0); })) return false;
        }
        if (b.status) {
          var s = S.questionStatus(q.id);
          if (b.status === "flagged") return s.flagged;
          if (b.status === "note") return !!s.note;
          if (b.status === "due") return s.due;
          return s.status === b.status;
        }
        return true;
      });
      var pages = Math.max(1, Math.ceil(found.length / PAGE));
      b.page = Math.max(0, Math.min(b.page, pages - 1));
      var from = b.page * PAGE, slice = found.slice(from, from + PAGE);
      list.textContent = ""; emptyBox.textContent = ""; pager.textContent = "";
      slice.forEach(function (q) {
        var s = S.questionStatus(q.id), hidden = b.hide && s.status === "unused";
        list.appendChild(h("li", null, h("a.tbqv-q", { href: "#/question/" + encodeURIComponent(q.id) },
          h("span.tbqv-q__topic", null, hidden ? "Topic hidden (not answered yet)" : q.topic),
          h("span.tbqv-q__meta", null,
            h("span.tbq-chip", null, S.label("step", q.step)), h("span.tbq-chip", null, S.label("system", q.system)), h("span.tbq-chip", null, S.label("difficulty", q.difficulty)),
            h("span.tbq-chip" + (s.status === "correct" ? ".tbq-chip--ok" : s.status === "incorrect" ? ".tbq-chip--bad" : ""), null, s.status === "correct" ? "Correct" : s.status === "incorrect" ? "Incorrect" : "Unused"),
            s.flagged ? h("span.tbq-chip.tbq-chip--accent", null, "Flagged") : null, s.note ? h("span.tbq-chip.tbq-chip--accent", null, "Note") : null, s.due ? h("span.tbq-chip.tbq-chip--accent", null, "Due") : null,
            q.status === "physician-reviewed" ? h("span.tbq-chip.tbq-chip--ok", null, "Physician reviewed") : h("span.tbq-chip.tbq-chip--draft", null, "Draft")))));
      });
      var text = found.length ? "Showing " + (from + 1) + " to " + (from + slice.length) + " of " + plural(found.length, "question") + (found.length < all.length ? " (" + all.length + " in the bank)" : "") + "." : "No questions match.";
      info.textContent = text;
      if (!found.length) emptyBox.appendChild(h("div.tbq-card.tbq-card--flat.tbqv-emptycard", null, h("h2.tbq-h2", null, all.length ? "No questions match these filters" : "The question bank is empty"),
        p(all.length ? (b.status && b.status !== "unused" ? "Statuses fill in as you answer, flag and take notes on questions. Try \"Any status\", or a shorter search word." : "Try a shorter search word, or clear a filter.") : "No question files are loaded.", "tbq-muted")));
      if (pages > 1) {
        var go = function (d) { return function () { b.page += d; draw(true); list.scrollIntoView({ block: "start" }); var a = list.querySelector("a"); if (a) a.focus({ preventScroll: true }); }; };
        var prev = btn("Previous", "secondary", go(-1), "chevron-left"), next = btn("Next", "secondary", go(1));
        next.appendChild(ui.icon("chevron-right", { size: 18 }));
        prev.disabled = b.page === 0; next.disabled = b.page >= pages - 1;
        pager.appendChild(prev); pager.appendChild(h("span.tbq-small.tbq-muted", null, "Page " + (b.page + 1) + " of " + pages)); pager.appendChild(next);
      }
      if (announce) ctx.announce(text);
    }
    draw();
  }

  /* ───────────── settings ───────────── */
  function download(name, text) {
    var url = URL.createObjectURL(new Blob([text], { type: "application/json" })), a = h("a", { href: url, download: name, style: "display:none" });
    document.body.appendChild(a); a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 1500);
  }
  function filePicker(label, kind, onData, icon) {
    var input = h("input.tbq-vh", { type: "file", accept: ".json,application/json", tabindex: "-1", "aria-hidden": "true" });
    input.addEventListener("change", function () {
      var f = input.files && input.files[0];
      if (!f) return;
      var fr = new FileReader();
      fr.onload = function () { var data, err = null; try { data = JSON.parse(String(fr.result)); } catch (e) { err = "That file is not valid JSON. Choose a .json file."; } onData(err, data, f.name); input.value = ""; };
      fr.onerror = function () { onData("The file could not be read.", null, f.name); input.value = ""; };
      fr.readAsText(f);
    });
    return h("span", null, input, btn(label, kind, function () { input.click(); }, icon || "upload"));
  }
  function renderSettings(root, params, ctx) {
    var pg = page(root, "narrow"), set = S.getSettings(), tax = S.taxonomy(), rerender = function () { ctx.go(params.path); };
    function put(patch, msg) {
      var r = S.setSettings(patch);
      set = r.settings || S.getSettings();
      if (T.applySettings) T.applySettings(set);
      if (r.ok === false && r.persisted === false) ui.toast("The setting is in use but could not be saved on this device.", { kind: "warning" });
      else ctx.announce(msg || "Saved.");
    }
    pg.appendChild(h("header.tbq-stack--sm", null, h("h1.tbq-h1", null, "Settings"), p("Changes are saved on this device as soon as you make them.", "tbq-muted")));

    pg.appendChild(card("Appearance", [
      seg("Theme", [{ id: "auto", label: "Match my device" }, { id: "light", label: "Light" }, { id: "dark", label: "Dark" }, { id: "contrast", label: "High contrast" }], set.theme, function (v) { put({ theme: v }, "Theme changed."); }),
      seg("Text size", [{ id: 0.9, label: "Small" }, { id: 1, label: "Standard" }, { id: 1.15, label: "Large" }, { id: 1.3, label: "Larger" }, { id: 1.5, label: "Largest" }], set.fontScale, function (v) { put({ fontScale: v }, "Text size changed."); }, "Applies to the whole app, including questions and explanations."),
      seg("Motion", [{ id: "auto", label: "Match my device" }, { id: "on", label: "Reduce motion" }, { id: "off", label: "Allow motion" }], set.reducedMotion, function (v) { put({ reducedMotion: v }, "Motion setting changed."); }),
      h("fieldset.tbq-field", null, h("legend", null, "Reading"), h("div.tbq-choices", null,
        check("Easier reading: more space between letters, words and lines", set.easyRead === true, function (v) { put({ easyRead: v }, v ? "Easier reading spacing is on." : "Easier reading spacing is off."); })),
        h("span.tbq-hint", null, "Helps with dyslexia and with reading long questions."))
    ]));
    /* the phone app: install, more (js/grow.js). No account: this app has no sign-up and no sync. */
    if (T.grow) pg.appendChild(card("The app", [
      p(T.grow.installed() ? "You are using the installed app." : "Add PA & NP Boards Practice to your home screen: one tap to open, works offline."),
      p("There is no account. Your progress lives on this device; to move it to another one, export a backup file under Your data below and import it there.", "tbq-small tbq-muted"),
      h("div.tbq-row", null, T.grow.installed() ? null : link("Add to home screen", "#/install", "secondary", "download"), link("Study guides", guideHref(), "secondary", "book"), link("Apps by Dr. C", "#/more", "quiet"))
    ]));

    var plan = S.getPlan();
    pg.appendChild(card("Test defaults", [
      stepper("Time per question", set.secondsPerQuestion, 30, 600, 15, function (v) { put({ secondsPerQuestion: v }); }, { unit: "seconds", hint: "Used when a test's timer is on. The PANCE allows 60 seconds per question (60 questions an hour); the FNP exams allow 72." }),
      seg("Extra time", MULTS.map(function (m) { return { id: m, label: multLabel(m) }; }), set.timeMultiplier, function (v) { put({ timeMultiplier: v }); }, "Extra time: for approved accommodations, or while you build speed. Applies to tests with the timer on and to exam simulations."),
      h("fieldset.tbq-field", null, h("legend", null, "During a test"), h("div.tbq-choices", null,
        check("Ask how sure I am after each answer", set.confidencePrompt, function (v) { put({ confidencePrompt: v }); }),
        check("Explain terms and abbreviations when a question has a glossary", set.showGlossary, function (v) { put({ showGlossary: v }); }),
        check("Show the timer", set.showTimer !== false, function (v) { put({ showTimer: v }, v ? "The timer will be shown." : "The timer will be hidden."); }),
        check("Show the pace hint under the timer (ahead of pace, on pace, behind pace)", set.showPace !== false, function (v) { put({ showPace: v }); }),
        check("Keyboard shortcuts", set.keyboardShortcuts, function (v) { put({ keyboardShortcuts: v }); })),
        h("span.tbq-hint", null, "With the timer hidden, time is still counted and you are still told when 5 minutes and 1 minute are left. You can also switch the timer and the pace hint during a test.")),
      seg("Lab units", [{ id: "us", label: "U.S. conventional" }, { id: "si", label: "SI" }], set.units, function (v) { put({ units: v }); }, "U.S. conventional units are the ones used in most U.S. hospitals. SI is there if you prefer it; the lab values reference shows the unit you choose first."),
      stepper("Daily goal", set.dailyGoal, 1, 500, 5, function (v) { put({ dailyGoal: v }); }, { unit: "questions", hint: plan && plan.dailyGoal ? "Your study plan has its own daily goal (" + plan.dailyGoal + "), which is used while the plan exists." : "Used for today's progress on the home screen." })
    ]));

    /* your data */
    var info = S.storageInfo(), used = S.counts(), nTests = S.listSessions().length;
    var importMsg = h("div", { role: "status" });
    function doImport(err, data, name) {
      importMsg.textContent = "";
      if (err || !data || data.format !== "tbq-backup" || !data.data || typeof data.data !== "object") {
        importMsg.appendChild(ui.banner("error", err || "\"" + name + "\" is not a backup file from this app. Backup files are made with the Export button on this page."));
        return;
      }
      var d = data.data, nq = d.history && typeof d.history === "object" ? Object.keys(d.history).length : 0, ns = Array.isArray(d.sessions) ? d.sessions.length : 0;
      ui.modal({
        title: "Import this backup?",
        body: h("div.tbq-stack", null, h("p", null, "Backup from " + (data.exportedAt ? fmtDate(data.exportedAt) : "an unknown date") + ": history for " + plural(nq, "question") + " and " + plural(ns, "test") + "."),
          h("p", null, h("strong", null, "Add to this device: "), "keeps what is here and adds what is in the file. Your settings, plan and notes on this device stay."),
          h("p", null, h("strong", null, "Replace: "), "deletes everything on this device first (" + plural(used.used, "answered question") + ", " + plural(nTests, "test") + ", settings, plan) and loads the file instead.")),
        actions: [{ label: "Cancel", value: null, kind: "quiet" }, { label: "Replace everything", value: "replace", kind: "danger" }, { label: "Add to this device", value: "merge", kind: "primary", autofocus: true }]
      }).then(function (choice) {
        if (!choice) return;
        var run = function () {
          var r = S.importAll(data, { merge: choice === "merge" });
          if (!r.ok && r.persisted !== false) { importMsg.appendChild(ui.banner("error", r.message || "The backup could not be imported. Nothing was changed.")); return; }
          if (T.applySettings) T.applySettings(S.getSettings());
          ui.toast("Backup imported: history for " + plural(r.imported.questions, "question") + ", " + plural(r.imported.sessions, "test") + (r.persisted === false ? ". It could not be saved fully: storage may be full." : "."), { kind: r.persisted === false ? "warning" : "success" });
          rerender();
        };
        if (choice === "merge") { run(); return; }
        ui.confirm("This deletes all practice data now on this device: history for " + plural(used.used, "answered question") + ", " + plural(nTests, "test") + ", notes, flags, settings, study plan and imported question sets. The backup file is loaded in its place. This cannot be undone.",
          { title: "Replace everything on this device?", okLabel: "Delete and replace", danger: true }).then(function (ok) { if (ok) run(); });
      });
    }
    var scope = "all", rStep = stepIds()[0], rSys = tax.systems[0].id, opt = { notes: false, flags: false, tests: false };
    var stepSel = select("Which exam", tax.steps, rStep, function (v) { rStep = v; }), sysSel = select("Which subject", tax.systems.filter(function (s) { return s.count > 0; }), rSys, function (v) { rSys = v; });
    stepSel.hidden = sysSel.hidden = true;
    var resetBox = h("fieldset.tbq-field.tbq-stack", null, h("legend", null, "Reset question history"),
      small("Start again as often as you like. There is no limit. Notes and flags are kept unless you choose to delete them."),
      seg("What to reset", [{ id: "all", label: "All questions" }, { id: "step", label: "One exam" }, { id: "system", label: "One subject" }].filter(function (x) { return x.id !== "step" || stepIds().length > 1; }), scope, function (v) { scope = v; stepSel.hidden = v !== "step"; sysSel.hidden = v !== "system"; }),
      stepSel, sysSel,
      h("div.tbq-choices", null, check("Also delete my notes", false, function (v) { opt.notes = v; }), check("Also remove my flags", false, function (v) { opt.flags = v; }), check("Also delete finished tests", false, function (v) { opt.tests = v; })),
      h("div.tbq-row", null, btn("Reset history…", "danger", function () {
        var f = scope === "step" ? { step: rStep } : scope === "system" ? { system: rSys } : null, c = S.counts(f);
        var where = scope === "step" ? S.label("step", rStep) : scope === "system" ? S.label("system", rSys) : "all questions";
        var gone = ["Answers, the review schedule and the causes you marked for " + (scope === "all" ? "all " + plural(c.used, "answered question") : plural(c.used, "answered question") + " in " + where) + "."];
        if (opt.notes) gone.push("Your notes on those questions.");
        if (opt.flags) gone.push("Your flags on those questions (" + c.flagged + " flagged).");
        if (opt.tests) gone.push(scope === "system" ? "All finished tests, for every subject (tests cannot be split by subject)." : "Finished tests" + (scope === "step" ? " for " + where : "") + " and their results.");
        var kept = [];
        if (!opt.notes) kept.push("notes"); if (!opt.flags) kept.push("flags"); if (!opt.tests) kept.push("finished tests and their scores");
        kept.push("settings", "study plan", "study streak");
        ui.confirm(h("div.tbq-stack", null, h("p", null, h("strong", null, "This will delete:")), h("ul", null, gone.map(function (g) { return h("li", null, g); })), h("p", null, h("strong", null, "Kept: "), kept.join(", ") + "."), h("p", null, "This cannot be undone. Export a backup first if you might want this history back.")),
          { title: "Reset history for " + where + "?", okLabel: "Reset history", danger: true }).then(function (ok) {
          if (!ok) return;
          var o2 = { keepNotes: !opt.notes, keepFlags: !opt.flags, sessions: opt.tests };
          if (scope === "step") o2.step = rStep; if (scope === "system") o2.system = rSys;
          var r = S.resetHistory(o2);
          if (!r.ok && r.persisted !== false) { ui.toast(r.message || "The reset did not work.", { kind: "error" }); return; }
          ui.toast("History reset for " + plural(r.cleared || 0, "question") + ".", { kind: "success" });
          rerender();
        });
      })));
    var keep = { settings: true, custom: true };
    var eraseBox = h("fieldset.tbq-field.tbq-stack", null, h("legend", null, "Erase everything on this device"),
      h("div.tbq-choices", null, check("Keep my settings", true, function (v) { keep.settings = v; }), check("Keep my imported question sets", true, function (v) { keep.custom = v; })),
      h("div.tbq-row", null, btn("Erase everything…", "danger", function () {
        ui.confirm("This deletes all practice data on this device: history for " + plural(used.used, "answered question") + ", " + plural(nTests, "test") + ", every note and flag, the study plan and the study streak" + (keep.settings ? "" : ", your settings") + (keep.custom ? "" : ", your imported question sets") + ". This cannot be undone. Export a backup first if you might want it back.",
          { title: "Erase everything on this device?", okLabel: "Erase everything", danger: true }).then(function (ok) {
          if (!ok) return;
          S.resetAll({ keepSettings: keep.settings, keepCustom: keep.custom });
          if (T.applySettings) T.applySettings(S.getSettings());
          ui.toast("Everything was erased from this device.", { kind: "success" });
          rerender();
        });
      })));
    pg.appendChild(card("Your data", [
      p("Your answers, notes and plan are stored in this browser on this device. They are not sent to a server, so there is no account that can lose your progress, and also no automatic copy. Export a backup now and then, and before you clear your browser data. A backup file is also how you move your progress to another phone or computer: export it here, then import it there."),
      p(USAGE_NOTE, "tbq-muted"),
      small("On this device now: history for " + plural(used.used, "answered question") + ", " + plural(nTests, "test") + (info.usedBytes != null ? ", about " + Math.max(1, Math.round(info.usedBytes / 1024)) + " KB" : "") + "." + (info.persistent ? "" : " This browser is not saving to disk, so it will be lost when the tab closes.")),
      h("div.tbq-row", null, btn("Export a backup file", "primary", function () {
        download("tebscribe-em-practice-" + today() + ".json", JSON.stringify(S.exportAll()));
        ui.toast("Backup file saved to your downloads. Keep it somewhere safe.", { kind: "success" });
      }, "download"), filePicker("Import a backup…", "secondary", doImport)),
      importMsg, h("hr.tbqv-hr"), resetBox, h("hr.tbqv-hr"), eraseBox
    ]));

    /* custom sets */
    var sets = S.customSets(), customMsg = h("div", { role: "status" });
    function importSet(err, data, name, skip) {
      customMsg.textContent = "";
      if (err) { customMsg.appendChild(ui.banner("error", err)); return; }
      var r = S.importQuestions(data, { name: data && !Array.isArray(data) && (data.name || data.title) ? undefined : String(name || "My questions").replace(/\.json$/i, ""), skipInvalid: !!skip });
      if (r.ok) {
        ui.toast(plural(r.set.count, "question") + " imported as \"" + r.set.name + "\"." + (r.errors && r.errors.length ? " " + plural(r.errors.length, "problem") + " skipped." : ""), { kind: "success" });
        rerender();
        return;
      }
      var errs = r.errors || [];
      customMsg.appendChild(ui.banner("error", h("div.tbq-stack--sm", null, h("p", null, h("strong", null, "\"" + name + "\" was not imported. "), r.message || ""),
        errs.length ? h("ul.tbqv-errs", null, errs.slice(0, 15).map(function (e) { return h("li", null, e); })) : null,
        errs.length > 15 ? h("p", null, "And " + (errs.length - 15) + " more.") : null,
        h("p", null, "Fix the file and try again. ", h("a", { href: "#/help?s=question-format" }, "See the question format"), "."),
        !skip && Array.isArray(data && data.questions ? data.questions : data) && errs.length ? h("div.tbq-row", null, btn("Import only the valid questions", "secondary", function () { importSet(null, data, name, true); })) : null)));
    }
    pg.appendChild(card("Your own question sets", [
      h("p", null, "You can add your own questions from a JSON file in this app's question format. They stay on this device and work like the built-in ones. ", h("a", { href: "#/help?s=question-format" }, "See the question format"), "."),
      h("div.tbq-row", null, filePicker("Import a question file…", "secondary", function (err, data, name) { importSet(err, data, name, false); })),
      customMsg,
      sets.length ? h("ul.tbqv-list", null, sets.map(function (s) {
        return h("li.tbqv-item", null, h("div.tbqv-item__main", null, h("div.tbqv-item__title", null, s.name), h("div.tbq-small.tbq-muted", null, plural(s.count, "question") + " · added " + fmtDate(s.addedAt))),
          h("div.tbq-row", null, h("a.tbq-btn.tbq-btn--secondary.tbq-btn--sm", { href: buildHref({ fileId: s.fileId }), "aria-label": "Start a test from " + s.name }, "Start a test"),
            h("button.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { type: "button", "aria-label": "Remove set " + s.name, onclick: function () {
              ui.confirm("This removes the set \"" + s.name + "\" (" + plural(s.count, "question") + ") from this device. Finished tests keep their scores, but these questions can no longer be opened.", { title: "Remove this question set?", okLabel: "Remove set", danger: true })
                .then(function (ok) { if (ok) { S.removeCustomSet(s.id); ui.toast("Question set removed.", { kind: "success" }); rerender(); } });
            } }, "Remove")));
      })) : small("No sets imported yet.")
    ]));

    /* about */
    var total = S.counts(), reviewed = ((S.bank() && S.bank().questions) || []).filter(function (q) { return q.status === "physician-reviewed"; }).length;
    pg.appendChild(card("About this tool", [
      p("PA & NP Boards Practice by TebScribe is a free practice tool for physician assistants preparing for the PANCE and nurse practitioners preparing for family nurse practitioner (FNP) certification: two full-length practice exams for each, with an explanation for every choice. It needs no account and it has no paid tier."),
      h("p", null, h("strong", null, "Question status. "), REVIEW_NOTE + " Physician reviewed now: " + reviewed + " of " + total.total + ". The others are marked \"Draft\" and can contain mistakes. ", h("a", { href: "#/help?s=quality" }, "How the questions are made"), "."),
      h("p", null, h("strong", null, "Not official. "), TRADEMARK + " The questions are original and are not taken from any examination. The exam simulation is TebScribe's own practice screen, not the official exam software. The tool does not predict an exam score."),
      h("p", null, h("strong", null, "Privacy. "), "Your answers, notes, plan and settings are stored in this browser on this device and are never sent to us. We cannot see them and we cannot restore them. There is no sign-up and no sync. " + USAGE_NOTE + " The website itself uses the same ordinary visit analytics as the rest of tebscribe.com, and those follow the choice you made in the site's consent banner. ", h("a", { href: "#", "data-tb-consent-open": "" }, "Your privacy choices"), "."),
      reviewOn()
        ? h("p", null, h("strong", null, "Reporting a question. "), "Apart from those counts, the one exception is a report you choose to send with \"Report a problem or contest the answer\". It sends the question ID, your answer to it and what you write, with a random number that identifies this browser (no name, no email, no account) to our review service. An AI model, Claude Sonnet, reviews each report, and the physician who runs this site can see every report and every reply. ", h("a", { href: "#/help?s=report" }, "How reports are handled"), ".")
        : h("p", null, h("strong", null, "Reporting a question. "), "\"Report a problem\" under an explanation opens an email to support@tebscribe.com from your own email app, with the question ID filled in. Nothing is sent automatically. A person reads every report. ", h("a", { href: "#/help?s=report" }, "How reports are handled"), "."),
      h("p", null, h("strong", null, "Feedback. "), "The tool is free, with no sign-up. All we ask is honest feedback: tell us what works, what doesn't and what you need next. It goes by email from your own email app; nothing is sent automatically."),
      h("p", null, "For study practice only. Not medical advice."),
      h("div.tbq-row", null, link("Tell us what you need", "#/feedback", "secondary", "note"), link("Help", "#/help", "secondary", "help"), link("Study guides", guideHref(), "secondary", "book"), link("How to memorize", "#/memorize", "quiet", "book"), link("TebScribe", "/", "quiet"))
    ]));
  }

  /* ───────────── help ───────────── */
  /* The shortcut list belongs to exam.js (TBQ.examShortcuts: [{ keys, action, scope: "test"|"review", mode? }]), which
     binds the keys. The copy below is only used if that script did not load. */
  var KEYS_FALLBACK = [
    { keys: "A to H, or 1 to 8", action: "Choose an answer (press again to clear it)", scope: "test" },
    { keys: "Enter", action: "Next question (with explanations after each question: submit the answer, then next)", scope: "test" },
    { keys: "N / P", action: "Next / previous question", scope: "test" },
    { keys: "?", action: "Show every key for the test screen", scope: "test" },
    { keys: "N or →", action: "Next question", scope: "review" },
    { keys: "P or ←", action: "Previous question", scope: "review" }
  ];
  function keyRows(scope) {
    var list = Array.isArray(T.examShortcuts) && T.examShortcuts.length ? T.examShortcuts : KEYS_FALLBACK;
    return list.filter(function (r) { return r.scope === scope; }).map(function (r) {
      return [r.keys, r.action + (r.mode === "tutor" ? " (explanations after each question)" : r.mode === "timed" ? " (explanations at the end)" : "")];
    });
  }
  function renderHelp(root, params, ctx) {
    var pg = page(root, "narrow"), set = S.getSettings(), toc = h("ul.tbqv-toc"), secsBox = h("div.tbq-stack--lg"), want = params.query && params.query.s, target = null;
    pg.appendChild(h("header.tbq-stack--sm", null, h("p.tbq-crumb", null, h("a", { href: "/" }, "← TebScribe")), h("h1.tbq-h1", null, "Help"), p("Short answers about how this practice tool works.", "tbq-muted"),
      fbLine("Something missing, unclear or wrong?", "help")));
    pg.appendChild(h("nav", { "aria-label": "On this page" }, toc));
    pg.appendChild(secsBox);
    function sec(id, title, kids) {
      var hd = h("h2.tbq-card__title", { id: "tbqv-help-" + id, tabindex: "-1" }, title), c = h("section.tbq-card.tbq-card--flat.tbq-stack", null, hd, kids);
      secsBox.appendChild(c);
      toc.appendChild(h("li", null, h("button.tbqv-toc__link", { type: "button", onclick: function () { hd.scrollIntoView({ block: "start" }); hd.focus({ preventScroll: true }); } }, title)));
      if (want === id) target = hd;
    }
    function dl(pairs) { return h("dl.tbqv-dl", null, pairs.map(function (x) { return [h("dt", null, x[0]), h("dd", null, x[1])]; })); }

    sec("quality", "How the questions are made and checked", [
      p(REVIEW_NOTE),
      p("\"Draft: awaiting physician review\" on a question means exactly this: drafted with AI assistance, and not yet reviewed by a physician, PA or NP. Drafts can contain mistakes. Use them for practice, and check anything that looks wrong against a current reference such as a guideline or textbook."),
      p("None of the questions is copied or recalled from a real exam."),
      h("p", null, "If a question looks wrong, choose \"Report a problem or contest the answer\" under its explanation. ", h("a", { href: "#/help?s=report" }, "How reports are handled"), ".")]);

    sec("modes", "Kinds of test: explanations and timer", [
      p("For a practice test you make two separate choices. The exam simulation has its own fixed rules."),
      dl([["Explanations after each question (tutor)", "After each answer you see whether it was right and the full explanation. Good for learning new material."],
        ["Explanations at the end of the test", "You answer every question first, then see your results and all explanations, as on the real exam. Good for practicing test conditions."],
        ["Timer on", "One clock for the whole test: your time per question (Settings, 60 seconds unless you change it, which is the PANCE pace) times the number of questions, times your extra time. When it reaches zero, the test ends and your answers are saved."],
        ["Timer off", "No countdown. The clock counts the time you have used; you can hide it. The time you spend on each question is still recorded, so Performance can show your pace."],
        ["Exam simulation", "Always timed. Sessions in a row (other pages of this app call them blocks), each with its own clock, and optional break time between them. The clock does not stop: Pause only hides the question. You cannot return to a session after you end it. The screen shows the time remaining and a Go to Question list at the top, and Help, Pause, Lab Values, Review, Mark, Previous and Next along the bottom. It is TebScribe's own practice screen, not the official exam software."]]),
      p("Any mix works: explanations after each question with a timer, or at the end without one. There is no good evidence that one way is better than another. Use what fits the day. As your exam date gets closer, do more timed tests with explanations at the end, so the pace is familiar.")]);

    sec("ways", "Ways to practice", [
      p("Home and New test start with \"How do you want to practice?\". Each choice fills in the test builder for you; you can still change anything before you start."),
      dl([["Full simulated exam", "Timed blocks with break time, from all subjects, in the real exam's layout. It has as many blocks as the question bank can fill, up to the full length of the real exam."],
        ["By subject, or by question type", "Opens the builder with the subjects (such as Cardiovascular or Pulmonary) or the question types (such as Most likely diagnosis or Pharmacotherapy) ready to choose. Pick one or more. Under \"Kind of test\" you can make it a practice test or an exam simulation of only those questions; a simulation with fewer questions has fewer blocks and a smaller share of break time."],
        ["My weakest areas", "Up to three subjects or question types where your first-try accuracy is lowest, counting only areas with at least " + MIN_N + " answers so a few unlucky questions do not decide. New questions and ones you missed come first. It starts with your last choices for explanations and timer."],
        ["Everything I got wrong", "Every question you have ever answered wrong, even if you got it right later. \"Only wrong on my last try\" keeps just the ones whose most recent answer was wrong."]])]);

    var fmt = S.taxonomy().steps.map(function (st) { return { s: st, e: examCfg(st.id) }; }).filter(function (x) { return x.e; });
    var paces = fmt.map(function (x) { return Math.round(x.e.blockSeconds / x.e.blockSize); }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    sec("format", "Exam format", [
      p(examFacts()),
      p("In this app's exam simulation:"),
      h("ul", null, fmt.map(function (x) {
        var e = x.e;
        return h("li", null, h("strong", null, x.s.label + ": "), e.blocks + " blocks of up to " + e.blockSize + " questions, " + mins(e.blockSeconds) + " per block, and up to " + mins(e.breakSeconds) + " of break time between them.");
      })),
      paces.length ? p("That is about " + paces.join(" or ") + " seconds per question.") : null,
      formatSource("These facts come from the certifying boards, " + FORMAT_CHECKED + ". Formats change, so confirm with your board before the exam:"),
      p("The simulation has as many blocks as the question bank can fill, so it can be shorter than the real exam. A shorter timed test (timer on, explanations at the end) uses your own time per question from Settings.")]);

    sec("guides", "Study guides", [
      p(GUIDES_TEXT + " Use a guide before a block on a new subject, or after one to fix what you missed."),
      p("On the Performance page, each subject in \"By subject\" and each subject under \"Weakest areas\" has a \"Study guide\" link that opens the guide for that subject. The guides are written the same way as the questions: drafted with AI assistance and not yet reviewed by a clinician, so check anything that looks wrong against a current reference."),
      h("div.tbq-row", null, link("Open the study guides", guideHref(), "secondary", "book"))]);

    sec("keys", "Keyboard shortcuts", [
      p("On a computer you can answer and move between questions with the keyboard during a test. Press ? during a test to see this list again. Shortcuts are " + (set.keyboardShortcuts ? "on" : "off") + " now; you can change this in Settings."),
      plainTable("Keys during a test", ["Key", "What it does"], keyRows("test"), 9),
      plainTable("Keys while you review a finished test", ["Key", "What it does"], keyRows("review"), 9),
      T.sim && T.sim.keys ? plainTable("Keys in an exam simulation (as on the exam screen; the shortcuts above do not apply there)", ["Key", "What it does"], T.sim.keys, 9) : null,
      p("Everything also works by touch and by mouse. No part of the app needs a keyboard.")]);

    sec("memorize", "How to memorize", [
      p("A short guide to the study methods with the best support from learning research, such as testing yourself, spacing your reviews and mixing topics, and how to use memory aids without relying on them too much. It ends with a sample week for a resident on a busy service."),
      h("div.tbq-row", null, link("How to memorize for the EM boards", "#/memorize", "secondary", "book"))]);

    sec("review", "Spaced review", [
      p("Each question you answer is given a date to come back. A question you missed comes back the next day. A question you got right comes back after a week, then after longer and longer gaps. A lucky guess comes back after three days."),
      p("Recalling an answer just before you would forget it is one of the best-supported ways to study. Open \"Review due\" on the home screen for a few minutes each day; it matters more than seeing every question in the bank once.")]);

    sec("range", "Why accuracy is shown as a range", [
      p("If you answer 10 questions and get 7 right, your true level could be much lower or higher than 70%. The range shows where it probably is (a 95% interval). With more questions the range gets narrower."),
      p("Only your first try at each question counts toward the main number. Second tries are easier, so they are shown apart. The app never shows a predicted exam score or pass chance, because it has no data that could support one.")]);

    sec("devices", "Moving your progress to another device", [
      h("ol", null, h("li", null, "On the old device, open Settings and choose \"Export a backup file\"."), h("li", null, "Send the file to the new device (email it to yourself, or use a cloud drive or a cable)."), h("li", null, "On the new device, open Settings and choose \"Import a backup\". \"Add to this device\" keeps what is already there.")),
      p("There is no account and no automatic sync. Clearing your browser data, or using a private window, removes your progress. Export a backup from time to time."),
      h("div.tbq-row", null, link("Open Settings", "#/settings", "secondary", "settings"))]);

    sec("privacy", "Privacy: what stays on this device", [
      p("Your answers, notes, flags, plan and settings are saved in this browser only and are never sent to us. There is no account."),
      p(USAGE_NOTE + " These counts follow the choice you made in the cookie banner; you can change it at any time, and Do Not Track or Global Privacy Control turns them off."),
      p("There is no sign-up and no sync across devices in this app, so no email address or copy of your progress is sent anywhere. To move your progress, use a backup file (Settings, Your data)."),
      h("p", null, h("a", { href: "#", "data-tb-consent-open": "" }, "Your privacy choices"), ". Apart from that, a report you choose to send about a question is the one other thing that leaves this device; see \"Reporting a problem with a question\" below.")]);

    sec("offline", "Using it offline, and adding it to your home screen", [
      p("After the first full load, the app and the questions are kept on your device, so you can practice without a connection. When you see the message \"Ready to use offline\", it is done. This also saves mobile data: later visits download very little."),
      dl([["iPhone or iPad (Safari)", "Tap the Share button, then \"Add to Home Screen\"."], ["Android (Chrome)", "Open the browser menu (three dots), then \"Add to Home screen\" or \"Install app\"."], ["Computer (Chrome or Edge)", "Use the install icon in the address bar, or just bookmark this page."]]),
      p("Offline use needs a browser that supports it, and it does not work in private windows.")]);

    sec("report", "Reporting a problem with a question", reviewOn() ? [
      p("Under every explanation there is \"Report a problem or contest the answer\". Say what is wrong (for example, the answer key, two correct answers, an outdated guideline or a typo), which answer you think is right, and why."),
      p("Reports are checked by Claude Sonnet, an AI model made by Anthropic, usually within minutes. If the question is flawed, it is corrected, a second independent check confirms the correction, and the question comes back to the bank with a note saying what changed. If the question is right, you get a message explaining why. When the AI cannot reach a safe decision, the report waits for the physician who runs this site. The physician can see every report, every AI decision and every reply, and can undo any correction."),
      p("What is sent: the question ID, the answer you chose, what you pick and write in the form, and a random number that identifies this browser so replies reach you. No name, email or account. Replies appear on the Messages page. While your report is open, the question is left out of your new tests unless you untick that box. Past tests and reviews still show it."),
      p("Questions in sets you imported yourself cannot be sent; for those, and whenever the review service is not available, the form offers an email to " + "support@tebscribe.com" + " instead.")] : [
      p("Under every explanation there is \"Report a problem or contest the answer\". It opens an email to support@tebscribe.com from your own email app, with the question ID filled in. Say what is wrong (for example, the answer key, two correct answers, an outdated guideline or a typo), which answer you think is right, and why."),
      p("Nothing is sent automatically, and the app does not see your email. A person reads every report. If a question is wrong, it is corrected in the bank. Replies come by email."),
      p("If your email app does not open, copy the question ID with the \"Copy question ID\" button and write to support@tebscribe.com from any email account.")]);

    sec("feedback", "Feedback: tell us what you need", [
      p("The tool is free and needs no sign-up. All we ask is honest feedback: what works, what doesn't and what you need next, for example more questions in one subject, images, a longer exam simulation, or more in the study guides."),
      p("The feedback page asks a few optional questions and builds an email for you. Your own email app sends it to support@tebscribe.com, so nothing is sent automatically, and we read every message. For a problem with one question, \"Report a problem\" under its explanation is quicker."),
      h("div.tbq-row", null, link("Tell us what you need", "#/feedback", "secondary", "note"))]);

    sec("question-format", "Question format for your own sets", [
      p("A question file is a JSON array of questions (or an object with a name and a questions array). Text is plain text; HTML is rejected. Each question needs these fields:"),
      h("pre.tbqv-pre", { tabindex: "0", "aria-label": "Example question in JSON" }, JSON.stringify({ id: "my-set-001", step: "pance", system: "cardiovascular", discipline: "pharmacology", topic: "First-line therapy for hypertension", difficulty: 2, tags: ["hypertension"], stem: "A 52-year-old man comes to the clinic for a follow-up visit ... (at least 120 characters)", lead: "Which of the following is the most appropriate next step in management?", choices: [{ id: "A", text: "..." }, { id: "B", text: "..." }, { id: "C", text: "..." }, { id: "D", text: "..." }], answer: "C", explanation: { summary: "What the question tests (30+ characters).", correct: "Why C is right (150+ characters).", distractors: { A: "Why A is wrong.", B: "Why B is wrong.", D: "Why D is wrong." }, pearl: "One takeaway to remember.", highYield: ["Optional: 3 to 6 short facts worth memorizing (15 to 240 characters each).", "Primary survey order: airway, breathing, circulation, disability, exposure.", "Hypotension after trauma is hemorrhage until proven otherwise."], mnemonic: { type: "acronym", source: "classic", text: "ABCDE", meaning: ["Airway with cervical spine protection", "Breathing", "Circulation with hemorrhage control", "Disability", "Exposure"], note: "Optional, one line." } }, refs: ["What to review"], status: "draft-ai" }, null, 1)),
      dl([["step", stepIds().join(", ")], ["system (the subject)", S.taxonomy().systems.map(function (x) { return x.id; }).join(", ")], ["discipline (the question type)", S.taxonomy().disciplines.map(function (x) { return x.id; }).join(", ")], ["difficulty", "1 (easier), 2 or 3 (harder)"], ["choices", "4 to 8, with ids A, B, C and so on; one explanation for every wrong choice"], ["status", "draft-ai or physician-reviewed"], ["id", "3 to 41 lower-case letters, digits or hyphens; must not repeat an id already in the bank"],
        ["explanation.highYield", "Optional. A list of 3 to 6 different points, each 15 to 240 characters. Shown as \"High-yield points\" and collected in the High-yield review."],
        ["explanation.mnemonic", "Optional memory aid: type (acronym, phrase or image), source (classic or original), text (2 to 90 characters), meaning and an optional note (5 to 200 characters). For an acronym, meaning is a list with one entry per letter, and the first letters must spell the text. For a phrase or an image, meaning is one sentence (15 to 400 characters) that explains it."]]),
      p("If a file has problems, the import lists them by question so you can fix them.")]);
    secsBox.appendChild(small("PA & NP Boards Practice by TebScribe is for study only and is not medical advice. " + TRADEMARK + " " + draftNote()));
    if (target) setTimeout(function () { if (ctx.isCurrent()) { target.scrollIntoView({ block: "start" }); target.focus({ preventScroll: true }); } }, 60);
  }

  /* #/start/<step> (e.g. #/start/qe): a link that starts 10 practice questions. Remembers the exam, creates the test and
     replaces this address with the test's, so Back returns to where the link was and a reload does not start a second test. */
  function renderStart(root, params, ctx) {
    var step = params.args && params.args[0], known = chooseExam(step), n = known ? Math.min(10, S.counts({ step: step }).total) : 0;
    if (n) {
      var r = S.createSession({ step: step, mode: "tutor", count: n, label: S.label("step", step) + " practice" });
      if (r && r.ok) {
        if (r.persisted === false) ui.toast("This test could not be saved on this device. Storage may be full. Export a backup in Settings.", { kind: "warning", timeout: 0 });
        ctx.go("/exam/" + r.session.id, { replace: true });
        return;
      }
    }
    var pg = page(root, "narrow");
    pg.appendChild(h("div.tbq-card.tbq-card--flat.tbqv-emptycard", null, h("h1.tbq-h2", null, known ? noQs(step) : "That exam is not in this app"),
      p(known ? "Questions are still being added. You can import your own question set in Settings." : "This app has two exams: PANCE (PA) and FNP (NP). Start from the home screen.", "tbq-muted"),
      h("div.tbq-row", null, link("Practice home", "#/home", "primary", "home"), link("Build a test", "#/build", "secondary", "plus")), examLinks()));
  }

  /* ───────────── register ───────────── */
  function withExam(fn) { return function (root, params, ctx) { consumeExam(); return fn(root, params, ctx); }; }
  T.views.home = { title: "Home", nav: "home", render: withExam(renderHome) };
  T.views.build = { title: "New test", nav: "build", render: withExam(renderBuild) };
  T.views.stats = { title: "Performance", nav: "stats", render: withExam(renderStats) };
  T.views.plan = { title: "Study plan", nav: "plan", render: withExam(renderPlan) };
  T.views.browse = { title: "Browse questions", nav: "browse", render: withExam(renderBrowse) };
  T.views.settings = { title: "Settings", nav: "settings", render: withExam(renderSettings) };
  T.views.help = { title: "Help", nav: "help", render: withExam(renderHelp) };
  T.views.start = { title: "Starting a test", render: withExam(renderStart) };
})();
