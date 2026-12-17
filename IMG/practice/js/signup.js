/* signup.js — optional "Get updates by email" sign-up and the tebIQ Academy card after results, for /IMG/practice/.
 * Classic deferred script, loaded after app.js and analytics.js (views.js and exam.js call it when present). No dependencies.
 * Styles: views.css (tbqs-*). All text goes through textContent (ui.el). No innerHTML.
 *
 * WHAT IS SENT, AND WHEN
 * - Only when the learner types an email address and presses Subscribe: one POST to ENDPOINT with
 *   { email, source: "img-practice", utm: window.tbUtm || {} }, the same endpoint as the form on /IMG/
 *   (IMG/img.js), with this app's own list tag: the service records DISCLOSURE below, word for word, as the consent. Nothing else from the app (progress, notes, ids) is attached. Never automatic, never pre-filled.
 * - The service worker only handles same-origin GET requests, so this cross-origin POST always goes to the network.
 * - Usage events (js/analytics.js, consent-gated, allowlisted): practice_signup { placement, result } on every reply
 *   or network failure, generate_lead { form: "practice_app" } on a 201 (new subscriber), practice_academy_click
 *   { link, placement }. The email address is never passed to TBQ.track.
 *
 * DEVICE-ONLY UI MEMORY (localStorage "tbq.v1.ui", shared with views.js)
 *   signupDone: true            subscribed from this device (Home card hidden; Settings entry stays)
 *   signupHome: "dismissed"     "Not now" on the Home card (Home card hidden; Settings entry stays)
 *   academyHide: true           "Hide these suggestions" on the results card
 *   academySeen: [sid, ...]     finished tests whose results already showed the Academy card (last 50)
 *
 *   TBQ.signup.homeCard()          -> Element | null   compact card for Home (null until the learner has finished a first
 *                                                      test, and null once subscribed or dismissed: no sign-up prompt before
 *                                                      someone has practiced)
 *   TBQ.signup.settingsBlock()     -> Element          line + reveal button for Settings > Your data
 *   TBQ.signup.academyCard(sid)    -> Element | null   the results card (null if hidden for good or shown before)
 *   TBQ.signup.form(placement, o)  -> Element          the form itself (placement: home | settings | results)
 * Node (tests): require("../IMG/practice/js/signup.js") -> { ENDPOINT, SOURCE, validEmail, requestBody, outcome }
 */
