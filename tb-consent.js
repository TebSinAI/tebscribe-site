/* tb-consent.js — consent gate for Google Analytics on tebscribe.com (v1).
 *
 * Google Analytics (GA4) does NOT load until the visitor clicks Accept.
 * Global Privacy Control (navigator.globalPrivacyControl === true) is treated as
 * Decline: no banner, nothing loads, {analytics:false} is stored silently.
 * Choice lives in localStorage['tb_consent'] = {"analytics":bool,"decidedAt":ISO,"version":1}.
 * Consent Mode v2 defaults are pushed as 'denied' before anything else.
 *
 * Include (self-hosted, one line per page):
 *   <script defer src="/tb-track.js?v=1"></script>      (first: it names the page's content group)
 *   <script defer src="/tb-consent.js" data-ga="G-XXXXXXXXXX"></script>
 * Footer link that reopens the choice:
 *   <a href="#" data-tb-consent-open>Your Privacy Choices</a>
 *
 * NEVER include on tebchart.com's static pages (script-free by ruling).
 * The first-party tb-beacon.js is separate: no cookies, no storage, DNT/GPC aware. It runs on every
 * page whatever the choice here, and the banner text says so (it must stay true).
 *
 * Accessibility: the banner is inserted at the top of <body> (after a leading skip link), so keyboard
 * users reach it first; after a choice, focus returns to the link that opened it, or to <main>.
 * It is hidden while the practice app's exam simulation is open (html.tbs-on, set by IMG/practice/js/sim.js).
 */
