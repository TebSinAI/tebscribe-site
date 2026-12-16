/* sync.js — optional sign-in by emailed link and sync across devices, for /IMG/practice/.
 * Classic deferred script, loaded after app.js and signup.js and before grow.js. No dependencies.
 * Styles: views.css (tbqs-*, tbqg-*). All text through textContent (ui.el). No innerHTML.
 *
 * THE SERVICE (tebiq.com, flag img_practice_sync). While the flag is off every route answers 404 and this file stays
 * quiet: live() is false, panel() is null, and grow.js keeps the "we email you when sync opens" wording.
 *   POST /link    { email, source, utm }      -> 202 always. Emails https://tebscribe.com/IMG/practice/#/sync?t=<token>
 *   POST /session { t }                       -> 200 { session, email } | 401 (used, expired, unknown)
 *   GET  /data    (Bearer session)            -> 200 { data, updatedAt } | 404 nothing saved yet | 401
 *   PUT  /data    { data, baseUpdatedAt }     -> 200 { updatedAt } | 409 { data, updatedAt } | 413 over 1 MB | 401
 *   DELETE /data                              -> 204 (deletes the copy, signs every device out)
 *
 * WHAT IS SENT, AND WHEN
 * - Nothing until the learner asks for a sign-in link (their email address) and opens it on a device.
 * - After that, while signed in: the same content as Settings > Export (store.exportAll(): answers, scores, notes,
 *   settings, study plan, imported sets), to the learner's own copy on the service. Never to analytics.
 * - The one-time token in the link is taken out of the address bar before the router or analytics see the route.
 *
 * MERGING. A device with practice on it merges (store.importAll(data, { merge: true })): sessions and question history
 * are unioned, this device's settings and study plan are kept. A device with nothing on it loads the saved copy whole.
 *
 * Device-only memory (localStorage):
 *   "tbsg.v1.sync"      { session, email, updatedAt, syncedAt, dirty }   only while signed in
 *   "tbsg.v1.syncLive"  { live, at }                                     last answer to "is the service open?"
 *
 *   TBQ.sync.live()        -> boolean          the service answered as open (cached; re-checked every 6 hours)
 *   TBQ.sync.signedIn()    -> boolean
 *   TBQ.sync.panel()       -> Element | null   the block for #/save (null while the service is closed)
 *   TBQ.sync.now()         -> Promise<result>  sync once
 * Node (tests): require("../IMG/practice/js/sync.js") -> { API, SOURCE, DISCLOSURE, tokenFromHash, linkOutcome, createEngine }
 */
