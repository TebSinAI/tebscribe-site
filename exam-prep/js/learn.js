/* learn.js — learning tools for the exam pages (/pance/, /abim/, ...): results by subject and by question type with a drill-down into one area,
 * the "Try these again" dialog, the Performance drill-down, and the High-yield review view.
 * Classic deferred script, loaded after store.js, app.js, exam.js and views.js. Styles: learn.css (tbl-*).
 * All bank / learner text goes through textContent (ui.el). No innerHTML.
 *
 * TBQ.learn
 * WORDS ON SCREEN: the store's "system" is shown as "Subject" and its "discipline" as "Question type" (see views.js).
 * The area keys in addresses keep the older names: "system:<id>" = a subject, "subject:<id>" = a question type.
 *   parseArea("system:hpb" | "subject:management" | "discipline:management") -> { kind: "system"|"subject",
 *       storeKind: "system"|"discipline", id, key ("system:hpb" / "subject:management"), label, field, noun } | null
 *   inArea(question, area) -> boolean
 *   resultsAreas(sid, results) -> <section> with the "By subject" and "By question type" tables of one finished test
 *   renderResultsArea(root, params, ctx, results)   #/results/<sid>?area=<key>   (false = no such area: show results)
 *   renderStatsArea(root, params, ctx)              #/stats?area=<key>&step=<step|all>  (false = no such area)
 *   tryAgain(ctx, qids, { label, title })    asks for explanations (after each / at the end) and timer (on / off),
 *       then starts a test of exactly those questions (store.createSession({ qids, mode, timer })).
 *   listContext(query) -> { ids, label, query, back, backLabel }   for #/question/<id>?from=stats|highyield
 *   timerChoice(value, onChange, hint) -> a "Timer: On / Off" segmented control; timerHint(n, on) -> its hint text
 * Views: highyield  #/highyield?step=<step|all>&g=system|subject  (links to the How to memorize guide, js/memorize.js)
 * Subject pages (#/results/<sid>?area=system:<id>, #/stats?area=system:<id>) and the High-yield review's subject groups
 * link to that subject's study guide, #/guides/<system id> (js/guides.js).
 */
