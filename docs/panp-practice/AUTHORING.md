# PA & NP Boards Practice: question authoring

Bank for `/pa/` and `/np/`, certification-exam practice for physician assistants (PANCE) and family nurse practitioners (FNP). Files
live in `pa/data/pance-*.json` and `np/data/fnp-*.json`, each a JSON array of questions. Check a file with `node tests/check-panp-qbank.mjs pa/data/<file>.json`;
check the whole bank with no arguments.

## Originality (non-negotiable)

- Every question, explanation and memory aid is written from scratch. Nothing is copied or paraphrased from any question bank,
  review book, textbook, board sample item, practice exam, website or video.
- Do not reuse or imitate the retired sample items the PA certifying board publishes, or the NP boards' sample questions.
- Never name a prep product, review book, textbook or course. `refs` entries read like "Review: first-line therapy for
  uncomplicated hypertension".
- No images. Describe findings in words (an ECG, radiograph, rash or fundus finding) without giving away what is asked.
- Content reflects current mainstream US primary care and general medical practice (as of 2026): current screening intervals,
  vaccine schedules, first-line drugs and doses. When guidance has changed, teach the current standard. If unsure of a
  number, test the concept instead of the number. No trick questions.

## Exams the bank imitates (format only)

**PANCE** (step `pance`): 300 single-best-answer questions in 5 blocks of 60, 60 minutes per block, 45 minutes of total break
time. Two dimensions: medical content (cardiovascular 11%, dermatologic 4%, endocrine 6%, EENT 6%, GI/nutrition 8%,
genitourinary 4%, hematologic 5%, infectious 7%, musculoskeletal 8%, neurologic 7%, psychiatry/behavioral 7%, pulmonary 9%,
renal 5%, reproductive 7%, professional practice 6%) and task areas (history and physical exam 16%, diagnostic and laboratory
studies 10%, most likely diagnosis 18%, health maintenance/patient education/prevention 11%, clinical intervention 16%,
pharmaceutical therapeutics 15%, basic science concepts 8%). 12-15% of questions involve pediatric patients and 8-10% cover
general surgical topics. Five options, A to E.

**FNP** (step `fnp`): the two certifying boards give 150 questions in 3 hours (practice domains assess 32%, diagnose 27%,
plan 27%, evaluate 15%, across the life span with about 30% older adults, 26% middle adults, 22% young adults, 9% adolescents,
13% children and infants) or 175 questions in 3.5 hours (domains assessment 17%, diagnosis 17%, planning 19%,
implementation 33%, evaluation 13%, with body systems, drug classes and age groups as secondary classifications). Practice
forms here have 175 questions; the shorter format uses 150 of them. Four options, A to D. Primary care focus: outpatient
diagnosis and management, screening, prevention, pharmacology, women's and men's health, pediatrics and geriatrics,
professional role, ethics and law.

House style for both:

- Mostly clinical vignettes (about 80%): age, sex, setting, complaint, focused history, vitals, key findings and results.
  40 to 110 words is typical. About 20% short direct questions.
- Leads are plain questions: "Which of the following is the most likely diagnosis?", "Which of the following is the most
  appropriate next step?", "Which of the following is the most appropriate initial pharmacotherapy?", "Which of the following
  is the most appropriate patient education?". End with `?` (or `:`).
- Options alphabetical, or in natural order for numbers, doses and times. Short, parallel, all plausible. No "all of the
  above"/"none of the above". One clearly best answer.

## Question shape

```json
{
  "id": "pa-card-f1-001",
  "step": "pance",
  "system": "cardiovascular",
  "discipline": "pharmacology",
  "topic": "First-line therapy for stage 1 hypertension",
  "difficulty": 2,
  "tags": ["form-1", "hypertension"],
  "stem": "A 48-year-old man ...",
  "lead": "Which of the following is the most appropriate initial pharmacotherapy?",
  "choices": [{"id":"A","text":"..."}, {"id":"B","text":"..."}, {"id":"C","text":"..."}, {"id":"D","text":"..."}, {"id":"E","text":"..."}],
  "answer": "C",
  "explanation": {
    "summary": "Educational objective (min 30 chars).",
    "correct": "Why the answer is right (min 150 chars). Plain text, \n\n between paragraphs.",
    "distractors": {"A": "Why A is wrong here (min 25 chars).", "B": "...", "D": "...", "E": "..."},
    "pearl": "One-line take-home.",
    "highYield": ["3 to 6 points, 15-240 chars each"],
    "mnemonic": {"type": "rule", "source": "original", "text": "short cue", "meaning": "15-400 char explanation"}
  },
  "refs": ["Review: ..."],
  "status": "draft-ai"
}
```

Field rules (enforced by the checker):

- `id`: unique, `[a-z0-9-]`. PANCE: `pa-<area>-f<form>-<nnn>`; FNP: `np-<area>-f<form>-<nnn>`.
- `step`: `pance` or `fnp`. PANCE questions have exactly 5 choices (A-E); FNP questions exactly 4 (A-D).
- `system`: PANCE: `cardiovascular`, `dermatologic`, `endocrine`, `eent`, `gastrointestinal`, `genitourinary`, `hematologic`,
  `infectious`, `musculoskeletal`, `neurologic`, `psychiatric`, `pulmonary`, `renal`, `reproductive`, `professional`.
  FNP: `cardiovascular`, `endocrine`, `gastrointestinal`, `genitourinary` (genitourinary and renal), `eent`, `hematologic`,
  `immune`, `dermatologic`, `musculoskeletal`, `neurologic`, `psychiatric`, `reproductive`, `pulmonary`, `professional`.
- `discipline`: PANCE task area: `history-exam`, `diagnostics`, `diagnosis`, `health-maintenance`, `clinical-intervention`,
  `pharmacology`, `basic-science`, `professional` (professional-practice questions use system and discipline `professional`).
  FNP domain: `assess`, `diagnosis`, `plan`, `implement`, `evaluate`.
- `difficulty`: 1, 2 or 3, roughly 25% / 50% / 25%.
- `tags`: kebab-case, exactly one of `form-1` / `form-2`, plus 1-3 topic tags.
  PANCE: add `peds` for patients under 18, `geriatric` for 65 and older, `surgery` for general surgical topics.
  FNP: exactly one age tag: `age-newborn`, `age-infant`, `age-child` (1-11 years), `age-adolescent`, `age-young-adult` (18-39),
  `age-middle-adult` (40-64), `age-older-adult` (65+), or `age-none` for non-patient questions.
- `explanation.highYield` is required in this bank. `mnemonic` optional (about a third), each one different; acronym
  meanings must spell the text.
- Plain text only, no HTML. `status`: `"draft-ai"`. No answer letter correct in more than 34% (PANCE) / 40% (FNP) of a file.
