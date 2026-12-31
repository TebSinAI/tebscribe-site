# EM Boards Practice: question authoring

Bank for `/em/`, written-boards practice for emergency physicians. Files live in `em/data/*.json`. Each file is a JSON array of
questions. Check a file with `node tests/check-em-qbank.mjs em/data/<file>.json`; check the whole bank with no arguments.

## Originality (non-negotiable)

- Every question, explanation and memory aid is written from scratch. Nothing is copied or paraphrased from any question bank,
  review book, textbook, board sample item, website or video.
- Do not reuse the two sample items the board publishes (massive lower GI bleeding source; counting fractured hand bones).
- Never name a prep product, review book, textbook or course. Refer to concepts, not sources. `refs` entries read like
  "Review: tension pneumothorax recognition and needle decompression".
- No images. When a stimulus (ECG, radiograph, CT, ultrasound, photo of a rash) matters, describe the finding in words in the
  stem, the way a radiologist or cardiologist would read it ("The ECG shows a regular wide-complex rhythm at 180/min ...").
  Do not give away the diagnosis in that description when the diagnosis is what is being asked.
- Medical content must reflect current, mainstream emergency medicine practice (as of 2026). When guidance has changed,
  teach the current standard. Avoid trick questions and controversial "gotchas".

## Exam the bank imitates (format only)

The written certifying exam for emergency medicine is about 305 single-best-answer questions, given in two sessions of
3 hours 10 minutes with a one-hour break. Every question has five options, A to E. Content follows the 20 categories of the
published model of emergency medicine practice, with acuity frames (critical about 30%, emergent 40%, lower acuity 21%,
none 9%), and at least 8% pediatric and 6% geriatric questions.

House style that mirrors the real exam:

- Mostly clinical vignettes (about 75%): age, sex, setting, presenting complaint, focused history, vital signs, key exam
  findings and any results. Keep vignettes tight: 50 to 120 words is typical; a few longer ones with labs are fine.
- About 25% short direct questions with no vignette ("What is the most common ...", "Which finding best distinguishes ...").
- Leads are plain questions: "What is the most likely diagnosis?", "What is the most appropriate next step in management?",
  "Which of the following is the most appropriate initial treatment?", "What is the most likely cause of this patient's
  hypotension?" Every lead ends with `?` (or `:` for completion style).
- Exactly five options. List them in alphabetical order, or in natural order when they are numbers, doses or times.
  Options are short (usually 1 to 6 words), parallel in form, and all plausible. No "all of the above" / "none of the above".
  No absolute giveaways ("always", "never") in only one option.
- One clearly best answer that an experienced emergency physician would agree on.

## Question shape

```json
{
  "id": "em-card-f1-001",
  "step": "qe",
  "system": "cardiovascular",
  "discipline": "treatment",
  "topic": "Unstable SVT with hypotension",
  "difficulty": 2,
  "tags": ["form-1", "acuity-critical", "svt", "cardioversion"],
  "stem": "A 54-year-old woman ...",
  "lead": "What is the most appropriate next step in management?",
  "choices": [{"id":"A","text":"Adenosine 6 mg IV"}, {"id":"B","text":"..."}, {"id":"C","text":"..."}, {"id":"D","text":"..."}, {"id":"E","text":"..."}],
  "answer": "C",
  "explanation": {
    "summary": "Educational objective in one or two sentences (min 30 chars).",
    "correct": "Why the answer is right: mechanism, decision rule, thresholds (min 150 chars). Plain text, \n\n between paragraphs.",
    "distractors": {"A": "Why A is wrong here, and when it would be right (min 25 chars).", "B": "...", "D": "...", "E": "..."},
    "pearl": "One-line take-home.",
    "highYield": ["3 to 6 bullet facts, 15-240 chars each, no duplicates"],
    "mnemonic": {"type": "rule", "source": "original", "text": "short cue", "meaning": "15-400 char explanation"}
  },
  "refs": ["Review: synchronized cardioversion for unstable tachycardia"],
  "status": "draft-ai"
}
```

Field rules (enforced by the checker):

- `id`: lowercase, `[a-z0-9-]`, unique across the bank. Use `em-<area>-f<form>-<nnn>`.
- `step`: always `"qe"`.
- `system`: one of `presentations`, `abdominal-gi`, `cardiovascular`, `cutaneous`, `endocrine`, `environmental`, `heent`,
  `hematologic`, `immune`, `infectious`, `musculoskeletal`, `nervous`, `ob-gyn`, `psychobehavioral`, `renal-gu`, `thoracic`,
  `toxicologic`, `trauma`, `procedures`, `other` (the 20 model categories, in order).
- `discipline` (the physician task tested): `stabilization`, `diagnosis`, `studies` (choosing or interpreting tests),
  `treatment` (therapeutics and pharmacotherapy), `disposition` (consultation, admission, discharge, follow-up, prevention),
  `systems` (prehospital, disaster, legal, ethics, documentation, team and department operations).
- `difficulty`: 1 easy, 2 moderate, 3 hard. Aim for roughly 25% / 50% / 25%.
- `tags`: kebab-case. Exactly one form tag (`form-1` or `form-2`, the full practice exam the question belongs to) and
  exactly one acuity tag (`acuity-critical`, `acuity-emergent`, `acuity-lower`, `acuity-none`). Add `peds` for patients
  under 18 and `geriatric` for 65 and older. Add 1 to 3 topic tags.
- `explanation.mnemonic` is optional. If present it must be genuinely helpful and not repeat another question's aid.
  Types: acronym (with `meaning` as an array, one entry per letter), phrase, image, story, rule, contrast.
  `source`: `classic` for a widely taught aid, `original` for a new one.
- Plain text only, no HTML. Use `\n\n` for paragraph breaks. Write units the usual way (mg/dL, mm Hg, /min, °C).
- `status`: `"draft-ai"` until a physician reviews it.
- Within a file, no single answer letter may be correct in more than 34% of questions. Aim for an even spread of A to E.
