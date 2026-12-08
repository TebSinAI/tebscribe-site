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

## 2026-12-02 (second round): 150 more questions (100 Step 3, 50 Step 2 CK)

Same method. All 150 blind answers matched the key.

| File | Blind answers matching key | Items edited | Notable fixes |
|---|---|---|---|
| step2ck-medicine-2 | 25/25 | 5 | Osteomyelitis, hyperosmolar fluids and aldosteronism confirmatory-testing wording made accurate |
| step2ck-mixed-2 | 25/25 | 7 | NSTEMI stem changed so pain resolves (persisting pain made immediate angiography defensible, s2-mx2-013); "intravenous" ciprofloxacin became "systemic" (s2-mx2-012) |
| step3-acm-ambulatory | 25/25 | 5 | A product that does not exist in the U.S. replaced (s3-amb-011); a bleeding-risk comparison corrected (s3-amb-024) |
| step3-peds-obgyn-psych-geri | 25/25 | 6 + 1 replaced | Lab values the explanation relied on were missing from the stem (s3-pop-020); s3-pop-022 replaced because it duplicated s3-amb-025 |
| step3-fip-foundations | 25/25 | 8 | State-law variation stated accurately (s3-fip-017, -019, -024); care settings added; every statistic recomputed and correct |
| step3-acm-inpatient-emergency | 25/25 | 5 | "Continue usual steroid dose" was a second defensible answer and was replaced (s3-inp-018); anaphylaxis observation time lengthened (s3-inp-025); transfusion guideline claim corrected (s3-inp-022) |

British spellings in these files were changed to U.S. spellings.

### Look at these first (second round)

- **s2-md2-013** Diabetic foot osteomyelitis: MRI is keyed; some would go straight to bone biopsy (not offered).
- **s2-md2-021** Immune thrombocytopenia at 7,000 with mucosal bleeding: prednisone is keyed; many would add IVIG (not offered).
- **s2-mx2-013** NSTEMI: a clinical detail in the stem was changed in review.
- **s2-md2-008, s2-mx2-014** Sit on guidance that is moving (confirmatory testing in primary aldosteronism; early valve replacement in asymptomatic severe aortic stenosis).
- **s3-amb-009** Adrenal incidentaloma: says metanephrines can be omitted for a lipid-rich adenoma (European guidance); much U.S. teaching tests everyone.
- **s3-amb-019** Varices, primary prophylaxis: carvedilol is keyed (current AASLD/Baveno); older teaching names propranolol or nadolol.
- **s3-amb-022** Migraine prevention in a woman who may conceive: amitriptyline is keyed by exclusion.
- **s3-amb-023, s3-pop-015** Antidepressant partial response (increase dose) vs no response (switch): the conventional rule; some would augment.
- **s3-amb-001** Primary aldosteronism screening: newer Endocrine Society guidance may be broader than "resistant hypertension".
- **s3-pop-012** Hot flashes on tamoxifen: the CYP2D6 interaction is standard teaching but debated.
- **s3-pop-013** Mastitis: antibiotics are keyed; newer breastfeeding-medicine guidance favours conservative care first in milder cases.
- **s3-inp-018** Perioperative stress-dose steroids: confirm the replaced distractor.
- **s3-inp-025** Anaphylaxis observation period: confirm against local teaching.
- **s3-inp-006** Low-risk pulmonary embolism discharged on apixaban: guideline-supported, but some departments admit all.
- **s3-fip-014** Attorney subpoena and HIPAA: a legal or risk-management glance would help.
- **s3-fip-017, s3-fip-024** Prescription monitoring and reporting unsafe drivers: state-law wording.
- **s3-fip-023** Capacity fluctuating with delirium: the stem does not say whether there is a spouse.
- **Guideline years** in step3-acm-ambulatory were cited from memory by the writer and confirmed from memory by the reviewer; none was looked up.

## 2026-12-02 (third round): high-yield points and memory aids on every question

Every question now has 3-6 high-yield points (`explanation.highYield`); 128 have a memory aid (`explanation.mnemonic`,
labelled "classic" for widely used mnemonics and "original" for ones written here). Writers were told to add only
these two fields; a script check confirmed nothing else changed (one spelling fix aside). In the owner's Block 1 his
text is untouched; the points were written to avoid repeating the claims flagged in `block1-review-notes.md`.

