/* exam.js — test-taking and review screens for the exam pages (/pance/, /abim/, ...). Classic deferred script, loaded after
 * store.js and app.js. Registers four views: exam, results, review, question. Styles: exam.css (tbx-*).
 *
 * - All bank / learner text goes through textContent (ui.el / text nodes). No innerHTML anywhere.
 * - Every answer, strike, highlight, flag and position change is written through TBQ.store at once;
 *   the clock is saved with store.tick every 5 s and on visibilitychange / pagehide.
 * - Time only runs while the page is visible and the test is active (not paused, not on a break).
 * - Highlights are stored per question as [{ p: paragraph index, s: start, e: end }] character offsets
 *   (stem paragraphs are numbered from 0; the lead-in question is the last paragraph).
 * - Nothing is kept outside the store. "Hide timer" / "pace indicator" are the store settings showTimer /
 *   showPace; strikes and highlights of a finished test are read from the stored session. Two keys written
 *   by an earlier build are still read once: <prefix>ui.exam ({ hideTimer, hidePace }, moved into settings
 *   and removed) and <prefix>ui.marks ({ sessionId: { qid: { s, h } } }, a read-only fallback for tests
 *   finished before the store kept the marks).
 * - TBQ.examShortcuts is the one list of keyboard shortcuts: the in-test help and the Help view render it.
 * - Exam simulations (mode "exam") are drawn by js/sim.js (TBQ.sim.render), which reuses the helpers in TBQ.examKit.
 * - Practice tests on screens >= 1100 px wide (exam.css): a full-height two-pane screen with no page scroll. Left pane:
 *   the question (.tbx-pane--q); right pane: the answer and explanation (.tbx-pane--x), or a placeholder until the
 *   tutor-mode answer is submitted. During an end-of-test test the right pane is hidden. A splitter between the panes
 *   (drag, arrow keys, double-click for 50/50, 60/40, 40/60) is remembered per device in localStorage
 *   E.prefix + "ui.split" (left share in %, 30..70; a display convenience only). The review screen uses the same split.
 */
