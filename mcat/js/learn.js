/* learn.js — Learn: high-yield facts and memory aids (#/learn) for /mcat/.
 *   #/learn                       subjects, with card counts, due and learned
 *   #/learn?s=<subject>&m=cards   flashcards (front: topic + memory aid; back: what it means + high-yield facts)
 *   #/learn?s=<subject>&m=speed   speed review: due cards first, then new ones; "Knew it" / "Not yet" feed spaced review
 *                                 (1, 3, 7, 14, 30 days; learned after 3 correct recalls on separate days, then kept on 14- and 30-day reviews). A "Not yet"
 *                                 card comes back later in the same run until you know it once.
 *   #/learn?s=<subject>&m=guide   study guide from data/guides.json, only if that file exists (it is optional; the
 *                                 manifest says so with "guides": true, which tests/mcat-build-manifest.mjs writes)
 * Cards are built from the questions' explanation.highYield and explanation.mnemonic (one card per question).
 */
(function (root) {
  "use strict";
  var T = root.TBM, ui = T.ui, h = ui.h, V = T.views;
  function S() { return T.store; }
  var guidesP = null;
  function loadGuides() {
    // Only asked for when data/manifest.json says it exists ("guides": true, written by tests/mcat-build-manifest.mjs).
    if (!guidesP) guidesP = S().loadManifest().then(function (m) {
      if (!m || !m.guides) return null;
      return fetch("data/guides.json", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : null; });
    }).catch(function () { return null; });
    return guidesP;
  }
  function guideFor(g, subject) {
    if (!g) return null;
    var list = Array.isArray(g) ? g : Array.isArray(g.guides) ? g.guides : null;
    if (list) return list.filter(function (x) { return x && (x.subject === subject || x.id === subject || x.system === subject); })[0] || null;
    if (g.subjects && g.subjects[subject]) return g.subjects[subject];
    return g[subject] || null;
  }
  // Renders any JSON shape as headings, paragraphs and lists (text only).
  function renderAny(v, depth) {
    depth = depth || 0;
    if (v == null) return null;
    if (typeof v === "string" || typeof v === "number") return h("p", null, String(v));
    if (Array.isArray(v)) {
      if (v.every(function (x) { return typeof x === "string" || typeof x === "number"; })) return h("ul", null, v.map(function (x) { return h("li", null, String(x)); }));
      return h("div", null, v.map(function (x) { return renderAny(x, depth + 1); }));
    }
    if (typeof v === "object") {
      var title = v.title || v.heading || v.name || null;
      var box = h("div.tbm-guide__part", null, title ? h(depth < 1 ? "h2.tbm-h2" : "h3.tbm-h3", null, String(title)) : null);
      Object.keys(v).forEach(function (k) {
        if (k === "title" || k === "heading" || k === "name" || k === "id" || k === "subject" || k === "system" || k === "status") return;
        var val = v[k];
        if (typeof val === "string" && !/^(text|body|summary|intro|content)$/i.test(k)) box.appendChild(h("p", null, h("strong", null, k.replace(/[-_]/g, " ") + ": "), val));
        else box.appendChild(renderAny(val, depth + 1));
      });
      return box;
    }
    return null;
  }

  function frontOf(q) {
    var mn = q.explanation.mnemonic;
    return h("div.tbm-fc__front", null,
      h("p.tbm-fc__topic", null, T.ui.rich(q.topic)),
      mn ? h("p.tbm-fc__mn", null, T.ui.rich(mn.text)) : h("p.tbm-fc__mn", null, "What are the key facts?"),
      mn ? h("p.tbm-small.tbm-muted", null, mn.type === "acronym" ? "Memory aid: acronym. What does each letter stand for?" : "Memory aid. What does it mean?") : null);
  }
  function backOf(q) {
    var ex = q.explanation, mn = ex.mnemonic;
    return h("div.tbm-fc__back", null,
      mn ? (Array.isArray(mn.meaning) ? h("ul.tbm-fc__acr", null, mn.meaning.map(function (m) { return h("li", null, h("strong", null, m.charAt(0)), T.ui.rich(m.slice(1))); })) : h("p", null, T.ui.rich(mn.meaning))) : null,
      mn && mn.note ? h("p.tbm-small", null, T.ui.rich(mn.note)) : null,
      h("p.tbm-label", null, q.step === "cars" ? "Reading-strategy points" : "High-yield"),
      h("ul", null, ex.highYield.map(function (x) { return h("li", null, T.ui.rich(x)); })),
      ex.pearl ? h("p.tbm-small", null, h("strong", null, "Take-home: "), T.ui.rich(ex.pearl)) : null);
  }

  V.learn = {
    title: "Learn: high-yield facts and memory aids",
    keepScroll: false,
    render: function (r, p, ctx) {
      var subject = p.query.s || null, mode = p.query.m || "cards";
      var main = h("div.tbm-stack");
      r.appendChild(main);
      ctx.loading(main);
      return Promise.all([S().ensure(), loadGuides()]).then(function (res) {
        if (!ctx.isCurrent()) return;
        ui.clear(main);
        var g = res[1];
        if (!subject || !S().SUBJECTS[subject]) return overview(r, main, g);
        if (mode === "guide") return guide(r, main, subject, g);
        if (mode === "speed") return speed(r, main, subject, ctx);
        return cards(r, main, subject);
      });
    }
  };

  function overview(r, main, g) {
    r.insertBefore(T.vx.pageHead("Learn: high-yield facts and memory aids", "Flashcards built from every explanation. Speed review schedules what you do not know yet: 1, 3, 7, 14, 30 days; three correct recalls on separate days and a card is learned (it still comes back for the 14- and 30-day reviews)."), main);
    var st = S(), d = st.today();
    var grid = h("div.tbm-subjects");
    Object.keys(st.SUBJECTS).forEach(function (k) {
      var cs = st.cardsFor(k); if (!cs.length) return;
      var due = 0, learned = 0, seen = 0;
      cs.forEach(function (q) { var c = st.cardState(q.id); if (!c) return; seen++; if (c.learned) learned++; if (c.due <= d) due++; });
      var gd = guideFor(g, k);
      grid.appendChild(h("article.tbm-card.tbm-subject", null,
        h("h2.tbm-h3", null, st.SUBJECTS[k]),
        h("p.tbm-small", null, cs.length + " cards · " + seen + " seen · " + due + " due · " + learned + " learned"),
        h("span.tbm-meter", { role: "img", "aria-label": Math.round((learned / cs.length) * 100) + " percent learned" }, h("span.tbm-meter__fill.is-ok", { style: { width: Math.round((learned / cs.length) * 100) + "%" } })),
        h("div.tbm-row", null,
          h("a.tbm-btn.tbm-btn--primary.tbm-btn--sm", { href: "#/learn?s=" + k + "&m=speed" }, "Speed review"),
          h("a.tbm-btn.tbm-btn--secondary.tbm-btn--sm", { href: "#/learn?s=" + k + "&m=cards" }, "Browse cards"),
          gd ? h("a.tbm-btn.tbm-btn--quiet.tbm-btn--sm", { href: "#/learn?s=" + k + "&m=guide" }, "Study guide") : null)));
    });
    if (!grid.childNodes.length) main.appendChild(h("p.tbm-muted", null, "No cards yet: the question bank is empty."));
    main.appendChild(grid);
    main.appendChild(h("p.tbm-small.tbm-muted", null, "Memory aids marked \"classic\" are well-known ones; the rest are original. Mnemonics help with lists and arbitrary facts; for understanding, answering questions (retrieval practice) does more."));
  }

  function cards(r, main, subject) {
    var st = S(), cs = st.cardsFor(subject), i = 0, flipped = false;
    r.insertBefore(T.vx.pageHead(st.SUBJECTS[subject] + ": cards", "Think of the answer, then flip the card.", h("a", { href: "#/learn" }, "Learn")), main);
    var box = h("div.tbm-fc", { "aria-live": "polite" });
    var count = h("p.tbm-small.tbm-muted");
    var flip = h("button.tbm-btn.tbm-btn--primary", { type: "button" }, "Show answer");
    var prev = h("button.tbm-btn.tbm-btn--secondary", { type: "button" }, "Previous");
    var next = h("button.tbm-btn.tbm-btn--secondary", { type: "button" }, "Next");
    function draw() {
      ui.clear(box);
      var q = cs[i];
      count.textContent = "Card " + (i + 1) + " of " + cs.length + ". Keys: Space flips, arrows move.";
      box.appendChild(frontOf(q));
      if (flipped) box.appendChild(backOf(q));
      flip.textContent = flipped ? "Hide answer" : "Show answer";
      flip.setAttribute("aria-expanded", String(flipped));
      prev.disabled = i === 0; next.disabled = i >= cs.length - 1;
    }
    flip.addEventListener("click", function () { flipped = !flipped; draw(); });
    prev.addEventListener("click", function () { if (i > 0) { i--; flipped = false; draw(); } });
    next.addEventListener("click", function () { if (i < cs.length - 1) { i++; flipped = false; draw(); } });
    main.appendChild(count);
    main.appendChild(box);
    main.appendChild(h("div.tbm-row", null, prev, flip, next, h("a.tbm-btn.tbm-btn--quiet", { href: "#/learn?s=" + subject + "&m=speed" }, "Speed review")));
    function onKey(e) {
      if (ui.anyDialogOpen() || /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || "")) return;
      if (e.key === " " && e.target.tagName !== "BUTTON" && e.target.tagName !== "A") { e.preventDefault(); flip.click(); }
      else if (e.key === "ArrowRight") next.click(); else if (e.key === "ArrowLeft") prev.click();
    }
    document.addEventListener("keydown", onKey);
    draw();
    return function () { document.removeEventListener("keydown", onKey); };
  }

  function speed(r, main, subject, ctx) {
    var st = S(), d = st.today(), all = st.cardsFor(subject);
    var due = [], fresh = [], later = [];
    all.forEach(function (q) { var c = st.cardState(q.id); if (!c) fresh.push(q); else if (c.due <= d) due.push(q); else later.push(q); });
    var queue = due.concat(fresh).slice(0, 30);
    var knew = 0, notYet = 0, tracked = false, shown = false;
    r.insertBefore(T.vx.pageHead(st.SUBJECTS[subject] + ": speed review", due.length + " due, " + fresh.length + " new. Up to 30 cards per run.", h("a", { href: "#/learn" }, "Learn")), main);
    if (!queue.length) {
      main.appendChild(h("div.tbm-card", null, h("p", null, "Nothing due in " + st.SUBJECTS[subject] + " today" + (later.length ? " (" + later.length + " cards are scheduled for later days)" : "") + "."), h("a.tbm-btn.tbm-btn--secondary", { href: "#/learn?s=" + subject + "&m=cards" }, "Browse the cards anyway")));
      return;
    }
    var box = h("div.tbm-fc", { "aria-live": "polite" });
    var progress = h("p.tbm-small.tbm-muted");
    var reveal = h("button.tbm-btn.tbm-btn--secondary", { type: "button" }, "Show answer");
    var yes = h("button.tbm-btn.tbm-btn--primary", { type: "button" }, "Knew it");
    var no = h("button.tbm-btn.tbm-btn--danger", { type: "button" }, "Not yet");
    var row = h("div.tbm-row", null, reveal, no, yes);
    function draw() {
      ui.clear(box);
      if (!queue.length) {
        row.hidden = true;
        progress.textContent = "";
        box.appendChild(h("div.tbm-fc__done", null, h("h2.tbm-h2", null, "Run complete"),
          h("p", null, "Knew it: " + knew + " · Not yet: " + notYet + ". Cards you did not know come back tomorrow; cards you knew come back after a longer gap."),
          h("div.tbm-row", null, h("a.tbm-btn.tbm-btn--primary", { href: "#/learn" }, "Back to subjects"), h("button.tbm-btn.tbm-btn--secondary", { type: "button", onclick: function () { ctx.go("/learn?s=" + subject + "&m=speed"); } }, "Another run"))));
        return;
      }
      var q = queue[0];
      progress.textContent = queue.length + " card" + (queue.length === 1 ? "" : "s") + " left in this run. Keys: Space shows the answer, K = knew it, J = not yet.";
      box.appendChild(frontOf(q));
      if (shown) box.appendChild(backOf(q));
      reveal.hidden = shown;
    }
    function grade(ok) {
      var q = queue.shift(); if (!q) return;
      st.cardGrade(q.id, ok);
      if (!tracked) { tracked = true; T.track && T.track("mcat_card_review", { subject: subject }); }
      if (ok) knew++; else { notYet++; queue.splice(Math.min(queue.length, 3), 0, q); }
      shown = false; draw();
    }
    reveal.addEventListener("click", function () { shown = true; draw(); yes.focus(); });
    yes.addEventListener("click", function () { grade(true); });
    no.addEventListener("click", function () { grade(false); });
    main.appendChild(progress); main.appendChild(box); main.appendChild(row);
    function onKey(e) {
      if (ui.anyDialogOpen() || /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || "")) return;
      if (e.key === " " && !shown && e.target.tagName !== "BUTTON") { e.preventDefault(); reveal.click(); }
      else if ((e.key === "k" || e.key === "K") && queue.length) grade(true);
      else if ((e.key === "j" || e.key === "J") && queue.length) grade(false);
    }
    document.addEventListener("keydown", onKey);
    draw();
    return function () { document.removeEventListener("keydown", onKey); };
  }

  function guide(r, main, subject, g) {
    var st = S(), gd = guideFor(g, subject);
    r.insertBefore(T.vx.pageHead(st.SUBJECTS[subject] + ": study guide", null, h("a", { href: "#/learn" }, "Learn")), main);
    if (!gd) { main.appendChild(h("p.tbm-muted", null, "There is no study guide for this subject yet.")); return; }
    main.appendChild(h("div.tbm-card.tbm-prose.tbm-guide", null, renderAny(gd, 0)));
  }
})(window);
