/*
 * TBQ.track: anonymous usage events for the exam pages (/pance/, /abim/, ...), sent to the site's Google Analytics 4 property
 * (G-1XZK7XBL67, loaded by /tb-consent.js) ONLY while the visitor has accepted analytics on the cookie banner.
 * Classic script, ES2018, no dependencies, no new third-party script. Load after store.js and report.js, before app.js.
 * Owner's guide (every event, the custom dimensions to register, the reports): docs/usmle-practice/analytics.md and
 * docs/analytics-events.md. Same events as the USMLE practice app this file was copied from, minus the sign-up ones;
 * the step value is the exam id.
 *
 *   Browser:  TBQ.track(name, params)     TBQ.analytics (the instance)
 *   Node:     require("../exam-prep/js/analytics.js").create({ win, store, report, route })   (tests)
 *
 * RULES (enforced here, not by callers)
 * - An event is sent only if, at that moment: localStorage "tb_consent" parses to { analytics: true }, Global Privacy
 *   Control is off, Do Not Track is off (same tests as tb-consent.js and tb-beacon.js), and window.gtag exists.
 *   Nothing is queued before consent: gtag's dataLayer would replay it after a later Accept.
 * - Only names in EVENTS and parameters in PARAMS leave. Strings must match SAFE (letters, digits, _ . : - and
 *   spaces, <= 100 chars), numbers are rounded and clamped, booleans pass. Anything else is dropped. So no note
 *   text, report text, answer text, install id, report token, session id or email can be sent, even by mistake.
 *   Questions from a set the learner imported are sent as question_id "custom" (their ids are the learner's own).
 * - page_location is sent as origin + path only: no #/exam/<session id> fragment, no query.
 * - Every call is wrapped; analytics can never throw into the app.
 *
 * HOW IT HOOKS IN (no calls scattered through the views)
 * - Wraps store methods: createSession -> practice_test_start, submitQuestion -> practice_question_answered (tutor),
 *   createSession / nextBlock -> practice_start { step, mode, timed, block }, nextBlock / finishSession -> practice_complete
 *   (one per block; step is the exam id, or "mixed" for a test with no single exam; practice_complete is a key event in GA),
 *   finishSession -> practice_question_answered for each answer not yet sent + practice_test_finish,
 *   setFlag / setQuestionFlag -> practice_flag, exportAll / importAll -> practice_backup.
 * - Wraps report.submit -> practice_report_submit; report.onChange (reply/status) -> practice_report_result.
 *   practice_test_start.source: the chooser passes createSession({ source }) = simulation | system | subject | weakest |
 *   missed (SOURCES); otherwise retry / file / start_link / builder / quickstart / plan / other from the options and route.
 * - Listens for the "tbq:route" window event that app.js dispatches on each render -> practice_view
 *   (+ practice_highyield_view). report-ui.js calls TBQ.track for practice_report_open / practice_report_fallback.
 * - There is no email sign-up in this app, so practice_signup, practice_academy_click, generate_lead and sign_up are not
 *   in EVENTS and can never be sent from here.
 * - feedback.js calls TBQ.track for practice_feedback { exam, needs, action } (Send by email / Copy feedback): category ids
 *   only (exam carries the training-year id, pgy1 ... pgy5 or other). needs must be a comma-separated list of lower-case ids; the written answers are never passed.
 */
