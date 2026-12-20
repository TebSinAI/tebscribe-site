/* exam.js — the test screen and the question review screen for /mcat/ (TBM.exam).
 * A plain, light, high-contrast testing interface modeled on the layout of the computer-based MCAT (generic look, no
 * official artwork): a dark-blue title bar (section, timer, "Question N of M"), a light-blue tool bar (Highlight,
 * Strikethrough, Periodic Table in science sections, Flag for Review) and a light-blue bottom bar (Previous,
 * Navigation, Next; Review All / Incomplete / Flagged and End Section on the Section Review screen).
 *
 *   TBM.exam.run(host, sessionId, { onExit(), onFinish(sid) }) -> cleanup
 *   TBM.exam.review(host, session, { index, filter, onBack(), go(index, filter) }) -> cleanup
 *   TBM.exam.marks  pure helpers for highlight / strikethrough ranges (exported for the tests through node too)
 *
 * Session phases: intro (section start) -> [reading -> (main-idea gate) in the CARS trainer] -> questions <-> review
 *   (Section Review) -> end section -> break (full-length exam only) -> intro of the next section ... -> done.
 * Every change is written to the session in localStorage (TBM.store.saveSession) at once, and the clock every 5 s
 * and when the page is hidden, so a reload resumes where the learner was with the time that was left.
 * Highlights and strikethroughs are character ranges per text block (data-block): "p:<pid>:<i>" passage paragraph,
 * "s:<qid>" stem, "l:<qid>" question, "c:<qid>:<A-D>" answer choice text.
 */
