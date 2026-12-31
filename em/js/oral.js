/* oral.js — "Oral boards": practice Certifying Exams for /em/ (EM Boards Practice by TebScribe).
 * Classic deferred script, loaded after app.js. Styles: oral.css (tbo-*). All text goes through textContent (ui.el).
 *
 * The real Certifying Exam (checked on abem.org, December 31, 2026) is a half-day, in-person session of 10 cases:
 * four 15-minute Clinical Care Cases (clinical decision-making, prioritization; structured discussion with two examiners)
 * and six 10-minute Communication & Procedural Cases (reassessment, difficult conversation, managing conflict,
 * patient-centered communication, procedure, ultrasound). Here the app plays the examiner: it shows the task sheet, asks
 * each question, hands over the next stimulus, and shows what a strong answer covers so the learner can score themself.
 *
 * Data: data/oral-exam-1.json, data/oral-exam-2.json = { id, title, cases: [case] } (shape in the comment of
 *   tests/check-em-oral.mjs). Original cases, drafted with AI and awaiting emergency physician review.
 * Routes:
 *   #/oral                    overview: the format, both practice exams with their cases and your last scores
 *   #/oral/<n>                one practice exam (n = 1 | 2): its 10 cases; "Take the whole exam" runs them in order
 *   #/oral/<n>/<k>            case k (1-10) of exam n. ?run=1 = part of a whole-exam run (Next goes on, a break
 *                             is offered after case 4)
 * Saved results: localStorage "tbem.v1.oral" = { v: 1, attempts: { <case id>: [{ at, pct, crit, critN, sec }] } }
 *   (last 10 per case). Per-device, like the rest of the app. Never sent anywhere; the usage event
 *   practice_oral_case (case type, exam id, percent covered, minutes) is sent only with analytics consent.
 */
