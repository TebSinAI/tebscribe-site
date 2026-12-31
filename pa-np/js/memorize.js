/* memorize.js — the "How to memorize for the PANCE and FNP exams" guide for /pa-np/ (route #/memorize).
 * Classic deferred script, loaded after app.js and views.js. No dependencies. Styles: learn.css (tbm-*).
 * Static, original text in plain English, with primary care examples. It names study methods, not studies, and makes
 * no promise about scores. Linked from Help, Settings, Home (quick start row), the High-yield review page and the
 * memory-aid card in explanations ("How to use memory aids" -> #/memorize?s=mnemonics).
 * Sections can be opened directly: #/memorize?s=<id> (ids in SECTIONS below).
 */
(function () {
  "use strict";
  var T = (window.TBQ = window.TBQ || {}), ui = T.ui;
  if (!ui) return;
  var h = ui.el;

  function p(text, cls) { return h("p" + (cls ? "." + cls.split(" ").join(".") : ""), null, text); }
  function ul(items) { return h("ul.tbm-list", null, items.map(function (x) { return h("li", null, x); })); }
  function inApp(items) {
    return h("div.tbm-app", null, h("h3.tbm-app__h", null, "In this app"), ul(items));
  }
  function a(text, href) { return h("a", { href: href }, text); }
  function strong(t) { return h("strong", null, t); }

  /* [id, title, () -> children] in reading order */
  var SECTIONS = [
    ["short", "The short version", function () {
      return [ul([
        [strong("Test yourself first, read second. "), "Answer questions, or try to say the answer out loud, before you look at notes."],
        [strong("Come back on a schedule. "), "Review a little every day, with longer gaps for what you know well."],
        [strong("Mix topics. "), "Mixed blocks feel harder than one topic at a time. That effort is part of how you learn to tell similar things apart."],
        [strong("Explain why. "), "For each question, say why the right answer is right and why each wrong answer is wrong."],
        [strong("Understand first, then add memory aids "), "for the facts that are hard to hold, such as lists and names."],
        [strong("Sleep, and study in short daily sessions. "), "A little every day works better than one long day each week."]
      ]), p("These are the methods with the strongest support from research on learning and memory. Research supports the methods; it cannot promise a result for one person or one exam.", "tbq-small tbq-muted")];
    }],
    ["recall", "1. Test yourself before you reread (active recall)", function () {
      return [
        p("Rereading notes and highlighting feel productive, because the page looks familiar. But recognizing a page is not the same as recalling a fact in an exam room. Pulling an answer out of your own memory, even when it is hard and even when you get it wrong, makes that memory stronger. Learning researchers call this retrieval practice, or the testing effect, and it is one of the best-supported study methods."),
        p("How to do it:"),
        ul(["Do questions before you read about a topic, not only after. A wrong answer followed by a good explanation is a strong lesson.",
          "Before you open the explanation, say your answer and your reason in one sentence.",
          "Close your notes and write down everything you remember about a topic. Then check what you missed.",
          "Turn facts into questions: not \"Succinylcholine can cause hyperkalemia\" but \"Which paralytic should you avoid in a patient with a major burn from last week, and why?\""]),
        inApp([["Every question is a recall test. Use ", strong("explanations after each question"), " when a topic is new, and explanations at the end when you want exam conditions."],
          [a("High-yield review", "#/highyield"), " collects the key points from questions you got wrong. Cover the points, try to recall them, then check."],
          ["The ", a("Study guides", "#/guides"), " have the must-know facts for each subject. Read a section, close it, and say back what you remember before you move on."]])
      ];
    }],
    ["spacing", "2. Space your reviews", function () {
      return [
        p("If you review something three times in one evening, you will remember it tomorrow and forget much of it next month. If you review it three times with gaps of days and then weeks, it stays much longer. This is the spacing effect. A good time to review is just before you would forget: it should feel a little hard."),
        ul(["Short and often beats long and rare.", "When a review feels easy, the next gap can be longer. When you get it wrong, bring it back soon."]),
        inApp([["Each answered question gets a date to come back: the next day after a miss, then after about a week, then longer and longer gaps. Open ", strong("Review due"), " on Home for a few minutes each day."],
          ["The ", a("Study plan", "#/plan"), " spreads the questions you have not seen over the days left before your exam."]])
      ];
    }],
    ["mixing", "3. Mix topics", function () {
      return [
        p("Studying one topic at a time (all of cardiology, then all of pulmonology) feels smooth. Mixing topics feels slower. But the exam is mixed, and in a mixed block you must first decide what kind of problem you are looking at. Practicing that decision is the point. Research on mixing (often called interleaving) supports it, especially for telling apart things that look alike: two causes of wide-complex tachycardia, two kinds of shock, two toxidromes."),
        p("Use single-topic tests when a topic is brand new or when you want to fix one weak area, then go back to mixed blocks."),
        inApp([["Tests are ", strong("Mixed"), " by default: the order avoids several questions from one subject in a row."],
          ["\"By subject\" and \"My weakest areas\" are there for focused work. Do them between mixed blocks, not instead of them."]])
      ];
    }],
    ["explain", "4. Explain why (elaboration and self-explanation)", function () {
      return [
        p("A fact connected to other facts is easier to find again. When you ask \"why?\" and \"how does this link to what I know?\", you build those connections. Explaining a step to yourself in your own words is called self-explanation; asking why a fact is true is called elaboration. Both have good support in learning research."),
        ul(["For every question, also the ones you got right: why is each wrong answer wrong? What one change in the case would make it the right answer?",
          "Link a fact to a mechanism. \"Ileal resection causes vitamin B12 deficiency\" sticks better once you can say where B12 is absorbed and what it must be bound to.",
          "Teach it: explain a topic out loud to a friend, a study group or an empty room, in simple words."]),
        inApp(["Each explanation says why the right answer is right and why each other choice is wrong, with your own wrong choice first. Read those lines before you look at the right answer's text.",
          "Write a short note on a question (the note button in a test) in your own words. Notes stay on this device."])
      ];
    }],
    ["pictures", "5. Pair words with pictures", function () {
      return [
        p("You remember better when an idea is stored both as words and as a picture. This idea is called dual coding. It works best with pictures that show meaning, such as a flow chart of a workup, a simple drawing of the biliary tree or the dermatomes of the leg, or a table that compares two diseases. Pretty decoration does not help."),
        ul(["Draw it yourself, badly, from memory. Then compare with a good source and fix it.",
          "Make comparison tables for look-alikes: columns for cause, key sign, first test, first treatment. The study guides have compare tables to start from.",
          "Say what the picture shows in one sentence. The words and the picture should explain each other."]),
        inApp(["Some memory aids in the explanations are images: a scene that holds the fact. Picture it clearly for a few seconds.",
          ["The ", a("Study guides", "#/guides"), " have compare tables and decision pathways for each subject. Cover one side of a table and fill it in from memory."]])
      ];
    }],
    ["mnemonics", "6. Mnemonics: useful, with limits", function () {
      return [
        p("A mnemonic is a memory hook: a short word, sentence or picture that helps you pull out facts you already understand. Mnemonics are well supported for lists, names and pairs of things, such as an antibiotic and its side effect. They do not replace understanding. A mnemonic for a list you cannot explain gives you letters without meaning."),
        h("div.tbq-table-wrap", null, h("table.tbq-table.tbm-table", null, h("caption", null, "Kinds of memory aid"),
          h("thead", null, h("tr", null, h("th", { scope: "col" }, "Kind"), h("th", { scope: "col" }, "Good for"), h("th", { scope: "col" }, "Watch out for"))),
          h("tbody", null, [
            ["Acronym (first letters spell a word)", "A short list where you need every item, such as the causes of an anion-gap acidosis.", "Long acronyms, letters that could mean many things, and lists where order or weight matters more than completeness."],
            ["Phrase or sentence", "Lists in a fixed order, or an item whose first letters do not make a word.", "Forgetting which word stands for which item. Keep the phrase short and odd."],
            ["Image", "One fact tied to a name, such as an eponymous sign and what it means.", "Vague images. Make it specific, a bit strange, and linked to the meaning."],
            ["Story", "A sequence or a group of linked facts, such as the steps of a workup or the features of one syndrome.", "Stories that grow so long that they take more effort than the facts."],
            ["Rule of thumb", "A pattern that is usually true, such as a typical first test.", "The exceptions. Exam questions often test the case where the rule fails."],
            ["Contrast pair", "Two things that are easy to mix up: which one has which sign.", "Learning only one side. Always say both halves of the contrast."]
          ].map(function (r) { return h("tr", null, h("th", { scope: "row" }, r[0]), h("td", { "data-label": "Good for" }, r[1]), h("td", { "data-label": "Watch out for" }, r[2])); })))),
        ul(["Understand the topic first. Then use a mnemonic for the part that is hard to hold.",
          "Your own mnemonics are often easier to remember than someone else's, because making one is itself a kind of elaboration.",
          "Test the mnemonic: a day later, can you expand every letter and say what it means?",
          "Use few. Hundreds of acronyms start to blur together."]),
        inApp(["Many explanations end with a memory aid: an acronym with each letter spelled out, a phrase, an image, a story, a rule of thumb or a contrast. \"Classic\" ones are widely used; the others were written for this app.",
          ["Memory aids from questions you missed are collected in ", a("High-yield review", "#/highyield"), ", and each study guide lists the memory aids for its subject."]])
      ];
    }],
    ["palace", "7. Memory palace for ordered lists", function () {
      return [
        p("The memory palace, or method of loci, is an old technique with good support in research for remembering lists in order. You walk through a place you know well, such as your home, and leave one vivid image at each spot. To recall the list, you walk through the place again in your mind."),
        h("ol.tbm-list", null,
          h("li", null, "Choose a route you know well: front door, hallway, kitchen, table, window."),
          h("li", null, "Turn each item into a strong, strange image, and put one image at each spot."),
          h("li", null, "Walk the route in your mind twice, then try it the next day.")),
        p("It takes practice, and it is best kept for a few lists that must be in order, such as the steps of a procedure or the order of a resuscitation algorithm. For most facts, plain recall and spacing are quicker.")
      ];
    }],
    ["chunking", "8. Chunking", function () {
      return [
        p("Working memory holds only a few things at once. Chunking means grouping many small facts into a few meaningful units. An experienced clinician does not see six separate findings; they see one pattern, such as \"heart failure\", that carries all six."),
        ul(["Group facts by mechanism: every cause of a non-anion-gap acidosis loses bicarbonate or gains chloride.",
          "Learn presentations as one picture: the classic patient, the key test and the first treatment together.",
          "Split long lists into groups of three or four, each with its own heading."]),
        inApp(["The high-yield points under each explanation are already chunked: three to six short lines per question. Review them as one unit."])
      ];
    }],
    ["sleep", "9. Sleep and short daily sessions", function () {
      return [
        p("Memories are strengthened during sleep, and a tired brain learns poorly. Sleep is part of studying, not time taken from it. Staying up late to study before an exam usually costs more than it gives. Clinical rotations and work do not always let you choose when you sleep, so protect the sleep you can."),
        ul(["Study a little every day, even 20 minutes on a busy day. It keeps reviews from piling up.",
          "Take short breaks in long sessions: for example, a few minutes after each block of 20 questions.",
          "Keep as regular a sleep time as your rotation or work schedule allows, especially in the weeks before the exam.",
          "Exercise and daylight help many people concentrate. Look after your health; it is part of your preparation."]),
        inApp(["Set a daily goal in Settings. The streak forgives one missed day per week, so a rest day does not break it."])
      ];
    }],
    ["week", "10. A sample week around rotations or work", function () {
      var rows = [
        ["Clinical days, before you start (10 to 15 min)", "Review due: the questions the app brings back today."],
        ["Clinical days, a lunch break (10 min)", "A 10-question micro-block, explanations at the end."],
        ["An evening (30 to 45 min)", "One 20-question block, timed. Then go through every explanation: say why each wrong answer is wrong. Add a note or a memory aid of your own for what you missed."],
        ["A day off (2 to 3 hours, with breaks)", "One study guide for a weak subject, then a timed block on it. Or one \"My weakest areas\" test, then a mixed block. As the exam gets closer, a longer exam simulation."],
        ["A tired day (30 min, light)", "High-yield review of the week's misses, then rest. Sleep comes first."]
      ];
      return [
        p("A plan for about 30 to 60 minutes on most days. Change the numbers to fit your schedule: consistency matters more than the size of one session, and a missed day in a busy week is normal."),
        h("div.tbq-table-wrap", null, h("table.tbq-table.tbm-table", null, h("caption", null, "Sample week"),
          h("thead", null, h("tr", null, h("th", { scope: "col" }, "When"), h("th", { scope: "col" }, "What"))),
          h("tbody", null, rows.map(function (r) { return h("tr", null, h("th", { scope: "row" }, r[0]), h("td", { "data-label": "What" }, r[1])); })))),
        ul(["Early in the year, use explanations after each question. Move toward timed blocks with explanations at the end as the exam gets closer (a full-length practice exam is worth doing at least twice: early to find weak areas and two to three weeks before the exam).",
          "If a week goes badly, do not try to catch up all at once. Do the reviews that are due and continue."]),
        h("div.tbq-row.tbm-noprint", null, h("a.tbq-btn.tbq-btn--primary", { href: "#/build" }, ui.icon("play", { size: 18 }), "Build a test"), h("a.tbq-btn.tbq-btn--secondary", { href: "#/plan" }, ui.icon("calendar", { size: 18 }), "Study plan"))
      ];
    }],
    ["evidence", "About the evidence", function () {
      return [
        p("The methods on this page (retrieval practice, spacing, mixing topics, elaboration and self-explanation, dual coding, mnemonics, the method of loci and chunking) come from decades of research in cognitive psychology and education. Most of that research was done with students and lab tasks, not with physicians or board exams. How much each method helps depends on the material and the person."),
        p("Use the page as a set of good habits, not a guarantee. This guide is not affiliated with any certifying board, and nothing here predicts an exam score.", "tbq-muted")
      ];
    }]
  ];

  function render(root, params, ctx) {
    var want = params.query && params.query.s, target = null;
    var pg = h("div.tbq-page.tbq-page--narrow.tbq-stack.tbq-stack--lg.tbm-page");
    pg.appendChild(h("p.tbq-crumb", null, h("a", { href: "#/help" }, "← Help"), " · ", h("a", { href: "#/highyield" }, "High-yield review"), " · ", h("a", { href: "#/guides" }, "Study guides")));
    pg.appendChild(h("header.tbq-stack--sm", null, h("h1.tbq-h1", null, "How to memorize for the PANCE and FNP exams"),
      p("Practical methods that learning research supports, in plain words, and how this app helps with each. About 10 minutes to read.", "tbq-muted"),
      h("div.tbq-row.tbm-noprint", null, h("button.tbq-btn.tbq-btn--secondary", { type: "button", onclick: function () { window.print(); } }, "Print this guide"))));
    var toc = h("ol.tbm-toc");
    pg.appendChild(h("nav.tbm-noprint", { "aria-label": "On this page" }, toc));
    SECTIONS.forEach(function (s) {
      var hd = h("h2.tbq-card__title", { id: "tbm-" + s[0], tabindex: "-1" }, s[1]);
      pg.appendChild(h("section.tbq-card.tbq-card--flat.tbq-stack.tbm-sec", { "aria-labelledby": "tbm-" + s[0] }, hd, s[2]()));
      toc.appendChild(h("li", null, h("button.tbm-toc__link", { type: "button", onclick: function () { hd.scrollIntoView({ block: "start" }); hd.focus({ preventScroll: true }); } }, s[1])));
      if (want === s[0]) target = hd;
    });
    pg.appendChild(p("PANCE is a registered trademark of the National Commission on Certification of Physician Assistants (NCCPA). ANCC is a registered trademark of the American Nurses Credentialing Center. Neither organization, nor the Nurse Practitioner Certification Board (NPCB), is affiliated with or sponsors or endorses this site.", "tbq-small tbq-muted"));
    root.appendChild(pg);
    if (target) setTimeout(function () { if (ctx.isCurrent()) { target.scrollIntoView({ block: "start" }); target.focus({ preventScroll: true }); } }, 60);
  }

  T.memorize = { sections: SECTIONS.map(function (s) { return { id: s[0], title: s[1] }; }) };
  T.views = T.views || {};
  T.views.memorize = { title: "How to memorize for the PANCE and FNP exams", nav: "help", render: render };
})();