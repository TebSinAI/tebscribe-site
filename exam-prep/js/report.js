/*
 * TBQ.report: "report a problem / contest the answer" data and networking for the exam pages (/pance/, /abim/, ...).
 * In this app the review service is OFF: data/config.json has an empty reviewApi, so nothing is ever posted and the UI
 * offers an email to support@tebscribe.com instead (js/report-ui.js fallbackBody). No request leaves for any API.
 * Classic script, ES2018, no dependencies, no DOM. Load after store.js and before app.js. The dialog and the
 * Messages view live in js/report-ui.js. Contract with the review service (not deployed for this app; written for the USMLE practice app this file was copied from): docs/usmle-practice/review-api.md.
 *
 *   Browser:  TBQ.report (the default instance, bound to TBQ.store, started by report-ui.js once the bank loads)
 *   Node:     require("../exam-prep/js/report.js").create({ storage, fetch, now, random, store, online, configUrl })
 *
 * WHAT IT DOES
 * - Reads data/config.json { reviewApi } (network first, 4 s limit, then the copy saved in <prefix>report.config).
 *   An empty reviewApi means the service is not deployed: canReport() says "not-configured" and the UI offers
 *   email + "copy question ID" instead. Questions from a learner-imported set can never be sent ("custom").
 * - submit() saves a local record first (status "unsent" = in the outbox), then POSTs /v1/reports. A network
 *   failure, a 5xx or rate-limited / daily-cap leaves it in the outbox; flush() retries with backoff (30 s doubling
 *   to 1 h) and runs on start, on the "online" event and with every poll. Any other 4xx marks it "failed".
 * - poll() POSTs /v1/reports/status for the open reports (queued / reviewing / needs-owner, plus a fixed report
 *   for 14 days in case the owner reverts it) in batches of 50, and merges the answers. A new reply sets
 *   read:false and is passed to onChange listeners as { type: "reply", records }.
 * - fetchPool() GETs /v1/pool at most once a minute (the service caches it 60 s), keeps the last copy in
 *   <prefix>report.pool for offline use and hands the store its effects: corrected questions by id (marked with
 *   q.correction = { rev, at, summary }) and the ids to leave out of new tests: the pool's setAside list (except
 *   a question this learner reported while choosing to keep it in their tests) plus every question the learner
 *   asked to keep out while their own report is open.
 * - start() wires the schedule: poll on start, on window focus (at most every 30 s) and every 3 minutes while the
 *   page is visible and something is open; failures back off (doubling to 30 min). Nothing runs when not configured.
 *
 * RECORD  { localId, id (service id | null), token, questionId, kind, proposedAnswer, selected, message, keepOut,
 *           createdAt, updatedAt, status: "unsent"|"queued"|"reviewing"|"resolved"|"needs-owner"|"failed"|"not-found",
 *           outcome: null|"fixed"|"upheld"|"reverted"|"released", reply: string|null, change: {summary,rev,keyChanged}|null,
 *           read: boolean, error: string|null, tries, nextTry }
 * STORAGE (all JSON)  <prefix>reports { v:1, list:[records] }   <prefix>report.install "<id>"
 *                     <prefix>report.config { reviewApi, at }   <prefix>report.pool { at, data }
 * Reports ride along in the store's backup (exportAll().data.ext.reports) through store.registerBackup.
 */
