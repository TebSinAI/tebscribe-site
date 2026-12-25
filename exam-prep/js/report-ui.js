/* report-ui.js — "Report a problem / contest the answer" dialog, the Messages view (#/messages), the header
 * badge and the "corrected after a learner report" note, for the exam pages (/pance/, /abim/, ...). Classic deferred script, loaded
 * after views.js. Data and networking: js/report.js (TBQ.report). Styles: report.css (tbr-*).
 *
 * TBQ.reportUI
 *   box(q, o) -> Element     the report control shown under an explanation (exam.js reportBox delegates here).
 *                            o: { selected: "C" | null, getSelected: fn, sid }   (the learner's answer, if any)
 *   open(q, o)               opens the dialog. When the review service is not configured, or the question
 *                            comes from a set the learner imported, the dialog offers email + "copy question ID".
 *   correctionNote(q) -> Element | null   "Corrected after a learner report: <summary>" for an overridden question.
 *   KIND_LABELS, statusLabel(record) -> { text, tone }
 * All learner and service text is rendered with textContent.
 */
(function () {
  "use strict";
  var E = (typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : {}).TB_EXAM;   // this page's exam settings (<page>/exam.js, written by _tools/exam-prep/build.mjs)
  var T = (window.TBQ = window.TBQ || {}), ui = T.ui, R = T.report, S = T.store;
  if (!ui || !R || !S) return;
  var h = ui.el, icon = ui.icon, doc = document, uid = 0;
  var CONTACT = "support@tebscribe.com";
  var MAX = 2000;
  var KINDS = [
    ["wrong-key", "The answer key is wrong"],
    ["two-answers", "More than one answer is correct"],
    ["outdated", "Outdated or against current guidelines"],
    ["explanation-error", "Error in the explanation"],
    ["unclear", "Unclear question or typo"],
    ["other", "Something else"]
  ];
  var KIND_LABELS = { typo: "Typo" };
  KINDS.forEach(function (k) { KIND_LABELS[k[0]] = k[1]; });

  function statusLabel(r) {
    switch (r.status) {
      case "unsent": return { text: "Waiting to send", tone: "warn" };
      case "queued": return { text: "Sent", tone: "" };
      case "reviewing": return { text: "Being reviewed", tone: "accent" };
      case "needs-owner": return { text: "A physician will review this", tone: "warn" };
      case "failed": return { text: "Not sent", tone: "bad" };
      case "not-found": return { text: "No longer on the review service", tone: "" };
      case "resolved":
        if (r.outcome === "fixed") return { text: "You were right: the question was corrected", tone: "ok" };
        if (r.outcome === "upheld") return { text: "The answer stands", tone: "accent" };
        if (r.outcome === "reverted") return { text: "The correction was withdrawn", tone: "" };
        if (r.outcome === "released") return { text: "Reviewed: returned unchanged", tone: "" };
        return { text: "Reviewed", tone: "" };
    }
    return { text: "Saved", tone: "" };
  }
  function chip(r) { var s = statusLabel(r); return h("span.tbq-chip.tbr-chip" + (s.tone ? ".tbq-chip--" + s.tone : ""), null, s.text); }
  function fmtDate(ms) { try { return new Date(ms).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return ""; } }
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t);
    return new Promise(function (ok, no) {
      var ta = h("textarea", { style: "position:fixed;opacity:0" }); ta.value = t; doc.body.appendChild(ta); ta.select();
      try { doc.execCommand("copy") ? ok() : no(); } catch (e) { no(e); } finally { ta.remove(); }
    });
  }
  function selectedOf(q, o) {
    o = o || {};
    if (typeof o.getSelected === "function") { try { return o.getSelected() || null; } catch (e) { return null; } }
    if (o.selected !== undefined) return o.selected || null;
    if (o.sid) { var s = S.getSession(o.sid), it = s && s.items && s.items[q.id]; return (it && it.selected) || null; }
    return null;
  }
  // Usage event (js/analytics.js; sent only with analytics consent, never with any text the learner wrote).
  function track(name, params) { try { if (typeof T.track === "function") T.track(name, params); } catch (e) {} }
  function routeOf(can) { return can.ok ? "service" : can.reason === "offline" ? "queued_offline" : can.reason === "custom" ? "custom_set" : "email_fallback"; }
  function announce(msg) { var st = doc.getElementById("tbq-status"); if (st) { st.textContent = ""; setTimeout(function () { st.textContent = msg; }, 60); } }

  /* ───────────── corrected-question note ───────────── */
  function correctionNote(q) {
    var c = q && q.correction;
    if (!c) return null;
    return h("p.tbr-corrected", { role: "note" }, icon("check", { size: 18 }),
      h("span", null, h("strong", null, "Corrected after a learner report"), c.summary ? ": " + c.summary : ".",
        c.at ? h("span.tbr-corrected__when", null, " (" + fmtDate(c.at) + (c.rev ? ", revision " + c.rev : "") + ")") : null));
  }

  /* ───────────── the inline control ───────────── */
  var boxes = [];
  function box(q, o) {
    var wrap = h("div.tbr-box");
    function draw() {
      wrap.textContent = "";
      var mine = R.forQuestion(q.id);
      if (mine.length) {
        var r = mine[0];
        wrap.appendChild(h("p.tbr-box__status", null, "You reported this question on " + fmtDate(r.createdAt) + ". ", chip(r), " ",
          h("a", { href: "#/messages" }, r.reply && !r.read ? "Read the reply in Messages" : "See Messages")));
      }
      wrap.appendChild(h("button.tbq-btn.tbq-btn--secondary.tbq-btn--sm.tbr-open", { type: "button", "aria-haspopup": "dialog", onclick: function () { open(q, o); } },
        icon("warning", { size: 18 }), mine.length ? "Report another problem" : "Report a problem or contest the answer"));
    }
    draw();
    boxes = boxes.filter(function (b) { return doc.contains(b.el); });
    boxes.push({ el: wrap, draw: draw });
    return wrap;
  }
  function redrawBoxes() { boxes = boxes.filter(function (b) { return doc.contains(b.el); }); boxes.forEach(function (b) { b.draw(); }); }

  /* ───────────── the dialog ───────────── */
  function fallbackBody(q, reason) {
    var subject = E.name + " practice: problem with question " + q.id;
    var body = "Question ID: " + q.id + "\nTopic: " + (q.topic || "") + "\n\nWhat looks wrong:\n\n\nThe answer I think is correct (if any):\n";
    var copied = h("span.tbq-hint", { role: "status" });
    var why = reason === "custom"
      ? "This question comes from a set you imported yourself, so the automatic review cannot check it. If the set came from someone else, tell them; you can also email us with the question ID."
      : reason === "offline"
        ? "You are offline. You can also email us; include the question ID."
        : "Reports are sent by email for now. The button below opens an email to " + CONTACT + " with the question ID filled in. Say what looks wrong and which answer you think is right. A person reads every report.";
    return h("div.tbq-stack.tbq-stack--sm.tbr-fallback", null,
      h("p", null, why),
      h("p.tbr-id", null, "Question ID: ", h("code", null, q.id)),
      h("div.tbq-row", null,
        h("a.tbq-btn.tbq-btn--secondary.tbq-btn--sm", { href: "mailto:" + CONTACT + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body),
          onclick: function () { track("practice_report_fallback", { question_id: q.id, step: q.step, action: "email", route: routeOf({ ok: false, reason: reason }) }); } }, "Email " + CONTACT),
        h("button.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { type: "button", onclick: function () {
          track("practice_report_fallback", { question_id: q.id, step: q.step, action: "copy_id", route: routeOf({ ok: false, reason: reason }) });
          copyText(q.id).then(function () { copied.textContent = "Question ID copied."; }, function () { copied.textContent = "Could not copy. Select the ID above instead."; });
        } }, "Copy question ID"), copied));
  }

  function open(q, o) {
    var can = R.canReport(q.id);
    track("practice_report_open", { question_id: q.id, step: q.step, route: routeOf(can) });
    if (!can.ok && !can.canQueue) {
      ui.modal({ title: "Report a problem with this question", body: fallbackBody(q, can.reason), actions: [{ label: "Close", kind: "primary" }] });
      return;
    }
    var n = ++uid, sel = selectedOf(q, o);
    var err = h("p.tbq-hint.tbq-hint--error.tbr-err", { role: "alert" });
    var kindBox = h("div.tbq-choices.tbr-kinds"), kindInputs = [];
    KINDS.forEach(function (k) {
      var inp = h("input", { type: "radio", name: "tbr-kind-" + n, value: k[0] });
      kindInputs.push(inp);
      kindBox.appendChild(h("label.tbq-choice", null, inp, h("span", null, k[1])));
    });
    var kindSet = h("fieldset.tbr-set", null, h("legend.tbq-label", null, "What is wrong?"), kindBox);
    var ansBox = h("div.tbq-seg.tbr-letters"), ansInputs = [];
    [["", "Not sure"]].concat(q.choices.map(function (c) { return [c.id, c.id]; })).forEach(function (a) {
      var inp = h("input", { type: "radio", name: "tbr-ans-" + n, value: a[0], checked: a[0] === "", "aria-label": a[0] ? "Choice " + a[0] : null });
      ansInputs.push(inp);
      ansBox.appendChild(h("label", null, inp, h("span", null, a[1])));
    });
    var ansSet = h("fieldset.tbr-set", { hidden: q.answer.length > 1 },  h("legend.tbq-label", null, "Which answer do you think is correct? ", h("span.tbq-muted", null, "(optional)")), ansBox);
    var taId = "tbr-msg-" + n, countId = taId + "-count", reqId = taId + "-req";
    var ta = h("textarea.tbq-textarea", { id: taId, maxlength: String(MAX), rows: "4", "aria-describedby": countId + " " + reqId });
    var count = h("span.tbq-hint.tbr-count", { id: countId }, "0 of " + MAX + " characters");
    var req = h("span.tbq-hint", { id: reqId }, "Optional, but needed for \"Something else\".");
    ta.addEventListener("input", function () {
      count.textContent = ta.value.length + " of " + MAX + " characters";
      count.classList.toggle("is-near", ta.value.length > MAX - 100);
    });
    var msgField = h("div.tbq-field", null, h("label.tbq-label", { for: taId }, "Explain what is wrong; it helps the reviewer"), ta, h("div.tbr-under", null, req, count));
    var keep = h("input", { type: "checkbox", checked: true });
    var keepField = h("label.tbq-choice.tbr-keep", null, keep, h("span", null, "Keep this question out of my tests until it is reviewed"));
    kindInputs.forEach(function (inp) { inp.addEventListener("change", function () { req.textContent = inp.value === "other" && inp.checked ? "Required for \"Something else\"." : "Optional, but needed for \"Something else\"."; err.textContent = ""; }); });

    var sent = h("p.tbq-small.tbr-sent", null, h("strong", null, "What is sent: "), "the question ID (", h("code", null, q.id), "), your answer (" + (sel || "none") + "), and what you choose and write here. No name or email. ",
      h("a", { href: "#/help?s=report" }, "How reports are handled"), ".");
    var form = h("form.tbq-stack.tbr-form", { novalidate: true },
      h("p", null, "An AI reviewer (Claude Sonnet) checks each report, usually within minutes. If you are right, the question is corrected and comes back to the bank. If not, you get a message explaining why. The physician who runs this site can see every report."),
      can.reason === "offline" ? ui.banner("warning", "You are offline. Your report will be kept on this device and sent automatically when you are back online.") : null,
      kindSet, ansSet, msgField, keepField, sent, err,
      can.reason === "offline" ? h("details.tbr-alt", null, h("summary", null, "Or email us instead"), fallbackBody(q, "offline")) : null);
    form.addEventListener("submit", function (e) { e.preventDefault(); send(); });
    var body = h("div.tbr-dialog", null, form);
    var sending = false, done = false;
    var m = ui.modal({
      title: "Report a problem with this question", wide: true, body: body,
      actions: [
        { label: "Send report", kind: "primary", value: "send", onClick: function () { if (done) return true; send(); return false; } },
        { label: "Cancel", kind: "quiet", value: null }
      ]
    });
    var foot = m.el && m.el.querySelector(".tbq-modal__actions");
    var sendBtn = foot && foot.children[0], cancelBtn = foot && foot.children[1];
    try { kindInputs[0].focus({ preventScroll: true }); } catch (e2) {}

    function fail(msg, focusEl) { err.textContent = msg; if (focusEl) focusEl.focus(); }
    function send() {
      if (sending || done) return;
      var kind = kindInputs.filter(function (i) { return i.checked; })[0];
      if (!kind) return fail("Choose what is wrong with the question.", kindInputs[0]);
      var text = ta.value.trim();
      if (kind.value === "other" && !text) return fail("Please explain what is wrong; it is needed for \"Something else\".", ta);
      var ans = ansInputs.filter(function (i) { return i.checked; })[0];
      sending = true; err.textContent = "";
      if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = "Sending…"; }
      R.submit({ questionId: q.id, kind: kind.value, proposedAnswer: ans && ans.value ? ans.value : null, selected: sel, message: text, keepOut: keep.checked }).then(function (r) {
        sending = false;
        if (!r.ok || (!r.sent && !r.queued)) {
          if (sendBtn) { sendBtn.disabled = false; sendBtn.textContent = "Send report"; }
          if (r.record && r.record.status === "failed") { done = true; showResult("failed", r); return; }
          return fail(r.message || "The report could not be sent. Please try again.");
        }
        done = true;
        showResult(r.sent ? "sent" : "queued", r);
      });
    }
    function showResult(kind, r) {
      var keepOut = r.record && r.record.keepOut && kind !== "failed";
      var title = kind === "sent" ? "Report sent" : kind === "queued" ? "Report saved" : "The report was not accepted";
      var lines = kind === "sent"
        ? ["Thank you. The reviewer usually answers within minutes. The reply will appear in Messages, and you will see a notice here when it arrives."]
        : kind === "queued"
          ? ["Your report is saved on this device and will be sent automatically when the connection is back. You can follow it in Messages."]
          : [(r.record && r.record.error) || r.message || "The review service did not accept this report.", "You can email us instead; include the question ID."];
      if (keepOut) lines.push("This question is kept out of your new tests until it has been reviewed.");
      var head = h("h3.tbr-result__title", { tabindex: "-1" }, icon(kind === "failed" ? "warning" : "check", { size: 20 }), title);
      body.textContent = "";
      body.appendChild(h("div.tbq-stack.tbr-result" + (kind === "failed" ? ".is-bad" : ""), null, head, lines.map(function (l) { return h("p", null, l); }), kind === "failed" ? fallbackBody(q, "not-configured") : null));
      if (sendBtn) { sendBtn.disabled = false; sendBtn.textContent = kind === "failed" ? "Close" : "Open Messages"; sendBtn.onclick = function () { m.close("done"); if (kind !== "failed") T.go("/messages"); }; }
      if (cancelBtn) { cancelBtn.textContent = "Close"; }
      try { head.focus(); } catch (e) {}
      announce(title + ". " + lines[0]);
      redrawBoxes();
    }
  }

  /* ───────────── Messages view ───────────── */
  function renderMessages(root, params, ctx) {
    var pg = h("div.tbq-page.tbq-page--narrow.tbq-stack.tbr-page");
    root.appendChild(pg);
    var listBox = h("div.tbq-stack"), live = h("p.tbq-vh", { role: "status" });
    pg.appendChild(h("header.tbq-stack--sm", null, h("h1.tbq-h1", null, "Messages"),
      h("p.tbq-muted", null, R.configured()
        ? "Replies to the questions you reported. An AI reviewer (Claude Sonnet) checks each report, usually within minutes; anything it cannot settle safely goes to the physician who runs this site."
        : "Reports are sent by email for now, and a person reads every one. Replies come by email, not on this page.")));
    var checkBtn = h("button.tbq-btn.tbq-btn--secondary.tbq-btn--sm", { type: "button", onclick: function () {
      checkBtn.disabled = true;
      R.flush(true).then(function () { return R.poll(); }).then(function (r) {
        checkBtn.disabled = false;
        live.textContent = !r.ok ? (navigator.onLine === false ? "You are offline. Replies will be checked when you are back online." : "The review service could not be reached. It will be tried again later.") : r.changed.length ? r.changed.length + (r.changed.length === 1 ? " report updated." : " reports updated.") : "No new replies.";
        ui.toast(live.textContent, { kind: r.ok ? "info" : "warning", timeout: 4000 });
        draw();
      });
    } }, "Check for replies");
    var readAllBtn = h("button.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { type: "button", onclick: function () { R.markAllRead(); live.textContent = "All marked as read."; draw(); } }, "Mark all as read");
    var tools = h("div.tbq-row", null, checkBtn, readAllBtn);
    pg.appendChild(tools); pg.appendChild(listBox); pg.appendChild(live);

    function item(r) {
      var q = S.getQuestion(r.questionId), topic = q && q.topic ? q.topic : "Question " + r.questionId;
      var headId = "tbr-item-" + r.localId;
      var acts = [];
      if (!r.read) acts.push(h("button.tbq-btn.tbq-btn--secondary.tbq-btn--sm", { type: "button", onclick: function () { R.markRead(r.localId, true); live.textContent = "Marked as read."; draw(); } }, icon("check", { size: 18 }), "Mark as read"));
      if (r.status === "unsent") acts.push(h("button.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { type: "button", onclick: function () {
        R.send(r.localId).then(function (x) { live.textContent = x.sent ? "Report sent." : "Not sent yet. It will be tried again automatically."; ui.toast(live.textContent, { timeout: 4000 }); draw(); });
      } }, "Send now"));
      if (r.status === "failed") acts.push(h("button.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { type: "button", onclick: function () { R.retry(r.localId).then(function () { draw(); }); } }, "Try again"));
      if (r.status === "failed" || r.status === "not-found") acts.push(h("button.tbq-btn.tbq-btn--quiet.tbq-btn--sm", { type: "button", onclick: function () { R.remove(r.localId); live.textContent = "Removed."; draw(); } }, "Remove"));
      var meta = ["Reported " + fmtDate(r.createdAt), KIND_LABELS[r.kind] || r.kind];
      if (r.proposedAnswer) meta.push("you suggested " + r.proposedAnswer);
      if (r.selected) meta.push("your answer was " + r.selected);
      return h("li.tbr-item" + (r.read ? "" : ".is-unread"), { "aria-labelledby": headId },
        h("div.tbr-item__head", null,
          h("h2.tbr-item__title", { id: headId }, r.read ? null : h("span.tbr-dot", { "aria-hidden": "true" }), r.read ? null : h("span.tbq-vh", null, "Unread: "),
            q ? h("a", { href: "#/question/" + encodeURIComponent(r.questionId) }, topic) : h("span", null, topic)),
          chip(r)),
        h("p.tbq-small.tbq-muted", null, meta.join(" · ")),
        r.message ? h("blockquote.tbr-quote", null, h("span.tbq-vh", null, "You wrote: "), r.message) : null,
        r.status === "unsent" ? h("p.tbq-small", null, "Waiting for a connection to the review service; it is sent automatically.") : null,
        r.status === "failed" && r.error ? h("p.tbq-small.tbr-bad", null, r.error) : null,
        r.status === "unsent" && r.error ? h("p.tbq-small", null, r.error) : null,
        r.reply ? h("div.tbr-reply", null, h("h3.tbr-reply__h", null, r.status === "needs-owner" ? "Update" : "Reply"), ui.text(r.reply)) : null,
        r.change && r.change.summary && r.outcome === "fixed" ? h("p.tbr-change", null, h("strong", null, "What changed: "), r.change.summary, r.change.keyChanged ? " The answer key was changed." : "") : null,
        acts.length ? h("div.tbq-row", null, acts) : null);
    }
    function draw() {
      if (!ctx.isCurrent()) return;
      var all = R.list();
      listBox.textContent = "";
      readAllBtn.hidden = !all.some(function (r) { return !r.read; });
      checkBtn.hidden = !R.configured() || !all.some(function (r) { return R.isOpen(r) || r.status === "resolved"; });
      tools.hidden = readAllBtn.hidden && checkBtn.hidden;
      if (!all.length) {
        listBox.appendChild(ui.empty({ icon: "info", title: "No reports yet",
          body: R.configured() ? "If a question looks wrong, open its explanation and choose \"Report a problem or contest the answer\". The reply will appear here." : "Reports are sent by email for now, so replies come by email, not on this page. To report a problem, choose \"Report a problem\" under an explanation; it opens an email to " + CONTACT + " with the question ID. A person reads every report.",
          actions: [h("a.tbq-btn.tbq-btn--secondary", { href: "#/help?s=report" }, "How reports are handled")] }));
        return;
      }
      listBox.appendChild(h("ul.tbr-list", null, all.map(item)));
    }
    draw();
    var off = R.onChange(function () { draw(); });
    return off;
  }

  /* ───────────── header badge + toasts ───────────── */
  function badge() {
    var link = doc.querySelector("[data-tbq-messages]");
    if (!link) return;
    var n = R.unreadCount(), any = R.list().length > 0;
    link.hidden = !(R.configured() || any);
    var b = link.querySelector(".tbq-badge");
    if (b) { b.textContent = n > 9 ? "9+" : String(n); b.hidden = !n; }
    link.setAttribute("aria-label", n ? "Messages, " + n + " unread" : "Messages");
  }
  R.onChange(function (e) {
    badge(); redrawBoxes();
    if (e && e.type === "reply" && e.records && e.records.length) {
      var r = e.records[0], q = S.getQuestion(r.questionId), name = q && q.topic ? "“" + q.topic + "”" : "a question you reported";
      var msg = e.records.length > 1 ? "You have " + e.records.length + " new replies to your reports."
        : r.status === "resolved" && r.outcome === "fixed" ? "You were right about " + name + ". The question has been corrected."
          : r.status === "resolved" && r.outcome === "upheld" ? "The reviewer replied about " + name + "."
            : r.status === "needs-owner" ? "Your report on " + name + " has gone to the physician for review."
              : "There is an update on your report about " + name + ".";
      var route = T.route && T.route();
      if (!(route && route.name === "messages")) ui.toast(msg, { kind: "info", timeout: 10000, action: { label: "Read it", onClick: function () { T.go("/messages"); } } });
    }
  });

  T.reportUI = { box: box, open: open, correctionNote: correctionNote, statusLabel: statusLabel, KIND_LABELS: KIND_LABELS };
  T.views = T.views || {};
  if (typeof T.register === "function") T.register("messages", { title: "Messages", nav: "messages", render: renderMessages });
  else T.views.messages = { title: "Messages", nav: "messages", render: renderMessages };

  function boot() { badge(); R.start().then(badge, badge); }
  if (T.ready && typeof T.ready.then === "function") T.ready.then(boot); else boot();
  // the header is built at DOMContentLoaded; show the badge as soon as it exists
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", function () { setTimeout(badge, 0); }); else setTimeout(badge, 0);
})();