An independent second reader then checked every point and every memory aid: 36 corrections, none to a key or an
explanation. The ones worth knowing:
- Swapped timings in the antipsychotic "Rule of 4s" (s1-germ-006): akathisia is about 4 days, parkinsonism about 4 weeks.
- TCA overdose (s1-nhf-004): QRS 100 ms or more predicts seizures, 160 ms or more ventricular arrhythmias.
- "Bedwetting arises from N3 sleep" (s1-nhf-006) removed again; enuresis is not stage-specific.
- A point implying a DNR order rules out emergency surgery (s2-ebp-004) corrected.
- "Thiamine before glucose" (s2-sen-015) replaced: treat low glucose at once, give thiamine without delaying it.
- A composite end point wrongly called an internal-validity issue (s3-fip-012) corrected.
- Asthma admission criteria (s3-inp-008) and the abnormal-uterine-bleeding workup (s2-pop-016) made accurate.

Owner, look at these first: Block 1 q23 (his aspirin rationale has the direction backwards) and q14 (older potassium
and pH thresholds); the q14 dextrose and q31 severe-feature wording in the new points; s2-med-010 (albumin given
without the usual criteria in the explanation); s3-amb-012 (COPD survival pearl omits newer evidence); whether to keep
the "lemon epidural, banana subdural" aid (s2-sen-017), which now carries a note about the unrelated spina bifida signs.

## 2026-12-04: 635 new questions for one full-length form per exam

The bank is now 1,019 questions: Step 1 287, Step 2 CK 320, Step 3 412 (Day 1 FIP 232, Day 2 ACM 180), enough for one
full-length simulation of each exam (Step 1: 14 blocks, 280 items; Step 2 CK: 16 blocks, 320; Step 3 Day 1: 12 blocks,
232; Day 2: 9 blocks, 180). 23 writers each covered different systems and were told not to repeat a testing point already
in the bank. Every question has 3-6 high-yield points; 722 of the 1,019 now have a memory technique (acronym, phrase,
image, story, rule or contrast). Writers were told to copy nothing from commercial books, banks, courses or apps.

Same review method as before: a second reader answered every item with the key hidden, then checked explanations,
calculations, guideline claims and memory aids. **635 of 635 blind answers matched the key; no key was changed;
142 items were edited.** Each file then passed `tests/check-qbank.mjs`. Item-by-item notes: `full-length-review-notes.md`.

| File | Questions | Blind answers matching key | Items edited |
|---|---|---|---|
| step1-full-a..g (7 files) | 187 | 187 | 43 |
| step2ck-full-a..e (5 files) | 136 | 136 | 37 |
| step3-full-fip-a..g (7 files) | 200 | 200 | 40 |
| step3-full-acm-a..d (4 files) | 112 | 112 | 22 |

### Look at these first (full-length round)

- **s1f-c-020** Tacrolimus: cyclosporine was a second defensible answer; replaced by basiliximab in review.
- **s3f-c-016** The stem said "permanent atrial fibrillation" with an organized atrial rhythm on the ECG; changed to paroxysmal.
- **s3f-e-026** Plasma to reverse warfarin before urgent surgery no longer matches practice (4-factor PCC); stem rewritten.
- **s3f-g-011** PCOS workup lead reworded so DHEA sulfate is not a second answer.
- **s2f-c-016** The correct option was conspicuously the longest; distractors rewritten to similar length.
- **s1f-b-014, s1f-g-018, s2f-b-004** Memory aids tied to one commercial review book (or not widely used) replaced with original ones. Owner: confirm keeping FEVER and LMNOP labelled classic.
- **s1f-f-004 / s1f-f-021** Urease is the key in two items of the same form; consider re-keying one.
- **s3f-f-001** Thunderclap headache with a normal CT: LP keyed, CT angiography deliberately not offered.
- **s3f-e-011** Hyperprolactinemia on risperidone vs prolactinoma: a judgment call.
- **Moving guidance, worth a date check:** HIPAA access timing (s1f-b-027), latent TB regimens (s1f-e-022), USPSTF PSA 2018 (s3f-b-026), McDonald 2024 (s3f-f-006), iPLEDGE changes in 2026 (s3a-c-018), ADA 2026 diagnosis wording (s3f-e-012), obeticholic acid and bezlotoxumab market status (s3f-d-007, s3a-b-006), ecallantide (s2f-e-027), anticoagulation in triple-positive APS (s2f-e-022).

