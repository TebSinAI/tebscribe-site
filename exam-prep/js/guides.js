/* guides.js — subject study guides for the exam pages (/pance/, /abim/, ...).
 * Classic deferred script, loaded after store.js, app.js, exam.js, views.js and learn.js. Styles: guides.css (tbg-*).
 * All text goes through textContent (ui.el). No innerHTML.
 *
 * Data: data/guides.json = { version, updated, guides: [{ system, overview, mustKnow: [str], mnemonics: [memory aid as
 *   in a question's explanation.mnemonic], tools: [{ kind: "table", title, headers, rows } | { kind: "algorithm",
 *   title, steps }], traps: [str] }] }. One guide per subject (store system id). Original text, drafted with AI and
 *   awaiting physician review, like the questions.
 *
 * Views:
 *   guides  #/guides            every subject with the learner's accuracy in it, weakest first once there is data
 *           #/guides/<system>   one guide: overview, must-know facts (tick off what you know), memory aids,
 *                               compare tables and decision pathways, common traps, and buttons that start a test
 *                               of this subject (all, unused, or only the ones answered wrong)
 * The ticks are a per-device convenience kept in localStorage E.prefix + "ui.guides" ({ <system>: [fact indexes] }).
 * TBQ.guides = { load() -> Promise<{ bySystem }>, href(systemId) -> "#/guides/<id>" }
 */
