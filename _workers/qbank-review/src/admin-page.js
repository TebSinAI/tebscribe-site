// The owner's page (GET /admin). Self-contained HTML/CSS/JS: no third-party scripts, fonts or images.
// Every piece of data is inserted with textContent (never innerHTML), and the CSP allows only the nonce'd
// inline script and style plus same-origin fetches.

export function adminPage(nonce) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Question review bucket</title>
<style nonce="${nonce}">
:root{--bg:#f7f7f5;--card:#fff;--ink:#1d1d1f;--muted:#6b6b70;--line:#dcdcd8;--accent:#1f5fae;--ok:#1b7f3b;--warn:#a35c00;--bad:#b3261e;--del:#fbe3e1;--ins:#dff3e4;--chip:#eef1f6}
@media (prefers-color-scheme:dark){:root{--bg:#141416;--card:#1e1e21;--ink:#ececee;--muted:#a0a0a8;--line:#34343a;--accent:#7fb0f0;--ok:#6fcf8e;--warn:#e9a54b;--bad:#f08a80;--del:#4a2522;--ins:#1f3d28;--chip:#2a2d34}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid var(--line);background:var(--card)}
h1{font-size:18px;margin:0}
h2{font-size:16px;margin:18px 0 8px}
h3{font-size:14px;margin:12px 0 6px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
button,select,input,textarea{font:inherit;color:inherit}
button{background:var(--card);border:1px solid var(--line);border-radius:6px;padding:6px 12px;cursor:pointer}
button:hover{border-color:var(--accent)}
button.primary{background:var(--accent);border-color:var(--accent);color:#fff}
button.danger{border-color:var(--bad);color:var(--bad)}
button:disabled{opacity:.5;cursor:default}
nav.tabs{display:flex;flex-wrap:wrap;gap:4px;padding:10px 16px 0}
nav.tabs button{border-radius:6px 6px 0 0;border-bottom:none}
nav.tabs button[aria-selected=true]{background:var(--accent);color:#fff;border-color:var(--accent)}
main{display:grid;grid-template-columns:minmax(260px,360px) 1fr;gap:0;border-top:1px solid var(--line);min-height:calc(100vh - 110px)}
@media (max-width:860px){main{grid-template-columns:1fr}}
#list{border-right:1px solid var(--line);overflow:auto;max-height:calc(100vh - 110px)}
#list .item{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid var(--line);border-radius:0;padding:10px 14px;background:transparent}
#list .item[aria-current=true]{background:var(--chip)}
#list .item .qid{font-weight:600}
#list .item .meta{color:var(--muted);font-size:13px}
#list .item .snip{font-size:13px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#detail{padding:8px 20px 40px;overflow:auto;max-height:calc(100vh - 110px)}
.chip{display:inline-block;padding:1px 8px;border-radius:999px;background:var(--chip);font-size:12px;margin-right:4px}
.chip.ok{color:var(--ok)}.chip.warn{color:var(--warn)}.chip.bad{color:var(--bad)}
.card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:12px 14px;margin:10px 0}
.pre{white-space:pre-wrap;word-wrap:break-word}
.muted{color:var(--muted)}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media (max-width:1100px){.grid2{grid-template-columns:1fr}}
.field{margin:6px 0 10px}
.field>.label{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
del{background:var(--del);text-decoration:line-through}
ins{background:var(--ins);text-decoration:none}
.key{font-weight:700;color:var(--ok)}
.changed{border-left:3px solid var(--warn);padding-left:8px}
table.data{border-collapse:collapse;font-size:13px}table.data td,table.data th{border:1px solid var(--line);padding:3px 6px}
textarea{width:100%;min-height:90px;border:1px solid var(--line);border-radius:6px;padding:8px;background:var(--card)}
.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
#login{max-width:420px;margin:60px auto;padding:20px}
#login input{width:100%;padding:8px;border:1px solid var(--line);border-radius:6px;background:var(--card);margin:8px 0}
.status{min-height:1.5em;color:var(--muted)}
.err{color:var(--bad)}
ol.hist{padding-left:20px;margin:0}ol.hist li{margin:2px 0}
[hidden]{display:none!important}
</style>
</head>
<body>
<header>
  <h1>Question review bucket</h1>
  <div><span id="who" class="muted"></span> <button id="signout" hidden>Forget token</button></div>
</header>
<section id="login" class="card" hidden>
  <h2>Owner sign-in</h2>
  <p class="muted">Paste the admin token. It is kept only in this browser tab (sessionStorage) and is cleared when the tab closes.</p>
  <form id="loginform"><input id="token" type="password" autocomplete="off" aria-label="Admin token"><button class="primary" type="submit">Open the bucket</button></form>
  <p id="loginerr" class="err"></p>
</section>
<div id="app" hidden>
  <nav class="tabs" role="tablist" id="tabs"></nav>
  <main>
    <section id="list" aria-label="Reports"></section>
    <section id="detail" aria-live="polite"><p class="muted">Choose a report.</p></section>
  </main>
</div>
<script nonce="${nonce}">
(function () {
  "use strict";
  var TABS = [["open", "Open"], ["needs-owner", "Needs you"], ["fixed", "Fixed"], ["upheld", "Upheld"], ["all", "All"], ["corrections", "Corrections in force"]];
  var state = { tab: "open", cursor: null, current: null };
  var $ = function (id) { return document.getElementById(id); };

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "text") el.textContent = attrs[k];
      else if (k === "class") el.className = attrs[k];
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) el.setAttribute(k, attrs[k]);
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { add(el, x); }); return; }
    el.appendChild(typeof c === "object" ? c : document.createTextNode(String(c)));
  }
  function fmt(ms) { return ms ? new Date(ms).toLocaleString() : ""; }
  function token() { try { return sessionStorage.getItem("qbankAdminToken") || ""; } catch (e) { return ""; } }
  function setToken(t) { try { t ? sessionStorage.setItem("qbankAdminToken", t) : sessionStorage.removeItem("qbankAdminToken"); } catch (e) {} }

  function api(path, opts) {
    opts = opts || {};
    var headers = { authorization: "Bearer " + token() };
    if (opts.body) headers["content-type"] = "application/json";
    return fetch(path, { method: opts.method || "GET", headers: headers, body: opts.body ? JSON.stringify(opts.body) : undefined, cache: "no-store" })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          if (r.status === 401) { showLogin("The token was not accepted."); throw new Error("unauthorized"); }
          if (!r.ok) { var e = new Error(data.message || ("HTTP " + r.status)); e.data = data; throw e; }
          return data;
        });
      });
  }

  function showLogin(msg) {
    setToken("");
    $("app").hidden = true; $("signout").hidden = true; $("login").hidden = false;
    $("loginerr").textContent = msg || "";
    $("token").focus();
  }
  function showApp() {
    $("login").hidden = true; $("app").hidden = false; $("signout").hidden = false;
    renderTabs(); loadList(false);
    if (location.hash.length > 1) openReport(location.hash.slice(1));
  }

  function renderTabs() {
    var nav = $("tabs"); nav.textContent = "";
    TABS.forEach(function (t) {
      nav.appendChild(h("button", { role: "tab", "aria-selected": String(state.tab === t[0]), onclick: function () { state.tab = t[0]; renderTabs(); loadList(false); } }, t[1]));
    });
  }

  function statusChip(r) {
    var s = r.status === "resolved" ? r.outcome : r.status;
    var cls = { fixed: "ok", upheld: "ok", "needs-owner": "warn", reverted: "bad", released: "", queued: "", reviewing: "" }[s] || "";
    return h("span", { class: "chip " + cls }, s === "needs-owner" ? "needs you" : s);
  }

  function loadList(more) {
    var list = $("list");
    if (state.tab === "corrections") return loadCorrections();
    if (!more) { list.textContent = ""; state.cursor = null; }
    var q = "/v1/admin/reports?status=" + encodeURIComponent(state.tab) + "&limit=30" + (more && state.cursor ? "&cursor=" + encodeURIComponent(state.cursor) : "");
    var old = list.querySelector(".more"); if (old) old.remove();
    api(q).then(function (data) {
      if (!data.items.length && !more) list.appendChild(h("p", { class: "muted" }, "Nothing here."));
      data.items.forEach(function (r) {
        list.appendChild(h("button", { class: "item", "data-id": r.id, "aria-current": String(state.current === r.id), onclick: function () { openReport(r.id); } },
          h("div", null, h("span", { class: "qid" }, r.questionId), " ", statusChip(r), r.verdict ? h("span", { class: "chip" }, "Sonnet: " + r.verdict) : null),
          h("div", { class: "meta" }, r.kind + " - " + fmt(r.createdAt)),
          r.message ? h("div", { class: "snip" }, r.message) : null));
      });
      state.cursor = data.cursor;
      if (data.cursor) list.appendChild(h("button", { class: "item more", onclick: function () { loadList(true); } }, "Load more"));
    }).catch(function (e) { if (e.message !== "unauthorized") list.appendChild(h("p", { class: "err" }, e.message)); });
  }

  function loadCorrections() {
    var list = $("list"); list.textContent = "";
    var d = $("detail"); d.textContent = "";
    api("/v1/admin/overrides").then(function (data) {
      d.appendChild(h("h2", null, "Corrections in force (" + data.count + ")"));
      d.appendChild(h("p", { class: "muted" }, "Download this file and fold it into the repository with: node _workers/qbank-review/tools/apply-overrides.mjs <file>. After the change is deployed to the site, mark each question as folded so the service stops overriding it."));
      d.appendChild(h("button", { class: "primary", onclick: function () {
        var blob = new Blob([JSON.stringify(data, null, 2) + "\\n"], { type: "application/json" });
        var a = h("a", { href: URL.createObjectURL(blob), download: "qbank-overrides-" + new Date().toISOString().slice(0, 10) + ".json" });
        document.body.appendChild(a); a.click(); a.remove();
      } }, "Download overrides file"));
      Object.keys(data.overrides).sort().forEach(function (qid) {
        var o = data.overrides[qid];
        var status = h("span", { class: "status" });
        d.appendChild(h("div", { class: "card" },
          h("div", null, h("strong", null, qid), " ", h("span", { class: "chip" }, "rev " + o.rev), o.keyChanged ? h("span", { class: "chip warn" }, "key changed") : null),
          h("p", null, o.summary), h("p", { class: "muted" }, "Applied " + fmt(o.at) + " from report ", h("a", { href: "#" + o.reportId, onclick: function (ev) { ev.preventDefault(); state.tab = "all"; renderTabs(); loadList(false); openReport(o.reportId); } }, o.reportId)),
          h("button", { onclick: function (ev) {
            if (!confirm("Mark " + qid + " revision " + o.rev + " as folded into the repository? Do this only after the site is deployed with the corrected file.")) return;
            ev.target.disabled = true;
            api("/v1/admin/overrides/" + encodeURIComponent(qid) + "/folded", { method: "POST", body: { rev: o.rev } })
              .then(function () { status.textContent = " Marked as folded."; })
              .catch(function (e) { status.textContent = " " + e.message; ev.target.disabled = false; });
          } }, "Mark folded"), status));
      });
    }).catch(function (e) { if (e.message !== "unauthorized") d.appendChild(h("p", { class: "err" }, e.message)); });
  }

  // ----- word diff -----
  function tokens(s) { return String(s == null ? "" : s).split(/(\\s+)/).filter(function (x) { return x !== ""; }); }
  function diff(a, b) {
    var A = tokens(a), B = tokens(b), n = A.length, m = B.length;
    if (n * m > 4000000) return null;
    var dp = []; for (var i = 0; i <= n; i++) { dp.push(new Uint16Array(m + 1)); }
    for (i = n - 1; i >= 0; i--) for (var j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    var left = [], right = []; i = 0; j = 0;
    while (i < n && j < m) {
      if (A[i] === B[j]) { left.push(A[i]); right.push(B[j]); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { left.push(h("del", null, A[i])); i++; }
      else { right.push(h("ins", null, B[j])); j++; }
    }
    for (; i < n; i++) left.push(h("del", null, A[i]));
    for (; j < m; j++) right.push(h("ins", null, B[j]));
    return [left, right];
  }
  function flat(q) {
    var out = [];
    if (!q) return out;
    out.push(["Stem", q.stem]);
    if (q.table) out.push(["Table", (q.table.caption ? q.table.caption + "\\n" : "") + [q.table.headers].concat(q.table.rows).map(function (r) { return r.join(" | "); }).join("\\n")]);
    out.push(["Lead", q.lead]);
    (q.choices || []).forEach(function (c) { out.push(["Choice " + c.id + (c.id === q.answer ? " (key)" : ""), c.text, c.id === q.answer]); });
    out.push(["Answer", q.answer]);
    var ex = q.explanation || {};
    out.push(["Summary", ex.summary], ["Why the answer is right", ex.correct]);
    var d = ex.distractors || {};
    Object.keys(d).sort().forEach(function (k) { out.push(["Why " + k + " is wrong", d[k]]); });
    out.push(["Pearl", ex.pearl]);
    if (ex.imgNote) out.push(["IMG note", ex.imgNote]);
    (ex.highYield || []).forEach(function (x, i) { out.push(["High-yield " + (i + 1), x]); });
    if (ex.mnemonic) out.push(["Memory aid", ex.mnemonic.text + " - " + (Array.isArray(ex.mnemonic.meaning) ? ex.mnemonic.meaning.join(", ") : ex.mnemonic.meaning) + (ex.mnemonic.note ? " (" + ex.mnemonic.note + ")" : "")]);
    (q.glossary || []).forEach(function (g) { out.push(["Glossary: " + g.term, g.plain]); });
    out.push(["Topic / tags", q.topic + " / " + (q.tags || []).join(", ")], ["Refs", (q.refs || []).join("; ")], ["Status", q.status]);
    return out;
  }
  function questionCompare(before, after) {
    if (!after) {
      return h("div", { class: "card" }, h("h3", null, "Question as reviewed"), flat(before).map(function (f) {
        return h("div", { class: "field" }, h("div", { class: "label" }, f[0]), h("div", { class: "pre" + (f[2] ? " key" : "") }, f[1]));
      }));
    }
    var A = flat(before), B = flat(after), labels = [];
    A.concat(B).forEach(function (f) { var l = f[0].replace(" (key)", ""); if (labels.indexOf(l) < 0) labels.push(l); });
    var find = function (arr, l) { for (var i = 0; i < arr.length; i++) if (arr[i][0].replace(" (key)", "") === l) return arr[i]; return null; };
    var rows = labels.map(function (l) {
      var a = find(A, l), b = find(B, l);
      var av = a ? a[1] : "", bv = b ? b[1] : "";
      var changed = av !== bv || (a && a[2]) !== (b && b[2]);
      var parts = changed ? diff(av, bv) : null;
      return h("div", { class: "grid2" + (changed ? " changed" : "") },
        h("div", { class: "field" }, h("div", { class: "label" }, a ? a[0] : l + " (none)"), h("div", { class: "pre" + (a && a[2] ? " key" : "") }, parts ? parts[0] : av)),
        h("div", { class: "field" }, h("div", { class: "label" }, b ? b[0] : l + " (removed)"), h("div", { class: "pre" + (b && b[2] ? " key" : "") }, parts ? parts[1] : bv)));
    });
    return h("div", { class: "card" }, h("div", { class: "grid2" }, h("h3", null, "Before"), h("h3", null, "After (proposed or applied)")), rows);
  }

  function kv(label, value) { return value === null || value === undefined || value === "" ? null : h("div", { class: "field" }, h("div", { class: "label" }, label), h("div", { class: "pre" }, String(value))); }

  function openReport(id) {
    state.current = id;
    if (location.hash !== "#" + id) history.replaceState(null, "", "#" + id);
    Array.prototype.forEach.call(document.querySelectorAll("#list .item"), function (b) { b.setAttribute("aria-current", String(b.getAttribute("data-id") === id)); });
    var d = $("detail"); d.textContent = ""; d.appendChild(h("p", { class: "muted" }, "Loading " + id + "..."));
    api("/v1/admin/reports/" + encodeURIComponent(id)).then(renderDetail).catch(function (e) { if (e.message !== "unauthorized") { d.textContent = ""; d.appendChild(h("p", { class: "err" }, e.message)); } });
  }

  function renderDetail(data) {
    var r = data.report, q = data.question, rv = r.review || {};
    var d = $("detail"); d.textContent = "";
    var j = rv.judge && rv.judge.result, s = rv.solve && rv.solve.result, c = rv.check && rv.check.result;
    d.appendChild(h("h2", null, q && q.current ? q.current.question.topic || r.questionId : r.questionId));
    d.appendChild(h("p", null, h("strong", null, r.questionId), " ", statusChip(r), q.setAside ? h("span", { class: "chip warn" }, "set aside") : h("span", { class: "chip" }, "in pool"), q.keepAside ? h("span", { class: "chip warn" }, "kept aside by you") : null,
      h("br"), h("span", { class: "muted" }, r.id + " - reported " + fmt(r.createdAt) + " - updated " + fmt(r.updatedAt) + " - reporter " + (r.reporter || "?") + (r.appVersion ? " - app v" + r.appVersion : ""))));

    d.appendChild(h("div", { class: "card" }, h("h3", null, "Learner's report"),
      kv("Kind", r.kind), kv("Answer they propose", r.proposedAnswer), kv("Answer they selected", r.selected), kv("Message (untrusted text)", r.message || "(no message)"),
      r.holdsAside === false ? h("p", { class: "muted" }, "Sent during the question's cooldown, so it did not set the question aside.") : null));

    var verdictCard = h("div", { class: "card" }, h("h3", null, "Sonnet's verdict"));
    if (rv.judge && rv.judge.refusal) verdictCard.appendChild(h("p", { class: "err" }, "Claude declined (refusal" + (rv.judge.category ? ": " + rv.judge.category : "") + ")."));
    else if (j) {
      verdictCard.appendChild(h("p", null, h("span", { class: "chip " + (j.verdict === "sound" ? "ok" : j.verdict === "flawed" ? "bad" : "warn") }, j.verdict), j.changeSummary ? " " + j.changeSummary : ""));
      if (j.issues && j.issues.length) verdictCard.appendChild(h("ul", null, j.issues.map(function (i) { return h("li", null, h("strong", null, i.type + ": "), i.detail); })));
      verdictCard.appendChild(kv("Reasoning (for you)", j.reasoning));
    } else verdictCard.appendChild(h("p", { class: "muted" }, r.status === "queued" || r.status === "reviewing" ? "Not reviewed yet." : "No verdict recorded."));
    if (rv.judge && rv.judge.meta) verdictCard.appendChild(h("p", { class: "muted" }, "Model " + rv.judge.meta.model + (rv.judge.meta.fallback ? " (served by fallback)" : "") + " - " + fmt(rv.judge.at)));
    d.appendChild(verdictCard);

    if (rv.validation || rv.solve || rv.check) {
      var vc = h("div", { class: "card" }, h("h3", null, "Checks on the correction"));
      if (rv.validation) vc.appendChild(rv.validation.ok ? h("p", null, h("span", { class: "chip ok" }, "validator passed")) : h("div", null, h("span", { class: "chip bad" }, "validator failed"), h("ul", null, rv.validation.errors.map(function (e) { return h("li", null, e); }))));
      if (rv.solve && rv.solve.refusal) vc.appendChild(h("p", { class: "err" }, "The verifier declined (refusal)."));
      if (s) vc.appendChild(h("div", null, h("p", null, "Blind answer: ", h("strong", null, s.answer), " (" + s.confidence + " confidence); new key: ", h("strong", null, rv.corrected ? rv.corrected.answer : "?"), s.answer === (rv.corrected && rv.corrected.answer) ? h("span", { class: "chip ok" }, "match") : h("span", { class: "chip bad" }, "mismatch")), kv("Verifier's justification", s.justification)));
      if (c) vc.appendChild(h("div", null, h("p", null, h("span", { class: "chip " + (c.keyCorrect ? "ok" : "bad") }, c.keyCorrect ? "key correct" : "key wrong"), h("span", { class: "chip " + (c.singleBestAnswer ? "ok" : "bad") }, c.singleBestAnswer ? "single best answer" : "not single best"), h("span", { class: "chip " + (c.materialFlaw ? "bad" : "ok") }, c.materialFlaw ? "material flaw" : "no material flaw")),
        c.flaws && c.flaws.length ? h("ul", null, c.flaws.map(function (f) { return h("li", null, f); })) : null, kv("Verifier's assessment", c.assessment)));
      d.appendChild(vc);
    }
    d.appendChild(h("div", { class: "card" }, h("h3", null, "Decision"), kv("Outcome", rv.decision || (r.status === "queued" ? "waiting for review" : "")), kv("Last error", r.lastError), r.change ? kv("Change shown to learners", r.change.summary + " (revision " + r.change.rev + (r.change.keyChanged ? ", key changed" : "") + ")") : null,
      rv.usage ? h("p", { class: "muted" }, "Claude calls: " + rv.calls + ", tokens in/out: " + rv.usage.input + " / " + rv.usage.output) : null));

    d.appendChild(h("h2", null, "Question"));
    d.appendChild(questionCompare(q.before || (q.current && q.current.question), q.after));
    if (q.override) d.appendChild(h("div", { class: "card" }, h("h3", null, "Revision history for " + r.questionId), h("ol", { class: "hist" }, q.override.versions.map(function (v) {
      return h("li", null, "rev " + v.rev + " - " + v.source + (v.by ? " by " + v.by : "") + " - " + fmt(v.at) + (v.summary ? ": " + v.summary : "") + (v.reportId ? " (" + v.reportId + ")" : ""));
    })), h("p", { class: "muted" }, "In force now: " + (q.override.active ? "revision " + q.override.rev : q.override.folded ? "folded into the repository" : "the published site version"))));

    d.appendChild(h("div", { class: "card" }, h("h3", null, "Message to the learner"), h("div", { class: "pre" }, r.learnerMessage || "(none yet)")));
    d.appendChild(h("div", { class: "card" }, h("h3", null, "History"), h("ol", { class: "hist" }, (r.history || []).map(function (e) {
      return h("li", null, fmt(e.at) + " - " + e.by + " - " + e.action + (e.note ? ": " + e.note : ""));
    }))));

    var msg = h("textarea", { "aria-label": "Message to the learner", placeholder: "Optional message to the learner (required for Reply). Plain text; blank lines separate paragraphs." });
    var status = h("p", { class: "status" });
    function act(action, confirmText) {
      return function () {
        if (confirmText && !confirm(confirmText)) return;
        status.textContent = "Working...";
        api("/v1/admin/reports/" + encodeURIComponent(r.id) + "/action", { method: "POST", body: { action: action, message: msg.value } })
          .then(function (res) { renderDetail(res); var p = $("detail").querySelector(".status"); if (p) p.textContent = "Done: " + action + "."; })
          .catch(function (e) { status.textContent = ""; status.appendChild(h("span", { class: "err" }, e.message)); if (e.data && e.data.errors) status.appendChild(h("ul", null, e.data.errors.map(function (x) { return h("li", null, x); }))); });
      };
    }
    d.appendChild(h("div", { class: "card" }, h("h3", null, "Actions"), msg,
      h("div", { class: "actions" },
        h("button", { class: "primary", onclick: act("approve", null), title: "Apply the proposed correction, or confirm the decision / that the item stands" }, rv.corrected && !rv.appliedRev && r.status !== "resolved" ? "Approve correction" : "Approve"),
        h("button", { class: "danger", onclick: act("revert", "Undo this correction and restore the previous version?"), title: "Restore the previous version" }, "Revert"),
        h("button", { onclick: act("release", null), title: "Return the question to the pool unchanged" }, "Release"),
        h("button", { onclick: act("keep-aside", null), title: "Keep the question out of new tests" }, "Keep aside"),
        h("button", { onclick: act("rerun", "Run the automatic review again on the current version?"), title: "Run the review again" }, "Re-run"),
        h("button", { onclick: act("reply", null), title: "Send the message above to the learner" }, "Reply")),
      status));
  }

  $("loginform").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var t = $("token").value.trim(); if (!t) return;
    setToken(t); $("token").value = "";
    api("/v1/admin/reports?status=open&limit=1").then(showApp).catch(function (e) { if (e.message !== "unauthorized") $("loginerr").textContent = e.message; });
  });
  $("signout").addEventListener("click", function () { showLogin(""); });
  window.addEventListener("hashchange", function () { if (token() && location.hash.length > 1 && location.hash.slice(1) !== state.current) openReport(location.hash.slice(1)); });
  if (token()) showApp(); else showLogin("");
})();
</script>
</body>
</html>`;
}