(function (root) {
  "use strict";

  var ENDPOINT = "https://tebiq.com/api/pulse/subscribe";
  var SOURCE = "img-practice";
  // Recorded word for word as the learner's consent for this list (tebiq.com, IMG_PRACTICE_DISCLOSURE). It is shown
  // next to every sign-up box in the app. Change both together.
  var DISCLOSURE = "No ads. We never sell your data. We use your email to sign you in on your devices and to tell you about new tebScribe products and features. Unsubscribe anytime.";
  var UI_KEY = "tbq.v1.ui";
  var SPOTS = "/IMG/spots/";
  var MSG = {
    sending: "Sending…",
    created: "Subscribed. Thank you.",
    exists: "You are already on the list. Thank you.",
    invalid: "Please check the email address and try again.",
    rate: "Too many tries. Please try again later.",
    failed: "Could not subscribe right now. Please try again later.",
    network: "Could not reach the server. Check your connection and try again later.",
    offline: "You are offline. Signing up needs an internet connection. Try again when you are connected.",
    empty: "Please enter a valid email address."
  };

  /* ---------- pure helpers (exported for tests) ---------- */
  function validEmail(s) { s = String(s == null ? "" : s).trim(); return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s); }
  function cleanUtm(u) {
    var out = {};
    if (!u || typeof u !== "object") return out;
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(function (k) { if (typeof u[k] === "string" && u[k]) out[k] = u[k].slice(0, 64); });
    return out;
  }
  function requestBody(email, utm) { return { email: String(email == null ? "" : email).trim(), source: SOURCE, utm: cleanUtm(utm) }; }
  // Maps the HTTP status of the reply (or "network" / "offline") to what the learner sees and what analytics records.
  function outcome(status) {
    if (status === "offline") return { ok: false, kind: "offline", message: MSG.offline, result: null, lead: false };
    if (status === "network") return { ok: false, kind: "network", message: MSG.network, result: "error", lead: false };
    var s = Number(status);
    if (s === 201) return { ok: true, kind: "created", message: MSG.created, result: "ok", lead: true };
    if (s >= 200 && s < 300) return { ok: true, kind: "exists", message: MSG.exists, result: "ok", lead: false };
    if (s === 429) return { ok: false, kind: "rate", message: MSG.rate, result: "error", lead: false };
    if (s === 400 || s === 422) return { ok: false, kind: "invalid", message: MSG.invalid, result: "error", lead: false };
    return { ok: false, kind: "failed", message: MSG.failed, result: "error", lead: false };
  }

  var pure = { ENDPOINT: ENDPOINT, SOURCE: SOURCE, DISCLOSURE: DISCLOSURE, MSG: MSG, validEmail: validEmail, requestBody: requestBody, outcome: outcome };
  if (typeof module !== "undefined" && module && module.exports) module.exports = pure;
  if (!root || !root.document) return;

  var T = (root.TBQ = root.TBQ || {}), ui = T.ui;
  if (!ui || T.signup) return;
  var h = ui.el, uid = 0;

  function prefs() { try { var v = JSON.parse(root.localStorage.getItem(UI_KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
  function savePrefs(patch) { try { var p = prefs(); Object.keys(patch).forEach(function (k) { p[k] = patch[k]; }); root.localStorage.setItem(UI_KEY, JSON.stringify(p)); } catch (e) {} }
  // the app's polite live region (#tbq-status, owned by app.js)
  function announce(text) { var st = root.document.getElementById("tbq-status"); if (!st) return; st.textContent = ""; setTimeout(function () { st.textContent = text; }, 60); }
  function track(name, params) { try { if (typeof T.track === "function") T.track(name, params); } catch (e) {} }

  var TEXT = "Sign up free to be first when sync across devices opens, and to hear about new TebScribe products and features for IMGs.";
  var NOTE = "Your email address goes to TebScribe's mailing list, separately from your practice progress, which stays on this device.";

  /* the form: label, email field, Subscribe, a live status line. o.onDone(outcome) after a 2xx. */
  function form(placement, o) {
    o = o || {};
    var id = "tbqs-" + (++uid), busy = false;
    var input = h("input.tbq-input.tbqs-email#" + id + "-email", { type: "email", name: "email", autocomplete: "email", inputmode: "email", required: true, spellcheck: "false", autocapitalize: "off", "aria-describedby": id + "-note " + id + "-msg" });
    var go = h("button.tbq-btn.tbq-btn--primary", { type: "submit" }, o.submitLabel || "Subscribe");
    var msg = h("p.tbq-small.tbqs-msg#" + id + "-msg", { role: "status", "aria-live": "polite", tabindex: "-1" });
    function say(text, kind) { msg.textContent = text; msg.className = "tbq-small tbqs-msg" + (kind ? " tbqs-msg--" + kind : ""); }
    var f = h("form.tbqs-form", { novalidate: true, "data-placement": placement },
      h("label.tbq-label", { for: id + "-email" }, "Email address"),
      h("div.tbqs-row", null, input, go),
      h("p.tbq-small.tbq-muted#" + id + "-note", null, DISCLOSURE),
      h("p.tbq-small.tbq-muted", null, o.note || NOTE),
      msg);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      if (busy) return;
      var email = input.value.trim();
      if (!validEmail(email)) { input.setAttribute("aria-invalid", "true"); say(MSG.empty, "bad"); input.focus(); return; }
      input.removeAttribute("aria-invalid");
      if (root.navigator && root.navigator.onLine === false) { say(MSG.offline, "bad"); return; }
      busy = true; go.disabled = true; say(MSG.sending);
      var finish = function (status) {
        var r = outcome(status);
        busy = false; go.disabled = false;
        say(r.message, r.ok ? "ok" : "bad");
        if (r.result) track("practice_signup", { placement: placement, result: r.result });
        if (r.lead) { track("generate_lead", { form: "practice_app" }); track("sign_up", { method: "practice_app" }); }
        if (r.ok) {
          savePrefs({ signupDone: true });
          input.value = "";
          if (typeof o.onDone === "function") { try { o.onDone(r); } catch (err) {} }
        } else if (r.kind === "invalid") { input.setAttribute("aria-invalid", "true"); input.focus(); }
      };
      var body = JSON.stringify(requestBody(email, root.tbUtm));
      try {
        root.fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: body, credentials: "omit", cache: "no-store" })
          .then(function (res) { finish(res.status); }, function () { finish(root.navigator && root.navigator.onLine === false ? "offline" : "network"); });
      } catch (err) { finish("network"); }
    });
    f.focusField = function () { try { input.focus(); } catch (e) {} };
    return f;
  }

  /* a finished test on this device (store session list) */
  function hasFinished() {
    try { return T.store.listSessions().some(function (x) { return x && x.status === "finished"; }); } catch (e) { return false; }
  }

  /* Home: a compact card, only after the first finished test. Hidden for good once the learner subscribes or chooses "Not now". */
  function homeCard() {
    var pr = prefs();
    if (pr.signupDone || pr.signupHome === "dismissed" || !hasFinished()) return null;
    var id = "tbqs-h" + (++uid), c;
    var later = h("button.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { type: "button" }, "Not now");
    later.addEventListener("click", function () {
      savePrefs({ signupHome: "dismissed" });
      var next = c.nextElementSibling || c.previousElementSibling || c.parentNode;
      c.remove();
      announce("Hidden. You can still sign up for updates in Settings.");
      try { if (next) { if (!next.hasAttribute("tabindex") && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(next.tagName)) next.setAttribute("tabindex", "-1"); next.focus(); } } catch (e) {}
    });
    var f = form("home", { onDone: function () { later.remove(); } });
    c = h("section.tbq-card.tbq-card--flat.tbq-stack.tbqs-card", { "aria-labelledby": id, "data-tbqs": "home" },
      h("h2.tbq-card__title#" + id, null, "Get updates by email"),
      h("p", null, TEXT),
      f,
      h("div.tbq-row.tbq-row--end", null, later));
    return c;
  }

  /* Settings > Your data: one line and a button that reveals the form in place. */
  function settingsBlock() {
    var id = "tbqs-s" + (++uid), box = h("div.tbqs-reveal#" + id, { hidden: true });
    var openBtn = h("button.tbq-btn.tbq-btn--secondary", { type: "button", "aria-expanded": "false", "aria-controls": id }, "Sign up free");
    openBtn.addEventListener("click", function () {
      var open = box.hidden;
      if (open && !box.firstChild) box.appendChild(form("settings"));
      box.hidden = !open;
      openBtn.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) box.firstChild.focusField();
    });
    return h("div.tbq-stack.tbq-stack--sm.tbqs-settings", { "data-tbqs": "settings" },
      h("p", null, h("strong", null, "Save your progress (optional). "), TEXT + (prefs().signupDone ? " You signed up from this device." : "")),
      h("div.tbq-row", null, openBtn), box);
  }

  /* Results: the Academy card. At most once per finished test; "Hide these suggestions" hides it for good. */
  function academyCard(sid) {
    var pr = prefs();
    if (pr.academyHide || !sid) return null;
    var seen = Array.isArray(pr.academySeen) ? pr.academySeen.filter(function (x) { return typeof x === "string"; }) : [];
    if (seen.indexOf(sid) > -1) return null;
    seen.push(sid);
    savePrefs({ academySeen: seen.slice(-50) });
    var id = "tbqs-a" + (++uid), c, box = h("div.tbqs-reveal#" + id + "-form", { hidden: true });
    var spots = h("a.tbq-btn.tbq-btn--secondary", { href: SPOTS }, "Join the early-access list");
    spots.addEventListener("click", function () { track("practice_academy_click", { link: "spots", placement: "results" }); });
    var mail = null;
    var hide = h("button.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { type: "button" }, "Hide these suggestions");
    hide.addEventListener("click", function () {
      savePrefs({ academyHide: true });
      var next = c.nextElementSibling || c.previousElementSibling;
      c.remove();
      announce("Suggestions hidden.");
      try { if (next) { if (!next.hasAttribute("tabindex") && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(next.tagName)) next.setAttribute("tabindex", "-1"); next.focus(); } } catch (e) {}
    });
    c = h("section.tbq-card.tbq-card--flat.tbq-stack.tbqs-card.tbqs-academy", { "aria-labelledby": id, "data-tbqs": "academy" },
      pr.signupDone ? null : h("div.tbq-stack--sm.tbqs-keep", null,
        h("h2.tbq-card__title", null, "Keep this score, even if you change phones"),
        h("p", null, "Your results are saved only on this device. Sign up free and be first to sync them to every phone and computer. No ads. We never sell your data."),
        h("div.tbq-row", null, h("a.tbq-btn.tbq-btn--primary", { href: "#/save" }, "Save my results free"))),
      h("h2.tbq-card__title#" + id, null, "Next: the skills the exam does not test"),
      h("p", null, "tebIQ Academy for IMGs is not open yet. In it you will practice taking a patient history and writing U.S.-style clinical notes on simulated cases, with teaching feedback. Joining the early-access list is free."),
      h("p.tbq-small", null, "Preparing for residency interviews? That is a separate service: a ", h("a", { href: "/IMG/interview/" }, "live mock interview with Dr. C"), "."),
      h("div.tbq-row", null, spots, mail),
      box,
      h("div.tbq-row.tbq-row--end", null, hide));
    return c;
  }

  /* Home: "Getting close to residency?" next-step links (interview practice, note-writing early access, tebIQ).
   * Each click sends practice_academy_click { link, placement } (no personal data). */
  function nextCard(placement) {
    var id = "tbqs-n" + (++uid);
    function go(text, href, link, sub) {
      var a = h("a", { href: href }, text);
      a.addEventListener("click", function () { track("practice_academy_click", { link: link, placement: placement || "home" }); });
      return h("li", null, h("strong", null, a), h("br"), h("span.tbq-small.tbq-muted", null, sub));
    }
    return h("section.tbq-card.tbq-card--flat.tbq-stack--sm.tbqs-next", { "aria-labelledby": id, "data-tbqs": "next" },
      h("h2.tbq-card__title#" + id, null, "Getting close to residency?"),
      h("ul.tbq-stack--sm", { style: { listStyle: "none", padding: "0", margin: "0" } },
        go("Getting ready for interviews?", "/IMG/interview/", "interview", "Live 20-minute mock residency interview with Dr. C. Rated, recorded and analyzed. $149."),
        go("Getting ready for residency?", SPOTS, "spots", "Practice writing clinical notes the way U.S. programs expect. tebIQ Academy early access, free."),
        go("See how U.S. notes are built", "/apps/tebiq.html", "tebiq", "tebIQ, the AI medical scribe Dr. C built for his emergency shifts.")));
  }

  T.signup = { form: form, nextCard: nextCard, homeCard: homeCard, settingsBlock: settingsBlock, academyCard: academyCard,
    ENDPOINT: ENDPOINT, DISCLOSURE: DISCLOSURE, validEmail: validEmail, requestBody: requestBody, outcome: outcome, MSG: MSG };
})(typeof window !== "undefined" ? window : null);
