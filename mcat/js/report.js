/* report.js — "Report a problem with this question" for /mcat/ (TBM.report). No server: a mailto: link to
 * support@tebscribe.com with the question id prefilled. The body holds only the question id, its section and the app
 * version; the learner writes the rest in their own email app. Nothing is sent automatically.
 *   TBM.report.href(q) -> "mailto:..."     TBM.report.link(q, cls) -> <a> (fires mcat_report_open {section} on click)
 */
(function (root) {
  "use strict";
  var CONTACT = "support@tebscribe.com";
  var APP_VERSION = "tbm-shell-v6"; // keep in step with SHELL in ../sw.js
  function body(q) {
    return "Question: " + q.id + "\nSection: " + q.step + "\nApp: " + APP_VERSION +
      "\n\nWhat looks wrong (the answer, an explanation, a fact, a typo)?\n\n\nWhat would make it right (a source helps)?\n\n";
  }
  function href(q) {
    return "mailto:" + CONTACT + "?subject=" + encodeURIComponent("MCAT practice: problem with question " + q.id) + "&body=" + encodeURIComponent(body(q));
  }
  function link(q, cls) {
    var h = root.TBM.ui.h;
    return h("a", { class: cls || "tbm-btn tbm-btn--quiet tbm-btn--sm", href: href(q), onclick: function () {
      try { root.TBM.track && root.TBM.track("mcat_report_open", { section: q.step }); } catch (e) {}
    } }, "Report a problem with this question");
  }
  var api = { CONTACT: CONTACT, APP_VERSION: APP_VERSION, href: href, body: body, link: link };
  if (typeof module !== "undefined" && module && module.exports) module.exports = api;
  if (root && root.document) { root.TBM = root.TBM || {}; root.TBM.report = api; }
})(typeof window !== "undefined" ? window : null);
