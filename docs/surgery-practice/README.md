# ABSITE Practice (/surgery/)

A free practice app for general surgery residents preparing for the ABS In-Training Examination. It is a copy of
the engine in `/IMG/practice/` with its own subject list, question bank, exam screen and storage, so the two apps
never share data: storage keys start with `tbsg.v1.`, caches with `tbsg-`.

ABSITE® is a registered trademark of the American Board of Surgery, Inc., which is not affiliated with and does
not sponsor or endorse this site. No ABS logo, seal, sample question or legal wording is used anywhere.

## What the exam looks like, and where that comes from

| Fact | Source (checked 2026-12-16) |
|---|---|
| About 250 multiple-choice questions, two 2.5-hour sessions; session 1 cannot be reopened; one optional break of up to 45 minutes | absurgery.org, In-Training Exams page |
| About 80% clinical management, 20% applied science; category weights | ABS content outline PDF (GS-ITE, updated 01/2021) |
| Screen layout: time remaining and "Go to Question" list on top; Help, Pause, Lab Values, Review, Mark, Previous, Next below; review screen; strikeout by right-click | ABS "Guide for the In-Training Examinations Sample Test" |
| Scores: percent correct and a standard score, no percentiles since January 2025, no passing score | absurgery.org |

`surgery/data/manifest.json` holds the exam layout (`exam.absite`) and the blueprint mapping. `surgery/js/sim.js`
draws the exam screen: our own colours, icons and wording in the official layout.

## Subjects (store `system` ids)

fluids-nutrition, heme-wound, infection, periop, critical-care, trauma-burns, onc-transplant, stats-ethics,
abdomen-hernia, hpb, foregut, colorectal, breast, skin-soft, endocrine, vascular, peds-thoracic.

`discipline`: applied-science, diagnosis, management, operative, complications.

## Writing questions

The rules in `docs/usmle-practice/AUTHORING.md` apply, with these changes: `step` is `"absite"`; systems and
disciplines as above; exactly five choices; no `imgNote`; never name a prep product, review book or textbook.
Every question is original and stays `"status": "draft-ai"` until a surgeon has checked it.

    node tests/check-surgery-qbank.mjs                      # whole bank + manifest
    node tests/check-surgery-qbank.mjs surgery/data/x.json  # one file

## Study guides

`surgery/data/guides.json` has one guide per subject (overview, must-know facts, memory aids, compare tables and
decision pathways, common traps). `surgery/js/guides.js` shows them at `#/guides` and `#/guides/<system>`, with
buttons that start a test of that subject, of its unseen questions, or of only the ones answered wrong.

Ticks on must-know facts are saved by position, so add new facts at the end of a guide's list and do not reorder
or delete existing ones. Version 2 of the file (524 facts, 194 memory aids, 134 tables and pathways, 205 traps)
covers the 817-question bank.

## Not switched on

Email sign-up and sync across devices are off here until the tebIQ service has a list for this app. Progress is
saved in the browser; Settings has backup export and import.

## Analytics

Same consent-gated Google Analytics 4 property as the rest of the site. The page view carries
`content_group: "absite_practice"`. Events are the practice app's allowlist (`surgery/js/analytics.js`), with
`step: "absite"`: `practice_test_start`, `practice_start`, `practice_complete` and the others listed in
`docs/usmle-practice/analytics.md`. No answers, emails or free text are sent.

## Bank size

817 questions in 45 files (December 2026): the first 14 sets of 20 plus 31 "second sets" written from topic lists
that do not overlap the first sets. Every set had an independent second read, and a cross-file pass replaced
questions that repeated a teaching point. Three full 250-question simulations can be taken without a repeated
question (unseen questions are served first). All questions remain `draft-ai` until a surgeon reviews them.
