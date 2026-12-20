/*
 * TBM.track: anonymous usage events for /mcat/ (MCAT Practice by TebScribe), sent to the site's Google Analytics 4
 * property (loaded by /tb-consent.js) ONLY while the visitor has accepted analytics on the cookie banner.
 * Classic script, no dependencies. Load after store.js, before app.js.
 *
 *   Browser:  TBM.track(name, params)
 *   Node:     require("../mcat/js/analytics.js").create({ win, store })   (tests)
 *
 * RULES (enforced here, not by callers)
 * - An event is sent only if, at that moment: localStorage "tb_consent" parses to { analytics: true }, Global Privacy
 *   Control is off, Do Not Track is off (same tests as tb-consent.js and tb-beacon.js), and window.gtag exists.
 *   Nothing is queued before consent: gtag's dataLayer would replay it after a later Accept.
 * - Only the events in EVENTS leave, each with only its own parameters (ALLOW). Every string parameter must be one of a
 *   fixed list of values, numbers are rounded and clamped (pct to the nearest 10), booleans pass, anything else is
 *   dropped. So no free text, no answer content, no question text, no ids of the learner and no email can be sent.
 * - content_group is always "mcat_practice"; page_location is origin + path only (no #/review/<id>, no query).
 * - Every call is wrapped; analytics can never throw into the app.
 *
 * EVENTS  mcat_view {view}   mcat_start {mode, section, timed, size}   mcat_complete {mode, section, timed, size, pct}
 *   mcat_section_end {section, reason: time|user}   mcat_cars_daily {streak (bucket)}   mcat_card_review {subject}
 *   mcat_report_open {section}   mcat_export {}   mcat_app {action: prompt|accepted|installed|offline_saved}
 * HOOKS   store.createSession -> mcat_start; store.finishSession -> mcat_complete; store.exportAll -> mcat_export;
 *   window "tbm:route" -> mcat_view. The views call TBM.track for the others.
 */
