/* cars.js — CARS trainer (#/cars) and the CARS reading-method guide (#/cars-method) for /mcat/.
 *   TBM.cars.TIPS           one-line tip per trap type
 *   TBM.cars.trapDashboard(stats) -> element      (also used on Progress)
 *   TBM.cars.trainerReport(session, results) -> element   (top of a trainer set's score report)
 * Trainer sets are sessions with mode "cars": one passage, phase "reading" first (reading clock), then the optional
 * main-idea gate, then the questions (answering clock), Section Review, score report with main idea / tone comparison and
 * the passage map. The daily passage is chosen from the date (TBM.store.carsDailyPid), the same for everyone that day.
 */
(function (root) {
  "use strict";
  var T = root.TBM, ui = T.ui, h = ui.h, V = T.views;
  function S() { return T.store; }

  var TIPS = {
    "extreme": "Absolute words (always, never, only, proves) need absolute support in the passage; the right answer is usually the softer version.",
    "out-of-scope": "If the passage never discusses it, the author cannot be said to believe it. Stay inside the author's topic and claims.",
    "true-but-irrelevant": "A choice can be accurate and still not answer the question asked. Reread the question stem before you pick.",
    "reversal": "Check direction: who causes what, who holds which view, and whether the author agrees or reports someone else.",
    "half-right": "Read every part of a choice. One wrong half makes the whole choice wrong.",
    "too-narrow": "For main-idea and purpose questions, the answer must cover the whole passage, not one paragraph or example.",
    "too-broad": "A choice that claims more than the passage argues (all art, every society) overshoots; match the author's scope.",
    "misread-detail": "Go back to the paragraph and check the exact words before you trust your memory of a detail.",
    "wrong-tone": "Match the author's strength of feeling: measured criticism is not contempt, and cautious approval is not enthusiasm.",
    "unsupported-inference": "An inference must follow from the text with little or no leap. If you need an extra assumption, it is not supported."
  };
  var TRAP_LABEL = function (k) { return (T.vx && T.vx.TRAP_LABEL && T.vx.TRAP_LABEL[k]) || k; };

  function trapDashboard(stats) {
    var box = h("section.tbm-card.tbm-trapdash", { "aria-labelledby": "tbm-trapdash-h" }, h("h2.tbm-h2", { id: "tbm-trapdash-h" }, "CARS trap dashboard"));
    var traps = stats.traps || {}, keys = Object.keys(traps).sort(function (a, b) { return traps[b] - traps[a]; });
    var total = keys.reduce(function (n, k) { return n + traps[k]; }, 0);
    if (!keys.length) box.appendChild(h("p.tbm-muted", null, "Every wrong CARS answer is tagged with the trap it fell for. Your tally appears here after your first CARS questions."));
    else box.appendChild(h("ul.tbm-traps", null, keys.map(function (k) {
      return h("li", null, h("div.tbm-traps__head", null, h("strong", null, TRAP_LABEL(k)), h("span.tbm-num", null, traps[k] + " (" + Math.round((traps[k] / total) * 100) + "% of misses)")),
        h("span.tbm-meter", { role: "img", "aria-label": Math.round((traps[k] / total) * 100) + " percent of wrong answers" }, h("span.tbm-meter__fill.is-low", { style: { width: Math.round((traps[k] / keys.reduce(function (m, x) { return Math.max(m, traps[x]); }, 0)) * 100) + "%" } })),
        h("p.tbm-small", null, TIPS[k] || ""));
    })));
    var qt = stats.qtypes || {}, qk = Object.keys(qt);
    if (qk.length) box.appendChild(T.vx.statTable("CARS accuracy by question type, weakest first", T.vx.mapRows(qt, T.vx.cap), { col: "Question type" }));
    box.appendChild(h("details", null, h("summary", null, "All trap types and how to beat them"),
      h("dl.tbm-dl", null, Object.keys(TIPS).map(function (k) { return [h("dt", null, TRAP_LABEL(k)), h("dd", null, TIPS[k])]; }))));
    return box;
  }

  function startTrainer(ctx, pid, daily) {
    var st = S(), qids = st.passageQids(pid);
    if (!qids.length) { ui.toast("That passage has no questions."); return; }
    T.vx.confirmReplaceActive().then(function (ok) {
      if (!ok) return;
      var o = st.carsOpts();
      T.vx.start({ mode: "cars", title: daily ? "CARS daily passage" : "CARS trainer passage", timed: false, tutor: false, size: qids.length, phase: "reading",
        opts: { daily: !!daily, dailyDate: daily ? st.dateStr() : null, gate: o.gate, predict: o.predict, budget: o.budget }, trainer: { readMs: 0, answerMs: 0 },
        sections: [{ sec: "cars", name: "CARS trainer", units: [{ pid: pid, qids: qids }], qids: qids, timeSec: 600 }] }, ctx);
    });
  }

  V.cars = {
    title: "CARS trainer",
    render: function (r, p, ctx) {
      r.appendChild(T.vx.pageHead("CARS trainer", "Daily, deliberate CARS practice: read with a clock, state the main idea before the questions, then check your reasoning against the passage map and the traps you fell for.", null));
      r.appendChild(h("p", null, "New to the method? ", h("a", { href: "#/cars-method" }, "Read the evidence-based CARS reading guide"), " first (10 minutes)."));
      var main = h("div.tbm-stack");
      r.appendChild(main);
      ctx.loading(main);
      // Left open past midnight, the page would offer yesterday's passage: re-check the date when the tab comes back.
      var shownDate = S().dateStr(), doc = root.document;
      function recheck() {
        if (doc.visibilityState === "hidden" || !ctx.isCurrent() || S().dateStr() === shownDate) return;
        ctx.go("/cars", { replace: true });
      }
      doc.addEventListener("visibilitychange", recheck);
      root.addEventListener("focus", recheck);
      function off() { doc.removeEventListener("visibilitychange", recheck); root.removeEventListener("focus", recheck); }
      return S().ensure(["cars"]).then(function () {
        if (!ctx.isCurrent()) return off;
        ui.clear(main);
        shownDate = S().dateStr();
        var st = S(), pid = st.carsDailyPid(), done = st.carsDailyDone(), streak = st.carsStreak(), best = st.carsBest();
        var o = st.carsOpts();
        var grid = h("div.tbm-grid2");
        var dp = pid ? st.getPassage(pid) : null;
        var daily = h("section.tbm-card.tbm-daily", { "aria-labelledby": "tbm-daily-h" },
          h("h2.tbm-h2", { id: "tbm-daily-h" }, "Today's passage"),
          h("p.tbm-big", null, streak + (streak === 1 ? " day" : " days"), h("span.tbm-muted", null, " streak · best " + Math.max(best, streak))),
          dp ? h("p", null, (dp.subject === "cars-humanities" ? "Humanities" : "Social sciences") + " · " + st.passageQids(pid).length + " questions · target about 10 minutes (3–4 reading).") : h("p.tbm-muted", null, "No CARS passages in the bank yet."),
          done ? h("p.tbm-ok", null, "Done today ✓. Come back tomorrow to keep your streak.") : h("p", null, "Everyone gets the same passage today. Do it to keep your streak."),
          h("div.tbm-row", null,
            dp ? h("button.tbm-btn.tbm-btn--primary", { type: "button", onclick: function () {
              if (st.dateStr() !== shownDate || st.carsDailyPid() !== pid) { ui.toast("It is a new day: here is today's passage."); ctx.go("/cars", { replace: true }); return; }
              startTrainer(ctx, pid, true);
            } }, done ? "Do it again" : "Start today's passage") : null,
            h("button.tbm-btn.tbm-btn--secondary", { type: "button", onclick: function () {
              var all = st.passages("cars").filter(function (x) { return st.passageQids(x.id).length; });
              var fresh = all.filter(function (x) { return !st.passageSeen(x.id) && x.id !== pid; });
              var pool = fresh.length ? fresh : all;
              if (!pool.length) return;
              startTrainer(ctx, pool[Math.floor(Math.random() * pool.length)].id, false);
            } }, "Practice another passage")));
        grid.appendChild(daily);
        var optsBox = h("section.tbm-card", { "aria-labelledby": "tbm-topt-h" }, h("h2.tbm-h2", { id: "tbm-topt-h" }, "Trainer options"));
        [["gate", "Main-idea check before the questions", "After reading, write the main idea in one sentence and pick the tone; then the questions unlock."],
          ["predict", "Predict first", "Answer choices stay hidden until you choose Show choices, so you form your own answer first."],
          ["budget", "Highlight budget hint", "A hint if you highlight more than about 15% of a passage."]].forEach(function (x) {
          var id = "tbm-opt-" + x[0];
          var c = h("input", { type: "checkbox", id: id, checked: !!o[x[0]] });
          c.addEventListener("change", function () { var u = {}; u[x[0]] = c.checked; st.setCarsOpts(u); ui.announce(x[1] + (c.checked ? " on" : " off")); });
          optsBox.appendChild(h("div.tbm-toggle", null, c, h("label", { for: id }, h("strong", null, x[1]), h("span.tbm-small.tbm-block", null, x[2]))));
        });
        optsBox.appendChild(h("p.tbm-small.tbm-muted", null, "Every trainer passage records reading time and answering time separately. Rereading is always allowed: going back is part of good reading."));
        grid.appendChild(optsBox);
        main.appendChild(grid);
        main.appendChild(trapDashboard(st.stats()));
        main.appendChild(h("section.tbm-card", null, h("h2.tbm-h2", null, "Full CARS practice"),
          h("p", null, "Ready for stamina? A full CARS section is 9 passages and 53 questions in 90 minutes; a half section is 5 passages in about 50 minutes."),
          h("div.tbm-row", null, h("a.tbm-btn.tbm-btn--secondary", { href: "#/section?s=cars&len=half" }, "Half-length CARS"), h("a.tbm-btn.tbm-btn--secondary", { href: "#/section?s=cars" }, "Full CARS section"))));
        return off;
      }, function (e) { off(); throw e; });
    }
  };

  function trainerReport(s, res) {
    var st = S(), tr = s.trainer || {}, pid = s.sections[0].units[0].pid, p = st.getPassage(pid);
    var box = h("section.tbm-card.tbm-trainrep", { "aria-labelledby": "tbm-trainrep-h" }, h("h2.tbm-h2", { id: "tbm-trainrep-h" }, "Your reading, step by step"));
    var read = tr.readMs || 0, gate = tr.gateMs || 0, answer = tr.answerMs || 0, total = read + gate + answer;
    var readMsg = read < 150000 ? "Fast. If you missed questions, slow down and summarize each paragraph." : read <= 255000 ? "On target (about 3–4 minutes)." : "Slower than the 3–4 minute target. Speed comes from practice and better answering, not from skimming.";
    var totMsg = total <= 630000 ? "Within the ~10 minutes per passage you have on test day." : "Over the ~10 minutes per passage you have on test day (90 minutes for 9 passages).";
    box.appendChild(h("div.tbm-tiles", null,
      h("div.tbm-stat", null, h("span.tbm-stat__v", null, ui.fmtClock(read)), h("span.tbm-stat__l", null, "reading (target 3:00–4:00)")),
      gate ? h("div.tbm-stat", null, h("span.tbm-stat__v", null, ui.fmtClock(gate)), h("span.tbm-stat__l", null, "main idea and tone")) : null,
      h("div.tbm-stat", null, h("span.tbm-stat__v", null, ui.fmtClock(answer)), h("span.tbm-stat__l", null, "answering (target ~6:00–7:00)")),
      h("div.tbm-stat", null, h("span.tbm-stat__v", null, ui.fmtClock(total)), h("span.tbm-stat__l", null, "total (target ~10:00)"))));
    box.appendChild(h("p", null, h("strong", null, "Reading: "), readMsg, " ", h("strong", null, "Total: "), totMsg));
    if (p && p.map) {
      var cmp = h("div.tbm-compare");
      cmp.appendChild(h("div.tbm-compare__col", null, h("h3.tbm-h3", null, "Your main idea"), h("p", null, tr.mainIdea ? tr.mainIdea : h("span.tbm-muted", null, "(main-idea check was off)")),
        h("p", null, h("strong", null, "Your tone: "), tr.tone || "–")));
      cmp.appendChild(h("div.tbm-compare__col", null, h("h3.tbm-h3", null, "Passage map"), h("p", null, p.map.mainIdea), h("p", null, h("strong", null, "Tone: "), p.map.tone || "–")));
      box.appendChild(cmp);
      if (tr.tone) {
        var check = h("div.tbm-row.tbm-selfcheck", { role: "group", "aria-label": "Did your tone match?" }, h("span", null, "Did your tone match? "));
        [["yes", "Yes"], ["close", "Close"], ["no", "No"]].forEach(function (x) {
          var b = h("button.tbm-btn.tbm-btn--sm." + (tr.toneCheck === x[0] ? "tbm-btn--primary" : "tbm-btn--secondary"), { type: "button", "aria-pressed": String(tr.toneCheck === x[0]) }, x[1]);
          b.addEventListener("click", function () {
            tr.toneCheck = x[0]; s.trainer = tr; st.saveSession(s);
            Array.prototype.forEach.call(check.querySelectorAll("button"), function (y) { var on = y === b; y.setAttribute("aria-pressed", String(on)); y.classList.toggle("tbm-btn--primary", on); y.classList.toggle("tbm-btn--secondary", !on); });
            ui.announce("Saved.");
          });
          check.appendChild(b);
        });
        box.appendChild(check);
        box.appendChild(h("p.tbm-small.tbm-muted", null, "No automatic grading of what you wrote: compare it honestly. A good main idea names the topic, the author's position and its limits."));
      }
      var mapView = h("div.tbm-mapview");
      mapView.appendChild(T.exam.passageEl(p, "Passage map: what each paragraph does", {}, { map: true }));
      box.appendChild(h("details.tbm-mapdetails", { open: true }, h("summary", null, "Passage map, next to each paragraph"), mapView));
    }
    return box;
  }

  /* ---------- the method guide ---------- */
  V["cars-method"] = {
    title: "How to read for CARS: an evidence-based method",
    render: function (r) {
      r.appendChild(T.vx.pageHead("How to read for CARS: an evidence-based method", "What reading research says works, turned into a plan for 90 minutes and 9 passages.", h("a", { href: "#/cars" }, "CARS trainer")));
      var toc = [["why", "Why speed reading will not save you"], ["active", "Read actively: a gist for every paragraph"], ["main", "Main idea and tone"], ["qtypes", "The question types and how to approach each"],
        ["traps", "The traps in wrong answers"], ["pacing", "Pacing plan"], ["daily", "A daily practice plan"], ["review", "How to review a missed question"], ["sources", "Sources"]];
      var nav = h("nav.tbm-toc", { "aria-label": "On this page" }, h("ol", null, toc.map(function (t) { return h("li", null, h("a", { href: "#/cars-method", "data-target": t[0], onclick: function (e) { e.preventDefault(); var el = document.getElementById("cm-" + t[0]); if (el) { el.scrollIntoView(); el.focus({ preventScroll: true }); } } }, t[1])); })));
      function sec(id, title) { var kids = Array.prototype.slice.call(arguments, 2); return h("section.tbm-prose__sec", null, h("h2.tbm-h2", { id: "cm-" + id, tabindex: "-1" }, title), kids); }
      var Q = [
        ["Main idea", "Which choice best states the central thesis?", "Use your own one-sentence summary as the filter. Reject choices that fit only one paragraph (too narrow) or claim more than the author does (too broad)."],
        ["Author's attitude / tone", "The author's attitude toward X is best described as…", "Find the opinion words (unfortunately, arguably, naive, admirable). Match strength: cautious approval is not enthusiasm."],
        ["Function of a detail", "The author mentions X most likely in order to…", "Ask what job the sentence does for the argument: an example, a concession, a counterpoint, evidence for a claim."],
        ["Meaning in context", "As used in paragraph 3, the word X means…", "Reread the sentence and the one before it. The everyday meaning of the word is often the trap."],
        ["Inference", "The passage suggests / implies that…", "The right answer follows from the text with almost no leap. If you need an extra assumption, it is wrong."],
        ["Strengthen / weaken", "Which finding would most weaken the author's claim that…?", "Name the claim and its reason first. The answer attacks (or supports) the link between them, not a side detail."],
        ["Apply to a new situation", "The author would most likely say that a new case…", "Carry the author's principle, not your own opinion, to the new case. Ask: what would this author say?"],
        ["Analogy", "Which situation is most similar to…?", "Describe the relationship in the passage in abstract words (a tool replaces the skill it was meant to support), then find the same structure."],
        ["Assumption", "The author's argument assumes that…", "An unstated premise the argument needs. Test: if it were false, would the argument fall apart?"]
      ];
      var traps = Object.keys(TIPS).map(function (k) { return h("li", null, h("strong", null, TRAP_LABEL(k) + ". "), TIPS[k]); });
      r.appendChild(h("div.tbm-prose.tbm-card", null,
        h("p", null, "CARS (Critical Analysis and Reasoning Skills) gives you 9 passages and 53 questions in 90 minutes. The passages are humanities and social-science essays of about 500 to 600 words, and everything you need is in them: no outside knowledge is tested. About 30% of questions test comprehension (main idea, meaning, purpose), about 30% reasoning within the text (how claims are supported, what follows from them) and about 40% reasoning beyond the text (applying the author's ideas, judging new information)."),
        nav,
        sec("why", "Why speed reading will not save you",
          h("p", null, "A major review of the research (Rayner, Schotter, Masson, Potter & Treiman, 2016) found a real trade-off between speed and accuracy: no training reliably doubles reading speed while keeping comprehension. Eye movements take only a small share of reading time, so training your eyes is not the lever. What speed-reading courses actually teach is skimming, which keeps the gist of easy text and loses detail and inferences. CARS mostly tests inference and reasoning, exactly what skimming loses."),
          h("p", null, "Apps that flash one word at a time are worse: they stop you from going back. When rereading was blocked in a study by Schotter, Tran and Rayner (2014), comprehension fell. Going back to reread a sentence is part of good reading, and this trainer never blocks it."),
          h("p", null, "What does make reading faster with comprehension intact: vocabulary, familiarity with the kinds of topics, and a lot of practice with dense prose. For most students, most of the time lost on CARS goes to the questions, not the reading, so better elimination saves more minutes than reading faster.")),
        sec("active", "Read actively: a gist for every paragraph",
          h("p", null, "Reviews of reading-comprehension instruction, notably the National Reading Panel (2000), find consistent gains from three habits: identifying the main idea, summarizing, and checking your own understanding as you read, with moderate improvements when several strategies are taught together. Those studies mostly involve school-age readers, so for adult test takers this is a sensible extrapolation rather than a proven effect. On CARS this becomes a mental passage map:"),
          h("ul", null, h("li", null, "After each paragraph, say in a few words what it does: \"P2: gives the critics' view\", \"P4: author's rebuttal with an example\"."),
            h("li", null, "Track who says what. Mixing up the author's view with a view the author reports is one of the most common errors."),
            h("li", null, "Mark contrast words (however, yet, but) and concessions (admittedly, of course): the author's real claim usually follows them."),
            h("li", null, "Highlight sparingly: names, contrasts and strong opinions. Highlighting on its own is a weak learning technique (Dunlosky et al., 2013), and heavy highlighting costs time.")),
          h("p", null, "Do not read the questions first or read only the first and last paragraphs: many questions depend on the whole argument.")),
        sec("main", "Main idea and tone",
          h("p", null, "Before you look at the first question, state the main idea in one sentence: the topic, the author's position, and any limit on it. Then name the tone: strongly or mildly positive, neutral and explanatory, ambivalent, mildly or strongly critical. The trainer's main-idea check makes you do this, then shows the passage map for comparison."),
          h("p", null, "Tone lives in word choice. Words like \"unfortunately\", \"naive\", \"admirably\" or \"arguably\" tell you more about the author than any single claim.")),
        sec("qtypes", "The question types and how to approach each",
          h("p", null, "For every type: predict an answer from the passage before reading the choices, then eliminate any choice with any wrong part. (Predicting is a way of testing your own understanding; it has not been studied on CARS itself.)"),
          h("div.tbm-tablewrap", null, h("table.tbm-table", null, h("caption", null, "CARS question types"),
            h("thead", null, h("tr", null, h("th", { scope: "col" }, "Type"), h("th", { scope: "col" }, "Typical question"), h("th", { scope: "col" }, "How to approach it"))),
            h("tbody", null, Q.map(function (x) { return h("tr", null, h("th", { scope: "row" }, x[0]), h("td", null, x[1]), h("td", null, x[2])); }))))),
        sec("traps", "The traps in wrong answers",
          h("p", null, "Wrong answers are built to be tempting in predictable ways. Every CARS question here labels each wrong choice with its trap, and the trap dashboard counts the ones you fall for."),
          h("ul", null, traps)),
        sec("pacing", "Pacing plan",
          h("ul", null, h("li", null, "About 10 minutes per passage: roughly 3 to 4 minutes reading and 6 to 7 minutes answering."),
            h("li", null, "Checkpoints: about 30 minutes used after passage 3, about 60 minutes after passage 6."),
            h("li", null, "Stuck on one question for about 2 minutes? Eliminate what you can, choose the best remaining answer, flag it, move on."),
            h("li", null, "Never leave a blank: every question counts the same and there is no penalty for guessing."),
            h("li", null, "Skip a whole passage only if you are behind at a checkpoint and the passage is unusually dense; come back to it at the end."))),
        sec("daily", "A daily practice plan",
          h("ul", null, h("li", null, "Every day: one passage (the trainer's daily passage keeps a streak). Early on, untimed and slow; then timed with the 10-minute target."),
            h("li", null, "Review for as long as you practiced. Reviewing is where the learning happens."),
            h("li", null, "Two or three times a week: a timed set of 3 passages (30 minutes) or a half-length section. Before test day: full 9-passage sections."),
            h("li", null, "Read dense prose outside practice too (long-form essays on history, philosophy, art, economics). Fluency with this kind of text is what makes reading faster."),
            h("li", null, "Spread practice out. Spaced practice (Cepeda et al., 2008) and practice that mixes problem types (Rohrer, Dedrick & Stershic, 2015) beat cramming one type in one sitting, even though they feel harder. The interleaving study was about mathematics, so mixing CARS question types is an extrapolation from it."))),
        sec("review", "How to review a missed question",
          h("ol", null, h("li", null, "Before reading the explanation, reread the question and find the evidence yourself (the review screen marks the evidence paragraphs)."),
            h("li", null, "Say why the right answer is right and why your answer is wrong, in your own words."),
            h("li", null, "Name the cause: did you misread the passage, misread the question, fall for a trap (which one?), or run out of time?"),
            h("li", null, "Write a one-line rule you will use next time, then retest the question in a few days (Retest, or the spaced review queue). Testing yourself again beats rereading (Roediger & Karpicke, 2006). A useful rule of thumb from research on successive relearning (Rawson & Dunlosky, 2022) is to get it right on about three separate days; it is a guideline, not a hard threshold."),
            h("li", null, "Also review correct answers you guessed: a lucky guess is not yet a skill."))),
        sec("sources", "Sources",
          h("ul.tbm-small", null,
            h("li", null, "Rayner, Schotter, Masson, Potter & Treiman (2016). Review of speed reading and reading comprehension."),
            h("li", null, "Schotter, Tran & Rayner (2014). Blocking rereading (regressions) during reading reduces comprehension."),
            h("li", null, "National Reading Panel (2000). Teaching children to read: reports of the subgroups (comprehension strategy instruction; mostly school-age readers)."),
            h("li", null, "Dunlosky, Rawson, Marsh, Nathan & Willingham (2013). Review of ten learning techniques (practice testing and spacing rated high; highlighting low)."),
            h("li", null, "Roediger & Karpicke (2006). Retrieval practice versus restudying."),
            h("li", null, "Cepeda, Vul, Rohrer, Wixted & Pashler (2008). Spacing gaps and retention."),
            h("li", null, "Rohrer, Dedrick & Stershic (2015). Interleaved practice improves mathematics learning. Journal of Educational Psychology."),
            h("li", null, "Rawson & Dunlosky (2022). Successive relearning."),
            h("li", null, "Question-type and pacing guidance follows the AAMC's published description of CARS (its three skills and their shares) and the consensus advice of high scorers; it has not been tested in controlled studies on CARS itself.")),
          h("p", null, h("a.tbm-btn.tbm-btn--primary", { href: "#/cars" }, "Open the CARS trainer")))));
    }
  };

  T.cars = { TIPS: TIPS, trapDashboard: trapDashboard, trainerReport: trainerReport, startTrainer: startTrainer };
})(window);
