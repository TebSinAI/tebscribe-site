/* app.js — shell for /mcat/ (MCAT Practice by TebScribe): hash router, theme, service worker, boot.
 * Classic deferred script. Load order: store.js, analytics.js, ui.js, report.js, ptable.js, app.js, exam.js, views.js,
 * cars.js, learn.js.
 *
 * Views register themselves:  TBM.views[name] = { title, home?: true, render(root, params, ctx) -> cleanup | Promise }
 *   params { name, args[], query{}, path }   e.g. #/review/s1/q/3?f=incorrect -> { name: "review", args: ["s1","q","3"], query: {f: "incorrect"} }
 *   ctx { go(path, {replace}), isCurrent(), loading(root, text), error(root, err) }
 * Routes: #/ (home) #/exam #/section #/custom #/retest #/cars #/cars-method #/learn #/progress #/about #/test/<id>
 *   #/review/<id> (score report) #/review/<id>/q/<n>?f=all|incorrect|flagged|p:<pid> (question review)
 * Each render dispatches window "tbm:route" (detail = params); analytics.js turns it into mcat_view (consent-gated).
 */
(function (root) {
  "use strict";
  var T = root.TBM = root.TBM || {}, doc = root.document;
  T.views = T.views || {};
  var ui = T.ui, h = ui.h;
  var viewEl, heroEl, moreEl, cleanup = null, current = null, renderSeq = 0, homeTitle = doc.title, lastRoute = "#/";
  // Only "#/..." (or no hash) is a route. Any other hash ("#tbm-main" from the skip link) points at an element.
  function isRoute(hash) { return !hash || hash === "#" || hash.indexOf("#/") === 0; }

  function parse(hash) {
    var raw = String(hash || "").replace(/^#\/?/, "");
    var qi = raw.indexOf("?"), path = qi > -1 ? raw.slice(0, qi) : raw, qs = qi > -1 ? raw.slice(qi + 1) : "";
    var parts = path.split("/").filter(Boolean).map(function (x) { try { return decodeURIComponent(x); } catch (e) { return x; } });
    var query = {};
    qs.split("&").forEach(function (kv) { if (!kv) return; var i = kv.indexOf("="); var k = i > -1 ? kv.slice(0, i) : kv; var v = i > -1 ? kv.slice(i + 1) : ""; try { query[decodeURIComponent(k)] = decodeURIComponent(v); } catch (e) {} });
    return { name: parts[0] || "home", args: parts.slice(1), query: query, path: "/" + raw };
  }
  function go(path, o) {
    path = String(path || "/").replace(/^#?\/?/, "#/");
    if (o && o.replace) { try { history.replaceState(null, "", path); } catch (e) { location.replace(path); return; } render(); return; }
    if (location.hash === path) render(); else location.hash = path;
  }
  T.go = go;
  T.route = function () { return current; };

  function loading(r, text) { ui.clear(r); r.appendChild(h("div.tbm-loading", { role: "status" }, h("span.tbm-spin", { "aria-hidden": "true" }), text || "Loading questions…")); }
  function error(r, err) {
    ui.clear(r);
    r.appendChild(h("div.tbm-card.tbm-card--error", null, h("h1.tbm-h1", { tabindex: "-1" }, "Something went wrong"),
      h("p", null, "The questions could not be loaded. Check your connection and try again. If you are offline, open the app once while online so it can store the questions on this device."),
      h("p.tbm-small", null, String(err && err.message || err || "")),
      h("div.tbm-row", null,
        h("button.tbm-btn.tbm-btn--primary", { type: "button", onclick: function () { render(); } }, "Try again"),
        h("button.tbm-btn.tbm-btn--danger", { type: "button", onclick: function () {
          ui.confirm("Reset all progress?", "If saved progress is damaged (for example after importing a bad backup), resetting fixes this page. It deletes every test, answer, flag, card and streak saved by MCAT Practice in this browser.", "Reset everything", { danger: true })
            .then(function (y) { if (y) { T.store.resetAll(); ui.toast("Progress reset."); go("/"); } });
        } }, "Reset saved progress"))));
  }

  function render() {
    if (!isRoute(location.hash)) {
      // e.g. the skip link: move focus to that element and put the route back in the address bar
      var target = doc.getElementById(location.hash.slice(1));
      try { history.replaceState(null, "", lastRoute); } catch (e) {}
      if (target) { if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1"); try { target.focus(); } catch (e) {} }
      if (current) return;
    }
    lastRoute = isRoute(location.hash) && location.hash ? location.hash : "#/";
    var params = parse(isRoute(location.hash) ? location.hash : "");
    var view = T.views[params.name] || T.views.notfound;
    if (cleanup) { try { cleanup(); } catch (e) {} cleanup = null; }
    current = params;
    var seq = ++renderSeq;
    var isHome = params.name === "home" && T.views.home;
    if (heroEl) heroEl.hidden = !isHome;
    if (moreEl) moreEl.hidden = !isHome;
    doc.documentElement.dataset.view = params.name;
    Array.prototype.forEach.call(doc.querySelectorAll(".tbm-nav a, .tbm-tabs a"), function (a) {
      var n = (a.getAttribute("href") || "").replace(/^#\/?/, "") || "home";
      if (n === params.name || (n === "cars" && params.name === "cars-method")) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    ui.clear(viewEl);
    var box = h("div.tbm-view__body");
    viewEl.appendChild(box);
    var title = view && (typeof view.title === "function" ? view.title(params) : view.title);
    doc.title = isHome ? homeTitle : (title ? title + " · " : "") + "MCAT Practice | TebScribe";
    try { root.dispatchEvent(new CustomEvent("tbm:route", { detail: params })); } catch (e) {}
    var ctx = { go: go, isCurrent: function () { return seq === renderSeq; }, loading: loading, error: error, params: params };
    if (!view) { box.appendChild(h("p", null, "Page not found. ", h("a", { href: "#/" }, "Go home"))); return; }
    var out;
    try { out = view.render(box, params, ctx); } catch (e) { error(box, e); return; }
    Promise.resolve(out).then(function (c) {
      if (typeof c === "function") { if (seq === renderSeq) cleanup = c; else try { c(); } catch (e) {} }
      if (seq !== renderSeq) return;
      if (!view.noFocus) {
        var f = box.querySelector("[data-focus]") || box.querySelector("h1");
        if (f && params.name !== "home") { if (!f.hasAttribute("tabindex")) f.setAttribute("tabindex", "-1"); try { f.focus({ preventScroll: false }); } catch (e) {} }
        if (params.name !== "home" && !view.keepScroll) try { root.scrollTo(0, 0); } catch (e) {}
      }
    }, function (e) { if (seq === renderSeq) error(box, e); });
  }

  /* ---------- theme ---------- */
  function applyTheme(theme) {
    if (theme === "light" || theme === "dark") doc.documentElement.setAttribute("data-theme", theme);
    else doc.documentElement.removeAttribute("data-theme");
    var b = doc.getElementById("tbm-theme");
    if (b) { b.textContent = theme === "light" ? "Theme: light" : theme === "dark" ? "Theme: dark" : "Theme: auto"; b.setAttribute("aria-label", "Color theme: " + (theme || "auto") + ". Change theme."); }
  }
  T.applyTheme = applyTheme;

  /* ---------- service worker (offline) ---------- */
  function registerSW() {
    if (!("serviceWorker" in navigator)) return;
    var host = location.hostname;
    if (location.protocol !== "https:" && host !== "localhost" && host !== "127.0.0.1") return;
    var hadController = !!navigator.serviceWorker.controller, reloading = false;
    function cacheData(worker) {
      try {
        T.store.loadManifest().then(function () {
          var urls = T.store.allFiles().map(function (u) { return new URL(u, location.href).href; });
          urls.push(new URL("data/manifest.json", location.href).href);
          worker.postMessage({ type: "CACHE_DATA", urls: urls });
        }).catch(function () {});
      } catch (e) {}
    }
    function offer(reg) {
      ui.toast("An update is available.", { timeout: 0, action: { label: "Reload", onClick: function () {
        reloading = true;
        try { if (reg.waiting) { reg.waiting.postMessage({ type: "SKIP_WAITING" }); return; } } catch (e) {}
        location.reload();
      } } });
    }
    navigator.serviceWorker.addEventListener("controllerchange", function () { if (reloading) location.reload(); });
    navigator.serviceWorker.register("sw.js", { scope: "./" }).then(function (reg) {
      if (reg.waiting && hadController) offer(reg);
      reg.addEventListener("updatefound", function () {
        var w = reg.installing; if (!w) return;
        w.addEventListener("statechange", function () {
          if (w.state === "installed" && hadController) offer(reg);
          if (w.state === "activated" && !hadController) cacheData(w);
        });
      });
      // the question files load lazily; once the page is idle, the worker stores them all for offline use
      var later = root.requestIdleCallback || function (f) { setTimeout(f, 4000); };
      later(function () { navigator.serviceWorker.ready.then(function (r) { if (r.active) cacheData(r.active); }); });
    }).catch(function () {});
  }

  function boot() {
    viewEl = doc.getElementById("tbm-view");
    heroEl = doc.getElementById("tbm-hero");
    moreEl = doc.getElementById("tbm-more");
    if (!viewEl) return;
    applyTheme(T.store.settings().theme);
    var tb = doc.getElementById("tbm-theme");
    if (tb) tb.addEventListener("click", function () {
      var order = ["auto", "dark", "light"], cur = T.store.settings().theme || "auto";
      var nx = order[(order.indexOf(cur) + 1) % order.length];
      T.store.saveSettings({ theme: nx }); applyTheme(nx); ui.announce("Theme: " + nx);
    });
    doc.documentElement.classList.add("tbm-js");
    // Skip link: focus the app without touching the route
    var skip = doc.querySelector(".tbm-skip");
    if (skip) skip.addEventListener("click", function (e) {
      var m = doc.getElementById("tbm-main"); if (!m) return;
      e.preventDefault();
      try { m.focus({ preventScroll: true }); m.scrollIntoView(); } catch (x) {}
    });
    root.addEventListener("hashchange", render);
    render();
    registerSW();
  }
  // Boot after every deferred script (views register themselves) has run.
  var booted = false;
  function once() { if (booted) return; booted = true; boot(); }
  if (doc.readyState === "complete") setTimeout(once, 0);
  else { doc.addEventListener("DOMContentLoaded", once); root.addEventListener("load", once); }
})(window);