(function (root) {
  "use strict";

  var EVENTS = ["mcat_view", "mcat_start", "mcat_complete", "mcat_section_end", "mcat_cars_daily", "mcat_card_review", "mcat_report_open", "mcat_export", "mcat_app"];
  var ALLOW = {
    mcat_view: ["view"],
    mcat_start: ["mode", "section", "timed", "size"],
    mcat_complete: ["mode", "section", "timed", "size", "pct"],
    mcat_section_end: ["section", "reason"],
    mcat_cars_daily: ["streak"],
    mcat_card_review: ["subject"],
    mcat_report_open: ["section"],
    mcat_export: [],
    mcat_app: ["action"]
  };
  var ENUMS = {
    view: ["home", "exam", "section", "custom", "cars", "cars-method", "learn", "progress", "review", "about", "retest", "test", "app", "quick", "other"],
    mode: ["full", "section", "custom", "retest", "cars"],
    section: ["cp", "cars", "bb", "ps", "mixed"],
    reason: ["time", "user"],
    action: ["prompt", "accepted", "installed", "offline_saved"],
    streak: ["1", "2-3", "4-7", "8-14", "15-30", "31+"],
    subject: ["biochemistry", "biology", "general-chemistry", "organic-chemistry", "physics", "psychology", "sociology", "cars-humanities", "cars-social-sciences", "all"]
  };
  var NUMS = { size: [0, 300], pct: [0, 100] };
  var URL_RE = /^https?:\/\/[^\s?#]{1,95}$/;

  function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }

  /* ---------- pure helpers (exported for tests) ---------- */
  function privacySignal(win) {
    var nav = (win && win.navigator) || {};
    if (nav.globalPrivacyControl === true) return true;
    var dnt = nav.doNotTrack || (win && win.doNotTrack) || nav.msDoNotTrack;
    return dnt === "1" || dnt === "yes";
  }
  function consentGranted(win) {
    try {
      if (!win || privacySignal(win)) return false;
      var c = null;
      try { c = JSON.parse(win.localStorage.getItem("tb_consent")); } catch (e) { return false; }
      return isObj(c) && c.analytics === true;
    } catch (e) { return false; }
  }
  function streakBucket(n) {
    n = Math.floor(Number(n) || 0);
    if (n <= 1) return "1";
    if (n <= 3) return "2-3";
    if (n <= 7) return "4-7";
    if (n <= 14) return "8-14";
    if (n <= 30) return "15-30";
    return "31+";
  }
  // Keeps only this event's allowed, well-formed parameters.
  function sanitize(name, params) {
    var out = {}, allow = ALLOW[name] || [];
    if (!isObj(params)) params = {};
    allow.forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(params, k)) return;
      var v = params[k];
      if (k === "streak" && typeof v === "number") v = streakBucket(v);
      if (k === "timed") { if (typeof v === "boolean") out[k] = v; return; }
      if (NUMS[k]) {
        if (typeof v !== "number" || !isFinite(v)) return;
        var r = NUMS[k], x = k === "pct" ? Math.round(v / 10) * 10 : Math.round(v);
        out[k] = Math.max(r[0], Math.min(r[1], x));
        return;
      }
      if (ENUMS[k]) { if (typeof v === "string" && ENUMS[k].indexOf(v) > -1) out[k] = v; return; }
    });
    return out;
  }
  function sectionOf(s) {
    if (!s || !Array.isArray(s.sections)) return "mixed";
    if (s.mode === "full") return "mixed";
    var secs = Array.isArray(s.needs) && s.needs.length ? s.needs : s.sections.map(function (x) { return x.sec; });
    return secs.length === 1 && ENUMS.section.indexOf(secs[0]) > -1 ? secs[0] : "mixed";
  }
  function sessionParams(s) {
    var size = 0;
    if (s && Array.isArray(s.sections)) s.sections.forEach(function (x) { size += (x.qids || []).length; });
    return { mode: s && s.mode, section: sectionOf(s), timed: !!(s && s.timed), size: size };
  }

  /* ---------- instance ---------- */
  function create(opt) {
    opt = opt || {};
    var win = opt.win || (typeof window !== "undefined" ? window : null);
    var lastView = null, lastAt = 0, now = opt.now || Date.now;

    function pageLocation() { try { return win.location.origin + win.location.pathname; } catch (e) { return null; } }
    function track(name, params) {
      try {
        if (EVENTS.indexOf(name) < 0) return false;
        if (!consentGranted(win) || typeof win.gtag !== "function") return false;
        var p = sanitize(name, params);
        p.content_group = "mcat_practice";
        var loc = pageLocation();
        if (typeof loc === "string" && URL_RE.test(loc)) p.page_location = loc;
        win.gtag("event", name, p);
        return true;
      } catch (e) { return false; }
    }
    function wrap(obj, name, after) {
      var orig = obj && obj[name];
      if (typeof orig !== "function" || orig.__tbmTracked) return;
      var w = function () {
        var out = orig.apply(this, arguments);
        try { after(out, arguments); } catch (e) {}
        return out;
      };
      w.__tbmTracked = true;
      obj[name] = w;
    }
    function attachStore(s) {
      if (!s || s.__tbmAnalytics) return;
      try { s.__tbmAnalytics = true; } catch (e) {}
      wrap(s, "createSession", function (r) { if (r && r.ok && r.session) track("mcat_start", sessionParams(r.session)); });
      wrap(s, "finishSession", function (r) {
        if (!r || !r.ok || r.already || !r.session || !r.results) return;
        var p = sessionParams(r.session); p.pct = r.results.pct;
        track("mcat_complete", p);
      });
      wrap(s, "exportAll", function () { track("mcat_export", {}); });
    }
    function onRoute(route) {
      try {
        var key = route && route.path;
        if (key && key === lastView && now() - lastAt < 2000) return;
        lastView = key; lastAt = now();
        var v = route && typeof route.name === "string" && ENUMS.view.indexOf(route.name) > -1 ? route.name : "other";
        track("mcat_view", { view: v });
      } catch (e) {}
    }
    if (opt.store) attachStore(opt.store);
    return { track: track, attachStore: attachStore, onRoute: onRoute };
  }

  var pure = { EVENTS: EVENTS, ALLOW: ALLOW, ENUMS: ENUMS, create: create, privacySignal: privacySignal, consentGranted: consentGranted,
    sanitize: sanitize, streakBucket: streakBucket, sessionParams: sessionParams };
  if (typeof module !== "undefined" && module && module.exports) module.exports = pure;
  if (root && root.document) {
    try {
      var T = (root.TBM = root.TBM || {});
      if (!T.analytics) {
        var a = create({ win: root, store: T.store });
        T.analytics = a;
        T.track = a.track;
        root.addEventListener("tbm:route", function (e) { a.onRoute(e && e.detail); });
      }
    } catch (e) { /* analytics must never break the app */ }
  }
})(typeof window !== "undefined" ? window : null);
