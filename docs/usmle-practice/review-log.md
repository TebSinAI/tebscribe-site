# Question bank review log

Every question ships with `status: "draft-ai"` and shows a "Draft: awaiting physician review" label in the app.
Change it to `"physician-reviewed"` in the JSON once a physician has checked the item.

## 2026-12-02: independent second read of the 200 newly written questions

Method: a second reader who did not write the items answered every question with the key hidden, then compared,
then checked every explanation, calculation, guideline citation and U.S.-practice note. Checked from knowledge;
no guideline was looked up online, so the guideline-dependent items below still need a physician's eye.

| File | Blind answers matching key | Items edited | Notable fixes |
|---|---|---|---|
| step1-cardio-resp-renal | 25/25 | 5 | A distractor contradicted the lab table (s1-crr-020); risk factor added so hepatitis B is defensible (s1-crr-008) |
| step1-gi-endo-repro-msk | 25/25 | 3 | U.S.-practice notes corrected (s1-germ-007, -016, -023) |
| step1-neuro-heme-foundations | 25/25 | 6 | Sleep-stage, imprinting and vaccine-schedule statements softened |
| step1-biostats-ethics | 25/25 | 7 | State-law variation stated accurately (s1-be-014, -016, -023, -024); "Kaplan-Meier" restored |
| step2ck-medicine | 25/25 | 6 | Blood gas pH made consistent with bicarbonate and PaCO2 (s2-med-015); sodium correction limit and hypercalcemia sequencing reworded |
| step2ck-surgery-em-neuro | 25/25 | 1 | Appendicitis in pregnancy had two defensible answers; now asks for the next study after a nondiagnostic ultrasound, key moved to MRI (s2-sen-004) |
| step2ck-peds-obgyn-psych | 25/25 | 8 | Suicide-rate and valproate statements corrected; acute bipolar depression alternatives rewritten (s2-pop-022) |
| step2ck-ethics-biostats-prevention | 25/25 | 11 | Two confidence intervals recomputed (s2-ebp-017, -021); a distractor that overlapped the key replaced (s2-ebp-012) |

The owner's own block (`step2ck-block1.json`) was not edited in review; see `block1-review-notes.md`.

## Look at these first (most arguable or guideline-dependent)

- **s2-med-009** C. difficile first episode: key is fidaxomicin (IDSA/SHEA 2021); oral vancomycin is deliberately not an option. Re-key if you prefer vancomycin.
- **s2-med-003** Hypertensive emergency: cites the 2017 ACC/AHA targets; check against the 2025 guideline.
- **s2-med-014** Hyponatremia with seizure: correction limit given as about 8 to 10 mEq/L in 24 hours.
- **s2-med-018** Hypercalcemia of malignancy: "first step" is saline; denosumab/bisphosphonate wording is from memory.
- **s2-med-020** Febrile neutropenia: cites IDSA 2010; consider a newer citation.
- **s2-sen-004** Appendicitis in pregnancy: tested point changed in review (MRI after nondiagnostic ultrasound).
- **s2-sen-015** Status epilepticus second line: levetiracetam is the only second-line agent offered.
- **s2-sen-014** PEA: cites ACLS 2020; the year may need refreshing.
- **s2-pop-022** Bipolar depression: confirm the revised list of acute agents.
- **s2-pop-018** Contraception with migraine with aura: cites CDC medical eligibility criteria 2024.
- **s2-pop-007** Live vaccines with an immunocompromised sibling: correct per ACIP but counter-intuitive.
- **s2-ebp-008** Intimate partner violence: standard exam answer, but a few states mandate reporting of injuries.
- **s2-ebp-017, s2-ebp-021** Recomputed confidence intervals: worth a second look at the arithmetic.
- **s2-ebp-025** Tdap in pregnancy: set at 30 weeks in July so RSV and influenza vaccines are not in play.
- **s1-crr-008** Polyarteritis nodosa and hepatitis B: injection drug use added to the stem; now easier.
- **s1-germ-014** Water deprivation test: desmopressin response is brisk; consider "2 hours".
- **s1-nhf-017** Anti-IgA anaphylaxis: standard exam association, contested in the transfusion literature.
- **s1-nhf-024** Influenza vaccination note: the universal-recommendation claim was removed because the reviewer could not confirm the current CDC schedule.
- **s1-be-014, s1-be-016** Minors' consent and duty to warn: read the state-variation wording.
- **s1-be-015** Health care agent vs spouse: "refer to the ethics committee" may be too attractive a distractor.

## Not covered yet

- No question has an image, audio or video (ECGs, radiographs, histology, heart sounds).
- No multi-question abstract or drug-advertisement sets (single items describe them in words).
- Blueprint coverage is uneven at this size: foundational science (8), multisystem (11), renal (13) and endocrine (13) are thin.
- Questions 9, 10, 11, 32, 33 and 34 of the owner's Block 1 were lost in transit and are absent.
