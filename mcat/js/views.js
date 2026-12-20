/* views.js — the screens of /mcat/ outside the test itself: home, full-length exam, single section, custom practice,
 * retest, the test runner route, score report + question review, progress, about. CARS trainer and the CARS method
 * guide are in cars.js; Learn (cards) is in learn.js. Shared helpers for those files are on TBM.vx.
 */
(function (root) {
  "use strict";
  var T = root.TBM, ui = T.ui, h = ui.h, V = T.views;
  function S() { return T.store; }
  var AAMC_URL = "https://students-residents.aamc.org/prepare-mcat-exam/prepare-mcat-exam";

  /* ---------- shared helpers ---------- */
  function pageHead(title, lede, crumbs) {
    return h("header.tbm-pagehead", null,
      h("p.tbm-crumb", null, h("a", { href: "#/" }, "MCAT Practice"), crumbs ? [" / ", crumbs] : null),
      h("h1.tbm-h1", { tabindex: "-1" }, title),
      lede ? h("p.tbm-lede", null, lede) : null);
  }
  function bar(c, n) {
    var v = n ? Math.round((c / n) * 100) : 0;
    return h("span.tbm-meter", { role: "img", "aria-label": n ? v + " percent correct" : "no answers yet" }, h("span.tbm-meter__fill" + (v >= 70 ? ".is-ok" : v >= 50 ? ".is-mid" : ".is-low"), { style: { width: v + "%" } }));
  }
  // rows: [[label, {n, c}]]
  function statTable(caption, rows, o) {
    o = o || {};
    if (!rows.length) return h("p.tbm-muted", null, o.empty || "No answers yet.");
    return h("div.tbm-tablewrap", null, h("table.tbm-table", null,
      h("caption", null, caption),
      h("thead", null, h("tr", null, h("th", { scope: "col" }, o.col || "Area"), h("th", { scope: "col", class: "tbm-num" }, "Correct"), h("th", { scope: "col", class: "tbm-num" }, "Percent"), h("th", { scope: "col" }, h("span.tbm-vh", null, "Bar")))),
      h("tbody", null, rows.map(function (r) {
        return h("tr", null, h("th", { scope: "row" }, r[0]), h("td.tbm-num", null, r[1].c + " / " + r[1].n), h("td.tbm-num", null, ui.pct(r[1].c, r[1].n)), h("td.tbm-barcell", null, bar(r[1].c, r[1].n)));
      }))));
  }
  // labels: a {key: label} map or a function(key) -> label. Rows without answers are left out; weakest first.
  function mapRows(map, labels, order) {
    var rate = function (k) { return map[k].n ? map[k].c / map[k].n : 0; };
    var keys = (order ? order.filter(function (k) { return map[k]; }) : Object.keys(map).sort(function (a, b) { return rate(a) - rate(b); }))
      .filter(function (k) { return map[k] && map[k].n > 0; });
    return keys.map(function (k) { return [typeof labels === "function" ? labels(k) : labels && labels[k] ? labels[k] : k, map[k]]; });
  }
  function cap(t) { t = String(t || ""); return t.charAt(0).toUpperCase() + t.slice(1); }
  function secLabel(sec) { var x = S().SECTIONS[sec]; return x ? x.short + " (" + x.abbr + ")" : sec === "mix" ? "Mixed" : sec; }
  function seg(name, opts, value, onChange, label) {
    var fs = h("fieldset.tbm-seg", null, h("legend.tbm-label", null, label));
    var row = h("div.tbm-seg__row");
    opts.forEach(function (o) {
      var id = "seg-" + name + "-" + o[0];
      var inp = h("input", { type: "radio", name: name, id: id, value: o[0], checked: String(value) === String(o[0]) });
      inp.addEventListener("change", function () { if (inp.checked) onChange(o[0]); });
      row.appendChild(h("span.tbm-seg__opt", null, inp, h("label", { for: id }, o[1])));
    });
    fs.appendChild(row);
    return fs;
  }
  function checks(name, opts, values, onChange, label) {
    var fs = h("fieldset.tbm-checks", null, h("legend.tbm-label", null, label));
    var row = h("div.tbm-checks__row");
    opts.forEach(function (o) {
      var id = "ck-" + name + "-" + o[0];
      var inp = h("input", { type: "checkbox", id: id, value: o[0], checked: values.indexOf(o[0]) > -1 });
      inp.addEventListener("change", function () {
        var v = Array.prototype.filter.call(row.querySelectorAll("input"), function (x) { return x.checked; }).map(function (x) { return x.value; });
        onChange(v);
      });
      row.appendChild(h("span.tbm-check", null, inp, h("label", { for: id }, o[1], o[2] != null ? h("span.tbm-count", null, " " + o[2]) : null)));
    });
    fs.appendChild(row);
    return fs;
  }
  function start(spec, ctx) {
    var r = S().createSession(spec);
    if (!r.ok) { ui.toast(r.error || "Could not start the test.", { kind: "error" }); return null; }
    ctx.go("/test/" + r.session.id);
    return r.session;
  }
  function confirmReplaceActive() {
    var id = S().activeId();
    if (!id) return Promise.resolve(true);
    var s = S().getSession(id);
    return ui.confirm("You have a test in progress", "Starting a new test discards \"" + (s ? s.title : "your test") + "\": it will not be scored. Answers already submitted in tutor mode stay in your record. Start a new test anyway?", "Start new test", { danger: true })
      .then(function (yes) { if (yes) S().abandonSession(id); return yes; });
  }
  function fmtMin(sec) { var m = Math.round(sec / 60); return m >= 60 ? Math.floor(m / 60) + " h " + (m % 60 ? (m % 60) + " min" : "") : m + " min"; }
  function scoreNote() {
    return h("p.tbm-note", null, "No scaled score here: practice questions that have not been calibrated against real test takers cannot predict a 472–528 score honestly. Use percent correct to find weak areas. For a score estimate, take the AAMC's free practice exams: ",
      h("a", { href: AAMC_URL, rel: "noopener" }, "Prepare for the MCAT exam (AAMC)"), ".");
  }
  T.vx = { pageHead: pageHead, statTable: statTable, mapRows: mapRows, cap: cap, bar: bar, seg: seg, checks: checks, start: start, confirmReplaceActive: confirmReplaceActive, fmtMin: fmtMin, scoreNote: scoreNote, secLabel: secLabel, AAMC_URL: AAMC_URL };

  /* ---------- home ---------- */
  V.home = {
    title: "Free MCAT practice test and CARS trainer",
    render: function (r, p, ctx) {
      var st = S();
      var active = st.activeId() && st.getSession(st.activeId());
      if (active) {
        r.appendChild(h("div.tbm-resume", { role: "region", "aria-label": "Test in progress" },
          h("div", null, h("strong", null, "Test in progress: "), active.title, " · section " + (active.secIndex + 1) + " of " + active.sections.length),
          h("div.tbm-row", null,
            h("a.tbm-btn.tbm-btn--primary", { href: "#/test/" + active.id }, "Resume"),
            h("button.tbm-btn.tbm-btn--quiet", { type: "button", onclick: function () {
              ui.confirm("Discard this test?", "It will not be scored and leaves your history. Answers already submitted in tutor mode stay in your record.", "Discard", { danger: true }).then(function (y) { if (y) { st.abandonSession(active.id); ctx.go("/"); } });
            } }, "Discard"))));
      }
      var appCard = T.app && T.app.installCard && T.app.installCard();
      if (appCard) r.appendChild(appCard);
      var due = st.dueCount(), streak = st.carsStreak(), prog = st.progress();
      var answered = 0, blank = 0, correct = 0, wrong = 0, flagged = 0;
      Object.keys(prog).forEach(function (k) { var x = prog[k]; answered += Math.max(0, (x.a || 0) - (x.b || 0)); blank += x.b || 0; correct += x.c || 0; if (x.a && x.last === 0) wrong++; if (x.f) flagged++; });
      var strip = h("div.tbm-strip", null,
        h("span.tbm-pill" + (due ? ".tbm-pill--accent" : ""), null, h("strong", null, String(due)), " due for review"),
        h("span.tbm-pill", null, h("strong", null, String(streak)), " day CARS streak"),
        h("span.tbm-pill", null, h("strong", null, answered + blank ? ui.pct(correct, answered + blank) : "–"), " correct so far (" + answered + " answered" + (blank ? ", " + blank + " left blank" : "") + ")"),
        h("span.tbm-pill.tbm-bank", null, "Loading question bank…"));
      r.appendChild(strip);
      function card(o) {
        return h("article.tbm-card.tbm-mode" + (o.cls ? "." + o.cls : ""), null,
          h("h2.tbm-mode__title", null, h("a", { href: o.href }, o.title)),
          h("p.tbm-mode__desc", null, o.desc),
          o.facts ? h("ul.tbm-mode__facts", null, o.facts.map(function (f) { return h("li", null, f); })) : null,
          h("div.tbm-mode__go", null, (o.extra || []).concat([h("a.tbm-btn" + (o.primary ? ".tbm-btn--primary" : ".tbm-btn--secondary"), { href: o.href, tabindex: "-1", "aria-hidden": "true" }, o.cta)])));
      }
      var grid = h("div.tbm-modes", null,
        card({ title: "Full-length exam", href: "#/exam", cta: "Set up full-length", primary: true, cls: "tbm-mode--wide",
          desc: "Four timed sections in the real order, with the real question counts and times, optional breaks, Section Review screens and a score report.",
          facts: ["C/P 59 q · 95 min → CARS 53 q · 90 min → B/B 59 q · 95 min → P/S 59 q · 95 min", "Breaks: 10, 30 and 10 minutes", "Saved as you go: reload and resume"] }),
        card({ title: "Single section", href: "#/section", cta: "Choose a section",
          desc: "One section, timed or untimed, real length or half length (5 passages plus discrete questions, about 48 minutes; CARS 5 passages, about 50 minutes)." }),
        card({ title: "Custom practice", href: "#/custom", cta: "Build a set",
          desc: "Tutor or test mode. Filter by section, subject, skill, topic and difficulty; pick unused, incorrect, flagged, high-yield or due questions." }),
        card({ title: "CARS trainer", href: "#/cars", cta: "Open the trainer", cls: "tbm-mode--cars",
          desc: "A daily passage with separate reading and answering clocks, a main-idea check before the questions, a passage map and a trap dashboard.",
          facts: [st.carsDailyDone() ? "Today's passage: done ✓" : "Today's passage: not done yet", streak + " day streak"] }),
        card({ title: "Retest", href: "#/retest", cta: "Retest",
          desc: "Retest your wrong answers (all, by section or by subject), your flagged questions, or a past test with its passages reshuffled.",
          facts: [wrong + " wrong to retest", flagged + " flagged", due + " due for spaced review"] }),
        card({ title: "Quick study", href: "#/quick", cta: "Start quick study",
          desc: "5, 10 or 20 short questions in tutor mode when you have a few minutes. Due and missed questions come first. Made for your phone." }),
        card({ title: "Learn: high-yield and mnemonics", href: "#/learn", cta: "Study cards",
          desc: "Flashcards built from the explanations: memory aids up front, high-yield facts on the back. Speed review feeds spaced repetition." }),
        card({ title: "Progress", href: "#/progress", cta: "See progress",
          desc: "Accuracy by section, subject and skill, CARS question types and traps, pacing, test history, and backup of your progress." }),
        card({ title: "How to read for CARS", href: "#/cars-method", cta: "Read the guide",
          desc: "An evidence-based reading method: why speed reading fails, passage maps, question types, traps, pacing and how to review a miss." }));
      r.appendChild(h("h2.tbm-vh", null, "Practice modes"));
      r.appendChild(grid);
      st.loadManifest().then(function (m) {
        var c = st.bankCounts(), tot = 0; Object.keys(c).forEach(function (k) { tot += c[k]; });
        var b = r.querySelector(".tbm-bank");
        if (b) b.textContent = "Question bank: " + tot + " questions (C/P " + c.cp + ", CARS " + c.cars + ", B/B " + c.bb + ", P/S " + c.ps + ")";
      }).catch(function () { var b = r.querySelector(".tbm-bank"); if (b) b.textContent = "Question bank unavailable offline until first load"; });
    }
  };

  /* ---------- full-length exam ---------- */
  V.exam = {
    title: "Full-length MCAT practice exam",
    render: function (r, p, ctx) {
      r.appendChild(pageHead("Full-length practice exam", "Four sections, modeled on the real exam's layout and timing. Plan about 7.5 hours including breaks, in one sitting if you can."));
      var tb = h("table.tbm-table", null, h("caption", null, "Sections in order"),
        h("thead", null, h("tr", null, h("th", { scope: "col" }, "Section"), h("th", { scope: "col", class: "tbm-num" }, "Questions"), h("th", { scope: "col", class: "tbm-num" }, "Time"), h("th", { scope: "col" }, "Then"))),
        h("tbody", null, S().ORDER.map(function (k) {
          var x = S().SECTIONS[k];
          return h("tr", null, h("th", { scope: "row" }, x.name + " (" + x.abbr + ")"), h("td.tbm-num", { "data-q": k }, String(x.q)), h("td.tbm-num", { "data-t": k }, x.min + " min"),
            h("td", null, S().BREAKS[k] ? "Optional " + S().BREAKS[k] + "-minute break" : "Score report"));
        })));
      r.appendChild(h("div.tbm-tablewrap", null, tb));
      var notes = h("ul.tbm-list", null,
        h("li", null, "Science sections: 10 passages with 4–7 questions each, plus 15 questions that are not based on a passage. CARS: 9 passages, 5–7 questions each."),
        h("li", null, "Each section ends when you choose End Section or when its clock reaches 0:00. You cannot go back to a section that has ended. Unused break time does not carry over."),
        h("li", null, "Your answers and remaining time are saved as you go: if the page reloads, you resume where you were."),
        h("li", null, "Forms are built from the question bank, preferring passages you have not seen."));
      r.appendChild(notes);
      var status = h("div.tbm-formstatus", { role: "status" }, "Checking the question bank…");
      r.appendChild(status);
      var startB = h("button.tbm-btn.tbm-btn--primary.tbm-btn--lg", { type: "button", disabled: true }, "Start full-length exam");
      r.appendChild(h("div.tbm-row", null, startB));
      r.appendChild(scoreNote());
      return S().ensure().then(function () {
        if (!ctx.isCurrent()) return;
        var form = S().buildFullExam();
        var short = form.filter(function (x) { return x.shortened; });
        form.forEach(function (x) {
          var q = r.querySelector('[data-q="' + x.sec + '"]'), t = r.querySelector('[data-t="' + x.sec + '"]');
          if (q) q.textContent = String(x.qids.length); if (t) t.textContent = fmtMin(x.timeSec);
        });
        ui.clear(status);
        status.appendChild(short.length ? h("p.tbm-note", null, "Shortened form: " + short.map(function (x) { return S().SECTIONS[x.sec].abbr + " " + x.qids.length + " questions"; }).join(", ") +
          ". The bank does not have enough passages yet for every full-length section, so those sections are shorter and their time is scaled at the real pace (the table shows what you will get).") :
          h("p", null, "A full-length form is ready: " + form.reduce(function (n, x) { return n + x.qids.length; }, 0) + " questions."));
        status.appendChild(h("p.tbm-small.tbm-muted", null, "This form: " + form.map(function (x) {
          var np = x.units.filter(function (u) { return u.pid; }).length, nd = x.units.length - np;
          return S().SECTIONS[x.sec].abbr + " " + np + " passages" + (nd ? " + " + nd + " discretes" : "");
        }).join(" · ") + ". Passages in this bank have 5–6 questions (the real exam averages fewer), so science sections use fewer discrete questions to keep the real totals and times."));
        startB.disabled = form.every(function (x) { return !x.qids.length; });
        startB.addEventListener("click", function () {
          confirmReplaceActive().then(function (ok) {
            if (!ok) return;
            start({ mode: "full", title: "Full-length exam", timed: true, size: "full", sections: S().buildFullExam() }, ctx);
          });
        });
      });
    }
  };

  /* ---------- single section ---------- */
  V.section = {
    title: "Single MCAT section",
    render: function (r, p, ctx) {
      var st = { sec: p.query.s && S().SECTIONS[p.query.s] ? p.query.s : "cp", half: p.query.len === "half", timed: true };
      r.appendChild(pageHead("Single section", "Practice one section with the exam screen: timed or untimed, real length or half length."));
      var form = h("div.tbm-card.tbm-form");
      var preview = h("p.tbm-preview", { role: "status" });
      form.appendChild(seg("sec", S().ORDER.map(function (k) { return [k, S().SECTIONS[k].short + " (" + S().SECTIONS[k].abbr + ")"]; }), st.sec, function (v) { st.sec = v; upd(); }, "Section"));
      form.appendChild(seg("len", [["full", "Real length"], ["half", "Half length"]], st.half ? "half" : "full", function (v) { st.half = v === "half"; upd(); }, "Length"));
      form.appendChild(seg("timed", [["1", "Timed"], ["0", "Untimed"]], "1", function (v) { st.timed = v === "1"; upd(); }, "Timing"));
      form.appendChild(preview);
      var go = h("button.tbm-btn.tbm-btn--primary.tbm-btn--lg", { type: "button", disabled: true }, "Start section");
      form.appendChild(go);
      r.appendChild(form);
      r.appendChild(h("p.tbm-muted", null, "Real length: science 59 questions in 95 minutes (10 passages plus discrete questions), CARS 9 passages (about 53 questions) in about 90 minutes. Half length: 5 passages plus discretes, about 30 questions in about 48 minutes; CARS 5 passages in about 50 minutes. When a form has a different number of questions, its time is scaled at the real pace."));
      var ready = false;
      function upd() {
        if (!ready) { preview.textContent = "Loading questions…"; return; }
        var f = S().buildSection(st.sec, { half: st.half });
        preview.textContent = f.qids.length + " questions" + (st.timed ? ", " + fmtMin(f.timeSec) : ", untimed") + "." + (f.shortened ? " Shortened form: the bank has fewer passages than a " + (st.half ? "half" : "full") + "-length section needs; time is scaled at the real pace." : "");
        go.disabled = !f.qids.length;
      }
      upd();
      go.addEventListener("click", function () {
        confirmReplaceActive().then(function (ok) {
          if (!ok) return;
          var f = S().buildSection(st.sec, { half: st.half });
          start({ mode: "section", title: S().SECTIONS[st.sec].short + (st.half ? " (half length)" : ""), timed: st.timed, size: st.half ? "half" : "full", sections: [f] }, ctx);
        });
      });
      return S().ensure([st.sec]).then(function () { return S().ensure(); }).then(function () { ready = true; if (ctx.isCurrent()) upd(); });
    }
  };

  /* ---------- custom practice ---------- */
  var DIFF = [[1, "Easier"], [2, "Medium"], [3, "Harder"]];
  function optionsBlock(o, onChange) {
    var box = h("div.tbm-optgrid");
    box.appendChild(seg("mode", [["tutor", "Tutor: explanation after each question"], ["test", "Test: explanations at the end"]], o.tutor ? "tutor" : "test", function (v) { o.tutor = v === "tutor"; onChange && onChange(); }, "Mode"));
    box.appendChild(seg("tm", [["0", "Untimed"], ["1", "Timed at real pace (~1.6 min/q science, ~1.7 min/q CARS)"]], o.timed ? "1" : "0", function (v) { o.timed = v === "1"; onChange && onChange(); }, "Timing"));
    return box;
  }
  T.vx.optionsBlock = optionsBlock;
  V.custom = {
    title: "Custom MCAT practice",
    render: function (r, p, ctx) {
      r.appendChild(pageHead("Custom practice", "Build a set from the bank. Passages stay whole: if a question from a passage matches, you get the passage with the matching questions."));
      var main = h("div.tbm-card.tbm-form");
      r.appendChild(main);
      ctx.loading(main, "Loading the question bank…");
      return S().ensure().then(function () {
        if (!ctx.isCurrent()) return;
        ui.clear(main);
        var st = S(), f = { secs: [], subjects: [], skills: [], topics: [], difficulty: [], pool: p.query.pool && st.POOLS.indexOf(p.query.pool) > -1 ? p.query.pool : "all", size: 10, sizeBy: "questions" };
        var o = { tutor: true, timed: false };
        var all = st.questions();
        var count = function (fn) { return all.filter(fn).length; };
        var filtersBox = h("div.tbm-filters");
        var poolBox = h("div");
        var sizeBox = h("div.tbm-sizebox");
        var preview = h("p.tbm-preview", { role: "status" });
        function drawFilters() {
          ui.clear(filtersBox);
          filtersBox.appendChild(checks("secs", st.ORDER.map(function (k) { return [k, st.SECTIONS[k].abbr, count(function (q) { return q.step === k; })]; }), f.secs, function (v) { f.secs = v; f.subjects = []; f.topics = []; drawFilters(); upd(); }, "Section (none checked = all)"));
          var inSec = all.filter(function (q) { return !f.secs.length || f.secs.indexOf(q.step) > -1; });
          var subs = Object.keys(st.SUBJECTS).filter(function (k) { return inSec.some(function (q) { return q.system === k; }); });
          filtersBox.appendChild(checks("subs", subs.map(function (k) { return [k, st.SUBJECTS[k], inSec.filter(function (q) { return q.system === k; }).length]; }), f.subjects, function (v) { f.subjects = v; f.topics = []; drawFilters(); upd(); }, "Subject"));
          var sks = Object.keys(st.SKILLS).filter(function (k) { return inSec.some(function (q) { return q.discipline === k; }); });
          // a skill that is no longer listed (another section was chosen) must not stay applied unseen
          f.skills = f.skills.filter(function (k) { return sks.indexOf(k) > -1; });
          filtersBox.appendChild(checks("sks", sks.map(function (k) { return [k, st.SKILLS[k]]; }), f.skills, function (v) { f.skills = v; upd(); }, "Skill"));
          filtersBox.appendChild(checks("dif", DIFF.map(function (d) { return [String(d[0]), d[1]]; }), f.difficulty.map(String), function (v) { f.difficulty = v.map(Number); upd(); }, "Difficulty"));
          var inSub = inSec.filter(function (q) { return !f.subjects.length || f.subjects.indexOf(q.system) > -1; });
          var topics = inSub.map(function (q) { return q.topic; }).filter(function (t, i, a) { return a.indexOf(t) === i; }).sort();
          var sel = h("select.tbm-select", { id: "tbm-topic" }, h("option", { value: "" }, "All topics (" + topics.length + ")"), topics.map(function (t) { return h("option", { value: t, selected: f.topics[0] === t }, t); }));
          sel.addEventListener("change", function () { f.topics = sel.value ? [sel.value] : []; upd(); });
          filtersBox.appendChild(h("div.tbm-field", null, h("label.tbm-label", { for: "tbm-topic" }, "Topic"), sel));
        }
        function drawPool() {
          ui.clear(poolBox);
          var prog = st.progress(), due = {}; st.dueQids().forEach(function (id) { due[id] = 1; });
          var n = {
            all: all.length, unused: count(function (q) { return !prog[q.id] || !prog[q.id].a; }), incorrect: count(function (q) { return prog[q.id] && prog[q.id].a && prog[q.id].last === 0; }),
            flagged: count(function (q) { return prog[q.id] && prog[q.id].f === 1; }), highyield: count(st.isHighYield), due: count(function (q) { return due[q.id]; })
          };
          var L = { all: "All", unused: "Unused", incorrect: "Incorrect", flagged: "Flagged", highyield: "High-yield", due: "Due for review" };
          poolBox.appendChild(seg("pool", st.POOLS.map(function (k) { return [k, L[k] + " (" + n[k] + ")"]; }), f.pool, function (v) { f.pool = v; upd(); }, "Question pool"));
          poolBox.appendChild(h("p.tbm-small.tbm-muted", null, "High-yield = medium and hard questions in the subjects with the largest share of the exam (biochemistry, biology, general chemistry, psychology), plus anything tagged high-yield."));
        }
        function drawSize() {
          ui.clear(sizeBox);
          var inp = h("input.tbm-input.tbm-input--num", { type: "number", id: "tbm-size", min: "1", max: "230", value: String(f.size), inputmode: "numeric" });
          inp.addEventListener("input", function () { f.size = Math.max(1, Math.min(230, Math.round(Number(inp.value)) || 1)); upd(); });
          inp.addEventListener("change", function () { inp.value = String(f.size); });
          sizeBox.appendChild(h("div.tbm-field", null, h("label.tbm-label", { for: "tbm-size" }, "Size"), h("div.tbm-row", null, inp,
            seg("sizeby", [["questions", "questions"], ["passages", "passages"]], f.sizeBy, function (v) { f.sizeBy = v; upd(); }, h("span.tbm-vh", null, "Count")))));
        }
        var go = h("button.tbm-btn.tbm-btn--primary.tbm-btn--lg", { type: "button" }, "Start practice");
        var built = null; // the set shown in the preview is the set that starts
        function zeroHint() {
          var cars = f.secs.length === 1 && f.secs[0] === "cars";
          if (f.pool === "highyield" && cars) return " CARS has no high-yield pool (it tests reading, not content): choose another pool.";
          if (f.pool !== "all") return " Try the All pool, or fewer filters.";
          return " Try fewer filters.";
        }
        function upd() {
          var b = built = st.buildCustom(f);
          if (!b.qids.length) { preview.textContent = "No questions match." + zeroHint(); go.disabled = true; return; }
          var np = b.units.filter(function (u) { return u.pid; }).length, nd = b.units.filter(function (u) { return !u.pid; }).length;
          var inexact = f.sizeBy === "questions" ? b.qids.length !== f.size && b.available > b.qids.length : np !== f.size && b.qids.length < b.available;
          preview.textContent = b.available + " questions match. This set: " + b.qids.length + " question" + (b.qids.length === 1 ? "" : "s") +
            " in " + np + " passage(s) and " + nd + " discrete question(s)" + (o.timed ? ", " + fmtMin(b.timeSec) + "." : ".") +
            (inexact && f.sizeBy === "questions" ? " (About " + f.size + ": passages stay whole, so the size is not exact.)" : "");
          go.disabled = !b.qids.length;
        }
        drawFilters(); drawPool(); drawSize();
        main.classList.add("tbm-custom");
        main.appendChild(h("div", null, h("h2.tbm-h2", null, "Filters"), filtersBox));
        main.appendChild(h("div.tbm-custom__side", null, poolBox, sizeBox, optionsBlock(o, upd), preview, go));
        upd();
        go.addEventListener("click", function () {
          confirmReplaceActive().then(function (ok) {
            if (!ok) return;
            var b = built || st.buildCustom(f);
            var one = b.secs.length === 1 ? b.secs[0] : "mix";
            start({ mode: "custom", title: "Custom practice" + (o.tutor ? " (tutor)" : ""), tutor: o.tutor, timed: o.timed, size: b.qids.length,
              sections: [{ sec: one, name: one === "mix" ? "Custom practice" : st.SECTIONS[one].name, units: b.units, qids: b.qids, timeSec: b.timeSec }] }, ctx);
          });
        });
      });
    }
  };

  /* ---------- retest ---------- */
  function startRetest(ctx, qids, title, o) {
    if (!qids.length) { ui.toast("Nothing to retest yet."); return; }
    confirmReplaceActive().then(function (ok) {
      if (!ok) return;
      var b = S().buildRetest(qids);
      var one = b.secs.length === 1 ? b.secs[0] : "mix";
      start({ mode: "retest", title: title, tutor: !!o.tutor, timed: !!o.timed, size: b.qids.length, opts: { syncFlags: true },
        sections: [{ sec: one, name: one === "mix" ? title : S().SECTIONS[one].name, units: b.units, qids: b.qids, timeSec: b.timeSec }] }, ctx);
    });
  }
  V.retest = {
    title: "Retest",
    render: function (r, p, ctx) {
      r.appendChild(pageHead("Retest", "Answer again what you missed or flagged. Retesting after a delay is retrieval practice: it builds memory that lasts."));
      var main = h("div.tbm-stack");
      r.appendChild(main);
      ctx.loading(main);
      return S().ensure().then(function () {
        if (!ctx.isCurrent()) return;
        ui.clear(main);
        var st = S(), o = { tutor: true, timed: false };
        main.appendChild(h("div.tbm-card", null, h("h2.tbm-h2", null, "How to retest"), optionsBlock(o)));
        // wrong answers
        var wrongAll = st.wrongQids();
        var secSel = h("select.tbm-select", { id: "rt-sec" }, h("option", { value: "" }, "All sections"), st.ORDER.map(function (k) { return h("option", { value: k }, st.SECTIONS[k].abbr + " (" + st.wrongQids({ sec: k }).length + ")"); }));
        var subSel = h("select.tbm-select", { id: "rt-sub" });
        function fillSubjects() {
          var sec = secSel.value || null, was = subSel.value;
          ui.clear(subSel);
          subSel.appendChild(h("option", { value: "" }, "All subjects"));
          Object.keys(st.SUBJECTS).forEach(function (k) { var n = st.wrongQids({ sec: sec, subject: k }).length; if (n) subSel.appendChild(h("option", { value: k, selected: k === was }, st.SUBJECTS[k] + " (" + n + ")")); });
        }
        fillSubjects();
        secSel.addEventListener("change", fillSubjects);
        main.appendChild(h("div.tbm-card", null,
          h("h2.tbm-h2", null, "Retest my wrong answers"),
          h("p", null, wrongAll.length + " question" + (wrongAll.length === 1 ? "" : "s") + " whose last answer was wrong or blank."),
          h("div.tbm-row", null,
            h("div.tbm-field", null, h("label.tbm-label", { for: "rt-sec" }, "Section"), secSel),
            h("div.tbm-field", null, h("label.tbm-label", { for: "rt-sub" }, "Subject"), subSel)),
          h("button.tbm-btn.tbm-btn--primary", { type: "button", disabled: !wrongAll.length, onclick: function () {
            startRetest(ctx, st.wrongQids({ sec: secSel.value || null, subject: subSel.value || null }), "Retest: wrong answers", o);
          } }, "Retest my wrong answers")));
        var fl = st.flaggedQids();
        main.appendChild(h("div.tbm-card", null, h("h2.tbm-h2", null, "Retest flagged"), h("p", null, fl.length + " flagged question" + (fl.length === 1 ? "" : "s") + "."),
          h("button.tbm-btn.tbm-btn--secondary", { type: "button", disabled: !fl.length, onclick: function () { startRetest(ctx, st.flaggedQids(), "Retest: flagged", o); } }, "Retest flagged")));
        var due = st.dueQids().filter(function (id) { return st.getQuestion(id); });
        main.appendChild(h("div.tbm-card", null, h("h2.tbm-h2", null, "Due for spaced review"), h("p", null, due.length + " missed question" + (due.length === 1 ? " is" : "s are") + " due today (they come back after 1, 3, 7, 14 and 30 days; three correct answers on separate days = learned)."),
          h("button.tbm-btn.tbm-btn--secondary", { type: "button", disabled: !due.length, onclick: function () { startRetest(ctx, st.dueQids(), "Spaced review", o); } }, "Review due questions")));
        var past = st.listSessions().filter(function (x) { return x.status === "finished"; }).slice(0, 20);
        main.appendChild(h("div.tbm-card", null, h("h2.tbm-h2", null, "Retest a past test"),
          past.length ? h("ul.tbm-history", null, past.map(function (x) {
            return h("li", null, h("span", null, h("strong", null, x.title), " · " + ui.fmtDate(x.finished || x.created) + " · " + (x.correct != null ? ui.pct(x.correct, x.total) : "")),
              h("button.tbm-btn.tbm-btn--secondary.tbm-btn--sm", { type: "button", onclick: function () {
                var s = st.getSession(x.id); if (!s) return;
                var ids = []; s.sections.forEach(function (sec) { ids = ids.concat(sec.qids); });
                startRetest(ctx, ids, "Retest: " + x.title, o);
              } }, "Retest"));
          })) : h("p.tbm-muted", null, "Finished tests will appear here.")));
      });
    }
  };

  /* ---------- test runner ---------- */
  V.test = {
    title: "Test",
    noFocus: true,
    render: function (r, p, ctx) {
      var id = p.args[0], s = S().getSession(id);
      if (!s) { r.appendChild(pageHead("Test not found", "It may have been discarded or reset.")); return; }
      if (s.status === "finished") { ctx.go("/review/" + id, { replace: true }); return; }
      ctx.loading(r, "Loading your test…");
      return S().ensure(s.needs).then(function () {
        if (!ctx.isCurrent()) return;
        ui.clear(r);
        r.appendChild(h("p.tbm-muted", null, "The test is open. ", h("a", { href: "#/" }, "Home")));
        return T.exam.run(document.body, id, {
          onExit: function () { ctx.go("/"); },
          onFinish: function (sid) { ctx.go("/review/" + sid, { replace: true }); }
        });
      });
    }
  };

  /* ---------- score report + question review ---------- */
  var TRAP_LABEL = { "extreme": "Extreme wording", "out-of-scope": "Out of scope", "true-but-irrelevant": "True but irrelevant", "reversal": "Reversal", "half-right": "Half right", "too-narrow": "Too narrow", "too-broad": "Too broad", "misread-detail": "Misread detail", "wrong-tone": "Wrong tone", "unsupported-inference": "Unsupported inference" };
  T.vx.TRAP_LABEL = TRAP_LABEL;
  V.review = {
    title: function (p) { return p.args[1] === "q" ? "Question review" : "Score report"; },
    noFocus: false,
    render: function (r, p, ctx) {
      var id = p.args[0], s = S().getSession(id);
      if (!s) { r.appendChild(pageHead("Test not found", "It may have been deleted or the progress was reset.")); return; }
      if (s.status !== "finished") { r.appendChild(pageHead("This test is still in progress")); r.appendChild(h("a.tbm-btn.tbm-btn--primary", { href: "#/test/" + id }, "Resume")); return; }
      ctx.loading(r);
      return S().ensure(s.needs).then(function () {
        if (!ctx.isCurrent()) return;
        ui.clear(r);
        if (p.args[1] === "q") {
          r.appendChild(h("p.tbm-muted", null, "Reviewing questions. ", h("a", { href: "#/review/" + id }, "Back to score report")));
          return T.exam.review(document.body, s, {
            index: Math.max(0, (Number(p.args[2]) || 1) - 1), filter: p.query.f || "all",
            onBack: function () { ctx.go("/review/" + id); },
            go: function (i, f) { try { root.history.replaceState(null, "", "#/review/" + id + "/q/" + (i + 1) + (f && f !== "all" ? "?f=" + encodeURIComponent(f) : "")); } catch (e) {} }
          });
        }
        report(r, s, ctx);
      });
    }
  };
  function report(r, s, ctx) {
    var st = S(), res = st.scoreSession(s);
    r.appendChild(pageHead(s.title + ": score report", (s.timed ? "Timed" : "Untimed") + (s.tutor ? ", tutor mode" : "") + " · finished " + ui.fmtDate(s.finished), h("a", { href: "#/progress" }, "Progress")));
    var big = h("div.tbm-scorebig", null,
      h("div.tbm-stat", null, h("span.tbm-stat__v", null, ui.pct(res.correct, res.total)), h("span.tbm-stat__l", null, "correct")),
      h("div.tbm-stat", null, h("span.tbm-stat__v", null, res.correct + " / " + res.total), h("span.tbm-stat__l", null, "questions")),
      h("div.tbm-stat", null, h("span.tbm-stat__v", null, String(res.total - res.answered)), h("span.tbm-stat__l", null, "left blank")));
    r.appendChild(big);
    r.appendChild(h("div.tbm-row", null,
      h("a.tbm-btn.tbm-btn--primary", { href: "#/review/" + s.id + "/q/1" }, "Review all questions"),
      h("a.tbm-btn.tbm-btn--secondary", { href: "#/review/" + s.id + "/q/1?f=incorrect" }, "Review incorrect"),
      h("button.tbm-btn.tbm-btn--secondary", { type: "button", onclick: function () {
        var ids = []; s.sections.forEach(function (x) { ids = ids.concat(x.qids); });
        startRetest(ctx, ids, "Retest: " + s.title, { tutor: false, timed: s.timed });
      } }, "Retest this test"),
      res.total - res.correct ? h("button.tbm-btn.tbm-btn--quiet", { type: "button", onclick: function () {
        startRetest(ctx, res.items.filter(function (x) { return !x.correct; }).map(function (x) { return x.qid; }), "Retest: missed in " + s.title, { tutor: true });
      } }, "Retest only the ones I missed") : null));
    if (s.mode === "cars" && T.cars && T.cars.trainerReport) r.appendChild(T.cars.trainerReport(s, res));
    r.appendChild(scoreNote());
    // by section with time used
    var secRows = Object.keys(res.bySection).map(function (k) { return res.bySection[k]; });
    if (secRows.length) {
      r.appendChild(h("div.tbm-tablewrap", null, h("table.tbm-table", null, h("caption", null, "By section"),
        h("thead", null, h("tr", null, h("th", { scope: "col" }, "Section"), h("th", { scope: "col", class: "tbm-num" }, "Correct"), h("th", { scope: "col", class: "tbm-num" }, "Percent"), h("th", { scope: "col", class: "tbm-num" }, "Time used"), h("th", { scope: "col", class: "tbm-num" }, "Per question"))),
        h("tbody", null, secRows.map(function (x) {
          return h("tr", null, h("th", { scope: "row" }, x.name), h("td.tbm-num", null, x.c + " / " + x.n), h("td.tbm-num", null, ui.pct(x.c, x.n)),
            h("td.tbm-num", null, ui.fmtClock(x.usedMs) + (s.timed && x.timeSec ? " of " + fmtMin(x.timeSec) : "")), h("td.tbm-num", null, x.n ? Math.round(x.usedMs / 1000 / x.n) + " s" : "–"));
        })))));
    }
    var grid = h("div.tbm-grid2");
    if (Object.keys(res.byStep).length > 1 && s.mode !== "full") grid.appendChild(statTable("By section", mapRows(res.byStep, null, st.ORDER).map(function (x) { return [secLabel(x[0]), x[1]]; })));
    grid.appendChild(statTable("By subject", mapRows(res.bySubject, st.SUBJECTS)));
    grid.appendChild(statTable("By skill", mapRows(res.bySkill, st.SKILLS)));
    if (Object.keys(res.byQtype).length) grid.appendChild(statTable("CARS by question type", mapRows(res.byQtype, cap), { col: "Question type" }));
    r.appendChild(grid);
    var trapKeys = Object.keys(res.byTrap).sort(function (a, b) { return res.byTrap[b] - res.byTrap[a]; });
    if (trapKeys.length) {
      r.appendChild(h("div.tbm-card", null, h("h2.tbm-h2", null, "CARS: the traps you fell for"),
        h("ul.tbm-traps", null, trapKeys.map(function (k) { return h("li", null, h("strong", null, (TRAP_LABEL[k] || k) + " × " + res.byTrap[k]), T.cars && T.cars.TIPS[k] ? " " + T.cars.TIPS[k] : ""); }))));
    }
    r.appendChild(h("details.tbm-card.tbm-topics", null, h("summary", null, "By topic (" + Object.keys(res.byTopic).length + ")"), statTable("By topic, weakest first", mapRows(res.byTopic), { col: "Topic" })));
    // question list
    r.appendChild(h("h2.tbm-h2", null, "Questions"));
    r.appendChild(h("ol.tbm-qlist", null, res.items.map(function (it, i) {
      var q = st.getQuestion(it.qid);
      return h("li", null, h("a", { href: "#/review/" + s.id + "/q/" + (i + 1) },
        h("span.tbm-qmark" + (it.correct ? ".is-ok" : ".is-bad"), { "aria-hidden": "true" }, it.correct ? "✓" : it.sel ? "✗" : "–"),
        h("span", null, "Question " + (i + 1) + ": " + (it.correct ? "correct" : it.sel ? "incorrect" : "not answered")),
        h("span.tbm-muted", null, " · " + (q ? q.topic : "") + (it.flag ? " · flagged" : "") + " · " + Math.round(it.ms / 1000) + " s")));
    })));
  }

  /* ---------- progress ---------- */
  V.progress = {
    title: "Progress",
    render: function (r, p, ctx) {
      r.appendChild(pageHead("Progress", "Everything here is saved in this browser only. Export a backup to move it to another device."));
      var main = h("div.tbm-stack");
      r.appendChild(main);
      ctx.loading(main);
      return S().ensure().then(function () {
        if (!ctx.isCurrent()) return;
        ui.clear(main);
        var st = S(), x = st.stats();
        main.appendChild(h("div.tbm-tiles", null,
          tile(String(x.attempts), "answers"), tile(x.attempts ? ui.pct(x.correct, x.attempts) : "–", "correct overall"),
          tile(String(x.unique), "different questions"), tile(String(x.due), "due for review"), tile(String(x.learned), "learned (3 recalls)"),
          tile(String(st.carsStreak()), "day CARS streak")));
        main.appendChild(scoreNote());
        var grid = h("div.tbm-grid2");
        grid.appendChild(statTable("Accuracy by section", mapRows(x.bySection, null, st.ORDER).map(function (y) { return [secLabel(y[0]), y[1]]; })));
        grid.appendChild(statTable("Accuracy by subject", mapRows(x.bySubject, st.SUBJECTS)));
        grid.appendChild(statTable("Accuracy by skill", mapRows(x.bySkill, st.SKILLS)));
        grid.appendChild(paceTable(x));
        main.appendChild(grid);
        if (T.cars && T.cars.trapDashboard) main.appendChild(T.cars.trapDashboard(x));
        main.appendChild(h("details.tbm-card.tbm-topics", null, h("summary", null, "Accuracy by topic, weakest first"), statTable("By topic", mapRows(x.byTopic), { col: "Topic" })));
        main.appendChild(historyCard(ctx));
        main.appendChild(backup(ctx));
      });
    }
  };
  function tile(v, l) { return h("div.tbm-stat", null, h("span.tbm-stat__v", null, v), h("span.tbm-stat__l", null, l)); }
  function paceTable(x) {
    var st = S(), rows = st.ORDER.filter(function (k) { return x.pace[k] && x.pace[k].n; });
    if (!rows.length) return h("div", null, h("h2.tbm-h2", null, "Pacing"), h("p.tbm-muted", null, "Pacing appears after your first test."));
    return h("div.tbm-tablewrap", null, h("table.tbm-table", null, h("caption", null, "Pacing: average time per question"),
      h("thead", null, h("tr", null, h("th", { scope: "col" }, "Section"), h("th", { scope: "col", class: "tbm-num" }, "Average"), h("th", { scope: "col", class: "tbm-num" }, "Real pace"), h("th", { scope: "col" }, "Verdict"))),
      h("tbody", null, rows.map(function (k) {
        var avg = Math.round(x.pace[k].ms / x.pace[k].n / 1000), tgt = Math.round(st.paceSec(k));
        return h("tr", null, h("th", { scope: "row" }, st.SECTIONS[k].abbr), h("td.tbm-num", null, avg + " s"), h("td.tbm-num", null, tgt + " s"),
          h("td", null, avg > tgt * 1.1 ? "Slower than test pace" : avg < tgt * 0.6 ? "Fast: check you read carefully" : "On pace"));
      })),
      x.read && x.read.n ? h("tfoot", null, h("tr", null, h("th", { scope: "row" }, "CARS reading"), h("td.tbm-num", null, ui.fmtClock(x.read.ms / x.read.n)), h("td.tbm-num", null, "3–4 min"), h("td", null, "per passage, trainer"))) : null));
  }
  function historyCard(ctx) {
    var st = S(), list = st.listSessions();
    var box = h("div.tbm-card", null, h("h2.tbm-h2", null, "Test history"));
    if (!list.length) { box.appendChild(h("p.tbm-muted", null, "Your tests will appear here.")); return box; }
    box.appendChild(h("ul.tbm-history", null, list.map(function (x) {
      var done = x.status === "finished";
      return h("li", null,
        h("span", null, h("strong", null, x.title), " · " + ui.fmtDate(x.finished || x.created) + " · " + (done ? ui.pct(x.correct, x.total) + " (" + x.correct + "/" + x.total + ")" : "in progress")),
        h("span.tbm-row", null,
          done ? h("a.tbm-btn.tbm-btn--secondary.tbm-btn--sm", { href: "#/review/" + x.id }, "Review") : h("a.tbm-btn.tbm-btn--primary.tbm-btn--sm", { href: "#/test/" + x.id }, "Resume"),
          done ? h("button.tbm-btn.tbm-btn--secondary.tbm-btn--sm", { type: "button", onclick: function () {
            var s = st.getSession(x.id); if (!s) return; var ids = []; s.sections.forEach(function (y) { ids = ids.concat(y.qids); });
            startRetest(ctx, ids, "Retest: " + x.title, { tutor: false, timed: x.timed });
          } }, "Retest") : null,
          h("button.tbm-btn.tbm-btn--quiet.tbm-btn--sm", { type: "button", "aria-label": "Delete " + x.title, onclick: function () {
            ui.confirm("Delete this test?", "It is removed from your history. Your answer record and spaced review are kept.", "Delete", { danger: true }).then(function (y) { if (y) { st.deleteSession(x.id); ctx.go("/progress"); } });
          } }, "Delete")));
    })));
    return box;
  }
  function backup(ctx) {
    var st = S();
    var file = h("input", { type: "file", accept: "application/json,.json", id: "tbm-import", class: "tbm-vh" });
    file.addEventListener("change", function () {
      var f = file.files && file.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        ui.confirm("Import this backup?", "It replaces the progress saved in this browser.", "Import", { danger: true }).then(function (y) {
          if (!y) return;
          var res = st.importAll(String(rd.result || ""));
          if (res.ok) { ui.toast("Backup imported."); ctx.go("/progress"); } else ui.toast(res.error, { kind: "error" });
        });
      };
      rd.readAsText(f);
    });
    return h("div.tbm-card", null, h("h2.tbm-h2", null, "Backup and reset"),
      h("p", null, "No account: your progress lives in this browser. Export it to a file to keep a copy or to move it to another device or browser."),
      h("div.tbm-row", null,
        h("button.tbm-btn.tbm-btn--secondary", { type: "button", id: "tbm-export", onclick: function () {
          var doc = st.exportAll();
          ui.download("mcat-practice-progress-" + st.dateStr() + ".json", JSON.stringify(doc));
          ui.toast("Progress exported.");
        } }, "Export progress (JSON)"),
        h("label.tbm-btn.tbm-btn--secondary", { for: "tbm-import" }, "Import progress"), file,
        h("button.tbm-btn.tbm-btn--danger", { type: "button", onclick: function () {
          ui.confirm("Reset all progress?", "This deletes every test, answer, flag, card and streak saved by MCAT Practice in this browser. Export first if you might want it back.", "Reset everything", { danger: true })
            .then(function (y) { if (y) { st.resetAll(); ui.toast("Progress reset."); ctx.go("/"); } });
        } }, "Reset progress")));
  }

  /* ---------- about ---------- */
  V.about = {
    title: "About MCAT Practice",
    render: function (r) {
      r.appendChild(pageHead("About MCAT Practice", "A free practice tool from TebScribe. No login, no ads, nothing to install."));
      r.appendChild(h("div.tbm-card.tbm-prose", null,
        h("h2.tbm-h2", null, "What it is"),
        h("p", null, "Original practice passages and questions for the four sections of the MCAT, in a test screen modeled on the real exam's layout and timing, plus study tools: tutor mode with full explanations, a CARS reading trainer, high-yield cards with memory aids, and spaced review of what you missed."),
        h("h2.tbm-h2", null, "How the questions were made"),
        h("p", null, "Original questions and passages drafted with AI assistance, checked by a second reviewer; not yet reviewed by a content expert. Report anything that looks wrong: every question has a \"Report a problem with this question\" link in its explanation."),
        h("h2.tbm-h2", null, "Scores"),
        h("p", null, "The real MCAT reports 118–132 for each section and 472–528 in total. This app does not show a scaled score, because practice questions that have not been calibrated against real test takers cannot predict one honestly. For a score estimate, take the AAMC's free practice exams: ", h("a", { href: AAMC_URL, rel: "noopener" }, "Prepare for the MCAT exam (AAMC)"), "."),
        h("h2.tbm-h2", null, "Privacy"),
        h("p", null, "Your answers, highlights, notes and progress are saved in this browser only (localStorage). There is no account and no sign-up. Only if you accept analytics on the site's cookie banner, the app sends anonymous usage counts (which screens are opened, tests started and finished with a rounded percent, sections ended, cards reviewed) to Google Analytics: never your answers, your written text or anything that identifies you. You can export or delete your progress at any time on the Progress page."),
        h("h2.tbm-h2", null, "Contact"),
        h("p", null, "Questions, corrections and ideas: ", h("a", { href: "mailto:support@tebscribe.com?subject=MCAT%20practice%20feedback" }, "support@tebscribe.com"), "."),
        h("h2.tbm-h2", null, "Trademark"),
        h("p", null, "MCAT® is a registered trademark of the Association of American Medical Colleges, which is not affiliated with and does not sponsor or endorse this site.")));
    }
  };

  V.notfound = { title: "Not found", render: function (r) { r.appendChild(pageHead("Page not found", "That address does not match a screen in this app.")); r.appendChild(h("a.tbm-btn.tbm-btn--primary", { href: "#/" }, "Go to the home screen")); } };
})(window);