(function (root) {
  "use strict";
  var T = root.TBM, ui = T.ui, h = ui.h, doc = root.document;
  function store() { return T.store; }

  /* ───────────── marks (pure) ───────────── */
  function normType(list, t) {
    var xs = list.filter(function (r) { return r.t === t && r.e > r.s; }).sort(function (a, b) { return a.s - b.s; }), out = [];
    xs.forEach(function (r) { var l = out[out.length - 1]; if (l && r.s <= l.e) l.e = Math.max(l.e, r.e); else out.push({ s: r.s, e: r.e, t: t }); });
    return out;
  }
  function addRange(list, s, e, t) { list = (list || []).slice(); list.push({ s: s, e: e, t: t }); return normType(list, t).concat(list.filter(function (r) { return r.t !== t; })); }
  function subRange(list, s, e, t) {
    var out = [];
    (list || []).forEach(function (r) {
      if (r.t !== t || r.e <= s || r.s >= e) { out.push(r); return; }
      if (r.s < s) out.push({ s: r.s, e: s, t: t });
      if (r.e > e) out.push({ s: e, e: r.e, t: t });
    });
    return out;
  }
  function covered(list, s, e, t) {
    var xs = normType(list || [], t);
    return xs.some(function (r) { return r.s <= s && r.e >= e; });
  }
  function segments(len, ranges) {
    var cuts = [0, len];
    (ranges || []).forEach(function (r) { cuts.push(Math.max(0, Math.min(len, r.s)), Math.max(0, Math.min(len, r.e))); });
    cuts = cuts.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
    var out = [];
    for (var i = 0; i < cuts.length - 1; i++) {
      var a = cuts[i], b = cuts[i + 1]; if (b <= a) continue;
      var hl = null, st = null;
      (ranges || []).forEach(function (r) { if (r.s <= a && r.e >= b) { if (r.t === "h") hl = r; else if (r.t === "s") st = r; } });
      out.push({ s: a, e: b, h: hl, x: st });
    }
    return out;
  }
  var marks = { addRange: addRange, subRange: subRange, covered: covered, segments: segments, normType: normType };

  /* ───────────── text blocks ───────────── */
  function drawBlock(el, text, ranges) {
    ui.clear(el);
    text = String(text || "");
    segments(text.length, ranges).forEach(function (g) {
      var t = text.slice(g.s, g.e);
      if (!g.h && !g.x) { el.appendChild(ui.rich(t)); return; }
      var sp = h("span.tbx-mk", null, ui.rich(t));
      if (g.h) { sp.classList.add("is-h"); sp.dataset.h = g.h.s + "-" + g.h.e; }
      if (g.x) { sp.classList.add("is-x"); sp.dataset.x = g.x.s + "-" + g.x.e; }
      el.appendChild(sp);
    });
    return el;
  }
  function block(tag, key, text, marksMap) {
    var el = h(tag, { dataset: { block: key } });
    el._text = String(text || "");
    drawBlock(el, el._text, marksMap && marksMap[key]);
    return el;
  }
  function offsetIn(b, node, off) { var r = doc.createRange(); r.setStart(b, 0); r.setEnd(node, off); return r.toString().length; }
  function selectionParts(scope) {
    var sel = root.getSelection && root.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return [];
    var r = sel.getRangeAt(0), out = [];
    Array.prototype.forEach.call(scope.querySelectorAll("[data-block]"), function (b) {
      try {
        if (!r.intersectsNode(b)) return;
        var len = (b._text || b.textContent).length, s = 0, e = len;
        if (b.contains(r.startContainer)) s = offsetIn(b, r.startContainer, r.startOffset);
        if (b.contains(r.endContainer)) e = offsetIn(b, r.endContainer, r.endOffset);
        s = Math.max(0, Math.min(len, s)); e = Math.max(0, Math.min(len, e));
        if (e > s) out.push({ key: b.dataset.block, s: s, e: e, el: b });
      } catch (x) {}
    });
    return out;
  }

  /* ───────────── shared renderers ───────────── */
  function table(t, cls) {
    if (!t || !Array.isArray(t.headers)) return null;
    return h("figure.tbx-fig" + (cls ? "." + cls : ""), null,
      t.caption ? h("figcaption", null, ui.rich(t.caption)) : null,
      h("div.tbx-tablewrap", { tabindex: "0", role: "group", "aria-label": t.caption || "Table" },
        h("table.tbx-table", null,
          h("thead", null, h("tr", null, t.headers.map(function (x) { return h("th", { scope: "col" }, ui.rich(x)); }))),
          h("tbody", null, (t.rows || []).map(function (r) { return h("tr", null, r.map(function (c, i) { return i === 0 ? h("th", { scope: "row" }, ui.rich(c)) : h("td", null, ui.rich(c)); })); })))));
  }
  function passageEl(p, label, marksMap, o) {
    o = o || {};
    var paras = p.paragraphs.map(function (t, i) {
      var b = block("p.tbx-para", "p:" + p.id + ":" + i, t, marksMap);
      b.dataset.para = String(i + 1);
      if (o.evidence && o.evidence.indexOf(i + 1) > -1) b.classList.add("is-evidence");
      if (o.map && p.map && p.map.paragraphs && p.map.paragraphs[i]) {
        return h("div.tbx-mapped", null, b, h("aside.tbx-mapnote", { "aria-label": "Passage map, paragraph " + (i + 1) }, p.map.paragraphs[i]));
      }
      return b;
    });
    return h("div.tbx-passage", null,
      h("h2.tbx-passage__label", null, label),
      paras,
      fig(p.figure, 1), fig(p.figure2, 2));
    function fig(t, n) {
      var f = table(t, o.evTables && o.evTables.indexOf(n) > -1 ? "is-evidence" : null);
      if (f) f.dataset.fig = String(n);
      return f;
    }
  }
  // Tables a question points to ("Table 1", "Tables 1 and 2"), so they can be marked as evidence too.
  function tablesCited(q) {
    var t = String((q && q.stem) || "") + " " + String((q && q.lead) || ""), out = [];
    if (/\bTables? (?:1\b|\d and 1\b)|\bTables 1 and/.test(t)) out.push(1);
    if (/\bTables? (?:2\b|1 and 2\b)/.test(t)) out.push(2);
    return out;
  }
  function trapName(t) { return (T.vx && T.vx.TRAP_LABEL && T.vx.TRAP_LABEL[t]) || t; }
  function sectionMeta(sec) { return store().SECTIONS[sec] || null; }

  function explanationEl(q, sel, o) {
    o = o || {};
    var ex = q.explanation || {}, cars = q.step === "cars";
    var wrong = q.choices.filter(function (c) { return c.id !== q.answer; });
    var mn = ex.mnemonic;
    var mnBody = null;
    if (mn) {
      mnBody = h("div.tbx-mn", null,
        h("p.tbx-mn__label", null, (mn.type === "acronym" ? "Memory aid (acronym)" : "Memory aid") + (mn.source === "classic" ? " · classic" : "")),
        h("p.tbx-mn__text", null, ui.rich(mn.text)),
        Array.isArray(mn.meaning) ? h("ul.tbx-mn__list", null, mn.meaning.map(function (m) { return h("li", null, h("strong", null, m.charAt(0)), ui.rich(m.slice(1))); })) : h("p", null, ui.rich(mn.meaning)),
        mn.note ? h("p.tbx-mn__note", null, ui.rich(mn.note)) : null);
    }
    return h("section.tbx-exp", { "aria-label": "Explanation" },
      h("h3.tbx-exp__h", null, "Explanation"),
      h("p.tbx-exp__result" + (sel === q.answer ? ".is-ok" : ".is-bad"), null,
        sel == null ? "Not answered. " : sel === q.answer ? "Correct. " : "Incorrect: you chose " + sel + ". ",
        "The answer is " + q.answer + ": ", ui.rich(((q.choices.filter(function (c) { return c.id === q.answer; })[0] || {}).text || "").replace(/[.?!]$/, "")), "."),
      cars && ex.qtype ? h("p.tbx-exp__meta", null, h("span.tbx-chip", null, "Question type: " + ex.qtype.charAt(0).toUpperCase() + ex.qtype.slice(1))) : null,
      ex.summary ? h("p.tbx-exp__sum", null, h("strong", null, "What this tests: "), ui.rich(ex.summary.replace(/^Tests\s+/, ""))) : null,
      h("p", null, h("strong", null, "Why " + q.answer + " is right: "), ui.rich(ex.correct || "")),
      wrong.length ? h("div", null, h("p", null, h("strong", null, "Why the other choices are wrong")),
        h("ul.tbx-exp__wrong", null, wrong.map(function (c) {
          var trap = cars && ex.traps && ex.traps[c.id];
          return h("li", null, h("strong", null, c.id + ". "), ui.rich((ex.distractors && ex.distractors[c.id]) || ""),
            trap ? h("span.tbx-chip.tbx-chip--trap", null, "Trap: " + trapName(trap)) : null);
        }))) : null,
      ex.pearl ? h("p.tbx-pearl", null, h("strong", null, "Take-home point: "), ui.rich(ex.pearl)) : null,
      Array.isArray(ex.highYield) && ex.highYield.length ? h("div", null, h("p", null, h("strong", null, cars ? "Reading-strategy points" : "High-yield facts")), h("ul", null, ex.highYield.map(function (x) { return h("li", null, ui.rich(x)); }))) : null,
      mnBody,
      Array.isArray(q.ref) && q.ref.length && q.passageId ? h("p.tbx-exp__meta", null, "Evidence: paragraph" + (q.ref.length > 1 ? "s " : " ") + q.ref.join(", ") + " (marked in the passage).") : null,
      Array.isArray(q.refs) && q.refs.length ? h("p.tbx-exp__meta", null, h("strong", null, "Review: "), ui.rich(q.refs.join("; "))) : null,
      o.ms != null ? h("p.tbx-exp__meta", null, "Time on this question: " + ui.fmtDur(o.ms)) : null,
      T.report ? h("p", null, T.report.link(q, "tbx-link")) : null,
      h("p.tbx-exp__draft", null, "Original question drafted with AI assistance and checked by a second reviewer; not yet reviewed by a content expert."));
  }

  function setupNumbering(sec) {
    var info = {}, pos = 0, pno = 0;
    sec.units.forEach(function (u, ui2) {
      if (u.pid) {
        pno++;
        var first = pos + 1, last = pos + u.qids.length;
        u.qids.forEach(function (id) { pos++; info[id] = { pos: pos, pid: u.pid, pno: pno, first: first, last: last, unit: ui2 }; });
      } else { pos++; info[u.qid] = { pos: pos, pid: null, unit: ui2 }; }
    });
    return info;
  }

  var SHORTCUTS = [
    ["Alt+N", "Next"], ["Alt+P", "Previous"], ["Alt+F", "Flag for Review"], ["Alt+V", "Navigation"], ["Alt+H", "Highlight"],
    ["Alt+S", "Strikethrough"], ["Alt+T", "Periodic Table (science sections)"], ["Alt+R", "Review All (Section Review screen)"],
    ["Alt+E", "End Section (Section Review screen)"], ["A–D or 1–4", "Choose an answer"]
  ];
  function shortcutsTable() {
    return h("div.tbx-keys", null,
      h("p.tbx-small", null, "Optional keyboard shortcuts (widely reported by test takers; you can do everything with the mouse):"),
      h("table.tbx-table.tbx-table--keys", null, h("tbody", null, SHORTCUTS.map(function (k) { return h("tr", null, h("th", { scope: "row" }, h("kbd", null, k[0])), h("td", null, k[1])); }))));
  }

  // While the full-screen test or review is open, the page behind it is inert (not focusable, hidden from screen readers).
  // The site's cookie banner (#tb-consent) stays usable so it can be answered during a test; toasts and dialogs too.
  function inertBehind(frame) {
    var done = [];
    Array.prototype.forEach.call(doc.body.children, function (el) {
      if (el === frame || el.id === "tb-consent" || el.classList.contains("tbm-toasts") || el.classList.contains("tbm-backdrop") || el.classList.contains("tbm-dialog") || el.tagName === "SCRIPT" || el.hasAttribute("inert")) return;
      el.setAttribute("inert", ""); done.push(el);
    });
    var stopGap = consentGap(frame);
    return function () { stopGap(); done.forEach(function (el) { el.removeAttribute("inert"); }); };
  }
  // While the cookie banner is showing, the test frame ends above it, so the bottom bar is never covered.
  function consentGap(frame) {
    function upd() {
      var el = doc.getElementById("tb-consent"), gap = 0;
      if (el && el.isConnected) {
        var cs = root.getComputedStyle(el), r = el.getBoundingClientRect();
        if (cs.display !== "none" && cs.visibility !== "hidden" && r.height > 0 && r.top < root.innerHeight) gap = Math.max(0, Math.ceil(root.innerHeight - r.top) + 8);
      }
      var v = gap ? gap + "px" : "";
      if (frame.style.bottom !== v) { frame.style.bottom = v; frame.style.height = gap ? "auto" : ""; }
      ui.setBottomGap(gap);
    }
    upd();
    var iv = setInterval(upd, 400);
    return function () { clearInterval(iv); frame.style.bottom = ""; frame.style.height = ""; ui.setBottomGap(0); };
  }

  // Narrow screens (<= 800px) stack the passage above the question and the whole test body scrolls. A sticky pair of
  // links jumps between the two, and moving to another question scrolls to it (or to the top of a new passage).
  function jumpBar(body) {
    function to(sel) {
      var el = body.querySelector(sel); if (!el) return;
      body.scrollTop = Math.max(0, el.offsetTop - (jb.offsetHeight || 0));
      var f = el.querySelector(".tbx-pane"); if (f) try { f.focus({ preventScroll: true }); } catch (e) {}
    }
    var jb = h("div.tbx-jump", { role: "navigation", "aria-label": "Jump" },
      h("button.tbx-jump__b", { type: "button", onclick: function () { to(".tbx-col--passage"); } }, "↑ Passage"),
      h("button.tbx-jump__b", { type: "button", onclick: function () { to(".tbx-col--q"); } }, "↓ Question"));
    return jb;
  }
  function narrowScroll(body, newPassage) {
    if (!ui.isNarrow()) return;
    var q = body.querySelector(".tbx-col--q"), jb = body.querySelector(".tbx-jump");
    if (newPassage || !q || !body.querySelector(".tbx-col--passage")) { body.scrollTop = 0; return; }
    body.scrollTop = Math.max(0, q.offsetTop - (jb ? jb.offsetHeight : 0));
  }

  /* ───────────── the test ───────────── */
  function run(host, sid, opts) {
    opts = opts || {};
    var S = store(), s = S.getSession(sid);
    if (!s) { host.appendChild(h("p", null, "This test was not found.")); return function () {}; }
    var cur, info, qid = null, timerId = null, lastT = 0, lastWall = 0, lastSave = 0, alive = true;
    var dlgs = [], lastPid = null, keepScroll = false, reviewShownAt = 0;
    // Dialogs opened by the test (Navigation, End Section, periodic table) are closed when the section ends on its own,
    // so a click on them can never act on the next section.
    function trackDlg(d) { if (d) dlgs.push(d); return d; }
    function closeDialogs() { var l = dlgs; dlgs = []; l.forEach(function (d) { try { d.close(null); } catch (e) {} }); if (T.ptable && T.ptable.close) T.ptable.close(); }
    var pickedMark = null, snapParts = null, passageOpen = true, budgetWarned = false, warned = {};

    var titleSec = h("div.tbx-title__sec");
    var timerBtn = h("button.tbx-timer", { type: "button", "aria-live": "off" });
    var counter = h("span.tbx-count");
    var titleBar = h("div.tbx-title", null, titleSec, h("div.tbx-title__right", null, timerBtn, counter));
    var tools = h("div.tbx-tools", { role: "toolbar", "aria-label": "Test tools" });
    var body = h("div.tbx-body");
    var bar = h("div.tbx-bar", { role: "toolbar", "aria-label": "Test navigation" });
    var live = h("div.tbm-vh", { role: "status", "aria-live": "polite" });
    var frame = h("div.tbx", { role: "region", "aria-label": "Practice test" }, titleBar, tools, body, bar, live);
    host.appendChild(frame);
    doc.documentElement.classList.add("tbx-on");
    var unInert = inertBehind(frame);

    function say(m) { live.textContent = ""; setTimeout(function () { live.textContent = m; }, 20); }
    function save() { s.savedAt = Date.now(); S.saveSession(s); lastSave = performance.now(); }
    function ans(id) { return (s.answers[id] = s.answers[id] || {}); }
    function section() { return s.sections[s.secIndex]; }
    function isTrainer() { return s.mode === "cars"; }
    function curQ() { return qid ? S.getQuestion(qid) : null; }
    function isSciQ(q) { return q && q.step !== "cars"; }
    function btn(label, fn, o) {
      o = o || {};
      var b = h("button.tbx-btn", { class: o.cls || null, type: "button", title: o.title || null, "aria-label": o.parts ? label : null, "aria-keyshortcuts": o.keys || null, "aria-pressed": o.pressed == null ? null : String(!!o.pressed) }, h("span", null, o.parts || (o.u != null ? underline(label, o.u) : label)));
      // keep the text selection when a tool is pressed (mouse and touch)
      b.addEventListener("pointerdown", function (e) { if (o.keepSel) { snapParts = selectionParts(body); e.preventDefault(); } });
      b.addEventListener("mousedown", function (e) { if (o.keepSel) e.preventDefault(); });
      b.addEventListener("click", function (e) { fn(e); if (o.keepSel) snapParts = null; });
      return b;
    }
    function underline(label, i) { return [label.slice(0, i), h("u", null, label.charAt(i)), label.slice(i + 1)]; }
    // phones show short tool labels ("Table", "Flag"); the long part is hidden by CSS, the button keeps the full name
    function flagParts(on) { return [h("u", null, "F"), on ? "lagged" : "lag", h("span.tbx-long", null, " for Review")]; }

    function enterSection() {
      cur = section();
      info = setupNumbering(cur);
      if (cur.status === "pending") cur.status = "active";
    }
    enterSection();

    /* ----- clock ----- */
    function clockText() {
      if (s.phase === "break") return "Break Time Remaining: " + ui.fmtClock(s.breakMs);
      if (isTrainer()) {
        var tr = s.trainer || {};
        if (s.phase === "reading" && tr.doneReading) return "Reading " + ui.fmtClock(tr.readMs || 0) + " · Main idea " + ui.fmtClock(tr.gateMs || 0);
        return s.phase === "reading" ? "Reading time: " + ui.fmtClock(tr.readMs || 0) : "Reading " + ui.fmtClock(tr.readMs || 0) + " · Answering " + ui.fmtClock(tr.answerMs || 0);
      }
      if (s.timed) return "Time Remaining: " + ui.fmtClock(cur.remainingMs);
      return "Time Used: " + ui.fmtClock(cur.elapsedMs || 0);
    }
    function drawClock() {
      var hidden = !!s.hideTimer;
      timerBtn.textContent = hidden ? "Show time" : clockText();
      timerBtn.setAttribute("aria-label", hidden ? "Time hidden. Show the clock." : clockText() + ". Hide the clock.");
      timerBtn.classList.toggle("is-low", !!(s.timed && !isTrainer() && s.phase !== "break" && cur.remainingMs < 5 * 60000));
      var showClock = s.phase === "questions" || s.phase === "review" || s.phase === "break" || s.phase === "reading" || (isTrainer() && s.phase !== "intro");
      timerBtn.hidden = !showClock;
    }
    timerBtn.addEventListener("click", function () { s.hideTimer = !s.hideTimer; drawClock(); save(); });
    // Elapsed time comes from the clock, not from counting ticks: browsers slow timers down in background tabs and stop
    // them during sleep, and that time must still count. (Save and exit stops the clock; startClock starts it afresh.)
    function tick() {
      if (!alive) return;
      var t = performance.now(), w = Date.now();
      var dWall = w - lastWall;
      if (!(dWall >= 0) || dWall > 864e5) dWall = 0; // clock set back, or a jump of more than a day
      var dt = Math.max(0, t - lastT, dWall); lastT = t; lastWall = w;
      if (s.phase === "questions" || s.phase === "review") {
        cur.elapsedMs = (cur.elapsedMs || 0) + dt;
        if (s.phase === "questions" && qid) ans(qid).ms = (ans(qid).ms || 0) + dt;
        if (isTrainer() && s.phase === "questions") { s.trainer.answerMs = (s.trainer.answerMs || 0) + dt; }
        if (s.timed && !isTrainer()) {
          cur.remainingMs -= dt;
          if (cur.remainingMs <= 0) { cur.remainingMs = 0; timeUp(); return; }
          var m = Math.ceil(cur.remainingMs / 60000);
          if ((m === 5 || m === 1) && !warned[cur.sec + m] && cur.remainingMs > (m - 1) * 60000 + 55000) { warned[cur.sec + m] = 1; say(m + (m === 1 ? " minute" : " minutes") + " remaining in this section."); }
        }
      } else if (s.phase === "reading") {
        // writing the main idea is not reading time
        if (s.trainer.doneReading) s.trainer.gateMs = (s.trainer.gateMs || 0) + dt;
        else s.trainer.readMs = (s.trainer.readMs || 0) + dt;
      } else if (s.phase === "break") {
        s.breakMs -= dt;
        if (s.breakMs <= 0) { s.breakMs = 0; s.phase = "intro"; save(); say("The break is over."); draw(); return; }
      }
      drawClock();
      if (t - lastSave > 5000) save();
    }
    function startClock() { lastT = performance.now(); lastWall = Date.now(); lastSave = lastT; timerId = setInterval(tick, 250); }
    function timeUp() {
      closeDialogs();
      save();
      T.track && T.track("mcat_section_end", { section: cur.sec, reason: "time" });
      var next = S.endSection(s, "time");
      save();
      ui.toast("Time is up. The section has ended.", { timeout: 6000 });
      say("Time is up. The section has ended.");
      afterEnd(next);
    }

    /* ----- drawing ----- */
    function draw() {
      if (!alive) return;
      snapParts = null; pickedMark = null;
      ui.clear(tools); ui.clear(body); ui.clear(bar);
      frame.dataset.phase = s.phase;
      if (s.phase !== "questions" && s.phase !== "reading") qid = null;
      titleSec.textContent = isTrainer() ? "CARS Trainer" + (s.opts && s.opts.daily ? ": daily passage" : "") : s.phase === "break" ? "Break" : (cur.name || "Practice");
      titleSec.title = titleSec.textContent;
      counter.textContent = "";
      if (s.phase === "intro") drawIntro();
      else if (s.phase === "reading") drawQuestion(true);
      else if (s.phase === "questions") drawQuestion(false);
      else if (s.phase === "review") drawReview();
      else if (s.phase === "break") drawBreak();
      else if (s.phase === "done") finish();
      drawClock();
    }

    function exitBtn() {
      return btn("Save and exit", function () { save(); if (opts.onExit) opts.onExit(); }, { cls: "tbx-btn--quiet", title: "Leave the test; it is saved and you can resume from the home screen. The clock pauses while you are away." });
    }

    function drawIntro() {
      var meta = sectionMeta(cur.sec), n = cur.qids.length, many = s.sections.length > 1;
      var mins = Math.round(cur.timeSec / 60);
      var head = h("h1.tbx-h1", { tabindex: "-1" }, many ? "Section " + (s.secIndex + 1) + " of " + s.sections.length + ": " + cur.name : cur.name);
      var lines = [
        h("p", null, n + " question" + (n === 1 ? "" : "s") + (s.timed ? ", " + mins + " minutes." : ", untimed." ) + (cur.sec === "cars" ? " Every question is based on a passage." : "")),
        cur.shortened ? h("p.tbx-note", null, "Shortened form: " + n + " questions. The question bank does not have enough passages yet for a full-length section, so the time is scaled at the real pace (about " + (cur.sec === "cars" ? "1.7" : "1.6") + " minutes per question).") : null,
        s.tutor ? h("p", null, "Tutor mode: after you submit each answer, the correct answer and the full explanation appear.") : null,
        h("p", null, "The passage is on the left and the question on the right. Use Highlight and Strikethrough on selected text, Flag for Review to mark a question, and Navigation to jump to any question." +
          (sectionMeta(cur.sec) && sectionMeta(cur.sec).sci ? " A periodic table is available; there is no calculator." : "")),
        h("p", null, "When you finish the last question you will see the Section Review screen, where you can review all, incomplete or flagged questions before you end the section." +
          (s.mode === "full" ? " Once a section ends you cannot go back to it." : "")),
        s.timed ? h("p", null, "If the clock reaches 0:00, the section ends on its own.") : null,
        many && s.mode === "full" && s.secIndex === 0 ? h("p", null, "Optional breaks: 10 minutes after Chem/Phys, 30 minutes after CARS, 10 minutes after Bio/Biochem. Unused break time does not carry over.") : null,
        h("p.tbx-small", null, "In this practice app the clock pauses if you leave with Save and exit; on test day it does not."),
        shortcutsTable()
      ];
      body.appendChild(h("div.tbx-intro", null, head, lines));
      bar.appendChild(exitBtn());
      bar.appendChild(h("span.tbx-bar__fill"));
      bar.appendChild(btn("Start Section", startSection, { cls: "tbx-btn--go", keys: "Alt+N", u: 0 }));
      setTimeout(function () { try { head.focus({ preventScroll: true }); } catch (e) {} }, 0);
    }
    function startSection() {
      if (isTrainer() && !(s.trainer && s.trainer.unlocked)) s.phase = "reading";
      else s.phase = "questions";
      s.pos = s.pos || 0;
      save(); draw();
    }

    function drawBreak() {
      var next = s.sections[s.secIndex];
      var head = h("h1.tbx-h1", { tabindex: "-1" }, "Optional break");
      body.appendChild(h("div.tbx-intro", null, head,
        h("p", null, "You may take a break now. The next section is " + next.name + "."),
        h("p.tbx-big", null, ui.fmtClock(s.breakMs) + " remaining"),
        h("p", null, "Choose End Break to continue now; unused break time does not carry over. When the break time runs out, the next section's start screen opens.")));
      bar.appendChild(exitBtn());
      bar.appendChild(h("span.tbx-bar__fill"));
      bar.appendChild(btn("End Break", function () { s.phase = "intro"; save(); draw(); }, { cls: "tbx-btn--go" }));
      setTimeout(function () { try { head.focus({ preventScroll: true }); } catch (e) {} }, 0);
      var big = body.querySelector(".tbx-big");
      var iv = setInterval(function () { if (!big.isConnected || s.phase !== "break") { clearInterval(iv); return; } big.textContent = ui.fmtClock(s.breakMs) + " remaining"; }, 500);
    }

    /* ----- question screen ----- */
    function reviewList() { return s.review && Array.isArray(s.review.list) ? s.review.list : null; }
    function drawQuestion(reading) {
      if (s.pos >= cur.qids.length) s.pos = cur.qids.length - 1;
      if (s.pos < 0) s.pos = 0;
      qid = cur.qids[s.pos];
      var q = S.getQuestion(qid), a = ans(qid), inf = info[qid];
      a.seen = 1;
      counter.textContent = reading ? "" : "Question " + (s.pos + 1) + " of " + cur.qids.length;
      // tools
      if (!reading || true) {
        tools.appendChild(btn("Highlight", function () { applyMark("h"); }, { keepSel: true, keys: "Alt+H", u: 0, cls: "tbx-tool tbx-tool--hl" }));
        tools.appendChild(btn("Strikethrough", function () { applyMark("s"); }, { keepSel: true, keys: "Alt+S", u: 0, cls: "tbx-tool tbx-tool--st" }));
        if (isSciQ(q)) tools.appendChild(btn("Periodic Table", function () { T.ptable.open(); }, { keys: "Alt+T", parts: [h("span.tbx-long", null, "Periodic "), h("u", null, "T"), "able"], cls: "tbx-tool" }));
        tools.appendChild(h("span.tbx-bar__fill"));
        if (!reading) tools.appendChild(btn(a.flag ? "Flagged for Review" : "Flag for Review", toggleFlag, { keys: "Alt+F", parts: flagParts(a.flag), pressed: !!a.flag, cls: "tbx-tool tbx-flag" + (a.flag ? " is-on" : "") }));
      }
      var p = inf.pid ? S.getPassage(inf.pid) : null;
      var split = !!p;
      var wrap = h("div." + (split ? "tbx-split" : "tbx-full"));
      if (p && !reading) wrap.appendChild(jumpBar(body));
      if (p) {
        var label = reading ? "Passage" : "Passage " + inf.pno + " (Question" + (inf.last > inf.first ? "s " : " ") + inf.first + (inf.last > inf.first ? "–" + inf.last : "") + ")";
        var pane = h("section.tbx-pane.tbx-pane--passage", { id: "tbx-passage-pane", tabindex: "0", "aria-label": "Passage" }, passageEl(p, label, s.marks));
        if (reading) pane.insertBefore(h("p.tbx-narrowhint", null, s.trainer && s.trainer.doneReading ? "Main idea and tone: below the passage." : "Read the passage, then choose I've finished reading below it."), pane.firstChild);
        var toggle = h("button.tbx-ptoggle", { type: "button", "aria-expanded": String(passageOpen), "aria-controls": "tbx-passage-pane" }, passageOpen ? "Hide passage" : "Show passage");
        toggle.addEventListener("click", function () { passageOpen = !passageOpen; pane.hidden = !passageOpen; toggle.textContent = passageOpen ? "Hide passage" : "Show passage"; toggle.setAttribute("aria-expanded", String(passageOpen)); });
        if (!passageOpen && ui.isNarrow()) pane.hidden = true;
        wrap.appendChild(h("div.tbx-col.tbx-col--passage", null, toggle, pane));
      }
      var qpane = h("section.tbx-pane.tbx-pane--q", { tabindex: "-1", "aria-label": reading ? "Reading" : "Question " + (s.pos + 1) });
      if (reading) qpane.appendChild(readingPanel(p));
      else qpane.appendChild(questionEl(q, a));
      wrap.appendChild(h("div.tbx-col.tbx-col--q", null, qpane));
      body.appendChild(wrap);
      // bottom bar
      bar.appendChild(exitBtn());
      bar.appendChild(h("span.tbx-bar__fill"));
      if (!reading) {
        if (reviewList()) bar.appendChild(btn("Review Screen", gotoReview, { cls: "tbx-btn--rs" }));
        var pb = btn("Previous", prev, { keys: "Alt+P", u: 0, cls: "tbx-btn--nav" });
        pb.disabled = prevPos() == null;
        bar.appendChild(pb);
        bar.appendChild(btn("Navigation", openNav, { keys: "Alt+V", u: 2, cls: "tbx-btn--nav" }));
        bar.appendChild(btn("Next", next, { keys: "Alt+N", u: 0, cls: "tbx-btn--nav" }));
      }
      // the main-idea box takes the focus itself (readingPanel)
      if (!(reading && s.trainer && s.trainer.doneReading)) setTimeout(function () { try { qpane.focus({ preventScroll: true }); } catch (e) {} }, 0);
      if (!keepScroll && !(reading && s.trainer && s.trainer.doneReading)) narrowScroll(body, reading || inf.pid !== lastPid || !inf.pid);
      lastPid = inf.pid || null;
      if (!reading && s.tutor && a.locked && q.ref && p) showEvidence(q.ref, tablesCited(q));
    }

    function questionEl(q, a) {
      var out = h("div.tbx-q");
      var inf = info[q.id];
      if (!inf.pid) out.appendChild(h("p.tbx-discrete", null, "This question is not based on a descriptive passage."));
      if (q.stem) out.appendChild(block("p.tbx-stem", "s:" + q.id, q.stem, s.marks));
      if (q.table) out.appendChild(table(q.table));
      var leadEl = block("p.tbx-lead", "l:" + q.id, q.lead, s.marks);
      leadEl.id = "tbx-lead-" + q.id;
      out.appendChild(leadEl);
      var hideChoices = s.opts && s.opts.predict && !a.shown && !a.locked;
      if (hideChoices) {
        out.appendChild(h("div.tbx-predict", null,
          h("p", null, "Predict first: answer the question in your own words, from the passage, before you look at the choices."),
          btn("Show choices", function () { a.shown = 1; save(); draw(); }, { cls: "tbx-btn--go" })));
        return out;
      }
      var fs = h("fieldset.tbx-choices", { "aria-describedby": leadEl.id });
      fs.appendChild(h("legend.tbm-vh", null, "Answer choices"));
      var locked = !!a.locked, struck = a.struck || [];
      q.choices.forEach(function (c) {
        var inputId = "tbx-c-" + q.id + "-" + c.id;
        var input = h("input", { type: "radio", name: "tbx-ans-" + q.id, id: inputId, value: c.id, checked: a.sel === c.id, disabled: locked });
        input.addEventListener("change", function () { select(c.id); });
        var isStruck = struck.indexOf(c.id) > -1;
        var txt = block("span.tbx-choice__text", "c:" + q.id + ":" + c.id, c.text, s.marks);
        var row = h("div.tbx-choice" + (isStruck ? ".is-struck" : "") + (a.sel === c.id ? ".is-sel" : ""), { dataset: { id: c.id } },
          h("label.tbx-choice__label", { for: inputId }, input, h("span.tbx-choice__id", null, c.id + "."), " ", txt),
          locked ? null : h("button.tbx-choice__strike", { type: "button", "aria-pressed": String(isStruck), "aria-label": (isStruck ? "Restore" : "Strike out") + " choice " + c.id, title: isStruck ? "Restore this choice" : "Strike out this choice", onclick: function () { strikeChoice(c.id); } }, isStruck ? "↺" : "✕"));
        if (locked) {
          if (c.id === q.answer) { row.classList.add("is-correct"); row.appendChild(h("span.tbx-choice__tag", null, "Correct answer")); }
          else if (c.id === a.sel) { row.classList.add("is-wrong"); row.appendChild(h("span.tbx-choice__tag", null, "Your answer")); }
        }
        row.addEventListener("contextmenu", function (e) { if (locked) return; e.preventDefault(); strikeChoice(c.id); });
        fs.appendChild(row);
      });
      out.appendChild(fs);
      if (s.tutor) {
        if (!locked) {
          var sub = btn("Submit answer", submitTutor, { cls: "tbx-btn--go" });
          sub.disabled = !a.sel;
          out.appendChild(h("div.tbx-submit", null, sub, a.sel ? null : h("span.tbx-small", null, " Choose an answer, then submit to see the explanation.")));
        } else out.appendChild(explanationEl(q, a.sel, {}));
      }
      return out;
    }

    function readingPanel(p) {
      var tr = s.trainer = s.trainer || {};
      var box = h("div.tbx-reading");
      if (!tr.doneReading) {
        box.appendChild(h("h2.tbx-h2", null, "Read the passage"));
        box.appendChild(h("p", null, "Read actively: after each paragraph, sum it up in a few words in your head (what is the author doing here?). Notice contrast words and the author's opinion words."));
        box.appendChild(h("p", null, "Target: about 3 to 4 minutes of reading, about 10 minutes for the passage and its questions together. The reading clock is in the title bar."));
        if (s.opts && s.opts.budget) box.appendChild(h("p.tbx-small", null, "Highlight budget is on: you will get a hint if you highlight more than about 15% of the passage."));
        box.appendChild(btn("I've finished reading", function () {
          tr.doneReading = 1;
          if (!(s.opts && s.opts.gate)) { tr.unlocked = 1; s.phase = "questions"; }
          save(); draw();
        }, { cls: "tbx-btn--go" }));
        return box;
      }
      // main-idea gate
      box.appendChild(h("h2.tbx-h2", null, "Before the questions: main idea and tone"));
      box.appendChild(h("p", null, "In one sentence, what is the author's main point? Then pick the author's tone. You will compare both with the passage map after the questions. (Only you see what you type; it stays in this browser.)"));
      var ta = h("textarea.tbx-input", { id: "tbx-mainidea", rows: "3", maxlength: "400", "aria-describedby": "tbx-mainidea-n" });
      ta.value = tr.mainIdea || "";
      var counter = h("p.tbx-small.tbx-counter", { id: "tbx-mainidea-n" });
      box.appendChild(h("label.tbx-label", { for: "tbx-mainidea" }, "Main idea (one sentence)"));
      box.appendChild(ta);
      box.appendChild(counter);
      var tones = ["Strongly positive", "Mildly positive", "Neutral / explanatory", "Ambivalent", "Mildly critical", "Strongly critical"];
      var fs = h("fieldset.tbx-tones", null, h("legend", null, "Author's tone"));
      tones.forEach(function (t, i) {
        var id = "tbx-tone-" + i;
        var r = h("input", { type: "radio", name: "tbx-tone", id: id, value: t, checked: tr.tone === t });
        r.addEventListener("change", function () { tr.tone = t; check(); });
        fs.appendChild(h("div.tbx-tone", null, r, h("label", { for: id }, t)));
      });
      box.appendChild(fs);
      var go = btn("Unlock questions", function () {
        tr.mainIdea = ta.value.trim().slice(0, 400); tr.unlocked = 1; s.phase = "questions"; save(); draw();
      }, { cls: "tbx-btn--go" });
      var hint = h("p.tbx-small", null, "Write at least three words and choose a tone to unlock the questions.");
      function words() { return ta.value.trim().split(/\s+/).filter(function (w) { return /[A-Za-z0-9]/.test(w); }).length; }
      function check() {
        var ok = words() >= 3 && !!tr.tone; go.disabled = !ok; hint.hidden = ok;
        counter.textContent = ta.value.length + " / 400 characters";
      }
      ta.addEventListener("input", function () { tr.mainIdea = ta.value.slice(0, 400); check(); });
      box.appendChild(go); box.appendChild(hint);
      check();
      setTimeout(function () { try { ta.focus({ preventScroll: !ui.isNarrow() }); if (ui.isNarrow()) ta.scrollIntoView({ block: "center" }); } catch (e) {} }, 0);
      return box;
    }

    function showEvidence(refs, tabs) {
      var first = null;
      Array.prototype.forEach.call(body.querySelectorAll(".tbx-pane--passage .tbx-fig[data-fig]"), function (f) {
        f.classList.toggle("is-evidence", (tabs || []).indexOf(Number(f.dataset.fig)) > -1);
      });
      Array.prototype.forEach.call(body.querySelectorAll(".tbx-pane--passage .tbx-para"), function (pEl) {
        var on = refs.indexOf(Number(pEl.dataset.para)) > -1;
        pEl.classList.toggle("is-evidence", on);
        if (on && !first) first = pEl;
      });
      // on narrow screens the passage is above the question: do not pull the page away from the explanation
      if (first && !ui.isNarrow()) try { first.scrollIntoView({ block: "center", behavior: root.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); } catch (e) {}
    }

    /* ----- actions ----- */
    function select(id) {
      var a = ans(qid); if (a.locked) return;
      a.sel = id;
      if (a.struck) a.struck = a.struck.filter(function (x) { return x !== id; });
      save();
      // update rows without a full redraw (keeps focus on the radio)
      Array.prototype.forEach.call(body.querySelectorAll(".tbx-choice"), function (r) { r.classList.toggle("is-sel", r.dataset.id === id); if (r.dataset.id === id) r.classList.remove("is-struck"); });
      var sub = body.querySelector(".tbx-submit .tbx-btn"); if (sub) { sub.disabled = false; var sm = body.querySelector(".tbx-submit .tbx-small"); if (sm) sm.remove(); }
      say("Answer " + id + " selected.");
    }
    function strikeChoice(id) {
      var a = ans(qid); if (a.locked) return;
      a.struck = a.struck || [];
      var on = a.struck.indexOf(id) < 0;
      if (on) { a.struck.push(id); if (a.sel === id) a.sel = null; } else a.struck = a.struck.filter(function (x) { return x !== id; });
      save(); redrawKeepScroll();
      say("Choice " + id + (on ? " struck out." : " restored."));
    }
    function submitTutor() {
      var a = ans(qid); if (!a.sel || a.locked) return;
      a.locked = 1;
      var r = S.recordAnswer(qid, a.sel, a.ms || 0); a.recorded = 1;
      save(); redrawKeepScroll();
      say(r && r.correct ? "Correct." : "Incorrect. The answer is " + S.getQuestion(qid).answer + ".");
      var exp = body.querySelector(".tbx-exp"); if (exp) try { exp.scrollIntoView({ block: "start" }); } catch (e) {}
    }
    function toggleFlag() {
      if (s.phase !== "questions" || !qid) return;
      var a = ans(qid); a.flag = a.flag ? 0 : 1; save();
      var b = tools.querySelector(".tbx-flag");
      if (b) { b.classList.toggle("is-on", !!a.flag); b.setAttribute("aria-pressed", String(!!a.flag)); ui.clear(b); ui.add(b, h("span", null, flagParts(a.flag))); b.setAttribute("aria-label", a.flag ? "Flagged for Review" : "Flag for Review"); }
      say(a.flag ? "Flagged for review." : "Flag removed.");
    }
    function redrawKeepScroll() {
      var panes = body.querySelectorAll(".tbx-pane"), tops = Array.prototype.map.call(panes, function (p) { return p.scrollTop; });
      var focusedId = doc.activeElement && doc.activeElement.id, bodyTop = body.scrollTop;
      keepScroll = true;
      try { draw(); } finally { keepScroll = false; }
      body.scrollTop = bodyTop;
      Array.prototype.forEach.call(body.querySelectorAll(".tbx-pane"), function (p, i) { if (tops[i] != null) p.scrollTop = tops[i]; });
      if (focusedId) { var f = doc.getElementById(focusedId); if (f) setTimeout(function () { try { f.focus({ preventScroll: true }); } catch (e) {} }, 1); }
    }
    function applyMark(t) {
      var parts = snapParts && snapParts.length ? snapParts : selectionParts(body);
      if (!parts.length) {
        if (pickedMark && pickedMark.t === t) {
          s.marks[pickedMark.key] = subRange(s.marks[pickedMark.key], pickedMark.s, pickedMark.e, t);
          pickedMark = null; save(); redrawKeepScroll(); say(t === "h" ? "Highlight removed." : "Strikethrough removed."); return;
        }
        var focusChoice = doc.activeElement && doc.activeElement.closest && doc.activeElement.closest(".tbx-choice");
        if (t === "s" && focusChoice && s.phase === "questions") { strikeChoice(focusChoice.dataset.id); return; }
        ui.toast(t === "h" ? "Select text in the passage or question first, then choose Highlight. To remove a highlight, click it and choose Highlight again." :
          "Select text first, then choose Strikethrough. To strike out an answer choice, select its text, right-click it, or use its ✕ button.", { timeout: 6000 });
        return;
      }
      // Strikethrough on answer-choice text strikes the whole choice.
      if (t === "s" && s.phase === "questions") {
        var ch = parts.filter(function (p) { return p.key.indexOf("c:" + qid + ":") === 0; });
        if (ch.length && ch.length === parts.length) { try { root.getSelection().removeAllRanges(); } catch (e) {} ch.forEach(function (p) { strikeChoice(p.key.split(":")[2]); }); return; }
      }
      var allCovered = parts.every(function (p) { return covered(s.marks[p.key], p.s, p.e, t); });
      parts.forEach(function (p) { s.marks[p.key] = allCovered ? subRange(s.marks[p.key], p.s, p.e, t) : addRange(s.marks[p.key], p.s, p.e, t); });
      try { root.getSelection().removeAllRanges(); } catch (e) {}
      save(); redrawKeepScroll();
      say(allCovered ? (t === "h" ? "Highlight removed." : "Strikethrough removed.") : (t === "h" ? "Text highlighted." : "Text struck through."));
      if (t === "h" && !allCovered && s.opts && s.opts.budget && !budgetWarned) checkBudget();
    }
    function checkBudget() {
      var q = curQ(); if (!q || !q.passageId) return;
      var p = S.getPassage(q.passageId), total = 0, hl = 0;
      p.paragraphs.forEach(function (t, i) { total += t.length; normType(s.marks["p:" + p.id + ":" + i] || [], "h").forEach(function (r) { hl += r.e - r.s; }); });
      if (total && hl / total > 0.15) { budgetWarned = true; ui.toast("Highlight budget: you have highlighted over 15% of this passage. Highlight only names, contrasts and the author's opinions; a passage map in your head does more.", { timeout: 9000 }); }
    }
    // clicking a highlight picks it, so Highlight (or Strikethrough) then removes it
    body.addEventListener("click", function (e) {
      var sp = e.target.closest && e.target.closest(".tbx-mk");
      if (!sp) { pickedMark = null; return; }
      var b = sp.closest("[data-block]"); if (!b) return;
      Array.prototype.forEach.call(body.querySelectorAll(".tbx-mk.is-picked"), function (x) { x.classList.remove("is-picked"); });
      var src = sp.dataset.h ? { t: "h", r: sp.dataset.h } : sp.dataset.x ? { t: "s", r: sp.dataset.x } : null;
      if (!src) return;
      var se = src.r.split("-").map(Number);
      pickedMark = { key: b.dataset.block, s: se[0], e: se[1], t: src.t };
      Array.prototype.forEach.call(b.querySelectorAll(".tbx-mk"), function (x) { if ((src.t === "h" ? x.dataset.h : x.dataset.x) === src.r) x.classList.add("is-picked"); });
    });

    function go(pos) { s.pos = pos; s.phase = "questions"; save(); draw(); }
    function next() {
      var list = reviewList();
      if (list) {
        var i = list.indexOf(s.pos);
        if (i < 0) { var nx = list.filter(function (x) { return x > s.pos; })[0]; if (nx != null) return go(nx); return gotoReview(); }
        if (i >= list.length - 1) return gotoReview();
        return go(list[i + 1]);
      }
      if (s.pos >= cur.qids.length - 1) return gotoReview();
      go(s.pos + 1);
    }
    function prevPos() {
      var list = reviewList();
      if (list) { var i = list.indexOf(s.pos); if (i > 0) return list[i - 1]; var pv = list.filter(function (x) { return x < s.pos; }).pop(); return pv != null ? pv : null; }
      return s.pos > 0 ? s.pos - 1 : null;
    }
    function prev() { var p = prevPos(); if (p != null) go(p); }
    // A click from a dialog opened earlier only counts while the same section is still on screen.
    function canNav(sec0) { return alive && s.secIndex === sec0 && (s.phase === "questions" || s.phase === "review"); }
    function status(id) { var a = s.answers[id] || {}; return a.sel ? "Complete" : a.seen ? "Incomplete" : "Unseen"; }
    function openNav() {
      var sec0 = s.secIndex;
      var rows = cur.qids.map(function (id, i) {
        var a = s.answers[id] || {};
        var b = h("button.tbx-navq", { type: "button" }, "Question " + (i + 1));
        b.addEventListener("click", function () { d.close(); if (!canNav(sec0)) return; s.review = null; go(i); });
        return h("tr" + (i === s.pos ? ".is-current" : ""), { "aria-current": i === s.pos ? "true" : null }, h("td", null, b), h("td", null, status(id)), h("td", null, a.flag ? "Flagged" : ""));
      });
      var inc = cur.qids.filter(function (id) { return status(id) !== "Complete"; }).length;
      var d = trackDlg(ui.dialog({ title: "Navigation", className: "tbx-dialog", wide: true, closeLabel: "Close",
        body: h("div", null,
          h("p.tbx-small", null, cur.qids.length + (cur.qids.length === 1 ? " question · " : " questions · ") + inc + " incomplete or unseen · " + cur.qids.filter(function (id) { return (s.answers[id] || {}).flag; }).length + " flagged. Choose a question to go to it."),
          h("div.tbx-navwrap", null, h("table.tbx-table.tbx-navtable", null,
            h("thead", null, h("tr", null, h("th", { scope: "col" }, "Question"), h("th", { scope: "col" }, "Status"), h("th", { scope: "col" }, "Flagged for Review"))),
            h("tbody", null, rows)))),
        actions: [{ label: "Review Screen", onClick: function () { setTimeout(function () { if (canNav(sec0)) gotoReview(); }, 0); } }, { label: "Close", primary: true }] }));
      setTimeout(function () { var c = d.el.querySelector(".is-current .tbx-navq"); if (c) c.focus(); }, 10);
    }
    function gotoReview() { s.phase = "review"; s.review = null; save(); draw(); }

    /* ----- Section Review screen ----- */
    function drawReview() {
      counter.textContent = "";
      var head = h("h1.tbx-h1", { tabindex: "-1" }, "Section Review");
      var inc = 0, fl = 0;
      var grid = h("ul.tbx-rgrid", { "aria-label": "Questions in this section" }, cur.qids.map(function (id, i) {
        var a = s.answers[id] || {}, done = !!a.sel, st = status(id);
        if (!done) inc++; if (a.flag) fl++;
        var b = h("button.tbx-rq" + (done ? "" : st === "Unseen" ? ".is-inc.is-unseen" : ".is-inc") + (a.flag ? ".is-flag" : ""), { type: "button" },
          h("span.tbx-rq__n", null, "Question " + (i + 1)),
          done ? h("span.tbm-vh", null, ", complete") : h("span.tbx-rq__st", null, h("span.tbm-vh", null, ", "), st),
          a.flag ? h("span.tbx-rq__fl", null, h("span.tbm-vh", null, ", "), h("span", { "aria-hidden": "true" }, "⚑ "), "Flagged") : null);
        b.addEventListener("click", function () { if (tooSoon()) return; s.review = { mode: "all", list: cur.qids.map(function (_, k) { return k; }) }; go(i); });
        return h("li", null, b);
      }));
      body.appendChild(h("div.tbx-review", null, head,
        h("p", null, "Below is a summary of your answers. You can review your questions in three ways: Review All, Review Incomplete or Review Flagged, or choose a question to go to it. When you are done, choose End Section."),
        h("p.tbx-small", null, cur.qids.length + (cur.qids.length === 1 ? " question · " : " questions · ") + inc + " incomplete · " + fl + " flagged" + (s.timed ? " · the section clock is still running." : ".")),
        grid));
      bar.appendChild(exitBtn());
      bar.appendChild(h("span.tbx-bar__fill"));
      bar.appendChild(btn("Review All", reviewAll, { keys: "Alt+R", u: 0, cls: "tbx-btn--nav" }));
      bar.appendChild(btn("Review Incomplete", function () { startReview("incomplete"); }, { cls: "tbx-btn--nav" }));
      bar.appendChild(btn("Review Flagged", function () { startReview("flagged"); }, { cls: "tbx-btn--nav" }));
      bar.appendChild(btn("End Section", endSectionAsk, { keys: "Alt+E", u: 0, cls: "tbx-btn--end" }));
      reviewShownAt = performance.now();
      setTimeout(function () { try { head.focus({ preventScroll: true }); } catch (e) {} }, 0);
    }
    // A double click on Next on the last question must not land on End Section (same spot in the bar).
    function tooSoon() { return s.phase === "review" && performance.now() - reviewShownAt < 450; }
    function reviewAll() { startReview("all"); }
    function startReview(mode) {
      if (tooSoon()) return;
      var list = cur.qids.map(function (_, i) { return i; }).filter(function (i) {
        var a = s.answers[cur.qids[i]] || {};
        return mode === "all" || (mode === "incomplete" && !a.sel) || (mode === "flagged" && a.flag);
      });
      if (!list.length) { ui.toast(mode === "flagged" ? "No questions are flagged." : "Every question has an answer."); return; }
      s.review = { mode: mode, list: list };
      go(list[0]);
    }
    function endSectionAsk() {
      if (tooSoon() || s.phase !== "review") return;
      var sec0 = s.secIndex;
      var last = s.secIndex >= s.sections.length - 1;
      var inc = cur.qids.filter(function (id) { return !(s.answers[id] || {}).sel; }).length;
      var asked = ui.confirm("End Section", (inc ? "You have " + inc + " incomplete question" + (inc === 1 ? "" : "s") + ". " : "") +
        "Are you sure you want to end this section? " + (last ? "Your test will be scored." : "You will not be able to return to it."), "Yes, end section", { cancelLabel: "No", className: "tbx-dialog" });
      trackDlg(asked.dialog);
      asked.then(function (yes) {
          // the section may have ended on its own (time) while the question was open
          if (!yes || !alive || s.secIndex !== sec0 || s.phase !== "review") return;
          T.track && T.track("mcat_section_end", { section: cur.sec, reason: "user" });
          var nx = S.endSection(s, "user"); save(); afterEnd(nx);
        });
    }
    function afterEnd(next) {
      closeDialogs();
      lastPid = null;
      if (next === "finished") { finish(); return; }
      enterSection();
      draw();
    }
    function finish() {
      if (!alive) return;
      save();
      var r = S.finishSession(s.id);
      if (isTrainer() && s.opts && s.opts.daily) {
        var st = S.markCarsDaily(s.id, s.opts.dailyDate);
        T.track && T.track("mcat_cars_daily", { streak: st });
      }
      cleanup();
      if (opts.onFinish) opts.onFinish(s.id, r);
    }

    /* ----- keyboard ----- */
    function onKey(e) {
      if (!alive || ui.anyDialogOpen()) return;
      var tag = (e.target && e.target.tagName) || "";
      var typing = tag === "TEXTAREA" || (tag === "INPUT" && e.target.type !== "radio") || tag === "SELECT";
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        var k = (e.code || "").replace("Key", "");
        var map = {
          N: function () { if (s.phase === "intro") startSection(); else if (s.phase === "questions") next(); },
          P: function () { if (s.phase === "questions") prev(); },
          F: function () { toggleFlag(); },
          V: function () { if (s.phase === "questions") openNav(); },
          H: function () { if (s.phase === "questions" || s.phase === "reading") applyMark("h"); },
          S: function () { if (s.phase === "questions" || s.phase === "reading") applyMark("s"); },
          T: function () { var q = curQ(); if ((s.phase === "questions" || s.phase === "reading") && isSciQ(q)) T.ptable.open(); },
          R: function () { if (s.phase === "review") reviewAll(); },
          E: function () { if (s.phase === "review") endSectionAsk(); }
        };
        if (map[k]) { e.preventDefault(); map[k](); }
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey || s.phase !== "questions") return;
      var key = (e.key || "").toUpperCase(), idx = "ABCD".indexOf(key);
      if (idx < 0 && /^[1-4]$/.test(e.key)) idx = Number(e.key) - 1;
      if (idx > -1 && key.length === 1) {
        var q = curQ(); if (!q || !q.choices[idx]) return;
        if (s.opts && s.opts.predict && !ans(qid).shown) return;
        e.preventDefault();
        var r = body.querySelector('input[value="' + q.choices[idx].id + '"]');
        if (r && !r.disabled) { r.checked = true; select(q.choices[idx].id); try { r.focus({ preventScroll: true }); } catch (x) {} }
      }
    }
    doc.addEventListener("keydown", onKey);
    function onHide() { if (doc.visibilityState === "hidden") save(); }
    doc.addEventListener("visibilitychange", onHide);
    root.addEventListener("pagehide", save);

    function cleanup() {
      if (!alive) return;
      alive = false;
      closeDialogs();
      clearInterval(timerId);
      doc.removeEventListener("keydown", onKey);
      doc.removeEventListener("visibilitychange", onHide);
      root.removeEventListener("pagehide", save);
      doc.documentElement.classList.remove("tbx-on");
      unInert();
      if (frame.parentNode) frame.parentNode.removeChild(frame);
    }
    draw();
    startClock();
    return function () { if (alive) save(); cleanup(); };
  }

  /* ───────────── review after a test ───────────── */
  // items: [{ qid, sel, correct, ms, flag, sec }] from TBM.store.scoreSession; filter: all | incorrect | flagged | p:<pid>
  function review(host, s, o) {
    o = o || {};
    var S = store(), res = S.scoreSession(s), all = res.items;
    var filter = o.filter || "all";
    function list() {
      return all.filter(function (it) {
        if (filter === "incorrect") return !it.correct;
        if (filter === "flagged") return !!(s.answers[it.qid] || {}).flag;
        if (filter.indexOf("p:") === 0) { var q = S.getQuestion(it.qid); return q && q.passageId === filter.slice(2); }
        return true;
      });
    }
    var items = list();
    var idx = Math.max(0, Math.min(items.length - 1, o.index || 0));
    var titleSec = h("div.tbx-title__sec", null, "Review: " + (s.title || "Practice"));
    var counter = h("span.tbx-count");
    var tools = h("div.tbx-tools", { role: "toolbar", "aria-label": "Review tools" });
    var body = h("div.tbx-body");
    var bar = h("div.tbx-bar", { role: "toolbar", "aria-label": "Review navigation" });
    var frame = h("div.tbx.tbx--review", { role: "region", "aria-label": "Question review" }, h("div.tbx-title", null, titleSec, h("div.tbx-title__right", null, counter)), tools, body, bar);
    host.appendChild(frame);
    doc.documentElement.classList.add("tbx-on");
    var unInert = inertBehind(frame);
    var passageOpen = true, lastPid = null;

    // passages in this test, for the "by passage" filter
    var pids = [];
    all.forEach(function (it) { var q = S.getQuestion(it.qid); if (q && q.passageId && pids.indexOf(q.passageId) < 0) pids.push(q.passageId); });

    function draw() {
      ui.clear(tools); ui.clear(body); ui.clear(bar);
      var sel = h("select.tbx-select", { "aria-label": "Show questions" });
      [["all", "All questions"], ["incorrect", "Incorrect and unanswered"], ["flagged", "Flagged"]].concat(pids.map(function (pid, i) { return ["p:" + pid, "Passage " + (i + 1)]; }))
        .forEach(function (x) { sel.appendChild(h("option", { value: x[0], selected: x[0] === filter }, x[1])); });
      sel.addEventListener("change", function () { filter = sel.value; items = list(); idx = 0; if (o.go) o.go(0, filter, true); draw(); });
      tools.appendChild(h("label.tbx-filter", null, h("span", null, "Show: "), sel));
      tools.appendChild(h("span.tbx-bar__fill"));
      bar.appendChild(h("button.tbx-btn.tbx-btn--quiet", { type: "button", onclick: function () { if (o.onBack) o.onBack(); } }, "Back to score report"));
      bar.appendChild(h("span.tbx-bar__fill"));
      if (!items.length) {
        counter.textContent = "";
        body.appendChild(h("div.tbx-intro", null, h("h1.tbx-h1", null, "No questions to show"), h("p", null, filter === "incorrect" ? "You answered every question correctly." : "No questions match this filter.")));
        return;
      }
      var it = items[idx], q = S.getQuestion(it.qid), a = s.answers[it.qid] || {};
      counter.textContent = "Question " + (idx + 1) + " of " + items.length;
      var flagB = h("button.tbx-btn.tbx-tool.tbx-flag" + (a.flag ? ".is-on" : ""), { type: "button", "aria-pressed": String(!!a.flag) }, a.flag ? "Flagged" : "Flag");
      flagB.addEventListener("click", function () {
        a.flag = a.flag ? 0 : 1; s.answers[it.qid] = a; S.saveSession(s); S.setQuestionFlag(it.qid, !!a.flag); draw();
      });
      tools.appendChild(flagB);
      var p = q.passageId ? S.getPassage(q.passageId) : null;
      var wrap = h("div." + (p ? "tbx-split" : "tbx-full"));
      if (p) wrap.appendChild(jumpBar(body));
      if (p) {
        var label = "Passage " + (pids.indexOf(p.id) + 1);
        var pane = h("section.tbx-pane.tbx-pane--passage", { id: "tbx-passage-pane", tabindex: "0", "aria-label": "Passage" }, passageEl(p, label, s.marks, { evidence: q.ref || [], evTables: tablesCited(q) }));
        var toggle = h("button.tbx-ptoggle", { type: "button", "aria-expanded": String(passageOpen), "aria-controls": "tbx-passage-pane" }, passageOpen ? "Hide passage" : "Show passage");
        toggle.addEventListener("click", function () { passageOpen = !passageOpen; pane.hidden = !passageOpen; toggle.textContent = passageOpen ? "Hide passage" : "Show passage"; toggle.setAttribute("aria-expanded", String(passageOpen)); });
        if (!passageOpen && ui.isNarrow()) pane.hidden = true;
        wrap.appendChild(h("div.tbx-col.tbx-col--passage", null, toggle, pane));
      }
      var qpane = h("section.tbx-pane.tbx-pane--q", { tabindex: "-1", "aria-label": "Question " + (idx + 1) });
      var qbox = h("div.tbx-q");
      if (!p) qbox.appendChild(h("p.tbx-discrete", null, "This question is not based on a descriptive passage."));
      if (q.stem) qbox.appendChild(block("p.tbx-stem", "s:" + q.id, q.stem, s.marks));
      if (q.table) qbox.appendChild(table(q.table));
      qbox.appendChild(block("p.tbx-lead", "l:" + q.id, q.lead, s.marks));
      var ul = h("ul.tbx-choices.tbx-choices--review", { "aria-label": "Answer choices" });
      q.choices.forEach(function (c) {
        var mine = it.sel === c.id, right = c.id === q.answer, struck = (a.struck || []).indexOf(c.id) > -1;
        var trap = q.step === "cars" && !right && q.explanation && q.explanation.traps && q.explanation.traps[c.id];
        var li = h("li.tbx-choice" + (right ? ".is-correct" : mine ? ".is-wrong" : "") + ((a.struck || []).indexOf(c.id) > -1 ? ".is-struck" : ""), null,
          h("span.tbx-choice__mark", { "aria-hidden": "true" }, right ? "✓" : mine ? "✗" : ""),
          h("span.tbx-choice__id", null, c.id + "."),
          h("span.tbx-choice__body", null, block("span.tbx-choice__text", "c:" + q.id + ":" + c.id, c.text, s.marks), " ",
            right ? h("span.tbx-choice__tag", null, "Correct answer") : null,
            mine ? h("span.tbx-choice__tag", null, "Your answer") : null,
            trap ? h("span.tbx-chip.tbx-chip--trap", null, "Trap: " + trapName(trap)) : null,
            struck ? h("span.tbm-vh", null, " (you struck this choice out)") : null));
        ul.appendChild(li);
      });
      qbox.appendChild(ul);
      qbox.appendChild(explanationEl(q, it.sel, { ms: it.ms }));
      qpane.appendChild(qbox);
      wrap.appendChild(h("div.tbx-col.tbx-col--q", null, qpane));
      body.appendChild(wrap);
      var prevB = h("button.tbx-btn.tbx-btn--nav", { type: "button", disabled: idx === 0, onclick: function () { move(-1); } }, "Previous");
      var listB = h("button.tbx-btn.tbx-btn--nav", { type: "button", onclick: openList }, "Question list");
      var nextB = h("button.tbx-btn.tbx-btn--nav", { type: "button", disabled: idx >= items.length - 1, onclick: function () { move(1); } }, "Next");
      bar.appendChild(prevB); bar.appendChild(listB); bar.appendChild(nextB);
      var newP = !p || p.id !== lastPid; lastPid = p ? p.id : null;
      setTimeout(function () {
        try { qpane.focus({ preventScroll: true }); } catch (e) {}
        if (ui.isNarrow()) { narrowScroll(body, newP); return; } // stacked layout: keep the question in view
        var ev = body.querySelector(".tbx-para.is-evidence");
        if (ev) try { ev.scrollIntoView({ block: "center" }); } catch (e) {}
      }, 0);
    }
    function move(d) { idx = Math.max(0, Math.min(items.length - 1, idx + d)); if (o.go) o.go(idx, filter, true); draw(); }
    function openList() {
      var d = ui.dialog({ title: "Questions", className: "tbx-dialog", wide: true, closeLabel: "Close",
        body: h("div.tbx-navwrap", null, h("table.tbx-table.tbx-navtable", null,
          h("thead", null, h("tr", null, h("th", { scope: "col" }, "Question"), h("th", { scope: "col" }, "Result"), h("th", { scope: "col" }, "Topic"))),
          h("tbody", null, items.map(function (it, i) {
            var q = S.getQuestion(it.qid);
            var b = h("button.tbx-navq", { type: "button", onclick: function () { d.close(); idx = i; if (o.go) o.go(idx, filter, true); draw(); } }, "Question " + (i + 1));
            return h("tr" + (i === idx ? ".is-current" : ""), null, h("td", null, b), h("td", null, it.correct ? "Correct" : it.sel ? "Incorrect" : "Not answered"), h("td", null, q ? q.topic : ""));
          })))) });
    }
    function onKey(e) {
      if (ui.anyDialogOpen() || !frame.isConnected) return;
      if (e.altKey && e.code === "KeyN") { e.preventDefault(); move(1); }
      else if (e.altKey && e.code === "KeyP") { e.preventDefault(); move(-1); }
    }
    doc.addEventListener("keydown", onKey);
    draw();
    return function () { doc.removeEventListener("keydown", onKey); doc.documentElement.classList.remove("tbx-on"); unInert(); if (frame.parentNode) frame.parentNode.removeChild(frame); };
  }

  T.exam = { run: run, review: review, marks: marks, passageEl: passageEl, explanationEl: explanationEl, table: table, block: block };
})(window);