(function () {
  "use strict";
  var script = document.currentScript;
  var GA = (script && script.dataset.ga) || "";
  var KEY = "tb_consent";

  // Strings live here so i18n can be added later (English only today).
  var T = {
    en: {
      label: "Cookie choice",
      text: "Google Analytics loads only if you accept. On every page we also run an anonymous visit counter that uses no cookies, collects no personal data and respects Do Not Track and Global Privacy Control.",
      accept: "Accept", decline: "Decline", policy: "Privacy policy"
    }
  };
  var PRIVACY_URL = "https://tebiq.com/privacy";

  function str() {
    var l = (window.J3D_LANG || document.documentElement.lang || "en").split("-")[0];
    return T[l] || T.en;
  }

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = window.gtag || gtag;
  gtag("consent", "default", {
    analytics_storage: "denied", ad_storage: "denied",
    ad_user_data: "denied", ad_personalization: "denied"
  });

  function hasGPC() { return navigator.globalPrivacyControl === true; }

  function read() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY));
      if (v && typeof v.analytics === "boolean") return v;
    } catch (e) {}
    return null;
  }
  function write(analytics) {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        analytics: analytics, decidedAt: new Date().toISOString(), version: 1
      }));
    } catch (e) {}
  }

  var loaded = false;
  function loadGA() {
    if (loaded || !GA) return;
    loaded = true;
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(GA);
    document.head.appendChild(s);
    gtag("js", new Date());
    gtag("consent", "update", { analytics_storage: "granted" });
    // page_location without the #fragment: app routes such as /IMG/practice/#/exam/<id> carry local ids.
    var loc = "";
    try { loc = location.href.split("#")[0]; } catch (e) {}
    var cfg = { anonymize_ip: true };
    if (loc) cfg.page_location = loc;
    // content_group = the part of the site (home, tebiq, tebdictate, tebchart, img, usmle_practice, ...): GA's
    // built-in "Content group" dimension, on page_view and every later event. /tb-track.js owns the mapping.
    try {
      cfg.content_group = window.TBTrack && window.TBTrack.group ? window.TBTrack.group(location.pathname)
        : /^\/IMG\/practice/i.test(location.pathname) ? "usmle_practice" : /^\/surgery(\/|$)/i.test(location.pathname) ? "absite_practice" : "other";
    } catch (e) {}
    // ?ga_debug=1 on any page: this visit shows in GA's Admin > DebugView (for checking events; nothing else changes)
    try { if (/[?&]ga_debug=1(&|$)/.test(location.search)) cfg.debug_mode = true; } catch (e) {}
    gtag("config", GA, cfg);
    aiReferral();
  }

  // One ai_referral event per page load when the visit came from an AI assistant, so GA can report AI-search traffic.
  // Sends only the matched source name (never a URL, query string or referrer path). Runs only after analytics consent.
  var AI_HOSTS = { "chatgpt.com": "chatgpt.com", "chat.openai.com": "chatgpt.com", "claude.ai": "claude.ai",
    "perplexity.ai": "perplexity", "gemini.google.com": "gemini", "copilot.microsoft.com": "copilot" };
  var AI_UTM = { "chatgpt.com": "chatgpt.com", "chatgpt": "chatgpt.com", "openai": "chatgpt.com", "claude": "claude.ai", "claude.ai": "claude.ai",
    "perplexity": "perplexity", "perplexity.ai": "perplexity", "gemini": "gemini", "copilot": "copilot" };
  function aiSource() {
    try {
      var h = new URL(document.referrer).hostname.toLowerCase().replace(/^www\./, "");
      if (AI_HOSTS[h]) return AI_HOSTS[h];
    } catch (e) {}
    try {
      var u = (new URLSearchParams(location.search).get("utm_source") || "").toLowerCase();
      if (AI_UTM[u]) return AI_UTM[u];
    } catch (e) {}
    return "";
  }
  function aiReferral() {
    var src = aiSource();
    if (src) gtag("event", "ai_referral", { ai_source: src });
  }

  var banner = null, opener = null;
  function close() { if (banner && banner.parentNode) banner.parentNode.removeChild(banner); banner = null; }

  // Put focus somewhere sensible after a choice: back on the link that opened the banner, otherwise
  // the start of the page's main content (never lost on <body>).
  function restoreFocus() {
    var to = opener && document.contains(opener) ? opener : document.querySelector("main, [role=main]");
    opener = null;
    if (!to) return;
    if (to.tagName === "MAIN" || to.getAttribute("role") === "main") {
      if (!to.hasAttribute("tabindex")) {
        to.setAttribute("tabindex", "-1");
        to.style.outline = "none"; // a ring around the whole page body would only confuse
        to.addEventListener("blur", function rm() { to.removeAttribute("tabindex"); to.style.outline = ""; to.removeEventListener("blur", rm); });
      }
    }
    try { to.focus({ preventScroll: true }); } catch (e) { to.focus(); }
  }

  function choose(yes) {
    var hadFocus = banner && banner.contains(document.activeElement);
    write(yes);
    close();
    if (hadFocus) restoreFocus(); else opener = null;
    if (yes && !hasGPC()) loadGA();
    if (!yes) gtag("consent", "update", { analytics_storage: "denied" });
  }

  function css() {
    var st = document.createElement("style");
    // Site tokens win (--bg-2/--fg on the dark hub pages, --panel/--ink on the
    // light/dark product pages); otherwise follow the OS colour scheme.
    st.textContent =
      "#tb-consent{--tbc-bg:var(--bg-2,var(--panel,#fff));--tbc-fg:var(--fg,var(--ink,#111));" +
      "position:fixed;left:16px;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:2147483000;" +
      "max-width:720px;margin:0 auto;display:flex;flex-wrap:wrap;gap:12px 16px;align-items:center;" +
      "padding:14px 16px;border-radius:14px;box-sizing:border-box;" +
      "background:var(--tbc-bg);color:var(--tbc-fg);border:1px solid var(--hair-strong,rgba(128,128,128,.45));" +
      "box-shadow:0 8px 30px rgba(0,0,0,.35);font:14px/1.45 var(--font,-apple-system,system-ui,sans-serif)}" +
      "@media (prefers-color-scheme:dark){#tb-consent{--tbc-bg:var(--bg-2,var(--panel,#16181F));--tbc-fg:var(--fg,var(--ink,#F5F6FA))}}" +
      "#tb-consent p{margin:0;flex:1 1 260px;color:inherit}" +
      // Same colour as the banner text (contrast well above 4.5:1 on either theme), underlined.
      "#tb-consent a{color:inherit;text-decoration:underline;text-underline-offset:2px;font-weight:600}" +
      "#tb-consent a:focus-visible{outline:2px solid var(--blue,#0A84FF);outline-offset:2px;border-radius:3px}" +
      "html.tbs-on #tb-consent{display:none}" +
      "#tb-consent .tbc-b{display:flex;gap:8px;flex:0 0 auto}" +
      "#tb-consent button{min-height:40px;min-width:92px;padding:0 16px;border-radius:999px;cursor:pointer;" +
      "font:600 14px/1 var(--font,system-ui,sans-serif);color:inherit;background:transparent;" +
      "border:1px solid var(--hair-strong,rgba(128,128,128,.6))}" +
      "#tb-consent button:focus-visible{outline:2px solid var(--blue,#0A84FF);outline-offset:2px}";
    return st;
  }

  function isSkip(el) {
    return el && el.tagName === "A" && /skip/i.test((el.className || "") + " " + (el.id || "")) &&
      (el.getAttribute("href") || "").charAt(0) === "#";
  }

  function show(from) {
    if (banner) return;
    opener = from && from.focus ? from : null;
    var t = str();
    banner = document.createElement("div");
    banner.id = "tb-consent";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-label", t.label);
    var p = document.createElement("p");
    p.appendChild(document.createTextNode(t.text + " "));
    var a = document.createElement("a");
    a.href = PRIVACY_URL; a.target = "_blank"; a.rel = "noopener"; a.textContent = t.policy;
    p.appendChild(a);
    var box = document.createElement("div");
    box.className = "tbc-b";
    var no = document.createElement("button");
    no.type = "button"; no.textContent = t.decline;
    no.addEventListener("click", function () { choose(false); });
    var yes = document.createElement("button");
    yes.type = "button"; yes.textContent = t.accept;
    yes.addEventListener("click", function () { choose(true); });
    box.appendChild(no); box.appendChild(yes);
    banner.appendChild(css());
    banner.appendChild(p); banner.appendChild(box);
    // Early in the tab order: first in <body>, after a leading skip link (fixed position, so it still
    // shows at the bottom of the screen).
    var ref = document.body.firstElementChild;
    while (ref && isSkip(ref)) ref = ref.nextElementSibling;
    document.body.insertBefore(banner, ref);
    // Phones: sit above the pinned "Get started" bar instead of covering it.
    var fab = document.querySelector(".j3d-fab");
    if (fab && getComputedStyle(fab).display !== "none") {
      var r = fab.getBoundingClientRect();
      if (r.height) banner.style.bottom = Math.round(window.innerHeight - r.top + 10) + "px";
    }
  }

  window.tbConsent = { open: show };

  function wire() {
    document.addEventListener("click", function (e) {
      var el = e.target && e.target.closest ? e.target.closest("[data-tb-consent-open]") : null;
      if (el) { e.preventDefault(); show(el); }
    });
    var c = read();
    if (hasGPC()) {
      if (!c || c.analytics) write(false);
      return;
    }
    if (!c) show();
    else if (c.analytics) loadGA();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
})();
