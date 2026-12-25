/* feedback.js — "Tell us what you need" (#/feedback) for the exam pages (/pance/, /abim/, ...), plus the small links to it from other views.
 * Classic deferred script, loaded after app.js, analytics.js and views.js. No dependencies. Styles: views.css (tbqf-*).
 * All text goes through textContent (ui.el). No innerHTML.
 *
 * WHAT IS SENT, AND WHEN
 * - There is no feedback server. Nothing is sent automatically.
 * - "Send by email" is a mailto: link to support@tebscribe.com with the subject E.name + " practice feedback" and a plain-text
 *   body built from the answers (buildBody below), the app version and, for each exam practised on this device, counts
 *   only (finished tests, questions answered). No ids, notes or progress details. The learner's own email app sends it.
 * - "Copy feedback" copies the same text, for browsers where mailto: does nothing. The address is shown as text too.
 * - Usage event (js/analytics.js, consent-gated, allowlisted): practice_feedback { exam, needs, action } when the learner
 *   presses Send by email (action "email") or Copy feedback (action "copy"). exam is one id from EXAMS (here: the
 *   learner's training level, pgy1 ... pgy5 or other; the parameter keeps the name "exam"), needs is a
 *   comma-separated list of ids from NEEDS. Never the written text (analyticsParams below only reads ids).
 * - The unsent answers are kept in sessionStorage (E.prefix + "feedback.draft") for this tab only, so leaving the page and coming
 *   back does not lose them. Closing the tab clears them.
 *
 *   TBQ.feedback.link(text, cls) -> <a href="#/feedback">   TBQ.feedback.line(lead, placement) -> <p> with that link
 * Node (tests): require("../exam-prep/js/feedback.js") -> { CONTACT, SUBJECT, APP_VERSION, EXAMS, NEEDS, MAX,
 *   buildBody, analyticsParams, mailtoHref, practised }
 */
