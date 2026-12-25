/* app.js — shell for the exam pages (/pance/, /abim/, ...): router, chrome, UI helpers, boot.
 * Classic deferred script. Load order: store.js, report.js, analytics.js, app.js, grow.js, exam.js, sim.js, views.js, report-ui.js, learn.js, guides.js, memorize.js, feedback.js. No dependencies.
 *
 * ── CONTRACT FOR VIEW AUTHORS ───────────────────────────────────────────────────────────────
 * Global: window.TBQ. This file never replaces TBQ.store.
 *
 * Register a view (before or after this file runs; late registration re-renders the route):
 *   TBQ.views.<name> = {
 *     title:  "Performance" | function (params) -> string,   // document.title + live announcement
 *     chrome: "none",                 // optional. Hides site bar, app header, tab bar, footer.
 *     nav:    "stats",                // optional. Which tab gets aria-current (see NAV ids).
 *     render: function (root, params, ctx) { ... return cleanup; }   // may be async
 *   };
 *   (TBQ.register(name, view) does the same thing.)
 *
 *   root    an empty <div class="tbq-view__body"> owned by this render. Put an <h1> in it (or
 *           mark another element with data-tbq-focus): focus moves there after navigation.
 *   params  { name, args: string[], query: {k: v}, path }   e.g. #/review/s1/3?f=wrong ->
 *           { name: "review", args: ["s1", "3"], query: { f: "wrong" }, path: "/review/s1/3?f=wrong" }
 *   ctx     { route (= params), bank, store, ui, go, intro,
 *             setTitle(str), setChrome("none" | "full"), announce(str), isCurrent(),
 *             beforeLeave }      // set ctx.beforeLeave = function (nextParams) -> bool | Promise<bool>;
 *                                // false keeps the user on this view (hash navigation only). While a
 *                                // returned Promise is pending the address stays on this view (Back /
 *                                // Forward are stepped back), only one question is open at a time, and
 *                                // going Back / Forward onto this view answers it with "stay".
 *           ctx.intro is the static intro <section> from index.html (it contains an <h1>).
 *   return  nothing, a cleanup function, or a Promise of either. Cleanup runs once, before the
 *           next view renders. If the user leaves while an async render is pending, its cleanup
 *           runs as soon as it resolves; check ctx.isCurrent() after each await.
 *   A throw / rejection shows an error state with Retry. A route with no view shows a placeholder.
 *
 * Routes (hash): #/home (default) #/build #/exam/<sessionId> #/results/<sessionId>
 *   #/review/<sessionId>/<index> #/question/<questionId> #/stats #/plan #/browse #/settings #/help
 *   #/start/<step>  (starts a 10-question test for that exam, e.g. #/start/pance)
 *   #/guides  #/guides/<system id>   Study guides, one per subject (js/guides.js; data/guides.json)
 *   #/install  #/more   Add to home screen, Apps by Dr. C (js/grow.js)
 *   There is no sign-up and no sync in this app: no #/save or #/sync route, and no request to any account service.
 *   #/feedback  "Tell us what you need": optional feedback sent by the learner's own email app (js/feedback.js). The header
 *               link [data-tbq-feedback] "Feedback" (accessible name "Give feedback") shows from 860 px up; narrower screens reach it from Help and Home.
 *   #/messages  (replies to the learner's question reports; js/report-ui.js. The header link [data-tbq-messages] starts
 *               hidden and report-ui.js shows it with its unread .tbq-badge.)
 *   #/results/<sid>?area=system:cardio | subject:pathology   one area of a finished test (js/learn.js)
 *   #/review/<sid>/<index>?area=<area>&f=wrong   review with Previous / Next only inside that area (and filter)
 *   #/stats?area=<area>&step=<step|all>   one area of all practice so far (js/learn.js)
 *   #/question/<id>?from=stats|highyield&...   the learner's most recent attempt, with Previous / Next in that list
 *   #/highyield?step=<step|all>&g=system|subject   High-yield review: points and memory aids of missed questions
 *   #/memorize?s=<section>   "How to memorize for " + E.the guide (js/memorize.js)
 *   #/build?preset=simulation|system|subject|weakest|missed   the builder with a "How do you want to practise?" choice applied (views.js)
 *   /<page>/?step=<step> opens the app with that exam chosen (handled in views.js; this app has one exam).
 * Each render dispatches window "tbq:route" (detail: { name, args, query, path }) before the view runs; js/analytics.js
 *   turns it into the practice_view usage event (sent only with analytics consent).
 * NAV ids: home, build, stats, plan, browse, settings. Header links also carry: guides, help, messages, feedback, more.
 *
 * TBQ.go(path, {replace})   navigate: "/stats", "#/exam/abc", "review/abc/2". Same path re-renders.
 * TBQ.route()               current params, or null before the router starts.
 * TBQ.ready                 Promise<bank>, resolves once TBQ.store.loadBank() has succeeded.
 * TBQ.bank                  the bank (after ready).
 * TBQ.applySettings(s)      apply { theme: "auto"|"light"|"dark", fontScale: 0.85..1.5,
 *                           reducedMotion: true | "on" (else off) } to the page. Call after saving settings.
 *                           (Also applied on a window "tbq:settings" event with detail = settings.)
 *
 * TBQ.ui
 *   el(tag, attrs, ...children) -> Element. tag may carry classes/id: "div.tbq-card#x".
 *       attrs: class, id, text (textContent), dataset {..}, style {..} or string, on {event: fn}
 *       or onclick-style function props, anything else -> setAttribute (true -> "", false/null
 *       -> omitted). Children: Node | string | number | array | null. Strings are always text.
 *   text(str) -> DocumentFragment of <p>, split on blank lines; single newlines become <br>.
 *   icon(name, {size = 20, label}) -> <svg>. Names: flag note calculator flask clock check x
 *       chevron-left chevron-right chevron-up chevron-down pause play settings book chart
 *       calendar download upload highlight strike home plus list search info warning help
 *   toast(msg, {kind: "info"|"success"|"warning"|"error", timeout = 5000 (0 = stays),
 *       action: {label, onClick}}) -> { close() }
 *   modal({title, body: string|Node, actions: [{label, value, kind: "primary"|"secondary"|
 *       "quiet"|"danger", autofocus, onClick(close) -> false keeps it open}], dismissible = true,
 *       wide}) -> Promise<value> with .close(value) and .el. Resolves with the clicked action's
 *       value, or null on Esc / backdrop / close button. Focus is trapped and then restored.
 *   confirm(msg, {title, okLabel, cancelLabel, danger}) -> Promise<boolean>
 *   fmtTime(ms) -> "m:ss" or "h:mm:ss"       fmtPct(x, digits = 0) -> "62%" for x in 0..1 ("–" if not a number)
 *   debounce(fn, ms = 200) -> fn (with .cancel())
 *   onKey(map, {target = document, allowInInputs = false, allowInModal = false}) -> unbind()
 *       map keys: "a", "1", "?", "Enter", "Escape", "space", "ArrowLeft", "alt+n", "ctrl+Enter",
 *       "shift+Tab". Ignored while typing in a field or while a modal is open. A handler that
 *       returns false leaves the browser default alone; otherwise preventDefault is called.
 *   empty({icon, title, body, actions: Node[]}) -> .tbq-empty element
 *   banner(kind, content) -> .tbq-banner element     skeleton(lines = 4) -> loading placeholder
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 */
(function () {
  "use strict";
  var E = (typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : {}).TB_EXAM;   // this page's exam settings (<page>/exam.js, written by _tools/exam-prep/build.mjs)
  var TBQ = (window.TBQ = window.TBQ || {});
  if (TBQ.__shell) return;
  TBQ.__shell = 1;

  var doc = document, html = doc.documentElement;
  var HOME_TITLE = doc.title;
  var SUFFIX = E.app + " | TebScribe";
  var ROUTES = {
    home: { title: "Home", nav: "home" },
    build: { title: "New test", nav: "build" },
    exam: { title: "Test" },
    results: { title: "Results" },
    review: { title: "Review" },
    question: { title: "Question", nav: "browse" },
    stats: { title: "Performance", nav: "stats" },
    plan: { title: "Study plan", nav: "plan" },
    browse: { title: "Browse", nav: "browse" },
    settings: { title: "Settings", nav: "settings" },
    help: { title: "Help", nav: "help" },
    messages: { title: "Messages", nav: "messages" },
    feedback: { title: "Tell us what you need", nav: "feedback" },
    highyield: { title: "High-yield review", nav: "stats" },
    memorize: { title: "How to memorize for " + E.the, nav: "help" },
    guides: { title: "Study guides", nav: "guides" },
    start: { title: "Starting a test" },
    install: { title: "Add to home screen", nav: "settings" },
    more: { title: "Apps by Dr. C", nav: "more" }
  };
  var NAV = [
    { id: "home", label: "Home", icon: "home" },
    { id: "build", label: "New test", short: "Test", icon: "plus" },
    { id: "stats", label: "Performance", short: "Stats", icon: "chart" },
    { id: "plan", label: "Study plan", short: "Plan", icon: "calendar" },
    { id: "browse", label: "Browse", icon: "list" },
    { id: "settings", label: "Settings", icon: "settings" }
  ];

  /* ───────────────────────────── ui helpers ───────────────────────────── */
  function append(parent, kids) {
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k == null || k === false || k === true) continue;
      if (Array.isArray(k)) append(parent, k);
      else parent.appendChild(k.nodeType ? k : doc.createTextNode(String(k)));
    }
    return parent;
  }

  function el(tag, attrs) {
    var parts = String(tag || "div").split(/(?=[.#])/), node = doc.createElement(parts[0] || "div"), i, k, v;
    for (i = 1; i < parts.length; i++) {
      if (parts[i].charAt(0) === "#") node.id = parts[i].slice(1);
      else node.classList.add(parts[i].slice(1));
    }
    if (attrs && typeof attrs === "object" && !attrs.nodeType && !Array.isArray(attrs)) {
      for (k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
        v = attrs[k];
        if (v == null || v === false) continue;
        if (k === "class" || k === "className") String(v).split(/\s+/).forEach(function (c) { if (c) node.classList.add(c); });
        else if (k === "text") node.textContent = String(v);
        else if (k === "dataset") { for (var d in v) if (v[d] != null) node.dataset[d] = v[d]; }
        else if (k === "style" && typeof v === "object") { for (var s in v) { if (s.indexOf("--") === 0) node.style.setProperty(s, v[s]); else node.style[s] = v[s]; } }
        else if (k === "on" && typeof v === "object") { for (var ev in v) node.addEventListener(ev, v[ev]); }
        else if (typeof v === "function" && k.slice(0, 2) === "on") node.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === "html" || k === "innerHTML" || k === "outerHTML") continue; // never: text only
        else if (k === "value" || k === "checked" || k === "disabled" || k === "selected" || k === "hidden") { node[k] = v; if (v === true) node.setAttribute(k, ""); else if (k === "value") node.setAttribute(k, v); }
        else node.setAttribute(k, v === true ? "" : String(v));
      }
      append(node, Array.prototype.slice.call(arguments, 2));
    } else {
      append(node, Array.prototype.slice.call(arguments, 1));
    }
    return node;
  }

  function text(str) {
    var frag = doc.createDocumentFragment();
    String(str == null ? "" : str).replace(/\r\n?/g, "\n").split(/\n\s*\n/).forEach(function (para) {
      para = para.replace(/^\n+|\s+$/g, "");
      if (!para) return;
      var p = doc.createElement("p");
      para.split("\n").forEach(function (line, i) {
        if (i) p.appendChild(doc.createElement("br"));
        p.appendChild(doc.createTextNode(line));
      });
      frag.appendChild(p);
    });
    return frag;
  }

  // 24x24 stroke icons. Path data only; nothing here comes from user or bank content.
  var ICONS = {
    flag: "M5 21V4m0 1h11l-2 4 2 4H5",
    note: "M5 4h14v11l-5 5H5zM14 20v-5h5M8 9h8M8 13h4",
    calculator: "M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01",
    flask: "M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M8 15h8",
    clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
    check: "M5 12.5l4.5 4.5L19 7.5",
    x: "M6 6l12 12M18 6L6 18",
    "chevron-left": "M15 5l-7 7 7 7",
    "chevron-right": "M9 5l7 7-7 7",
    "chevron-up": "M5 15l7-7 7 7",
    "chevron-down": "M5 9l7 7 7-7",
    pause: "M8 5v14M16 5v14",
    play: "M7 4.5v15l12-7.5z",
    settings: "M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1M15 5v4M9 10v4M17 15v4",
    book: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h7",
    chart: "M4 20h16M7 20v-6M12 20V5M17 20v-9",
    calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
    download: "M12 4v11m0 0l-4-4m4 4l4-4M5 20h14",
    upload: "M12 16V5m0 0L8 9m4-4l4 4M5 20h14",
    highlight: "M14 4l6 6-8 8H6v-6zM4 21h16",
    strike: "M4 12h16M8 7c0-2 1.8-3 4-3s4 1 4 3M16 16c0 2.2-1.8 4-4 4s-4-1.8-4-3.5",
    home: "M4 11l8-7 8 7M6 10v10h4v-6h4v6h4V10",
    plus: "M12 5v14M5 12h14",
    list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
    search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5",
    info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5h.01",
    warning: "M12 4l9.5 16h-19zM12 10v4.5M12 17.5h.01",
    help: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"
  };
  var SVGNS = "http://www.w3.org/2000/svg";
  function icon(name, opts) {
    opts = opts || {};
    var size = opts.size || 20, svg = doc.createElementNS(SVGNS, "svg"), p = doc.createElementNS(SVGNS, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", size);
    svg.setAttribute("height", size);
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("class", "tbq-icon tbq-icon--" + (ICONS[name] ? name : "none"));
    if (opts.label) { svg.setAttribute("role", "img"); svg.setAttribute("aria-label", opts.label); }
    else { svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false"); }
    p.setAttribute("d", ICONS[name] || "");
    svg.appendChild(p);
    return svg;
  }

  function fmtTime(ms) {
    var s = Math.max(0, Math.round((Number(ms) || 0) / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    var two = function (n) { return (n < 10 ? "0" : "") + n; };
    return h ? h + ":" + two(m) + ":" + two(r) : m + ":" + two(r);
  }
  function fmtPct(x, digits) {
    if (typeof x !== "number" || !isFinite(x)) return "–";
    return (x * 100).toFixed(digits || 0) + "%";
  }
  function debounce(fn, ms) {
    var t;
    function run() { var a = arguments, self = this; clearTimeout(t); t = setTimeout(function () { fn.apply(self, a); }, ms == null ? 200 : ms); }
    run.cancel = function () { clearTimeout(t); };
    return run;
  }

  var statusEl, overlays, toastBox, modals = [];
  function overlayRoot() {
    if (!overlays) { overlays = doc.getElementById("tbq-overlays") || doc.body.appendChild(el("div#tbq-overlays")); }
    return overlays;
  }
  var announceTimer;
  function announce(msg) {
    statusEl = statusEl || doc.getElementById("tbq-status");
    if (!statusEl) return;
    statusEl.textContent = "";
    clearTimeout(announceTimer);
    announceTimer = setTimeout(function () { statusEl.textContent = String(msg || ""); }, 60);
  }

  function typing(t) {
    if (!t || !t.tagName) return false;
    if (t.isContentEditable) return true;
    var n = t.tagName;
    if (n === "TEXTAREA" || n === "SELECT") return true;
    return n === "INPUT" && !/^(checkbox|radio|button|submit|reset|range|file|color)$/i.test(t.type || "text");
  }
  function onKey(map, opts) {
    opts = opts || {};
    var target = opts.target || doc, norm = {};
    Object.keys(map || {}).forEach(function (k) {
      var bits = k.split("+"), key = bits.pop();
      if (key === "" && k.slice(-1) === "+") key = "+";
      key = key.length === 1 ? key.toLowerCase() : key === "space" || key === "Space" ? "space" : key;
      var mods = bits.map(function (b) { return b.toLowerCase(); }).filter(Boolean);
      var id = ["ctrl", "alt", "meta", "shift"].filter(function (mm) { return mods.indexOf(mm) > -1; }).concat(key).join("+");
      norm[id] = map[k];
    });
    function handler(e) {
      if (e.defaultPrevented || e.isComposing) return;
      if (!opts.allowInModal && modals.length && !(target !== doc && modals[modals.length - 1].box.contains(target))) return;
      if (!opts.allowInInputs && typing(e.target)) return;
      var key = e.key;
      if (key == null) return;
      if (key === " " || key === "Spacebar") key = "space";
      else if (key.length === 1) key = key.toLowerCase();
      var id = (e.ctrlKey ? "ctrl+" : "") + (e.altKey ? "alt+" : "") + (e.metaKey ? "meta+" : "") + (e.shiftKey && key.length > 1 && key !== "space" ? "shift+" : "") + key;
      var fn = norm[id];
      if (!fn && e.shiftKey && key === "space") fn = norm["shift+space"];
      if (typeof fn !== "function") return;
      if (fn(e) !== false) e.preventDefault();
    }
    target.addEventListener("keydown", handler);
    return function unbind() { target.removeEventListener("keydown", handler); };
  }

  function toast(msg, opts) {
    opts = opts || {};
    var kind = /^(success|warning|error)$/.test(opts.kind) ? opts.kind : "info", timer, closed = false;
    if (!toastBox) toastBox = overlayRoot().appendChild(el("div.tbq-toasts"));
    var node = el("div.tbq-toast.tbq-toast--" + kind, { role: kind === "error" ? "alert" : "status" },
      el("span.tbq-toast__msg", null, String(msg)));
    function close() {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      if (node.parentNode) node.parentNode.removeChild(node);
    }
    if (opts.action && opts.action.label) {
      node.appendChild(el("button.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { type: "button", onclick: function () {
        close();
        if (typeof opts.action.onClick === "function") opts.action.onClick();
      } }, opts.action.label));
    }
    node.appendChild(el("button.tbq-iconbtn", { type: "button", "aria-label": "Dismiss message", onclick: close }, icon("x", { size: 18 })));
    toastBox.appendChild(node);
    while (toastBox.children.length > 3) toastBox.removeChild(toastBox.firstChild);
    var ms = opts.timeout == null ? (opts.action ? 0 : 5000) : opts.timeout;
    if (ms > 0) timer = setTimeout(close, ms);
    return { close: close, el: node };
  }

  var FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
  function focusables(root) {
    return Array.prototype.filter.call(root.querySelectorAll(FOCUSABLE), function (n) {
      return n.getClientRects().length > 0;
    });
  }
  function setInert(on) {
    Array.prototype.forEach.call(doc.body.children, function (n) {
      if (n === overlays || n.tagName === "SCRIPT" || n.id === "tb-consent") return; // the consent banner stays usable
      if (on) { if (!n.hasAttribute("inert")) { n.setAttribute("inert", ""); n.setAttribute("data-tbq-inert", ""); } }
      else if (n.hasAttribute("data-tbq-inert")) { n.removeAttribute("inert"); n.removeAttribute("data-tbq-inert"); }
    });
    html.classList.toggle("tbq-modal-open", on);
  }
  var uid = 0;
  function modal(opts) {
    opts = opts || {};
    var dismissible = opts.dismissible !== false, prev = doc.activeElement, resolve, closed = false;
    var promise = new Promise(function (r) { resolve = r; });
    var titleId = "tbq-m" + (++uid);
    var actions = opts.actions && opts.actions.length ? opts.actions : [{ label: "Close", value: null, kind: "primary" }];
    var auto = null;
    var body = el("div.tbq-modal__body", null, typeof opts.body === "string" ? text(opts.body) : opts.body);
    var foot = el("div.tbq-modal__actions", null, actions.map(function (a) {
      var kind = /^(primary|secondary|quiet|danger)$/.test(a.kind) ? a.kind : "secondary";
      var b = el("button.tbq-btn.tbq-btn--" + kind, { type: "button", onclick: function () {
        if (typeof a.onClick === "function" && a.onClick(close) === false) return;
        close(a.value === undefined ? a.label : a.value);
      } }, a.label);
      if (a.autofocus) auto = b;
      return b;
    }));
    var box = el("div.tbq-modal" + (opts.wide ? ".tbq-modal--wide" : ""), { role: "dialog", "aria-modal": "true", "aria-labelledby": titleId, tabindex: "-1" },
      el("div.tbq-modal__head", null,
        el("h2.tbq-modal__title", { id: titleId }, opts.title || "Message"),
        dismissible ? el("button.tbq-iconbtn", { type: "button", "aria-label": "Close dialog", onclick: function () { close(null); } }, icon("x")) : null),
      body, foot);
    var back = el("div.tbq-backdrop", null, box);
    var entry = { box: box, close: close, dismissible: dismissible };

    function close(value) {
      if (closed) return;
      closed = true;
      var i = modals.indexOf(entry);
      if (i > -1) modals.splice(i, 1);
      back.removeEventListener("keydown", keys);
      if (back.parentNode) back.parentNode.removeChild(back);
      if (!modals.length) setInert(false);
      else modals[modals.length - 1].back.removeAttribute("inert");
      if (prev && typeof prev.focus === "function" && doc.contains(prev)) { try { prev.focus({ preventScroll: true }); } catch (e) {} }
      resolve(value === undefined ? null : value);
    }
    function keys(e) {
      if (e.key === "Escape" || e.key === "Esc") {
        e.stopPropagation();
        if (dismissible) { e.preventDefault(); close(null); }
        return;
      }
      if (e.key !== "Tab") return;
      var f = focusables(box);
      if (!f.length) { e.preventDefault(); box.focus(); return; }
      var first = f[0], last = f[f.length - 1], a = doc.activeElement;
      if (e.shiftKey && (a === first || a === box || !box.contains(a))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (a === last || !box.contains(a))) { e.preventDefault(); first.focus(); }
    }
    entry.back = back;
    back.addEventListener("keydown", keys);
    back.addEventListener("mousedown", function (e) { if (e.target === back && dismissible) close(null); });
    if (modals.length) modals[modals.length - 1].back.setAttribute("inert", "");
    modals.push(entry);
    overlayRoot().appendChild(back);
    setInert(true);
    var target = auto || focusables(body)[0] || box;
    try { target.focus({ preventScroll: true }); } catch (e) { box.focus(); }
    promise.close = close;
    promise.el = box;
    return promise;
  }
  // Focus that escapes an open dialog (mouse click on the page edge, assistive tech) comes back.
  doc.addEventListener("focusin", function (e) {
    if (!modals.length) return;
    var top = modals[modals.length - 1];
    if (!top.box.contains(e.target) && !(toastBox && toastBox.contains(e.target)) && !(e.target.closest && e.target.closest("#tb-consent"))) { try { top.box.focus({ preventScroll: true }); } catch (err) {} }
  });

  function confirmDialog(msg, opts) {
    opts = opts || {};
    return modal({
      title: opts.title || "Please confirm",
      body: typeof msg === "string" ? msg : msg,
      actions: [
        { label: opts.cancelLabel || "Cancel", value: false, kind: "secondary", autofocus: !!(opts.danger || opts.focusCancel) },
        { label: opts.okLabel || "OK", value: true, kind: opts.danger ? "danger" : "primary", autofocus: !(opts.danger || opts.focusCancel) }
      ]
    }).then(function (v) { return v === true; });
  }

  function empty(o) {
    o = o || {};
    return el("div.tbq-empty", null,
      o.icon ? el("div.tbq-empty__icon", null, icon(o.icon, { size: 28 })) : null,
      o.title ? el("h1.tbq-empty__title", null, o.title) : null,
      typeof o.body === "string" ? text(o.body) : o.body,
      o.actions && o.actions.length ? el("div.tbq-row", null, o.actions) : null);
  }
  function banner(kind, content) {
    kind = /^(info|warning|error|success)$/.test(kind) ? kind : "info";
    return el("div.tbq-banner.tbq-banner--" + kind, kind === "error" ? { role: "alert" } : null,
      icon(kind === "info" ? "info" : kind === "success" ? "check" : "warning"),
      el("div", null, typeof content === "string" ? text(content) : content));
  }
  function skeleton(lines) {
    var box = el("div.tbq-page.tbq-page--narrow", { "aria-hidden": "true" }, el("span.tbq-skel.tbq-skel--title"));
    for (var i = 0; i < (lines || 4); i++) box.appendChild(el("span.tbq-skel.tbq-skel--line", { style: { width: (95 - (i % 3) * 14) + "%" } }));
    return box;
  }

  TBQ.ui = {
    el: el, text: text, icon: icon, toast: toast, modal: modal, confirm: confirmDialog, fmtTime: fmtTime, fmtPct: fmtPct,
    debounce: debounce, onKey: onKey, empty: empty, banner: banner, skeleton: skeleton
  };

  /* ───────────────────────────── settings ───────────────────────────── */
  function applySettings(s) {
    s = s && typeof s === "object" ? s : {};
    var theme = s.theme === "light" || s.theme === "dark" || s.theme === "contrast" ? s.theme : "auto";
    if (theme === "auto") html.removeAttribute("data-theme"); else html.setAttribute("data-theme", theme);
    var scale = Number(s.fontScale);
    if (isFinite(scale) && scale > 0) html.style.setProperty("--tbq-font-scale", String(Math.min(1.5, Math.max(0.85, scale))));
    else html.style.removeProperty("--tbq-font-scale");
    if (s.reducedMotion === true || s.reducedMotion === "on") html.setAttribute("data-tbq-motion", "reduce"); else html.removeAttribute("data-tbq-motion");
    if (s.easyRead === true) html.setAttribute("data-tbq-read", "easy"); else html.removeAttribute("data-tbq-read");
    var meta = doc.querySelector('meta[name="theme-color"]');
    if (meta) {
      var light = theme === "light" || (theme === "auto" && window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches);
      meta.setAttribute("content", theme === "contrast" ? "#000000" : light ? "#E9F0FB" : "#06070C");
    }
  }
  function loadSettings() {
    var s = TBQ.store, v;
    try {
      if (s && typeof s.getSettings === "function") v = s.getSettings();
      else if (s && s.settings && typeof s.settings.get === "function") v = s.settings.get();
      else if (s) v = s.settings;
    } catch (e) {}
    if (v && typeof v.then === "function") v.then(applySettings, function () {});
    else applySettings(v);
  }
  TBQ.applySettings = applySettings;
  window.addEventListener("tbq:settings", function (e) { applySettings(e && e.detail); });

  /* ───────────────────────────── view registry ───────────────────────────── */
  var started = false, cur = null, seq = 0, firstRender = true, viewEl, appEl, introEl, navLinks = {}, chromeWaiters = [];
  var registry = {};
  function onRegister(name) {
    if (!started || !cur || cur.name !== name || !cur.placeholder) return;
    var tok = cur.token;
    setTimeout(function () { if (cur && cur.token === tok) render(cur.route); }, 0);
  }
  var seed = TBQ.views && typeof TBQ.views === "object" ? TBQ.views : {};
  Object.keys(seed).forEach(function (k) { registry[k] = seed[k]; });
  var viewsApi = typeof Proxy === "function" ? new Proxy(registry, {
    set: function (t, k, v) { t[k] = v; onRegister(k); return true; }
  }) : registry;
  try {
    Object.defineProperty(TBQ, "views", {
      configurable: true, enumerable: true,
      get: function () { return viewsApi; },
      // `TBQ.views = {...}` merges instead of replacing, so nobody can drop the registry.
      set: function (o) { if (o && typeof o === "object" && o !== viewsApi) Object.keys(o).forEach(function (k) { viewsApi[k] = o[k]; }); }
    });
  } catch (e) { TBQ.views = viewsApi; }
  TBQ.register = function (name, view) { registry[name] = view; onRegister(name); return view; };
  TBQ.routes = ROUTES;

  /* ───────────────────────────── router ───────────────────────────── */
  function dec(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }
  function parse(hash) {
    var h = String(hash || "").replace(/^#/, "").replace(/^\/+/, "");
    var qi = h.indexOf("?"), pathPart = qi > -1 ? h.slice(0, qi) : h, query = {};
    if (qi > -1) h.slice(qi + 1).split("&").forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf("=");
      query[dec(i > -1 ? kv.slice(0, i) : kv)] = i > -1 ? dec(kv.slice(i + 1).replace(/\+/g, " ")) : "";
    });
    var segs = pathPart.split("/").filter(Boolean).map(dec);
    var name = segs.shift() || "home";
    return { name: name, args: segs, query: query, path: "/" + (h || "home") };
  }
  function toHash(path) {
    var p = String(path == null ? "" : path).replace(/^#/, "").replace(/^\/+/, "");
    return "#/" + (p || "home");
  }
  function setChrome(mode) {
    var none = mode === "none";
    html.classList.toggle("tbq-chrome-none", none);
    if (!none && chromeWaiters.length) { var w = chromeWaiters; chromeWaiters = []; w.forEach(function (fn) { try { fn(); } catch (e) {} }); }
  }
  var homeWaiters = [];
  function whenHome(fn) { if (cur && cur.name === "home" && !html.classList.contains("tbq-chrome-none")) fn(); else homeWaiters.push(fn); }
  function whenChromeFull(fn) { if (html.classList.contains("tbq-chrome-none")) chromeWaiters.push(fn); else fn(); }
  function setNav(id) {
    Object.keys(navLinks).forEach(function (k) {
      if (k === id) navLinks[k].setAttribute("aria-current", "page"); else navLinks[k].removeAttribute("aria-current");
    });
  }
  function setTitle(t, isHome) {
    doc.title = isHome || !t ? HOME_TITLE : t + " · " + SUFFIX;
  }
  function safe(fn) { try { fn(); } catch (e) { if (window.console) console.error("[TBQ] view cleanup failed", e); } }
  function teardown() {
    if (!cur) return;
    var c = cur.cleanup;
    cur.cleanup = null;
    cur.ctx.beforeLeave = null;
    if (typeof c === "function") safe(c);
  }
  function focusView(body, title) {
    announce(title);
    if (firstRender) { firstRender = false; return; }
    window.scrollTo(0, 0);
    if (body.contains(doc.activeElement) && doc.activeElement !== body) return; // the view chose its own focus
    var t = body.querySelector("[data-tbq-focus]") || body.querySelector("h1") || body.querySelector("h2") || viewEl;
    if (!t.hasAttribute("tabindex") && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) t.setAttribute("tabindex", "-1");
    try { t.focus({ preventScroll: true }); } catch (e) {}
  }
  function homeLink(label) { return el("a.tbq-btn.tbq-btn--primary", { href: "#/home" }, label || "Go to Home"); }
  function fallback(body, route, def) {
    if (!def) {
      body.appendChild(empty({ icon: "search", title: "Page not found", body: "There is nothing at this address in the practice app.", actions: [homeLink()] }));
      return;
    }
    var note = banner("info", "This part of the practice app is still being built. Please check back soon.");
    if ((route.name === "home" || route.name === "help") && introEl) {
      body.appendChild(el("div.tbq-page.tbq-page--narrow", { style: { paddingBottom: "0" } }, note));
      body.appendChild(introEl);
      return;
    }
    body.appendChild(empty({ icon: "book", title: def.title + " is not ready yet", body: note, actions: [homeLink()] }));
  }
  function renderError(body, route, err) {
    if (window.console) console.error("[TBQ] view \"" + route.name + "\" failed", err);
    body.textContent = "";
    setChrome("full");
    body.appendChild(empty({
      icon: "warning", title: "Something went wrong on this screen",
      body: "Your saved progress has not been changed. Try again, or go back to Home.",
      actions: [el("button.tbq-btn.tbq-btn--primary", { type: "button", onclick: function () { render(route); } }, "Try again"), el("a.tbq-btn.tbq-btn--secondary", { href: "#/home" }, "Home")]
    }));
    focusView(body, "Something went wrong on this screen");
  }
  function render(route) {
    teardown();
    var token = ++seq, def = ROUTES[route.name], view = def ? registry[route.name] : null;
    if (view && typeof view.render !== "function") view = null;
    var body = el("div.tbq-view__body");
    var entry = { route: route, name: route.name, hash: toHash(route.path), idx: histIdx, token: token, placeholder: !view, cleanup: null, ctx: null };
    var ctx = entry.ctx = {
      route: route, bank: TBQ.bank, store: TBQ.store, ui: TBQ.ui, go: go, intro: introEl, beforeLeave: null,
      setTitle: function (t) { if (token === seq) setTitle(t); },
      setChrome: function (m) { if (token === seq) setChrome(m); },
      announce: announce,
      isCurrent: function () { return token === seq; }
    };
    cur = entry;
    // For js/analytics.js (practice_view): a copy of the route, before the view renders (a view may start a test).
    try { window.dispatchEvent(new CustomEvent("tbq:route", { detail: { name: def ? route.name : "notfound", args: route.args.slice(), query: Object.assign({}, route.query), path: route.path } })); } catch (e) {}
    if (introEl && introEl.parentNode) introEl.parentNode.removeChild(introEl);
    viewEl.textContent = "";
    viewEl.appendChild(body);
    viewEl.setAttribute("data-view", def ? route.name : "notfound");
    setChrome(view && view.chrome === "none" ? "none" : "full");
    setNav(view && view.nav ? view.nav : def ? def.nav : null);
    var title = "Page not found";
    if (def) {
      title = def.title;
      if (view && view.title) { try { title = typeof view.title === "function" ? view.title(route) : view.title; } catch (e) {} }
    }
    setTitle(title, route.name === "home");
    var out;
    try { out = view ? view.render(body, route, ctx) : fallback(body, route, def); }
    catch (err) { renderError(body, route, err); return; }
    if (out && typeof out.then === "function") {
      viewEl.setAttribute("aria-busy", "true");
      out.then(function (c) {
        if (token !== seq) { if (typeof c === "function") safe(c); return; }
        viewEl.removeAttribute("aria-busy");
        entry.cleanup = typeof c === "function" ? c : null;
        focusView(body, title);
      }, function (err) {
        if (token !== seq) return;
        viewEl.removeAttribute("aria-busy");
        renderError(body, route, err);
      });
    } else {
      viewEl.removeAttribute("aria-busy");
      entry.cleanup = typeof out === "function" ? out : null;
      focusView(body, title);
    }
    if (route.name === "home" && homeWaiters.length) { var hw = homeWaiters; homeWaiters = []; setTimeout(function () { if (cur === entry) hw.forEach(function (fn) { try { fn(); } catch (e) {} }); else homeWaiters = homeWaiters.concat(hw); }, 600); }
  }

  /* History entries are stamped with their position (history.state.tbq), so when a view guards leaving
     (ctx.beforeLeave) the router knows whether Back, Forward or a link changed the address, and can put the address
     back on the guarded view while the question is open. Only one leave question is shown at a time: more Back /
     Forward presses while it is open just move its target; going Back or Forward onto the guarded view itself
     answers it with "stay". The address changes to the new screen only after the user chooses to leave. */
  var suppress = 0, histIdx = 0, replacing = false, leave = null;
  function stamp() {
    var st = history.state, n = st && typeof st.tbq === "number" ? st.tbq : null;
    if (n === null) {
      n = replacing ? histIdx : histIdx + 1;
      try { history.replaceState(Object.assign({}, st && typeof st === "object" ? st : {}, { tbq: n }), ""); } catch (e) { /* no history API */ }
    }
    replacing = false;
    histIdx = n;
    return n;
  }
  function stateIdx() { var st = history.state; return st && typeof st.tbq === "number" ? st.tbq : null; }
  function restoreAddress() {
    if (!leave) return;
    var n = stateIdx();
    leave.restoreAt = Date.now();
    try {
      if (leave.replaced || n === leave.idx) { leave.restoreAt = 0; suppress++; replacing = true; location.replace(leave.from.hash); }
      else if (n !== null) history.go(leave.idx - n);   // Back or Forward: step back onto the guarded view
      else history.back();                               // a link added an entry: step back onto the guarded view
    } catch (e) { leave.restoreAt = 0; }
  }
  function onHash() {
    if (suppress) { suppress--; stamp(); return; }
    var h = location.hash;
    if (h && h !== "#" && h.indexOf("#/") !== 0) return; // an in-page anchor, not a route
    var next = parse(h), wasReplace = replacing;
    if (leave) {
      if (h === leave.from.hash || (!h && leave.from.hash === "#/home")) {
        stamp();
        if (leave.restoreAt && Date.now() - leave.restoreAt < 2000) { leave.restoreAt = 0; return; }  // our own step back
        if (leave.cancel) leave.cancel();   // the user went Back / Forward onto the guarded view: that means "stay"
        return;
      }
      leave.target = next; leave.targetIdx = stateIdx(); leave.replaced = wasReplace;   // one question, newest target
      restoreAddress();
      return;
    }
    if (cur && h === cur.hash) { stamp(); return; }   // a late step back onto the screen that is already showing
    var guard = cur && cur.ctx && cur.ctx.beforeLeave;
    if (typeof guard !== "function") { stamp(); render(next); return; }
    var from = cur, verdict;
    try { verdict = guard(next); } catch (e) { verdict = true; }
    if (!verdict || typeof verdict.then !== "function") {   // answered at once
      if (verdict === false) { if (location.hash !== from.hash) { suppress++; replacing = true; location.replace(from.hash); } }
      else { stamp(); render(next); }
      return;
    }
    // A question is open: put the address back on the guarded view until it is answered.
    leave = { from: from, idx: from.idx, target: next, targetIdx: stateIdx(), replaced: wasReplace, restoreAt: 0,
      cancel: typeof verdict.close === "function" ? function () { verdict.close(false); } : closeTopModal };
    replacing = false;
    restoreAddress();
    verdict.then(function (ok) { finishLeave(from, ok !== false); }, function () { finishLeave(from, true); });
  }
  function finishLeave(from, ok) {
    var L = leave; leave = null;
    if (cur !== from || !L) return;
    if (!ok) { if (location.hash !== from.hash && !L.restoreAt) { suppress++; replacing = true; location.replace(from.hash); } return; }
    from.ctx.beforeLeave = null;   // the user chose to leave: no second question
    var target = toHash(L.target.path), here = stateIdx();
    if (location.hash === target) { stamp(); render(L.target); return; }
    if (L.targetIdx !== null && here !== null && L.targetIdx !== here && !L.replaced) {
      try { history.go(L.targetIdx - here); return; } catch (e) { /* fall through */ }
    }
    if (L.replaced) { replacing = true; location.replace(target); } else location.hash = target;   // hashchange renders it
  }
  function closeTopModal() { var m = modals[modals.length - 1]; if (m) m.close(false); }
  function go(path, opts) {
    var hash = toHash(path);
    if (!started) { if (location.hash !== hash) location.hash = hash; return; }
    if (location.hash === hash || (!location.hash && hash === "#/home")) { render(parse(hash)); return; }
    if (opts && opts.replace) { replacing = true; location.replace(hash); } else location.hash = hash;
  }
  TBQ.go = go;
  TBQ.route = function () { return cur ? cur.route : null; };

  /* ───────────────────────────── chrome + boot ───────────────────────────── */
  function buildChrome() {
    var list = el("ul");
    NAV.forEach(function (n) {
      var a = el("a", { href: "#/" + n.id }, icon(n.icon, { size: 22 }),
        n.short ? [el("span.tbq-nav__long", null, n.label), el("span.tbq-nav__short", null, n.short)] : el("span", null, n.label));
      navLinks[n.id] = a;
      list.appendChild(el("li", null, a));
    });
    var help = el("a.tbq-head__help", { href: "#/help" }, icon("help", { size: 20 }), el("span", null, "Help"));
    navLinks.help = help;
    var msgs = el("a.tbq-head__msgs", { href: "#/messages", hidden: true, "data-tbq-messages": "" }, icon("note", { size: 20 }), el("span.tbq-head__msgs-label", null, "Messages"), el("span.tbq-badge", { hidden: true }));
    navLinks.messages = msgs;
    // visible "Feedback" (short, so the header keeps one row at 1280 px); the accessible name contains it
    var fb = el("a.tbq-head__fb", { href: "#/feedback", "data-tbq-feedback": "", "aria-label": "Give feedback", title: "Give feedback: tell us what you need" }, "Feedback");
    navLinks.feedback = fb;
    var more = el("a.tbq-head__more", { href: "#/more" }, "Apps by Dr. C");
    navLinks.more = more;
    var guides = el("a.tbq-head__guides", { href: "#/guides" }, "Study guides");
    navLinks.guides = guides;
    var head = el("header.tbq-head", null,
      el("a.tbq-brand", { href: "#/home" }, E.app, el("span.tbq-tag", { title: "Questions are drafts until a physician has reviewed them" }, "Beta")),
      el("nav.tbq-nav", { "aria-label": "Practice app" }, list),
      el("div.tbq-head__links", null, guides, el("a.tbq-head__exams", { href: "#/help?s=format" }, "Exam format"), fb, help, msgs, more));
    viewEl = el("div.tbq-view#tbq-view", { tabindex: "-1" });
    if (introEl && introEl.parentNode) introEl.parentNode.removeChild(introEl);
    appEl.textContent = "";
    appEl.appendChild(head);
    appEl.appendChild(viewEl);
    var skip = doc.querySelector(".tbq-skip");
    if (skip) {
      skip.addEventListener("click", function (e) {
        e.preventDefault();
        var t = viewEl.querySelector("[data-tbq-focus],h1,h2") || viewEl;
        if (!t.hasAttribute("tabindex")) t.setAttribute("tabindex", "-1");
        t.focus();
      });
    }
  }

  var resolveReady;
  TBQ.ready = new Promise(function (r) { resolveReady = r; });

  function bankError(err) {
    var offline = navigator.onLine === false;
    var detail = err && (err.message || String(err));
    viewEl.textContent = "";
    viewEl.removeAttribute("aria-busy");
    var retry = el("button.tbq-btn.tbq-btn--primary", { type: "button", onclick: loadBank }, "Try again");
    viewEl.appendChild(empty({
      icon: "warning",
      title: offline ? "You are offline and the questions are not saved on this device yet" : "The questions could not be loaded",
      body: el("div.tbq-stack", null,
        el("p", null, offline
          ? "Connect to the internet once and open this page. After that first load the questions are kept on this device and the app works offline."
          : "This is usually a weak or interrupted connection. Your saved progress has not been changed. Check your connection and try again."),
        detail ? el("details", null, el("summary", null, "Technical details"), el("pre", null, String(detail).slice(0, 600))) : null),
      actions: [retry, el("a.tbq-btn.tbq-btn--secondary", { href: "/" }, "TebScribe home")]
    }));
    announce(offline ? "You are offline and the questions are not saved on this device yet." : "The questions could not be loaded.");
    if (bankTries > 1) { try { retry.focus({ preventScroll: true }); } catch (e) {} }
  }
  var bankTries = 0;
  function loadBank() {
    bankTries++;
    viewEl.textContent = "";
    viewEl.setAttribute("aria-busy", "true");
    viewEl.appendChild(el("p.tbq-vh", null, "Loading questions"));
    viewEl.appendChild(skeleton(5));
    announce("Loading questions");
    var p;
    try { p = Promise.resolve(TBQ.store.loadBank(bankTries > 1 ? { force: true } : undefined)); } catch (e) { p = Promise.reject(e); }
    p.then(function (bank) {
      if (bank == null) throw new Error("The question bank came back empty.");
      // store.js resolves with per-file errors instead of rejecting: no questions at all plus
      // errors (or no manifest) means nothing usable was loaded.
      if (!bank.stub && Array.isArray(bank.questions) && !bank.questions.length && ((bank.errors && bank.errors.length) || bank.manifest === null)) {
        throw new Error((bank.errors || []).slice(0, 5).map(function (e) { return (e.file ? e.file + ": " : "") + (e.message || e); }).join("\n") || "No question files could be read.");
      }
      TBQ.bank = bank;
      resolveReady(bank);
      startRouter();
      if (bank.errors && bank.errors.length && bank.manifest) {
        whenChromeFull(function () { toast("Some question files could not be loaded. The rest are available.", { kind: "warning", timeout: 8000 }); });
      }
    }).catch(bankError);
  }
  function startRouter() {
    if (started) return;
    started = true;
    html.classList.remove("tbq-booting");
    viewEl.removeAttribute("aria-busy");
    window.addEventListener("hashchange", onHash);
    stamp();
    var h = location.hash;
    render(parse(h && h.indexOf("#/") === 0 ? h : ""));
  }

  function registerSW() {
    if (!("serviceWorker" in navigator)) return;
    var host = location.hostname;
    if (location.protocol !== "https:" && host !== "localhost" && host !== "127.0.0.1" && host !== "[::1]") return;
    var hadController = !!navigator.serviceWorker.controller, reloading = false;
    function offerUpdate(reg) {
      whenChromeFull(function () {
        toast("Update available.", { kind: "info", timeout: 0, action: { label: "Reload", onClick: function () {
          reloading = true;
          try { if (reg && reg.waiting) { reg.waiting.postMessage({ type: "SKIP_WAITING" }); return; } } catch (e) { /* worker went away: plain reload */ }
          location.reload();
        } } });
      });
    }
    function cacheData(worker, quiet) {
      // Hand the worker the question files this first page load already fetched, plus the lab values table and the
      // study guides, which are only fetched when a test or a guide opens (they must be there for first use offline).
      var urls = [new URL("/exam-prep/data/labs.json", location.href).href, new URL(E.data + "guides.json", location.href).href];
      try {
        performance.getEntriesByType("resource").forEach(function (r) { if (/\/exam-prep\/data\/[^?#]+\.json(?:[?#]|$)/.test(r.name)) urls.push(r.name); });
      } catch (e) {}
      // Shown only on Home, briefly: never over a test's answer choices or the test builder.
      var done = function () { if (!quiet) whenHome(function () { toast("Ready to use offline.", { kind: "success", timeout: 3000 }); }); };
      try {
        var ch = new MessageChannel();
        ch.port1.onmessage = done;
        worker.postMessage({ type: "CACHE_DATA", urls: urls }, [ch.port2]);
      } catch (e) { done(); }
    }
    function watch(reg, worker) {
      if (!worker) return;
      worker.addEventListener("statechange", function () {
        if (worker.state === "installed" && hadController) offerUpdate(reg);
        if (worker.state === "activated" && !hadController) { hadController = true; TBQ.ready.then(function () { cacheData(worker); }); }
      });
    }
    function unavailable(e) { if (window.console) console.warn("[TBQ] offline support is unavailable", e); }
    // Registration can be refused (browser setting, private mode, enterprise policy): it may throw at once,
    // reject, or resolve with nothing. None of that may break the page.
    try {
      navigator.serviceWorker.addEventListener("controllerchange", function () { if (reloading) { reloading = false; location.reload(); } });
      var pending = navigator.serviceWorker.register("sw.js", { scope: "./" });
      if (!pending || typeof pending.then !== "function") return;
      pending.then(function (reg) {
        if (!reg) return;
        // Returning visitor: make sure the files an older build did not store are stored now (no message).
        if (hadController && reg.active) TBQ.ready.then(function () { cacheData(reg.active, true); }).catch(function () {});
        if (reg.waiting && hadController) offerUpdate(reg);
        watch(reg, reg.installing);
        if (typeof reg.addEventListener === "function") reg.addEventListener("updatefound", function () { watch(reg, reg.installing); });
      }).catch(unavailable);
    } catch (e) { unavailable(e); }
  }

  function boot() {
    appEl = doc.getElementById("tbq-app");
    if (!appEl) return;
    if (!TBQ.store || typeof TBQ.store.loadBank !== "function") {
      // store.js is missing or failed to load: run the shell on an empty stand-in bank.
      if (window.console) console.warn("[TBQ] TBQ.store is missing; using an empty stand-in bank");
      TBQ.store = TBQ.store || {};
      TBQ.store.loadBank = function () { return Promise.resolve({ questions: [], stub: true }); };
    }
    introEl = doc.getElementById("tbq-intro");
    html.classList.add("tbq-booting");
    buildChrome();
    loadSettings();
    if (typeof TBQ.store.subscribe === "function") {
      try { TBQ.store.subscribe(function (e) { if (!e || !e.type || e.type === "settings") loadSettings(); }); } catch (e) {}
    }
    loadBank();
    registerSW();
  }

  loadSettings(); // as early as possible, to limit a flash of the wrong theme
  // Deferred scripts run before DOMContentLoaded, so exam.js and views.js have registered by then.
  var booted = false;
  function bootOnce() { if (!booted) { booted = true; boot(); } }
  if (doc.readyState === "complete") bootOnce();
  else { doc.addEventListener("DOMContentLoaded", bootOnce); window.addEventListener("load", bootOnce); }
})();