### App changes in this round

- Step 3 Day 2 break pool set to 45 minutes (USMLE Step 3 page: "a minimum of 45 minutes"); Day 1 stays 55.
- A full Day 1 form stops at the published 232 items and spreads them 4 x 20 + 8 x 19, each block 30 minutes; before,
  it filled 240 and borrowed 8 Day 2 items.
- Browser run: one full-length simulation of each exam answered item by item through the exam screen, every block
  ended, results complete; no console errors.

## 2026-12-04 (later): bank-wide audit of memory techniques, originality and answer detail

The owner asked that every question come with a detailed answer and a current memory technique, royalty free, with
nothing copied. Five writer/reviewer pairs worked through the 17 older files (the full-length files were already done).

- **Every question in the bank now has a memory technique: 1,019 of 1,019.** 297 were added, using all six types
  (acronym, phrase, image, story, rule, contrast).
- **Originality:** 24 aids were replaced with original ones because they are known mainly from one commercial review
  book, course or program, or because their origin was uncertain. Among them: SHiNE SKiS, SHIPP, FEVER, LMNOP, HELPERR,
  the "Rule of 2s" and "Rule of 4s", the hyper-GLUC thiazide acronym, CRASH and Burn, FAT RN, the 5 Ps of interstitial
  nephritis, and a Ewing sarcoma aid that named a real person. About 45 short, generic aids taught everywhere stay
  labelled "classic" (for example SPIKES, JONES, MUDPILES, CRAB, PALM-COEIN, Hs and Ts, ABCDE).
- **Answer detail:** 79 wrong-option explanations got one appended sentence saying when that option would be the right
  answer. Existing text was not rewritten; where no natural case exists, none was invented.
- **The owner's Block 1:** only memory aids were added; his text is unchanged. Thin or garbled explanations in it are
  listed in `audit-notes.md` (q05 C, q07, q13, q22, q30, q35, q36, q38, q39).
- **Independent review:** the second readers checked every aid and appended sentence and made 21 corrections, for
  example: the Gram stain in s1-crr-013 (no organisms), testes vs pituitary in hemochromatosis (s2-mx2-021), return to
  sports after mononucleosis (s2-md2-016), and aspirin risk factors in pregnancy (s3-pop-008). A script check confirmed
  that only `explanation.mnemonic` changed, plus text appended to the end of `explanation.distractors`.

### Look at these first (audit)

- **s2-b1-q14** (owner's block): the potassium cutoff for holding insulin is 3.3 in his text and 3.5 in the 2024 consensus; the new aid names both.
- **s3-pop-016** Clozapine: the explanation gives the monitoring schedule as current practice; the FDA ended the clozapine REMS in 2025.
- **s1-be-014, s1-be-016** Confidentiality and duty-to-protect aids simplify state law; check against the explanations' caveats.
- **s3-amb-009** The aid says every adrenal incidentaloma needs a 1-mg dexamethasone test (matches guidance, memorized as an absolute).
- **s2-med-008** The original acronym HEAF for Lofgren syndrome shares its name with the Heaf tuberculin test; consider renaming.
- Confirm you agree with dropping the replaced "classic" aids listed above.

## Not covered yet

- No question has an image, audio or video (ECGs, radiographs, histology, heart sounds).
- No multi-question abstract or drug-advertisement sets (single items describe them in words).
- Step 1 foundational science (8 questions tagged "general") is still the thinnest area; most new Step 1 basic science is tagged by organ system.
- Step 3 computer-based case simulations (CCS) are not built; the Step 3 set is multiple-choice only.
- Questions 9, 10, 11, 32, 33 and 34 of the owner's Block 1 were lost in transit and are absent.