(function (root) {
  "use strict";
  var E = (typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : {}).TB_EXAM;   // this page's exam settings (<page>/exam.js, written by _tools/exam-prep/build.mjs)

  var CONTACT = "support@tebscribe.com";
  var SUBJECT = E.name + " practice feedback";
  // Keep in step with VERSION in ../sw-core.js.
  var APP_VERSION = "tbx-shell-v2";
  var MAX = 1500;
  // Training level (one exam here, so the first question asks the year instead). Ids are sent as the "exam" parameter.
  var EXAMS = E.stages;
  var NEEDS = [
    ["more_questions", "More questions"],
    ["explanations", "Clearer explanations or more high-yield points"],
    ["guides", "More in the study guides"],
    ["images", "Images (X-rays, ECGs, skin photos)"],
    ["full_exams", "A full-length timed exam simulation"],
    ["pharm", "More on medications and dosing"],
    ["senior", "Harder questions"],
    ["other", "Something else"]
  ];
  var Q = {
    exam: "Where are you in your training or work?",
    needs: "What would help you most next?",
    problems: "Anything that did not work or felt wrong?",
    more: "Anything else you want us to know?"
  };

  /* ---------- pure helpers (exported for tests) ---------- */
  function labelOf(list, id) { for (var i = 0; i < list.length; i++) if (list[i][0] === id) return list[i][1]; return null; }
  function examId(a) { return a && labelOf(EXAMS, a.exam) ? a.exam : null; }
  function needIds(a) {
    var got = a && Array.isArray(a.needs) ? a.needs : [];
    return NEEDS.map(function (n) { return n[0]; }).filter(function (id) { return got.indexOf(id) > -1; });
  }
  function clip(s) { return String(s == null ? "" : s).replace(/\r\n?/g, "\n").trim().slice(0, MAX); }
  function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }

  // Counts per exam from listSessions() (finished tests) and a used-question counter. Ids never leave this function.
  //   sessions: [{ step, status }], steps: [{ id, label }], usedFor(stepId) -> number
  function practised(sessions, steps, usedFor) {
    var out = [];
    (Array.isArray(steps) ? steps : []).forEach(function (s) {
      if (!s || !s.id) return;
      var tests = (Array.isArray(sessions) ? sessions : []).filter(function (x) { return x && x.status === "finished" && x.step === s.id; }).length;
      var answered = 0;
      try { answered = Math.max(0, Math.round(Number(usedFor(s.id)) || 0)); } catch (e) {}
      if (tests || answered) out.push({ label: String(s.label || s.id), tests: tests, answered: answered });
    });
    return out;
  }

  // The plain-text email. answers: { exam, needs: [ids], problems, more }  meta: { version, practised: [{ label, tests, answered }] }
  function buildBody(answers, meta) {
    answers = answers || {}; meta = meta || {};
    var ex = examId(answers), needs = needIds(answers), problems = clip(answers.problems), more = clip(answers.more);
    var lines = [SUBJECT, "", Q.exam, ex ? labelOf(EXAMS, ex) : "(not answered)", "", Q.needs];
    if (needs.length) needs.forEach(function (id) { lines.push("- " + labelOf(NEEDS, id)); });
    else lines.push("(not answered)");
    lines.push("", Q.problems, problems || "(nothing written)", "", Q.more, more || "(nothing written)", "", "---");
    lines.push("App version: " + String(meta.version || APP_VERSION));
    var p = Array.isArray(meta.practised) ? meta.practised : [];
    lines.push("Practised on this device: " + (p.length ? p.map(function (x) {
      return x.label + ": " + plural(x.tests, "finished test") + ", " + plural(x.answered, "question") + " answered";
    }).join("; ") : "nothing yet"));
    lines.push("(Counts only. No progress details, notes or ids are attached.)");
    return lines.join("\n");
  }

  // The usage-event parameters: category ids only. Never the written answers.
  function analyticsParams(answers, action) {
    var p = { action: action === "copy" ? "copy" : "email" }, ex = examId(answers), needs = needIds(answers);
    if (ex) p.exam = ex;
    if (needs.length) p.needs = needs.join(",");
    return p;
  }

  function mailtoHref(body) {
    return "mailto:" + CONTACT + "?subject=" + encodeURIComponent(SUBJECT) + "&body=" + encodeURIComponent(String(body || ""));
  }

  var pure = { CONTACT: CONTACT, SUBJECT: SUBJECT, APP_VERSION: APP_VERSION, EXAMS: EXAMS, NEEDS: NEEDS, MAX: MAX, QUESTIONS: Q,
    buildBody: buildBody, analyticsParams: analyticsParams, mailtoHref: mailtoHref, practised: practised };
  if (typeof module !== "undefined" && module && module.exports) module.exports = pure;
  if (!root || !root.document) return;

  var T = (root.TBQ = root.TBQ || {}), ui = T.ui;
  if (!ui || T.feedback) return;
  var h = ui.el, doc = root.document, DRAFT = E.prefix + "feedback.draft";

  function track(name, params) { try { if (typeof T.track === "function") T.track(name, params); } catch (e) {} }
  function loadDraft() { try { var v = JSON.parse(root.sessionStorage.getItem(DRAFT) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
  function saveDraft(a) { try { root.sessionStorage.setItem(DRAFT, JSON.stringify(a)); } catch (e) {} }
  function copyText(t) {
    if (root.navigator.clipboard && root.navigator.clipboard.writeText) return root.navigator.clipboard.writeText(t);
    return new Promise(function (ok, no) {
      var ta = h("textarea", { style: "position:fixed;opacity:0" }); ta.value = t; doc.body.appendChild(ta); ta.select();
      try { doc.execCommand("copy") ? ok() : no(); } catch (e) { no(e); } finally { ta.remove(); }
    });
  }
  function meta() {
    var S = T.store, list = [];
    try {
      list = practised(S.listSessions(), S.taxonomy().steps, function (id) { return S.counts({ step: id }).used; });
    } catch (e) {}
    return { version: APP_VERSION, practised: list };
  }

  function link(text, cls) { return h("a" + (cls ? "." + cls.split(" ").join(".") : ""), { href: "#/feedback" }, text || "Tell us what you need"); }
  // A quiet one-line invitation, e.g. on Home and under results.
  function line(lead, placement) {
    return h("p.tbq-small.tbq-muted.tbqf-line", { "data-tbqf": placement || "" }, lead ? lead + " " : null, link("Tell us what you need"), ".");
  }

  function render(rootEl, params, ctx) {
    var d = loadDraft(), n = 0;
    var pg = h("div.tbq-page.tbq-page--narrow.tbq-stack.tbqf-page");
    rootEl.appendChild(pg);
    pg.appendChild(h("header.tbq-stack--sm", null,
      h("h1.tbq-h1", null, "Tell us what you need"),
      h("p.tbq-lede", null, "This practice tool is free, with no sign-up. All we ask is honest feedback: what works, what doesn't and what you need next."),
      h("p.tbq-muted", null, "It takes about a minute. Every question is optional.")));

    function radios(name, legend, list, value) {
      var box = h("div.tbq-choices"), inputs = [];
      list.forEach(function (o) {
        var inp = h("input", { type: "radio", name: name, value: o[0], checked: value === o[0] });
        inputs.push(inp);
        box.appendChild(h("label.tbq-choice", null, inp, h("span", null, o[1])));
      });
      return { el: h("fieldset.tbq-field.tbqf-set", null, h("legend", null, legend), box), inputs: inputs };
    }
    function checks(name, legend, list, values) {
      var box = h("div.tbq-choices"), inputs = [];
      list.forEach(function (o) {
        var inp = h("input", { type: "checkbox", name: name, value: o[0], checked: values.indexOf(o[0]) > -1 });
        inputs.push(inp);
        box.appendChild(h("label.tbq-choice", null, inp, h("span", null, o[1])));
      });
      return { el: h("fieldset.tbq-field.tbqf-set", null, h("legend", null, legend, " ", h("span.tbq-muted.tbqf-opt", null, "(choose any)")), box), inputs: inputs };
    }
    function area(label, value, hint) {
      var id = "tbqf-t" + (++n), hid = id + "-hint";
      var ta = h("textarea.tbq-textarea", { id: id, rows: "4", maxlength: String(MAX), "aria-describedby": hid });
      ta.value = clip(value);
      var count = h("span.tbq-hint", { "aria-live": "polite" });
      function upd() { var left = MAX - ta.value.length; count.textContent = left + " characters left"; }
      ta.addEventListener("input", upd); upd();
      return { el: h("div.tbq-field", null, h("label.tbq-label", { for: id }, label), ta, h("span.tbq-hint", { id: hid }, hint), count), input: ta };
    }

    var exam = radios("tbqf-exam", Q.exam, EXAMS, d.exam);
    var needs = checks("tbqf-needs", Q.needs, NEEDS, Array.isArray(d.needs) ? d.needs : []);
    var problems = area(Q.problems, d.problems, "For example, a question that looked wrong, a button that did nothing, or text that was hard to understand.");
    var more = area(Q.more, d.more, "Write in any language you like. Up to " + MAX + " characters.");
    var form = h("form.tbq-stack.tbqf-form", { novalidate: true, "aria-label": "Feedback" }, exam.el, needs.el, problems.el, more.el);
    form.addEventListener("submit", function (e) { e.preventDefault(); });
    pg.appendChild(form);

    function answers() {
      var ex = exam.inputs.filter(function (i) { return i.checked; })[0];
      return { exam: ex ? ex.value : null, needs: needs.inputs.filter(function (i) { return i.checked; }).map(function (i) { return i.value; }),
        problems: problems.input.value, more: more.input.value };
    }

    var preview = h("pre.tbqv-pre.tbqf-preview", { tabindex: "0", "aria-label": "The message that will be sent" });
    var mail = h("a.tbq-btn.tbq-btn--primary.tbqf-send", { href: mailtoHref(""), "data-tbqf-send": "" }, ui.icon("note", { size: 18 }), "Send by email");
    var copyBtn = h("button.tbq-btn.tbq-btn--secondary.tbqf-copy", { type: "button" }, "Copy feedback");
    var status = h("p.tbq-small.tbqf-status", { role: "status", "aria-live": "polite" });
    function refresh() {
      var a = answers(), body = buildBody(a, meta());
      preview.textContent = body;
      mail.setAttribute("href", mailtoHref(body));
      saveDraft(a);
      return a;
    }
    form.addEventListener("input", refresh);
    form.addEventListener("change", refresh);
    mail.addEventListener("click", function () {
      var a = refresh();
      track("practice_feedback", analyticsParams(a, "email"));
      status.textContent = "Your email app should open with the message filled in. Press Send there. If nothing opened, use Copy feedback and email it to " + CONTACT + ".";
    });
    copyBtn.addEventListener("click", function () {
      var a = refresh();
      track("practice_feedback", analyticsParams(a, "copy"));
      copyText(buildBody(a, meta())).then(function () {
        status.textContent = "Copied. Paste it into an email to " + CONTACT + ".";
      }, function () {
        status.textContent = "Could not copy. Select the message under \"See the message\" and copy it, then email it to " + CONTACT + ".";
      });
    });

    pg.appendChild(h("section.tbq-card.tbq-card--flat.tbq-stack.tbqf-sendbox", { "aria-labelledby": "tbqf-send-h" },
      h("h2.tbq-card__title#tbqf-send-h", null, "Send it"),
      h("p", null, "\"Send by email\" opens the email app on your device with your answers filled in. Nothing is sent until you press Send there. We read every message."),
      h("div.tbq-row", null, mail, copyBtn),
      h("p.tbq-small", null, "If your email app does not open, copy your feedback and send it to ", h("strong.tbqf-addr", null, CONTACT), "."),
      status,
      h("details.tbqf-details", null, h("summary", null, "See the message"), preview)));

    pg.appendChild(h("p.tbq-small.tbq-muted.tbqf-fine", null,
      "If you send it by email, it comes from your own address, so we can reply. Besides your answers the message includes the app version and how many tests you finished and how many questions you answered on this device. Only if you accepted analytics on the site's cookie banner, the app also counts which choices you ticked here (your training year and the boxes above, never what you write) anonymously in Google Analytics when you press Send by email or Copy feedback. ",
      h("a", { href: "#", "data-tb-consent-open": "" }, "Your privacy choices"), "."));
    refresh();
  }

  T.feedback = { link: link, line: line, buildBody: buildBody, analyticsParams: analyticsParams, mailtoHref: mailtoHref, CONTACT: CONTACT };
  var view = { title: "Tell us what you need", nav: "feedback", render: render };
  if (typeof T.register === "function") T.register("feedback", view);
  else { T.views = T.views || {}; T.views.feedback = view; }
})(typeof window !== "undefined" ? window : null);