(function () {
  "use strict";
  var E = (typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : {}).TB_EXAM;   // this page's exam settings (<page>/exam.js, written by _tools/exam-prep/build.mjs)
  var T = (window.TBQ = window.TBQ || {}), ui = T.ui;
  if (!ui) return;
  var h = ui.el, KEY = E.prefix + "ui.guides", MIN_N = 8, cache = null;

  function S() { return T.store; }
  function plural(n, w) { return n + " " + (n === 1 ? w : w + "s"); }
  function ticks() { try { var v = JSON.parse(localStorage.getItem(KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
  function saveTicks(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* convenience only */ } }
  function load() {
    if (cache) return cache;
    cache = fetch(E.data + "guides.json").then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(function (d) {
      var by = {};
      (d && Array.isArray(d.guides) ? d.guides : []).forEach(function (g) { if (g && typeof g.system === "string") by[g.system] = g; });
      return { bySystem: by };
    });
    cache.catch(function () { cache = null; });
    return cache;
  }
  function href(id) { return "#/guides/" + encodeURIComponent(id); }
  function systems() { try { return S().taxonomy().systems; } catch (e) { return []; } }
  function stat(id) {
    var c = S().counts({ step: E.id, systems: [id] });
    return { total: c.total, used: c.used, wrong: c.incorrect, unused: c.unused, acc: c.used ? c.correct / c.used : null };
  }
  function start(ctx, opts) {
    var r = S().createSession(opts);
    if (!r || !r.ok) { ui.toast((r && r.message) || "The test could not be started.", { kind: "error" }); return; }
    ctx.go("/exam/" + r.session.id);
  }
  function accChip(st) {
    if (!st.used) return h("span.tbq-chip", null, "Not started");
    var pct = Math.round(st.acc * 100) + "% correct";
    if (st.used < MIN_N) return h("span.tbq-chip", null, pct + " (" + plural(st.used, "question") + ")");
    return h("span.tbq-chip.tbq-chip--" + (st.acc < 0.6 ? "bad" : st.acc < 0.75 ? "warn" : "ok"), null, pct);
  }
  function failed(root, retry) {
    root.appendChild(h("div.tbq-page.tbq-stack--lg", null, h("h1.tbq-h1", null, "Study guides"),
      ui.banner("warning", "The study guides could not be loaded. Check your connection and try again."),
      h("div.tbq-row", null, h("button.tbq-btn.tbq-btn--primary", { type: "button", onclick: retry }, "Try again"))));
  }

  /* ───────────── #/guides ───────────── */
  function renderList(root, ctx, data) {
    var pg = h("div.tbq-page.tbq-page--wide.tbq-stack--lg");
    root.appendChild(pg);
    var rows = systems().map(function (s) { return { s: s, st: stat(s.id), g: data.bySystem[s.id] }; }).filter(function (r) { return r.g; });
    var seen = rows.filter(function (r) { return r.st.used >= MIN_N; });
    var weak = seen.slice().sort(function (a, b) { return a.st.acc - b.st.acc; }).slice(0, 3).filter(function (r) { return r.st.acc < 0.75; });
    pg.appendChild(h("header.tbq-stack--sm", null,
      h("p.tbq-crumb", null, h("a", { href: "#/home" }, "← Home")),
      h("h1.tbq-h1", null, "Study guides"),
      h("p.tbq-lede", null, "One guide for each subject on the exam: the facts to know cold, memory aids, compare tables, decision pathways and the traps that catch people. Read a guide, then test the subject straight away."),
      h("p.tbq-small.tbq-muted", null, "Written for this site and drafted with AI. Awaiting physician review, like the questions. For study only.")));
    if (weak.length) {
      pg.appendChild(h("section.tbq-card.tbg-weak", { "aria-labelledby": "tbg-weak-h" },
        h("h2.tbq-h2#tbg-weak-h", null, "Start with your weakest subjects"),
        h("p.tbq-small.tbq-muted", null, "From your answers so far (subjects with at least " + MIN_N + " answered questions)."),
        h("ul.tbg-weak__list", null, weak.map(function (r) {
          return h("li", null, h("a", { href: href(r.s.id) }, r.s.label), " ", accChip(r.st));
        }))));
    }
    pg.appendChild(h("ul.tbg-grid", { "aria-label": "Subjects" }, rows.map(function (r) {
      var done = (ticks()[r.s.id] || []).length, n = (r.g.mustKnow || []).length;
      return h("li", null, h("a.tbq-card.tbq-card--link.tbg-card", { href: href(r.s.id) },
        h("span.tbg-card__t", null, r.s.label),
        h("span.tbg-card__m", null, accChip(r.st), r.st.wrong ? h("span.tbq-chip.tbq-chip--warn", null, r.st.wrong + " to retest") : null),
        h("span.tbq-small.tbq-muted", null, plural(r.st.total, "question") + " · " + plural((r.g.mnemonics || []).length, "memory aid") + (n ? " · " + done + " of " + n + " facts ticked" : ""))));
    })));
  }

  /* ───────────── #/guides/<system> ───────────── */
  function toolNode(t) {
    if (!t || typeof t !== "object") return null;
    if (t.kind === "table" && Array.isArray(t.headers) && Array.isArray(t.rows)) {
      return h("div.tbg-tool", null, h("div.tbq-table-wrap", { tabindex: "0", role: "region", "aria-label": String(t.title || "Table") },
        h("table.tbq-table", null, h("caption", null, String(t.title || "")),
          h("thead", null, h("tr", null, t.headers.map(function (x) { return h("th", { scope: "col" }, String(x)); }))),
          h("tbody", null, t.rows.map(function (r) {
            return h("tr", null, (Array.isArray(r) ? r : []).map(function (c, i) { return i === 0 ? h("th", { scope: "row" }, String(c)) : h("td", null, String(c)); }));
          })))));
    }
    if (t.kind === "algorithm" && Array.isArray(t.steps)) {
      return h("div.tbg-tool.tbg-algo", null, h("h3.tbg-algo__h", null, String(t.title || "Decision pathway")),
        h("ol.tbg-algo__steps", null, t.steps.map(function (s) { return h("li", null, String(s)); })));
    }
    return null;
  }
  function renderOne(root, ctx, data, id) {
    var list = systems(), sys = list.filter(function (s) { return s.id === id; })[0], g = data.bySystem[id];
    if (!sys || !g) return false;
    var pg = h("div.tbq-page.tbq-stack--lg.tbg-one");
    root.appendChild(pg);
    var st = stat(id), label = sys.label;
    function test(pool, n, what) {
      return function () { start(ctx, { step: E.id, systems: [id], pool: pool, mode: "tutor", count: n, label: label + (what ? " · " + what : ""), source: "system" }); };
    }
    function b(text, kind, fn, off) { var x = h("button.tbq-btn.tbq-btn--" + kind, { type: "button", onclick: fn }, text); if (off) x.disabled = true; return x; }
    function actions() {
      return h("div.tbq-row.tbg-actions", null,
        b("Test this subject (" + Math.min(10, st.total) + ")", "primary", test("all", Math.min(10, st.total), ""), !st.total),
        b("Retest only what I got wrong (" + st.wrong + ")", "secondary", test("incorrect", st.wrong, "wrong answers"), !st.wrong),
        b("Questions I have not seen (" + st.unused + ")", "secondary", test("unused", Math.min(20, st.unused), "new questions"), !st.unused));
    }
    pg.appendChild(h("header.tbq-stack--sm", null,
      h("p.tbq-crumb", null, h("a", { href: "#/guides" }, "← All study guides")),
      h("h1.tbq-h1", null, label),
      h("div.tbq-row", null, accChip(st), h("span.tbq-chip.tbq-chip--draft", null, "Draft: awaiting physician review")),
      g.overview ? h("p.tbq-lede", null, String(g.overview)) : null,
      actions()));

    /* what this exam stresses in the subject */
    var focus = g.focus && Array.isArray(g.focus[E.audience]) ? g.focus[E.audience] : [];
    if (focus.length) pg.appendChild(h("section.tbq-card.tbg-sec", { "aria-labelledby": "tbg-focus-h" }, h("h2.tbq-h2#tbg-focus-h", null, "Where to focus for " + E.the),
      h("ul.tbg-traps__list", null, focus.map(function (t) { return h("li", null, String(t)); }))));

    /* must-know facts, with ticks */
    var facts = Array.isArray(g.mustKnow) ? g.mustKnow : [];
    if (facts.length) {
      var all = ticks(), mine = Array.isArray(all[id]) ? all[id].slice() : [], count = h("p.tbq-small.tbq-muted", { "aria-live": "polite" });
      var drawCount = function () { count.textContent = mine.length + " of " + facts.length + " ticked. Tick a fact when you can say it without looking."; };
      drawCount();
      pg.appendChild(h("section.tbq-card.tbg-sec", { "aria-labelledby": "tbg-facts-h" },
        h("h2.tbq-h2#tbg-facts-h", null, "Must-know facts"), count,
        h("ul.tbg-facts", null, facts.map(function (f, i) {
          var cb = h("input", { type: "checkbox", id: "tbg-f" + i });
          cb.checked = mine.indexOf(i) > -1;
          cb.addEventListener("change", function () {
            mine = mine.filter(function (x) { return x !== i; }); if (cb.checked) mine.push(i);
            var v = ticks(); v[id] = mine; saveTicks(v); drawCount();
          });
          return h("li", null, cb, h("label", { for: "tbg-f" + i }, String(f)));
        }))));
    }
    var mns = (Array.isArray(g.mnemonics) ? g.mnemonics : []).map(function (m) { return T.explainParts ? T.explainParts.memoryAid(m, "h3") : null; }).filter(Boolean);
    if (mns.length) pg.appendChild(h("section.tbq-card.tbg-sec", { "aria-labelledby": "tbg-mn-h" }, h("h2.tbq-h2#tbg-mn-h", null, "Memory aids"), h("div.tbg-mns", null, mns)));
    var tools = (Array.isArray(g.tools) ? g.tools : []).map(toolNode).filter(Boolean);
    if (tools.length) pg.appendChild(h("section.tbq-card.tbg-sec", { "aria-labelledby": "tbg-tools-h" }, h("h2.tbq-h2#tbg-tools-h", null, "Compare tables and decision pathways"), tools));
    var traps = Array.isArray(g.traps) ? g.traps : [];
    if (traps.length) pg.appendChild(h("section.tbq-card.tbg-sec.tbg-traps", { "aria-labelledby": "tbg-traps-h" }, h("h2.tbq-h2#tbg-traps-h", null, "Common traps"),
      h("ul.tbg-traps__list", null, traps.map(function (t) { return h("li", null, String(t)); }))));

    var i = list.map(function (s) { return s.id; }).indexOf(id), prev = list[i - 1], next = list[i + 1];
    pg.appendChild(h("section.tbg-sec", { "aria-label": "Practice this subject" }, h("h2.tbq-h2", null, "Now test it"),
      h("p.tbq-muted", null, "Testing yourself right after reading is what makes the facts stay."), actions()));
    pg.appendChild(h("nav.tbq-row.tbg-pager", { "aria-label": "Other study guides" },
      prev && data.bySystem[prev.id] ? h("a.tbq-btn.tbq-btn--quiet", { href: href(prev.id) }, "← " + prev.label) : null,
      next && data.bySystem[next.id] ? h("a.tbq-btn.tbq-btn--quiet", { href: href(next.id) }, next.label + " →") : null,
      h("button.tbq-btn.tbq-btn--quiet", { type: "button", onclick: function () { window.print(); } }, "Print this guide")));
    return true;
  }

  T.guides = { load: load, href: href };
  T.register("guides", {
    title: function (params) {
      var id = params.args && params.args[0], s = id && systems().filter(function (x) { return x.id === id; })[0];
      return s ? s.label + " study guide" : "Study guides";
    },
    nav: "guides",
    render: function (root, params, ctx) {
      return load().then(function (data) {
        if (!ctx.isCurrent()) return;
        var id = params.args && params.args[0];
        if (id && renderOne(root, ctx, data, id)) return;
        if (id) { ctx.go("/guides"); return; }
        renderList(root, ctx, data);
      }, function () {
        if (ctx.isCurrent()) failed(root, function () { ctx.go(params.path); });
      });
    }
  });
})();