(function () {
  "use strict";
  var E = (typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : {}).TB_EXAM;   // this page's exam settings (<page>/exam.js, written by _tools/exam-prep/build.mjs)
  var TBQ = (window.TBQ = window.TBQ || {});
  var ui = TBQ.ui, doc = document, S = TBQ.store;
  if (!ui) return;
  var el = ui.el, icon = ui.icon;
  var CONTACT = "support@tebscribe.com";
  var LETTERS = "ABCDEFGH";
  var PREF_KEY = E.prefix + "ui.exam", MARK_KEY = E.prefix + "ui.marks";
  var CONF = [[1, "Guessing"], [2, "Fairly sure"], [3, "Certain"]];
  var seq = 0;

  /* ───────────────────────── small helpers ───────────────────────── */
  function lsGet(key) { try { var v = JSON.parse(localStorage.getItem(key)); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
  // One-time move of the old private preference key into store settings (so it is part of backups).
  function migratePrefs() {
    var raw = null;
    try { raw = localStorage.getItem(PREF_KEY); } catch (e) { return; }
    if (raw === null) return;
    var old = lsGet(PREF_KEY), patch = {};
    if (old.hideTimer === true) patch.showTimer = false;
    if (old.hidePace === true) patch.showPace = false;
    try { if (Object.keys(patch).length) S.setSettings(patch); localStorage.removeItem(PREF_KEY); } catch (e) { /* try again next time */ }
  }
  function setPref(k, v) { var p = {}; p[k] = v; try { return S.setSettings(p); } catch (e) { return { ok: false }; } }
  // Strikes and highlights for review: from the finished session; else from the old snapshot key.
  function marksFor(ses, sid, qid) {
    var it = ses && ses.items && ses.items[qid];
    if (it && ((it.struck && it.struck.length) || (it.highlights && it.highlights.length))) return { s: it.struck || [], h: it.highlights || [] };
    var m = lsGet(MARK_KEY)[sid], o = m && m[qid];
    return { s: o && Array.isArray(o.s) ? o.s : [], h: o && Array.isArray(o.h) ? o.h : [] };
  }

  /* The keyboard shortcuts of the test screen, in one place. scope: "test" | "review".
     tutor / timed: the row differs by mode (the in-test help shows the one that applies). */
  var SHORTCUTS = [
    { keys: "A to H, or 1 to 8", action: "Choose an answer (press again to clear it)", scope: "test" },
    { keys: "Shift + letter", action: "Strike an answer out (press again to undo)", scope: "test" },
    { keys: "S", action: "Strike mode on or off", scope: "test" },
    { keys: "Enter", action: "Submit the answer and see the explanation; press again for the next question (on the last question: End test)", scope: "test", mode: "tutor" },
    { keys: "Enter", action: "Next question (on the last question: End test)", scope: "test", mode: "timed" },
    { keys: "N / P", action: "Next / previous question", scope: "test" },
    { keys: "F or Alt + F", action: "Flag the question (F alone works only when F is not an answer choice)", scope: "test" },
    { keys: "G or Alt + G", action: "Question navigator (G alone works only when G is not an answer choice)", scope: "test" },
    { keys: "H", action: "Highlight the selected text (only when H is not an answer choice)", scope: "test" },
    { keys: "T", action: "Note", scope: "test" },
    { keys: "L", action: "Lab values", scope: "test" },
    { keys: "K or Alt + C", action: "Calculator", scope: "test" },
    { keys: "+ / −", action: "Larger or smaller text", scope: "test" },
    { keys: "?", action: "Help", scope: "test" },
    { keys: "Esc", action: "Close a panel, or leave strike mode", scope: "test" },
    { keys: "N or →", action: "Next question", scope: "review" },
    { keys: "P or ←", action: "Previous question", scope: "review" }
  ];
  TBQ.examShortcuts = SHORTCUTS;

  // Storage health: any store result with persisted:false turns the banner on; a later good tick turns it off.
  var saveBad = false, saveSubs = [];
  function track(r, canClear) {
    var was = saveBad;
    if (r && r.persisted === false) saveBad = true; else if (canClear && r && r.ok) saveBad = false;
    if (was !== saveBad) saveSubs.slice().forEach(function (fn) { fn(); });
    return r || { ok: false };
  }
  function memoryOnly() { try { return S.storageInfo().persistent === false; } catch (e) { return false; } }
  function saveBanner() {
    var b = ui.banner("warning", el("div", null,
      el("strong", null, "Your work could not be saved on this device. "),
      "You can keep going: your answers stay in this tab while it is open. When you finish, export a backup from ",
      el("a", { href: "#/settings" }, "Settings"), "."));
    b.classList.add("tbx-savewarn");
    b.setAttribute("role", "status");
    function sync() { b.hidden = !(saveBad || memoryOnly()); }
    saveSubs.push(sync); sync();
    return { el: b, off: function () { var i = saveSubs.indexOf(sync); if (i > -1) saveSubs.splice(i, 1); } };
  }

  function btn(cls, label, fn, attrs) {
    var a = { type: "button", onclick: fn }, k;
    for (k in attrs || {}) a[k] = attrs[k];
    return el("button." + cls.split(" ").join("."), a, label);
  }
  function link(cls, href, label) { return el("a." + cls.split(" ").join("."), { href: href }, label); }
  function secs(ms) { var s = Math.round(ms / 1000); return s < 100 ? s + " s" : ui.fmtTime(ms); }
  function countdown(ms) { return ui.fmtTime(Math.ceil(Math.max(0, ms) / 1000) * 1000); }
  // Review addresses are 1-based (#/review/<sid>/1 is the first question). "0", from links made before that change,
  // still opens the first question. Returns the 0-based index (NaN when missing or not a number).
  function reviewIndex(arg) { var n = parseInt(arg, 10); return n === 0 ? 0 : n - 1; }
  // 95% Wilson interval for c of n (the same formula as the store's).
  function wilson95(c, n) {
    if (!n) return null;
    var z = 1.96, p = c / n, d = 1 + z * z / n, mid = (p + z * z / (2 * n)) / d, half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
    return [Math.max(0, mid - half), Math.min(1, mid + half)];
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }
  function lab(kind, id) { try { return S.label(kind, id); } catch (e) { return id; } }
  function modeName(mode, timed) { try { return S.modeLabel ? S.modeLabel(mode, timed) : lab("mode", mode); } catch (e) { return lab("mode", mode); } }
  function settings() { try { return S.getSettings(); } catch (e) { return {}; } }
  function modalOpen() { return doc.documentElement.classList.contains("tbq-modal-open"); }
  function focus(node) { if (node) { try { node.focus({ preventScroll: true }); } catch (e) { /* detached */ } } }
  function notFound(root, ctx, title, body) {
    ctx.setChrome("full");
    root.appendChild(ui.empty({ icon: "search", title: title, body: body, actions: [link("tbq-btn tbq-btn--primary", "#/home", "Go to Home"), link("tbq-btn tbq-btn--secondary", "#/build", "New test")] }));
  }
  function copyText(str) {
    function fallback() {
      var t = el("textarea", { style: { position: "fixed", opacity: "0" } });
      t.value = str; doc.body.appendChild(t); t.select();
      var ok = false; try { ok = doc.execCommand("copy"); } catch (e) { /* ignore */ }
      doc.body.removeChild(t);
      return ok ? Promise.resolve() : Promise.reject();
    }
    try { if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(str).catch(fallback); } catch (e) { /* fall through */ }
    return fallback();
  }

  /* ───────────────────────── two-pane splitter (wide screens) ───────────────────────── */
  var SPLIT_KEY = E.prefix + "ui.split", SPLIT_PRESETS = [50, 60, 40], splitBoxes = [];
  function splitGet() { var v = 50; try { v = Number(localStorage.getItem(SPLIT_KEY)) || 50; } catch (e) { /* default */ } return Math.min(70, Math.max(30, v)); }
  function splitSet(v) {
    v = Math.round(Math.min(70, Math.max(30, v)));
    try { localStorage.setItem(SPLIT_KEY, String(v)); } catch (e) { /* display convenience only */ }
    splitBoxes = splitBoxes.filter(function (b) { return doc.contains(b); });
    splitBoxes.forEach(applySplit);
    return v;
  }
  function applySplit(box) {
    var v = splitGet();
    box.style.setProperty("--tbx-l", String(v));
    if (splitBoxes.indexOf(box) < 0) splitBoxes.push(box);
    var sep = box.querySelector(":scope > .tbx-splitter");
    if (sep) { sep.setAttribute("aria-valuenow", String(v)); sep.setAttribute("aria-valuetext", "Question " + v + " percent, explanation " + (100 - v) + " percent"); }
  }
  function splitter() {
    var sep = el("div.tbx-splitter", { role: "separator", tabindex: "0", "aria-orientation": "vertical", "aria-valuemin": "30", "aria-valuemax": "70", "aria-label": "Resize the question and explanation panes",
      title: "Drag to resize. Double-click to switch between 50/50, 60/40 and 40/60." }, el("span.tbx-splitter__grip", { "aria-hidden": "true" }));
    function cycle() { var i = SPLIT_PRESETS.indexOf(splitGet()); splitSet(SPLIT_PRESETS[(i + 1) % SPLIT_PRESETS.length]); }
    sep.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      var box = sep.parentNode, r = box.getBoundingClientRect();
      sep.classList.add("is-drag");
      try { sep.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
      function move(ev) { splitSet((ev.clientX - r.left) / r.width * 100); }
      function up() { sep.classList.remove("is-drag"); sep.removeEventListener("pointermove", move); sep.removeEventListener("pointerup", up); sep.removeEventListener("pointercancel", up); }
      sep.addEventListener("pointermove", move); sep.addEventListener("pointerup", up); sep.addEventListener("pointercancel", up);
    });
    sep.addEventListener("dblclick", cycle);
    sep.addEventListener("keydown", function (e) {
      var v = splitGet(), k = e.key;
      if (k === "ArrowLeft") splitSet(v - 2); else if (k === "ArrowRight") splitSet(v + 2);
      else if (k === "Home") splitSet(30); else if (k === "End") splitSet(70);
      else if (k === "Enter" || k === " ") cycle();
      else return;
      e.preventDefault(); e.stopPropagation();
    });
    return sep;
  }

  /* ───────────────────────── highlights ───────────────────────── */
  function splitParas(str) {
    return String(str == null ? "" : str).replace(/\r\n?/g, "\n").split(/\n\s*\n/).map(function (p) { return p.replace(/^\s+|\s+$/g, ""); }).filter(Boolean);
  }
  function mergeHl(list) {
    var out = [];
    (list || []).filter(function (h) { return h && h.e > h.s; }).sort(function (a, b) { return a.p - b.p || a.s - b.s; }).forEach(function (h) {
      var last = out[out.length - 1];
      if (last && last.p === h.p && h.s <= last.e) last.e = Math.max(last.e, h.e);
      else out.push({ p: h.p, s: h.s, e: h.e });
    });
    return out;
  }
  function paraNode(cls, str, p, hls, onMark) {
    var node = el(cls, { dataset: { p: p } }), at = 0;
    mergeHl(hls).forEach(function (h) {
      if (h.p !== p) return;
      var s = Math.max(at, Math.min(str.length, h.s)), e = Math.min(str.length, h.e);
      if (e <= s) return;
      if (s > at) node.appendChild(doc.createTextNode(str.slice(at, s)));
      var m = el("mark.tbx-mark", null, str.slice(s, e));
      if (onMark) { m.classList.add("tbx-mark--live"); m.title = "Highlighted. Click to remove."; m.addEventListener("click", function () { var sel = window.getSelection(); if (!sel || sel.isCollapsed) onMark(p, h.s); }); }
      node.appendChild(m);
      at = e;
    });
    if (at < str.length) node.appendChild(doc.createTextNode(str.slice(at)));
    return node;
  }
  function offsetIn(p, node, off) { var r = doc.createRange(); r.selectNodeContents(p); r.setEnd(node, off); return r.toString().length; }
  function captureSelection(box) {
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
    var r = sel.getRangeAt(0), out = [];
    Array.prototype.forEach.call(box.querySelectorAll(".tbx-para"), function (p) {
      if (!r.intersectsNode(p)) return;
      var str = p.textContent, s = 0, e = str.length;
      if (p.contains(r.startContainer)) s = offsetIn(p, r.startContainer, r.startOffset);
      if (p.contains(r.endContainer)) e = offsetIn(p, r.endContainer, r.endOffset);
      while (s < e && /\s/.test(str.charAt(s))) s++;
      while (e > s && /\s/.test(str.charAt(e - 1))) e--;
      if (e > s) out.push({ p: Number(p.dataset.p), s: s, e: e });
    });
    return out.length ? out : null;
  }

  /* ───────────────────────── select-all-that-apply ─────────────────────────
   * A question whose answer has more than one letter ("ACE") takes several choices. The learner's selection is stored the
   * same way: letters in order, so "right" is simply selection === answer (all or nothing). */
  var multi = TBQ.multi = {
    is: function (q) { return !!q && typeof q.answer === "string" && q.answer.length > 1; },
    has: function (sel, id) { return typeof sel === "string" && sel.indexOf(id) > -1; },
    toggle: function (sel, id) { var a = (sel || "").split(""), i = a.indexOf(id); if (i < 0) a.push(id); else a.splice(i, 1); return a.sort().join("") || null; },
    say: function (sel) { return String(sel).split("").join(", "); },
    answerIs: function (ans) { return String(ans).length > 1 ? "The correct answers are " + multi.say(ans) + "." : "The correct answer is " + ans + "."; },
    hint: "Select all that apply."
  };

  /* ───────────────────────── question + explanation rendering ───────────────────────── */
  function statusChip(q) {
    return q.status === "draft-ai"
      ? el("a.tbq-chip.tbq-chip--draft", { href: "#/help?s=quality", target: "_blank", rel: "noopener", title: "How these questions are written and checked (opens in a new tab)" }, "Draft: awaiting physician review")
      : el("span.tbq-chip.tbq-chip--ok", null, "Physician reviewed");
  }
  function tableNode(t) {
    var table = el("table.tbq-table");
    if (t.caption) table.appendChild(el("caption", null, t.caption));
    table.appendChild(el("thead", null, el("tr", null, (t.headers || []).map(function (h) { return el("th", { scope: "col" }, h); }))));
    table.appendChild(el("tbody", null, (t.rows || []).map(function (r) {
      return el("tr", null, r.map(function (c, i) { return i ? el("td", null, c) : el("th", { scope: "row" }, c); }));
    })));
    return el("div.tbq-table-wrap.tbx-table", { tabindex: "0", role: "group", "aria-label": t.caption || "Table" }, table);
  }
  function glossaryNode(q, open) {
    if (!q.glossary || !q.glossary.length) return null;
    var dl = el("dl.tbx-terms__list");
    q.glossary.forEach(function (g) { dl.appendChild(el("dt", null, g.term)); dl.appendChild(el("dd", null, g.plain)); });
    return el("details.tbx-terms", { open: !!open }, el("summary", null, icon("book", { size: 18 }), "Terms (" + q.glossary.length + ")"), dl);
  }

  /* st: { selected, struck: [], highlights: [], locked, reveal, answer, strikeMode, glossary }
   * h:  { onSelect(id|null), onStrike(id), onMark(p, s) }   (all optional)
   * Returns { el, sync(), drawText() }. sync() re-reads st without rebuilding (keeps focus). */
  function buildQuestion(q, st, h) {
    h = h || {};
    var many = multi.is(q), name = "tbx-c" + (++seq), leadId = name + "-lead";
    var paras = splitParas(q.stem);
    var stemBox = el("div.tbx-stem"), leadBox = el("div.tbx-leadbox"), rows = [];
    function drawText() {
      var live = !st.locked && h.onMark ? h.onMark : null;
      stemBox.textContent = ""; leadBox.textContent = "";
      paras.forEach(function (t, i) { stemBox.appendChild(paraNode("p.tbx-para", t, i, st.highlights, live)); });
      if (q.table) stemBox.appendChild(tableNode(q.table));
      var lead = paraNode("p.tbx-para.tbx-lead", q.lead, paras.length, st.highlights, live);
      lead.id = leadId;
      leadBox.appendChild(lead);
      if (many) leadBox.appendChild(el("p.tbq-small.tbx-multi", { id: leadId + "-m" }, el("strong", null, multi.hint)));
    }
    var group = el("div.tbx-choices", { role: many ? "group" : "radiogroup", "aria-labelledby": many ? leadId + " " + leadId + "-m" : leadId });
    q.choices.forEach(function (c) {
      var input = el("input", { type: many ? "checkbox" : "radio", name: name, value: c.id });
      var tag = el("span.tbx-choice__tag");
      var sr = el("span.tbq-vh");
      var strike = el("button.tbx-strike", { type: "button", "aria-pressed": "false", "aria-label": "Strike out choice " + c.id, title: "Strike out" }, el("span.tbx-strike__glyph", { "aria-hidden": "true" }, "abc"));
      var main = el("label.tbx-choice__main", null, input, el("span.tbx-choice__letter", { "aria-hidden": "true" }, c.id), sr,
        el("span.tbx-choice__text", null, c.text), tag);
      var row = el("div.tbx-choice", { dataset: { id: c.id } }, main, strike);
      input.addEventListener("click", function (e) {
        if (st.locked) { e.preventDefault(); return; }
        if (st.strikeMode) { e.preventDefault(); if (h.onStrike) h.onStrike(c.id); return; }
        if (skipClick) { skipClick = false; e.preventDefault(); return; }
        if (many) { if (h.onSelect) h.onSelect(multi.toggle(st.selected, c.id)); return; }
        if (st.selected === c.id) { if (h.onSelect) h.onSelect(null); } else if (h.onSelect) h.onSelect(c.id);
      });
      input.addEventListener("change", function () { if (!many && !st.locked && input.checked && st.selected !== c.id && h.onSelect) h.onSelect(c.id); });
      strike.addEventListener("click", function () { if (!st.locked && h.onStrike) h.onStrike(c.id); });
      // Right-click, and long-press on touch screens, strike a choice out.
      // (Android fires contextmenu for a long-press, iOS does not: whichever comes first wins.)
      var lpTimer = null, lpAt = 0, ctxAt = 0, skipClick = false;
      main.addEventListener("contextmenu", function (e) {
        if (st.locked || !h.onStrike) return;
        e.preventDefault();
        if (Date.now() - lpAt < 800) return;
        ctxAt = Date.now(); h.onStrike(c.id);
      });
      main.addEventListener("touchstart", function () {
        clearTimeout(lpTimer); skipClick = false;
        lpTimer = setTimeout(function () { if (st.locked || !h.onStrike || Date.now() - ctxAt < 800) return; lpAt = Date.now(); skipClick = true; h.onStrike(c.id); }, 550);
      }, { passive: true });
      ["touchend", "touchmove", "touchcancel"].forEach(function (ev) { main.addEventListener(ev, function () { clearTimeout(lpTimer); }, { passive: true }); });
      rows.push({ id: c.id, row: row, input: input, tag: tag, sr: sr, strike: strike });
      group.appendChild(row);
    });
    function sync() {
      rows.forEach(function (r) {
        var struck = (st.struck || []).indexOf(r.id) > -1, sel = multi.has(st.selected, r.id);
        var right = st.reveal && multi.has(st.answer, r.id), wrong = st.reveal && sel && !right;
        r.input.checked = sel;
        r.input.disabled = !!st.locked;
        r.row.classList.toggle("is-selected", sel);
        r.row.classList.toggle("is-struck", struck);
        r.row.classList.toggle("is-correct", !!right);
        r.row.classList.toggle("is-wrong", !!wrong);
        r.sr.textContent = struck ? "(struck out) " : "";
        r.tag.textContent = right ? (sel ? "Your answer · Correct" : "Correct answer") : wrong ? "Your answer" : "";
        r.strike.setAttribute("aria-pressed", struck ? "true" : "false");
        r.strike.hidden = !!st.locked || !h.onStrike;
      });
      group.classList.toggle("is-strikemode", !!st.strikeMode && !st.locked);
      group.classList.toggle("is-locked", !!st.locked);
    }
    drawText(); sync();
    var root = el("div.tbx-q", null, stemBox, st.glossary ? glossaryNode(q, false) : null, leadBox, group);
    return { el: root, sync: sync, drawText: drawText, group: group };
  }

  // High-yield points and memory aids (explanation.highYield / explanation.mnemonic, see AUTHORING.md). Both optional:
  // questions without them (custom imports) simply leave the parts out. Also used by the High-yield review (learn.js).
  function highYieldNode(list, headTag) {
    if (!Array.isArray(list) || !list.length) return null;
    return el("div.tbx-exp__part.tbx-hy", null, el((headTag || "h3") + ".tbx-exp__h", null, "High-yield points"),
      el("ul.tbx-hy__list", null, list.map(function (t) { return el("li", null, icon("check", { size: 18 }), el("span", null, String(t))); })));
  }
  function memoryNode(mn, headTag, newTab) {
    if (!mn || typeof mn !== "object" || typeof mn.text !== "string" || !mn.text.trim()) return null;
    var body = el("div.tbx-mn__body");
    body.appendChild(el("p.tbx-mn__text", { lang: "en" }, mn.text));
    if (mn.type === "acronym" && Array.isArray(mn.meaning)) {
      var letters = mn.text.toUpperCase().replace(/[^A-Z0-9]/g, "").split("");
      body.appendChild(el("ul.tbx-mn__letters", { "aria-label": "What each letter stands for" }, mn.meaning.map(function (m, i) {
        m = String(m);
        var k = letters.length === mn.meaning.length ? letters[i] : ((m.match(/[A-Za-z0-9]/) || [""])[0]).toUpperCase();
        return el("li", null, el("strong.tbx-mn__letter", { "aria-hidden": "true" }, k), el("span.tbq-vh", null, k + ": "), el("span", null, m));
      })));
    } else if (typeof mn.meaning === "string") body.appendChild(el("p.tbx-mn__meaning", null, mn.meaning));
    if (typeof mn.note === "string" && mn.note.trim()) body.appendChild(el("p.tbx-mn__note", null, mn.note));
    return el("div.tbx-exp__part.tbx-mn", null,
      el("div.tbx-mn__head", null, el((headTag || "h3") + ".tbx-exp__h.tbx-mn__src", null, mn.source === "classic" ? "Classic mnemonic" : "Memory aid"),
        newTab ? el("a.tbx-mn__how", { href: "#/memorize?s=mnemonics", target: "_blank", rel: "noopener" }, "How to use memory aids", el("span.tbq-vh", null, " (opens in a new tab)"))
          : el("a.tbx-mn__how", { href: "#/memorize?s=mnemonics" }, "How to use memory aids")),
      body);
  }
  TBQ.explainParts = { highYield: highYieldNode, memoryAid: memoryNode };

  // The explanation, laid out for learning. `selected` is the learner's choice (or null).
  // Order: (verdict, drawn by the caller) bottom line, high-yield points, memory aid, why the answer is right, why each
  // other answer is wrong (the learner's own wrong choice first), then terms and what to review.
  // o.inTest: drawn inside a running test, so in-app links open in a new tab instead of leaving the test.
  function buildExplanation(q, selected, o) {
    var ex = q.explanation || {}, d = ex.distractors || {}, box = el("section.tbx-exp", { "aria-label": "Explanation" });
    function part(title, body, cls) { if (!body) return; box.appendChild(el("div.tbx-exp__part" + (cls ? "." + cls : ""), null, el("h3.tbx-exp__h", null, title), typeof body === "string" ? ui.text(body) : body)); }
    function choiceText(id) { var c = q.choices.filter(function (x) { return x.id === id; })[0]; return c ? c.text : ""; }
    if (q.correction && TBQ.reportUI) box.appendChild(TBQ.reportUI.correctionNote(q));   // js/report-ui.js
    box.appendChild(el("div.tbq-row", null, statusChip(q),
      q.step ? el("span.tbq-chip", null, lab("step", q.step)) : null,
      q.topic ? el("span.tbq-chip", null, q.topic) : null,
      el("span.tbq-chip", null, lab("system", q.system)), el("span.tbq-chip", null, lab("discipline", q.discipline))));
    part("Bottom line", ex.pearl, "tbx-exp__pearl");
    var hy = highYieldNode(ex.highYield); if (hy) box.appendChild(hy);
    var mn = memoryNode(ex.mnemonic, null, !!(o && o.inTest)); if (mn) box.appendChild(mn);
    var why = el("div");
    if (ex.summary) why.appendChild(el("p.tbx-exp__goal", null, el("strong", null, "What this question tests: "), ex.summary));
    if (ex.correct) why.appendChild(ui.text(ex.correct));
    if (why.childNodes.length) part(multi.is(q) ? "Why " + multi.say(q.answer) + " are correct" : "Why " + q.answer + " is correct: " + choiceText(q.answer), why, "tbx-exp__right");
    var wrong = q.choices.filter(function (c) { return !multi.has(q.answer, c.id); });
    if (selected && selected !== q.answer) wrong.sort(function (a, b) { return multi.has(selected, b.id) - multi.has(selected, a.id); });
    var list = el("ul.tbx-exp__wrong");
    wrong.forEach(function (c) {
      if (!d[c.id]) return;
      list.appendChild(el("li" + (multi.has(selected, c.id) ? ".is-yours" : ""), null,
        el("p.tbx-exp__opt", null, el("strong", null, c.id + ". " + c.text), multi.has(selected, c.id) ? el("span.tbq-chip.tbq-chip--bad", null, "Your answer") : null),
        el("p", null, d[c.id])));
    });
    if (list.children.length) part("Why the other options are wrong", list);
    /* explanation.imgNote is an optional extra note (the field name comes from the app this one was copied from, where it
       held a note for international graduates). This exam bank does not use it; if a set has one it shows as a plain note. */
    part("Note", ex.imgNote, "tbx-exp__img");
    if (q.glossary && q.glossary.length) {
      var dl = el("dl.tbx-terms__list");
      q.glossary.forEach(function (g) { dl.appendChild(el("dt", null, g.term)); dl.appendChild(el("dd", null, g.plain)); });
      part("Terms", dl);
    }
    if (q.refs && q.refs.length) part("What to review", el("ul", null, q.refs.map(function (r) { return el("li", null, r); })));
    return box;
  }

  // "Why did I miss it" chips (stored on the question through the store).
  function causeChips(qid) {
    var cur = null;
    try { cur = S.questionStatus(qid).errorCause; } catch (e) { /* none */ }
    var box = el("div.tbx-cause", { role: "group", "aria-label": "Why did you miss this question?" }, el("span.tbx-cause__label", null, "Why did you miss it?"));
    var chips = [];
    ["knowledge", "misread", "timing", "changed-answer", "guess"].forEach(function (id) {
      var b = btn("tbq-chip", lab("errorCause", id), function () {
        var next = cur === id ? null : id, r = track(S.setErrorCause(qid, next));
        if (!r.ok && r.persisted !== false) { ui.toast(r.message || "That could not be saved.", { kind: "warning" }); return; }
        cur = next; sync();
      }, { "aria-pressed": "false" });
      chips.push([id, b]); box.appendChild(b);
    });
    function sync() { chips.forEach(function (c) { c[1].setAttribute("aria-pressed", c[0] === cur ? "true" : "false"); }); }
    sync();
    return box;
  }

  /* ───────────────────────── shared dialogs ───────────────────────── */
  function drawer(m) { if (m.el && m.el.parentNode) m.el.parentNode.classList.add("tbx-drawer"); return m; }

  function openNote(qid, onChange) {
    var cur = "";
    try { cur = S.questionStatus(qid).note || ""; } catch (e) { /* none */ }
    var status = el("span.tbq-hint", { role: "status" }, "Notes are saved on this device as you type.");
    var ta = el("textarea.tbq-textarea", { id: "tbx-note", rows: "7", maxlength: "4000" });
    ta.value = cur;
    function save() {
      if (ta.value === cur) return;
      var r = track(S.setQuestionNote(qid, ta.value));
      cur = ta.value;
      status.textContent = r.ok ? "Saved." : "Could not save on this device.";
      if (onChange) onChange(cur);
    }
    var later = ui.debounce(save, 500);
    ta.addEventListener("input", function () { status.textContent = "Saving…"; later(); });
    var m = drawer(ui.modal({ title: "Note for this question", body: el("div.tbq-field", null, el("label.tbq-label", { for: "tbx-note" }, "Your note"), ta, status), actions: [{ label: "Done", kind: "primary" }] }));
    m.then(function () { later.cancel(); save(); });
    return m;
  }

  var labsCache = null;
  function loadLabs() {
    if (!labsCache) labsCache = fetch("/exam-prep/data/labs.json").then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).catch(function (e) { labsCache = null; throw e; });
    return labsCache;
  }
  function openLabs() {
    var units = settings().units === "si" ? "si" : "us", n = "tbx-u" + (++seq);
    var search = el("input.tbq-input", { type: "search", id: n + "s", autocomplete: "off", placeholder: "For example: sodium" });
    var count = el("p.tbq-hint", { role: "status" });
    var out = el("div.tbx-labs__out");
    function seg(v, label) {
      var i = el("input", { type: "radio", name: n, value: v, checked: units === v });
      i.addEventListener("change", function () { if (!i.checked) return; units = v; track(S.setSettings({ units: v })); draw(); });
      return el("label", null, i, el("span", null, label));
    }
    var data = null;
    function draw() {
      if (!data) return;
      var term = search.value.trim().toLowerCase(), total = 0;
      out.textContent = "";
      (data.groups || []).forEach(function (g) {
        var rows = (g.rows || []).filter(function (r) { return !term || (r.name + " " + g.title).toLowerCase().indexOf(term) > -1; });
        if (!rows.length) return;
        total += rows.length;
        out.appendChild(el("div.tbq-table-wrap", null, el("table.tbq-table.tbx-labs__table", null,
          el("caption", null, g.title),
          el("thead", null, el("tr", null, el("th", { scope: "col" }, "Test"), el("th", { scope: "col" }, units === "si" ? "Reference range (SI)" : "Reference range (U.S.)"))),
          el("tbody", null, rows.map(function (r) { return el("tr", null, el("th", { scope: "row" }, r.name), el("td", null, r[units] || r.us || "")); })))));
      });
      count.textContent = term ? (total ? plural(total, "value") + " found." : "No lab value matches that search.") : plural(total, "value") + " in " + plural((data.groups || []).length, "group") + ".";
      if (data.note) out.appendChild(el("p.tbq-small.tbq-muted", null, data.note));
    }
    search.addEventListener("input", ui.debounce(draw, 120));
    var body = el("div.tbx-labs", null,
      el("div.tbx-labs__bar", null,
        el("div.tbq-field", null, el("label.tbq-label", { for: n + "s" }, "Search lab values"), search),
        el("fieldset.tbq-field", null, el("legend", null, "Units"), el("div.tbq-seg", null, seg("us", "U.S."), seg("si", "SI")))),
      count, out);
    var m = drawer(ui.modal({ title: "Lab reference values", body: body, wide: true, actions: [{ label: "Close", kind: "primary" }] }));
    function load() {
      out.textContent = ""; out.appendChild(el("p.tbq-muted", null, "Loading lab values…"));
      loadLabs().then(function (d) { data = d; draw(); }, function () {
        out.textContent = "";
        out.appendChild(ui.banner("warning", el("div", null, el("p", null, "The lab values could not be loaded. Check your connection and try again."), btn("tbq-btn tbq-btn--secondary tbq-btn--sm", "Try again", load))));
      });
    }
    load();
    return m;
  }

  function openCalc() {
    var cur = "0", acc = null, op = null, fresh = true;
    var screen = el("output.tbx-calc__screen", { tabindex: "0", "aria-live": "polite", "aria-atomic": "true", "aria-label": "Calculator display" }, "0");
    function fmt(x) {
      if (!isFinite(x)) return "Error";
      var s = String(parseFloat(x.toPrecision(12)));
      return s.length > 14 ? x.toExponential(6) : s;
    }
    function val() { var x = parseFloat(cur); return isNaN(x) ? 0 : x; }
    function calc() { var a = acc, b = val(); return op === "+" ? a + b : op === "-" ? a - b : op === "*" ? a * b : b === 0 ? NaN : a / b; }
    function press(k) {
      if (cur === "Error" && k !== "C") { cur = "0"; acc = null; op = null; fresh = true; }
      if (/^\d$/.test(k)) { if (fresh) { cur = k; fresh = false; } else if (cur.replace(/\D/g, "").length < 12) cur = cur === "0" ? k : cur + k; }
      else if (k === ".") { if (fresh) { cur = "0."; fresh = false; } else if (cur.indexOf(".") < 0) cur += "."; }
      else if (k === "C") { cur = "0"; acc = null; op = null; fresh = true; }
      else if (k === "back") { if (!fresh) { cur = cur.length > 1 && cur !== "-0" ? cur.slice(0, -1) : "0"; if (cur === "-") cur = "0"; } }
      else if (k === "neg") { if (cur !== "0") cur = cur.charAt(0) === "-" ? cur.slice(1) : "-" + cur; }
      else if (k === "sqrt") { cur = fmt(Math.sqrt(val())); fresh = true; }
      else if (k === "=") { if (op !== null) { cur = fmt(calc()); acc = null; op = null; fresh = true; } }
      else { if (op !== null && !fresh) { acc = calc(); cur = fmt(acc); } else acc = val(); op = k; fresh = true; }
      screen.textContent = cur;
    }
    var KEYS = [["C", "C", "Clear"], ["back", "⌫", "Delete last digit"], ["sqrt", "√", "Square root"], ["/", "÷", "Divide"],
      ["7"], ["8"], ["9"], ["*", "×", "Multiply"], ["4"], ["5"], ["6"], ["-", "−", "Subtract"],
      ["1"], ["2"], ["3"], ["+", "+", "Add"], ["neg", "±", "Change sign"], ["0"], [".", ".", "Decimal point"], ["=", "=", "Equals"]];
    var pad = el("div.tbx-calc__keys", null, KEYS.map(function (k) {
      return btn("tbx-calc__key" + (/^\d$|^\.$/.test(k[0]) ? "" : " tbx-calc__key--op") + (k[0] === "=" ? " tbx-calc__key--eq" : ""), k[1] || k[0], function () { press(k[0]); }, k[2] ? { "aria-label": k[2] } : null);
    }));
    var body = el("div.tbx-calc", null, screen, pad, el("p.tbq-hint", null, "Keyboard: digits, + − * /, Enter for equals, Backspace, C to clear."));
    var m = drawer(ui.modal({ title: "Calculator", body: body, actions: [{ label: "Close", kind: "secondary" }] }));
    m.el.classList.add("tbx-calcbox");
    m.el.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var k = e.key, onBtn = e.target && e.target.tagName === "BUTTON";
      if (/^\d$/.test(k) || k === "." || k === "+" || k === "-" || k === "*" || k === "/") press(k);
      else if (k === ",") press(".");
      else if (k === "x" || k === "X") press("*");
      else if (k === "=" || (k === "Enter" && !onBtn)) press("=");
      else if (k === "Backspace") press("back");
      else if (k === "c" || k === "C" || k === "Delete") press("C");
      else return;
      e.preventDefault();
    });
    return m;
  }

  // o: { selected | getSelected | sid } (the learner's answer). js/report-ui.js supplies the report dialog; the email
  // fallback below is used only if that script did not load.
  function reportBox(q, o) {
    if (TBQ.reportUI) { try { return TBQ.reportUI.box(q, o || {}); } catch (e) { /* fall back to email */ } }
    var subject = E.name + " practice: problem with question " + q.id;
    var body = "Question ID: " + q.id + "\nTopic: " + (q.topic || "") + "\n\nWhat looks wrong:\n";
    var copied = el("span.tbq-hint", { role: "status" });
    return el("details.tbx-report", null,
      el("summary", null, icon("warning", { size: 18 }), "Report a problem with this question"),
      el("p", null, "If something in this question looks wrong or unclear, tell us. Include the question ID so we can find it."),
      el("p.tbx-report__id", null, "Question ID: ", el("code", null, q.id)),
      el("div.tbq-row", null,
        link("tbq-btn tbq-btn--secondary tbq-btn--sm", "mailto:" + CONTACT + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body), "Email " + CONTACT),
        btn("tbq-btn tbq-btn--quiet tbq-btn--sm", "Copy question ID", function () {
          copyText(q.id).then(function () { copied.textContent = "Copied."; }, function () { copied.textContent = "Could not copy. Select the ID above instead."; });
        }), copied));
  }

  /* ════════════════════════════════════════════════════════════════════
   * VIEW: exam   #/exam/<sessionId>
   * ════════════════════════════════════════════════════════════════════ */
  function renderExam(root, params, ctx) {
    S = ctx.store || TBQ.store;
    var sid = params.args[0], ses = sid ? S.getSession(sid) : null;
    if (!ses) { notFound(root, ctx, "This test is not on this device", "It may have been deleted, or started in another browser. Tests are saved only in the browser where you take them."); return; }
    if (ses.status === "finished") { ctx.go("/results/" + sid, { replace: true }); return; }
    if (ses.mode === "exam" && ses.exam && TBQ.sim) return TBQ.sim.render(root, params, ctx, ses, TBQ.examKit);

    var set = settings(), tutor = ses.mode === "tutor", isExam = ses.mode === "exam" && !!ses.exam;
    var items = ses.items, pos = ses.position, remaining = ses.timer.remainingMs, limit = ses.timer.limitMs, elapsed = ses.timer.elapsedMs || 0;
    var breakLeft = isExam ? ses.exam.breakRemainingMs : 0;
    var ended = false, state = "question", strikeMode = false, pendingSel = null, qv = null, qst = null, warned = {};
    var holdClock = 0, chooseToast = null;   // holdClock > 0: a leave / end / submit dialog is open, so the clock waits
    var opened = [], cleanups = [];
    migratePrefs(); set = settings();
    var hideTimer = set.showTimer === false, hidePace = set.showPace === false;
    if (limit != null) { if (remaining <= 300000) warned[5] = 1; if (remaining <= 60000) warned[1] = 1; }

    function blk() { return isExam ? ses.exam.blocks[ses.exam.blockIndex] : { start: 0, end: ses.qids.length }; }
    function qid() { return ses.qids[pos]; }
    function item(id) { return items[id] || (items[id] = { selected: null, first: null, changes: 0, elapsedMs: 0, confidence: null }); }
    function has(id) { var it = items[id]; return !!it && it.selected != null; }
    function locked(id) { var it = items[id]; return !!(it && it.submitted); }
    function done(id) { return tutor ? locked(id) : has(id); }
    function curQ() { return S.getQuestion(qid()); }
    function modal(m) { opened.push(m); m.then(function () { var i = opened.indexOf(m); if (i > -1) opened.splice(i, 1); }); return m; }
    function closeModals() { opened.slice().forEach(function (m) { m.close(null); }); }
    function say(msg) { ctx.announce(msg); }
    function save(patch) {
      var id = qid(), r = track(S.recordAnswer(sid, id, patch));
      if (r.item) items[id] = r.item;
      else if (!r.ok) ui.toast(r.message || "That could not be saved.", { kind: "warning" });
      return r;
    }

    /* ── skeleton ── */
    var countBtn = btn("tbx-count", null, openNav, { title: "Question navigator" });
    var blockEl = el("span.tbx-block");
    var timeText = el("span.tbx-timer__time"), paceEl = el("span.tbx-timer__pace");
    var timerBtn = btn("tbx-timer", [icon("clock", { size: 18 }), el("span.tbx-timer__col", null, timeText, paceEl)], toggleTimer);
    var flagBtn = btn("tbx-tool tbx-flag", [icon("flag"), el("span", null, "Flag")], toggleFlag, { "aria-pressed": "false" });
    function tool(ic, label, fn, extra) { return btn("tbx-tool tbx-tool--wide", [icon(ic), el("span", null, label)], fn, extra); }
    var strikeBtn = tool("strike", "Strike", toggleStrikeMode, { "aria-pressed": "false", title: "Strike mode: choosing an answer strikes it out" });
    var pauseBtn = isExam ? null : tool("pause", "Pause", function () { setPaused(true); });
    var top = el("header.tbx-top", null,
      btn("tbq-iconbtn tbx-exit", icon("x"), function () { ctx.go("/home"); }, { "aria-label": "Save and leave the test", title: "Save and leave" }),
      countBtn, blockEl, el("span.tbx-top__gap"), timerBtn, flagBtn,
      el("div.tbx-tools", { role: "group", "aria-label": "Tools" },
        tool("highlight", "Highlight", highlightSel, { title: "Highlight the selected text" }), strikeBtn,
        tool("note", "Note", function () { modal(openNote(qid())); }), tool("flask", "Labs", function () { modal(openLabs()); }),
        tool("calculator", "Calc", function () { modal(openCalc()); }), pauseBtn,
        btn("tbx-tool tbx-textsz", el("span.tbx-textsz__g", { "aria-hidden": "true" }, "A−"), function () { fontStep(-0.1); }, { "aria-label": "Smaller text", title: "Smaller text (−)" }),
        btn("tbx-tool tbx-textsz", el("span.tbx-textsz__g", { "aria-hidden": "true" }, "A+"), function () { fontStep(0.1); }, { "aria-label": "Larger text", title: "Larger text (+)" })),
      btn("tbx-tool tbx-more", [icon("settings"), el("span", null, "Tools")], openSheet, { "aria-haspopup": "dialog", "aria-label": "Tools and text size", title: "Tools and text size" }));
    var warn = saveBanner();
    cleanups.push(warn.off);
    var main = el("div.tbx-main");
    var qpane = el("section.tbx-pane.tbx-pane--q", { "aria-label": "Question" });
    var xpane = el("section.tbx-pane.tbx-pane--x", { "aria-label": tutor ? "Answer and explanation" : "Explanations at the end" });
    var split = el("div.tbx-split", null, qpane, splitter(), xpane);
    applySplit(split);
    var hlBtn = btn("tbq-btn tbq-btn--primary tbq-btn--sm tbx-hlpill", [icon("highlight", { size: 18 }), "Highlight selection"], highlightSel, { hidden: true });
    hlBtn.addEventListener("mousedown", function (e) { e.preventDefault(); });
    var prevBtn = btn("tbq-btn tbq-btn--secondary tbx-navbtn", [icon("chevron-left"), el("span", null, "Previous")], function () { go(pos - 1); }, { "aria-label": "Previous question" });
    var nextBtn = btn("tbq-btn tbq-btn--secondary tbx-navbtn", [el("span", null, "Next"), icon("chevron-right")], function () { go(pos + 1); }, { "aria-label": "Next question" });
    var submitBtn = btn("tbq-btn tbq-btn--primary", "Submit", submit, { hidden: !tutor });
    var endBtn = btn("tbq-btn tbq-btn--secondary tbx-end", isExam ? "End block" : "End test", openEnd);
    var bottom = el("footer.tbx-bottom", null, prevBtn, endBtn, el("span.tbx-top__gap"), submitBtn, nextBtn);
    var shell = el("div.tbx", { dataset: { state: "question", mode: ses.mode, layout: tutor ? "two" : "one" } }, top, el("div.tbx-warnslot", null, warn.el), main, hlBtn, bottom);
    root.appendChild(shell);
    // Tell the shell how tall the pinned bottom bar is, so toasts and the consent banner sit above it.
    (function () {
      var html = doc.documentElement, ro = null, last = -1;
      // The top bar's height too: keyboard focus and a chosen answer scroll into view between the two bars (exam.css scroll-padding).
      var lastTop = -1;
      function measure() {
        var h = Math.ceil(bottom.getBoundingClientRect().height) || 0, t = Math.ceil(top.getBoundingClientRect().height) || 0;
        if (h !== last) { last = h; html.style.setProperty("--tbq-viewbar", h + "px"); }
        if (t !== lastTop) { lastTop = t; html.style.setProperty("--tbq-viewtop", t + "px"); }
      }
      measure();
      if (window.ResizeObserver) { ro = new ResizeObserver(measure); ro.observe(bottom); ro.observe(top); }
      window.addEventListener("resize", measure);
      cleanups.push(function () { if (ro) ro.disconnect(); window.removeEventListener("resize", measure); html.style.removeProperty("--tbq-viewbar"); html.style.removeProperty("--tbq-viewtop"); });
    })();

    // Wide screens: while a tool drawer (labs, calculator, note) is open the page behind it is inert, so the mouse wheel
    // over a pane would scroll nothing. Scroll the pane under the pointer instead.
    function onWheel(e) {
      if (!modalOpen() || !doc.querySelector(".tbx-drawer")) return;
      [qpane, xpane].forEach(function (p) {
        var r = p.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom || getComputedStyle(p).overflowY !== "auto") return;
        p.scrollBy(0, e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY);
        e.preventDefault();
      });
    }
    doc.addEventListener("wheel", onWheel, { passive: false });
    cleanups.push(function () { doc.removeEventListener("wheel", onWheel, { passive: false }); });

    /* ── clock ── */
    var lastT = Date.now(), lastSave = Date.now(), shownTime = "", shownPace = "";
    function running() { return !ended && !holdClock && doc.visibilityState !== "hidden" && ses.status === "active"; }
    // Stops the clock while a "leave / end / submit?" dialog waits for an answer; the promise is returned unchanged.
    function held(p) { holdClock++; flush(); var done = function (v) { holdClock = Math.max(0, holdClock - 1); lastT = Date.now(); return v; }; return p.then(done, function (e) { done(); throw e; }); }
    function paceInfo() {
      var b = blk(), n = b.end - b.start, answered = 0, used = 0, per, i;
      for (i = b.start; i < b.end; i++) { if (done(ses.qids[i])) answered++; used += (items[ses.qids[i]] || {}).elapsedMs || 0; }
      if (limit != null) { per = limit / n; used = limit - remaining; } else per = (set.secondsPerQuestion || 90) * 1000 * (ses.timer.multiplier || 1);
      var diff = answered - used / per;
      return { per: per, label: answered >= n ? "All answered" : diff > 0.5 ? "Ahead of pace" : diff < -1.25 ? "Behind pace" : "On pace" };
    }
    function drawClock() {
      var t, p = "";
      if (state === "break") t = "Break " + countdown(breakLeft);
      else if (hideTimer) t = "Show time";
      else t = limit != null ? countdown(remaining) : ui.fmtTime(elapsed);
      if (state === "question" && !hidePace) p = paceInfo().label;
      if (t !== shownTime) { timeText.textContent = shownTime = t; }
      if (p !== shownPace) { paceEl.textContent = shownPace = p; }
      timerBtn.classList.toggle("is-warn", limit != null && state === "question" && remaining <= 300000);
      timerBtn.classList.toggle("is-off", hideTimer && state !== "break");
    }
    function labelTimer() {
      timerBtn.setAttribute("aria-label", state === "break" ? "Break time left" : hideTimer ? "Show the timer" : (limit != null ? "Time left. " : "Time used. ") + "Press to hide the timer");
      timerBtn.title = hideTimer ? "Show the timer" : "Hide the timer";
    }
    // charge the time since the last clock step (up to 250 ms) before saving, so a quick answer still records its time
    function catchUp() {
      var now = Date.now(), dt = Math.max(0, Math.min(now - lastT, 1500));
      if (!running() || state !== "question" || !dt) return;
      lastT = now; elapsed += dt;
      var cid = qid();
      if (!locked(cid)) { var ci = item(cid); ci.elapsedMs = (ci.elapsedMs || 0) + dt; ci._dirty = 1; }
      if (limit != null) remaining = Math.max(0, remaining - dt);
    }
    function flush() {
      if (ended) return;
      catchUp();
      var id = qid(), it = items[id];
      if (state === "question" && it && it._dirty && !locked(id)) { delete it._dirty; var r = track(S.recordAnswer(sid, id, { elapsedMs: it.elapsedMs })); if (r.item) items[id] = r.item; }
      var t = { elapsedMs: elapsed };
      if (limit != null) t.remainingMs = remaining;
      if (isExam) { t.blockIndex = ses.exam.blockIndex; t.breakRemainingMs = breakLeft; }
      track(S.tick(sid, t), true);
      lastSave = Date.now();
    }
    function clock() {
      var now = Date.now(), dt = Math.max(0, Math.min(now - lastT, 1500));
      lastT = now;
      if (!running()) return;
      if (state === "break") {
        if (breakLeft > 0) { breakLeft = Math.max(0, breakLeft - dt); if (breakLeft === 0) { ui.toast("Your break time is used up. Start the next block when you are ready.", { kind: "info", timeout: 0 }); flush(); } }
      } else if (state === "question") {
        elapsed += dt;
        var id = qid();
        if (!locked(id)) { var it = item(id); it.elapsedMs = (it.elapsedMs || 0) + dt; it._dirty = 1; }
        if (limit != null) {
          remaining = Math.max(0, remaining - dt);
          if (remaining <= 0) { drawClock(); endNow(true); return; }
          if (remaining <= 60000 && !warned[1]) { warned[1] = warned[5] = 1; ui.toast("1 minute left" + (isExam ? " in this block." : "."), { kind: "warning", timeout: 8000 }); }
          else if (remaining <= 300000 && !warned[5]) { warned[5] = 1; ui.toast("5 minutes left" + (isExam ? " in this block." : "."), { kind: "info", timeout: 8000 }); }
        }
      }
      drawClock();
      if (now - lastSave >= 5000) flush();
    }
    var timerId = setInterval(clock, 250);
    function onHide() { if (doc.visibilityState === "hidden") flush(); else lastT = Date.now(); }
    doc.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    cleanups.push(function () { clearInterval(timerId); doc.removeEventListener("visibilitychange", onHide); window.removeEventListener("pagehide", flush); });
    function toggleTimer() {
      if (state === "break") return;
      hideTimer = !hideTimer; setPref("showTimer", !hideTimer);
      labelTimer(); drawClock();
      say(hideTimer ? "Timer hidden." : "Timer shown.");
    }

    /* ── question screen ── */
    function drawTop() {
      var b = blk(), n = b.end - b.start, k = pos - b.start + 1, id = qid(), flagged = !!(items[id] && items[id].flag);
      countBtn.textContent = "";
      countBtn.appendChild(el("span.tbx-count__long", null, "Question "));
      countBtn.appendChild(el("strong", null, String(k)));
      countBtn.appendChild(el("span", null, " of " + n));
      countBtn.appendChild(icon("list", { size: 18 }));
      countBtn.setAttribute("aria-label", "Question " + k + " of " + n + ". Open the question navigator");
      blockEl.textContent = isExam ? "Block " + (ses.exam.blockIndex + 1) + " of " + ses.exam.blocks.length : modeName(ses.mode, ses.timed);
      flagBtn.setAttribute("aria-pressed", flagged ? "true" : "false");
      flagBtn.lastChild.textContent = flagged ? "Flagged" : "Flag";
      strikeBtn.setAttribute("aria-pressed", strikeMode ? "true" : "false");
    }
    function drawBottom() {
      var b = blk(), id = qid(), last = pos >= b.end - 1, sub = tutor && locked(id);
      prevBtn.disabled = pos <= b.start;
      nextBtn.disabled = last;
      submitBtn.hidden = !tutor || sub;
      var nextPrimary = !last && (!tutor || sub), endPrimary = last && (!tutor || sub);
      nextBtn.classList.toggle("tbq-btn--primary", nextPrimary); nextBtn.classList.toggle("tbq-btn--secondary", !nextPrimary);
      nextBtn.classList.toggle("tbx-navbtn--label", nextPrimary);
      endBtn.classList.toggle("tbq-btn--primary", endPrimary); endBtn.classList.toggle("tbq-btn--secondary", !endPrimary);
    }
    function setPending(sel) { pendingSel = sel; hlBtn.hidden = !sel || state !== "question" || locked(qid()); }
    function onSelection() {
      if (state !== "question" || modalOpen() || !qv) return;
      var s = captureSelection(qv.el);
      if (s) setPending(s);
      else { var sel = window.getSelection(); if (sel && sel.isCollapsed && doc.activeElement !== hlBtn) setPending(null); }
    }
    doc.addEventListener("selectionchange", onSelection);
    cleanups.push(function () { doc.removeEventListener("selectionchange", onSelection); });

    var afterBox = null, confChips = null, headEl = null;
    function drawQuestion(moveFocus) {
      var id = qid(), q = curQ(), it = items[id] || {}, b = blk();
      state = "question"; shell.dataset.state = "question";
      if (chooseToast) { chooseToast.close(); chooseToast = null; }
      main.textContent = ""; qpane.textContent = ""; xpane.textContent = ""; setPending(null);
      main.appendChild(split);
      headEl = el("h1.tbx-qhead", { tabindex: "-1", "data-tbq-focus": "" }, (isExam ? "Block " + (ses.exam.blockIndex + 1) + " of " + ses.exam.blocks.length + " · " : "") + "Question " + (pos - b.start + 1) + " of " + (b.end - b.start));
      var col = el("article.tbx-col", null, headEl);
      qpane.appendChild(col);
      afterBox = el("div.tbx-after");
      xpane.appendChild(el("div.tbx-col.tbx-col--x", null, afterBox));
      if (!q) {
        col.appendChild(ui.banner("warning", "This question is no longer in the question bank on this device. Go to the next question."));
        qv = null;
      } else {
        qst = { selected: it.selected == null ? null : it.selected, struck: (it.struck || []).slice(), highlights: (it.highlights || []).slice(), locked: locked(id), reveal: locked(id), answer: locked(id) ? ses.key[id] : null, strikeMode: strikeMode, glossary: set.showGlossary !== false };
        qv = buildQuestion(q, qst, { onSelect: select, onStrike: strike, onMark: unmark });
        col.appendChild(qv.el);
        confChips = null;
        // Optional, never a step of its own: in tutor mode it is asked here, before Submit, and Submit shows the
        // explanation at once whether or not it was answered. Hidden once the answer is submitted (it can no longer change).
        if (set.confidencePrompt !== false && !(tutor && locked(id))) {
          confChips = el("div.tbx-conf", { role: "group", "aria-label": "How sure are you? Optional" }, el("span.tbx-conf__label", null, "How sure are you? (optional)"),
            CONF.map(function (c) { return btn("tbq-chip", c[1], function () { setConf(it0().confidence === c[0] ? null : c[0]); }, { "aria-pressed": "false", dataset: { c: c[0] } }); }));
          col.appendChild(confChips);
          syncConf();
        }
        if (locked(id)) drawReveal(false);
        else if (tutor) afterBox.appendChild(el("div.tbx-xph", null, icon("book", { size: 28 }), el("p", null, "Choose an answer and press Submit to see the explanation here.")));
      }
      drawTop(); drawBottom(); drawClock(); labelTimer();
      if (moveFocus) { window.scrollTo(0, 0); qpane.scrollTop = 0; xpane.scrollTop = 0; focus(headEl); }
    }
    function it0() { return item(qid()); }
    function syncConf() {
      if (!confChips) return;
      var c = (items[qid()] || {}).confidence || null;
      Array.prototype.forEach.call(confChips.querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", Number(b.dataset.c) === c ? "true" : "false"); });
    }
    function setConf(c) { save({ confidence: c }); syncConf(); if (c) say("Marked as " + lab("confidence", c).toLowerCase() + "."); }
    function select(id) {
      if (locked(qid())) return;
      var patch = { selected: id, elapsedMs: it0().elapsedMs };
      if (id && qst.struck.some(function (x) { return multi.has(id, x); })) { qst.struck = qst.struck.filter(function (x) { return !multi.has(id, x); }); patch.struck = qst.struck; }
      save(patch);
      qst.selected = id; qv.sync(); drawClock();
      if (id && chooseToast) { chooseToast.close(); chooseToast = null; }
      say(id ? (id.length > 1 ? "Choices " + multi.say(id) : "Choice " + id) + " selected." : "Answer cleared.");
    }
    function strike(id) {
      if (locked(qid())) return;
      var on = qst.struck.indexOf(id) < 0, patch;
      qst.struck = on ? qst.struck.concat([id]) : qst.struck.filter(function (x) { return x !== id; });
      patch = { struck: qst.struck };
      if (on && multi.has(qst.selected, id)) { qst.selected = multi.toggle(qst.selected, id); patch.selected = qst.selected; }
      save(patch);
      qv.sync();
      say("Choice " + id + (on ? " struck out." : " restored."));
    }
    function toggleStrikeMode() {
      strikeMode = !strikeMode;
      if (qst) { qst.strikeMode = strikeMode; if (qv) qv.sync(); }
      drawTop();
      say(strikeMode ? "Strike mode on. Choosing an answer now strikes it out." : "Strike mode off.");
    }
    function highlightSel() {
      if (state !== "question" || !qv) return;
      if (locked(qid())) { ui.toast("This question is already submitted, so highlights are locked."); return; }
      var s = captureSelection(qv.el) || pendingSel;
      if (!s) { ui.toast("Select some text in the question first, then press Highlight."); return; }
      qst.highlights = mergeHl(qst.highlights.concat(s));
      save({ highlights: qst.highlights });
      try { window.getSelection().removeAllRanges(); } catch (e) { /* ignore */ }
      setPending(null);
      qv.drawText();
      say("Text highlighted.");
    }
    function unmark(p, s) {
      qst.highlights = qst.highlights.filter(function (h) { return !(h.p === p && h.s === s); });
      save({ highlights: qst.highlights });
      qv.drawText();
      say("Highlight removed.");
    }
    function clearMarks() {
      if (!qst || !qst.highlights.length || locked(qid())) return;
      qst.highlights = []; save({ highlights: [] }); qv.drawText(); say("Highlights removed.");
    }
    function toggleFlag() {
      if (state !== "question") return;
      var id = qid(), on = !(items[id] && items[id].flag), r = track(S.setFlag(sid, id, on));
      if (!r.ok && r.persisted !== false) { ui.toast(r.message || "That could not be saved.", { kind: "warning" }); return; }
      item(id).flag = on;
      drawTop();
      say(on ? "Question flagged." : "Flag removed.");
    }
    function go(i, force) {
      var b = blk();
      if (state !== "question" || i < b.start || i >= b.end || i === pos) return;
      // Tutor mode: an answer that is chosen but not submitted is not scored. Ask before moving on.
      if (!force && tutor && has(qid()) && !locked(qid())) { askSubmit(i); return; }
      flush();
      var r = track(S.setPosition(sid, i));
      if (!r.ok && r.persisted !== false) { ui.toast(r.message || "That question cannot be opened.", { kind: "warning" }); return; }
      pos = i;
      drawQuestion(true);
      say("Question " + (pos - b.start + 1) + " of " + (b.end - b.start) + ".");
    }

    /* ── tutor: submit and reveal ── */
    function submit() {
      var id = qid();
      if (!tutor || state !== "question" || locked(id)) return;
      if (!has(id)) { if (chooseToast) chooseToast.close(); chooseToast = ui.toast("Choose an answer first."); return; }
      reveal();
    }
    var asking = false;
    function askSubmit(target) {
      if (asking) return;
      asking = true;
      var sel = (items[qid()] || {}).selected;
      var m = modal(ui.modal({ title: "Submit your answer?", body: el("div.tbq-stack.tbq-stack--sm", null,
        el("p", null, "You chose " + multi.say(sel) + " but did not submit it."),
        el("p", null, "Submit to see whether it is right and read the explanation. If you skip, this answer is not scored and the question stays unused.")),
        actions: [{ label: "Skip this question", value: "skip", kind: "secondary" }, { label: "Submit", value: "submit", kind: "primary", autofocus: true }] }));
      held(m).then(function (v) {
        asking = false;
        if (!ctx.isCurrent() || ended || state !== "question") return;
        if (v === "submit") submit();
        else if (v === "skip") go(target, true);
      });
    }
    function reveal() {
      var id = qid();
      flush();
      var r = track(S.submitQuestion(sid, id));
      if (!r.ok && r.persisted !== false) { ui.toast(r.message || "That could not be submitted.", { kind: "warning" }); return; }
      var it = item(id);
      it.submitted = true; it.correct = !!r.correct;
      qst.locked = true; qst.reveal = true; qst.answer = ses.key[id];
      qv.sync(); qv.drawText(); setPending(null);
      if (confChips && confChips.parentNode) { confChips.parentNode.removeChild(confChips); confChips = null; }
      drawReveal(true); drawBottom(); drawClock();
    }
    function drawReveal(announce) {
      var id = qid(), q = curQ(), it = items[id] || {}, ok = !!it.correct, b = blk(), last = pos >= b.end - 1;
      afterBox.textContent = "";
      var head = el("h2.tbx-verdict" + (ok ? ".is-ok" : ".is-bad"), { tabindex: "-1" }, icon(ok ? "check" : "x"), ok ? "Correct" : "Incorrect. " + multi.answerIs(ses.key[id]));
      afterBox.appendChild(head);
      if (!ok) afterBox.appendChild(causeChips(id));
      afterBox.appendChild(buildExplanation(q, it.selected, { inTest: true }));
      afterBox.appendChild(el("div.tbq-row.tbx-afterrow", null,
        last ? btn("tbq-btn tbq-btn--primary", "Finish test", openEnd) : btn("tbq-btn tbq-btn--primary", ["Next question", icon("chevron-right")], function () { go(pos + 1); }),
        btn("tbq-btn tbq-btn--secondary", [icon("note", { size: 18 }), "Note"], function () { modal(openNote(id)); })));
      afterBox.appendChild(reportBox(q, { selected: it.selected }));
      if (announce) { xpane.scrollTop = 0; focus(head); head.scrollIntoView({ block: "nearest" }); say(ok ? "Correct." : "Incorrect. " + multi.answerIs(ses.key[id])); }
    }

    /* ── navigator, end-of-block review, tools sheet, help ── */
    function numGrid(indexes, close) {
      var b = blk();
      return el("ol.tbx-grid", null, indexes.map(function (i) {
        var id = ses.qids[i], it = items[id] || {}, ans = done(id), parts = ["Question " + (i - b.start + 1), ans ? "answered" : "not answered"];
        if (it.flag) parts.push("flagged");
        if (i === pos) parts.push("current question");
        return el("li", null, btn("tbx-num" + (ans ? " is-done" : "") + (it.flag ? " is-flag" : ""), [String(i - b.start + 1), it.flag ? icon("flag", { size: 12 }) : null], function () { close(); go(i); },
          { "aria-label": parts.join(", "), "aria-current": i === pos ? "true" : null }));
      }));
    }
    function range() { var b = blk(), a = [], i; for (i = b.start; i < b.end; i++) a.push(i); return a; }
    function openNav() {
      if (state !== "question") return;
      var all = range(), nDone = all.filter(function (i) { return done(ses.qids[i]); }).length, m;
      var body = el("div.tbq-stack", null,
        el("p", null, nDone + " of " + all.length + " answered" + (isExam ? " in this block." : ".")),
        numGrid(all, function () { m.close(null); }),
        el("ul.tbx-legend", { "aria-hidden": "true" }, el("li", null, el("span.tbx-num.is-done"), "Answered"), el("li", null, el("span.tbx-num"), "Not answered"),
          el("li", null, el("span.tbx-num.is-flag", null, icon("flag", { size: 12 })), "Flagged"), el("li", null, el("span.tbx-num", { "aria-current": "true" }), "Current")));
      m = modal(ui.modal({ title: "Question navigator", body: body, wide: true, actions: [{ label: "Close", kind: "secondary" }] }));
      focus(m.el.querySelector("[aria-current]"));
    }
    function openEnd() {
      if (state !== "question") return;
      flush();
      var all = range(), open = all.filter(function (i) { return !done(ses.qids[i]); }), flagged = all.filter(function (i) { return (items[ses.qids[i]] || {}).flag; }), m;
      function close() { m.close(null); }
      var what = isExam ? "block" : "test", lastBlock = isExam && ses.exam.blockIndex >= ses.exam.blocks.length - 1;
      var body = el("div.tbq-stack", null,
        el("p", null, (all.length - open.length) + " of " + all.length + " answered. " + (open.length ? "" : "Every question has an answer.")),
        open.length ? el("div", null, el("h3.tbq-h3", null, (tutor ? "Not submitted (" : "Not answered (") + open.length + ")"), numGrid(open, close)) : null,
        flagged.length ? el("div", null, el("h3.tbq-h3", null, "Flagged (" + flagged.length + ")"), numGrid(flagged, close)) : el("p.tbq-muted", null, "No flagged questions."),
        open.length || flagged.length ? el("p.tbq-small.tbq-muted", null, "Choose a number to go back to that question.") : null,
        ui.banner(isExam ? "warning" : "info", isExam
          ? "After you end this block you cannot return to it." + (open.length ? " Unanswered questions will count as incorrect." : "")
          : (open.length ? (tutor ? "Questions you did not submit (even if you chose an answer)" : "Unanswered questions") + " are not scored: they count as not answered in this test's results and stay unused in your question bank. " : "") + "You will see your results and every explanation next."));
      m = modal(ui.modal({ title: "End this " + what + "?", body: body, wide: true, actions: [
        { label: "Return to the " + what, value: null, kind: "secondary" },
        { label: isExam ? (lastBlock ? "End block and finish" : "End block") : "End test and see results", value: "end", kind: "primary" }] }));
      held(m).then(function (v) { if (v === "end") endNow(false); });
    }
    function fontStep(d) {
      var cur = Number(settings().fontScale) || 1, next = Math.round(Math.min(1.5, Math.max(0.9, cur + d)) * 10) / 10;
      if (next !== cur) { track(S.setSettings({ fontScale: next })); try { TBQ.applySettings(S.getSettings()); } catch (e) { /* shell applies on subscribe */ } }
      say("Text size " + Math.round(next * 100) + " percent.");
      return next;
    }
    function openSheet() {
      var m, sizeEl = el("span.tbx-sheet__size", { role: "status" }, Math.round((Number(settings().fontScale) || 1) * 100) + "%");
      function item2(ic, label, fn, o) {
        o = o || {};
        return btn("tbx-sheet__item", [icon(ic), el("span", null, label)], function () { if (!o.keep) m.close(null); fn(); }, o.pressed != null ? { "aria-pressed": o.pressed ? "true" : "false" } : null);
      }
      var q = state === "question";
      var body = el("div.tbx-sheet", null,
        q ? item2("highlight", "Highlight selected text", highlightSel) : null,
        q && qst && qst.highlights.length && !locked(qid()) ? item2("x", "Remove highlights", clearMarks) : null,
        q ? item2("strike", "Strike mode", toggleStrikeMode, { pressed: strikeMode }) : null,
        q ? item2("note", "Note", function () { modal(openNote(qid())); }) : null,
        item2("flask", "Lab values", function () { modal(openLabs()); }),
        item2("calculator", "Calculator", function () { modal(openCalc()); }),
        q ? item2("list", "Question navigator", openNav) : null,
        q ? item2("clock", hideTimer ? "Show timer" : "Hide timer", toggleTimer) : null,
        q ? item2("chart", hidePace ? "Show pace" : "Hide pace", function () { hidePace = !hidePace; setPref("showPace", !hidePace); drawClock(); say(hidePace ? "Pace indicator off." : "Pace indicator on."); }) : null,
        el("div.tbx-sheet__font", { role: "group", "aria-label": "Text size" }, el("span", null, "Text size"),
          btn("tbq-btn tbq-btn--secondary tbq-btn--sm", "A−", function () { sizeEl.textContent = Math.round(fontStep(-0.1) * 100) + "%"; }, { "aria-label": "Smaller text" }), sizeEl,
          btn("tbq-btn tbq-btn--secondary tbq-btn--sm", "A+", function () { sizeEl.textContent = Math.round(fontStep(0.1) * 100) + "%"; }, { "aria-label": "Larger text" })),
        q && !isExam ? item2("pause", "Pause", function () { setPaused(true); }) : null,
        item2("help", "Help and keyboard shortcuts", openHelp),
        item2("home", "Save and leave the test", function () { ctx.go("/home"); }));
      m = modal(ui.modal({ title: "Tools", body: body, actions: [{ label: "Close", kind: "secondary" }] }));
    }
    function openHelp() {
      var rows = SHORTCUTS.filter(function (r) { return r.scope === "test" && (!r.mode || (r.mode === "tutor") === tutor); }).map(function (r) { return [r.keys, r.action]; });
      var body = el("div.tbq-stack", null,
        el("p", null, "Your answers are saved on this device every time you change them. If the page reloads, the test opens on the same question with the same time left."),
        el("ul", null,
          el("li", null, "Strike out: use the button beside a choice, right-click it, or press and hold it on a touch screen."),
          el("li", null, "Highlight: select text in the question, then press Highlight. Click a highlight to remove it."),
          el("li", null, "Time runs only while this page is open and visible."),
          isExam ? el("li", null, "Exam simulations cannot be paused. Use the break time between blocks.") : el("li", null, "Pause hides the question and stops the clock.")),
        set.keyboardShortcuts !== false
          ? el("div.tbq-table-wrap", null, el("table.tbq-table", null, el("caption", null, "Keyboard shortcuts"),
            el("thead", null, el("tr", null, el("th", { scope: "col" }, "Key"), el("th", { scope: "col" }, "Action"))),
            el("tbody", null, rows.map(function (r) { return el("tr", null, el("th", { scope: "row" }, el("kbd.tbx-kbd", null, r[0])), el("td", null, r[1])); }))))
          : el("p.tbq-muted", null, "Keyboard shortcuts are turned off. You can turn them on in Settings."));
      modal(ui.modal({ title: "Help", body: body, wide: true, actions: [{ label: "Close", kind: "primary" }] }));
    }

    /* ── pause, break, end ── */
    function panel(kids) { main.textContent = ""; var p = el("div.tbx-panel", null, kids); main.appendChild(p); setPending(null); window.scrollTo(0, 0); return p; }
    function setPaused(on) {
      if (isExam || ended) return;
      if (on) {
        if (state !== "question") return;
        flush();
        var r = track(S.pause(sid));
        if (!r.ok && r.persisted !== false) { ui.toast(r.message || "Could not pause.", { kind: "warning" }); return; }
        ses.status = "paused";
        drawPaused(true);
      } else {
        track(S.resume(sid));
        ses.status = "active"; lastT = Date.now();
        drawQuestion(true);
        say("Test resumed.");
      }
    }
    function drawPaused(moveFocus) {
      state = "paused"; shell.dataset.state = "paused";
      var h = el("h1.tbq-h1", { tabindex: "-1", "data-tbq-focus": "" }, "Test paused");
      panel([el("div.tbq-empty__icon", null, icon("pause", { size: 28 })), h,
        el("p.tbq-muted", null, "The clock is stopped and the question is hidden. Your answers are saved on this device."),
        limit != null ? el("p", null, "Time left: ", el("strong", null, countdown(remaining))) : null,
        el("div.tbq-row", null, btn("tbq-btn tbq-btn--primary", [icon("play", { size: 18 }), "Resume"], function () { setPaused(false); }), link("tbq-btn tbq-btn--secondary", "#/home", "Leave for now"))]);
      drawTop(); drawClock(); labelTimer();
      if (moveFocus) { focus(h); say("Test paused."); }
    }
    function drawBreak(moveFocus, timedOut) {
      state = "break"; shell.dataset.state = "break";
      var x = ses.exam, k = x.blockIndex, h = el("h1.tbq-h1", { tabindex: "-1", "data-tbq-focus": "" }, "Break");
      var startBtn = btn("tbq-btn tbq-btn--primary", ["Start block " + (k + 1), icon("chevron-right")], function () {
        track(S.setBreak(sid, false)); x.onBreak = false; flush(); lastT = Date.now();
        drawQuestion(true); say("Block " + (k + 1) + " started.");
      });
      panel([h,
        timedOut ? ui.banner("info", "Time ran out for block " + k + ". Your answers were saved.") : null,
        el("p", null, "Block " + k + " of " + x.blocks.length + " is finished and closed. It cannot be reopened."),
        el("p.tbq-muted", null, "Your break time is one shared pool for the whole test. It counts down only while this screen is open."),
        el("div.tbq-row", null, startBtn),
        el("div.tbq-table-wrap", null, el("table.tbq-table", null, el("caption", null, "Blocks in this test"),
          el("thead", null, el("tr", null, el("th", { scope: "col" }, "Block"), el("th", { scope: "col" }, "Questions"), el("th", { scope: "col" }, "Time"), el("th", { scope: "col" }, "Status"))),
          el("tbody", null, x.blocks.map(function (b, i) {
            return el("tr", null, el("th", { scope: "row" }, "Block " + (i + 1)), el("td.tbq-num", null, String(b.end - b.start)), el("td.tbq-num", null, ui.fmtTime(b.limitMs)),
              el("td", null, i < k ? el("span.tbq-chip.tbq-chip--ok", null, "Finished") : i === k ? el("span.tbq-chip.tbq-chip--accent", null, "Next") : el("span.tbq-chip", null, "Not started")));
          }))))]);
      blockEl.textContent = "Break before block " + (k + 1);
      shownTime = ""; drawClock(); labelTimer();
      if (moveFocus) { focus(h); say("Break. Block " + k + " is finished. " + countdown(breakLeft) + " of break time left."); }
    }
    function endNow(auto) {
      if (ended) return;
      flush(); closeModals();
      if (isExam) {
        var r = track(S.nextBlock(sid));
        if (!r.ok && r.persisted !== false) { ui.toast(r.message || "The block could not be closed.", { kind: "warning" }); return; }
        if (!r.done) {
          var fresh = S.getSession(sid);
          track(S.setBreak(sid, true));
          ses.exam = fresh.exam; ses.exam.onBreak = true;
          pos = fresh.position; limit = fresh.timer.limitMs; remaining = fresh.timer.remainingMs; warned = {};
          if (remaining <= 300000) warned[5] = 1;
          if (remaining <= 60000) warned[1] = 1;
          drawBreak(true, auto);
          return;
        }
      }
      ses.items = items;
      var f = track(S.finishSession(sid));
      if (!f.ok && !f.results) { ui.toast(f.message || "The test could not be finished. Try again.", { kind: "error" }); return; }
      ended = true;
      if (auto) ui.toast("Time is up. Your answers were saved.", { kind: "info", timeout: 8000 });
      ctx.go("/results/" + sid, { replace: true });
    }

    /* ── keyboard ── */
    function typingOnButton(e) { var t = e.target; return !!(t && t.closest && t.closest("button,a,summary,select")); }
    function toolKey(k) {
      if (state !== "question" && k !== "l" && k !== "k" && k !== "c" && k !== "?") return false;
      if (k === "f") toggleFlag();
      else if (k === "g") openNav();
      else if (k === "c" || k === "k") modal(openCalc());
      else if (k === "l") modal(openLabs());
      else if (k === "t") modal(openNote(qid()));
      else if (k === "s") toggleStrikeMode();
      else if (k === "h") highlightSel();
      else if (k === "n") go(pos + 1);
      else if (k === "p") go(pos - 1);
      else if (k === "?") openHelp();
      else return false;
    }
    function choiceKey(i, e) {
      var q = state === "question" ? curQ() : null;
      if (!q || i >= q.choices.length || locked(qid())) return null;
      var id = q.choices[i].id;
      if (e.shiftKey || strikeMode) strike(id); else select(multi.is(q) ? multi.toggle(qst.selected, id) : qst.selected === id ? null : id);
      // keep the choice in view above the bottom bar (exam.css scroll-padding), also at high zoom
      var row = qv && qv.group.querySelector('.tbx-choice[data-id="' + id + '"]');
      if (row) { try { row.scrollIntoView({ block: "nearest" }); } catch (err) { /* old browser */ } }
      return true;
    }
    var map = {};
    LETTERS.split("").forEach(function (L, i) {
      map[L.toLowerCase()] = function (e) { if (choiceKey(i, e)) return; return toolKey(L.toLowerCase()); };
      map[String(i + 1)] = function (e) { return choiceKey(i, e) ? undefined : false; };
    });
    ["n", "p", "s", "l", "t", "k", "?"].forEach(function (k) { map[k] = function () { return toolKey(k); }; });
    ["c", "f", "g"].forEach(function (k) { map["alt+" + k] = function () { return toolKey(k); }; });
    map.Enter = function (e) {
      if (typingOnButton(e) || state !== "question") return false;
      if (tutor && !locked(qid())) submit();
      else if (pos >= blk().end - 1) openEnd();
      else go(pos + 1);
    };
    map["+"] = map["="] = function () { fontStep(0.1); };
    map["-"] = function () { fontStep(-0.1); };
    map.Escape = function () {
      if (strikeMode) { toggleStrikeMode(); return; }
      return false;
    };
    if (set.keyboardShortcuts !== false) cleanups.push(ui.onKey(map));
    else cleanups.push(ui.onKey({ "?": openHelp }));

    /* ── leaving ── */
    ctx.beforeLeave = function () {
      if (ended) return true;
      flush();
      closeModals();
      // Stay has the focus; the clock waits while the question is open (app.js keeps the address on this test meanwhile).
      return held(ui.confirm("Your answers and your time are saved on this device. You can continue this test later from Home.", { title: "Leave this test?", okLabel: "Leave", cancelLabel: "Stay", focusCancel: true }));
    };
    // In-app links inside the explanation (for example "How to use memory aids") open in a new tab: the test stays open.
    function onPaneClick(e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href^="#/"]') : null;
      if (!a || e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      try { window.open(a.getAttribute("href"), "_blank", "noopener"); } catch (err) { /* pop-up blocked: stay in the test */ }
    }
    main.addEventListener("click", onPaneClick);

    /* ── first paint ── */
    try { loadLabs().catch(function () { /* fetched again when the panel opens */ }); } catch (e) { /* no fetch */ }
    var b0 = blk();
    if (pos < b0.start || pos >= b0.end) pos = b0.start;
    if (isExam && ses.exam.onBreak) drawBreak(false);
    else if (ses.status === "paused") drawPaused(false);
    else drawQuestion(false);
    if (limit != null && remaining <= 0 && state === "question") setTimeout(function () { if (ctx.isCurrent()) endNow(true); }, 0);

    return function cleanup() {
      if (!ended) flush();
      ended = true;
      closeModals();
      cleanups.forEach(function (fn) { try { fn(); } catch (e) { /* keep going */ } });
    };
  }

  /* ════════════════════════════════════════════════════════════════════
   * VIEW: results   #/results/<sessionId>
   * ════════════════════════════════════════════════════════════════════ */
  var FILTERS = [["all", "All"], ["incorrect", "Incorrect"], ["flagged", "Flagged"], ["guessed", "Guessed"]];
  function matchFilter(it, f) {
    return f === "incorrect" ? !it.correct : f === "flagged" ? !!it.flag : f === "guessed" ? it.confidence === 1 : true;
  }
  function verdictChip(it) {
    return it.selected == null ? el("span.tbq-chip.tbq-chip--warn", null, "Not answered") : it.correct ? el("span.tbq-chip.tbq-chip--ok", null, "Correct") : el("span.tbq-chip.tbq-chip--bad", null, "Incorrect");
  }
  function unfinished(root, ctx, sid) {
    var ses = sid ? S.getSession(sid) : null;
    if (ses && ses.status !== "finished") {
      root.appendChild(ui.empty({ icon: "clock", title: "This test is not finished yet", body: "Results appear when you end the test. Your answers so far are saved.", actions: [link("tbq-btn tbq-btn--primary", "#/exam/" + sid, "Continue the test"), link("tbq-btn tbq-btn--secondary", "#/home", "Home")] }));
    } else notFound(root, ctx, "These results are not on this device", "The test may have been deleted, or taken in another browser. Results are saved only in the browser where you took the test.");
  }
  function breakdown(title, rows) {
    return el("div.tbq-table-wrap", null, el("table.tbq-table.tbx-break", null, el("caption", null, title),
      el("thead", null, el("tr", null, el("th", { scope: "col" }, "Area"), el("th.tbq-num", { scope: "col" }, "Correct"), el("th", { scope: "col" }, "Percent correct"))),
      el("tbody", null, rows.map(function (r) {
        var pct = Math.round((r.accuracy || 0) * 100);
        return el("tr", null, el("th", { scope: "row" }, r.label), el("td.tbq-num", null, r.correct + " of " + r.n),
          el("td.tbx-break__bar", null, el("span.tbq-progress", { "aria-hidden": "true", style: { "--tbq-v": pct + "%" } }), el("span", null, pct + "%")));
      }))));
  }
  function retakeIncorrect(res, ctx) {
    // the same set as the "Incorrect" filter on the results page: wrong answers and unanswered questions
    var ids = res.items.filter(function (it) { return !it.correct; }).map(function (it) { return it.qid; });
    if (!ids.length) return;
    if (TBQ.learn) { TBQ.learn.tryAgain(ctx, ids, { label: "Retake · " + plural(ids.length, "missed question") }); return; }
    var r = track(S.createSession({ qids: ids, mode: "tutor", label: "Retake · " + plural(ids.length, "missed question") }));
    if (!r.session) { ui.toast(r.message || "A new test could not be created.", { kind: "warning" }); return; }
    ctx.go("/exam/" + r.session.id);
  }
  function renderResults(root, params, ctx) {
    S = ctx.store || TBQ.store;
    var sid = params.args[0], res = sid ? S.getResults(sid) : null;
    if (!res) { unfinished(root, ctx, sid); return; }
    // #/results/<sid>?area=system:cardio : one area's questions from this test (learn.js)
    if (params.query.area && TBQ.learn) { var areaOut = TBQ.learn.renderResultsArea(root, params, ctx, res); if (areaOut !== false) return areaOut; }
    var ses = S.getSession(sid) || {}, set = settings(), page = el("div.tbq-page.tbq-stack.tbq-stack--lg");
    var pct = ui.fmtPct(res.accuracy), iv = res.interval, wrongN = res.items.filter(function (it) { return !it.correct; }).length;
    var warn = saveBanner();
    page.appendChild(warn.el);
    page.appendChild(el("div.tbq-stack.tbq-stack--sm", null,
      el("h1.tbq-h1", null, "Results"),
      el("p.tbq-muted", null, (ses.label || modeName(res.mode, res.timed)) + (ses.step && String(ses.label || "").indexOf(lab("step", ses.step)) < 0 ? " · " + lab("step", ses.step) : "") + (res.finishedAt ? " · " + new Date(res.finishedAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : ""))));

    // score. When questions were left without an answer (a test ended early), the headline is the score on the questions
    // answered, with the number left; the strict score (unanswered counted as wrong) follows in a smaller line.
    var partial = res.omitted > 0;
    if (partial) { pct = res.answered ? ui.fmtPct(res.accuracyAnswered) : "–"; iv = res.answered ? wilson95(res.correct, res.answered) : null; }
    var score = el("section.tbq-card.tbx-score", { "aria-label": "Score" },
      partial
        ? el("p.tbx-score__big", null, el("strong", null, res.correct + " of " + res.answered), " answered correctly ", el("span.tbx-score__pct", null, "(" + pct + ")"))
        : el("p.tbx-score__big", null, el("strong", null, res.correct + " of " + res.total), " correct ", el("span.tbx-score__pct", null, "(" + pct + ")")));
    if (partial) score.appendChild(el("p.tbx-score__left", null, plural(res.omitted, "question") + " of " + res.total + (res.omitted === 1 ? " was" : " were") + " not answered" + (res.mode === "tutor" ? " (or not submitted)" : "") + "."));
    var nScored = partial ? res.answered : res.total, accNow = partial ? res.accuracyAnswered : res.accuracy;
    if (iv) {
      var lo = Math.round(iv[0] * 100), hi = Math.round(iv[1] * 100);
      score.appendChild(el("div.tbq-meter", { role: "img", "aria-label": "Likely range " + lo + " to " + hi + " percent; this test " + pct, style: { "--tbq-lo": lo + "%", "--tbq-hi": hi + "%" } },
        el("span.tbq-meter__band"), el("span.tbq-meter__mark", { style: { "--tbq-at": Math.round((accNow || 0) * 100) + "%" } })));
      score.appendChild(el("p", null, plural(nScored, "question") + (partial ? " answered" : "") + " is a small sample. If you took many tests like this one, your accuracy would most likely fall between ",
        el("strong", null, lo + "% and " + hi + "%"), " (95% interval). " + (nScored < 40 ? "Short tests are noisy: one or two questions move the number a lot." : "")));
    }
    score.appendChild(el("p.tbq-small.tbq-muted", null, "This is your result on these practice questions. It is not a predicted " + E.name + " result."));
    if (partial) score.appendChild(el("p.tbq-small", null, "If the unanswered " + (res.omitted === 1 ? "question counts" : "questions count") + " as wrong, as on a real exam: " + res.correct + " of " + res.total + " (" + ui.fmtPct(res.accuracy) + "). Unanswered questions stay unused in your question bank."));
    page.appendChild(score);

    page.appendChild(el("div.tbq-row", null,
      link("tbq-btn tbq-btn--primary", "#/review/" + sid + "/1", "Review all"),
      res.incorrect ? link("tbq-btn tbq-btn--secondary", "#/review/" + sid + "/" + ((res.items.filter(function (it) { return !it.correct; })[0] || { index: 0 }).index + 1) + "?f=incorrect", "Review incorrect (" + res.incorrect + ")") : null,
      wrongN ? btn("tbq-btn tbq-btn--secondary", "Retake incorrect as a new test", function () { retakeIncorrect(res, ctx); }) : null,
      link("tbq-btn tbq-btn--secondary", "#/build", "New test"), link("tbq-btn tbq-btn--quiet", "#/home", "Home")));

    page.appendChild(TBQ.learn ? TBQ.learn.resultsAreas(sid, res) : el("section.tbq-stack", { "aria-labelledby": "tbx-r-area" }, el("h2.tbq-h2#tbx-r-area", null, "By area"),
      el("div.tbq-grid.tbq-grid--2", null, breakdown("By subject", res.bySystem), breakdown("By question type", res.byDiscipline)),
      el("p.tbq-small.tbq-muted", null, "Areas with only a few questions say little on their own. The Performance page adds up all your tests.")));
    // "Tell us what you need" (js/feedback.js): one quiet line, on every results page
    if (TBQ.feedback && typeof TBQ.feedback.line === "function") page.appendChild(TBQ.feedback.line("Free, with no sign-up. All we ask is honest feedback on what works and what you need next.", "results"));
    // time
    var target = (set.secondsPerQuestion || 90) * ((ses.timer && ses.timer.multiplier) || 1);
    function stat(label, value, sub) { return el("div.tbq-stat", null, el("div.tbq-stat__label", null, label), el("div.tbq-stat__value", null, value), sub ? el("div.tbq-stat__sub", null, sub) : null); }
    page.appendChild(el("section.tbq-stack", { "aria-labelledby": "tbx-r-time" }, el("h2.tbq-h2#tbx-r-time", null, "Time"),
      el("div.tbq-grid.tbq-grid--3", null,
        stat("Time on questions", ui.fmtTime(res.totalMs), res.answered + " answered"),
        stat("Average per question", res.meanSeconds == null ? "–" : Math.round(res.meanSeconds) + " s", "Your target is about " + Math.round(target) + " s"),
        ses.timer && ses.timer.limitMs != null && !res.blocks ? stat("Time allowed", ui.fmtTime(ses.timer.limitMs), ses.timer.multiplier > 1 ? "Extra time ×" + ses.timer.multiplier : "Standard time") : null,
        stat("First attempts", res.firstAttempt.n ? res.firstAttempt.correct + " of " + res.firstAttempt.n : "–", res.repeat.n ? "Repeats: " + res.repeat.correct + " of " + res.repeat.n : "No repeat questions"))));

    if (res.blocks && res.blocks.length > 1) {
      page.appendChild(el("div.tbq-table-wrap", null, el("table.tbq-table", null, el("caption", null, "By block"),
        el("thead", null, el("tr", null, el("th", { scope: "col" }, "Block"), el("th.tbq-num", { scope: "col" }, "Answered"), el("th.tbq-num", { scope: "col" }, "Correct"))),
        el("tbody", null, res.blocks.map(function (b) { return el("tr", null, el("th", { scope: "row" }, "Block " + (b.index + 1)), el("td.tbq-num", null, b.answered + " of " + b.total), el("td.tbq-num", null, b.correct + " of " + b.total)); })))));
    }


    // answer changes
    var ch = res.changes, chN = ch.wrongToRight + ch.rightToWrong + ch.wrongToWrong;
    page.appendChild(el("section.tbq-stack", { "aria-labelledby": "tbx-r-chg" }, el("h2.tbq-h2#tbx-r-chg", null, "Answer changes"),
      chN ? el("div.tbq-grid.tbq-grid--3", null, stat("Wrong to right", String(ch.wrongToRight), "The change helped"), stat("Right to wrong", String(ch.rightToWrong), "The change cost a point"), stat("Wrong to wrong", String(ch.wrongToWrong), "No difference"))
        : el("p.tbq-muted", null, "You did not change any final answer in this test."),
      chN ? el("p.tbq-small.tbq-muted", null, ch.rightToWrong > ch.wrongToRight ? "In this test, changing answers cost you more than it gained. Look at those questions to see what made you doubt the first choice." : "In this test, changing answers did not hurt you overall.") : null));

    // confidence
    var rated = res.items.filter(function (it) { return it.confidence && it.selected != null; });
    var conf = el("section.tbq-stack", { "aria-labelledby": "tbx-r-conf" }, el("h2.tbq-h2#tbx-r-conf", null, "Confidence"));
    if (!rated.length) conf.appendChild(el("p.tbq-muted", null, "You did not rate your confidence in this test. Rating it shows where you are sure but wrong, which is the most useful thing to review."));
    else {
      conf.appendChild(el("div.tbq-table-wrap", null, el("table.tbq-table", null, el("caption", null, "How your confidence matched your answers"),
        el("thead", null, el("tr", null, el("th", { scope: "col" }, "You said"), el("th.tbq-num", { scope: "col" }, "Correct"), el("th.tbq-num", { scope: "col" }, "Percent correct"))),
        el("tbody", null, CONF.map(function (c) {
          var of = rated.filter(function (it) { return it.confidence === c[0]; }), ok = of.filter(function (it) { return it.correct; }).length;
          return el("tr", null, el("th", { scope: "row" }, c[1]), el("td.tbq-num", null, of.length ? ok + " of " + of.length : "–"), el("td.tbq-num", null, of.length ? ui.fmtPct(ok / of.length) : "–"));
        })))));
      var cw = rated.filter(function (it) { return it.confidence === 3 && !it.correct; });
      conf.appendChild(el("h3.tbq-h3", null, "Certain but wrong (" + cw.length + ")"));
      conf.appendChild(cw.length
        ? el("div.tbq-stack.tbq-stack--sm", null, el("p.tbq-small.tbq-muted", null, "Start your review here. These are the ideas you believe but have wrong."), qList(cw, "all"))
        : el("p.tbq-muted", null, rated.some(function (it) { return it.confidence === 3; }) ? "None. When you were certain, you were right." : "You did not mark any question as certain in this test."));
    }
    page.appendChild(conf);

    // question list
    var listBox = el("div"), filter = FILTERS.some(function (f) { return f[0] === params.query.f; }) ? params.query.f : "all", chips = [];
    function qList(list, f) {
      return el("ul.tbx-qlist", null, list.map(function (it) {
        var q = S.getQuestion(it.qid);
        return el("li", null, el("a.tbx-qrow", { href: "#/review/" + sid + "/" + (it.index + 1) + (f !== "all" ? "?f=" + f : "") },
          el("span.tbx-qrow__n", null, String(it.index + 1)),
          el("span.tbx-qrow__t", null, el("span", null, q ? q.topic || lab("system", q.system) : "Question no longer in the bank"),
            el("span.tbq-small.tbq-muted", null, (it.selected == null ? "No answer" : "You: " + multi.say(it.selected)) + " · Correct: " + multi.say(it.answer) + (it.ms ? " · " + secs(it.ms) : ""))),
          el("span.tbx-qrow__c", null, it.flag ? icon("flag", { size: 16, label: "Flagged" }) : null, it.confidence === 1 ? el("span.tbq-chip", null, "Guessed") : null, verdictChip(it))));
      }));
    }
    function drawList() {
      var list = res.items.filter(function (it) { return matchFilter(it, filter); });
      listBox.textContent = "";
      listBox.appendChild(list.length ? qList(list, filter) : el("p.tbq-muted", null, "No questions match this filter."));
      chips.forEach(function (c) { c[1].setAttribute("aria-pressed", c[0] === filter ? "true" : "false"); });
    }
    var bar = el("div.tbq-row", { role: "group", "aria-label": "Show questions" }, FILTERS.map(function (f) {
      var n = res.items.filter(function (it) { return matchFilter(it, f[0]); }).length;
      var b = btn("tbq-chip", f[1] + " (" + n + ")", function () { filter = f[0]; drawList(); ctx.announce(n + " questions shown."); }, { "aria-pressed": "false" });
      chips.push([f[0], b]);
      return b;
    }));
    page.appendChild(el("section.tbq-stack", { "aria-labelledby": "tbx-r-q" }, el("h2.tbq-h2#tbx-r-q", null, "Questions"), bar, listBox));
    drawList();
    root.appendChild(page);
    return warn.off;
  }

  /* ════════════════════════════════════════════════════════════════════
   * VIEWS: review  #/review/<sessionId>/<index>   and   question  #/question/<questionId>
   * ════════════════════════════════════════════════════════════════════ */
  function sideTools(q, o) {
    // flag + note + report, shared by review and single-question views. o: { sid }
    var st = S.questionStatus(q.id), flagged = st.flagged;
    var noteText = el("p.tbx-notetext"), noteBtn;
    var flagBtn = btn("tbq-btn tbq-btn--secondary tbq-btn--sm", null, function () {
      var r = track(S.setQuestionFlag(q.id, !flagged));
      if (!r.ok && r.persisted !== false) return;
      flagged = !flagged; sync(); ui.toast(flagged ? "Question flagged." : "Flag removed.", { timeout: 2500 });
    }, { "aria-pressed": "false" });
    function sync() {
      flagBtn.textContent = ""; flagBtn.appendChild(icon("flag", { size: 18 })); flagBtn.appendChild(doc.createTextNode(flagged ? "Flagged" : "Flag"));
      flagBtn.setAttribute("aria-pressed", flagged ? "true" : "false");
    }
    function drawNote(t) {
      noteText.textContent = t ? "Your note: " + t : ""; noteText.hidden = !t;
      noteBtn.lastChild.textContent = t ? "Edit note" : "Add a note";
    }
    noteBtn = btn("tbq-btn tbq-btn--secondary tbq-btn--sm", [icon("note", { size: 18 }), el("span", null, "")], function () { openNote(q.id, drawNote); });
    sync(); drawNote(st.note);
    return el("div.tbq-stack.tbq-stack--sm", null, el("div.tbq-row", null, flagBtn, noteBtn), noteText, o && o.cause ? causeChips(q.id) : null, reportBox(q, o));
  }

  function renderReview(root, params, ctx) {
    S = ctx.store || TBQ.store;
    var sid = params.args[0], res = sid ? S.getResults(sid) : null;
    if (!res) { unfinished(root, ctx, sid); return; }
    // ?f=incorrect|flagged|guessed ("wrong" = incorrect); ?area=system:hpb keeps Previous / Next inside one area
    var fq = params.query.f === "wrong" ? "incorrect" : params.query.f;
    var filter = FILTERS.some(function (f) { return f[0] === fq; }) ? fq : "all";
    var area = params.query.area && TBQ.learn ? TBQ.learn.parseArea(params.query.area) : null;
    var idx = reviewIndex(params.args[1]);
    if (!(idx >= 0 && idx < res.items.length)) idx = 0;
    var it = res.items[idx], q = S.getQuestion(it.qid), set = settings();
    var list = res.items.filter(function (x) { return matchFilter(x, filter) && (!area || TBQ.learn.inArea(S.getQuestion(x.qid), area)); }).map(function (x) { return x.index; });
    var at = list.indexOf(idx), prev = null, next = null, i;
    if (at > -1) { prev = at > 0 ? list[at - 1] : null; next = at < list.length - 1 ? list[at + 1] : null; }
    else { for (i = 0; i < list.length; i++) { if (list[i] < idx) prev = list[i]; else if (list[i] > idx && next === null) next = list[i]; } }
    function query() {
      var parts = [];
      if (area) parts.push("area=" + encodeURIComponent(area.key));
      if (filter !== "all") parts.push("f=" + (params.query.f === "wrong" ? "wrong" : filter));
      return parts.length ? "?" + parts.join("&") : "";
    }
    function href(n) { return "#/review/" + sid + "/" + (n + 1) + query(); }
    var posText = area ? (at > -1 ? (at + 1) + " of " + list.length : String(list.length))
      : filter === "all" ? (idx + 1) + " of " + res.items.length : (at > -1 ? (at + 1) + " of " + list.length : list.length) + " " + filter;
    function navRow(cls) {
      return el("nav.tbx-revnav" + (cls || ""), { "aria-label": "Review navigation" },
        prev === null ? el("span.tbq-btn.tbq-btn--secondary", { "aria-disabled": "true" }, icon("chevron-left"), "Previous") : el("a.tbq-btn.tbq-btn--secondary", { href: href(prev) }, icon("chevron-left"), "Previous"),
        el("span.tbx-revnav__pos", null, posText),
        next === null ? el("span.tbq-btn.tbq-btn--secondary", { "aria-disabled": "true" }, "Next", icon("chevron-right")) : el("a.tbq-btn.tbq-btn--primary", { href: href(next) }, "Next", icon("chevron-right")));
    }
    var warn = saveBanner(), backHref = "#/results/" + sid + (area ? "?area=" + encodeURIComponent(area.key) : filter !== "all" ? "?f=" + filter : "");
    var qside = el("div.tbx-revpane.tbx-revpane--q"), xside = el("div.tbx-revpane.tbx-revpane--x"), revsplit = el("div.tbx-revsplit", null, qside, xside);
    applySplit(revsplit);
    var page = el("div.tbq-page.tbq-page--narrow.tbq-stack.tbx-rev", null, warn.el,
      el("p.tbq-crumb", null, el("a", { href: backHref }, area ? "← Back to results: " + area.label : "← Back to results")),
      el("div.tbq-row.tbq-row--between", null, el("h1.tbq-h1", null, "Question " + (idx + 1) + " of " + res.items.length),
        el("div.tbq-row", null, verdictChip(it), it.flag ? el("span.tbq-chip.tbq-chip--accent", null, "Flagged in the test") : null)),
      area ? el("p.tbq-small.tbq-muted", null, "Showing: " + area.label + (filter !== "all" ? ", " + (filter === "incorrect" ? "missed and not answered" : filter) : ", all questions in this area")) : null,
      navRow());
    if (!q) page.appendChild(ui.banner("warning", "This question is no longer in the question bank on this device, so it cannot be shown."));
    else {
      var m = marksFor(S.getSession(sid), sid, q.id);
      qside.appendChild(buildQuestion(q, { selected: it.selected, struck: m.s, highlights: m.h, locked: true, reveal: true, answer: it.answer, glossary: false }).el);
      var meta = [];
      if (it.selected == null) meta.push("You did not answer this question.");
      if (it.ms) meta.push("Time: " + secs(it.ms));
      if (it.confidence) meta.push("You said: " + lab("confidence", it.confidence).toLowerCase());
      if (it.changes) meta.push("Answer changed " + (it.changes === 1 ? "once" : it.changes + " times"));
      if (meta.length) qside.appendChild(el("p.tbq-small.tbq-muted", null, meta.join(" · ")));
      xside.appendChild(el("h2.tbq-vh", null, "Explanation"));   // keeps the heading order h1 > h2 > h3 for screen readers
      xside.appendChild(buildExplanation(q, it.selected));
      xside.appendChild(sideTools(q, { cause: it.selected != null && !it.correct, selected: it.selected }));
      page.appendChild(revsplit);
    }
    page.appendChild(navRow(".tbx-revnav--end"));
    if (area) page.appendChild(el("div.tbq-row", null, link("tbq-btn tbq-btn--secondary", backHref, "Back to results")));
    root.appendChild(page);
    // Wide screens: the review fills the screen (no site chrome) with the question and the explanation side by side.
    var mq = window.matchMedia ? window.matchMedia("(min-width: 1100px)") : null;
    function fitScreen() { var on = !!(mq && mq.matches && q); page.classList.toggle("tbx-rev--full", on); ctx.setChrome(on ? "none" : "full"); }
    fitScreen();
    if (mq) { if (mq.addEventListener) mq.addEventListener("change", fitScreen); else if (mq.addListener) mq.addListener(fitScreen); }
    var off = set.keyboardShortcuts !== false ? ui.onKey({
      n: function () { if (next === null) return false; ctx.go(href(next)); }, ArrowRight: function () { if (next === null) return false; ctx.go(href(next)); },
      p: function () { if (prev === null) return false; ctx.go(href(prev)); }, ArrowLeft: function () { if (prev === null) return false; ctx.go(href(prev)); }
    }) : null;
    return function () {
      warn.off(); if (off) off();
      if (mq) { if (mq.removeEventListener) mq.removeEventListener("change", fitScreen); else if (mq.removeListener) mq.removeListener(fitScreen); }
    };
  }

  function renderQuestionView(root, params, ctx) {
    S = ctx.store || TBQ.store;
    var q = params.args[0] ? S.getQuestion(params.args[0]) : null;
    if (!q) { notFound(root, ctx, "Question not found", "There is no question with that ID in the question bank on this device."); return; }
    if (params.query.from && TBQ.learn) return renderLastAttempt(root, params, ctx, q);
    var st = { selected: null, struck: [], highlights: [], locked: false, reveal: false, answer: null, glossary: settings().showGlossary !== false };
    var qv = buildQuestion(q, st, {
      onSelect: function (id) { st.selected = id; qv.sync(); },
      onStrike: function (id) { st.struck = st.struck.indexOf(id) < 0 ? st.struck.concat([id]) : st.struck.filter(function (x) { return x !== id; }); if (multi.has(st.selected, id)) st.selected = multi.toggle(st.selected, id); qv.sync(); }
    });
    var after = el("div.tbx-after");
    var showBtn = btn("tbq-btn tbq-btn--primary", "Show answer", function () {
      st.locked = true; st.reveal = true; st.answer = q.answer; qv.sync();
      showBtn.hidden = true; hint.hidden = true;
      var ok = st.selected === q.answer;
      var head = el("h2.tbx-verdict" + (st.selected == null ? "" : ok ? ".is-ok" : ".is-bad"), { tabindex: "-1" }, st.selected == null ? null : icon(ok ? "check" : "x"),
        st.selected == null ? multi.answerIs(q.answer) : ok ? "Correct" : "Incorrect. " + multi.answerIs(q.answer));
      after.appendChild(head); after.appendChild(buildExplanation(q, st.selected));
      focus(head); ctx.announce(head.textContent);
    });
    var hint = el("p.tbq-small.tbq-muted", null, "Browsing one question does not count in your statistics. Pick an answer if you like, then show the answer.");
    var hist = S.questionStatus(q.id);
    var page = el("div.tbq-page.tbq-page--narrow.tbq-stack", null,
      el("p.tbq-crumb", null, el("a", { href: "#/browse" }, "← Browse questions")),
      el("div.tbq-row.tbq-row--between", null, el("h1.tbq-h1", null, "Practice question"),
        el("div.tbq-row", null, statusChip(q), el("span.tbq-chip", null, lab("step", q.step)))),
      hist.attempts ? el("p.tbq-small.tbq-muted", null, "You have answered this question " + (hist.attempts === 1 ? "once" : hist.attempts + " times") + ". Last result: " + hist.status + ".") : null,
      qv.el, el("div.tbq-row", null, showBtn), hint, after, sideTools(q, { getSelected: function () { return st.selected; } }));
    root.appendChild(page);
  }

  /* #/question/<id>?from=stats|highyield&area=system:hpb&step=<exam> : the learner's most recent attempt at a question
     answered outside one test (Performance drill-down, High-yield review), with Previous / Next through that list. */
  function renderLastAttempt(root, params, ctx, q) {
    var L = TBQ.learn, ctxList = L.listContext(params.query), ids = ctxList.ids, at = ids.indexOf(q.id);
    var h = S.getHistory(q.id), last = h && h.attempts.length ? h.attempts[h.attempts.length - 1] : null, set = settings();
    var sel = last ? last.selected : null, ok = !!(last && last.correct);
    var prev = at > 0 ? ids[at - 1] : null, next = at > -1 && at < ids.length - 1 ? ids[at + 1] : null;
    function href(id) { return "#/question/" + encodeURIComponent(id) + ctxList.query; }
    function navRow(cls) {
      return el("nav.tbx-revnav" + (cls || ""), { "aria-label": "Review navigation" },
        prev === null ? el("span.tbq-btn.tbq-btn--secondary", { "aria-disabled": "true" }, icon("chevron-left"), "Previous") : el("a.tbq-btn.tbq-btn--secondary", { href: href(prev) }, icon("chevron-left"), "Previous"),
        el("span.tbx-revnav__pos", null, at > -1 ? (at + 1) + " of " + ids.length : "–"),
        next === null ? el("span.tbq-btn.tbq-btn--secondary", { "aria-disabled": "true" }, "Next", icon("chevron-right")) : el("a.tbq-btn.tbq-btn--primary", { href: href(next) }, "Next", icon("chevron-right")));
    }
    var verdict = !last ? el("p.tbq-muted", null, "You have not answered this question yet. " + multi.answerIs(q.answer))
      : el("h2.tbx-verdict" + (ok ? ".is-ok" : ".is-bad"), null, icon(ok ? "check" : "x"),
        sel == null ? "No answer. " + multi.answerIs(q.answer) : ok ? "Your most recent answer, " + multi.say(sel) + ", was correct." : "Your most recent answer was " + multi.say(sel) + ". " + multi.answerIs(q.answer));
    var meta = [];
    if (last) {
      meta.push("Answered " + new Date(last.at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }));
      if (last.ms) meta.push("time " + secs(last.ms));
      if (last.confidence) meta.push("you said: " + lab("confidence", last.confidence).toLowerCase());
      if (h.n > 1) meta.push(plural(h.n, "attempt") + " in all");
    }
    var page = el("div.tbq-page.tbq-page--narrow.tbq-stack", null,
      el("p.tbq-crumb", null, el("a", { href: ctxList.back }, "← " + ctxList.backLabel)),
      el("div.tbq-row.tbq-row--between", null, el("h1.tbq-h1", null, "Question review"),
        el("div.tbq-row", null, statusChip(q), el("span.tbq-chip", null, lab("step", q.step)))),
      el("p.tbq-small.tbq-muted", null, "Showing: " + ctxList.label),
      navRow(),
      buildQuestion(q, { selected: sel, struck: [], highlights: [], locked: true, reveal: true, answer: q.answer, glossary: false }).el,
      verdict,
      meta.length ? el("p.tbq-small.tbq-muted", null, meta.join(" · ")) : null,
      el("h2.tbq-vh", null, "Explanation"),
      buildExplanation(q, sel),
      sideTools(q, { cause: !!last && !ok }),
      el("div.tbq-row", null, link("tbq-btn tbq-btn--quiet tbq-btn--sm", "#/question/" + encodeURIComponent(q.id), "Answer it again without the answer shown")),
      navRow(".tbx-revnav--end"),
      el("div.tbq-row", null, link("tbq-btn tbq-btn--secondary", ctxList.back, ctxList.backLabel)));
    root.appendChild(page);
    return set.keyboardShortcuts !== false ? ui.onKey({
      n: function () { if (next === null) return false; ctx.go(href(next)); }, ArrowRight: function () { if (next === null) return false; ctx.go(href(next)); },
      p: function () { if (prev === null) return false; ctx.go(href(prev)); }, ArrowLeft: function () { if (prev === null) return false; ctx.go(href(prev)); }
    }) : undefined;
  }

  /* Helpers shared with js/sim.js (the exam-simulation screen). */
  TBQ.examKit = { splitParas: splitParas, mergeHl: mergeHl, paraNode: paraNode, captureSelection: captureSelection, tableNode: tableNode,
    track: track, saveBanner: saveBanner, loadLabs: loadLabs, focus: focus, modalOpen: modalOpen, settings: settings };

  /* ───────────────────────── registration ───────────────────────── */
  TBQ.views.exam = { title: "Test", chrome: "none", render: renderExam };
  TBQ.views.results = { title: "Results", render: renderResults };
  TBQ.views.review = { title: function (p) { return "Review question " + (reviewIndex(p.args[1]) + 1); }, render: renderReview };
  TBQ.views.question = { title: "Question", nav: "browse", render: renderQuestionView };
})();