(function (root) {
  "use strict";
  var E = (typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : {}).TB_EXAM;   // this page's exam settings (<page>/exam.js, written by _tools/exam-prep/build.mjs)

  const KEY = { reports: E.prefix + "reports", install: E.prefix + "report.install", config: E.prefix + "report.config", pool: E.prefix + "report.pool" };
  const KINDS = ["wrong-key", "two-answers", "outdated", "explanation-error", "unclear", "typo", "other"];
  const OPEN = ["unsent", "queued", "reviewing", "needs-owner"];
  const LETTER_RE = /^[A-H]$/;
  const APP_VERSION = "3";
  const MAX_MESSAGE = 2000, MAX_RECORDS = 200;
  const POOL_FRESH_MS = 60000, POLL_MS = 3 * 60000, POLL_MAX_MS = 30 * 60000, FOCUS_GAP_MS = 30000;
  const RETRY_MIN_MS = 30000, RETRY_MAX_MS = 3600000, FIXED_WATCH_MS = 14 * 864e5;

  function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
  function str(v, max) { return typeof v === "string" ? v.slice(0, max || 4000) : ""; }
  function letter(v) { return typeof v === "string" && LETTER_RE.test(v) ? v : null; }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }

  /* ---------- pure helpers (exported for tests) ---------- */
  function isOpen(r) { return !!r && OPEN.indexOf(r.status) > -1; }
  // A record exactly as it may be stored: anything unknown is dropped, anything malformed is defaulted.
  function cleanRecord(r) {
    if (!isObj(r) || typeof r.questionId !== "string" || !r.questionId) return null;
    const status = ["unsent", "queued", "reviewing", "resolved", "needs-owner", "failed", "not-found"].indexOf(r.status) > -1 ? r.status : "unsent";
    const ch = isObj(r.change) ? { summary: str(r.change.summary, 600), rev: Number(r.change.rev) || null, keyChanged: !!r.change.keyChanged } : null;
    return {
      localId: typeof r.localId === "string" && r.localId ? r.localId.slice(0, 40) : typeof r.id === "string" ? r.id.slice(0, 64) : "l" + Math.random().toString(36).slice(2, 10),
      id: typeof r.id === "string" && r.id ? r.id.slice(0, 64) : null,
      token: typeof r.token === "string" && r.token ? r.token.slice(0, 200) : null,
      questionId: r.questionId.slice(0, 60),
      kind: KINDS.indexOf(r.kind) > -1 ? r.kind : "other",
      proposedAnswer: letter(r.proposedAnswer), selected: letter(r.selected),
      message: str(r.message, MAX_MESSAGE), keepOut: r.keepOut !== false,
      createdAt: Number(r.createdAt) || 0, updatedAt: Number(r.updatedAt) || Number(r.createdAt) || 0,
      status: status, outcome: ["fixed", "upheld", "reverted", "released"].indexOf(r.outcome) > -1 ? r.outcome : null,
      reply: typeof r.reply === "string" && r.reply ? r.reply.slice(0, 8000) : null, change: ch,
      read: r.read !== false, error: typeof r.error === "string" ? r.error.slice(0, 300) : null,
      tries: Number(r.tries) || 0, nextTry: Number(r.nextTry) || 0
    };
  }
  // Merges one /v1/reports/status item into a record. Returns { record, changed, replied }.
  function applyStatus(rec, item) {
    const r = Object.assign({}, rec);
    if (!isObj(item) || item.id !== r.id) return { record: r, changed: false, replied: false };
    const before = JSON.stringify([r.status, r.outcome, r.reply, r.change]);
    if (item.status === "not-found") { r.status = "not-found"; }
    else if (["queued", "reviewing", "resolved", "needs-owner"].indexOf(item.status) > -1) {
      r.status = item.status;
      r.outcome = item.status === "resolved" && ["fixed", "upheld", "reverted", "released"].indexOf(item.outcome) > -1 ? item.outcome : null;
      if (typeof item.message === "string" && item.message.trim()) r.reply = item.message.slice(0, 8000);
      r.change = isObj(item.change) ? { summary: str(item.change.summary, 600), rev: Number(item.change.rev) || null, keyChanged: !!item.change.keyChanged } : r.outcome === "fixed" ? r.change : null;
      if (typeof item.updatedAt === "number") r.updatedAt = item.updatedAt;
    } else return { record: r, changed: false, replied: false };
    const changed = JSON.stringify([r.status, r.outcome, r.reply, r.change]) !== before;
    // Unread when a reply text appears or changes, or the report reaches an end state.
    const replied = changed && (r.reply !== rec.reply || ((r.status === "resolved" || r.status === "needs-owner") && r.status !== rec.status) || r.outcome !== rec.outcome);
    if (replied) r.read = false;
    return { record: r, changed: changed, replied: replied };
  }
  // Which reports to ask the service about.
  function toPoll(records, now) {
    return records.filter((r) => r.id && r.token && (r.status === "queued" || r.status === "reviewing" || r.status === "needs-owner" ||
      (r.status === "resolved" && r.outcome === "fixed" && now - (r.updatedAt || r.createdAt) < FIXED_WATCH_MS)));
  }
  // What the pool and the learner's own reports mean for the store: { overrides: {qid: question}, exclude: [qid] }.
  function poolEffects(pool, records, isBuiltIn) {
    const overrides = {}, exclude = new Set();
    const mine = {};
    for (const r of records || []) if (isOpen(r)) { const m = mine[r.questionId]; mine[r.questionId] = m === true || r.keepOut; }
    if (isObj(pool)) {
      if (isObj(pool.overrides)) {
        for (const id of Object.keys(pool.overrides)) {
          const o = pool.overrides[id];
          if (!isObj(o) || !isObj(o.question) || (isBuiltIn && !isBuiltIn(id))) continue;
          const q = Object.assign({}, o.question, { id: id });
          q.correction = { rev: Number(o.rev) || null, at: Number(o.at) || null, summary: str(o.summary, 600) };
          overrides[id] = q;
        }
      }
      if (Array.isArray(pool.setAside)) for (const id of pool.setAside) if (typeof id === "string" && mine[id] !== false) exclude.add(id);
    }
    for (const id of Object.keys(mine)) if (mine[id] === true) exclude.add(id);
    return { overrides: overrides, exclude: Array.from(exclude) };
  }
  function backoff(tries, min, max) { return Math.min(max, min * Math.pow(2, Math.max(0, tries - 1))); }
  function apiUrl(base, path) { return String(base).replace(/\/+$/, "") + path; }
  function validApi(v) { return typeof v === "string" && /^https?:\/\/[^\s/?#]+(?:\/[^\s?#]*)?$/.test(v.trim()) ? v.trim() : ""; }

  /* ---------- instance ---------- */
  function create(opt) {
    opt = opt || {};
    const g = typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : {};
    let storage = opt.storage;
    if (!storage) { try { storage = g.localStorage; storage.getItem(E.prefix + "meta"); } catch (e) { storage = null; } }
    if (!storage) { const m = new Map(); storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
    const now = opt.now || Date.now;
    const random = opt.random || Math.random;
    const doFetch = opt.fetch || (typeof g.fetch === "function" ? g.fetch.bind(g) : null);
    const online = opt.online || (() => !(g.navigator && g.navigator.onLine === false));
    const configUrl = opt.configUrl || "/exam-prep/data/config.json";
    let store = opt.store || null;
    const listeners = [];
    let records = null, config = null, pool = null, poolAt = 0, poolPromise = null, flushing = null;

    function get(k) { try { return JSON.parse(storage.getItem(k)); } catch (e) { return null; } }
    function set(k, v) { try { storage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
    function emit(e) { for (const fn of listeners.slice()) { try { fn(e); } catch (err) { /* a listener must not break us */ } } }

    function load() {
      if (records) return records;
      const raw = get(KEY.reports);
      records = (isObj(raw) && Array.isArray(raw.list) ? raw.list : []).map(cleanRecord).filter(Boolean);
      return records;
    }
    function save() { records.sort((a, b) => b.createdAt - a.createdAt); if (records.length > MAX_RECORDS) records.length = MAX_RECORDS; return set(KEY.reports, { v: 1, list: records }); }
    function update(localId, patch) {
      const i = load().findIndex((r) => r.localId === localId);
      if (i < 0) return null;
      records[i] = Object.assign({}, records[i], patch);
      save();
      return records[i];
    }

    function randomId(n) {
      const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
      let bytes = null;
      try { const c = opt.crypto || g.crypto; if (c && c.getRandomValues) bytes = c.getRandomValues(new Uint8Array(n)); } catch (e) { bytes = null; }
      let out = "";
      for (let i = 0; i < n; i++) out += abc[(bytes ? bytes[i] : Math.floor(random() * 256)) & 63];
      return out;
    }
    function installId() {
      let id = get(KEY.install);
      if (typeof id !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) { id = randomId(24); set(KEY.install, id); }
      return id;
    }

    /* ---------- config ---------- */
    function cachedConfig() { const c = get(KEY.config); return isObj(c) ? { reviewApi: validApi(c.reviewApi) } : null; }
    function loadConfig() {
      const fallback = () => { config = cachedConfig() || config || { reviewApi: "" }; return config; };
      if (!doFetch) return Promise.resolve(fallback());
      let timer;
      const timeout = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error("timeout")), opt.configTimeout || 4000); });
      const url = configUrl + (configUrl.indexOf("?") > -1 ? "&" : "?") + "t=" + Math.floor(now() / 60000);
      return Promise.race([Promise.resolve().then(() => doFetch(url, { cache: "no-store" })).then((r) => { if (!r || !r.ok) throw new Error("config " + (r && r.status)); return r.json(); }), timeout])
        .then((c) => { clearTimeout(timer); config = { reviewApi: validApi(isObj(c) ? c.reviewApi : "") }; set(KEY.config, { reviewApi: config.reviewApi, at: now() }); return config; },
          () => { clearTimeout(timer); return fallback(); });
    }
    function configured() { if (!config) config = cachedConfig() || { reviewApi: "" }; return !!config.reviewApi; }
    function isBuiltIn(qid) {
      if (!store || typeof store.questionFile !== "function") return true;
      const f = store.questionFile(qid);
      return f === null || String(f).indexOf("custom:") !== 0;   // unknown before the bank loads: the store decides then
    }
    // { ok } or { ok:false, reason: "custom" | "not-configured" | "offline" }. Offline still lets the UI queue a report.
    function canReport(qid) {
      if (store && typeof store.questionFile === "function") { const f = store.questionFile(qid); if (f && String(f).indexOf("custom:") === 0) return { ok: false, reason: "custom" }; }
      if (!configured()) return { ok: false, reason: "not-configured" };
      if (!online()) return { ok: false, reason: "offline", canQueue: true };
      return { ok: true };
    }

    /* ---------- network ---------- */
    function call(method, path, body) {
      if (!doFetch) return Promise.reject(Object.assign(new Error("no fetch"), { network: true }));
      const init = { method: method, mode: "cors", credentials: "omit", headers: {} };
      if (body !== undefined) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
      let ctl = null, timer;
      try { ctl = new AbortController(); init.signal = ctl.signal; timer = setTimeout(() => ctl.abort(), opt.timeout || 12000); } catch (e) { ctl = null; }
      return Promise.resolve().then(() => doFetch(apiUrl(config.reviewApi, path), init)).then((res) => {
        clearTimeout(timer);
        return Promise.resolve().then(() => res.json()).catch(() => null).then((data) => {
          if (res.ok) return data;
          const err = new Error((data && data.message) || "HTTP " + res.status);
          err.status = res.status; err.code = data && data.error;
          err.retry = res.status >= 500 || res.status === 429 || err.code === "rate-limited" || err.code === "daily-cap";
          throw err;
        });
      }, (e) => { clearTimeout(timer); throw Object.assign(new Error("network: " + ((e && e.message) || e)), { network: true, retry: true }); });
    }

    /* ---------- reports ---------- */
    function list() { return clone(load()); }
    function forQuestion(qid) { return clone(load().filter((r) => r.questionId === qid)); }
    function unreadCount() { return load().filter((r) => !r.read).length; }
    function markRead(localId, read) { const r = update(localId, { read: read !== false }); if (r) { emit({ type: "read", records: [clone(r)] }); applyPool(); } return !!r; }
    function markAllRead() { let n = 0; for (const r of load()) if (!r.read) { r.read = true; n++; } if (n) { save(); emit({ type: "read", records: [] }); } return n; }
    function remove(localId) { const i = load().findIndex((r) => r.localId === localId); if (i < 0) return false; records.splice(i, 1); save(); applyPool(); emit({ type: "removed" }); return true; }

    function submit(input) {
      input = isObj(input) ? input : {};
      const qid = typeof input.questionId === "string" ? input.questionId : "";
      if (!qid) return Promise.resolve({ ok: false, error: "bad-request", message: "No question was given." });
      const can = canReport(qid);
      if (!can.ok && !can.canQueue) return Promise.resolve({ ok: false, error: can.reason, message: can.reason === "custom" ? "Questions you imported yourself cannot be sent to the reviewer." : "The review service is not available yet." });
      const kind = KINDS.indexOf(input.kind) > -1 ? input.kind : null;
      const message = str(input.message, MAX_MESSAGE).trim();
      if (!kind) return Promise.resolve({ ok: false, error: "bad-request", message: "Choose what is wrong with the question." });
      if (kind === "other" && !message) return Promise.resolve({ ok: false, error: "bad-request", message: "Please explain what is wrong." });
      const t = now();
      const rec = cleanRecord({ localId: "l" + t.toString(36) + randomId(6), questionId: qid, kind: kind, proposedAnswer: input.proposedAnswer, selected: input.selected,
        message: message, keepOut: input.keepOut !== false, createdAt: t, updatedAt: t, status: "unsent", read: true });
      load().unshift(rec);
      const saved = save();
      applyPool();
      emit({ type: "added", records: [clone(rec)] });
      return send(rec.localId).then((r) => Object.assign({ ok: true, persisted: saved }, r));
    }
    // One outbox item. Resolves { record, sent: bool, queued: bool, error? }.
    function send(localId) {
      const rec = load().find((r) => r.localId === localId);
      if (!rec || rec.status !== "unsent") return Promise.resolve({ record: clone(rec || null), sent: false, queued: false });
      if (!configured() || !online()) return Promise.resolve({ record: clone(rec), sent: false, queued: true });
      const body = { questionId: rec.questionId, kind: rec.kind, proposedAnswer: rec.proposedAnswer, selected: rec.selected, message: rec.message, installId: installId(), appVersion: APP_VERSION };
      return call("POST", "/v1/reports", body).then((data) => {
        if (!isObj(data) || typeof data.id !== "string" || typeof data.token !== "string") throw Object.assign(new Error("The service sent an unexpected answer."), { retry: true });
        const status = ["queued", "reviewing", "resolved", "needs-owner"].indexOf(data.status) > -1 ? data.status : "queued";
        const r = update(localId, { id: data.id, token: data.token, status: status, error: null, tries: rec.tries + 1, nextTry: 0, updatedAt: now() });
        poolAt = 0;  // the question is set aside on the service now
        emit({ type: "sent", records: [clone(r)] });
        return { record: clone(r), sent: true, queued: false };
      }, (err) => {
        const tries = rec.tries + 1;
        if (err.retry) {
          const r = update(localId, { tries: tries, nextTry: now() + backoff(tries, RETRY_MIN_MS, RETRY_MAX_MS), error: err.code === "daily-cap" || err.code === "rate-limited" ? err.message : null });
          return { record: clone(r), sent: false, queued: true, error: err.code || "network" };
        }
        const r = update(localId, { status: "failed", tries: tries, error: err.message || "The report was not accepted." });
        applyPool();
        emit({ type: "failed", records: [clone(r)] });
        return { record: clone(r), sent: false, queued: false, error: err.code || "failed", message: r.error };
      });
    }
    function retry(localId) { const r = update(localId, { status: "unsent", nextTry: 0, error: null }); if (!r) return Promise.resolve({ sent: false }); applyPool(); return send(localId); }
    function flush(force) {
      if (flushing) return flushing;
      if (!configured() || !online()) return Promise.resolve({ sent: 0, waiting: load().filter((r) => r.status === "unsent").length });
      const due = load().filter((r) => r.status === "unsent" && (force || !r.nextTry || r.nextTry <= now()));
      let sent = 0;
      flushing = due.reduce((p, r) => p.then(() => send(r.localId).then((x) => { if (x.sent) sent++; })), Promise.resolve())
        .then(() => { flushing = null; return { sent: sent, waiting: load().filter((r) => r.status === "unsent").length }; }, () => { flushing = null; return { sent: sent, waiting: 0 }; });
      return flushing;
    }
    // Resolves { ok, changed: [records], replied: [records] } or { ok:false, error }.
    function poll() {
      if (!configured() || !online()) return Promise.resolve({ ok: false, error: "unavailable", changed: [], replied: [] });
      const ask = toPoll(load(), now());
      if (!ask.length) return Promise.resolve({ ok: true, changed: [], replied: [] });
      const batches = [];
      for (let i = 0; i < ask.length; i += 50) batches.push(ask.slice(i, i + 50));
      const changed = [], replied = [];
      return batches.reduce((p, b) => p.then(() => call("POST", "/v1/reports/status", { items: b.map((r) => ({ id: r.id, token: r.token })) }).then((data) => {
        const items = isObj(data) && Array.isArray(data.items) ? data.items : [];
        for (const it of items) {
          const i = load().findIndex((r) => r.id && isObj(it) && r.id === it.id);
          if (i < 0) continue;
          const res = applyStatus(records[i], it);
          if (!res.changed) continue;
          records[i] = res.record; changed.push(clone(res.record));
          if (res.replied) replied.push(clone(res.record));
        }
      })), Promise.resolve()).then(() => {
        if (changed.length) {
          save();
          if (changed.some((r) => !isOpen(r) || r.outcome)) poolAt = 0;   // a resolution changes the pool
          applyPool();
          emit({ type: replied.length ? "reply" : "status", records: replied.length ? replied : changed });
        }
        return { ok: true, changed: changed, replied: replied };
      }, (err) => ({ ok: false, error: err.code || (err.network ? "network" : "error"), changed: changed, replied: replied }));
    }

    /* ---------- pool ---------- */
    function cachedPool() { const c = get(KEY.pool); return isObj(c) && isObj(c.data) ? c : null; }
    function applyPool() {
      if (!pool) { const c = cachedPool(); pool = c ? c.data : null; }
      const fx = poolEffects(configured() ? pool : null, load(), isBuiltIn);
      if (store && typeof store.setPool === "function") { try { store.setPool(fx); } catch (e) { /* ignore */ } }
      return fx;
    }
    function fetchPool(force) {
      if (poolPromise) return poolPromise;
      if (!configured() || !online()) return Promise.resolve({ ok: false, pool: pool, effects: applyPool() });
      if (!force && poolAt && now() - poolAt < POOL_FRESH_MS) return Promise.resolve({ ok: true, fresh: true, pool: pool, effects: applyPool() });
      poolPromise = call("GET", "/v1/pool").then((data) => {
        poolPromise = null;
        if (!isObj(data)) throw new Error("bad pool");
        pool = { version: data.version, updatedAt: data.updatedAt, setAside: Array.isArray(data.setAside) ? data.setAside : [], overrides: isObj(data.overrides) ? data.overrides : {} };
        poolAt = now();
        set(KEY.pool, { at: poolAt, data: pool });
        const effects = applyPool();
        emit({ type: "pool" });
        return { ok: true, pool: pool, effects: effects };
      }, (err) => { poolPromise = null; return { ok: false, error: err.code || "network", pool: pool, effects: applyPool() }; });
      return poolPromise;
    }

    /* ---------- schedule (browser) ---------- */
    let started = false, pollTimer = null, pollDelay = POLL_MS, lastPoll = 0;
    function cycle() {
      lastPoll = now();
      return flush().then(() => poll()).then((r) => {
        pollDelay = r.ok ? POLL_MS : Math.min(POLL_MAX_MS, pollDelay * 2);
        return fetchPool().then(() => r);
      }).catch(() => { pollDelay = Math.min(POLL_MAX_MS, pollDelay * 2); }).then((r) => { schedule(); return r; });
    }
    function schedule() {
      clearTimeout(pollTimer); pollTimer = null;
      if (!configured()) return;
      const busy = load().some((r) => r.status === "unsent" || r.status === "queued" || r.status === "reviewing");
      const hidden = g.document && g.document.visibilityState === "hidden";
      if (hidden) return;
      // With nothing in flight, poll rarely (needs-owner replies can take days).
      pollTimer = setTimeout(cycle, busy ? pollDelay : Math.max(pollDelay, 15 * 60000));
    }
    function start() {
      if (started) return Promise.resolve();
      started = true;
      applyPool();
      return loadConfig().then(() => {
        applyPool();
        if (g.addEventListener) {
          g.addEventListener("online", () => { pollDelay = POLL_MS; cycle(); });
          g.addEventListener("focus", () => { if (now() - lastPoll > FOCUS_GAP_MS) cycle(); });
        }
        if (g.document && g.document.addEventListener) g.document.addEventListener("visibilitychange", () => {
          if (g.document.visibilityState === "visible" && now() - lastPoll > FOCUS_GAP_MS) cycle(); else schedule();
        });
        emit({ type: "config" });
        return cycle();
      });
    }

    function attach(s) {
      store = s;
      if (!store) return;
      if (typeof store.registerBackup === "function") {
        store.registerBackup("reports", {
          exportData: () => ({ v: 1, list: load(), installId: get(KEY.install) }),
          importData: (data, o) => {
            if (!isObj(data) || !Array.isArray(data.list)) return;
            const incoming = data.list.map(cleanRecord).filter(Boolean);
            records = null;
            const mine = o && o.merge ? load() : (records = []);
            for (const r of incoming) {
              const i = mine.findIndex((x) => x.localId === r.localId || (r.id && x.id === r.id));
              if (i < 0) mine.push(r);
              else if ((r.updatedAt || 0) > (mine[i].updatedAt || 0)) mine[i] = r;
            }
            records = mine; save();
            if (!(o && o.merge) && typeof data.installId === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(data.installId)) set(KEY.install, data.installId);
          }
        });
      }
      if (typeof store.subscribe === "function") {
        store.subscribe((e) => { if (e && (e.type === "reset" || e.type === "import")) { records = null; pool = null; applyPool(); emit({ type: "reload" }); } });
      }
      applyPool();
    }
    if (store) attach(store);

    return {
      create: create, KINDS: KINDS.slice(), installId: installId,
      loadConfig: loadConfig, configured: configured, config: () => Object.assign({}, config || cachedConfig() || { reviewApi: "" }), canReport: canReport,
      submit: submit, send: send, retry: retry, flush: flush, poll: poll, fetchPool: fetchPool, applyPool: applyPool,
      list: list, forQuestion: forQuestion, unreadCount: unreadCount, markRead: markRead, markAllRead: markAllRead, remove: remove,
      isOpen: isOpen, start: start, attach: attach,
      onChange: (fn) => { if (typeof fn !== "function") return () => {}; listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
      _pure: { cleanRecord: cleanRecord, applyStatus: applyStatus, toPoll: toPoll, poolEffects: poolEffects, backoff: backoff, validApi: validApi }
    };
  }

  const isNode = typeof module !== "undefined" && module && module.exports;
  if (isNode) module.exports = { create: create, _pure: { cleanRecord: cleanRecord, applyStatus: applyStatus, toPoll: toPoll, poolEffects: poolEffects, backoff: backoff, validApi: validApi } };
  if (root && root.TBQ && root.TBQ.store) root.TBQ.report = create({ store: root.TBQ.store });
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : null);
