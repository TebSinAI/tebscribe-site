/* sim.js — the exam-simulation screen (session mode "exam") for the exam pages. Classic deferred script, loaded right
 * after exam.js. exam.js hands every exam-mode session to TBQ.sim.render(root, params, ctx, ses, kit) (kit = TBQ.examKit).
 * Styles: sim.css (tbs-*).
 *
 * The screen reproduces the LAYOUT and WORKFLOW of a computer-based medical exam (two timed sessions, one
 * optional break between them) with the app's own name, wording, icons and colours. It is a practice tool: nothing here
 * may use the exam owner's name, seal or wording in a way that suggests the simulation is official. Where the real
 * screen shows a seal, this one shows the plain text "TebScribe · " + E.name + " practice".
 * The store calls a session of the exam a "block"; this screen calls it a "session".
 *
 *   Before the first question of a new exam (never on resume): Welcome -> "Are you ready?" (Yes / No; No goes Home) ->
 *           practice notice (I Agree / I Disagree; Disagree goes Home) -> Tutorial ("Key Features" table) -> Next opens
 *           question 1 and starts the clock. The clock does not run and nothing is saved during these screens.
 *   Top:    "Time Remaining: H:MM:SS" · exam title and "Session k of n" · "Question: i of N" (numbered within the
 *           session) with the "Go to Question" drop-down (a native select: "7 - Answered", "8 - Answered (Marked)",
 *           "9 - Unanswered", "10 - Unanswered (Marked)", "11 - Not seen"). With a mouse, choosing opens the question;
 *           with the keyboard, choose with the arrow keys and press Enter.
 *   Item:   stem, lead-in, any table, then radio buttons labelled "A)", "B)" ... Right-click or Ctrl + click strikes an
 *           option out (again to undo); Shift + the letter does the same; a small strike button per option can be shown
 *           from Help (shown by default on touch screens). Choosing a struck option clears its strike. An answer can be
 *           changed but not cleared. No highlighter, notes or calculator.
 *   Bottom: gold square buttons with a label under each. Left: Help, Pause, Lab Values. Right: Review, Mark (shows "M"
 *           and the label "Unmark" when marked), Previous (hidden on the first question), Next.
 *   Help:   the Tutorial as a pop-up over the item, plus display options (text size, light / dark, strike buttons), the
 *           keyboard table and "Save and exit". Help again, Close or Esc closes it.
 *   Pause:  hides the question behind a "Paused" screen. The session time keeps running. Resume returns.
 *   Lab Values: right-docked panel (search, SI column, Serum / Cerebrospinal / Blood / Urine and BMI tabs).
 *   Review: opened by Review, and by Next on the last question. Lists only the questions that are unanswered and / or
 *           marked ("Unanswered", "Unanswered and Marked", "Marked"; each row opens that question). "Review Unanswered",
 *           "Review Marked" and "Review All" step through just those questions with Next / Previous (after the last one
 *           the review screen returns). Bottom bar: Help, Previous (back to the last question), End.
 *   End:    confirmation with the number of unanswered questions; a closed session cannot be reopened. After a session
 *           that is not the last: "Start session k" or "Take a break". The break counts down from the break allowance
 *           by the wall clock while the page is open (also in a background tab) and ends when the learner starts the
 *           next session; when the allowance is used up the break is over, and the next session still starts only when
 *           the learner presses Start (no time is taken from it). After the last session the exam is finished and the
 *           results open.
 *   Time:   one warning when 5 minutes remain. At 0:00 the session closes and the answers are kept.
 *
 * Data: everything goes through TBQ.store exactly as in the other modes (answer, elapsedMs, struck, flag, position, tick
 * every 5 s and on visibilitychange / pagehide, nextBlock, setBreak, finishSession). A question counts as "seen" once it
 * has any time, answer or mark; opening a question gives it 1 ms so the status survives a reload. Between sessions
 * exam.onBreak is true: with the whole break allowance left the between-sessions screen is shown on resume, otherwise
 * the break. The display preferences of this screen are a per-device convenience kept in localStorage E.prefix + "ui.sim"
 * ({ text, theme, strike, si }; theme missing = follow the app theme; strike missing = on for touch screens); losing
 * them changes nothing else.
 * Keyboard (TBQ.sim.keys, shown in Help): Tab / Shift+Tab, Enter / Space, arrow keys within the answers, letter keys
 * answer, Shift + letter strikes out, Esc closes Help or Lab Values, Page Up / Page Down scroll. No Alt shortcuts.
 * TBQ.sim.config { warnMs } (when the time warning appears) exists so tests can shorten it.
 */