(function () {
  "use strict";
  var T = (window.TBQ = window.TBQ || {}), ui = T.ui;
  if (!ui) return;
  var h = ui.el, KEY = "tbem.v1.oral", EXAMS = [1, 2], cache = {};

  var TYPES = {
    cdm: { label: "Clinical decision-making", kind: "Clinical Care Case", short: "CDM" },
    prioritization: { label: "Prioritization", kind: "Clinical Care Case", short: "Priority" },
    reassessment: { label: "Reassessment", kind: "Communication & Procedural Case", short: "Reassess" },
    "difficult-conversation": { label: "Difficult conversation", kind: "Communication & Procedural Case", short: "Difficult talk" },
    "managing-conflict": { label: "Managing conflict", kind: "Communication & Procedural Case", short: "Conflict" },
    "patient-centered": { label: "Patient-centered communication", kind: "Communication & Procedural Case", short: "Communication" },
    procedure: { label: "Procedure", kind: "Communication & Procedural Case", short: "Procedure" },
    ultrasound: { label: "Ultrasound", kind: "Communication & Procedural Case", short: "Ultrasound" }
  };
  /* What each case type is scored on, in this site's own words (from the board's published general scoring criteria). */
  var CRITERIA = [
    ["Clinical decision-making (15 min)", "Ask for a focused history, describe the exam findings that matter, build a differential, choose and interpret tests, stabilize and treat, reassess as the case changes, give discharge or admission guidance, and explain why you made each decision."],
    ["Prioritization (15 min)", "Say what makes each patient on the board high or low acuity, see the sickest first, give stabilizing orders, use your two nurses well, and re-triage when a patient worsens, a critical result comes back or new patients arrive."],
    ["Reassessment (10 min)", "Gather new information after an unexpected change, work out what it means, change the plan, re-examine, state the next steps and any change in treatment, and think about system factors (hand-offs, boarding, orders)."],
    ["Difficult conversation (10 min)", "Build rapport, find out what the person already knows, give the news clearly, respond to emotion, and close with next steps and support."],
    ["Managing conflict (10 min)", "Build rapport, understand the other person's position, explain yours, name where you differ, find shared interests, and propose a path forward."],
    ["Patient-centered communication (10 min)", "Build rapport, respect the patient's perspective, explain clearly and check understanding, share results, and support a shared decision."],
    ["Procedure (10 min)", "Give indications, contraindications and complications (consent), prepare, perform the steps with good technique, and give post-procedure care."],
    ["Ultrasound (10 min)", "Acquire the views (probe, position, landmarks, depth and gain), freeze a representative image, interpret the clips accurately, and keep the patient comfortable and informed."]
  ];
  var FORMAT_URL = "https://www.abem.org/get-certified/certifying-exam/certifying-exam-content/";
  var SCORING_URL = "https://www.abem.org/get-certified/certifying-exam/certifying-exam-scoring/";

  function plural(n, w) { return n + " " + (n === 1 ? w : w + "s"); }
  function pct(x) { return Math.round(x * 100) + "%"; }
  function load(n) {
    if (cache[n]) return cache[n];
    cache[n] = fetch("data/oral-exam-" + n + ".json").then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
    cache[n].catch(function () { delete cache[n]; });
    return cache[n];
  }
  function loadAll() { return Promise.all(EXAMS.map(load)); }
  function saved() {
    try { var v = JSON.parse(localStorage.getItem(KEY) || "null"); if (v && v.attempts && typeof v.attempts === "object") return v; } catch (e) {}
    return { v: 1, attempts: {} };
  }
  function record(caseId, a) {
    var v = saved(), list = Array.isArray(v.attempts[caseId]) ? v.attempts[caseId] : [];
    list.push(a); v.attempts[caseId] = list.slice(-10);
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* per-device convenience */ }
  }
  function last(caseId) { var l = saved().attempts[caseId]; return Array.isArray(l) && l.length ? l[l.length - 1] : null; }
  function typeOf(c) { return TYPES[c.type] || { label: String(c.type || "Case"), kind: "", short: String(c.type || "") }; }
  function mmss(sec) { sec = Math.max(0, Math.round(sec)); var m = Math.floor(sec / 60), s = sec % 60; return m + ":" + (s < 10 ? "0" : "") + s; }
  function btn(label, kind, onclick, extra) { return h("button.tbq-btn.tbq-btn--" + (kind || "secondary"), Object.assign({ type: "button", onclick: onclick }, extra || {}), label); }
  function link(label, href, kind) { return h("a.tbq-btn.tbq-btn--" + (kind || "secondary"), { href: href }, label); }
  function list(items, cls) { return h("ul" + (cls || ""), null, (items || []).map(function (x) { return h("li", null, String(x)); })); }
  function draftChip() { return h("span.tbq-chip.tbq-chip--draft", null, "Draft: awaiting emergency physician review"); }
  function scoreChip(a) {
    if (!a) return h("span.tbq-chip", null, "Not tried");
    return h("span.tbq-chip" + (a.pct >= 0.75 && a.crit === a.critN ? ".tbq-chip--ok" : a.pct >= 0.5 ? "" : ".tbq-chip--bad"), null,
      "Last: " + pct(a.pct) + " covered" + (a.critN ? ", critical " + a.crit + "/" + a.critN : ""));
  }
  function trackCase(exam, c, a) {
    try { if (T.track) T.track("practice_oral_case", { kind: c.type, exam: exam, percent_correct: Math.round(a.pct * 100), minutes: Math.round(a.sec / 60) }); } catch (e) {}
  }

  /* ───────────── #/oral ───────────── */
  function renderOverview(root, ctx, exams) {
    var pg = h("div.tbq-stack.tbo");
    pg.appendChild(h("header.tbq-stack--sm", null,
      h("h1.tbq-h1", null, "Oral boards: practice Certifying Exams"),
      h("p.tbq-lede", null, "Two full practice exams of 10 timed cases each, in the same order and with the same time limits as the real Certifying Exam. The app plays the examiner: it asks the questions, hands you each new piece of information, and then shows what a strong answer covers so you can score yourself."),
      h("div.tbq-row", null, draftChip())));
    exams.forEach(function (ex, i) { pg.appendChild(examCard(ex, EXAMS[i], true)); });
    pg.appendChild(h("section.tbq-card.tbq-stack--sm", { "aria-labelledby": "tbo-how-h" },
      h("h2.tbq-h2#tbo-how-h", null, "How to practice"),
      list([
        "Answer out loud, as you would to an examiner, before you open \"What the examiners look for\". Typing notes is optional. Speaking is the skill being tested.",
        "Keep to time. The clock runs as on the real exam (15 minutes for clinical care cases, 10 for the others). Examiners move you along, so cover the essentials first.",
        "Be honest with the checklist: tick only what you actually said. Critical actions (marked) are the things that must not be missed.",
        "Communication cases work best with a study partner reading the patient's script (open \"Script for a study partner\"). Alone, say your opening line and your responses out loud.",
        "Take a whole exam at least once: four clinical care cases, a 30-minute break, then six communication and procedural cases, about three and a half hours in all."
      ])));
    pg.appendChild(h("section.tbq-card.tbq-stack--sm", { "aria-labelledby": "tbo-fmt-h" },
      h("h2.tbq-h2#tbo-fmt-h", null, "The real exam, and how each case type is scored"),
      h("p", null, "The Certifying Exam is the final step to certification after the Qualifying Exam. It is given in person at a testing center in Raleigh, North Carolina, several times a year, as a half-day session of 10 cases: four 15-minute Clinical Care Cases, a structured discussion with two examiners and no role play, and six 10-minute Communication & Procedural Cases with a standardized patient, an examiner or a task trainer. It is criterion-referenced: everyone who meets the standard passes. Results come within 90 days. After a failed attempt you wait 9 months to retake it."),
      h("dl.tbo-crit", null, CRITERIA.map(function (c) { return [h("dt", null, c[0]), h("dd", null, c[1])]; })),
      h("p.tbq-small.tbq-muted", null, "From the American Board of Emergency Medicine, checked December 31, 2026: ",
        h("a", { href: FORMAT_URL, rel: "noopener" }, "case types"), " · ", h("a", { href: SCORING_URL, rel: "noopener" }, "scoring"),
        ". The format can change; confirm on abem.org before your exam. The cases here are original and are not the board's sample cases.")));
    pg.appendChild(h("p.tbq-small.tbq-muted", null, "ABEM is a trademark of the American Board of Emergency Medicine, which is not affiliated with and does not sponsor or endorse this site. For study only; not medical advice."));
    root.appendChild(pg);
  }
  function examCard(ex, n, compact) {
    var cases = ex.cases || [], done = cases.filter(function (c) { return last(c.id); }).length;
    return h("section.tbq-card.tbq-stack--sm.tbo-exam", { "aria-labelledby": "tbo-ex-" + n },
      h("div.tbo-exam__head", null,
        h("h2.tbq-h2#tbo-ex-" + n, null, ex.title || "Practice Certifying Exam " + n),
        h("span.tbq-chip", null, done + " of " + cases.length + " cases tried")),
      h("ol.tbo-cases", null, cases.map(function (c, i) {
        var t = typeOf(c);
        return h("li.tbo-case" + (i === 4 ? ".tbo-case--after-break" : ""), null,
          h("a.tbo-case__link", { href: "#/oral/" + n + "/" + (i + 1) },
            h("span.tbo-case__num", null, String(i + 1)),
            h("span.tbo-case__main", null, h("span.tbo-case__title", null, String(c.title || "Case " + (i + 1))),
              h("span.tbo-case__meta", null, t.label + " · " + (c.minutes || (c.kind === "ccc" ? 15 : 10)) + " min"))),
          scoreChip(last(c.id)));
      })),
      h("div.tbq-row", null,
        link("Take the whole exam", "#/oral/" + n + "/1?run=1", "primary"),
        compact ? link("Exam details", "#/oral/" + n, "quiet") : null));
  }

  /* ───────────── #/oral/<n> ───────────── */
  function renderExam(root, ctx, ex, n) {
    var pg = h("div.tbq-stack.tbo");
    pg.appendChild(h("header.tbq-stack--sm", null,
      h("p.tbq-crumb", null, h("a", { href: "#/oral" }, "← Oral boards")),
      h("h1.tbq-h1", null, ex.title || "Practice Certifying Exam " + n),
      h("p.tbq-lede", null, "Cases 1-4 are 15-minute clinical care cases; after a 30-minute break, cases 5-10 are 10-minute communication and procedural cases. Open any case to practice it on its own, or take the whole exam in order.")));
    pg.appendChild(examCard(ex, n, false));
    root.appendChild(pg);
  }

  /* ───────────── #/oral/<n>/<k> : the case runner ───────────── */
  function renderCase(root, ctx, ex, n, k, run) {
    var c = ex.cases[k - 1], t = typeOf(c), steps = Array.isArray(c.steps) ? c.steps : [], total = (c.minutes || 10) * 60;
    var st = { started: false, startAt: 0, pausedAt: 0, pausedMs: 0, step: 0, shown: false, checks: {}, scored: {}, finished: false, notes: {} };
    var timerEl = h("span.tbo-timer", { role: "timer", "aria-live": "off" }, mmss(total)), timerWrap = h("div.tbo-timerbox", null, h("span.tbo-timerbox__label", null, "Time remaining"), timerEl);
    var warned = false, interval = null;
    function elapsed() { if (!st.started) return 0; var end = st.pausedAt || Date.now(); return (end - st.startAt - st.pausedMs) / 1000; }
    function tick() {
      var left = total - elapsed();
      timerEl.textContent = left >= 0 ? mmss(left) : "+" + mmss(-left);
      timerWrap.classList.toggle("tbo-timerbox--low", left <= 120 && left > 0);
      timerWrap.classList.toggle("tbo-timerbox--over", left <= 0);
      if (left <= 0 && !warned && !st.finished) { warned = true; ui.toast("Time is up. On the real exam the examiner would end the case here. Finish the checklist to see your debrief.", { kind: "warning", timeout: 9000 }); }
    }
    function startTimer() { if (interval) return; interval = setInterval(tick, 1000); }
    function stopTimer() { if (interval) { clearInterval(interval); interval = null; } }

    var body = h("div.tbq-stack.tbo-run");
    var head = h("header.tbo-runhead", null,
      h("div.tbo-runhead__info", null,
        h("p.tbq-crumb", null, h("a", { href: "#/oral/" + n }, "← " + (ex.title || "Practice Certifying Exam " + n))),
        h("h1.tbq-h1.tbo-runhead__title", null, "Case " + k + " of " + ex.cases.length + ": " + (c.title || t.label)),
        h("p.tbq-small.tbq-muted", null, t.kind + " · " + t.label + " · " + (c.minutes || 10) + " minutes" + (run ? " · Whole-exam run" : ""))),
      timerWrap);
    root.appendChild(h("div.tbq-stack.tbo", null, head, body));

    /* task sheet */
    function taskSheet() {
      var p = c.patient || {};
      var rows = [["Patient", [p.name, p.age, p.sex].filter(Boolean).join(", ")], ["Arrival", p.arrival], ["Presenting complaint", p.complaint], ["Summary", p.summary], ["Vital signs", p.vitals]]
        .filter(function (r) { return r[1]; });
      return h("section.tbq-card.tbq-stack--sm.tbo-sheet", { "aria-labelledby": "tbo-sheet-h" },
        h("h2.tbq-h2#tbo-sheet-h", null, "Task sheet"),
        h("h3.tbq-h3", null, "Case parameters"), list(c.parameters),
        rows.length ? [h("h3.tbq-h3", null, "Patient information"), h("dl.tbo-dl", null, rows.map(function (r) { return [h("dt", null, r[0]), h("dd", null, String(r[1]))]; }))] : null,
        h("h3.tbq-h3", null, "Your tasks"), h("ol", null, (c.tasks || []).map(function (x) { return h("li", null, String(x)); })));
    }
    function roleCard() {
      var r = c.role;
      if (!r || typeof r !== "object") return null;
      var lines = Array.isArray(r.lines) ? r.lines : [];
      return h("details.tbq-card.tbo-role", null,
        h("summary", null, h("strong", null, "Script for a study partner"), h("span.tbq-small.tbq-muted", null, " (the person you will speak with; a partner reads this, you do not)")),
        h("dl.tbo-dl", null, r.who ? [h("dt", null, "Who"), h("dd", null, String(r.who))] : null,
          r.opening ? [h("dt", null, "Opening line"), h("dd", null, "\u201c" + String(r.opening) + "\u201d")] : null,
          r.emotion ? [h("dt", null, "How they come across"), h("dd", null, String(r.emotion))] : null),
        lines.length ? h("table.tbq-table.tbo-script", null, h("thead", null, h("tr", null, h("th", { scope: "col" }, "When"), h("th", { scope: "col" }, "They say"))),
          h("tbody", null, lines.map(function (l) { return h("tr", null, h("td", null, String(l.cue || "")), h("td", null, "\u201c" + String(l.says || "") + "\u201d")); }))) : null);
    }
    /* prioritization tracking boards: board 1 at the start; a board unlocks when a revealed stimulus names it,
       otherwise board 2 after the first step and board 3 halfway through */
    var boards = Array.isArray(c.boards) ? c.boards : [], unlocked = boards.length ? 1 : 0, boardView = 0, boardBox = h("div.tbo-boards");
    function unlockFor(stepIndex, reveal) {
      var m = reveal && reveal.title && /board\s*#?\s*(\d)/i.exec(reveal.title);
      if (m) unlocked = Math.max(unlocked, Math.min(boards.length, Number(m[1])));
      else if (!steps.some(function (s) { return s.reveal && /board/i.test(s.reveal.title || ""); })) {
        if (stepIndex >= 0) unlocked = Math.max(unlocked, Math.min(boards.length, 2));
        if (stepIndex + 1 >= Math.ceil(steps.length / 2)) unlocked = Math.max(unlocked, Math.min(boards.length, 3));
      }
    }
    function drawBoards() {
      boardBox.textContent = "";
      if (!boards.length) return;
      boardView = Math.min(Math.max(boardView, 0), unlocked - 1);
      var b = boards[boardView] || {};
      boardBox.appendChild(h("section.tbq-card.tbq-stack--sm", { "aria-labelledby": "tbo-board-h" },
        h("div.tbo-board__head", null, h("h2.tbq-h2#tbo-board-h", null, String(b.title || "Tracking board " + (boardView + 1))),
          h("div.tbo-board__tabs", { role: "group", "aria-label": "Tracking boards" }, boards.slice(0, unlocked).map(function (bb, i) {
            return h("button.tbq-btn.tbq-btn--" + (i === boardView ? "primary" : "quiet"), { type: "button", "aria-pressed": i === boardView ? "true" : "false", onclick: function () { boardView = i; drawBoards(); } }, "Board " + (i + 1));
          }))),
        h("div.tbq-table-wrap", null, h("table.tbq-table.tbo-board", null,
          h("thead", null, h("tr", null, ["Bed", "Patient", "Chief complaint", "Vital signs", "Condition report"].map(function (x) { return h("th", { scope: "col" }, x); }))),
          h("tbody", null, (b.patients || []).map(function (p) {
            return h("tr", null, h("th", { scope: "row" }, String(p.bed || "")), h("td", { "data-label": "Patient" }, String(p.age || "")), h("td", { "data-label": "Complaint" }, String(p.complaint || "")),
              h("td", { "data-label": "Vitals" }, String(p.vitals || "")), h("td", { "data-label": "Report" }, String(p.report || "")));
          }))))));
    }

    var stepsBox = h("div.tbq-stack.tbo-steps"), endBox = h("div");
    function revealNode(r) {
      if (!r || (!r.items && !r.title)) return null;
      return h("section.tbo-stim", { "aria-label": String(r.title || "New information") },
        h("h3.tbo-stim__title", null, String(r.title || "New information")),
        list(Array.isArray(r.items) ? r.items : [], ".tbo-stim__list"));
    }
    function stepNode(s, i, current) {
      var key = function (j, crit) { return i + ":" + (crit ? "c" : "e") + j; };
      var wrap = h("section.tbq-card.tbq-stack--sm.tbo-step" + (current ? ".tbo-step--current" : ""), { "aria-labelledby": "tbo-step-h" + i });
      wrap.appendChild(h("p.tbo-step__who", null, "Examiner · question " + (i + 1) + " of " + steps.length));
      wrap.appendChild(h("h2.tbq-h3.tbo-step__prompt#tbo-step-h" + i, null, String(s.prompt || "")));
      var notes = h("textarea.tbq-textarea.tbo-notes", { rows: 3, "aria-label": "Your answer notes for question " + (i + 1) + " (optional)", placeholder: "Answer out loud. Notes here are optional and stay on this page only." });
      notes.value = st.notes[i] || "";
      notes.addEventListener("input", function () { st.notes[i] = notes.value; });
      if (current && !st.shown) {
        wrap.appendChild(notes);
        wrap.appendChild(h("div.tbq-row", null, btn("What the examiners look for", "primary", function () { st.shown = true; draw(true); })));
        return wrap;
      }
      if (st.notes[i]) wrap.appendChild(h("p.tbo-mynotes", null, h("strong", null, "Your notes: "), String(st.notes[i])));
      var exp = Array.isArray(s.expected) ? s.expected : [], crit = Array.isArray(s.critical) ? s.critical : [];
      var mk = function (txt, j, isCrit) {
        var id = "tbo-cb-" + i + "-" + (isCrit ? "c" : "e") + j, cb = h("input", { type: "checkbox", id: id });
        cb.checked = !!st.checks[key(j, isCrit)];
        cb.disabled = st.finished;
        cb.addEventListener("change", function () { st.checks[key(j, isCrit)] = cb.checked; });
        return h("li" + (isCrit ? ".tbo-crit-item" : ""), null, cb, h("label", { for: id }, isCrit ? [h("span.tbo-crit-tag", null, "Critical"), " "] : null, String(txt)));
      };
      wrap.appendChild(h("div.tbo-look", null,
        h("p.tbq-small.tbq-muted", null, "Tick what you actually said."),
        h("ul.tbo-checks", null, crit.map(function (x, j) { return mk(x, j, true); }), exp.map(function (x, j) { return mk(x, j, false); })),
        s.teach ? h("p.tbo-teach", null, h("strong", null, "Why it matters: "), String(s.teach)) : null));
      var rv = revealNode(s.reveal);
      if (rv) wrap.appendChild(h("div.tbo-after", null, h("p.tbq-small.tbq-muted", null, "The examiner now gives you:"), rv));
      if (current) {
        var last = i === steps.length - 1;
        wrap.appendChild(h("div.tbq-row", null, btn(last ? "Finish case and see the debrief" : "Next question", "primary", function () {
          if (last) finish(); else { unlockFor(i, s.reveal); st.step = i + 1; st.shown = false; draw(true); }
        })));
      }
      return wrap;
    }
    function draw(scroll) {
      stepsBox.textContent = "";
      for (var i = 0; i <= Math.min(st.step, steps.length - 1); i++) stepsBox.appendChild(stepNode(steps[i], i, i === st.step && !st.finished));
      if (boards.length) drawBoards();
      if (scroll) { var cur = stepsBox.querySelector(".tbo-step--current") || stepsBox.lastChild; if (cur && cur.scrollIntoView) try { cur.scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) { cur.scrollIntoView(); } }
    }
    function counts() {
      var e = 0, eN = 0, cr = 0, crN = 0;
      steps.forEach(function (s, i) {
        (s.expected || []).forEach(function (x, j) { eN++; if (st.checks[i + ":e" + j]) e++; });
        (s.critical || []).forEach(function (x, j) { crN++; if (st.checks[i + ":c" + j]) cr++; });
      });
      return { e: e, eN: eN, cr: cr, crN: crN, pct: (e + cr) / Math.max(1, eN + crN) };
    }
    function finish() {
      st.finished = true; stopTimer(); tick();
      var r = counts(), sec = elapsed(), a = { at: Date.now(), pct: r.pct, crit: r.cr, critN: r.crN, sec: Math.round(sec) };
      record(c.id, a); trackCase(ex.id || "oral-" + n, c, a);
      draw(false);
      endBox.textContent = "";
      var nextHref = k < ex.cases.length ? "#/oral/" + n + "/" + (k + 1) + (run ? "?run=1" : "") : null;
      var verdict = r.crN && r.cr < r.crN ? "A critical action was missed. On the real exam that matters more than the total." : r.pct >= 0.75 ? "Strong: you covered most of what examiners look for." : r.pct >= 0.5 ? "Borderline: you covered the core but missed several points. Repeat this case in a few days." : "Below the standard on this case. Read the debrief, then repeat the case out loud.";
      endBox.appendChild(h("section.tbq-card.tbq-stack--sm.tbo-debrief", { "aria-labelledby": "tbo-deb-h", tabindex: "-1" },
        h("h2.tbq-h2#tbo-deb-h", null, "Debrief"),
        h("div.tbo-score", null,
          h("div.tbo-score__big", null, pct(r.pct), h("span.tbo-score__lbl", null, "of the checklist covered")),
          h("div.tbo-score__big", null, r.cr + "/" + r.crN, h("span.tbo-score__lbl", null, "critical actions")),
          h("div.tbo-score__big", null, mmss(sec), h("span.tbo-score__lbl", null, "used of " + mmss(total)))),
        h("p", null, h("strong", null, verdict)),
        c.diagnosis ? h("p", null, h("strong", null, "Diagnosis / theme: "), String(c.diagnosis)) : null,
        c.debrief ? h("div.tbo-model", null, h("h3.tbq-h3", null, "How a strong candidate handles it"), ui.text(String(c.debrief))) : null,
        Array.isArray(c.scoring) && c.scoring.length ? h("div", null, h("h3.tbq-h3", null, "Score yourself by domain"),
          h("p.tbq-small.tbq-muted", null, "The real exam scores each case type on its own criteria. Tick each one you met."),
          c.scoring.map(function (d, di) {
            return h("fieldset.tbo-domain", null, h("legend", null, String(d.domain || "")),
              h("ul.tbo-checks", null, (d.criteria || []).map(function (x, j) {
                var id = "tbo-sc-" + di + "-" + j, cb = h("input", { type: "checkbox", id: id });
                return h("li", null, cb, h("label", { for: id }, String(x)));
              })));
          })) : null,
        Array.isArray(c.pitfalls) && c.pitfalls.length ? h("div", null, h("h3.tbq-h3", null, "Where candidates lose points"), list(c.pitfalls)) : null,
        h("div.tbq-row", null,
          nextHref ? (run && k === 4 ? btn("Take the 30-minute break", "primary", function () { breakScreen(nextHref); }) : link("Next case", nextHref, "primary")) : link(run ? "See the exam summary" : "Back to the exam", "#/oral/" + n, "primary"),
          btn("Repeat this case", "secondary", function () { ctx.go(ctx.route.path); }),
          !nextHref || !run ? null : link("Leave the run", "#/oral/" + n, "quiet"))));
      var d = endBox.querySelector(".tbo-debrief"); if (d) { try { d.focus({ preventScroll: true }); d.scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) {} }
    }
    function breakScreen(nextHref) {
      body.textContent = ""; stopTimer();
      var left = 30 * 60, until = Date.now() + left * 1000, el = h("span.tbo-timer", null, mmss(left));
      interval = setInterval(function () { var s = (until - Date.now()) / 1000; el.textContent = mmss(Math.max(0, s)); if (s <= 0) { stopTimer(); ui.toast("Break is over.", { kind: "info" }); } }, 1000);
      timerWrap.hidden = true;
      body.appendChild(h("section.tbq-card.tbq-stack--sm.tbo-break", null,
        h("h2.tbq-h2", null, "Break"), h("p", null, "On the real exam the break is fixed at 30 minutes and cannot be moved. Cases 5-10 are the 10-minute communication and procedural cases."),
        h("p.tbo-break__time", null, el), h("div.tbq-row", null, link("Start case 5", nextHref, "primary"))));
    }

    /* layout */
    body.appendChild(taskSheet());
    var rc = roleCard(); if (rc) body.appendChild(rc);
    if (boards.length) body.appendChild(boardBox);
    var startRow = h("div.tbq-row.tbo-start", null,
      btn("Start the case (" + (c.minutes || 10) + " minutes)", "primary", function () {
        st.started = true; st.startAt = Date.now(); startRow.remove(); body.appendChild(stepsBox); body.appendChild(endBox); drawBoards(); draw(true); startTimer(); tick();
      }),
      h("span.tbq-small.tbq-muted", null, "Read the task sheet first. The clock starts when you press Start."));
    body.appendChild(startRow);
    drawBoards();
    return function () { stopTimer(); };
  }

  function failed(root, retry) {
    root.appendChild(ui.empty({ icon: "warning", title: "The oral-board cases did not load", body: "Check your connection and try again. After one visit online they work offline.", actions: [btn("Try again", "primary", retry)] }));
  }

  T.oral = { load: load };
  T.register("oral", {
    title: function (params) { var a = params.args || []; return a[1] ? "Oral boards: case " + a[1] : a[0] ? "Oral boards: exam " + a[0] : "Oral boards"; },
    nav: "oral",
    render: function (root, params, ctx) {
      var a = params.args || [], n = Number(a[0]), k = Number(a[1]), run = !!(params.query && params.query.run);
      if (a[0] && EXAMS.indexOf(n) < 0) { ctx.go("/oral", { replace: true }); return; }
      var p = n ? load(n).then(function (ex) { return [ex]; }) : loadAll();
      var cleanup = null;
      return p.then(function (exs) {
        if (!ctx.isCurrent()) return;
        if (!n) return renderOverview(root, ctx, exs);
        var ex = exs[0];
        if (k) {
          if (!(k >= 1 && k <= (ex.cases || []).length)) { ctx.go("/oral/" + n, { replace: true }); return; }
          cleanup = renderCase(root, ctx, ex, n, k, run);
          return cleanup;
        }
        renderExam(root, ctx, ex, n);
      }, function () { if (ctx.isCurrent()) failed(root, function () { ctx.go(params.path); }); });
    }
  });
})();