(function (root) {
  "use strict";

  var API = "https://tebiq.com/api/pulse/sync";
  var SOURCE = "img-practice";
  var KEY = "tbsg.v1.sync", LIVE_KEY = "tbsg.v1.syncLive", UI_KEY = "tbsg.v1.ui";
  var LIVE_TTL = 6 * 3600 * 1000, MAX_ROUNDS = 4;
  // Recorded word for word as the learner's consent (tebiq.com, IMG_PRACTICE_DISCLOSURE). Change both together.
  var DISCLOSURE = "No ads. We never sell your data. We use your email to sign you in on your devices and to tell you about new tebScribe products and features. Unsubscribe anytime.";
  var STORED = "Turning on sync keeps a copy of your practice data (answers, scores, notes, settings and study plan) on TebScribe's server, encrypted and tied to your email address, so your other devices can load it. You can delete that copy at any time.";
  var MSG = {
    sending: "Sending…",
    sent: "Check your email for the sign-in link. It works once, for 30 minutes. Open it on the device you want to sync.",
    invalid: "Please check the email address and try again.",
    rate: "Too many tries. Please try again later.",
    closed: "Sync is not open yet. We will email you when it is.",
    failed: "Could not do that right now. Please try again later.",
    network: "Could not reach the server. Check your connection and try again.",
    offline: "You are offline. This needs an internet connection.",
    expired: "This sign-in link has been used or is more than 30 minutes old. Ask for a new one.",
    signedout: "You were signed out. Ask for a new sign-in link to keep syncing.",
    toobig: "Your practice data is larger than sync can hold (1 MB). It is still safe on this device; use Settings, Export to move it.",
    synced: "Synced.",
    merged: "Synced. Progress from your other devices was added."
  };

  /* ---------- pure helpers (exported for tests) ---------- */
  function isObj(x) { return !!x && typeof x === "object" && !Array.isArray(x); }
  // "#/sync?t=abc" -> "abc". Anything else -> null.
  function tokenFromHash(hash) {
    var m = /^#\/?sync\/?\?(?:[^#]*&)?t=([^&#]+)/.exec(String(hash || ""));
    if (!m) return null;
    var t; try { t = decodeURIComponent(m[1]); } catch (e) { t = m[1]; }
    return t && t.length <= 200 ? t : null;
  }
  function linkOutcome(status) {
    if (status === "offline") return { ok: false, kind: "offline", message: MSG.offline };
    if (status === "network") return { ok: false, kind: "network", message: MSG.network };
    var s = Number(status);
    if (s === 202 || s === 200) return { ok: true, kind: "sent", message: MSG.sent };
    if (s === 404) return { ok: false, kind: "closed", message: MSG.closed };
    if (s === 400 || s === 422) return { ok: false, kind: "invalid", message: MSG.invalid };
    if (s === 429) return { ok: false, kind: "rate", message: MSG.rate };
    return { ok: false, kind: "failed", message: MSG.failed };
  }
  function cleanUtm(u) {
    var out = {};
    if (!isObj(u)) return out;
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(function (k) { if (typeof u[k] === "string" && u[k]) out[k] = u[k].slice(0, 64); });
    return out;
  }

  /* The engine: no DOM. deps = { fetch, storage (getItem/setItem/removeItem), store (exportAll, importAll, listSessions),
   * now() -> ms, online() -> boolean }. Every method resolves (never rejects) with { ok, kind, ... }. */
  function createEngine(deps) {
    var running = null, applying = false;

    function read(key) { try { var v = JSON.parse(deps.storage.getItem(key) || "null"); return isObj(v) ? v : null; } catch (e) { return null; } }
    function write(key, v) { try { if (v == null) deps.storage.removeItem(key); else deps.storage.setItem(key, JSON.stringify(v)); } catch (e) {} }
    function state() { var s = read(KEY); return s && typeof s.session === "string" && s.session ? s : null; }
    function patch(p) { var s = state(); if (!s) return; Object.keys(p).forEach(function (k) { s[k] = p[k]; }); write(KEY, s); }
    function offline() { try { return typeof deps.online === "function" && deps.online() === false; } catch (e) { return false; } }

    // -> Promise<{ status, body }>; status "network" when the request did not complete
    function call(method, path, body, session) {
      var headers = {};
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (session) headers.Authorization = "Bearer " + session;
      var p;
      try {
        p = deps.fetch(API + path, { method: method, headers: headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: "omit", cache: "no-store" });
      } catch (e) { return Promise.resolve({ status: "network", body: null }); }
      return Promise.resolve(p).then(function (res) {
        var st = res.status;
        if (st === 204 || typeof res.json !== "function") return { status: st, body: null };
        return Promise.resolve().then(function () { return res.json(); }).then(function (j) { return { status: st, body: j }; }, function () { return { status: st, body: null }; });
      }, function () { return { status: "network", body: null }; });
    }

    function liveCached() { var v = read(LIVE_KEY); return v && typeof v.at === "number" ? v : null; }
    function live() { if (state()) return true; var v = liveCached(); return !!(v && v.live); }
    // Open service: an unsigned read answers 401. Closed (flag off): 404. Anything else leaves the last answer alone.
    function probe(force) {
      var v = liveCached();
      if (!force && v && deps.now() - v.at < LIVE_TTL) return Promise.resolve(!!v.live);
      if (offline()) return Promise.resolve(live());
      return call("GET", "/data").then(function (r) {
        if (r.status === 401) { write(LIVE_KEY, { live: true, at: deps.now() }); return true; }
        if (r.status === 404) { write(LIVE_KEY, { live: false, at: deps.now() }); return false; }
        return live();
      });
    }

    function requestLink(email, utm) {
      if (offline()) return Promise.resolve(linkOutcome("offline"));
      return call("POST", "/link", { email: String(email == null ? "" : email).trim(), source: SOURCE, utm: cleanUtm(utm) }).then(function (r) {
        var o = linkOutcome(r.status);
        if (o.kind === "closed") write(LIVE_KEY, { live: false, at: deps.now() });
        return o;
      });
    }

    function signIn(token) {
      if (!token) return Promise.resolve({ ok: false, kind: "expired", message: MSG.expired });
      if (offline()) return Promise.resolve({ ok: false, kind: "offline", message: MSG.offline });
      return call("POST", "/session", { t: token }).then(function (r) {
        if (r.status === 200 && isObj(r.body) && typeof r.body.session === "string" && r.body.session) {
          write(KEY, { session: r.body.session, email: typeof r.body.email === "string" ? r.body.email : "", updatedAt: null, syncedAt: null, dirty: true });
          write(LIVE_KEY, { live: true, at: deps.now() });
          return { ok: true, kind: "signedin", email: r.body.email || "" };
        }
        if (r.status === 401) return { ok: false, kind: "expired", message: MSG.expired };
        if (r.status === 404) return { ok: false, kind: "closed", message: MSG.closed };
        if (r.status === 429) return { ok: false, kind: "rate", message: MSG.rate };
        if (r.status === "network") return { ok: false, kind: "network", message: MSG.network };
        return { ok: false, kind: "failed", message: MSG.failed };
      });
    }

    function deviceEmpty() {
      try {
        if (deps.store.listSessions().length) return false;
        var d = deps.store.exportAll().data || {};
        if (d.deleted && Object.keys(d.deleted.sessions || {}).length) return false;   // deletions here must merge, not be replaced
        return !Object.keys(d.history || {}).length && !(d.custom || []).length;
      } catch (e) { return false; }
    }
    // Bring the saved copy onto this device. false when the copy could not be read (then this device's data wins).
    function apply(data) {
      if (!isObj(data)) return false;
      applying = true;
      // A replacing import clears every tbsg.v1.* key on the device, this sign-in included: put ours back.
      var mine = [KEY, LIVE_KEY, UI_KEY].map(function (k) { var v = null; try { v = deps.storage.getItem(k); } catch (e) {} return [k, v]; });
      try {
        var r = deps.store.importAll(data, { merge: !deviceEmpty() });
        return !!(r && r.ok !== false);
      } catch (e) { return false; } finally {
        mine.forEach(function (kv) { try { if (typeof kv[1] === "string" && deps.storage.getItem(kv[0]) == null) deps.storage.setItem(kv[0], kv[1]); } catch (e) {} });
        applying = false;
      }
    }

    function fail(r) {
      if (r.status === 401) { write(KEY, null); return { ok: false, kind: "signedout", message: MSG.signedout }; }
      if (r.status === 413) return { ok: false, kind: "toobig", message: MSG.toobig };
      if (r.status === "network") return { ok: false, kind: "network", message: MSG.network };
      if (r.status === 404) { write(LIVE_KEY, { live: false, at: deps.now() }); return { ok: false, kind: "closed", message: MSG.closed }; }
      return { ok: false, kind: "failed", message: MSG.failed };
    }

    function run() {
      var st = state();
      if (!st) return Promise.resolve({ ok: false, kind: "signedout", message: MSG.signedout });
      if (offline()) return Promise.resolve({ ok: false, kind: "offline", message: MSG.offline });
      var session = st.session, merged = false, rounds = 0;

      function finish(updatedAt) {
        patch({ updatedAt: updatedAt, syncedAt: deps.now(), dirty: false });
        return { ok: true, kind: merged ? "merged" : "synced", merged: merged, message: merged ? MSG.merged : MSG.synced };
      }
      // base: the updatedAt of the saved copy this device has now merged in (null = nothing saved yet)
      function push(base) {
        if (++rounds > MAX_ROUNDS) return { ok: false, kind: "failed", message: MSG.failed };
        // changes made on this device while the request is in flight set dirty again (markDirty)
        patch({ dirty: false });
        var data;
        try { data = deps.store.exportAll(); } catch (e) { patch({ dirty: true }); return { ok: false, kind: "failed", message: MSG.failed }; }
        return call("PUT", "/data", { data: data, baseUpdatedAt: base }, session).then(function (r) {
          if (r.status === 200 && isObj(r.body) && typeof r.body.updatedAt === "string") {
            var again = !!(state() || {}).dirty, out = finish(r.body.updatedAt);
            if (again) patch({ dirty: true });
            return out;
          }
          patch({ dirty: true });
          if (r.status === 409 && isObj(r.body) && typeof r.body.updatedAt === "string") {
            if (apply(r.body.data)) merged = true;
            return push(r.body.updatedAt);
          }
          return fail(r);
        });
      }

      return call("GET", "/data", undefined, session).then(function (r) {
        var cur = state() || st;
        if (r.status === 404) return push(null);
        if (r.status !== 200 || !isObj(r.body) || typeof r.body.updatedAt !== "string") return fail(r);
        var ok = true;
        if (r.body.updatedAt !== cur.updatedAt) { ok = apply(r.body.data); if (ok) merged = true; }
        cur = state() || cur;
        if (cur.dirty || !ok) return push(r.body.updatedAt);
        return finish(r.body.updatedAt);
      });
    }
    function sync() {
      if (running) return running;
      running = run().then(function (r) { running = null; return r; }, function () { running = null; return { ok: false, kind: "failed", message: MSG.failed }; });
      return running;
    }

    function markDirty() { if (!applying && state()) patch({ dirty: true }); }
    function signOut() { write(KEY, null); return { ok: true, kind: "signedout" }; }
    function removeAll() {
      var st = state();
      if (!st) return Promise.resolve({ ok: true, kind: "removed" });
      if (offline()) return Promise.resolve({ ok: false, kind: "offline", message: MSG.offline });
      return call("DELETE", "/data", undefined, st.session).then(function (r) {
        if (r.status === 204 || r.status === 401) { write(KEY, null); return { ok: true, kind: "removed" }; }
        var f = fail(r); return f;
      });
    }

    return { state: state, live: live, probe: probe, requestLink: requestLink, signIn: signIn, sync: sync, markDirty: markDirty,
      signOut: signOut, removeAll: removeAll, applying: function () { return applying; } };
  }

  var pure = { API: API, SOURCE: SOURCE, DISCLOSURE: DISCLOSURE, STORED: STORED, MSG: MSG, KEY: KEY, LIVE_KEY: LIVE_KEY,
    tokenFromHash: tokenFromHash, linkOutcome: linkOutcome, createEngine: createEngine };
  if (typeof module !== "undefined" && module && module.exports) module.exports = pure;
  if (!root || !root.document) return;

  /* ───────────── browser ───────────── */
  var doc = root.document, loc = root.location;

  // Take the one-time token out of the address bar and the history entry before the router or analytics read the route.
  var pendingToken = null;
  function grabToken() {
    var t = tokenFromHash(loc.hash);
    if (!t) return false;
    pendingToken = t;
    try { root.history.replaceState(root.history.state, "", loc.pathname + loc.search + "#/sync"); } catch (e) {}
    return true;
  }
  grabToken();

  var T = (root.TBQ = root.TBQ || {}), ui = T.ui;
  if (!ui || T.sync) return;
  var h = ui.el, uid = 0;

  var eng = createEngine({
    fetch: function (u, o) { return root.fetch(u, o); },
    storage: root.localStorage,
    store: T.store,
    now: function () { return Date.now(); },
    online: function () { return !(root.navigator && root.navigator.onLine === false); }
  });

  function announce(text) { var st = doc.getElementById("tbq-status"); if (!st) return; st.textContent = ""; setTimeout(function () { st.textContent = text; }, 60); }
  function validEmail(s) { return T.signup && typeof T.signup.validEmail === "function" ? T.signup.validEmail(s) : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || "").trim()); }
  function routeName() { try { var r = typeof T.route === "function" ? T.route() : null; return r ? r.name : null; } catch (e) { return null; } }
  // Re-draw screens that list progress, never a test in progress.
  function refresh(names) {
    var n = routeName();
    if (n && names.indexOf(n) > -1 && typeof T.go === "function") { try { T.go(T.route().path); } catch (e) {} }
  }
  function when(ms) {
    if (typeof ms !== "number") return "not yet";
    try { return new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); } catch (e) { return new Date(ms).toString(); }
  }

  var lastResult = null;
  function syncNow(quiet) {
    return eng.sync().then(function (r) {
      lastResult = r;
      if (r.ok && r.merged) { if (!quiet) announce(r.message); refresh(["home", "stats", "plan", "browse", "settings", "save", "highyield"]); }
      else if (!r.ok && r.kind === "signedout") refresh(["save"]);
      try { root.dispatchEvent(new CustomEvent("tbq:sync", { detail: { ok: r.ok, kind: r.kind } })); } catch (e) {}
      return r;
    });
  }

  /* triggers: after a change on this device (20 s after the last one), when the connection returns, when the app is opened again */
  var timer = null;
  function later(ms) { if (timer) clearTimeout(timer); timer = setTimeout(function () { timer = null; if (eng.state()) syncNow(true); }, ms); }
  try {
    if (T.store && typeof T.store.subscribe === "function") {
      T.store.subscribe(function (ev) {
        if (eng.applying() || !eng.state() || (ev && ev.type === "bank")) return;
        eng.markDirty(); later(20000);
      });
    }
  } catch (e) {}
  root.addEventListener("online", function () { if (eng.state()) later(1500); });
  doc.addEventListener("visibilitychange", function () {
    var st = eng.state();
    if (!st) return;
    if (doc.visibilityState === "hidden") { if (st.dirty) syncNow(true); }
    else if (typeof st.syncedAt !== "number" || Date.now() - st.syncedAt > 5 * 60 * 1000) later(800);
  });
  // a sign-in link opened while the app is already open in this tab
  root.addEventListener("hashchange", function () { if (grabToken() && typeof T.go === "function") T.go("/sync"); });

  /* #/save: the block for sync. Null while the service is closed. */
  function panel() {
    if (!eng.live()) return null;
    var st = eng.state(), id = "tbqy-" + (++uid);
    var msg = h("p.tbq-small.tbqs-msg#" + id + "-msg", { role: "status", "aria-live": "polite", tabindex: "-1" });
    function say(text, kind) { msg.textContent = text; msg.className = "tbq-small tbqs-msg" + (kind ? " tbqs-msg--" + kind : ""); }

    if (st) {
      var line = h("p", null, "Sync is on for ", h("strong", null, st.email || "your email address"), ". Last synced: " + when(st.syncedAt) + ".");
      var go = h("button.tbq-btn.tbq-btn--primary", { type: "button" }, "Sync now");
      go.addEventListener("click", function () {
        go.disabled = true; say("Syncing…");
        syncNow(true).then(function (r) {
          go.disabled = false;
          if (r.ok) { var s2 = eng.state(); line.lastChild.nodeValue = ". Last synced: " + when(s2 && s2.syncedAt) + "."; }
          say(r.message || "", r.ok ? "ok" : "bad");
        });
      });
      var out = h("button.tbq-btn.tbq-btn--secondary", { type: "button" }, "Sign out on this device");
      out.addEventListener("click", function () {
        eng.signOut(); announce("Signed out on this device. Your practice data is still here.");
        refresh(["save"]);
      });
      var del = h("button.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { type: "button" }, "Delete my synced copy");
      del.addEventListener("click", function () {
        var ask = typeof ui.confirm === "function"
          ? ui.confirm("This deletes the copy kept on TebScribe's server and signs every device out. The practice data on this device stays. You stay on the email list until you unsubscribe.", { title: "Delete the synced copy?", okLabel: "Delete the copy", danger: true })
          : Promise.resolve(root.confirm("Delete the synced copy and sign every device out?"));
        Promise.resolve(ask).then(function (yes) {
          if (!yes) return;
          del.disabled = true; say("Deleting…");
          eng.removeAll().then(function (r) {
            del.disabled = false;
            if (r.ok) { announce("The synced copy was deleted and every device was signed out."); refresh(["save"]); }
            else say(r.message || MSG.failed, "bad");
          });
        });
      });
      return h("section.tbq-card.tbq-stack", { "aria-labelledby": id, "data-tbqy": "on" },
        h("h2.tbq-card__title#" + id, null, "Sync across your devices"),
        line,
        lastResult && !lastResult.ok && lastResult.kind === "toobig" ? ui.banner("warning", MSG.toobig) : null,
        h("p.tbq-small.tbq-muted", null, "To add another phone or computer, open this page there and ask for a sign-in link with the same email address."),
        h("div.tbq-row", null, go, out),
        msg,
        h("p.tbq-small.tbq-muted", null, STORED),
        h("div.tbq-row.tbq-row--end", null, del));
    }

    var busy = false;
    var input = h("input.tbq-input.tbqs-email#" + id + "-email", { type: "email", name: "email", autocomplete: "email", inputmode: "email", required: true, spellcheck: "false", autocapitalize: "off", "aria-describedby": id + "-note " + id + "-msg" });
    var send = h("button.tbq-btn.tbq-btn--primary", { type: "submit" }, "Email me a sign-in link");
    var f = h("form.tbqs-form", { novalidate: true, "data-placement": "sync" },
      h("label.tbq-label", { for: id + "-email" }, "Email address"),
      h("div.tbqs-row", null, input, send),
      h("p.tbq-small.tbq-muted#" + id + "-note", null, DISCLOSURE),
      msg);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      if (busy) return;
      var email = input.value.trim();
      if (!validEmail(email)) { input.setAttribute("aria-invalid", "true"); say(MSG.invalid, "bad"); input.focus(); return; }
      input.removeAttribute("aria-invalid");
      busy = true; send.disabled = true; say(MSG.sending);
      eng.requestLink(email, root.tbUtm).then(function (r) {
        busy = false; send.disabled = false;
        say(r.message, r.ok ? "ok" : "bad");
        try { if (typeof T.track === "function") T.track("practice_signup", { placement: "sync", result: r.ok ? "ok" : "error" }); } catch (err) {}
        if (r.ok) {
          input.value = "";
          try { var p = JSON.parse(root.localStorage.getItem("tbsg.v1.ui") || "{}"); p.signupDone = true; root.localStorage.setItem("tbsg.v1.ui", JSON.stringify(p)); } catch (err2) {}
        } else if (r.kind === "closed") refresh(["save"]);
      });
    });
    return h("section.tbq-card.tbq-stack", { "aria-labelledby": id, "data-tbqy": "off" },
      h("h2.tbq-card__title#" + id, null, "Turn on sync across your devices"),
      h("p", null, "Enter your email address and we send you a sign-in link. No password. Open the link on each phone or computer you practice on, and your scores, marked questions and notes stay in step."),
      f,
      h("p.tbq-small.tbq-muted", null, STORED));
  }

  /* #/sync: where the emailed link lands */
  function renderSync(body) {
    var pg = h("div.tbq-page.tbq-page--narrow.tbq-stack--lg");
    body.appendChild(pg);
    var t = pendingToken; pendingToken = null;
    if (!t) {
      pg.appendChild(h("header.tbq-stack--sm", null, h("h1.tbq-h1", null, "Sync across your devices")));
      pg.appendChild(h("p", null, eng.state() ? "This device is signed in. " : "Sign-in links are sent from the Save your progress page. ", h("a", { href: "#/save" }, "Open Save your progress")));
      return;
    }
    var head = h("h1.tbq-h1", { tabindex: "-1" }, "Signing you in…");
    var note = h("p.tbq-lede", { role: "status", "aria-live": "polite" }, "One moment.");
    var actions = h("div.tbq-row");
    pg.appendChild(h("header.tbq-stack--sm", null, head, note));
    pg.appendChild(actions);
    eng.signIn(t).then(function (r) {
      if (!r.ok) {
        head.textContent = "That link did not work";
        note.textContent = r.message || MSG.failed;
        actions.appendChild(h("a.tbq-btn.tbq-btn--primary", { href: "#/save" }, "Ask for a new link"));
        actions.appendChild(h("a.tbq-btn.tbq-btn--secondary", { href: "#/home" }, "Home"));
        return;
      }
      head.textContent = "You are signed in";
      note.textContent = "Syncing your practice data…";
      return syncNow(true).then(function (s) {
        note.textContent = s.ok ? (s.merged ? "Done. Progress from your other devices is now on this device." : "Done. This device's progress is saved, and it will stay in step from now on.") : (s.message || MSG.failed);
        actions.appendChild(h("a.tbq-btn.tbq-btn--primary", { href: "#/home" }, "Go to Home"));
        actions.appendChild(h("a.tbq-btn.tbq-btn--secondary", { href: "#/save" }, "Sync settings"));
        try { head.focus(); } catch (e) {}
      });
    });
  }

  T.sync = { live: eng.live, signedIn: function () { return !!eng.state(); }, panel: panel, now: function () { return syncNow(false); },
    DISCLOSURE: DISCLOSURE, STORED: STORED };
  var view = { title: "Sync", nav: "settings", render: renderSync };
  if (typeof T.register === "function") T.register("sync", view); else { T.views = T.views || {}; T.views.sync = view; }

  // Is the service open? Ask once the page is up, then sync if this device is signed in.
  setTimeout(function () {
    var was = eng.live();
    eng.probe(false).then(function (is) {
      if (is !== was) refresh(["save"]);
      if (eng.state()) syncNow(true);
    });
  }, 1500);
})(typeof window !== "undefined" ? window : null);
