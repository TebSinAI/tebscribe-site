/* sim.js — the exam-simulation screen (session mode "exam") for /IMG/practice/. Classic deferred script, loaded right
 * after exam.js. exam.js hands every exam-mode session to TBQ.sim.render(root, params, ctx, ses, kit) (kit = TBQ.examKit).
 * Styles: sim.css (tbs-*).
 *
 * The screen reproduces the LAYOUT and WORKFLOW of the computer-based exam interface the USMLE introduced in 2026
 * (spec: docs kept by the team; items tagged "official (tutorial)"), with the app's own name, icons and colours. Nothing
 * here may use an exam owner's name, logo or wording that suggests the simulation is official.
 *
 *   Left:   "Question Status" column (one row per item of the current block: dot = unanswered, flag = marked, pencil =
 *           note; current row highlighted; "Key" opens the legend). Navigation is by this column; there is no review
 *           screen.
 *   Top:    Item / Block box (opens the overview of the blocks) · Previous · "k / n" · Next · Lab Values · Notes ·
 *           Calculator | Settings (text size 100-200 %, Default / Dark theme, show or hide strikeout, Help, Save and Exit).
 *   Bottom: Block Time Remaining / Total Time Remaining box (opens the time details) · Lock · End Block (red x while items
 *           are unanswered, an arrow when every item has an answer).
 *   Item:   Mark Question, stem (drag to highlight in yellow, click a highlight to remove it), answer box with radio
 *           buttons, "A." labels and an "ab" strikeout button per choice (right-click strikes too; choosing a struck
 *           option clears its strike; an answer cannot be cleared back to unanswered), Proceed to Next Item.
 *           A long stem with a table uses the split layout (passage left, question right) on wide screens.
 *   Lab Values: right-docked panel (search, SI column, Serum / Cerebrospinal / Blood / Urine and BMI tabs).
 *   Notes / Calculator: small non-modal pop-ups at the bottom right.
 *   Lock:   the store has no free pause in exam mode, so Lock is an unscheduled break: the screen is hidden and the block
 *           clock keeps running. Five minutes without any input lock the screen the same way (30-second notice first).
 *   End Block: the two warning dialogs (all answered / incomplete with the count), then the between-blocks screen
 *           ("You have ended the block", Start Next Block / Take a Break, a 30-second countdown that starts a break,
 *           tables of break time, total time and the blocks). A break that runs past the pool is taken from the next
 *           block ("This block has reduced time"). Under 5 minutes left: one warning. At 0:00 the answer on screen is kept
 *           and the block closes.
 *
 * Data: everything goes through TBQ.store exactly as in the other modes (answer, elapsedMs, struck, highlights, flag,
 * note, position, tick every 5 s and on visibilitychange / pagehide, nextBlock, setBreak, finishSession). The display
 * preferences of this screen (text size, theme, strikeout buttons, SI column) are a per-device convenience kept in
 * localStorage "tbsg.v1.ui.sim" ({ text, theme, strike, si }; theme missing = follow the app theme); losing them changes nothing else.
 * Keyboard (TBQ.sim.keys, shown in the in-exam Help): Tab / Shift+Tab, Enter / Space, arrow keys within the answers,
 * letter keys answer, Esc closes a pop-up or menu, Page Up / Page Down scroll the item. No Alt shortcuts.
 * TBQ.sim.config { idleMs, idleWarnMs, autoBreakMs } exists so tests can shorten the timers.
 */
