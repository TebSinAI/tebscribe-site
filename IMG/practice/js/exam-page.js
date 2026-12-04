/* exam-page.js — small helper for the static exam pages (step-1/, step-2-ck/, step-3/). No dependencies.
 * Loaded in <head> without defer so the saved theme applies before first paint. The pages are complete without it.
 *   - follows the theme and text size saved by the practice app in this browser (localStorage "tbq.v1.settings")
 *   - fills in live question counts from ../data/manifest.json:
 *       [data-tbe-count]             "134 questions in 5 sets right now."  (for <main data-step="...">)
 *       [data-tbe-file="<file>"]     the question count of that one file
 *       [data-tbe-sets]              a list of the question sets for this exam
 *   - registers the practice app's service worker, so the page and the app also open offline later
 *   - sends one anonymous practice_view { view: "exam_page", step } to Google Analytics, only if the visitor accepted
 *     analytics on the cookie banner (localStorage "tb_consent") and Do Not Track / Global Privacy Control are off.
 *     Same rules as ../js/analytics.js (docs/usmle-practice/analytics.md).
 */
(function () {
  "use strict";
  var doc = document, html = doc.documentElement;
  try {
    var st = JSON.parse(localStorage.getItem("tbq.v1.settings") || "{}") || {};
    if (st.theme === "light" || st.theme === "dark") html.setAttribute("data-theme", st.theme);
    if (typeof st.fontScale === "number" && st.fontScale >= 0.9 && st.fontScale <= 1.5) html.style.setProperty("--tbq-font-scale", String(st.fontScale));
  } catch (e) {}

  function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }
  function fill(m) {
    var main = doc.querySelector("main[data-step]"), step = main && main.getAttribute("data-step");
    var files = (m && Array.isArray(m.files) ? m.files : []).filter(function (f) { return f && typeof f.file === "string" && typeof f.count === "number"; });
    var mine = files.filter(function (f) { return f.step === step; });
    var total = mine.reduce(function (a, f) { return a + f.count; }, 0);
    var name = (main && main.getAttribute("data-label")) || "this exam";
    Array.prototype.forEach.call(doc.querySelectorAll("[data-tbe-count]"), function (el) {
      el.textContent = total ? plural(total, "question") + " in " + plural(mine.length, "set") + " right now. More are added over time."
        : "No " + name + " questions are published yet. They are being added. The links above open the app, which will tell you the same.";
    });
    Array.prototype.forEach.call(doc.querySelectorAll("[data-tbe-file]"), function (el) {
      var f = files.filter(function (x) { return x.file === el.getAttribute("data-tbe-file"); })[0];
      if (f) el.textContent = plural(f.count, "question");
    });
    Array.prototype.forEach.call(doc.querySelectorAll("[data-tbe-sets]"), function (el) {
      if (!mine.length) return;
      var ul = doc.createElement("ul");
      mine.forEach(function (f) { var li = doc.createElement("li"); li.textContent = String(f.title || f.file) + " (" + plural(f.count, "question") + ")"; ul.appendChild(li); });
      el.textContent = "";
      var lead = doc.createElement("p"); lead.textContent = "Question sets for " + name + " today:";
      el.appendChild(lead); el.appendChild(ul);
    });
  }
  function trackView() {
    try {
      var nav = navigator, dnt = nav.doNotTrack || window.doNotTrack || nav.msDoNotTrack;
      if (nav.globalPrivacyControl === true || dnt === "1" || dnt === "yes" || typeof window.gtag !== "function") return;
      var c = JSON.parse(localStorage.getItem("tb_consent"));
      if (!c || c.analytics !== true) return;
      var main = doc.querySelector("main[data-step]"), step = main && main.getAttribute("data-step"), p = { view: "exam_page", page_location: location.origin + location.pathname };
      if (step && /^[a-z0-9-]{1,20}$/.test(step)) p.step = step;
      window.gtag("event", "practice_view", p);
    } catch (e) {}
  }
  function start() {
    trackView();
    var base = new URL("../", location.href);
    try {
      fetch(new URL("data/manifest.json", base).href).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(fill).catch(function () { /* the static text stays */ });
    } catch (e) {}
    try {
      var host = location.hostname;
      if ("serviceWorker" in navigator && (location.protocol === "https:" || host === "localhost" || host === "127.0.0.1" || host === "[::1]")) {
        var reg = navigator.serviceWorker.register(new URL("sw.js", base).href, { scope: base.pathname });
        if (reg && typeof reg.catch === "function") reg.catch(function () {});
      }
    } catch (e) {}
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start); else start();
})();