(function (root) {
  "use strict";
  var E = (typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : {}).TB_EXAM;   // this page's exam settings (<page>/exam.js, written by _tools/exam-prep/build.mjs)

  const EVENTS = ["practice_view", "practice_test_start", "practice_question_answered", "practice_test_finish",
    "practice_report_open", "practice_report_submit", "practice_report_fallback", "practice_report_result",
    "practice_highyield_view", "practice_backup", "practice_flag",
    "practice_feedback", "practice_start", "practice_complete"];
  const PARAMS = ["view", "step", "mode", "timed", "question_count", "pool", "source", "file", "day", "blocks",
    "question_id", "system", "discipline", "correct", "first_attempt", "confidence", "seconds",
    "answered", "unanswered", "percent_correct", "minutes", "kind", "route", "keep_out", "action", "outcome",
    "on", "group", "merge", "ok", "exam", "needs", "block", "transport_type", "page_location"];
  const VIEWS = ["home", "build", "exam", "results", "review", "question", "stats", "plan", "browse", "settings", "help",
    "messages", "highyield", "start", "feedback", "memorize", "guides"];
  // practice_test_start "source" values a caller may name itself (createSession opts.source), from the "How do you want to
  // practise?" chooser on Home and in the builder. Anything else falls back to the route-based source.
  const SOURCES = ["simulation", "system", "subject", "weakest", "missed"];
  const SAFE = /^[A-Za-z0-9_.:\- ]{1,100}$/;
  const URL_RE = /^https?:\/\/[^\s?#]{1,95}$/;
  // practice_feedback "needs": a comma-separated list of checkbox ids (feedback.js NEEDS), nothing else.
  const LIST_RE = /^[a-z_]{1,20}(?:,[a-z_]{1,20}){0,11}$/;
  const MAX_NUM = 1e7;
  const BEACON = { practice_question_answered: 1, practice_test_finish: 1, practice_report_fallback: 1, practice_feedback: 1, practice_complete: 1 };

  function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }

  /* ---------- pure helpers (exported for tests) ---------- */
  function privacySignal(win) {
    const nav = (win && win.navigator) || {};
    if (nav.globalPrivacyControl === true) return true;
    const dnt = nav.doNotTrack || (win && win.doNotTrack) || nav.msDoNotTrack;
    return dnt === "1" || dnt === "yes";
  }
  function consentGranted(win) {
    try {
      if (!win || privacySignal(win)) return false;
      let c = null;
      try { c = JSON.parse(win.localStorage.getItem("tb_consent")); } catch (e) { return false; }
      return isObj(c) && c.analytics === true;
    } catch (e) { return false; }
  }
  // Keeps only allowed, well-formed parameters. Returns a new object (<= 25 keys).
  function sanitize(params) {
    const out = {};
    if (!isObj(params)) return out;
    let n = 0;
    for (const k of PARAMS) {
      if (!Object.prototype.hasOwnProperty.call(params, k) || n >= 25) continue;
      const v = params[k];
      if (typeof v === "boolean") out[k] = v;
      else if (typeof v === "number") { if (isFinite(v)) out[k] = Math.max(-MAX_NUM, Math.min(MAX_NUM, Math.round(v))); else continue; }
      else if (typeof v === "string") {
        if (k === "page_location") { if (URL_RE.test(v)) out[k] = v; else continue; }
        else if (k === "needs") { if (v.length <= 100 && LIST_RE.test(v)) out[k] = v; else continue; }
        else if (SAFE.test(v)) out[k] = v; else continue;
      } else continue;
      n++;
    }
    return out;
  }
  function seconds(ms) { const s = Math.round((Number(ms) || 0) / 1000); return Math.max(0, Math.min(86400, s)); }
  function conf(c) { return c === 1 || c === 2 || c === 3 ? c : "none"; }
  function questionIdFor(qid, store) {
    if (typeof qid !== "string" || !qid) return null;
    try { const f = store && typeof store.questionFile === "function" ? store.questionFile(qid) : null; if (f && String(f).indexOf("custom:") === 0) return "custom"; } catch (e) {}
    return SAFE.test(qid) ? qid : "custom";
  }
  function questionMeta(qid, store) {
    let q = null;
    try { q = store && typeof store.getQuestion === "function" ? store.getQuestion(qid) : null; } catch (e) {}
    return { system: q && q.system, discipline: q && q.discipline, step: q && q.step };
  }
  function sessionBase(s) {
    const out = { mode: s && s.mode, timed: !!(s && s.timed) };
    if (s && s.step) out.step = s.step;
    return out;
  }
  // practice_start / practice_complete: one per block. step is the exam id ("mixed" for a test with no single exam, such
  // as an imported set); block is 1 for an ordinary test and 1..n in an exam simulation.
  function shortStep(step) {
    return step === E.id ? E.id : "mixed";
  }
  function blockParams(s, blockIndex) {
    return { step: shortStep(s && s.step), mode: s && s.mode, timed: !!(s && s.timed), block: (Number(blockIndex) || 0) + 1 };
  }
  function answeredParams(s, qid, it, store) {
    const m = questionMeta(qid, store);
    return Object.assign(sessionBase(s), {
      question_id: questionIdFor(qid, store), step: (s && s.step) || m.step, system: m.system, discipline: m.discipline,
      correct: !!it.correct, first_attempt: !!it.firstTime, confidence: conf(it.confidence), seconds: seconds(it.ms != null ? it.ms : it.elapsedMs)
    });
  }
  // The events a finished session produces: one practice_question_answered per answered question whose answer was not
  // already sent (tutor submit), then practice_test_finish. `before` is the session as it was just before finishSession.
  function finishEvents(before, results, store) {
    const evs = [];
    if (!isObj(before) || !isObj(results)) return evs;
    const items = isObj(before.items) ? before.items : {};
    for (const r of Array.isArray(results.items) ? results.items : []) {
      if (!r || r.selected === null || r.selected === undefined) continue;
      const was = items[r.qid];
      if (was && (was.submitted || was.recorded)) continue;
      evs.push(["practice_question_answered", answeredParams(before, r.qid, r, store)]);
    }
    const total = Number(results.total) || 0, correct = Number(results.correct) || 0;
    const elapsed = before.timer && typeof before.timer.elapsedMs === "number" && before.timer.elapsedMs > 0 ? before.timer.elapsedMs : Number(results.totalMs) || 0;
    const fin = Object.assign(sessionBase(before), {
      question_count: total, answered: Number(results.answered) || 0, unanswered: Number(results.omitted) || 0, correct: correct,
      percent_correct: total ? Math.round((correct / total) * 100) : 0, minutes: Math.round(elapsed / 60000)
    });
    if (before.exam && before.exam.day && before.exam.day.id) fin.day = before.exam.day.id;
    evs.push(["practice_test_finish", fin]);
    return evs;
  }
  function startParams(session, opts, routeName) {
    opts = isObj(opts) ? opts : {};
    let source = "other", file = null;
    if (Array.isArray(opts.qids)) source = "retry";
    else if (typeof opts.fileId === "string" && opts.fileId) { source = "file"; file = opts.fileId.indexOf("custom:") === 0 ? "custom" : opts.fileId.replace(/\.json$/, ""); }
    else if (SOURCES.indexOf(opts.source) > -1) source = opts.source;
    else if (routeName === "start") source = "start_link";
    else if (routeName === "build") source = "builder";
    else if (routeName === "home") source = "quickstart";
    else if (routeName === "plan") source = "plan";
    const p = Object.assign(sessionBase(session), {
      question_count: session && Array.isArray(session.qids) ? session.qids.length : 0,
      pool: Array.isArray(opts.qids) ? "explicit" : typeof opts.pool === "string" ? opts.pool : "all", source: source
    });
    if (file) p.file = file;
    if (session && session.exam) {
      if (Array.isArray(session.exam.blocks)) p.blocks = session.exam.blocks.length;
      if (session.exam.day && session.exam.day.id) p.day = session.exam.day.id;
    }
    return p;
  }
  function viewParams(route, store) {
    const name = route && typeof route.name === "string" && VIEWS.indexOf(route.name) > -1 ? route.name : "other";
    const p = { view: name };
    const args = (route && Array.isArray(route.args)) ? route.args : [], q = (route && isObj(route.query)) ? route.query : {};
    let step = typeof q.step === "string" ? q.step : null;
    try {
      if (!step && (name === "exam" || name === "results" || name === "review") && args[0] && store) { const s = store.getSession(args[0]); step = s && s.step; }
      else if (!step && name === "question" && args[0]) step = questionMeta(args[0], store).step;
      else if (!step && name === "start") step = args[0];
    } catch (e) {}
    if (step && step !== "all") p.step = step;
    return p;
  }

  /* ---------- instance ---------- */
  function create(opt) {
    opt = opt || {};
    const win = opt.win || (typeof window !== "undefined" ? window : null);
    let store = null, lastView = null, lastViewAt = 0, openBlock = -1;
    const seenResults = Object.create(null);
    const now = opt.now || Date.now;
    const routeName = () => { try { const r = opt.route ? opt.route() : null; return r && r.name; } catch (e) { return null; } };

    function pageLocation() {
      try { return win.location.origin + win.location.pathname; } catch (e) { return null; }
    }
    function track(name, params) {
      try {
        if (EVENTS.indexOf(name) < 0) return false;
        if (!consentGranted(win) || typeof win.gtag !== "function") return false;
        const raw = Object.assign({}, params, { page_location: pageLocation() });
        if (raw.question_id !== undefined) raw.question_id = questionIdFor(raw.question_id, store);
        const p = sanitize(raw);
        if (BEACON[name]) p.transport_type = "beacon";
        win.gtag("event", name, p);
        return true;
      } catch (e) { return false; }
    }
    function safeTrack(name, params) { try { track(name, params); } catch (e) {} }

    function wrap(obj, name, fn) {
      const orig = obj && obj[name];
      if (typeof orig !== "function" || orig.__tbqTracked) return;
      const w = function () {
        const args = arguments;
        let ctx = null;
        try { ctx = fn.before ? fn.before.apply(null, args) : null; } catch (e) {}
        const out = orig.apply(this, args);
        try { fn.after(out, args, ctx); } catch (e) {}
        return out;
      };
      w.__tbqTracked = true;
      obj[name] = w;
    }
    function attachStore(s) {
      if (!s || s.__tbqAnalytics) return;
      store = s;
      try { s.__tbqAnalytics = true; } catch (e) {}
      wrap(s, "createSession", { after: (r, a) => {
        if (!r || !r.ok || !r.session) return;
        safeTrack("practice_test_start", startParams(r.session, a[0], routeName()));
        safeTrack("practice_start", blockParams(r.session, 0));
      } });
      // exam simulation: closing a block completes it; unless it was the last one, the next block starts
      wrap(s, "nextBlock", {
        before: (sid) => { const x = s.getSession(sid); return x && x.exam ? { ses: x, index: x.exam.blockIndex } : null; },
        after: (r, a, b) => {
          if (!r || !r.ok || !b) return;
          safeTrack("practice_complete", blockParams(b.ses, b.index));
          if (!r.done) safeTrack("practice_start", blockParams(b.ses, r.blockIndex));
        }
      });
      wrap(s, "submitQuestion", { after: (r, a) => {
        if (!r || !r.ok) return;
        const ses = s.getSession(a[0]), it = (ses && ses.items && ses.items[a[1]]) || {};
        safeTrack("practice_question_answered", answeredParams(ses, a[1], { correct: r.correct, firstTime: r.firstTime, confidence: it.confidence, ms: it.elapsedMs }, s));
      } });
      wrap(s, "finishSession", {
        before: (sid) => {
          const x = s.getSession(sid); if (!x || x.status === "finished") return null;
          // the block that is still open when the test is finished (an exam block closed by nextBlock was already reported)
          const ex = x.exam, cur = ex && ex.blocks ? ex.blocks[ex.blockIndex] : null;
          openBlock = ex ? (cur && cur.status !== "done" ? ex.blockIndex : -1) : 0;
          return x;
        },
        after: (r, a, before) => {
          if (!(r && r.ok && !r.already && before && r.results)) return;
          finishEvents(before, r.results, s).forEach((e) => safeTrack(e[0], e[1]));
          if (openBlock >= 0) safeTrack("practice_complete", blockParams(before, openBlock));
        }
      });
      wrap(s, "setFlag", { after: (r, a) => { if (r && r.ok) safeTrack("practice_flag", { question_id: questionIdFor(a[1], s), on: !!a[2], step: questionMeta(a[1], s).step }); } });
      wrap(s, "setQuestionFlag", { after: (r, a) => { if (r && r.ok) safeTrack("practice_flag", { question_id: questionIdFor(a[0], s), on: !!a[1], step: questionMeta(a[0], s).step }); } });
      wrap(s, "exportAll", { after: () => safeTrack("practice_backup", { action: "export" }) });
      wrap(s, "importAll", { after: (r, a) => safeTrack("practice_backup", { action: "import", merge: !!(a[1] && a[1].merge), ok: !!(r && r.ok) }) });
    }
    function attachReport(rep) {
      if (!rep || rep.__tbqAnalytics) return;
      try { rep.__tbqAnalytics = true; } catch (e) {}
      const orig = rep.submit;
      if (typeof orig === "function") {
        rep.submit = function (input) {
          const p = orig.apply(this, arguments);
          try {
            Promise.resolve(p).then((r) => {
              if (!r || !r.ok || !(r.sent || r.queued) || !r.record) return;
              const qid = r.record.questionId;
              safeTrack("practice_report_submit", { question_id: questionIdFor(qid, store), kind: r.record.kind, step: questionMeta(qid, store).step,
                route: r.sent ? "service" : "queued_offline", keep_out: !!r.record.keepOut });
            }, () => {});
          } catch (e) {}
          return p;
        };
      }
      if (typeof rep.onChange === "function") rep.onChange((e) => {
        if (!e || (e.type !== "reply" && e.type !== "status") || !Array.isArray(e.records)) return;
        for (const r of e.records) {
          if (!r) continue;
          const outcome = r.status === "needs-owner" ? "needs_owner" : r.status === "resolved" && r.outcome ? r.outcome : null;
          if (!outcome) continue;
          const key = (r.localId || r.questionId) + "|" + outcome;
          if (seenResults[key]) continue;
          seenResults[key] = 1;
          safeTrack("practice_report_result", { question_id: questionIdFor(r.questionId, store), outcome: outcome, kind: r.kind, step: questionMeta(r.questionId, store).step });
        }
      });
    }
    function onRoute(route) {
      try {
        const p = viewParams(route, store), key = route && route.path;
        // A re-render of the same address (Retry, TBQ.go to the same path) within 2 s is not a new view.
        if (key && key === lastView && now() - lastViewAt < 2000) return;
        lastView = key; lastViewAt = now();
        track("practice_view", p);
        if (p.view === "highyield") track("practice_highyield_view", { step: p.step, group: route.query && route.query.g === "subject" ? "subject" : "system" });
      } catch (e) {}
    }
    if (opt.store) attachStore(opt.store);
    if (opt.report) attachReport(opt.report);
    return { track: track, attachStore: attachStore, attachReport: attachReport, onRoute: onRoute };
  }

  const pure = { EVENTS: EVENTS, PARAMS: PARAMS, privacySignal: privacySignal, consentGranted: consentGranted, sanitize: sanitize,
    finishEvents: finishEvents, startParams: startParams, viewParams: viewParams, answeredParams: answeredParams, questionIdFor: questionIdFor };
  if (typeof module !== "undefined" && module && module.exports) module.exports = Object.assign({ create: create }, pure);
  if (root && root.document) {
    try {
      const T = (root.TBQ = root.TBQ || {});
      if (!T.analytics) {
        const a = create({ win: root, store: T.store, report: T.report, route: () => (typeof T.route === "function" ? T.route() : null) });
        T.analytics = a;
        T.track = a.track;
        root.addEventListener("tbq:route", (e) => { a.onRoute(e && e.detail); });
      }
    } catch (e) { /* analytics must never break the app */ }
  }
})(typeof window !== "undefined" ? window : null);
