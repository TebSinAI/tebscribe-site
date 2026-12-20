# MCAT practice: authoring and maintenance

The free MCAT practice app lives at `/mcat/` (with `/MCAT/` redirecting to it). It is a static app: no build step, no login, progress in the browser under `tbm:` localStorage keys.

## Data
- `mcat/data/mcat-<section>-<n>.json`: `{ "passages": [...], "questions": [...] }`, one file per batch. Sections: `cp`, `cars`, `bb`, `ps`.
- `mcat/data/manifest.json`: rebuilt with `node tests/mcat-build-manifest.mjs` after any data change.
- Validate with `node tests/check-mcat-qbank.mjs` (whole bank + manifest) or pass file paths. It must report 0 failing.

### Rules the validator enforces
- Passage ids `mp-<section>-NNN`, question ids `mc-<section>-NNN`, unique across the bank.
- CARS passages 450–700 words with 5–7 questions; science passages 200–600 words with 4–7 questions.
- Every passage has a `map` (main idea, tone for CARS, one line per paragraph).
- Exactly 4 choices, A–D. No letter may be the answer in more than 36% of a file.
- Full explanation: summary, why the answer is right, why each wrong choice is wrong, pearl, 3–6 high-yield points, a memory aid, and review refs. CARS questions also need `ref` (paragraph numbers), `qtype` and a trap label for each wrong choice.
- No HTML, and no names of commercial prep products or official practice products.

### Rules the validator does not enforce (check by hand)
- Everything is original: no copied or closely paraphrased published items, passages or famous textbook examples.
- Arithmetic must be doable without a calculator.
- The correct choice should not stand out as the longest. The current bank keeps it within 1.15× the longest wrong choice.
- Science facts and calculations must be checked by a second reader.

## How the current bank was made (December 2026)
902 questions in 141 passages (two batches), drafted with AI assistance from a written brief. Every file then went to an independent second reader, who redid the calculations, checked keys and evidence references, and fixed problems. A final pass evened out answer-choice lengths. Status is `draft-ai` on every item until a content expert reviews it.

## App versioning
When shell files change, bump these together:
- `SHELL` in `mcat/sw.js`
- the version string in `mcat/js/report.js`
- the `?v=` numbers on the script and link tags in `mcat/index.html`

## Analytics
`mcat/js/analytics.js` sends allowlisted GA4 events (`mcat_*`, content group `mcat_practice`), and only after consent. It sends no personal data, no free text and no answer content. Tests: `node tests/mcat-analytics.test.mjs`, `node tests/mcat-store.test.mjs`.

## Scoring
The app deliberately does not show a predicted 472–528 score. Practice items aren't calibrated against real test takers. It shows percent correct by section, subject, skill, CARS question type and trap type, and points students to the AAMC's own practice exams for a score estimate.