(function () {
  "use strict";
  var E = (typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : {}).TB_EXAM;   // this page's exam settings (<page>/exam.js, written by _tools/exam-prep/build.mjs)
  var TBQ = (window.TBQ = window.TBQ || {});
  var ui = TBQ.ui, doc = document;
  if (!ui) return;
  var el = ui.el;
  var PREF_KEY = E.prefix + "ui.sim";
  var BRAND = "TebScribe · " + E.name + " practice";
  var SIZES = [1, 1.25, 1.5, 2];
  var CONFIG = { warnMs: 300000 };
  var KEYS = [
    ["Tab / Shift + Tab", "Go to the next or previous button, link or field"],
    ["Enter or Space", "Press the button or link that has focus"],
    ["Arrow keys", "Move between the answer options (this also selects the option)"],
    ["A, B, C …", "Select that answer option"],
    ["Shift + A, B, C …", "Strike that option out, or bring it back"],
    ["Arrow keys, then Enter in \"Go to Question\"", "Choose a question in the list, then open it"],
    ["Esc", "Close Help or Lab Values"],
    ["Page Up / Page Down", "Scroll the question"],
    ["Ctrl + / Ctrl − (Mac: Cmd)", "Make everything bigger or smaller (browser zoom)"]
  ];
  var STATUSES = ["Answered", "Answered (Marked)", "Unanswered", "Unanswered (Marked)", "Not seen"];

  /* Own icons (24 px grid). "f:" = filled shape, otherwise a stroke. */
  var P = {
    help: "M8.6 9a3.5 3.5 0 1 1 5.2 3.1c-1 .6-1.8 1.3-1.8 2.6M12 18.6v.2",
    pause: "f:M7 5h3.6v14H7zM13.4 5H17v14h-3.6z",
    flask: "M9.5 3h5M10.5 3v6.2L5.6 17.6A2.3 2.3 0 0 0 7.6 21h8.8a2.3 2.3 0 0 0 2-3.4L13.5 9.2V3M7.8 14.5h8.4",
    check: "M5 12.5l4.5 4.5L19 7",
    prev: "f:M16.5 5v14L6 12z",
    next: "f:M7.5 5v14L18 12z",
    x: "M6.5 6.5l11 11M17.5 6.5l-11 11",
    plus: "M12 5.5v13M5.5 12h13",
    minus: "M5.5 12h13",
    blank: ""
  };
  function sicon(name, size) {
    var NS = "http://www.w3.org/2000/svg", svg = doc.createElementNS(NS, "svg"), p = doc.createElementNS(NS, "path"), d = P[name] || "", fill = d.indexOf("f:") === 0;
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("width", size || 22); svg.setAttribute("height", size || 22);
    svg.setAttribute("fill", fill ? "currentColor" : "none"); svg.setAttribute("stroke", fill ? "none" : "currentColor"); svg.setAttribute("stroke-width", "3");
    svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
    svg.setAttribute("class", "tbs-ic tbs-ic--" + name);
    p.setAttribute("d", fill ? d.slice(2) : d); svg.appendChild(p);
    return svg;
  }

  function coarse() { try { return !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches); } catch (e) { return false; } }
  function lsPrefs() {
    var v = {};
    try { v = JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch (e) { v = {}; }
    if (!v || typeof v !== "object") v = {};
    // theme: "dark" | "default" when chosen in Help; null = follow the app's theme (Settings > Theme), which itself
    // follows the device when set to automatic. strike: the per-option strike buttons (null = on for touch screens).
    return { text: SIZES.indexOf(v.text) > -1 ? v.text : 1, theme: v.theme === "dark" || v.theme === "default" ? v.theme : null,
      strike: v.strike === true || v.strike === false ? v.strike : null, si: v.si === true };
  }
  function appTheme() {
    var t = document.documentElement.getAttribute("data-theme");
    if (t === "dark") return "dark";
    if (t === "light") return "default";
    try { return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "default"; } catch (e) { return "default"; }
  }
  function lsSave(p) { try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch (e) { /* per-device convenience only */ } }

  function two(n) { return (n < 10 ? "0" : "") + n; }
  /* H:MM:SS, rounded up to the next second so the last second on screen is 0:00:01. */
  function clockText(ms) {
    var s = Math.ceil(Math.max(0, ms || 0) / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h + ":" + two(m) + ":" + two(s % 60);
  }
  function spoken(ms) {
    var s = Math.round(Math.max(0, ms || 0) / 1000), h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60), out = [];
    if (m === 60) { h++; m = 0; }
    if (h) out.push(h + (h === 1 ? " hour" : " hours"));
    if (m || !h) out.push(m + (m === 1 ? " minute" : " minutes"));
    return out.join(" ");
  }
  function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }

  /* Lab tabs: data/labs.json groups mapped onto four categories. */
  var TABS = [{ id: "serum", label: "Serum", head: "Serum" }, { id: "csf", label: "Cerebrospinal", head: "Cerebrospinal fluid" },
    { id: "blood", label: "Blood", head: "Blood" }, { id: "urine", label: "Urine and BMI", head: "Urine and BMI" }];
  function labTab(group, row) {
    var g = String(group || "").toLowerCase(), n = String(row || "").toLowerCase();
    if (/body mass index|\bbmi\b/.test(n)) return ["urine", "Body mass index"];
    if (/sweat/.test(n)) return ["urine", "Sweat"];
    if (/cerebrospinal|csf/.test(g)) return ["csf", group];
    if (/urine/.test(g)) return ["urine", group];
    if (/hematolog|coagulat|blood gas|blood/.test(g)) return ["blood", group];
    return ["serum", group];
  }

  /* ════════════════════════════════════════════════════════════════════ */
  function render(root, params, ctx, ses, K) {
    var S = ctx.store || TBQ.store;
    var sid = ses.id, x = ses.exam, items = ses.items, pos = ses.position;
    var remaining = ses.timer.remainingMs, elapsed = ses.timer.elapsedMs || 0;
    var breakLeft = x.breakRemainingMs || 0;
    // state: intro | item | paused | review | between | break
    var state = "item", ended = false, cleanups = [], opened = [], warned = remaining <= CONFIG.warnMs, warnPending = false;
    var pref = lsPrefs(), qst = null, cur = null, timedOut = 0, introStep = 0, breakUsedUp = false;
    var endTried = 0;
    var rv = null;   // stepping through a review list: { kind, label, list: [positions], at }
    var title = ses.label || "Practice exam";

    function blk() { return x.blocks[x.blockIndex]; }
    function qid() { return ses.qids[pos]; }
    function item(id) { return items[id] || (items[id] = { selected: null, first: null, changes: 0, elapsedMs: 0, confidence: null }); }
    function has(id) { var it = items[id]; return !!it && it.selected != null; }
    function marked(id) { var it = items[id]; return !!(it && it.flag); }
    function seen(id) { var it = items[id]; return !!it && (it.elapsedMs > 0 || it.selected != null || !!it.flag); }
    function say(m) { ctx.announce(m); }
    function modal(m) { opened.push(m); m.then(function () { var i = opened.indexOf(m); if (i > -1) opened.splice(i, 1); }); return m; }
    function closeModals() { opened.slice().forEach(function (m) { m.close(null); }); }
    function save(patch) {
      var id = qid(), r = K.track(S.recordAnswer(sid, id, patch));
      if (r.item) items[id] = r.item;
      else if (!r.ok) ui.toast(r.message || "That could not be saved.", { kind: "warning" });
      return r;
    }
    function range() { var b = blk(), a = [], i; for (i = b.start; i < b.end; i++) a.push(i); return a; }
    function num(i) { return i - blk().start + 1; }
    function count() { var b = blk(); return b.end - b.start; }
    function unansweredList() { return range().filter(function (i) { return !has(ses.qids[i]); }); }
    function markedList() { return range().filter(function (i) { return marked(ses.qids[i]); }); }
    function sessionName(k) { return "Session " + (k + 1) + " of " + x.blocks.length; }
    function statusOf(i) {
      var id = ses.qids[i], m = marked(id);
      if (has(id)) return m ? STATUSES[1] : STATUSES[0];
      if (m) return STATUSES[3];
      return seen(id) || (i === pos && state !== "intro") ? STATUSES[2] : STATUSES[4];
    }
    function timed() { return state === "item" || state === "paused" || state === "review"; }

    /* ── dialogs in the screen's style (ui.modal with a navy header) ── */
    function theme() { return pref.theme || appTheme(); }
    function dlg(ttl, body, actions, tone) {
      var m = modal(ui.modal({ title: ttl, body: body, actions: actions, wide: true }));
      var back = m.el.parentNode;
      back.classList.add("tbs-dlgwrap");
      if (theme() === "dark") back.classList.add("tbs-dlgwrap--dark");
      m.el.classList.add("tbs-dlg", "tbs-dlg--" + (tone || "navy"));
      return m;
    }

    /* ── frame ── */
    var shell = el("div.tbs", { dataset: { state: "item", theme: theme() } });
    // While no theme is chosen in this screen, follow the device / app theme as it changes.
    var mqDark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    function followTheme() { if (!pref.theme) shell.dataset.theme = appTheme(); }
    if (mqDark) { if (mqDark.addEventListener) mqDark.addEventListener("change", followTheme); else if (mqDark.addListener) mqDark.addListener(followTheme); }
    cleanups.push(function () { if (mqDark) { if (mqDark.removeEventListener) mqDark.removeEventListener("change", followTheme); else if (mqDark.removeListener) mqDark.removeListener(followTheme); } });
    shell.style.setProperty("--tbs-text", String(pref.text));
    function strikeBtns() { return pref.strike === null ? coarse() : pref.strike; }
    shell.classList.toggle("tbs--strikebtns", strikeBtns());

    // top bar
    var timeVal = el("span.tbs-val.tbs-time");
    var topL = el("div.tbs-top__l", null, el("span.tbs-lab", null, "Time Remaining: "), timeVal);
    var subLine = el("div.tbs-sub");
    var topC = el("div.tbs-top__c", null, el("div.tbs-title", null, title), subLine);
    var qnoVal = el("span.tbs-val");
    var qno = el("div.tbs-qno", null, el("span.tbs-lab", null, "Question: "), qnoVal);
    var gotoSel = el("select.tbs-goto", { "aria-label": "Go to Question" });
    var topR = el("div.tbs-top__r", null, qno, gotoSel);
    var top = el("header.tbs-top", null, topL, topC, topR);

    // bottom bar: gold square buttons with a label under each
    function ibtn(cls, glyph, label, fn, attrs) {
      var a = { type: "button", onclick: fn }, k;
      for (k in attrs || {}) a[k] = attrs[k];
      var sq = el("span.tbs-ib__sq", { "aria-hidden": "true" }, typeof glyph === "string" ? sicon(glyph, 22) : glyph);
      var lab = el("span.tbs-ib__l", null, label);
      var b = el("button.tbs-ib" + (cls ? "." + cls : ""), a, sq, lab);
      b._sq = sq; b._lab = lab; b._k = cls;
      return b;
    }
    var helpBtn = ibtn("tbs-helpbtn", "help", "Help", toggleHelp, { "aria-expanded": "false", "aria-controls": "tbs-help" });
    var pauseBtn = ibtn("tbs-pausebtn", "pause", "Pause", pause);
    var labsBtn = ibtn("tbs-labsbtn", "flask", "Lab Values", toggleLabs, { "aria-expanded": "false", "aria-controls": "tbs-labs" });
    var reviewBtn = ibtn("tbs-reviewbtn", "check", "Review", function () { openReview(true); });
    var markGlyph = el("span.tbs-ib__m");
    var markBtn = ibtn("tbs-markbtn", markGlyph, "Mark", toggleMark, { "aria-pressed": "false" });
    var prevBtn = ibtn("tbs-prev", "prev", "Previous", goPrev);
    var nextBtn = ibtn("tbs-next", "next", "Next", goNext);
    var endBtn = ibtn("tbs-endbtn", "x", "End", openEnd);
    var noBtn = ibtn("tbs-nobtn", "x", "No", leaveIntro);
    var yesBtn = ibtn("tbs-yesbtn", "check", "Yes", function () { drawIntro(2); });
    var disagreeBtn = ibtn("tbs-disagreebtn", "minus", "I Disagree", leaveIntro);
    var agreeBtn = ibtn("tbs-agreebtn", "plus", "I Agree", function () { drawIntro(3); });
    var grpL = el("div.tbs-grp.tbs-grp--l"), grpR = el("div.tbs-grp.tbs-grp--r");
    var bottom = el("footer.tbs-bottom", null, grpL, el("div.tbs-brand", null, BRAND), grpR);
    var barNow = "";
    function setBar(left, right) {
      var key = left.concat(["|"], right).map(function (b) { return b === "|" ? b : b._k; }).join(" ");
      if (key === barNow) return;
      barNow = key;
      var had = bottom.contains(doc.activeElement) ? doc.activeElement : null;
      grpL.textContent = ""; grpR.textContent = "";
      left.forEach(function (b) { grpL.appendChild(b); });
      right.forEach(function (b) { grpR.appendChild(b); });
      if (had && bottom.contains(had)) K.focus(had);
    }

    var warn = K.saveBanner();
    cleanups.push(warn.off);
    var content = el("main.tbs-content", { tabindex: "-1" });
    var helpBox = el("section.tbs-help#tbs-help", { role: "dialog", "aria-label": "Help", hidden: true });
    var labs = el("aside.tbs-labs#tbs-labs", { "aria-label": "Lab Values", hidden: true });
    var body = el("div.tbs-body", null, content, helpBox, labs);
    shell.appendChild(top); shell.appendChild(body); shell.appendChild(bottom);
    root.appendChild(shell);
    doc.documentElement.classList.add("tbs-on");
    cleanups.push(function () { doc.documentElement.classList.remove("tbs-on"); });
    // the consent banner and toasts stay clear of the bottom bar
    (function () {
      var html = doc.documentElement, ro = null, last = -1;
      function measure() { var h = Math.ceil(bottom.getBoundingClientRect().height) || 0; if (h !== last) { last = h; html.style.setProperty("--tbq-viewbar", h + "px"); } }
      measure();
      if (window.ResizeObserver) { ro = new ResizeObserver(measure); ro.observe(bottom); }
      cleanups.push(function () { if (ro) ro.disconnect(); html.style.removeProperty("--tbq-viewbar"); });
    })();
    function setState(s) { state = s; shell.dataset.state = s; }
    function panel(cls, kids) {
      content.textContent = "";
      content.appendChild(warn.el);
      var p = el("div.tbs-panel" + (cls || ""), null, kids);
      content.appendChild(p);
      content.scrollTop = 0;
      return p;
    }

    /* ── clock ── */
    var lastT = Date.now(), lastSave = Date.now(), shown = "";
    var holdClock = 0;   // > 0 while the "Leave this exam?" question is open: the clock waits
    var liveTick = null; // redraws the pause / break countdown
    function running() { return !ended && !holdClock && doc.visibilityState !== "hidden" && ses.status !== "finished"; }
    function spend(dt) {
      elapsed += dt;
      if (state === "item") { var it = item(qid()); it.elapsedMs = (it.elapsedMs || 0) + dt; it._dirty = 1; }
      remaining = Math.max(0, remaining - dt);
    }
    function catchUp() {
      var now = Date.now(), dt = Math.max(0, Math.min(now - lastT, 1500));
      if (!running() || !timed() || !dt) return;
      lastT = now; spend(dt);
    }
    function flush() {
      if (ended || state === "intro") return;
      catchUp();
      var id = qid(), it = items[id];
      if (timed() && it && it._dirty) { delete it._dirty; var r = K.track(S.recordAnswer(sid, id, { elapsedMs: it.elapsedMs })); if (r.item) items[id] = r.item; }
      K.track(S.tick(sid, { elapsedMs: elapsed, remainingMs: remaining, blockIndex: x.blockIndex, breakRemainingMs: breakLeft }), true);
      lastSave = Date.now();
    }
    function drawClock() {
      var t = clockText(remaining);
      if (t !== shown) { shown = t; timeVal.textContent = t; }
      topL.classList.toggle("is-low", timed() && remaining <= CONFIG.warnMs);
      if (liveTick) liveTick();
    }
    function clock() {
      var now = Date.now(), raw = Math.max(0, now - lastT), dt = Math.min(raw, 1500);
      lastT = now;
      if (ended || ses.status === "finished") return;
      if (state === "break") {
        // the break is measured by the wall clock, also while the tab is in the background
        breakLeft = Math.max(0, breakLeft - raw);
        drawClock();
        if (breakLeft <= 0) { breakOver(); return; }
        if (now - lastSave >= 5000) flush();
        return;
      }
      if (!running() || !timed()) return;
      spend(dt);
      if (remaining <= 0) { drawClock(); endNow(true); return; }
      if (!warned && remaining <= CONFIG.warnMs) { warned = true; if (state === "paused") warnPending = true; else timeWarning(); }
      drawClock();
      if (now - lastSave >= 5000) flush();
    }
    var timerId = setInterval(clock, 250);
    function onVis() { if (doc.visibilityState === "hidden") flush(); else if (state !== "break") lastT = Date.now(); else clock(); }
    doc.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", flush);
    cleanups.push(function () { clearInterval(timerId); doc.removeEventListener("visibilitychange", onVis); window.removeEventListener("pagehide", flush); });

    /* ── bars ── */
    function drawGoto() {
      var keep = doc.activeElement === gotoSel;
      gotoSel.textContent = "";
      gotoSel.appendChild(el("option", { value: "" }, "Go to Question"));
      if (state !== "intro") range().forEach(function (i) { gotoSel.appendChild(el("option", { value: String(i) }, num(i) + " - " + statusOf(i))); });
      gotoSel.value = "";
      if (keep) K.focus(gotoSel);
    }
    function drawBars() {
      var n = count(), inExam = state === "item" || state === "review", first;
      if (state === "intro") subLine.textContent = introStep === 3 ? "Tutorial" : "Welcome";
      else if (state === "between" || state === "break") subLine.textContent = state === "break" ? "Break" : "Between sessions";
      else subLine.textContent = sessionName(x.blockIndex) + (state === "review" ? " · Review" : state === "paused" ? " · Paused" : rv ? " · " + rv.label + " (" + (rv.at + 1) + " of " + rv.list.length + ")" : "");
      topR.hidden = !inExam;
      topL.hidden = state === "between" || state === "break";
      if (inExam) { qnoVal.textContent = (state === "review" ? "1-" + n : num(pos)) + " of " + n; drawGoto(); }
      if (state === "intro") setBar([], introStep === 1 ? [noBtn, yesBtn] : introStep === 2 ? [disagreeBtn, agreeBtn] : [nextBtn]);
      else if (state === "item") setBar([helpBtn, pauseBtn, labsBtn], [reviewBtn, markBtn, prevBtn, nextBtn]);
      else if (state === "review") setBar([helpBtn], [prevBtn, endBtn]);
      else setBar([], []);
      if (state === "item") {
        first = rv ? rv.at === 0 : pos <= blk().start;
        if (first && doc.activeElement === prevBtn) K.focus(nextBtn);
        prevBtn.hidden = first;
        prevBtn.setAttribute("aria-label", "Previous question");
        nextBtn.setAttribute("aria-label", "Next question");
        var m = marked(qid());
        markGlyph.textContent = m ? "M" : "";
        markBtn._lab.textContent = m ? "Unmark" : "Mark";
        markBtn.setAttribute("aria-pressed", m ? "true" : "false");
        markBtn.setAttribute("aria-label", m ? "Unmark this question (it is marked)" : "Mark this question for review");
        markBtn.classList.toggle("is-on", m);
      } else if (state === "review") {
        prevBtn.hidden = false;
        prevBtn.setAttribute("aria-label", "Previous: back to the last question");
        endBtn.setAttribute("aria-label", "End this session");
      } else if (state === "intro") {
        nextBtn.setAttribute("aria-label", introStep === 3 ? "Next: open the first question and start the clock" : "Next");
        noBtn.setAttribute("aria-label", "No, go back to Home");
        disagreeBtn.setAttribute("aria-label", "I disagree, go back to Home");
      }
    }

    /* ── before the first question: welcome, ready, practice notice, tutorial (the clock is not running) ── */
    function featuresTable() {
      function row(a, b) { return el("tr", null, el("td", null, a), el("td.tbs-feat__pic", { "aria-hidden": "true" }, b)); }
      function mini(glyph, label) { return el("span.tbs-mini", null, el("span.tbs-ib__sq", null, typeof glyph === "string" ? sicon(glyph, 18) : glyph), el("span.tbs-ib__l", null, label)); }
      function b(t) { return el("strong", null, t); }
      return el("table.tbs-feat", null,
        el("caption", null, "Key Features"),
        el("tbody", null,
          row(el("p", null, b("Mark"), " a question you want to come back to, or ", b("Unmark"), " it. A marked question shows an M on the button."),
            el("span.tbs-minis", null, mini("blank", "Mark"), mini(el("span.tbs-ib__m", null, "M"), "Unmark"))),
          row(el("p", null, b("Pause"), " hides the question. Your session time keeps running while the exam is paused."), mini("pause", "Pause")),
          row(el("p", null, b("Lab Values"), " opens a table of reference ranges."), mini("flask", "Lab Values")),
          row(el("p", null, b("Review"), " opens the review screen, which lists the questions you marked or left unanswered."), mini("check", "Review")),
          row(el("div", null, el("p", null, "The ", b("Go to Question"), " drop-down menu at the top right lists every question of the session. Choose one to open it. Each question has one of these labels:"),
            el("ul", null, STATUSES.map(function (s) { return el("li", null, s); }))),
            el("span.tbs-fakesel", null, el("span.tbs-fakesel__h", null, "Go to Question"), el("span", null, "1 - Answered"), el("span", null, "2 - Answered (Marked)"), el("span", null, "3 - Unanswered"), el("span", null, "4 - Unanswered (Marked)"), el("span", null, "5 - Not seen"))),
          row(el("p", null, b("Strike out"), " an answer option you have ruled out: right-click it, or hold Ctrl and click it. Do the same again to bring it back. On a touch screen or with the keyboard, use the small strike button beside each option (turn it on in Help) or press Shift and the option's letter."),
            el("span.tbs-fakestrike", null, "Strikeout"))));
    }
    function introHead(t) { return el("h1.tbs-intro__h", { tabindex: "-1", "data-tbq-focus": "" }, t); }
    function drawIntro(step) {
      var b0 = x.blocks[0], n = ses.qids.length, nb = x.blocks.length, h, kids;
      setState("intro"); introStep = step;
      var facts = plural(n, "question") + " in " + (nb === 1 ? "one session of " + spoken(b0.limitMs) : nb + " sessions (" + x.blocks.map(function (b) { return spoken(b.limitMs); }).join(" and ") + ")") + "." +
        (nb > 1 ? " When a session ends you cannot go back to it. Between sessions you may take optional breaks, up to " + spoken(x.breakTotalMs) + " in all." : "");
      if (step === 0) {
        h = introHead("Welcome");
        kids = [el("p.tbs-brandline", null, BRAND), h, el("p.tbs-intro__exam", null, title), el("p.tbs-intro__facts", null, facts),
          el("p.tbs-intro__fine", null, "This is a free practice tool. It follows the layout and workflow of a computer-based medical exam so that the real screen feels familiar. Press Next to continue.")];
      } else if (step === 1) {
        h = introHead("Are you ready to begin?");
        kids = [el("p.tbs-brandline", null, BRAND), h, el("p.tbs-intro__exam", null, "Exam: " + title),
          el("p", null, "Set aside the full time before you start: " + facts),
          el("p", null, "Press Yes to continue. Press No to go back to Home; no time is used and the exam stays ready to start later.")];
      } else if (step === 2) {
        h = introHead("About these practice questions");
        kids = [el("p.tbs-brandline", null, BRAND), h,
          el("p", null, "These are original practice questions written for TebScribe. They were drafted with AI and are waiting for review by a physician, so they can contain errors. They are not real exam questions."),
          el("p", null, "This practice exam is independent. It is not affiliated with, endorsed by or provided by " + E.owner + "."),
          el("p", null, "Use it to practise, not as a source for patient care. Press I Agree to continue, or I Disagree to go back to Home.")];
      } else {
        h = introHead("Tutorial");
        kids = [h, featuresTable(), el("p.tbs-intro__start", null, "When you press Next, the first question opens and the clock starts.")];
      }
      panel(".tbs-intro.tbs-intro--" + step, kids);
      drawBars(); drawClock();
      K.focus(h); say(h.textContent);
    }
    function leaveIntro() { ctx.go("/home"); }
    function startExam() {
      if (state !== "intro") return;
      elapsed = Math.max(1, elapsed);   // from now on a reload resumes the exam instead of showing the welcome screens
      lastT = Date.now();
      drawItem(true);
      flush();
      say("The exam has started. " + sessionName(x.blockIndex) + ", question 1 of " + count() + ". Time remaining: " + spoken(remaining) + ".");
    }

    /* ── the item ── */
    function drawItem(moveFocus) {
      var id = qid(), q = S.getQuestion(id), it = item(id);
      setState("item"); liveTick = null;
      if (!(it.elapsedMs > 0)) { it.elapsedMs = 1; it._dirty = 1; }   // "seen" from now on
      content.textContent = "";
      content.appendChild(warn.el);
      var head = el("h1.tbq-vh.tbs-qhead", { tabindex: "-1", "data-tbq-focus": "" }, sessionName(x.blockIndex) + ", question " + num(pos) + " of " + count());
      content.appendChild(head);
      if (!q) {
        content.appendChild(el("div.tbs-item", null, el("p", null, "This question is no longer in the question bank on this device. Go to the next question.")));
        cur = null;
      } else {
        qst = { selected: it.selected == null ? null : it.selected, struck: (it.struck || []).slice() };
        cur = buildItem(q, id);
        content.appendChild(cur.el);
      }
      drawBars(); drawClock();
      content.scrollTop = 0;
      if (moveFocus) K.focus(head);
    }
    function buildItem(q, id) {
      var M = TBQ.multi, many = M.is(q), name = "tbs-c" + id.replace(/[^\w-]/g, ""), leadId = name + "-lead";
      var stem = el("div.tbs-stem", null, K.splitParas(q.stem).map(function (t) { return el("p.tbs-para", null, t); }));
      var lead = el("p.tbs-para.tbs-lead", { id: leadId }, q.lead + (many ? " " + M.hint : ""));
      var rows = [];
      var box = el("div.tbs-answers", { role: many ? "group" : "radiogroup", "aria-labelledby": leadId });
      q.choices.forEach(function (c) {
        var input = el("input", { type: many ? "checkbox" : "radio", name: name, value: c.id, id: name + "-" + c.id });
        var sr = el("span.tbq-vh");
        var lab = el("label.tbs-opt__main", { for: name + "-" + c.id }, input, el("span.tbs-opt__letter", null, c.id + ")"), sr, el("span.tbs-opt__text", null, c.text));
        var so = el("button.tbs-so", { type: "button", "aria-pressed": "false", "aria-label": "Strike out option " + c.id, title: "Strikeout" }, el("span.tbs-so__g", { "aria-hidden": "true" }, "ab"));
        var row = el("div.tbs-opt", { dataset: { id: c.id } }, lab, so);
        input.addEventListener("change", function () { if (many) select(M.toggle(qst.selected, c.id)); else if (input.checked) select(c.id); });
        so.addEventListener("click", function () { strike(c.id); });
        // right-click, or Ctrl + click (on a Mac Ctrl + click arrives as a right-click)
        lab.addEventListener("contextmenu", function (e) { e.preventDefault(); strike(c.id); });
        lab.addEventListener("click", function (e) { if (e.ctrlKey && !e.metaKey) { e.preventDefault(); strike(c.id); } });
        rows.push({ id: c.id, row: row, input: input, so: so, sr: sr });
        box.appendChild(row);
      });
      function sync() {
        rows.forEach(function (r) {
          var st = qst.struck.indexOf(r.id) > -1, sel = M.has(qst.selected, r.id);
          r.input.checked = sel;
          r.row.classList.toggle("is-selected", sel);
          r.row.classList.toggle("is-struck", st);
          r.sr.textContent = st ? "(struck out) " : "";
          r.so.setAttribute("aria-pressed", st ? "true" : "false");
        });
      }
      sync();
      var root2 = el("div.tbs-item", null, stem, q.table ? K.tableNode(q.table) : null, lead, box);
      return { el: root2, sync: sync, rows: rows };
    }
    function select(id) {
      if (state !== "item" || !cur || qst.selected === id) { if (cur) cur.sync(); return; }
      var patch = { selected: id, elapsedMs: item(qid()).elapsedMs };
      if (id && qst.struck.some(function (s) { return TBQ.multi.has(id, s); })) { qst.struck = qst.struck.filter(function (s) { return !TBQ.multi.has(id, s); }); patch.struck = qst.struck; }
      save(patch);
      qst.selected = id; cur.sync(); drawGoto();
      say(!id ? "Answer cleared." : (id.length > 1 ? "Options " + TBQ.multi.say(id) : "Option " + id) + " selected.");
    }
    function strike(id) {
      if (state !== "item" || !cur) return;
      if (TBQ.multi.has(qst.selected, id)) { cur.sync(); say("Option " + id + " is your answer. Choose another option before striking it out."); return; }
      var on = qst.struck.indexOf(id) < 0;
      qst.struck = on ? qst.struck.concat([id]) : qst.struck.filter(function (s) { return s !== id; });
      save({ struck: qst.struck });
      cur.sync();
      say("Option " + id + (on ? " struck out." : " restored."));
    }
    function toggleMark() {
      if (state !== "item") return;
      var id = qid(), on = !marked(id), r = K.track(S.setFlag(sid, id, on));
      if (!r.ok && r.persisted !== false) { ui.toast(r.message || "That could not be saved.", { kind: "warning" }); return; }
      if (on) item(id).flag = true; else delete item(id).flag;
      drawBars();
      say(on ? "Question marked." : "Mark removed.");
    }

    function go(i, focusItem) {
      var b = blk();
      if ((state !== "item" && state !== "review") || i < b.start || i >= b.end) return false;
      if (i === pos && state === "item") return false;
      closeAll(); flush();
      if (i !== pos) {
        var r = K.track(S.setPosition(sid, i));
        if (!r.ok && r.persisted !== false) { ui.toast(r.message || "That question cannot be opened.", { kind: "warning" }); return false; }
        pos = i;
      }
      drawItem(!!focusItem);
      say("Question " + num(pos) + " of " + count() + ", " + statusOf(pos).toLowerCase() + "." + (rv ? " " + rv.label + ", " + (rv.at + 1) + " of " + rv.list.length + "." : ""));
      return true;
    }
    function goNext() {
      if (state === "intro") { if (introStep === 0) drawIntro(1); else if (introStep === 3) startExam(); return; }
      if (state !== "item") return;
      if (rv) {
        if (rv.at >= rv.list.length - 1) { openReview(true); return; }
        rv.at++; if (!go(rv.list[rv.at], false)) drawBars();
        return;
      }
      if (pos >= blk().end - 1) openReview(true); else go(pos + 1, false);
    }
    function goPrev() {
      if (state === "review") { rv = null; go(blk().end - 1, true); return; }
      if (state !== "item") return;
      if (rv) { if (rv.at > 0) { rv.at--; if (!go(rv.list[rv.at], false)) drawBars(); } return; }
      go(pos - 1, false);
    }
    // Go to Question. A mouse or touch choice opens the question at once; with the keyboard the arrow keys only move in
    // the list (most browsers report every arrow press as a choice) and Enter opens the question.
    var gotoKeys = false;
    function gotoNow() {
      var v = gotoSel.value, i = parseInt(v, 10);
      gotoKeys = false;
      if (v === "" || isNaN(i)) return;
      gotoSel.value = "";
      rv = null;
      if (i === pos && state === "item") { say("Question " + num(pos) + " is already on screen."); return; }
      go(i, true);
    }
    gotoSel.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { if (gotoSel.value !== "") { e.preventDefault(); gotoNow(); } }
      else if (e.key === "Escape") { gotoKeys = false; gotoSel.value = ""; }
      else if (e.key !== "Tab" && e.key !== "Shift") gotoKeys = true;
    });
    gotoSel.addEventListener("pointerdown", function () { gotoKeys = false; });
    gotoSel.addEventListener("change", function () { if (!gotoKeys) gotoNow(); });
    gotoSel.addEventListener("blur", function () { if (gotoKeys) { gotoKeys = false; gotoSel.value = ""; } });

    /* ── Review screen ── */
    var rvStatus = null;
    function startReview(kind) {
      var list = kind === "unanswered" ? unansweredList() : kind === "marked" ? markedList() : range();
      if (!list.length) { if (rvStatus) rvStatus.textContent = kind === "marked" ? "No question is marked." : "Every question has an answer."; say(kind === "marked" ? "No question is marked." : "Every question has an answer."); return; }
      rv = { kind: kind, label: kind === "unanswered" ? "Reviewing unanswered" : kind === "marked" ? "Reviewing marked" : "Reviewing all", list: list, at: 0 };
      go(list[0], true);
    }
    function openReview(moveFocus) {
      if (state !== "item" && state !== "review") return;
      closeAll(); flush();
      rv = null; cur = null;
      setState("review");
      var un = unansweredList(), mk = markedList(), n = count();
      var rows = range().filter(function (i) { return un.indexOf(i) > -1 || mk.indexOf(i) > -1; });
      var h = el("h1.tbs-review__h", { tabindex: "-1", "data-tbq-focus": "" }, "Questions you skipped or marked");
      function rbtn(label, kind, off) { return el("button.tbs-rbtn", { type: "button", disabled: off, onclick: function () { startReview(kind); } }, label); }
      rvStatus = el("p.tbs-review__count", { role: "status" }, sessionName(x.blockIndex) + ": " + plural(n, "question") + ", " + un.length + " unanswered, " + mk.length + " marked.");
      var table = rows.length ? el("table.tbs-rtable", null,
        el("caption.tbq-vh", null, "Unanswered and marked questions"),
        el("thead", null, el("tr", null, el("th", { scope: "col" }, "Question"), el("th", { scope: "col" }, "Status"))),
        el("tbody", null, rows.map(function (i) {
          var u = un.indexOf(i) > -1, m = mk.indexOf(i) > -1, st = u && m ? "Unanswered and Marked" : u ? "Unanswered" : "Marked";
          return el("tr", null, el("th", { scope: "row" }, String(num(i))),
            el("td", null, el("button.tbs-rlink", { type: "button", "aria-label": "Question " + num(i) + ": " + st + ". Open this question", onclick: function () { rv = null; go(i, true); } }, st)));
        }))) : el("p.tbs-review__none", null, "Every question in this session has an answer and none is marked.");
      panel(".tbs-review", [h,
        el("ul.tbs-review__how", null,
          el("li", null, "To open one question, choose it in the table below."),
          el("li", null, el("strong", null, "Review Unanswered"), " steps through the questions that have no answer."),
          el("li", null, el("strong", null, "Review Marked"), " steps through the questions you marked."),
          el("li", null, el("strong", null, "Review All"), " steps through every question of the session."),
          el("li", null, "From a question, ", el("strong", null, "Review"), " brings you back here. ", el("strong", null, "Previous"), " opens the last question."),
          el("li", null, el("strong", null, "End"), " closes this session. A closed session cannot be opened again.")),
        el("div.tbs-review__btns", null, rbtn("Review Unanswered", "unanswered", !un.length), rbtn("Review Marked", "marked", !mk.length), rbtn("Review All", "all", false)),
        rvStatus, table]);
      drawBars(); drawClock();
      if (moveFocus) K.focus(h);
      say("Review screen. " + un.length + " unanswered, " + mk.length + " marked.");
    }

    /* ── Pause: the question is hidden, the session time keeps running ── */
    function pause() {
      if (state !== "item") return;
      closeAll(); flush();
      setState("paused"); cur = null;
      var left = el("strong.tbs-pause__clock"), h = el("h1.tbs-pause__h", { tabindex: "-1", "data-tbq-focus": "" }, "Paused");
      panel(".tbs-pause", [h,
        el("p.tbs-pause__msg", null, "You have paused the exam. Your session time keeps running while it is paused."),
        el("p", null, "Time remaining: ", left),
        el("button.tbs-rbtn.tbs-rbtn--lg", { type: "button", onclick: resume }, "Resume")]);
      liveTick = function () { left.textContent = clockText(remaining); };
      drawBars(); drawClock();
      K.focus(h);
      say("Exam paused. Your session time keeps running.");
    }
    function resume() {
      if (state !== "paused") return;
      liveTick = null;
      drawItem(true);
      say("Exam resumed. Question " + num(pos) + " of " + count() + ".");
      if (warnPending) { warnPending = false; timeWarning(); }
    }

    /* ── Lab Values panel ── */
    var labData = null, labTabId = "serum", labOpen = false, labSearch, labSI, labTabs = {}, labOut, labStatus;
    function buildLabs() {
      labSearch = el("input.tbs-labs__search", { type: "search", id: "tbs-labs-q", autocomplete: "off", placeholder: "Search" });
      labSI = el("input", { type: "checkbox", id: "tbs-labs-si" });
      labSI.checked = pref.si;
      labSI.addEventListener("change", function () { pref.si = labSI.checked; lsSave(pref); drawLabs(); });
      labSearch.addEventListener("input", ui.debounce(function () { drawLabs(true); }, 120));
      var tablist = el("div.tbs-labs__tabs", { role: "tablist", "aria-label": "Lab categories" });
      TABS.forEach(function (t) {
        var b = el("button.tbs-labs__tab", { type: "button", role: "tab", id: "tbs-tab-" + t.id, "aria-controls": "tbs-labs-panel", "aria-selected": "false", tabindex: "-1", onclick: function () { labTabId = t.id; drawLabs(true); } },
          el("span", null, t.label), el("span.tbs-labs__hit.tbq-vh"));
        b.addEventListener("keydown", function (e) {
          var i = TABS.indexOf(t);
          if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); var n = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length]; labTabId = n.id; drawLabs(true); K.focus(labTabs[n.id]); }
        });
        labTabs[t.id] = b; tablist.appendChild(b);
      });
      labOut = el("div.tbs-labs__panel#tbs-labs-panel", { role: "tabpanel", tabindex: "0" });
      labStatus = el("p.tbs-labs__status", { role: "status" });
      labs.appendChild(el("div.tbs-labs__head", null, el("h2.tbs-labs__title", null, "Lab Values"),
        el("button.tbs-x", { type: "button", "aria-label": "Close Lab Values", onclick: function () { toggleLabs(); } }, sicon("x", 16))));
      labs.appendChild(el("div.tbs-labs__bar", null,
        el("label.tbq-vh", { for: "tbs-labs-q" }, "Search lab values"), labSearch,
        el("label.tbs-labs__si", { for: "tbs-labs-si" }, labSI, el("span", null, "SI Reference Intervals"))));
      labs.appendChild(tablist);
      labs.appendChild(labStatus);
      labs.appendChild(labOut);
    }
    function labRows() {
      var tabs = { serum: [], csf: [], blood: [], urine: [] };
      (labData.groups || []).forEach(function (g) {
        (g.rows || []).forEach(function (r) {
          var t = labTab(g.title, r.name), list = tabs[t[0]], grp = list.filter(function (x2) { return x2.title === t[1]; })[0];
          if (!grp) { grp = { title: t[1], rows: [] }; list.push(grp); }
          grp.rows.push(r);
        });
      });
      return tabs;
    }
    function drawLabs(scroll) {
      if (!labData) return;
      var term = labSearch.value.trim().toLowerCase(), tabs = labRows(), counts = {};
      function hit(g, r) { return !!term && (r.name + " " + g.title).toLowerCase().indexOf(term) > -1; }
      TABS.forEach(function (t) {
        var n = 0; tabs[t.id].forEach(function (g) { g.rows.forEach(function (r) { if (hit(g, r)) n++; }); });
        counts[t.id] = n;
        var b = labTabs[t.id], on = t.id === labTabId;
        b.setAttribute("aria-selected", on ? "true" : "false");
        b.tabIndex = on ? 0 : -1;
        b.classList.toggle("has-hit", n > 0 && !on);
        b.lastChild.textContent = n ? " (" + n + " found)" : "";
      });
      var tab = TABS.filter(function (t) { return t.id === labTabId; })[0];
      labOut.setAttribute("aria-labelledby", "tbs-tab-" + tab.id);
      labOut.textContent = "";
      var tbody = el("tbody"), first = null;
      tabs[tab.id].forEach(function (g) {
        tbody.appendChild(el("tr.tbs-labs__grp", null, el("th", { scope: "colgroup", colspan: pref.si ? "3" : "2" }, g.title)));
        g.rows.forEach(function (r) {
          var h2 = hit(g, r), tr = el("tr" + (h2 ? ".is-hit" : ""), null, el("th", { scope: "row" }, r.name), el("td", null, r.us || ""), pref.si ? el("td", null, r.si || r.us || "") : null);
          if (h2 && !first) first = tr;
          tbody.appendChild(tr);
        });
      });
      labOut.appendChild(el("table.tbs-labs__table", null,
        el("thead", null, el("tr", null, el("th", { scope: "col" }, tab.head), el("th", { scope: "col" }, "Reference Range"), pref.si ? el("th", { scope: "col" }, "SI Reference Intervals") : null)),
        tbody));
      if (labData.note) labOut.appendChild(el("p.tbs-labs__note", null, labData.note));
      var others = TABS.filter(function (t) { return t.id !== labTabId && counts[t.id]; }).map(function (t) { return t.label; });
      labStatus.textContent = term ? (counts[labTabId] ? counts[labTabId] + " found in " + tab.label + "." : "Nothing found in " + tab.label + ".") + (others.length ? " Also found in: " + others.join(", ") + "." : "") : "";
      if (scroll && first) first.scrollIntoView({ block: "nearest" });
    }
    function loadLabs() {
      labOut.textContent = "";
      labOut.appendChild(el("p.tbs-labs__note", null, "Loading lab values…"));
      K.loadLabs().then(function (d) { labData = d; drawLabs(); }, function () {
        labOut.textContent = "";
        labOut.appendChild(el("p.tbs-labs__note", null, "The lab values could not be loaded. Check your connection, then close and open the panel again."));
      });
    }
    function toggleLabs() {
      if (!labOpen && state !== "item") return;
      if (!labOpen && helpOpen) closeHelp(false);
      labOpen = !labOpen;
      if (labOpen && !labSearch) buildLabs();
      labs.hidden = !labOpen;
      shell.classList.toggle("tbs--labs", labOpen);
      labsBtn.setAttribute("aria-expanded", labOpen ? "true" : "false");
      labsBtn.classList.toggle("is-active", labOpen);
      if (labOpen) { if (!labData) loadLabs(); else drawLabs(); K.focus(labSearch); say("Lab Values open."); }
      else { if (state === "item") K.focus(labsBtn); say("Lab Values closed."); }
    }

    /* ── Help: the tutorial as a pop-up over the item, display options, keyboard ── */
    var helpOpen = false;
    function setText(s) { pref.text = s; lsSave(pref); shell.style.setProperty("--tbs-text", String(s)); say("Text size " + Math.round(s * 100) + " percent."); }
    function setTheme(t) {
      pref.theme = t; lsSave(pref); shell.dataset.theme = theme();
      say(!t ? "Colours follow the app: " + (theme() === "dark" ? "dark." : "light.") : t === "dark" ? "Dark colours." : "Light colours.");
    }
    function choice(label, opts, isOn, pick) {
      var btns = [];
      function sync() { btns.forEach(function (b, i) { b.setAttribute("aria-pressed", isOn(opts[i][0]) ? "true" : "false"); }); }
      opts.forEach(function (o) { btns.push(el("button.tbs-chip", { type: "button", onclick: function () { pick(o[0]); sync(); } }, o[1])); });
      sync();
      return el("div.tbs-choice", { role: "group", "aria-label": label }, el("span.tbs-choice__l", { "aria-hidden": "true" }, label), el("span.tbs-choice__b", null, btns));
    }
    function drawHelp() {
      var sb = el("input", { type: "checkbox", id: "tbs-strikebtns" });
      sb.checked = strikeBtns();
      sb.addEventListener("change", function () {
        pref.strike = sb.checked; lsSave(pref); shell.classList.toggle("tbs--strikebtns", sb.checked);
        say(sb.checked ? "Strike buttons shown beside the options." : "Strike buttons hidden. Right-click, Ctrl + click and Shift + letter still strike out.");
      });
      var h = el("h2.tbs-help__h", { tabindex: "-1" }, "Help");
      helpBox.textContent = "";
      helpBox.appendChild(el("div.tbs-help__head", null, h, el("button.tbs-x", { type: "button", "aria-label": "Close Help", onclick: function () { closeHelp(true); } }, sicon("x", 16))));
      helpBox.appendChild(el("div.tbs-help__body", null,
        el("p.tbs-help__note", null, "The clock keeps running while Help is open. Press Help again, Close or Esc to return to the question."),
        featuresTable(),
        el("h3.tbs-help__sub", null, "Display"),
        choice("Text size", SIZES.map(function (s) { return [s, Math.round(s * 100) + "%"]; }), function (v) { return pref.text === v; }, setText),
        choice("Colours", [[null, "Same as the app"], ["default", "Light"], ["dark", "Dark"]], function (v) { return pref.theme === v; }, setTheme),
        el("label.tbs-check", { for: "tbs-strikebtns" }, sb, el("span", null, "Show a strike button beside each answer option")),
        el("h3.tbs-help__sub", null, "About this exam"),
        el("p", null, "This is TebScribe's own practice tool, not official exam software. The questions are original, were drafted with AI and are waiting for review by a physician. Your answers, marks and the time left are saved on this device as you go; if the page reloads, the session opens on the same question with the same time left."),
        el("p", null, "Once you choose an answer you can change it, but you cannot return the question to unanswered. End (on the review screen) closes the session for good."),
        el("table.tbs-keys", null, el("caption", null, "Keyboard"),
          el("thead", null, el("tr", null, el("th", { scope: "col" }, "Key"), el("th", { scope: "col" }, "What it does"))),
          el("tbody", null, KEYS.map(function (k) { return el("tr", null, el("th", { scope: "row" }, el("kbd", null, k[0])), el("td", null, k[1])); }))),
        el("div.tbs-help__foot", null,
          el("button.tbs-rbtn", { type: "button", onclick: function () { closeHelp(true); } }, "Close Help"),
          el("button.tbs-rbtn.tbs-rbtn--quiet", { type: "button", onclick: function () { closeHelp(false); ctx.go("/home"); } }, "Save and exit"))));
      return h;
    }
    function toggleHelp() { if (helpOpen) closeHelp(true); else openHelp(); }
    function openHelp() {
      if (state !== "item" && state !== "review") return;
      if (labOpen) toggleLabs();
      var h = drawHelp();
      helpOpen = true; helpBox.hidden = false; helpBox.scrollTop = 0;
      content.setAttribute("inert", "");
      helpBtn.setAttribute("aria-expanded", "true"); helpBtn.classList.add("is-active");
      K.focus(h); say("Help open. The clock keeps running.");
    }
    function closeHelp(refocus) {
      if (!helpOpen) return;
      helpOpen = false; helpBox.hidden = true; helpBox.textContent = "";
      content.removeAttribute("inert");
      helpBtn.setAttribute("aria-expanded", "false"); helpBtn.classList.remove("is-active");
      if (refocus) { K.focus(helpBtn); say("Help closed."); }
    }
    function closeAll() {
      if (helpOpen) closeHelp(false);
      if (labOpen) toggleLabs();
    }

    function timeWarning() {
      var t = CONFIG.warnMs >= 60000 ? plural(Math.round(CONFIG.warnMs / 60000), "minute") : plural(Math.round(CONFIG.warnMs / 1000), "second");
      dlg("Time warning", el("p", null, "Less than " + t + " remain in this session. When the time runs out the session closes and your answers are kept."), [{ label: "Return to the exam", kind: "primary", autofocus: true }], "red");
      say("Warning: less than " + t + " remain in this session.");
    }

    /* ── End ── */
    function openEnd() {
      if (state !== "review") return;
      flush();
      var open = unansweredList().length, k = x.blockIndex + 1, last = x.blockIndex >= x.blocks.length - 1;
      dlg(last && x.blocks.length === 1 ? "End the exam?" : "End session " + k + "?", el("div", null,
        el("p", null, open ? el("strong", null, (open === 1 ? "1 question has" : open + " questions have") + " no answer.") : "Every question in this session has an answer."),
        el("p", null, last ? "If you end now, the exam is finished and scored. You cannot reopen this session." : "If you end now, session " + k + " is closed. You cannot reopen it or change its answers.")),
        [{ label: last ? "End the exam" : "End session " + k, value: "end", kind: "primary" }, { label: "Go back", value: null, kind: "secondary", autofocus: true }], open ? "red" : "navy")
        .then(function (v) { if (v === "end") endNow(false); });
    }
    function endNow(auto) {
      if (ended || !timed()) return;
      flush(); closeModals(); closeAll();
      liveTick = null; rv = null; cur = null;
      var doneIdx = x.blockIndex;
      if (auto && Date.now() - endTried < 5000) return;   // a failed automatic close is tried again every 5 s, not every tick
      endTried = Date.now();
      var r = K.track(S.nextBlock(sid));
      if (!r.ok && r.persisted !== false) { ui.toast(r.message || "The session could not be closed.", { kind: "warning" }); return; }
      if (!r.done) {
        var fresh = S.getSession(sid);
        K.track(S.setBreak(sid, true));
        x = ses.exam = fresh.exam; x.onBreak = true;
        pos = fresh.position; remaining = fresh.timer.remainingMs; warned = remaining <= CONFIG.warnMs; warnPending = false;
        timedOut = auto ? doneIdx + 1 : 0;
        drawBetween(true);
        return;
      }
      ses.items = items;
      var f = K.track(S.finishSession(sid));
      if (!f.ok && !f.results) { ui.toast(f.message || "The exam could not be finished. Try again.", { kind: "error" }); return; }
      ended = true;
      if (auto) ui.toast("Time ran out for the last session. Your answers were saved.", { kind: "info", timeout: 8000 });
      ctx.go("/results/" + sid, { replace: true });
    }

    /* ── between sessions ── */
    function nextFacts() {
      var b = blk();
      return "Session " + (x.blockIndex + 1) + " has " + plural(b.end - b.start, "question") + " and " + spoken(remaining) + ". Its clock starts when you press Start.";
    }
    function drawBetween(moveFocus) {
      setState("between"); liveTick = null;
      var k = x.blockIndex, canBreak = !breakUsedUp && breakLeft > 1000;
      var h = el("h1.tbs-break__h", { tabindex: "-1", "data-tbq-focus": "" }, "Session " + k + " is closed");
      panel(".tbs-break", [el("p.tbs-brandline", null, BRAND), h,
        timedOut ? el("p.tbs-break__note", null, "Time ran out for session " + timedOut + ". Your answers were saved.") : null,
        breakUsedUp ? el("p.tbs-break__note", null, "Your break time is used up.") : null,
        el("p", null, "You cannot go back to session " + k + ". " + nextFacts()),
        canBreak ? el("p", null, "You may take a break first. Break time left: " + spoken(breakLeft) + ".") : null,
        el("div.tbs-break__btns", null,
          el("button.tbs-rbtn.tbs-rbtn--lg", { type: "button", onclick: startNext }, "Start session " + (k + 1)),
          canBreak ? el("button.tbs-rbtn.tbs-rbtn--lg.tbs-rbtn--gold", { type: "button", onclick: takeBreak }, "Take a break") : null)]);
      drawBars(); drawClock();
      if (moveFocus) { K.focus(h); say("Session " + k + " is closed. Start session " + (k + 1) + (canBreak ? " or take a break." : ".")); }
    }
    function takeBreak() {
      if (state !== "between" && state !== "break") return;
      setState("break");
      lastT = Date.now();
      var k = x.blockIndex, big = el("p.tbs-break__big", { role: "timer", "aria-live": "off" }), h = el("h1.tbs-break__h", { tabindex: "-1", "data-tbq-focus": "" }, "Break");
      panel(".tbs-break", [el("p.tbs-brandline", null, BRAND), h,
        el("p", null, "Break time remaining"), big,
        el("p.tbs-break__fine", null, "The break is optional and ends when you start session " + (k + 1) + ". It counts down while this page stays open, also in a background tab. " + nextFacts()),
        el("div.tbs-break__btns", null, el("button.tbs-rbtn.tbs-rbtn--lg", { type: "button", onclick: startNext }, "Start session " + (k + 1)))]);
      liveTick = function () { big.textContent = clockText(breakLeft); };
      drawBars(); drawClock();
      flush();
      K.focus(h); say("Break started. " + spoken(breakLeft) + " of break time left.");
    }
    function breakOver() {
      if (state !== "break") return;
      breakUsedUp = true; breakLeft = 0;
      flush();
      drawBetween(true);
      say("Your break time is used up. Start session " + (x.blockIndex + 1) + " when you are ready.");
    }
    function startNext() {
      if (state !== "between" && state !== "break") return;
      liveTick = null;
      K.track(S.setBreak(sid, false)); x.onBreak = false;
      timedOut = 0; rv = null;
      setState("item");
      lastT = Date.now();
      flush();
      drawItem(true);
      say("Session " + (x.blockIndex + 1) + " started. Question 1 of " + count() + ". Time remaining: " + spoken(remaining) + ".");
    }

    /* ── keyboard ── */
    var LET = "abcdefgh", map = {};
    LET.split("").forEach(function (L, i) {
      map[L] = function (e) {
        if (state !== "item" || !cur || helpOpen) return false;
        var c = cur.rows[i];
        if (!c) return false;
        if (e && e.shiftKey) { strike(c.id); return; }
        select(TBQ.multi.is(S.getQuestion(qid())) ? TBQ.multi.toggle(qst.selected, c.id) : c.id); K.focus(c.input);
        try { c.row.scrollIntoView({ block: "nearest" }); } catch (err) { /* old browser */ }
      };
    });
    map.PageDown = function () { (helpOpen ? helpBox : content).scrollBy(0, content.clientHeight * 0.85); };
    map.PageUp = function () { (helpOpen ? helpBox : content).scrollBy(0, -content.clientHeight * 0.85); };
    cleanups.push(ui.onKey(map));
    function onEsc(e) {
      if (e.key !== "Escape" && e.key !== "Esc") return;
      if (K.modalOpen()) return;
      if (helpOpen) { e.preventDefault(); closeHelp(true); }
      else if (labOpen) { e.preventDefault(); toggleLabs(); }
    }
    doc.addEventListener("keydown", onEsc);
    cleanups.push(function () { doc.removeEventListener("keydown", onEsc); });

    /* ── leaving ── */
    ctx.beforeLeave = function () {
      if (ended || state === "intro") return true;
      flush(); closeModals(); closeAll();
      holdClock++;
      var release = function (v) { holdClock = Math.max(0, holdClock - 1); lastT = Date.now(); return v; };
      return ui.confirm("Your answers and the time left are saved on this device. You can continue this exam later from Home. The session clock does not run while you are away.", { title: "Leave this exam?", okLabel: "Leave", cancelLabel: "Stay", focusCancel: true })
        .then(release, function () { release(); return true; });
    };

    /* ── first paint ── */
    try { K.loadLabs().catch(function () { /* fetched again when the panel opens */ }); } catch (e) { /* no fetch */ }
    var b0 = blk(), fresh0 = !elapsed && x.blockIndex === 0 && !x.onBreak && !ses.qids.some(function (id) { return seen(id); });
    if (pos < b0.start || pos >= b0.end) pos = b0.start;
    if (x.onBreak) {
      // between sessions: the break has started once some of its allowance is gone
      if (breakLeft <= 0 && x.breakTotalMs > 0) breakUsedUp = true;
      drawBetween(false);   // the break clock waits until the learner starts a break again
    } else if (fresh0) drawIntro(0);
    else drawItem(false);
    if (state === "item" && remaining <= 0) setTimeout(function () { if (ctx.isCurrent()) endNow(true); }, 0);

    return function cleanup() {
      if (!ended) flush();
      ended = true;
      closeModals();
      cleanups.forEach(function (fn) { try { fn(); } catch (e) { /* keep going */ } });
    };
  }

  TBQ.sim = { render: render, keys: KEYS, config: CONFIG };
})();
