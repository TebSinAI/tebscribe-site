# Writing questions for /IMG/practice/

Each file in `IMG/practice/data/` (except `manifest.json` and `labs.json`) is a JSON array of questions.
Validate with `node tests/check-qbank.mjs path/to/file.json` (one file) or `node tests/check-qbank.mjs` (whole bank).
After adding a file, list it in `data/manifest.json` with its question count.

## Rules

- Every question is original. Never copy or paraphrase a question from a commercial bank, an NBME form, the
  Free 120 or a recalled exam item. Do not name prep products.
- Plain text only (no HTML, no Markdown). Paragraph breaks are `\n\n`.
- One best answer. The stem must be answerable before reading the choices (cover-the-options rule).
  No "all of the above", "none of the above", "except" or negatively phrased leads.
- Choices are homogeneous (all diagnoses, or all drugs, or all next steps), similar in length, and in a logical
  or alphabetical order. The correct answer must not be the longest choice by habit. Spread correct answers
  across letters (the validator fails a file where one letter is correct more than 34% of the time).
- Vignette order: age, sex, setting, chief complaint and duration, history, medications, vitals, exam, labs,
  imaging. U.S. conventional units, with SI in parentheses for labs where IMGs commonly learn SI
  (glucose, creatinine, calcium, bilirubin, cholesterol, hemoglobin).
- Prefer stable, well-established facts. Where an answer depends on a guideline that changes (screening ages,
  blood pressure targets, vaccine schedules), name the guideline body and year in the explanation.
- `status` is `"draft-ai"` until a physician has checked the item, then `"physician-reviewed"`.

## Shape

```json
{
  "id": "s1-cardio-001",
  "step": "step1",
  "system": "cardio",
  "discipline": "pathology",
  "topic": "Aortic stenosis",
  "difficulty": 2,
  "tags": ["murmurs"],
  "stem": "A 72-year-old man comes to the office because of ...\n\nHis temperature is ...",
  "table": { "caption": "Laboratory studies", "headers": ["Test", "Result"], "rows": [["Hemoglobin", "9.1 g/dL"]] },
  "lead": "Which of the following is the most likely diagnosis?",
  "choices": [ { "id": "A", "text": "..." }, { "id": "B", "text": "..." }, { "id": "C", "text": "..." }, { "id": "D", "text": "..." }, { "id": "E", "text": "..." } ],
  "answer": "C",
  "explanation": {
    "summary": "One or two sentences: the educational objective (what this question tests).",
    "correct": "Why the right answer is right, tied to the clues in the stem (150+ characters).",
    "distractors": { "A": "Why A is wrong and when it WOULD be right.", "B": "...", "D": "...", "E": "..." },
    "pearl": "One memorable high-yield takeaway.",
    "imgNote": "Optional. U.S.-practice context an international graduate may not have met.",
    "highYield": [
      "Required, 3-6 points. Each one is a fact worth memorizing, short enough to read in one breath.",
      "Cover the tested concept and the facts that separate it from the closest distractors.",
      "Arrow style is fine: \"Crescendo-decrescendo murmur louder with Valsalva -> HCM, not aortic stenosis\"."
    ],
    "mnemonic": {
      "type": "acronym",
      "source": "classic",
      "text": "MUDPILES",
      "meaning": ["Methanol", "Uremia", "Diabetic ketoacidosis", "Propylene glycol", "Iron or isoniazid", "Lactic acidosis", "Ethylene glycol", "Salicylates"],
      "note": "Optional, one line: how to use it or what it leaves out."
    }
  },
  "glossary": [ { "term": "ED", "plain": "Emergency department (the hospital's emergency room)." } ],
  "refs": ["Review: valvular heart disease, systolic murmurs and dynamic maneuvers"],
  "status": "draft-ai"
}
```

- `step`: `step1` | `step2ck` | `step3`. Step 3 items also carry the tag `step3-fip` (Foundations of Independent
  Practice: day 1) or `step3-acm` (Advanced Clinical Medicine: day 2).
- `system`: `general` (foundational science: biochemistry, genetics, cell biology, general pharmacology and
  microbiology) | `immune-heme` | `neuro-psych` | `msk-skin` | `cardio` | `resp` | `renal` | `gi` | `repro`
  (reproductive, breast, pregnancy) | `endo` | `multisystem` | `biostats` (biostatistics, epidemiology,
  study interpretation) | `ethics` (ethics, communication, patient safety, quality, U.S. health system)
- `discipline`: `anatomy` | `physiology` | `biochem-genetics` | `pathology` | `pharmacology` | `microbiology` |
  `immunology` | `behavioral` | `biostats` | `ethics-communication` | `patient-safety` | `medicine` | `surgery` |
  `pediatrics` | `obgyn` | `psychiatry` | `emergency` | `preventive`
- `difficulty`: 1 (most prepared test-takers get it), 2, 3 (hard)
- `tags`: kebab-case; use `img-focus` on items in areas international graduates most often report as weak
  (ethics, communication, U.S. health system, patient safety, biostatistics, drug ads and abstracts)
- `explanation.highYield` is required for every question in the shipped bank (3-6 points, 15-240 characters each).
  It is what the learner should remember: the tested fact, the discriminating facts against the distractors, and
  one neighbouring fact that is commonly tested with it. Do not repeat the stem; do not add guideline numbers that
  change.
- **Originality and copyright (applies to everything).** Every stem, choice, explanation, high-yield point and
  memory aid is written for this bank. Never copy or paraphrase text, questions, tables, images or memory aids from
  commercial prep books, question banks, courses or apps, and never name them. A memory aid may be labelled
  `"classic"` only if it is a short generic acronym or saying that is widely used across medical teaching and not
  tied to one commercial product (for example MUDPILES, SPIKES, ABCDE); anything you know mainly from one
  commercial source, or are unsure about, is replaced with an original aid. Facts are not owned by anyone; wording,
  illustrations and creative mnemonics can be.
- `explanation.mnemonic` is optional, but aim to give almost every question one memory technique. Types:
  `acronym` (letters must match `meaning` entries), `phrase` (a short saying), `image` (a picture to imagine),
  `story` (a two- or three-sentence scene linking the facts), `rule` (a rule of thumb or number pattern, e.g.
  "rule of 2s"), `contrast` (a side-by-side "X versus Y" distinction in one or two sentences). For every type but
  `acronym`, `meaning` is the 15-400 character explanation. Add one only where it genuinely helps. `source: "classic"` for a widely used
  mnemonic, `"original"` for one written for this question. `type: "acronym"` needs `meaning` as a list whose
  first letters spell `text` (the validator checks this); `"phrase"` and `"image"` need `meaning` as a sentence
  explaining what the phrase or picture stands for. Every element must be medically correct and current; leave
  out a classic mnemonic that contains an outdated item. No crude, sexual or demeaning mnemonics, and avoid puns
  that only work for native English speakers.
- `table` and `glossary` and `imgNote` are optional. Every glossary `term` must appear verbatim in the stem.
  Use the glossary for U.S. abbreviations, idioms and culture-specific terms (ED, PCP, OTC, "pack-years",
  "health care proxy", "Medicaid"), not for medical vocabulary a physician already knows.
