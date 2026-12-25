# Writing questions and study guides for /exam-prep/ (PA, NP and internal medicine pages)

The rules in `docs/usmle-practice/AUTHORING.md` apply (originality, one best answer, cover-the-options, no negative
leads, homogeneous choices, plain text, stable facts, guideline body and year named where an answer depends on one).
Read that file first. What differs here:

- Two pools. `pn` = PANCE, PANRE and both family NP exams (`exams`: `["pa","np"]`, or only one of them when the item
  belongs to one profession). `im` = IM-ITE and ABIM (`exams`: `["im"]`). `step` is the pool name.
- Files: `exam-prep/data/<pool>/<system>.json` (array of questions), `_tools/exam-prep/guides/<pool>/<system>.json`
  (one guide object). Question ids: `<pool>-<system>-001` and up. Subjects (`system`) and question types
  (`discipline`) are in `_tools/exam-prep/taxonomy.mjs`.
- Exactly five choices. No `imgNote`. `highYield` (3-6) required; a `mnemonic` on most questions. `status` `draft-ai`.
- The correct choice must not be the longest one; spread letters A-E evenly. No em dashes. Never name another exam,
  prep product, course or book. Say "clinician", "PA" or "nurse practitioner" as fits; never write a stem that
  assumes the reader is a physician in the `pn` pool.
- Level. `pn`: entry-level primary and acute care, first-line choices, recognition, patient education, when to refer
  or send to the emergency department. `im`: board level for a finishing resident: second-order management,
  comorbidity and drug interactions, risk scores, what NOT to do, next step after first-line fails, inpatient and
  outpatient. Not simple recall; difficulty mostly 2 and 3.
- Screening, vaccines, blood pressure, lipids, diabetes, asthma/COPD, STI and anticoagulation items must follow the
  current guideline; name the body and year in the explanation. If unsure whether something changed recently, look
  it up on the official source, or write the item so that the answer does not depend on it.

## Study guide shape

```json
{ "system": "cardio", "overview": "150-900 chars: what the exams test here and how to study it",
  "focus": { "pa": ["3+ points: what PANCE/PANRE stress in this subject"], "np": ["3+ points: what the FNP exams stress"] },
  "mustKnow": ["18-28 facts, 20-320 chars each, exact numbers, first-line choices, discriminators"],
  "mnemonics": [ { "type": "acronym|phrase|image|story|rule|contrast", "source": "classic|original", "text": "...", "meaning": "... or [one entry per letter]", "note": "optional" } ],
  "tools": [ { "kind": "table", "title": "...", "headers": ["..."], "rows": [["..."]] }, { "kind": "algorithm", "title": "...", "steps": ["4-9 steps"] } ],
  "traps": ["6-12 common mistakes and how to avoid each, 25-320 chars"] }
```

In the `im` pool `focus` has one key, `im`. Aim for 6-10 memory aids and 4-7 tools: look-alike comparison tables,
drug tables (first line, key side effect, avoid in), and decision pathways. A guide should be enough on its own to
revise the subject the week before the exam. Do not claim to know what is on a real exam: speak from the published
content outlines ("the outline lists...") or in general terms.

Check: `node tests/check-exam-prep.mjs exam-prep/data/pn/cardio.json` (any file; needs to print 0 failing).

## Nursing pools (`nu`, `er`, `ms`)

- `nu` = NCLEX-RN and NCLEX-PN (`exams`: `["rn","lpn"]`, or one of them when the answer depends on scope of practice).
  `er` = CEN (`["cen"]`). `ms` = CMSRN (`["ms"]`). Subjects and question types (`NURSE_TYPES`) are in `taxonomy.mjs`.
- **Write for the nurse, never the prescriber.** The question is what the nurse assesses, does first, reports, teaches,
  delegates, gives or holds. Never ask the reader to choose a diagnosis or prescribe a drug. "The nurse" is the actor.
  `nu` says "client"; `er` and `ms` say "patient".
- One right answer = exactly **four** choices (A-D). `nu` also uses **select-all** questions, about 3 in 10: 5 or 6 choices,
  `answer` = the right letters in order with no separators (`"ACE"`), 2 or more right and at least 1 wrong, a rationale in
  `explanation.distractors` for every WRONG choice, and `explanation.correct` saying why each right one is right. Do not
  write "select all that apply": the app adds it. Every choice must be clearly right or clearly wrong by itself.
- LPN/VN items: the practical nurse collects data, contributes to the plan, reinforces teaching, gives care to stable
  clients and reports changes. They do not do the initial assessment, the initial teaching or the care plan alone. State
  rules (IV push, blood, central lines) differ: do not build an answer on a rule that varies by state.
- UAP: hygiene, feeding a stable client without swallowing risk, ambulation, routine vital signs, intake and output. Never
  assessment, teaching, evaluation or medicines.
- Priority questions need one defensible order: airway, breathing, circulation; unstable before stable; acute before
  chronic; actual before potential; unexpected before expected finding. Say in the explanation why each other one can wait.
- Dose calculations: numbers that work out cleanly, the rounding stated in the lead, the arithmetic shown in the explanation.
- Units: conventional US units; temperatures as in the other pools. Guideline facts: name the body and year.
