# Exam pages for PAs, NPs and internal medicine residents

`/pance/`, `/panre/`, `/aanp-fnp/`, `/ancc-fnp/`, `/im-ite/`, `/abim/` and the list at `/exams/`.

One engine (`exam-prep/js`, `exam-prep/css`, copied from `/surgery/` and made configurable) runs every page. A page is
a small generated folder: `index.html`, `exam.js` (its settings), `sw.js` and `manifest.webmanifest`. Each exam keeps
its own progress (`tbx.<exam>.v1.*`) and its own offline caches (`tbx-<exam>-*`).

| To change | Edit | Then |
|---|---|---|
| Exam facts, wording, block layout, outline weights | `_tools/exam-prep/exams.mjs` | `node _tools/exam-prep/build.mjs` |
| Subjects and question types | `_tools/exam-prep/taxonomy.mjs` | build |
| New questions | `exam-prep/data/<pool>/<subject>.json` | build |
| Which USMLE questions are reused | `_tools/exam-prep/picks-*.json` | build (writes `<subject>-2.json`) |
| Study guides | `_tools/exam-prep/guides/<pool>/<subject>.json` | build (writes `guides.json`) |
| Engine code or styles | `exam-prep/js`, `exam-prep/css` | bump `VERSION` in `exam-prep/sw-core.js`, `APP_VERSION` in `js/feedback.js`, `ASSET_V` in `build.mjs`; build |

A new exam for the same readers is one more entry in `exams.mjs`. Checks:

    node _tools/exam-prep/build.mjs && node tests/check-exam-prep.mjs && node tests/exam-prep.test.mjs

Writing rules: `AUTHORING.md`. Must-know ticks in a guide are saved by position: add new facts at the end.

## Pools

`pn` serves the PA and NP exams (`exams` on each question says which), `im` serves the internal medicine exams.
Questions in `<subject>.json` were written for these pages; `<subject>-2.json` comes from the Step 2 CK and Step 3 bank.
A fix to a reused question belongs in `IMG/practice/data/`, then build.

An exam simulation draws each subject in the share the published outline gives it (`drawByOutline` in `store.js`). The
two FNP outlines are by task, not body system, so those simulations draw evenly from the bank.

## Exam facts (checked December 25, 2026)

| Exam | Layout | Source |
|---|---|---|
| PANCE | 300 questions, 5 x 60 in 60 min, 45 min breaks; blueprint of January 2025; pass 350 | nccpa.net (blueprint read directly; test-day and score pages through search summaries, the site blocks automated reading) |
| PANRE | 240 questions, 4 x 60 in 60 min, 45 min breaks; blueprint of January 2023; pass 379 | nccpa.net (same) |
| AANP FNP | 150 questions (135 scored), 3 h; assess 32, diagnose 27, plan 27, evaluate 15 | NPCB (formerly AANPCB) FNP candidate handbook, June 2026 |
| ANCC FNP | 175 questions (150 scored), 3.5 h; outline of October 30, 2026 | nursingworld.org |
| IM-ITE | 300 questions (260 scored), 6 x 50 in 70 min | acponline.org. The 100 minutes of breaks in our simulation is our own setting |
| ABIM | up to 240 questions, 4 sessions of up to 60, 100 min breaks | abim.org certification blueprint. Two hours per session is our own setting |

Not built: adult-gerontology NP exams (AGPCNP, AGACNP), whose NPCB outline changes on January 1, 2027.
