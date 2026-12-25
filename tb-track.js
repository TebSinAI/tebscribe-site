/* tb-track.js — site-wide interaction events for tebscribe.com (v1), sent to the site's Google Analytics 4
 * property (loaded by /tb-consent.js) ONLY while the visitor has accepted analytics on the cookie banner.
 * Owner's guide (every event, what to register in GA, the reports): docs/analytics-events.md
 *
 * Include (self-hosted, one line per page, BEFORE tb-consent.js so the page's content group is known):
 *   <script defer src="/tb-track.js?v=1"></script>
 * NOT on /IMG/practice/index.html or /surgery/index.html: the practice apps have their own allowlisted events
 * (IMG/practice/js/analytics.js, surgery/js/analytics.js)
 * and its page states exactly what it sends. NEVER on tebchart.com's static pages (script-free by ruling).
 *
 * RULES
 * - An event is sent only if, at that moment: localStorage "tb_consent" parses to { analytics: true }, Global
 *   Privacy Control is off, Do Not Track is off and window.gtag exists. Nothing is queued before consent.
 * - No typed text ever leaves. Form events are left to GA's Enhanced measurement (form interactions). Link text is the page's own static text,
 *   cut to 60 characters, with anything that looks like an email address replaced. Link URLs are sent as
 *   origin + path (no query string); mailto: and tel: links are sent as "mailto" / "tel" only.
 * - Every handler is wrapped; tracking can never throw into the page.
 *
 * EVENTS (names shared with tebiq.com where it sends the same thing)
 *   link_click       { link_text, link_url, link_domain, outbound, link_section }   every link click
 *   signup_click     { cta_location, link_url }         a CTA to tebIQ sign-up (v2.tebiq.com/?signup=1, tebiq.com/get-started)
 *   button_click     { button_text, link_section }                                 every <button> click
 *   product_click    { product, link_section, outbound }      a link to a product page, product site or store
 *   app_store_click  { product, store, link_section }         apps.apple.com / play.google.com
 *   app_install_click{ link_section }                         "Get the free USMLE app" (…/IMG/practice/#/install)
 *   contact_click    { method, link_section }                 mailto: / tel:
 *   scroll_depth     { percent }                              25 / 50 / 75 / 90, once each per page
 *   page_exit        { engaged_seconds, max_scroll }          once, when the page is hidden or left
 * Every event also carries content_group (the part of the site, see group()) and page_location (origin + path).
 * On the 3D pages (/, /3d/, /bellody/) link_click, scroll_depth and page_exit come from the page's own bundle.
 * "click" itself is left to GA's Enhanced measurement (outbound clicks), so nothing is counted twice.
 * Sections: the nearest [data-track-section], else nav / footer, else the nearest section id, else "content".
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else { root.TBTrack = api; try { api.start(root); } catch (e) {} }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var MARKS = [25, 50, 75, 90];
  var EMAIL = /[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/g;

  /* ---------- pure helpers (exported for tests) ---------- */
  function clean(s, max) {
    s = String(s == null ? "" : s).replace(EMAIL, "[email]").replace(/\s+/g, " ").trim();
    return s.length > max ? s.slice(0, max) : s;
  }
  /* the part of the site a path belongs to: GA's built-in "Content group" */
  function group(path) {
    var p = String(path || "/").toLowerCase();
    if (p === "/" || p === "/index.html" || p === "/classic.html" || p.indexOf("/3d/") === 0) return "home";
    if (p.indexOf("/img/practice") === 0) return "usmle_practice";
    if (p === "/surgery" || p.indexOf("/surgery/") === 0) return "absite_practice";
    var ep = p.match(/^\/(pance|panre|aanp-fnp|ancc-fnp|im-ite|abim|nclex-rn|nclex-pn|cen|cmsrn)(\/|$)/);
    if (ep) return ep[1].replace(/-/g, "") + "_practice";
    if (p.indexOf("/exams") === 0) return "exam_prep";
    if (p.indexOf("/img/interview") === 0) return "img_interview";
    if (p.indexOf("/img/") === 0 || p === "/img") return "img";
    if (p.indexOf("/apps/tebdictate") === 0 || p.indexOf("/free-dictation") === 0) return "tebdictate";
    if (p.indexOf("/apps/tebchart") === 0) return "tebchart";
    if (p.indexOf("/apps/tebiq") === 0) return "tebiq";
    var m = /^\/apps\/(teb[a-z]+)/.exec(p);
    if (m) return m[1];
    if (p.indexOf("/tebcapture") === 0) return "tebcapture";
    if (p.indexOf("/apps") === 0 || p.indexOf("/products.html") === 0) return "apps";
    if (p.indexOf("/free-medical-tools") === 0) return "tools";
    if (p.indexOf("/bellody") === 0) return "bellody";
    if (p.indexOf("/products-by-dr-c") === 0) return "dr_c";
    return "other";
  }
  /* which product a link leads to, or "" */
  function product(host, path, here) {
    host = String(host || "").toLowerCase().replace(/^www\./, ""); path = String(path || "").toLowerCase();
    if (host === "tebiq.com" || /(^|\.)tebiq\.com$/.test(host)) return "tebiq";
    if (/(^|\.)tebchart\.com$/.test(host)) return "tebchart";
    if (/(^|\.)tebdictate\.com$/.test(host)) return "tebdictate";
    if (host === "apps.apple.com" || host === "play.google.com") {
      var m = /(tebiq|tebchart|tebdictate|bellody|tebcapture|tebintake|tebrounds)/.exec(path);
      return m ? m[1] : (here && here !== "home" && here !== "apps" && here !== "other" ? here : "app");
    }
    if (host && host !== "tebscribe.com") return "";
    var g = group(path);
    return /^(teb[a-z]+|bellody|usmle_practice|absite_practice|img_interview)$/.test(g) && g !== here ? g : "";
  }
  /* what may be sent about a link's address */
  function linkInfo(href, loc) {
    var out = { url: "", domain: "", outbound: false, kind: "link", path: "", hash: "", signup: false };
    href = String(href || "");
    if (/^mailto:/i.test(href)) { out.url = "mailto"; out.kind = "email"; return out; }
    if (/^tel:/i.test(href)) { out.url = "tel"; out.kind = "phone"; return out; }
    var u;
    try { u = new URL(href, loc.href); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    out.domain = u.hostname.toLowerCase().replace(/^www\./, "");
    out.outbound = out.domain !== String(loc.hostname || "").toLowerCase().replace(/^www\./, "");
    out.path = u.pathname;
    /* keep a short, word-like #anchor (page sections, app routes such as #/install); drop anything else */
    out.hash = /^#\/?[A-Za-z][A-Za-z_\-\/]{0,40}$/.test(u.hash) ? u.hash : "";
    /* a tebIQ sign-up CTA: v2.tebiq.com/?signup=1 (any path), or tebiq.com/get-started */
    out.signup = (out.domain === "v2.tebiq.com" && u.searchParams.get("signup") === "1") ||
      (out.domain === "tebiq.com" && /^\/get-started\/?$/.test(u.pathname));
    out.url = clean(u.origin + u.pathname + out.hash, 100);
    return out;
  }
  function consentGranted(win) {
    try {
      var n = win.navigator || {};
      if (n.globalPrivacyControl === true || n.doNotTrack === "1" || win.doNotTrack === "1") return false;
      var c = JSON.parse(win.localStorage.getItem("tb_consent"));
      return !!c && typeof c === "object" && c.analytics === true;
    } catch (e) { return false; }
  }

  /* ---------- wiring ---------- */
  function closest(el, sel) { return el && el.closest ? el.closest(sel) : null; }
  function section(el) {
    var s = closest(el, "[data-track-section]");
    if (s) return clean(s.getAttribute("data-track-section"), 40) || "content";
    if (closest(el, "nav, header, [role=navigation], .tbn, #tbn")) return "nav";
    if (closest(el, "footer, [role=contentinfo]")) return "footer";
    var sec = closest(el, "section[id], article[id], aside[id], main [id]");
    var id = sec && sec.id ? clean(sec.id, 40) : "";
    return /^[A-Za-z][A-Za-z0-9_\-]*$/.test(id) ? id : "content";
  }
  function start(win) {
    var doc = win && win.document;
    if (!doc || !doc.addEventListener || win.__tbTrack) return null;
    win.__tbTrack = true;
    var here = group(win.location.pathname), sent = {}, maxScroll = 0, exited = false;
    var visibleAt = doc.visibilityState === "hidden" ? 0 : Date.now(), engaged = 0;

    /* The 3D pages (/, /3d/, /bellody/) already send click, scroll_depth and page_exit from their own bundle
       (window.tqTrack). There this file adds only the named events, so nothing is counted twice. */
    var BASE = { link_click: 1, scroll_depth: 1, page_exit: 1 };
    function send(name, params, beacon) {
      try {
        if (BASE[name] && typeof win.tqTrack === "function") return false;
        if (!consentGranted(win) || typeof win.gtag !== "function") return false;
        var p = { content_group: here, page_location: win.location.origin + win.location.pathname };
        for (var k in params) if (Object.prototype.hasOwnProperty.call(params, k) && params[k] !== "" && params[k] != null) p[k] = params[k];
        if (beacon) p.transport_type = "beacon";
        win.gtag("event", name, p);
        return true;
      } catch (e) { return false; }
    }

    doc.addEventListener("click", function (ev) {
      try {
        var t = ev.target, a = closest(t, "a[href]"), b = a ? null : closest(t, "button, [role=button]");
        if (a) {
          var info = linkInfo(a.getAttribute("href"), win.location);
          if (!info) return;
          var sec = section(a), text = clean(a.getAttribute("aria-label") || a.textContent, 60);
          send("link_click", { link_text: text, link_url: info.url, link_domain: info.domain, outbound: info.outbound, link_section: sec }, true);
          if (info.signup) send("signup_click", { cta_location: sec, link_url: info.url }, true);
          if (info.kind !== "link") { send("contact_click", { method: info.kind, link_section: sec }, true); return; }
          var prod = clean(a.getAttribute("data-product") || "", 30) || product(info.domain, info.path, here);
          if (info.domain === "apps.apple.com" || info.domain === "play.google.com")
            send("app_store_click", { product: prod, store: info.domain === "apps.apple.com" ? "apple" : "google", link_section: sec }, true);
          if (/\/img\/practice\/?$/i.test(info.path) && info.hash === "#/install") send("app_install_click", { link_section: sec }, true);
          if (prod) send("product_click", { product: prod, link_section: sec, outbound: info.outbound }, true);
        } else if (b && !closest(b, "#tb-consent")) {
          send("button_click", { button_text: clean(b.getAttribute("aria-label") || b.textContent, 60), link_section: section(b) });
        }
      } catch (e) {}
    }, true);

    function onScroll() {
      try {
        var el = doc.documentElement, full = Math.max(el.scrollHeight, doc.body ? doc.body.scrollHeight : 0) - win.innerHeight;
        var pct = full <= 0 ? 100 : Math.min(100, Math.round(((win.pageYOffset || el.scrollTop || 0) / full) * 100));
        if (pct > maxScroll) maxScroll = pct;
        for (var i = 0; i < MARKS.length; i++) if (pct >= MARKS[i] && !sent[MARKS[i]]) {
          /* a page that fits the window is "100% seen" without a scroll: count it only once the visitor scrolls */
          if (full <= 0) break;
          sent[MARKS[i]] = true; send("scroll_depth", { percent: MARKS[i] });
        }
      } catch (e) {}
    }
    var ticking = false;
    win.addEventListener("scroll", function () {
      if (ticking) return; ticking = true;
      (win.requestAnimationFrame || win.setTimeout)(function () { ticking = false; onScroll(); }, 100);
    }, { passive: true });

    function pause() { if (visibleAt) { engaged += Date.now() - visibleAt; visibleAt = 0; } }
    function exit() {
      pause();
      if (exited) return; exited = true;
      send("page_exit", { engaged_seconds: Math.min(3600, Math.round(engaged / 1000)), max_scroll: maxScroll }, true);
    }
    doc.addEventListener("visibilitychange", function () {
      if (doc.visibilityState === "hidden") exit(); else if (!visibleAt) visibleAt = Date.now();
    });
    win.addEventListener("pagehide", exit);
    return { send: send };
  }

  return { start: start, group: group, product: product, linkInfo: linkInfo, clean: clean, consentGranted: consentGranted, MARKS: MARKS };
});