(function () {
  "use strict";
  var TBQ = (window.TBQ = window.TBQ || {});
  var ui = TBQ.ui, doc = document;
  if (!ui) return;
  var el = ui.el;
  var PREF_KEY = "tbsg.v1.ui.sim";
  var SIZES = [1, 1.25, 1.5, 2];
  var CONFIG = { idleMs: 300000, idleWarnMs: 30000, autoBreakMs: 30000 };
  var KEYS = [
    ["Tab / Shift + Tab", "Go to the next or previous button, link or field"],
    ["Enter or Space", "Press the button or link that has focus"],
    ["Arrow keys", "Move between the answer options (this also selects the option)"],
    ["Space", "Tick or untick a checkbox, or select a radio button"],
    ["A, B, C …", "Select that answer option"],
    ["Enter or Space on \"ab\"", "Strike the option out, or bring it back"],
    ["Esc", "Close a pop-up, panel or menu (a note you typed is kept)"],
    ["Enter in the Calculator", "Equals (digits and + − × ÷ can be typed)"],
    ["Page Up / Page Down", "Scroll the item"],
    ["Ctrl + / Ctrl − (Mac: Cmd)", "Make everything bigger or smaller (browser zoom)"]
  ];

  /* Own icons (24 px grid, stroke). */
  var P = {
    prev: "M14.5 6.5L9 12l5.5 5.5",
    next: "M9.5 6.5L15 12l-5.5 5.5",
    flask: "M9.5 3h5M10.5 3v6.2L5.6 17.6A2.3 2.3 0 0 0 7.6 21h8.8a2.3 2.3 0 0 0 2-3.4L13.5 9.2V3M7.8 14.5h8.4",
    pencil: "M15.5 4.5l4 4L9 19H5v-4zM13.5 6.5l4 4",
    calc: "M6.5 3h11a1.5 1.5 0 0 1 1.5 1.5v15a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3zM8 6.5h8v3H8zM8.5 13h.01M12 13h.01M15.5 13h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01",
    gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2.8l1.6 2.3 2.7-.6.6 2.7 2.3 1.6-1.2 2.5 1.2 2.5-2.3 1.6-.6 2.7-2.7-.6L12 21.2l-1.6-2.3-2.7.6-.6-2.7-2.3-1.6L6 12.7 4.8 10.2 7.1 8.6l.6-2.7 2.7.6z",
    caret: "M7 10l5 5 5-5",
    lock: "M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v10h-13zM12 15v2.5",
    endx: "M8.5 8.5l7 7M15.5 8.5l-7 7",
    endgo: "M9.5 7l7 5-7 5z",
    flag: "M6 21V4M6 4.5h11l-2.6 4 2.6 4H6",
    note: "M15.5 4.5l4 4L9 19H5v-4z",
    check: "M5 12.5l4.5 4.5L19 7.5",
    x: "M6 6l12 12M18 6L6 18"
  };
  function sicon(name, size, cls) {
    var NS = "http://www.w3.org/2000/svg", svg = doc.createElementNS(NS, "svg"), p = doc.createElementNS(NS, "path");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("width", size || 22); svg.setAttribute("height", size || 22);
    svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
    svg.setAttribute("class", "tbs-ic tbs-ic--" + name + (cls ? " " + cls : ""));
    p.setAttribute("d", P[name] || ""); svg.appendChild(p);
    return svg;
  }

  function lsPrefs() {
    var v = {};
    try { v = JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch (e) { v = {}; }
    if (!v || typeof v !== "object") v = {};
    // theme: "dark" | "default" when chosen in the screen's Settings; null = follow the app's theme (Settings > Theme),
    // which itself follows the device when set to automatic.
    return { text: SIZES.indexOf(v.text) > -1 ? v.text : 1, theme: v.theme === "dark" || v.theme === "default" ? v.theme : null, strike: v.strike !== false, si: v.si === true };
  }
  function appTheme() {
    var t = document.documentElement.getAttribute("data-theme");
    if (t === "dark") return "dark";
    if (t === "light") return "default";
    try { return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "default"; } catch (e) { return "default"; }
  }
  function lsSave(p) { try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch (e) { /* per-device convenience only */ } }

  function minSec(ms) {
    var s = Math.max(0, Math.round((ms || 0) / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return (h ? h + " hr " : "") + m + " min " + r + " sec";
  }
  function clockText(ms) { return ui.fmtTime(Math.ceil(Math.max(0, ms) / 1000) * 1000); }

  /* Lab tabs: data/labs.json groups mapped onto the four categories of the reference panel. */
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
    var limit = ses.timer.limitMs, remaining = ses.timer.remainingMs, elapsed = ses.timer.elapsedMs || 0;
    var breakLeft = x.breakRemainingMs || 0, over = 0;
    var state = "item", ended = false, cleanups = [], opened = [], warned5 = remaining <= 300000, warnPending = false;
    var pref = lsPrefs(), qst = null, cur = null, lastInput = Date.now(), idleNote = null, autoAt = 0, timedOutBlock = 0;

    function blk() { return x.blocks[x.blockIndex]; }
    function qid() { return ses.qids[pos]; }
    function item(id) { return items[id] || (items[id] = { selected: null, first: null, changes: 0, elapsedMs: 0, confidence: null }); }
    function has(id) { var it = items[id]; return !!it && it.selected != null; }
    function noteOf(id) { try { return S.questionStatus(id).note || ""; } catch (e) { return ""; } }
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
    function unanswered() { return range().filter(function (i) { return !has(ses.qids[i]); }).length; }
    function laterBlocksMs(from) { var t = 0, i; for (i = from; i < x.blocks.length; i++) t += x.blocks[i].limitMs || 0; return t; }
    function dayLeft() { return (state === "ended" || state === "break" ? laterBlocksMs(x.blockIndex) : remaining + laterBlocksMs(x.blockIndex + 1)) + breakLeft; }
    function dayTotal() { return laterBlocksMs(0) + (x.breakTotalMs || 0); }
    function dayUsed() { return elapsed + Math.max(0, (x.breakTotalMs || 0) - breakLeft) + over; }

    /* ── dialogs in the exam style (ui.modal with a coloured header) ── */
    function dlg(title, body, actions, tone, extra) {
      var m = modal(ui.modal({ title: title, body: body, actions: actions, wide: true }));
      var back = m.el.parentNode;
      back.classList.add("tbs-dlgwrap");
      if (theme() === "dark") back.classList.add("tbs-dlgwrap--dark");
      m.el.classList.add("tbs-dlg", "tbs-dlg--" + (tone || "blue"));
      if (extra) m.el.classList.add(extra);
      return m;
    }

    /* ── frame ── */
    function theme() { return pref.theme || appTheme(); }
    var shell = el("div.tbs", { dataset: { state: "item", theme: theme() } });
    // While no theme is chosen in this screen, follow the device / app theme as it changes.
    var mqDark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    function followTheme() { if (!pref.theme) shell.dataset.theme = appTheme(); }
    if (mqDark) { if (mqDark.addEventListener) mqDark.addEventListener("change", followTheme); else if (mqDark.addListener) mqDark.addListener(followTheme); }
    cleanups.push(function () { if (mqDark) { if (mqDark.removeEventListener) mqDark.removeEventListener("change", followTheme); else if (mqDark.removeListener) mqDark.removeListener(followTheme); } });
    shell.style.setProperty("--tbs-text", String(pref.text));
    shell.classList.toggle("tbs--nostrike", !pref.strike);

    var navList = el("ol.tbs-nav__list");
    var keyBtn = el("button.tbs-nav__key", { type: "button", onclick: openKey }, "Key");
    var nav = el("nav.tbs-nav", { "aria-label": "Question Status" }, el("h2.tbs-nav__h", null, "Question Status"), navList, keyBtn);

    function barBtn(cls, ic, label, fn, attrs) {
      var a = { type: "button", onclick: fn };
      for (var k in attrs || {}) a[k] = attrs[k];
      return el("button.tbs-btn" + (cls ? "." + cls : ""), a, el("span.tbs-btn__ic", null, sicon(ic, 24)), el("span.tbs-btn__l", null, label));
    }
    var infoItem = el("span"), infoBlock = el("span");
    var infoBtn = el("button.tbs-box.tbs-info", { type: "button", onclick: openOverview, "aria-haspopup": "dialog" }, el("span.tbs-box__l", null, infoItem), el("span.tbs-box__l", null, infoBlock));
    var prevBtn = barBtn("tbs-prev", "prev", "Previous", function () { go(pos - 1, false); });
    var nextBtn = barBtn("tbs-next", "next", "Next", function () { go(pos + 1, false); });
    var counter = el("span.tbs-count", { "aria-hidden": "true" });
    var labsBtn = barBtn("tbs-labsbtn", "flask", "Lab Values", toggleLabs, { "aria-expanded": "false", "aria-controls": "tbs-labs" });
    var notesBtn = barBtn("tbs-notesbtn", "pencil", "Notes", toggleNotes, { "aria-expanded": "false" });
    var calcBtn = barBtn("tbs-calcbtn", "calc", "Calculator", toggleCalc, { "aria-expanded": "false" });
    var setBtn = el("button.tbs-btn.tbs-setbtn", { type: "button", "aria-haspopup": "menu", "aria-expanded": "false", onclick: function () { menuOpen ? closeMenu(true) : openMenu(); } },
      el("span.tbs-btn__ic", null, sicon("gear", 24), sicon("caret", 14, "tbs-caret")), el("span.tbs-btn__l", null, "Settings"));
    var menu = el("div.tbs-menu", { role: "menu", "aria-label": "Settings", hidden: true });
    var top = el("header.tbs-top", null, infoBtn,
      el("div.tbs-top__mid", null, prevBtn, counter, nextBtn),
      el("div.tbs-top__tools", { role: "group", "aria-label": "Tools" }, labsBtn, notesBtn, calcBtn, el("span.tbs-div", { "aria-hidden": "true" }),
        el("div.tbs-setwrap", null, setBtn, menu)));

    var timeBlock = el("span"), timeDay = el("span"), timeWarn = el("span.tbs-box__warn", { hidden: true }, "!");
    var timeBtn = el("button.tbs-box.tbs-time", { type: "button", onclick: openTime, "aria-haspopup": "dialog" }, el("span.tbs-box__l", null, timeBlock), el("span.tbs-box__l", null, timeDay), timeWarn);
    var lockBtn = barBtn("tbs-lockbtn", "lock", "Lock", openLock);
    var endIc = el("span.tbs-btn__ic.tbs-endic");
    var endBtn = el("button.tbs-btn.tbs-end", { type: "button", onclick: openEnd }, endIc, el("span.tbs-btn__l", null, "End Block"));
    var bottom = el("footer.tbs-bottom", null, timeBtn, el("div.tbs-bottom__mid", null, lockBtn), endBtn);

    var warn = K.saveBanner();
    cleanups.push(warn.off);
    var content = el("main.tbs-content", { tabindex: "-1" });
    var labs = el("aside.tbs-labs#tbs-labs", { "aria-label": "Lab Values", hidden: true });
    var body = el("div.tbs-body", null, content, labs);
    var frame = el("div.tbs-frame", null, top, body, bottom);
    var pops = el("div.tbs-pops");
    var idleBar = el("div.tbs-idle", { role: "status", hidden: true });
    shell.appendChild(nav); shell.appendChild(frame); shell.appendChild(pops); shell.appendChild(idleBar);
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

    /* ── clock ── */
    var lastT = Date.now(), lastSave = Date.now(), shown = "";
    var holdClock = 0;   // > 0 while the "Leave this simulation?" question is open: the clock waits
    function running() { return !ended && !holdClock && doc.visibilityState !== "hidden" && ses.status !== "finished"; }
    function catchUp() {
      var now = Date.now(), dt = Math.max(0, Math.min(now - lastT, 1500));
      if (!running() || (state !== "item" && state !== "locked") || !dt) return;
      lastT = now; elapsed += dt;
      var ci = item(qid()); ci.elapsedMs = (ci.elapsedMs || 0) + dt; ci._dirty = 1;
      remaining = Math.max(0, remaining - dt);
    }
    function flush() {
      if (ended) return;
      catchUp();
      var id = qid(), it = items[id];
      if ((state === "item" || state === "locked") && it && it._dirty) { delete it._dirty; var r = K.track(S.recordAnswer(sid, id, { elapsedMs: it.elapsedMs })); if (r.item) items[id] = r.item; }
      K.track(S.tick(sid, { elapsedMs: elapsed, remainingMs: remaining, blockIndex: x.blockIndex, breakRemainingMs: breakLeft }), true);
      lastSave = Date.now();
    }
    function drawClock() {
      var b, d, t;
      if (state === "ended" || state === "break") { b = "Break Time Remaining: " + clockText(breakLeft); }
      else b = "Block Time Remaining: " + clockText(remaining);
      d = "Total Time Remaining: " + clockText(dayLeft());
      t = b + "|" + d;
      if (t !== shown) { shown = t; timeBlock.textContent = b; timeDay.textContent = d; }
      timeBtn.classList.toggle("is-low", state === "item" && remaining <= 300000);
      if (breakTick) breakTick();
    }
    var breakTick = null;
    function clock() {
      var now = Date.now(), dt = Math.max(0, Math.min(now - lastT, 1500));
      lastT = now;
      if (!running()) return;
      if (state === "ended" || state === "break") {
        if (breakLeft > 0) breakLeft = Math.max(0, breakLeft - dt); else over += dt;
        if (state === "ended" && autoAt && now >= autoAt) { autoAt = 0; takeBreak(); }
      } else {
        elapsed += dt;
        var it = item(qid()); it.elapsedMs = (it.elapsedMs || 0) + dt; it._dirty = 1;
        remaining = Math.max(0, remaining - dt);
        if (remaining <= 0) { drawClock(); endNow(true); return; }
        if (!warned5 && remaining <= 300000) { warned5 = true; if (state === "locked") warnPending = true; else timeWarning(); }
        idleCheck(now);
      }
      drawClock();
      if (now - lastSave >= 5000) flush();
    }
    var timerId = setInterval(clock, 250);
    function onVis() { if (doc.visibilityState === "hidden") flush(); else { lastT = Date.now(); lastInput = Date.now(); } }
    doc.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", flush);
    cleanups.push(function () { clearInterval(timerId); doc.removeEventListener("visibilitychange", onVis); window.removeEventListener("pagehide", flush); });

    /* ── inactivity: notice 30 s before, then the screen locks (the clock keeps running) ── */
    function onInput() { lastInput = Date.now(); if (idleNote) { idleNote = null; idleBar.hidden = true; } }
    ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"].forEach(function (ev) { doc.addEventListener(ev, onInput, { passive: true, capture: true }); });
    cleanups.push(function () { ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"].forEach(function (ev) { doc.removeEventListener(ev, onInput, { passive: true, capture: true }); }); });
    function idleCheck(now) {
      if (state !== "item") return;
      var idle = now - lastInput, warnAt = CONFIG.idleMs - CONFIG.idleWarnMs;
      if (idle >= CONFIG.idleMs) { idleNote = null; idleBar.hidden = true; closeModals(); lockScreen(true); return; }
      if (idle >= warnAt) {
        var s = Math.ceil((CONFIG.idleMs - idle) / 1000);
        idleNote = s; idleBar.hidden = false;
        idleBar.textContent = "The screen will lock in " + s + " second" + (s === 1 ? "" : "s") + " because nothing was pressed. Move the mouse or press a key to stay in the block.";
      }
    }

    /* ── status column ── */
    function drawNav() {
      var b = blk(), keep = nav.contains(doc.activeElement) && doc.activeElement.dataset ? doc.activeElement.dataset.i : null;
      navList.textContent = "";
      range().forEach(function (i, k) {
        var id = ses.qids[i], it = items[id] || {}, ans = has(id), note = noteOf(id), parts = ["Item " + (k + 1), ans ? "answered" : "unanswered"];
        if (it.flag) parts.push("marked");
        if (note) parts.push("has a note");
        var b2 = el("button.tbs-row" + (k % 2 ? ".is-alt" : "") + (i === pos ? ".is-cur" : ""), { type: "button", dataset: { i: String(i) }, "aria-label": parts.join(", "), "aria-current": i === pos ? "true" : null, onclick: function () { go(i, true); } },
          el("span.tbs-row__dot", { "aria-hidden": "true" }, ans ? "" : "•"),
          el("span.tbs-row__n", null, String(k + 1)),
          el("span.tbs-row__ic", { "aria-hidden": "true" }, it.flag ? sicon("flag", 15, "tbs-flagic") : null, note ? sicon("note", 15, "tbs-noteic") : null));
        if (note) b2.title = "Note: " + note;
        navList.appendChild(el("li", null, b2));
      });
      if (keep != null) { var again = navList.querySelector('[data-i="' + keep + '"]'); if (again) K.focus(again); }
      void b;
    }

    /* ── bars ── */
    function drawBars() {
      var b = blk(), n = b.end - b.start, k = pos - b.start + 1, open = unanswered();
      infoItem.textContent = "Item: " + k + " of " + n;
      infoBlock.textContent = "Block: " + (x.blockIndex + 1) + " of " + x.blocks.length;
      infoBtn.setAttribute("aria-label", "Item " + k + " of " + n + ", block " + (x.blockIndex + 1) + " of " + x.blocks.length + ". Open the exam overview");
      counter.textContent = k + " / " + n;
      prevBtn.disabled = state !== "item" || pos <= b.start;
      nextBtn.disabled = state !== "item" || pos >= b.end - 1;
      prevBtn.setAttribute("aria-label", "Previous item");
      nextBtn.setAttribute("aria-label", "Next item. Item " + k + " of " + n);
      endIc.textContent = "";
      endIc.appendChild(sicon(open ? "endx" : "endgo", 24));
      endBtn.classList.toggle("is-done", !open);
      endBtn.setAttribute("aria-label", "End Block" + (open ? ", " + open + " unanswered" : ", every item answered"));
      [labsBtn, notesBtn, calcBtn, endBtn, lockBtn, infoBtn].forEach(function (bt) { bt.disabled = state !== "item"; });
      setBtn.disabled = state === "locked";
    }

    /* ── the item ── */
    var hlStart = null;
    function drawItem(moveFocus) {
      var id = qid(), q = S.getQuestion(id), it = items[id] || {}, b = blk();
      state = "item"; shell.dataset.state = "item";
      content.textContent = "";
      content.appendChild(warn.el);
      var head = el("h1.tbq-vh.tbs-qhead", { tabindex: "-1", "data-tbq-focus": "" }, "Block " + (x.blockIndex + 1) + " of " + x.blocks.length + ", item " + (pos - b.start + 1) + " of " + (b.end - b.start));
      content.appendChild(head);
      if (!q) {
        content.appendChild(el("div.tbs-item", null, el("p", null, "This question is no longer in the question bank on this device. Go to the next item.")));
        cur = null;
      } else {
        qst = { selected: it.selected == null ? null : it.selected, struck: (it.struck || []).slice(), highlights: (it.highlights || []).slice() };
        cur = buildItem(q, id);
        content.appendChild(cur.el);
      }
      drawBars(); drawNav(); drawClock();
      content.scrollTop = 0;
      if (cur && cur.passage) cur.passage.scrollTop = 0;
      if (moveFocus) K.focus(head);
    }
    function buildItem(q, id) {
      var paras = K.splitParas(q.stem), split = !!q.table && paras.join(" ").length > 500;
      var stemBox = el("div.tbx-stem.tbs-stem"), leadBox = el("div.tbs-leadbox"), name = "tbs-c" + id.replace(/[^\w-]/g, ""), leadId = name + "-lead";
      function drawText() {
        stemBox.textContent = ""; leadBox.textContent = "";
        paras.forEach(function (t, i) { stemBox.appendChild(K.paraNode("p.tbx-para", t, i, qst.highlights, unmark)); });
        if (q.table) stemBox.appendChild(K.tableNode(q.table));
        var lead = K.paraNode("p.tbx-para.tbx-lead", q.lead, paras.length, qst.highlights, unmark);
        lead.id = leadId;
        leadBox.appendChild(lead);
      }
      var mark = el("input", { type: "checkbox", id: name + "-mark" });
      mark.checked = !!(items[id] && items[id].flag);
      mark.addEventListener("change", function () { setMark(mark.checked); });
      var markRow = el("div.tbs-markrow", null, el("label.tbs-mark", { for: name + "-mark" }, mark, sicon("flag", 18, "tbs-flagic"), el("span", null, "Mark Question")));
      var rows = [];
      var box = el("div.tbs-answers", { role: "radiogroup", "aria-labelledby": leadId });
      q.choices.forEach(function (c) {
        var input = el("input", { type: "radio", name: name, value: c.id, id: name + "-" + c.id });
        var sr = el("span.tbq-vh");
        var lab = el("label.tbs-opt__main", { for: name + "-" + c.id }, input, el("span.tbs-opt__letter", null, c.id + "."), sr, el("span.tbs-opt__text", null, c.text));
        var ab = el("button.tbs-ab", { type: "button", "aria-pressed": "false", "aria-label": "Strike out option " + c.id, title: "Strikeout" }, el("span.tbs-ab__g", { "aria-hidden": "true" }, "ab"));
        var row = el("div.tbs-opt", { dataset: { id: c.id } }, lab, ab);
        input.addEventListener("change", function () { if (input.checked) select(c.id); });
        ab.addEventListener("click", function () { strike(c.id); });
        lab.addEventListener("contextmenu", function (e) { e.preventDefault(); strike(c.id); });
        rows.push({ id: c.id, row: row, input: input, ab: ab, sr: sr });
        box.appendChild(row);
      });
      function sync() {
        rows.forEach(function (r) {
          var st = qst.struck.indexOf(r.id) > -1, sel = qst.selected === r.id;
          r.input.checked = sel;
          r.row.classList.toggle("is-selected", sel);
          r.row.classList.toggle("is-struck", st);
          r.sr.textContent = st ? "(struck out) " : "";
          r.ab.setAttribute("aria-pressed", st ? "true" : "false");
        });
      }
      var proceed = el("button.tbs-proceed", { type: "button", onclick: function () { if (pos >= blk().end - 1) openEnd(); else go(pos + 1, true); } }, "Proceed to Next Item");
      drawText(); sync();
      var qpart = el("div.tbs-qpart", null, markRow, split ? null : stemBox, leadBox, box, el("div.tbs-proceedrow", null, proceed));
      var passage = split ? el("div.tbs-passage", { tabindex: "0", role: "region", "aria-label": "Passage for this item" }, stemBox) : null;
      var root2 = el("div.tbx-q.tbs-item" + (split ? ".is-split" : ""), null, passage, qpart);
      return { el: root2, sync: sync, drawText: drawText, rows: rows, mark: mark, passage: passage, textBox: root2 };
    }
    function select(id) {
      if (state !== "item" || !cur || qst.selected === id) { if (cur) cur.sync(); return; }
      var patch = { selected: id, elapsedMs: item(qid()).elapsedMs };
      if (qst.struck.indexOf(id) > -1) { qst.struck = qst.struck.filter(function (s) { return s !== id; }); patch.struck = qst.struck; }
      save(patch);
      qst.selected = id; cur.sync(); drawNav(); drawBars();
      say("Option " + id + " selected.");
    }
    function strike(id) {
      if (state !== "item" || !cur) return;
      if (qst.selected === id) { say("Option " + id + " is your answer. Choose another option before striking it out."); return; }
      var on = qst.struck.indexOf(id) < 0;
      qst.struck = on ? qst.struck.concat([id]) : qst.struck.filter(function (s) { return s !== id; });
      save({ struck: qst.struck });
      cur.sync();
      say("Option " + id + (on ? " struck out." : " restored."));
    }
    function setMark(on) {
      var id = qid(), r = K.track(S.setFlag(sid, id, on));
      if (!r.ok && r.persisted !== false) { ui.toast(r.message || "That could not be saved.", { kind: "warning" }); if (cur) cur.mark.checked = !on; return; }
      item(id).flag = on;
      drawNav();
      say(on ? "Item marked." : "Mark removed.");
    }
    function unmark(p, s) {
      if (state !== "item" || !cur) return;
      qst.highlights = qst.highlights.filter(function (h) { return !(h.p === p && h.s === s); });
      save({ highlights: qst.highlights });
      cur.drawText();
      say("Highlight removed.");
    }
    // Drag over the text: highlighted in yellow when the mouse button is released.
    function onUp(e) {
      if (state !== "item" || !cur || (e && e.button > 0)) return;
      var r = K.captureSelection(cur.textBox);
      if (!r) return;
      qst.highlights = K.mergeHl(qst.highlights.concat(r));
      save({ highlights: qst.highlights });
      try { window.getSelection().removeAllRanges(); } catch (err) { /* ignore */ }
      cur.drawText();
      say("Text highlighted.");
    }
    content.addEventListener("mousedown", function (e) { hlStart = e.button === 0; });
    doc.addEventListener("mouseup", onUpDoc);
    function onUpDoc(e) { if (hlStart) { hlStart = false; setTimeout(function () { onUp(e); }, 0); } }
    content.addEventListener("touchend", function () { setTimeout(function () { onUp(null); }, 0); }, { passive: true });
    cleanups.push(function () { doc.removeEventListener("mouseup", onUpDoc); });

    function go(i, focusItem) {
      var b = blk();
      if (state !== "item" || i < b.start || i >= b.end || i === pos) return;
      saveNoteIfOpen();
      flush();
      var r = K.track(S.setPosition(sid, i));
      if (!r.ok && r.persisted !== false) { ui.toast(r.message || "That item cannot be opened.", { kind: "warning" }); return; }
      pos = i;
      drawItem(!!focusItem);
      if (notesOpen) fillNotes();
      say("Item " + (pos - b.start + 1) + " of " + (b.end - b.start) + ".");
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
        el("button.tbs-x", { type: "button", "aria-label": "Close Lab Values", onclick: function () { toggleLabs(); } }, sicon("x", 18))));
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
      if (state !== "item") return;
      labOpen = !labOpen;
      if (labOpen && !labSearch) buildLabs();
      labs.hidden = !labOpen;
      shell.classList.toggle("tbs--labs", labOpen);
      labsBtn.setAttribute("aria-expanded", labOpen ? "true" : "false");
      labsBtn.classList.toggle("is-active", labOpen);
      if (labOpen) { if (!labData) loadLabs(); else drawLabs(); K.focus(labSearch); say("Lab Values open."); }
      else { K.focus(labsBtn); say("Lab Values closed."); }
    }

    /* ── Notes pop-up (per item) ── */
    var notesOpen = false, notesBox = null, notesTa = null, notesFor = null, notesStatus = null, notesLater = null;
    function buildNotes() {
      notesTa = el("textarea.tbs-notes__ta", { id: "tbs-note", maxlength: "4000", rows: "5" });
      // Autosave: the note is written half a second after typing stops, so Esc or closing never loses it.
      notesLater = ui.debounce(function () { if (notesOpen && notesTa.value !== noteOf(notesFor)) { writeNote(notesTa.value); if (notesStatus) notesStatus.textContent = "Saved."; } }, 500);
      notesTa.addEventListener("input", function () { if (notesStatus) notesStatus.textContent = "Saving…"; notesLater(); });
      notesBox = el("section.tbs-pop.tbs-notes", { role: "dialog", "aria-label": "Notes", hidden: true },
        el("div.tbs-pop__head", null, el("h2.tbs-pop__title", null, "Notes"), el("button.tbs-x", { type: "button", "aria-label": "Close Notes (your note is kept)", onclick: function () { closeNotes(true); } }, sicon("x", 16))),
        el("label.tbq-vh", { for: "tbs-note" }, "Note for this item"), notesTa,
        notesStatus = el("p.tbs-notes__status", { role: "status" }, "Saved on this device as you type."),
        el("div.tbs-pop__row", null,
          el("button.tbs-pbtn.tbs-pbtn--blue", { type: "button", onclick: function () { closeNotes(true); } }, "Save and Close"),
          el("button.tbs-pbtn", { type: "button", onclick: deleteNote }, "Delete Note")));
      pops.appendChild(notesBox);
    }
    function fillNotes() { notesFor = qid(); notesTa.value = noteOf(notesFor); if (notesStatus) notesStatus.textContent = "Saved on this device as you type."; }
    function toggleNotes() { if (notesOpen) closeNotes(true); else openNotes(); }
    function openNotes() {
      if (state !== "item") return;
      if (!notesBox) buildNotes();
      fillNotes();
      notesOpen = true; notesBox.hidden = false; popOrder(notesBox);
      notesBtn.setAttribute("aria-expanded", "true"); notesBtn.classList.add("is-active");
      K.focus(notesTa);
    }
    function writeNote(text) {
      var r = K.track(S.setQuestionNote(notesFor, text));
      if (!r.ok && r.persisted !== false) ui.toast(r.message || "The note could not be saved.", { kind: "warning" });
      drawNav();
    }
    function saveNoteIfOpen() { if (notesLater) notesLater.cancel(); if (notesOpen && notesTa.value !== noteOf(notesFor)) writeNote(notesTa.value); }
    function closeNotes(doSave) {
      if (!notesOpen) return;
      if (notesLater) notesLater.cancel();
      if (doSave && notesTa.value !== noteOf(notesFor)) { writeNote(notesTa.value); say(notesTa.value.trim() ? "Note saved." : "Note removed."); }
      notesOpen = false; notesBox.hidden = true;
      notesBtn.setAttribute("aria-expanded", "false"); notesBtn.classList.remove("is-active");
      K.focus(notesBtn);
    }
    function deleteNote() { if (notesLater) notesLater.cancel(); notesTa.value = ""; writeNote(""); say("Note deleted."); closeNotes(false); }

    /* ── Calculator pop-up ── */
    var calcOpen = false, calcBox = null, calcScreen = null, calc = { cur: "0", acc: null, op: null, fresh: true, mem: 0 };
    function cfmt(v) { if (!isFinite(v)) return "Error"; var s = String(parseFloat(v.toPrecision(12))); return s.length > 14 ? v.toExponential(6) : s; }
    function cval() { var v = parseFloat(calc.cur); return isNaN(v) ? 0 : v; }
    function ccalc() { var a = calc.acc, b = cval(); return calc.op === "+" ? a + b : calc.op === "-" ? a - b : calc.op === "*" ? a * b : b === 0 ? NaN : a / b; }
    function press(k) {
      var c = calc;
      if (c.cur === "Error" && k !== "C") { c.cur = "0"; c.acc = null; c.op = null; c.fresh = true; }
      if (/^\d$/.test(k)) { if (c.fresh) { c.cur = k; c.fresh = false; } else if (c.cur.replace(/\D/g, "").length < 12) c.cur = c.cur === "0" ? k : c.cur + k; }
      else if (k === ".") { if (c.fresh) { c.cur = "0."; c.fresh = false; } else if (c.cur.indexOf(".") < 0) c.cur += "."; }
      else if (k === "C") { c.cur = "0"; c.acc = null; c.op = null; c.fresh = true; }
      else if (k === "back") { if (!c.fresh) { c.cur = c.cur.length > 1 && c.cur !== "-0" ? c.cur.slice(0, -1) : "0"; if (c.cur === "-") c.cur = "0"; } }
      else if (k === "neg") { if (c.cur !== "0") c.cur = c.cur.charAt(0) === "-" ? c.cur.slice(1) : "-" + c.cur; }
      else if (k === "sqrt") { c.cur = cfmt(Math.sqrt(cval())); c.fresh = true; }
      else if (k === "inv") { c.cur = cfmt(cval() === 0 ? NaN : 1 / cval()); c.fresh = true; }
      else if (k === "M+") { c.mem += cval(); c.fresh = true; }
      else if (k === "MR") { c.cur = cfmt(c.mem); c.fresh = true; }
      else if (k === "MC") { c.mem = 0; }
      else if (k === "=") { if (c.op !== null) { c.cur = cfmt(ccalc()); c.acc = null; c.op = null; c.fresh = true; } }
      else { if (c.op !== null && !c.fresh) { c.acc = ccalc(); c.cur = cfmt(c.acc); } else c.acc = cval(); c.op = k; c.fresh = true; }
      calcScreen.textContent = c.cur;
    }
    function buildCalc() {
      calcScreen = el("output.tbs-calc__screen", { tabindex: "0", "aria-live": "polite", "aria-atomic": "true", "aria-label": "Calculator display" }, "0");
      var KEYS2 = [["M+", "M+", "Add to memory", "mem"], ["MR", "MR", "Recall memory", "mem"], ["MC", "MC", "Clear memory", "mem"], ["C", "C", "Clear", "clr"],
        ["neg", "±", "Change sign", "op"], ["sqrt", "√", "Square root", "op"], ["inv", "1/x", "Reciprocal", "op"], ["/", "÷", "Divide", "op"],
        ["7"], ["8"], ["9"], ["*", "×", "Multiply", "op"], ["4"], ["5"], ["6"], ["-", "−", "Subtract", "op"],
        ["1"], ["2"], ["3"], ["+", "+", "Add", "op"], ["0", "0", null, "wide"], [".", ".", "Decimal point"], ["=", "=", "Equals", "eq"]];
      var pad = el("div.tbs-calc__keys", null, KEYS2.map(function (k) {
        return el("button.tbs-calc__key" + (k[3] ? ".tbs-calc__key--" + k[3] : ""), { type: "button", "aria-label": k[2] || null, onclick: function () { press(k[0]); } }, k[1] || k[0]);
      }));
      calcBox = el("section.tbs-pop.tbs-calc", { role: "dialog", "aria-label": "Calculator", hidden: true },
        el("div.tbs-pop__head", null, el("h2.tbs-pop__title", null, "Calculator"), el("button.tbs-x", { type: "button", "aria-label": "Close Calculator", onclick: function () { toggleCalc(); } }, sicon("x", 16))),
        calcScreen, pad);
      // Typing on the keyboard moves the focus to the display, so Enter then means "equals" (not the button that
      // happened to have focus, such as C). Enter on a button still presses that button.
      calcBox.addEventListener("keydown", function (e) {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        var k = e.key, onBtn = e.target && e.target.tagName === "BUTTON";
        if (/^\d$/.test(k) || k === "." || k === "+" || k === "-" || k === "*" || k === "/" || k === "x" || k === "X") press(k === "x" || k === "X" ? "*" : k);
        else if (k === ",") press(".");
        else if (k === "=" || (k === "Enter" && !onBtn)) press("=");
        else if (k === "Backspace") press("back");
        else if (k === "c" || k === "C" || k === "Delete") press("C");
        else if (k === "(" || k === ")") { say("This calculator has no brackets. Work out the part in brackets first, then use the result."); }
        else return;
        e.preventDefault(); e.stopPropagation();
        if (onBtn && k !== "Enter") K.focus(calcScreen);
      });
      pops.appendChild(calcBox);
    }
    function toggleCalc() {
      if (!calcOpen && state !== "item") return;
      if (!calcBox) buildCalc();
      calcOpen = !calcOpen;
      calcBox.hidden = !calcOpen;
      calcBtn.setAttribute("aria-expanded", calcOpen ? "true" : "false"); calcBtn.classList.toggle("is-active", calcOpen);
      if (calcOpen) { popOrder(calcBox); K.focus(calcScreen); } else K.focus(calcBtn);
    }
    var popStack = [];
    function popOrder(n) { popStack = popStack.filter(function (p) { return p !== n; }); popStack.push(n); }

    /* ── Settings menu ── */
    var menuOpen = false;
    function menuItem(label, role, fn, o) {
      o = o || {};
      var a = { type: "button", role: role || "menuitem", tabindex: "-1", onclick: fn };
      if (o.checked != null) a["aria-checked"] = o.checked ? "true" : "false";
      if (o.sub) { a["aria-haspopup"] = "menu"; a["aria-expanded"] = "false"; }
      return el("button.tbs-menu__item" + (o.sub ? ".has-sub" : ""), a, el("span", null, label), o.sub ? el("span.tbs-menu__arrow", { "aria-hidden": "true" }, "▸") : o.checked ? el("span.tbs-menu__mark", { "aria-hidden": "true" }, "✓") : null);
    }
    function drawMenu() {
      menu.textContent = "";
      function sub(label, kids) {
        var list = el("div.tbs-menu__sub", { role: "menu", "aria-label": label, hidden: true }, kids);
        var b = menuItem(label, "menuitem", function () { var open = list.hidden; closeSubs(); list.hidden = !open; b.setAttribute("aria-expanded", open ? "true" : "false"); if (open) K.focus(list.querySelector("button")); }, { sub: true });
        return el("div.tbs-menu__grp", null, b, list);
      }
      menu.appendChild(sub("Resize Text", SIZES.map(function (s) {
        return menuItem(Math.round(s * 100) + "%" + (s === 1 ? " (default)" : ""), "menuitemradio", function () { setText(s); }, { checked: pref.text === s });
      })));
      menu.appendChild(sub("Color Theme", [
        menuItem("Same as the app (" + (appTheme() === "dark" ? "dark" : "light") + ")", "menuitemradio", function () { setTheme(null); }, { checked: !pref.theme }),
        menuItem("Default", "menuitemradio", function () { setTheme("default"); }, { checked: pref.theme === "default" }),
        menuItem("Dark Theme", "menuitemradio", function () { setTheme("dark"); }, { checked: pref.theme === "dark" })]));
      menu.appendChild(menuItem("Show/Hide Strikeout", "menuitemcheckbox", function () { pref.strike = !pref.strike; lsSave(pref); shell.classList.toggle("tbs--nostrike", !pref.strike); closeMenu(true); say(pref.strike ? "Strikeout buttons shown." : "Strikeout buttons hidden. Right-click still strikes out."); }, { checked: pref.strike }));
      menu.appendChild(menuItem("Help", "menuitem", function () { closeMenu(false); openHelp(); }));
      menu.appendChild(el("div.tbs-menu__sep", { role: "separator" }));
      menu.appendChild(menuItem("Save and Exit", "menuitem", function () { closeMenu(false); ctx.go("/home"); }));
    }
    function closeSubs() { Array.prototype.forEach.call(menu.querySelectorAll(".tbs-menu__sub"), function (s) { s.hidden = true; }); Array.prototype.forEach.call(menu.querySelectorAll(".has-sub"), function (b) { b.setAttribute("aria-expanded", "false"); }); }
    function openMenu() {
      if (state === "locked") return;
      drawMenu(); menu.hidden = false; menuOpen = true;
      setBtn.setAttribute("aria-expanded", "true"); setBtn.classList.add("is-active");
      K.focus(menu.querySelector("button"));
    }
    function closeMenu(refocus) {
      if (!menuOpen) return;
      menu.hidden = true; menuOpen = false;
      setBtn.setAttribute("aria-expanded", "false"); setBtn.classList.remove("is-active");
      if (refocus) K.focus(setBtn);
    }
    menu.addEventListener("keydown", function (e) {
      var list = Array.prototype.filter.call(menu.querySelectorAll("button"), function (b) { return b.offsetParent !== null; }), i = list.indexOf(doc.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); var n = list[(i + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length]; K.focus(n); }
      else if (e.key === "ArrowRight" && doc.activeElement.classList.contains("has-sub")) { e.preventDefault(); doc.activeElement.click(); }
      else if (e.key === "ArrowLeft") { var s = doc.activeElement.closest(".tbs-menu__sub"); if (s) { e.preventDefault(); s.hidden = true; var b = s.previousSibling; b.setAttribute("aria-expanded", "false"); K.focus(b); } }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
      else if (e.key === "Tab") closeMenu(false);
    });
    function outside(e) {
      if (menuOpen && !menu.contains(e.target) && !setBtn.contains(e.target)) closeMenu(false);
    }
    doc.addEventListener("pointerdown", outside, true);
    cleanups.push(function () { doc.removeEventListener("pointerdown", outside, true); });
    function setText(s) {
      pref.text = s; lsSave(pref); shell.style.setProperty("--tbs-text", String(s));
      closeMenu(true); say("Text size " + Math.round(s * 100) + " percent.");
    }
    function setTheme(t) {
      pref.theme = t; lsSave(pref); shell.dataset.theme = theme();
      closeMenu(true); say(!t ? "Theme follows the app: " + (theme() === "dark" ? "dark." : "light.") : t === "dark" ? "Dark theme." : "Default theme.");
    }

    /* ── information pop-ups ── */
    function infoTable(rows) { return el("table.tbs-itable", null, el("tbody", null, rows.map(function (r) { return el("tr", null, el("th", { scope: "row" }, r[0]), el("td", null, r[1])); }))); }
    function overviewTable() {
      return el("table.tbs-otable", null, el("caption.tbq-vh", null, "Blocks of this simulation"),
        el("thead.tbq-vh", null, el("tr", null, el("th", { scope: "col" }, "Done"), el("th", { scope: "col" }, "Block"), el("th", { scope: "col" }, "Type"), el("th", { scope: "col" }, "Length"), el("th", { scope: "col" }, "Items"))),
        el("tbody", null, x.blocks.map(function (b, i) {
          var done = b.status === "done";
          return el("tr" + (i === x.blockIndex && state === "item" ? ".is-cur" : ""), null,
            el("td.tbs-otable__ok", null, done ? sicon("check", 16) : null, el("span.tbq-vh", null, done ? "Completed" : i === x.blockIndex && state === "item" ? "Current" : "Not started")),
            el("td", null, String(i + 1)), el("td", null, "Exam Block"), el("td", null, minSec(b.limitMs)), el("td", null, (b.end - b.start) + " items"));
        })));
    }
    function openOverview() { if (state !== "item") return; dlg("Exam Overview", overviewTable(), [{ label: "Close", kind: "primary" }], "info"); }
    function openTime() {
      if (state !== "item") return;
      var b = blk();
      dlg("Time Information", el("div.tbs-timeinfo", null,
        el("h3", null, "Block Time Information"),
        infoTable([["Block:", (x.blockIndex + 1) + " of " + x.blocks.length], ["Time Remaining:", minSec(remaining)], ["Elapsed Time:", minSec(Math.max(0, (b.limitMs || 0) - remaining))], ["Length of Block:", minSec(b.limitMs)]]),
        el("h3", null, "Total Time Information"),
        infoTable([["Time Remaining:", minSec(dayLeft())], ["Elapsed Time:", minSec(dayUsed())], ["Total Time:", minSec(dayTotal())], ["Break Time Remaining:", minSec(breakLeft)]])),
        [{ label: "Close", kind: "primary" }], "info");
    }
    function openKey() {
      if (state !== "item") return;
      dlg("Key", el("ul.tbs-legend", null,
        el("li", null, el("span.tbs-legend__ic", null, "•"), "Unanswered item"),
        el("li", null, el("span.tbs-legend__ic", null, sicon("flag", 16, "tbs-flagic")), "Marked item"),
        el("li", null, el("span.tbs-legend__ic", null, sicon("note", 16, "tbs-noteic")), "Item with a note (point at the pencil to read it)"),
        el("li", null, el("span.tbs-legend__ic.tbs-legend__cur", null, "3"), "The item on screen")),
        [{ label: "Close", kind: "primary" }], "info");
    }
    function openHelp() {
      dlg("Help: using the simulation screen", el("div.tbs-help", null,
        el("p", null, "This screen follows the layout of the computer-based USMLE exams so you can practise the workflow. It is TebScribe's own practice tool, not the official software. Your answers, marks, highlights and notes are saved on this device as you go; if the page reloads, the block opens on the same item with the same time left."),
        el("ul", null,
          el("li", null, "Question Status (left): select a number to go to that item. A dot means unanswered, a flag means marked, a pencil means a note."),
          el("li", null, "Highlight: drag over text in the item. Click highlighted text to remove it."),
          el("li", null, "Strikeout: right-click an option, or use its \"ab\" button. Choosing an option clears its strikeout."),
          el("li", null, "Once you choose an answer you can change it, but you cannot return the item to unanswered."),
          el("li", null, "End Block closes the block for good. Time left over in a block is not added to your break."),
          el("li", null, "Lock hides the screen. The block clock keeps running, as in an unscheduled break.")),
        el("table.tbs-itable.tbs-keys", null, el("caption", null, "Keyboard"),
          el("thead", null, el("tr", null, el("th", { scope: "col" }, "Key"), el("th", { scope: "col" }, "What it does"))),
          el("tbody", null, KEYS.map(function (k) { return el("tr", null, el("th", { scope: "row" }, el("kbd", null, k[0])), el("td", null, k[1])); })))),
        [{ label: "Close", kind: "primary" }], "info", "tbs-dlg--help");
    }
    function timeWarning() {
      dlg("Block Time Warning", el("p", null, "This block will end in less than 5 minutes."), [{ label: "Return to Exam", kind: "primary", autofocus: true }], "red");
      say("Warning: this block will end in less than 5 minutes.");
    }

    /* ── Lock: an unscheduled break, the clock keeps running ── */
    function openLock() {
      if (state !== "item") return;
      dlg("Unscheduled Break Warning", el("div", null,
        el("p", null, "You are about to lock the screen and take a break that is not one of the scheduled breaks between blocks."),
        el("p", null, el("strong", null, "The block clock keeps running while the screen is locked."))),
        [{ label: "Lock Screen", value: "lock", kind: "danger" }, { label: "Return to Exam", value: null, kind: "secondary", autofocus: true }], "red")
        .then(function (v) { if (v === "lock") lockScreen(false); });
    }
    var lockClock = null;
    function lockScreen(idle) {
      if (state !== "item") return;
      saveNoteIfOpen(); closeAll();
      flush();
      state = "locked"; shell.dataset.state = "locked";
      lockClock = el("strong.tbs-lock__clock");
      var h = el("h1.tbs-lock__h", { tabindex: "-1", "data-tbq-focus": "" }, "Screen locked");
      content.textContent = "";
      content.appendChild(el("div.tbs-panel.tbs-lock", null, el("div.tbs-lock__ic", null, sicon("lock", 40)), h,
        el("p", null, idle ? "The screen locked because nothing was pressed for 5 minutes." : "You locked the screen."),
        el("p", null, "The block clock is still running. Block time remaining: ", lockClock),
        el("button.tbs-pbtn.tbs-pbtn--blue.tbs-pbtn--lg", { type: "button", onclick: unlock }, "Continue")));
      breakTick = function () { if (lockClock) lockClock.textContent = clockText(remaining); };
      drawBars(); drawClock();
      K.focus(h);
      say("Screen locked. The block clock keeps running.");
    }
    function unlock() {
      breakTick = null; lockClock = null; lastInput = Date.now();
      drawItem(true);
      if (warnPending) { warnPending = false; timeWarning(); }
    }
    function closeAll() {
      closeMenu(false);
      if (notesOpen) closeNotes(true);
      if (calcOpen) toggleCalc();
      if (labOpen) toggleLabs();
    }

    /* ── End Block ── */
    function openEnd() {
      if (state !== "item") return;
      saveNoteIfOpen(); flush();
      var open = unanswered(), m;
      if (open) m = dlg("Warning - This block is incomplete!", el("div", null, el("p", null, "Number of unanswered items in this block: " + open), el("p", null, "If you end this block you will not be able to return.")),
        [{ label: "End Block", value: "end", kind: "primary" }, { label: "Remain in Block", value: null, kind: "secondary", autofocus: true }], "red");
      else m = dlg("Warning - You are about to end the block.", el("p", null, "If you end this block you will not be able to return."),
        [{ label: "End Block", value: "end", kind: "primary" }, { label: "Remain in Block", value: null, kind: "secondary", autofocus: true }], "blue");
      m.then(function (v) { if (v === "end") endNow(false); });
    }
    function endNow(auto) {
      if (ended || (state !== "item" && state !== "locked")) return;
      saveNoteIfOpen(); flush(); closeModals(); closeAll();
      breakTick = null;
      var doneIdx = x.blockIndex;
      var r = K.track(S.nextBlock(sid));
      if (!r.ok && r.persisted !== false) { ui.toast(r.message || "The block could not be closed.", { kind: "warning" }); return; }
      if (!r.done) {
        var fresh = S.getSession(sid);
        K.track(S.setBreak(sid, true));
        x = ses.exam = fresh.exam; x.onBreak = true;
        pos = fresh.position; limit = fresh.timer.limitMs; remaining = fresh.timer.remainingMs; warned5 = remaining <= 300000;
        timedOutBlock = auto ? doneIdx + 1 : 0;
        drawEnded(true);
        return;
      }
      ses.items = items;
      var f = K.track(S.finishSession(sid));
      if (!f.ok && !f.results) { ui.toast(f.message || "The simulation could not be finished. Try again.", { kind: "error" }); return; }
      ended = true;
      if (auto) ui.toast("Time ran out for the last block. Your answers were saved.", { kind: "info", timeout: 8000 });
      ctx.go("/results/" + sid, { replace: true });
    }

    /* ── between blocks ── */
    function tables() {
      var nextB = blk();
      return el("div.tbs-btables", null,
        el("section", null, el("h2.tbs-th", null, "Break Time Information"), infoTable([["Length of Next Block:", minSec(remaining < nextB.limitMs ? remaining : nextB.limitMs)], ["Break Time Remaining:", el("span.tbs-live-break", null, minSec(breakLeft))]])),
        el("section", null, el("h2.tbs-th", null, "Total Time Information"), infoTable([["Time Remaining:", el("span.tbs-live-day", null, minSec(dayLeft()))], ["Elapsed Time:", el("span.tbs-live-used", null, minSec(dayUsed()))], ["Total Time:", minSec(dayTotal())]])),
        el("section", null, el("h2.tbs-th", null, "Exam Overview"), overviewTable()));
    }
    function liveTables(box) {
      var a = box.querySelector(".tbs-live-break"), b = box.querySelector(".tbs-live-day"), c = box.querySelector(".tbs-live-used");
      if (a) a.textContent = minSec(breakLeft) + (over ? " (over by " + clockText(over) + ")" : "");
      if (b) b.textContent = minSec(dayLeft());
      if (c) c.textContent = minSec(dayUsed());
    }
    function drawEnded(moveFocus) {
      state = "ended"; shell.dataset.state = "ended";
      var k = x.blockIndex, h = el("h1.tbs-break__h", { tabindex: "-1", "data-tbq-focus": "" }, "You have ended the block");
      var cd = el("strong"), startB = el("button.tbs-pbtn.tbs-pbtn--blue", { type: "button", onclick: startNext }, "Start Next Block");
      var breakB = el("button.tbs-pbtn.tbs-pbtn--amber", { type: "button", onclick: takeBreak }, "Take a Break");
      autoAt = Date.now() + CONFIG.autoBreakMs;
      var box = el("div.tbs-panel.tbs-break", null, h,
        timedOutBlock ? el("p.tbs-break__note", null, "Time ran out for block " + timedOutBlock + ". The answers on screen were saved.") : null,
        el("div.tbs-break__btns", null, startB, breakB),
        el("p.tbs-break__auto", { role: "timer" }, "If you do not make a selection in ", cd, " the system will start a break."),
        tables());
      content.textContent = ""; content.appendChild(box);
      breakTick = function () { var s = Math.max(0, Math.ceil((autoAt - Date.now()) / 1000)); cd.textContent = s + (s === 1 ? " second," : " seconds,"); liveTables(box); };
      drawBars(); drawClock(); content.scrollTop = 0;
      if (moveFocus) { K.focus(h); say("You have ended block " + k + ". Start the next block or take a break. A break starts by itself in 30 seconds."); }
    }
    function takeBreak() {
      if (state !== "ended" && state !== "break") return;
      autoAt = 0;
      state = "break"; shell.dataset.state = "break";
      var big = el("p.tbs-break__big", { role: "timer", "aria-live": "off" }), h = el("h1.tbs-break__h", { tabindex: "-1", "data-tbq-focus": "" }, "Break");
      var box = el("div.tbs-panel.tbs-break", null, h,
        el("p", null, "Break time remaining"), big,
        el("p.tbs-break__fine", null, "Break time is one pool for the whole simulation and counts down only while this screen is open. If you go over it, the extra time is taken from the next block."),
        el("div.tbs-break__btns", null, el("button.tbs-pbtn.tbs-pbtn--blue", { type: "button", onclick: startNext }, "Start Next Block")),
        tables());
      content.textContent = ""; content.appendChild(box);
      breakTick = function () { big.textContent = breakLeft > 0 ? clockText(breakLeft) : "0:00 (over by " + clockText(over) + ")"; big.classList.toggle("is-over", breakLeft <= 0); liveTables(box); };
      drawBars(); drawClock(); content.scrollTop = 0;
      K.focus(h); say("Break started. " + clockText(breakLeft) + " of break time left.");
    }
    function startNext() {
      if (state !== "ended" && state !== "break") return;
      autoAt = 0; breakTick = null;
      K.track(S.setBreak(sid, false)); x.onBreak = false;
      var cut = 0;
      if (over > 0) { cut = Math.min(over, remaining - 1000); remaining = Math.max(1000, remaining - over); over = 0; warned5 = remaining <= 300000; }
      flush(); lastT = Date.now(); lastInput = Date.now();
      timedOutBlock = 0;
      drawItem(true);
      say("Block " + (x.blockIndex + 1) + " started.");
      if (cut > 0) dlg("This block has reduced time!", el("p", null, "You went over your break time. The extra " + clockText(cut) + " was taken from this block: you have " + clockText(remaining) + " for this block."),
        [{ label: "Return to Exam", kind: "primary", autofocus: true }], "red");
      timeWarn.hidden = cut <= 0;
    }

    /* ── keyboard ── */
    var LET = "abcdefgh", map = {};
    LET.split("").forEach(function (L, i) {
      map[L] = function () {
        if (state !== "item" || !cur || menuOpen) return false;
        var c = cur.rows[i];
        if (!c) return false;
        select(c.id); K.focus(c.input);
        try { c.row.scrollIntoView({ block: "nearest" }); } catch (e) { /* old browser */ }
      };
    });
    map.PageDown = function () { if (state === "item" && cur && cur.passage && cur.passage.contains(doc.activeElement)) return false; content.scrollBy(0, content.clientHeight * 0.85); };
    map.PageUp = function () { if (state === "item" && cur && cur.passage && cur.passage.contains(doc.activeElement)) return false; content.scrollBy(0, -content.clientHeight * 0.85); };
    cleanups.push(ui.onKey(map));
    function onEsc(e) {
      if (e.key !== "Escape" && e.key !== "Esc") return;
      if (K.modalOpen()) return;
      if (menuOpen) { e.preventDefault(); closeMenu(true); return; }
      var inPop = popStack.filter(function (p) { return !p.hidden && p.contains(doc.activeElement); })[0];
      var target = inPop || (labOpen && labs.contains(doc.activeElement) ? labs : null) || popStack.filter(function (p) { return !p.hidden; }).slice(-1)[0] || (labOpen ? labs : null);
      if (!target) return;
      e.preventDefault();
      if (target === notesBox) closeNotes(true); else if (target === calcBox) toggleCalc(); else if (target === labs) toggleLabs();
    }
    doc.addEventListener("keydown", onEsc);
    cleanups.push(function () { doc.removeEventListener("keydown", onEsc); });

    /* ── leaving ── */
    ctx.beforeLeave = function () {
      if (ended) return true;
      saveNoteIfOpen(); flush(); closeModals(); closeMenu(false);
      holdClock++;
      var release = function (v) { holdClock = Math.max(0, holdClock - 1); lastT = Date.now(); return v; };
      return ui.confirm("Your answers and the time left are saved on this device. You can continue this simulation later from Home. The block clock does not run while you are away.", { title: "Leave this simulation?", okLabel: "Leave", cancelLabel: "Stay", focusCancel: true })
        .then(release, function () { release(); return true; });
    };

    /* ── first paint ── */
    try { K.loadLabs().catch(function () { /* fetched again when the panel opens */ }); } catch (e) { /* no fetch */ }
    var b0 = blk();
    if (pos < b0.start || pos >= b0.end) pos = b0.start;
    if (x.onBreak) { state = "break"; takeBreak(); }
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