(function () {
  "use strict";
  var E = (typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : {}).TB_EXAM;   // this page's exam settings (<page>/exam.js, written by _tools/exam-prep/build.mjs)
  var T = (window.TBQ = window.TBQ || {}), ui = T.ui;
  if (!ui) return;
  var h = ui.el, uid = 0;
  var FEW = 3;      // a test area with fewer questions than this gets a "few questions" note
  var MIN_N = 8;    // Performance: first attempts needed before an area's accuracy is read (same as views.js)

  function S() { return T.store; }
  function plural(n, w, many) { return n + " " + (n === 1 ? w : many || w + "s"); }
  function pct(x) { return ui.fmtPct(x); }
  function lab(kind, id) { try { return S().label(kind, id); } catch (e) { return id; } }
  function prefs() { try { var v = JSON.parse(localStorage.getItem(E.prefix + "ui") || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
  function savePrefs(patch) { try { var p = prefs(); Object.keys(patch).forEach(function (k) { p[k] = patch[k]; }); localStorage.setItem(E.prefix + "ui", JSON.stringify(p)); } catch (e) {} }
  function fmtDate(ms) { try { return new Date(ms).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return ""; } }
  function link(label, href, kind, icon) { return h("a.tbq-btn.tbq-btn--" + (kind || "secondary"), { href: href }, icon ? ui.icon(icon, { size: 18 }) : null, label); }
  function btn(label, kind, onclick, icon) { return h("button.tbq-btn.tbq-btn--" + (kind || "secondary"), { type: "button", onclick: onclick }, icon ? ui.icon(icon, { size: 18 }) : null, label); }
  function stepIds() { try { return S().taxonomy().steps.map(function (s) { return s.id; }); } catch (e) { return []; } }
  function enc(v) { return encodeURIComponent(v); }

  /* ───────────── areas ───────────── */
  function parseArea(str) {
    var m = /^(system|subject|discipline):([a-z0-9-]{1,40})$/.exec(String(str || ""));
    if (!m) return null;
    var sys = m[1] === "system", storeKind = sys ? "system" : "discipline", tax = S().taxonomy();
    if (!(sys ? tax.systems : tax.disciplines).some(function (x) { return x.id === m[2]; })) return null;
    return { kind: sys ? "system" : "subject", storeKind: storeKind, id: m[2], key: (sys ? "system:" : "subject:") + m[2], label: lab(storeKind, m[2]), field: sys ? "systems" : "disciplines", noun: sys ? "Subject" : "Question type" };
  }
  function inArea(q, a) { return !!(q && a && q[a.storeKind] === a.id); }
  /* the study guide of a subject (store "system"); null for a question type, which has no guide */
  function guideLink(area, kind) {
    if (!area || area.kind !== "system") return null;
    return link("Study guide: " + area.label, "#/guides/" + enc(area.id), kind || "secondary", "book");
  }

  /* rows of one test: [{ id, label, key, n, correct, missed, accuracy }] sorted weakest first */
  function sessionRows(res, kind) {
    var by = {}, storeKind = kind === "system" ? "system" : "discipline";
    res.items.forEach(function (it) {
      var q = S().getQuestion(it.qid);
      if (!q) return;
      var id = q[storeKind], r = by[id] || (by[id] = { id: id, label: lab(storeKind, id), key: kind + ":" + id, n: 0, correct: 0 });
      r.n++; if (it.correct) r.correct++;
    });
    return Object.keys(by).map(function (k) { var r = by[k]; r.missed = r.n - r.correct; r.accuracy = r.correct / r.n; return r; })
      .sort(function (a, b) { return a.accuracy - b.accuracy || b.n - a.n || (a.label < b.label ? -1 : 1); });
  }
  function bar(x) { var v = Math.round(x * 100); return h("span.tbl-bar", { "aria-hidden": "true" }, h("span.tbl-bar__fill", { style: { width: v + "%" } })); }
  function areaTable(caption, rows, hrefOf, few) {
    var anyFew = false;
    var t = h("div.tbq-table-wrap", null, h("table.tbq-table.tbl-area", null, h("caption", null, caption),
      h("thead", null, h("tr", null, h("th", { scope: "col" }, caption.replace(/^By /, "").replace(/^./, function (c) { return c.toUpperCase(); })),
        h("th.tbq-num", { scope: "col" }, "Correct"), h("th", { scope: "col" }, "Percent"))),
      h("tbody", null, rows.map(function (r) {
        var p = Math.round(r.accuracy * 100), isFew = r.n < few;
        if (isFew) anyFew = true;
        var aria = r.label + ": " + r.correct + " of " + r.n + " correct, " + p + " percent." + (isFew ? " Only " + plural(r.n, "question") + "." : "") + " Show these questions.";
        return h("tr" + (r.missed ? ".tbl-area--miss" : ""), null,
          h("th", { scope: "row" }, h("a.tbl-area__link", { href: hrefOf(r), "aria-label": aria }, h("span.tbl-area__name", null, r.label), ui.icon("chevron-right", { size: 18 })),
            isFew ? h("span.tbl-few", null, "Only " + plural(r.n, "question")) : null),
          h("td.tbq-num", null, r.correct + " of " + r.n),
          h("td.tbl-area__pct", null, bar(r.accuracy), h("span", null, p + "%")));
      }))));
    t.anyFew = anyFew;
    return t;
  }
  function resultsAreas(sid, res) {
    var subj = sessionRows(res, "subject"), sys = sessionRows(res, "system"), href = function (r) { return "#/results/" + sid + "?area=" + enc(r.key); };
    var a = areaTable("By subject", sys, href, FEW), b = areaTable("By question type", subj, href, FEW);
    return h("section.tbq-stack", { "aria-labelledby": "tbl-r-area" }, h("h2.tbq-h2#tbl-r-area", null, "By subject and by question type"),
      h("p.tbq-small.tbq-muted", null, "Weakest areas first. Select an area to see its questions, review your answers or try the missed ones again. Each subject's page links to its study guide."),
      h("div.tbq-grid.tbq-grid--2.tbl-areas", null, a, b),
      h("p.tbq-small.tbq-muted", null, (a.anyFew || b.anyFew ? "An area with fewer than " + FEW + " questions in one test says very little on its own. " : "") + "The Performance page adds up all your tests."));
  }
  function verdict(it) {
    return it.selected == null ? h("span.tbq-chip.tbq-chip--warn", null, "Not answered") : it.correct ? h("span.tbq-chip.tbq-chip--ok", null, "Correct") : h("span.tbq-chip.tbq-chip--bad", null, "Incorrect");
  }
  function qRow(href, topic, sub, chip) {
    return h("li", null, h("a.tbl-qrow", { href: href }, h("span.tbl-qrow__t", null, h("span.tbl-qrow__topic", null, topic), h("span.tbq-small.tbq-muted", null, sub)), chip, ui.icon("chevron-right", { size: 18 })));
  }
  function topicOf(q) { return q ? q.topic || lab("system", q.system) : "Question no longer in the bank"; }

  function renderResultsArea(root, params, ctx, res) {
    var area = parseArea(params.query.area);
    if (!area) return false;
    var sid = params.args[0], items = res.items.filter(function (it) { return inArea(S().getQuestion(it.qid), area); });
    if (!items.length) return false;
    var missed = items.filter(function (it) { return !it.correct; }), right = items.filter(function (it) { return it.correct; });
    var ok = right.length, n = items.length, key = enc(area.key);
    ctx.setTitle(area.label + " · Results");
    var pg = h("div.tbq-page.tbq-page--narrow.tbq-stack.tbq-stack--lg");
    pg.appendChild(h("p.tbq-crumb", null, h("a", { href: "#/results/" + sid }, "← Back to results")));
    pg.appendChild(h("header.tbq-stack--sm", null, h("p.tbq-small.tbq-muted", null, area.noun + " · this test"), h("h1.tbq-h1", null, area.label),
      h("p.tbl-areahead", null, h("strong", null, ok + " of " + n), " correct ", h("span.tbq-muted", null, "(" + pct(ok / n) + ")")), bar(ok / n),
      n < FEW ? h("p.tbq-small.tbq-muted", null, "Only " + plural(n, "question") + " from this area in this test, so this says very little on its own.") : null));
    var actions = h("div.tbq-row.tbl-actions");
    if (missed.length) {
      actions.appendChild(btn("Try these again (" + missed.length + ")", "primary", function () { tryAgain(ctx, missed.map(function (it) { return it.qid; }), { label: area.label + " · try again" }); }, "play"));
      actions.appendChild(link("Review my answers", "#/review/" + sid + "/" + (missed[0].index + 1) + "?area=" + key + "&f=wrong", "secondary"));
      actions.appendChild(link("Review all in this area", "#/review/" + sid + "/" + (items[0].index + 1) + "?area=" + key, "quiet"));
    } else {
      pg.appendChild(ui.banner("success", "You answered every " + area.label + " question in this test correctly."));
      actions.appendChild(link("Review all in this area", "#/review/" + sid + "/" + (items[0].index + 1) + "?area=" + key, "primary"));
    }
    var g1 = guideLink(area, "secondary"); if (g1) actions.appendChild(g1);
    pg.appendChild(actions);
    if (missed.length) {
      pg.appendChild(h("section.tbq-stack--sm", { "aria-labelledby": "tbl-miss" }, h("h2.tbq-h2#tbl-miss", null, "Missed and not answered (" + missed.length + ")"),
        h("ul.tbl-qlist", null, missed.map(function (it) {
          return qRow("#/review/" + sid + "/" + (it.index + 1) + "?area=" + key + "&f=wrong", topicOf(S().getQuestion(it.qid)),
            (it.selected == null ? "No answer" : "Your answer: " + TBQ.multi.say(it.selected)) + " · Correct answer: " + TBQ.multi.say(it.answer), verdict(it));
        }))));
    }
    if (right.length) {
      pg.appendChild(h("details.tbl-details", missed.length ? null : { open: true }, h("summary", null, "Correct (" + right.length + ")"),
        h("ul.tbl-qlist", null, right.map(function (it) {
          return qRow("#/review/" + sid + "/" + (it.index + 1) + "?area=" + key, topicOf(S().getQuestion(it.qid)), "Your answer: " + TBQ.multi.say(it.selected) + " · Correct", verdict(it));
        }))));
    }
    pg.appendChild(h("div.tbq-row", null, link("Back to results", "#/results/" + sid, "secondary")));
    root.appendChild(pg);
  }

  /* ───────────── Performance drill-down ───────────── */
  function statsStep(q) {
    var step = (q && q.step) || prefs().statsStep || "all";
    return step === "all" || stepIds().indexOf(step) > -1 ? step : "all";
  }
  function areaFilter(area, step) { var f = {}; if (step !== "all") f.step = step; f[area.field] = [area.id]; return f; }
  function answeredIds(f) { return S().listQuestions(f, { sort: "recent" }).filter(function (id) { return S().questionStatus(id).status !== "unused"; }); }
  function lastOf(id) { var hh = S().getHistory(id); return hh && hh.attempts.length ? hh.attempts[hh.attempts.length - 1] : null; }
  function buildHref(o) { var parts = []; Object.keys(o).forEach(function (k) { if (o[k] != null && o[k] !== "") parts.push(k + "=" + enc(o[k])); }); return "#/build" + (parts.length ? "?" + parts.join("&") : ""); }

  function renderStatsArea(root, params, ctx) {
    var area = parseArea(params.query.area);
    if (!area) return false;
    var step = statsStep(params.query), f = areaFilter(area, step), c = S().counts(f), st = S().stats(f, { minN: MIN_N });
    var fa = st.firstAttempt, missed = S().listQuestions(f, { pool: "incorrect", sort: "recent" }), right = S().listQuestions(f, { pool: "correct", sort: "recent" });
    var scope = step === "all" ? "all exams" : lab("step", step), qs = "&area=" + enc(area.key) + "&step=" + enc(step);
    ctx.setTitle(area.label + " · Performance");
    var pg = h("div.tbq-page.tbq-page--narrow.tbq-stack.tbq-stack--lg");
    pg.appendChild(h("p.tbq-crumb", null, h("a", { href: "#/stats?step=" + enc(step) }, "← Back to Performance")));
    var head = h("header.tbq-stack--sm", null, h("p.tbq-small.tbq-muted", null, area.noun + " · " + scope + " · all your practice"), h("h1.tbq-h1", null, area.label));
    if (fa.n) {
      head.appendChild(h("p.tbl-areahead", null, h("strong", null, fa.correct + " of " + fa.n), " correct on the first try ", h("span.tbq-muted", null, "(" + pct(fa.accuracy) + ")")));
      head.appendChild(bar(fa.accuracy));
      head.appendChild(h("p.tbq-small.tbq-muted", null, fa.n < MIN_N ? "Fewer than " + MIN_N + " first attempts: too few to judge this area yet." : "Likely range " + pct(fa.interval[0]) + " to " + pct(fa.interval[1]) + " (95% interval)."));
    }
    head.appendChild(h("p.tbq-small", null, "Your most recent try: " + plural(c.incorrect, "question") + " wrong, " + c.correct + " right. " + plural(c.unused, "question") + " in this area not answered yet (" + c.total + " in all)."));
    pg.appendChild(head);
    var actions = h("div.tbq-row.tbl-actions");
    var startQ = { step: step === "all" ? "" : step }; startQ[area.field] = area.id;
    if (missed.length) {
      actions.appendChild(btn("Try these again (" + missed.length + ")", "primary", function () { tryAgain(ctx, missed, { label: area.label + " · try again" }); }, "play"));
      actions.appendChild(link("Review my answers", "#/question/" + enc(missed[0]) + "?from=stats" + qs, "secondary"));
    } else if (c.used) {
      pg.appendChild(ui.banner("success", "No missed " + area.label + " questions right now: your most recent answer to each one was correct."));
      actions.appendChild(link("Review all in this area", "#/question/" + enc(answeredIds(f)[0]) + "?from=stats&f=all" + qs, "primary"));
    } else pg.appendChild(h("p.tbq-muted", null, "You have not answered any " + area.label + " questions yet."));
    if (c.unused) actions.appendChild(link("Practice this area", buildHref(startQ), missed.length || c.used ? "quiet" : "primary"));
    if (missed.length && c.used > missed.length) actions.appendChild(link("Review all in this area", "#/question/" + enc(answeredIds(f)[0]) + "?from=stats&f=all" + qs, "quiet"));
    var g2 = guideLink(area, "secondary"); if (g2) actions.appendChild(g2);
    pg.appendChild(actions);
    function row(id, fq) {
      var q = S().getQuestion(id), l = lastOf(id);
      return qRow("#/question/" + enc(id) + "?from=stats" + (fq ? "&f=all" : "") + qs, topicOf(q),
        (l ? (l.selected == null ? "No answer" : "Your most recent answer: " + TBQ.multi.say(l.selected)) + " · Correct answer: " + (q ? TBQ.multi.say(q.answer) : "?") + " · " + fmtDate(l.at) : ""),
        l && l.correct ? h("span.tbq-chip.tbq-chip--ok", null, "Correct") : h("span.tbq-chip.tbq-chip--bad", null, "Incorrect"));
    }
    if (missed.length) pg.appendChild(h("section.tbq-stack--sm", { "aria-labelledby": "tbl-smiss" }, h("h2.tbq-h2#tbl-smiss", null, "Wrong on your most recent try (" + missed.length + ")"),
      h("ul.tbl-qlist", null, missed.map(function (id) { return row(id, false); }))));
    if (right.length) pg.appendChild(h("details.tbl-details", null, h("summary", null, "Right on your most recent try (" + right.length + ")"),
      h("ul.tbl-qlist", null, right.map(function (id) { return row(id, true); }))));
    pg.appendChild(h("div.tbq-row", null, link("Back to Performance", "#/stats?step=" + enc(step), "secondary"), missed.length ? link("High-yield review", "#/highyield?step=" + enc(step), "quiet") : null));
    root.appendChild(pg);
  }

  /* the list behind #/question/<id>?from=... (Previous / Next) */
  function listContext(q) {
    var step = statsStep(q);
    if (q.from === "highyield") {
      var g = q.g === "subject" ? "subject" : "system";
      return { ids: hyGroups(step, g).reduce(function (a, gr) { return a.concat(gr.ids); }, []), label: "High-yield review", query: "?from=highyield&step=" + enc(step) + "&g=" + g,
        back: "#/highyield?step=" + enc(step) + "&g=" + g, backLabel: "Back to High-yield review" };
    }
    var area = parseArea(q.area), all = q.f === "all";
    if (!area) {
      var f0 = step === "all" ? {} : { step: step };
      return { ids: S().listQuestions(f0, { pool: "incorrect", sort: "recent" }), label: "missed questions", query: "?from=stats&step=" + enc(step), back: "#/stats?step=" + enc(step), backLabel: "Back to Performance" };
    }
    var f = areaFilter(area, step);
    return { ids: all ? answeredIds(f) : S().listQuestions(f, { pool: "incorrect", sort: "recent" }), label: area.label + (all ? "" : ", missed"),
      query: "?from=stats" + (all ? "&f=all" : "") + "&area=" + enc(area.key) + "&step=" + enc(step),
      back: "#/stats?area=" + enc(area.key) + "&step=" + enc(step), backLabel: "Back to Performance: " + area.label };
  }

  /* ───────────── choices: explanations and timer ───────────── */
  function seg(legend, opts, value, onChange, hint) {
    var name = "tbl-seg" + (++uid), hintEl = h("span.tbq-hint");
    var fs = h("fieldset.tbq-field", null, h("legend", null, legend), h("div.tbq-seg", null, opts.map(function (o) {
      var inp = h("input", { type: "radio", name: name, value: String(o.id), checked: o.id === value });
      inp.addEventListener("change", function () { if (inp.checked) onChange(o.id); });
      return h("label", null, inp, h("span", null, o.label));
    })), hintEl);
    fs.hint = function (t) { hintEl.textContent = t || ""; hintEl.hidden = !t; };
    fs.hint(hint);
    return fs;
  }
  function timerChoice(value, onChange, hint) {
    return seg("Timer", [{ id: true, label: "On" }, { id: false, label: "Off" }], value, onChange, hint);
  }
  function mins(sec) { var m = Math.max(1, Math.round(sec / 60)); return plural(m, "minute"); }
  function timerHint(n, on) {
    var set = S().getSettings(), total = n * set.secondsPerQuestion * set.timeMultiplier;
    return on ? "One clock for the test: " + mins(total) + " (" + set.secondsPerQuestion + " seconds per question" + (set.timeMultiplier !== 1 ? " × " + set.timeMultiplier + " extra time" : "") + ")."
      : "No countdown. The clock shows the time you have used, and you can hide it.";
  }
  function tryAgain(ctx, qids, o) {
    o = o || {};
    qids = (qids || []).filter(function (id) { return !!S().getQuestion(id); });
    if (!qids.length) { ui.toast("These questions are no longer in the question bank on this device.", { kind: "warning" }); return; }
    var saved = prefs().tryAgain || {}, mode = saved.mode === "timed" ? "timed" : "tutor", timer = saved.timer === true;
    var tHint;
    var body = h("div.tbq-stack", null,
      h("p", null, "A new test with exactly " + (qids.length === 1 ? "this question" : "these " + qids.length + " questions") + ". Your earlier answers stay in your history."),
      seg("Explanations", [{ id: "tutor", label: "After each question" }, { id: "timed", label: "At the end of the test" }], mode, function (v) { mode = v; }),
      tHint = timerChoice(timer, function (v) { timer = v; tHint.hint(timerHint(qids.length, timer)); }, timerHint(qids.length, timer)));
    var m = ui.modal({ title: o.title || "Try these again", body: body, actions: [{ label: "Cancel", value: null, kind: "secondary" }, { label: "Start test", value: "go", kind: "primary", autofocus: true }] });
    m.then(function (v) {
      if (v !== "go") return;
      savePrefs({ tryAgain: { mode: mode, timer: timer } });
      var r = S().createSession({ qids: qids, mode: mode, timer: timer, label: o.label || "Try again · " + plural(qids.length, "question") });
      if (!r || !r.ok) { ui.toast((r && r.message) || "The test could not be started.", { kind: "error" }); return; }
      if (r.persisted === false) ui.toast("This test could not be saved on this device. Storage may be full. Export a backup in Settings.", { kind: "warning", timeout: 0 });
      else if (r.session.qids.length < qids.length) ui.toast(plural(qids.length - r.session.qids.length, "question was", "questions were") + " left out because " + (qids.length - r.session.qids.length === 1 ? "it is" : "they are") + " set aside for review.", { kind: "info" });
      ctx.go("/exam/" + r.session.id);
    });
    return m;
  }

  /* ───────────── High-yield review ───────────── */
  // Groups of the questions whose most recent attempt was wrong: [{ id, label, ids }], biggest group first.
  function hyGroups(step, g) {
    var f = step === "all" ? {} : { step: step }, ids = S().listQuestions(f, { pool: "incorrect", sort: "recent" }), by = {}, kind = g === "subject" ? "discipline" : "system";
    ids.forEach(function (id) { var q = S().getQuestion(id); if (!q) return; var k = q[kind]; (by[k] || (by[k] = { id: k, label: lab(kind, k), ids: [] })).ids.push(id); });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.ids.length - a.ids.length || (a.label < b.label ? -1 : 1); });
  }
  function renderHighYield(root, params, ctx) {
    var q = params.query || {}, step = statsStep(q), g = q.g === "subject" ? "subject" : "system", parts = T.explainParts || {};
    var pg = h("div.tbq-page.tbq-page--narrow.tbq-stack.tbq-stack--lg.tbl-hy"), body = h("div.tbq-stack--lg");
    pg.appendChild(h("p.tbq-crumb", null, h("a", { href: "#/stats" }, "← Performance"), " · ", h("a", { href: "#/browse" }, "Browse")));
    pg.appendChild(h("header.tbq-stack--sm", null, h("h1.tbq-h1", null, "High-yield review"),
      h("p.tbq-muted", null, "The high-yield points and memory aids from the questions you got wrong on your most recent try. Read them, then try the questions again. When you answer a question correctly, it leaves this list."),
      h("p.tbq-small.tbl-noprint", null, "Reading is not enough on its own: cover each point and try to recall it first. ", h("a", { href: "#/memorize" }, "How to memorize for " + E.the), ".")));
    var steps = [{ id: "all", label: "All" }].concat(S().taxonomy().steps.filter(function (s) { return s.count > 0; }).map(function (s) { return { id: s.id, label: s.label }; }));
    var controls = h("div.tbl-hy__controls.tbl-noprint", null,
      stepIds().length > 1 ? seg("Exam", steps, step, function (v) { step = v; ctx.go("/highyield?step=" + enc(step) + "&g=" + g, { replace: true }); }) : null,
      seg("Group by", [{ id: "system", label: "Subject" }, { id: "subject", label: "Question type" }], g, function (v) { g = v; ctx.go("/highyield?step=" + enc(step) + "&g=" + g, { replace: true }); }));
    pg.appendChild(controls);
    var groups = hyGroups(step, g), total = groups.reduce(function (a, x) { return a + x.ids.length; }, 0), qs = "?from=highyield&step=" + enc(step) + "&g=" + g;
    if (!total) {
      pg.appendChild(h("div.tbq-card.tbq-card--flat.tbq-stack--sm", null, h("h2.tbq-h2", null, "Nothing to review here yet"),
        h("p.tbq-muted", null, "This page fills in with the questions you get wrong. Right now your most recent answer to every question you have tried" + (step === "all" ? "" : " for " + lab("step", step)) + " is correct, or you have not started yet."),
        h("div.tbq-row", null, link("Start a test", "#/build", "primary", "play"), link("Performance", "#/stats", "secondary"))));
      root.appendChild(pg);
      return;
    }
    var all = groups.reduce(function (a, x) { return a.concat(x.ids); }, []);
    pg.appendChild(h("div.tbq-row.tbl-noprint", null,
      btn("Try all " + total + " again", "primary", function () { tryAgain(ctx, all, { label: "High-yield review · try again" }); }, "play"),
      btn("Print", "secondary", function () { window.print(); }),
      h("span.tbq-small.tbq-muted", null, plural(total, "question") + " in " + plural(groups.length, "group"))));
    groups.forEach(function (gr) {
      var sec = h("section.tbl-hy__group.tbq-stack", { "aria-labelledby": "tbl-hy-" + gr.id }, h("h2.tbq-h2", { id: "tbl-hy-" + gr.id }, gr.label + " (" + gr.ids.length + ")"));
      /* grouped by subject: each group links to that subject's study guide (js/guides.js) */
      if (g === "system") sec.appendChild(h("p.tbq-small.tbl-noprint", null, h("a", { href: "#/guides/" + enc(gr.id), "aria-label": "Study guide: " + gr.label }, "Study guide for this subject")));
      gr.ids.forEach(function (id) {
        var qq = S().getQuestion(id), ex = (qq && qq.explanation) || {}, l = lastOf(id);
        var hy = parts.highYield ? parts.highYield(ex.highYield, "h4") : null, mn = parts.memoryAid ? parts.memoryAid(ex.mnemonic, "h4") : null;
        sec.appendChild(h("article.tbl-hy__item.tbq-card.tbq-card--flat.tbq-stack--sm", null,
          h("h3.tbq-h3", null, h("a", { href: "#/question/" + enc(id) + qs }, topicOf(qq))),
          h("p.tbq-small.tbq-muted", null, [lab("step", qq.step), g === "system" ? lab("discipline", qq.discipline) : lab("system", qq.system),
            l ? (l.selected == null ? "no answer" : "your answer " + TBQ.multi.say(l.selected)) + ", correct " + TBQ.multi.say(qq.answer) : null].filter(Boolean).join(" · ")),
          !hy && ex.pearl ? h("div.tbx-exp__part.tbx-exp__pearl", null, h("h4.tbx-exp__h", null, "Bottom line"), h("p", null, ex.pearl)) : null,
          hy, mn));
      });
      body.appendChild(sec);
    });
    pg.appendChild(body);
    pg.appendChild(h("p.tbq-small.tbq-muted", null, "Every question here is a draft until a physician has reviewed it. If something looks wrong, check it against a current reference."));
    root.appendChild(pg);
  }

  T.learn = {
    parseArea: parseArea, inArea: inArea, resultsAreas: resultsAreas, renderResultsArea: renderResultsArea, renderStatsArea: renderStatsArea,
    tryAgain: tryAgain, listContext: listContext, timerChoice: timerChoice, timerHint: timerHint
  };
  if (T.views) T.views.highyield = { title: "High-yield review", nav: "stats", render: renderHighYield };
})();
