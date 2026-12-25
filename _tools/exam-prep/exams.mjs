// Settings of every exam page built on /exam-prep/. Edit here, then run: node _tools/exam-prep/build.mjs
// Facts were read on the owners' own pages on December 25, 2026 (see docs/exam-prep/README.md for the sources).
const CHECKED = "December 25, 2026";

const PANCE_AREAS = { cardio: 11, pulm: 9, gi: 8, msk: 8, id: 7, neuro: 7, psych: 7, repro: 7, endo: 6, eent: 6, heme: 5, renal: 5, derm: 4, gu: 4, pro: 6 };
const PANRE_AREAS = { cardio: 12, gi: 10, pulm: 10, endo: 8, eent: 8, msk: 8, id: 7, psych: 7, derm: 5, gu: 5, neuro: 5, repro: 5, heme: 4, renal: 4, pro: 2 };
// IM: 18 published categories grouped onto our 13 subjects. general = dermatology 3, geriatrics 3, obstetrics and
// gynecology 3, allergy 2, ophthalmology 1, otolaryngology and dental 1; pro = miscellaneous 2.
const IM_AREAS = { cardio: 14, endo: 9, gi: 9, id: 9, pulm: 9, rheum: 9, heme: 6, onc: 6, renal: 6, neuro: 4, psych: 4, general: 13, pro: 2 };

// NCLEX: one number inside each published range (they add up to 100); the pages show the ranges themselves.
const RN_RANGES = { care: [15, 21], safety: [10, 16], promo: [6, 12], psych: [6, 12], comfort: [6, 12], pharm: [13, 19], risk: [9, 15], adapt: [11, 17] };
const LPN_RANGES = { care: [18, 24], safety: [10, 16], promo: [6, 12], psych: [9, 15], comfort: [7, 13], pharm: [10, 16], risk: [9, 15], adapt: [7, 13] };
const mid = (r) => Object.fromEntries(Object.entries(r).map(([k, [a, b]]) => [k, (a + b) / 2]));
// CEN: scored items in each area (of 150), rounded to whole percent. CMSRN: published domain weights; the 32% for
// Patient/Care Management is shared evenly by the four study subjects we made from it.
const CEN_AREAS = { cardio: 12, resp: 11, neuro: 11, gi: 9, gugyn: 7, mental: 9, medical: 10, ortho: 7, heent: 7, enviro: 9, pro: 8 };
const CMSRN_AREAS = { clinical: 8, safety: 8, meds: 8, surgical: 8, holistic: 15, interpro: 17, concepts: 15, team: 21 };

const PA_STAGES = [["pa1", "PA student, didactic year"], ["pa2", "PA student, clinical year"], ["grad", "Graduate preparing for the PANCE"], ["pac", "Certified PA, recertifying"], ["other", "Other"]];
const NP_STAGES = [["npstudent", "NP student"], ["npgrad", "NP graduate preparing for the exam"], ["np", "Certified NP"], ["other", "Other"]];
const NCLEX_STAGES = [["student", "Nursing student"], ["grad", "Graduate preparing for the NCLEX"], ["repeat", "Taking the NCLEX again"], ["intl", "Internationally educated nurse"], ["other", "Other"]];
const RN_STAGES = [["rn1", "RN, less than 2 years"], ["rn2", "RN, 2 to 5 years"], ["rn5", "RN, more than 5 years"], ["renew", "Renewing my certification"], ["other", "Other"]];
const IM_STAGES = [["pgy1", "PGY-1"], ["pgy2", "PGY-2"], ["pgy3", "PGY-3"], ["graduate", "Finished residency"], ["attending", "Practicing internist"], ["other", "Other"]];

export const EXAMS = [
  {
    id: "pance", dir: "pance", pool: "pn", audience: "pa", name: "PANCE", the: "the PANCE", group: "Physician assistants",
    long: "Physician Assistant National Certifying Examination", learners: "PA students and new graduates",
    owner: "the National Commission on Certification of Physician Assistants (NCCPA)", ownerShort: "NCCPA",
    trademark: "PANCE is an exam of the National Commission on Certification of Physician Assistants (NCCPA), which is not affiliated with and does not sponsor or endorse this site.",
    exam: { blocks: 5, blockSize: 60, blockSeconds: 3600, breakSeconds: 2700 }, areas: PANCE_AREAS, stages: PA_STAGES,
    facts: "The PANCE is the exam that new PA graduates take for their first PA-C certification: 300 multiple-choice questions in five blocks of 60, with 60 minutes for each block, a 15-minute tutorial and 45 minutes of break time in all. Breaks are taken between blocks. Some questions are unscored trial items that look like the others. The content blueprint in use since January 2025 gives each organ system a share, from cardiovascular (11%) to dermatologic and genitourinary (4% each), with 6% on professional practice, and also weighs tasks such as diagnosis (18%), history and physical exam (16%), clinical intervention (16%) and medications (15%). Scores run from 200 to 800 and the passing score is 350.",
    format: "five 60-question blocks of 60 minutes, with 45 minutes of break time",
    links: [["PANCE content blueprint (NCCPA)", "https://www.nccpa.net/become-certified/pance-blueprint/"], ["Test day (NCCPA)", "https://www.nccpa.net/become-certified/test-day/"]],
    results: "Your real result comes from NCCPA, on a scale of 200 to 800.", dateHint: "You choose the date with NCCPA after your program confirms you. Leave it empty if you do not know it yet.",
    title: "Free PANCE Practice Questions and Study Guides | TebScribe",
    desc: "Free PANCE practice questions, timed 300-question exam simulation and a study guide for every organ system. No sign-up. Not affiliated with NCCPA.",
    h1: "Free PANCE practice for PA students",
    extra: ["Also useful for rotation exams.", "The same questions, filtered by subject, suit end-of-rotation tests and the PACKRAT during PA school. TebScribe is not affiliated with PAEA, which owns those exams."]
  },
  {
    id: "panre", dir: "panre", pool: "pn", audience: "pa", name: "PANRE", the: "the PANRE", group: "Physician assistants",
    long: "Physician Assistant National Recertifying Examination", learners: "certified PAs who are recertifying",
    owner: "the National Commission on Certification of Physician Assistants (NCCPA)", ownerShort: "NCCPA",
    trademark: "PANRE and PANRE-LA are exams of the National Commission on Certification of Physician Assistants (NCCPA), which is not affiliated with and does not sponsor or endorse this site.",
    exam: { blocks: 4, blockSize: 60, blockSeconds: 3600, breakSeconds: 2700 }, areas: PANRE_AREAS, stages: PA_STAGES,
    facts: "The PANRE is the test-center exam that certified PAs can take in years 9 and 10 of the certification cycle: 240 multiple-choice questions in four blocks of 60, with 60 minutes for each block, a 15-minute tutorial and 45 minutes of break time in all. Scores run from 200 to 800 and the passing score is 379. The other route is the PANRE-LA, a longitudinal assessment done online: 25 questions each quarter, 5 minutes for each question, references allowed, over up to 12 quarters, with the best eight quarters counted. Both use the same content blueprint, which gives the most weight to cardiovascular (12%), gastrointestinal (10%) and pulmonary (10%) topics and stresses core knowledge for practice.",
    format: "four 60-question blocks of 60 minutes, with 45 minutes of break time",
    links: [["Maintain certification (NCCPA)", "https://www.nccpa.net/maintain-certification/"], ["PANRE and PANRE-LA content blueprint (PDF)", "https://www.nccpa.net/wp-content/uploads/PANRE-PANRELA-CB.pdf"]],
    results: "Your real result comes from NCCPA: 200 to 800 for the PANRE, or a running score for the PANRE-LA.", dateHint: "For the PANRE, your test date. For the PANRE-LA, the last day of your current quarter works well.",
    title: "Free PANRE and PANRE-LA Practice Questions | TebScribe",
    desc: "Free PANRE and PANRE-LA practice questions with a timed 240-question simulation and a study guide for each system. No sign-up. Not affiliated with NCCPA.",
    h1: "Free PANRE and PANRE-LA practice for certified PAs",
    extra: ["Doing the PANRE-LA?", "Use short untimed tests of 25 questions with explanations after each one, and open the study guide for any subject you miss. That mirrors one quarter."]
  },
  {
    id: "aanpfnp", dir: "aanp-fnp", pool: "pn", audience: "np", name: "AANP FNP", the: "the AANP FNP exam", group: "Nurse practitioners",
    long: "Family Nurse Practitioner certification exam (FNP-C)", learners: "family nurse practitioner students and graduates",
    owner: "the Nurse Practitioners Certification Board (NPCB, formerly AANPCB)", ownerShort: "NPCB",
    trademark: "NP-C is a certification mark of the Nurse Practitioners Certification Board (formerly the American Academy of Nurse Practitioners Certification Board), which is not affiliated with and does not sponsor or endorse this site.",
    exam: { blocks: 1, blockSize: 150, blockSeconds: 10800, breakSeconds: 0 }, areas: null, stages: NP_STAGES,
    facts: "This is the family nurse practitioner exam that leads to the FNP-C credential. Its owner, the American Academy of Nurse Practitioners Certification Board, now works under the name Nurse Practitioners Certification Board (NPCB). The exam has 150 multiple-choice questions in 3 hours; 135 count and 15 are unscored trial items. The published outline is by task, not by organ system: assess (32%), diagnose (27%), plan (27%) and evaluate (15%). It covers all ages, with about 78% of the questions on adults and 30% on older adults. You can take it up to three times in a calendar year.",
    format: "150 questions in one 3-hour sitting",
    links: [["FNP candidate handbook (PDF, June 2026)", "https://www.aanpcert.org/wp-content/uploads/FNP-Candidate-Handbook-06-04-2026.pdf"]],
    results: "Your real result comes from the Nurse Practitioners Certification Board.", dateHint: "You book the date yourself after your application is approved. Leave it empty if you do not know it yet.",
    noOutline: "The published outline for this exam is by task (assess, diagnose, plan, evaluate) and by age group, not by body system, so a comparison by subject is not shown.",
    title: "Free AANP FNP Practice Questions (FNP-C Exam) | TebScribe",
    desc: "Free AANP FNP practice questions, a timed 150-question exam and study guides for every body system. No sign-up. Not affiliated with AANP or NPCB.",
    h1: "Free AANP FNP exam practice for nurse practitioners",
    extra: ["AANP or ANCC?", "Both lead to family NP certification. The AANP exam (FNP-C) is clinical: assess, diagnose, plan, evaluate. The ANCC exam (FNP-BC) has more questions and adds more on implementation and professional role. <a href=\"/ancc-fnp/\">Practice for the ANCC FNP exam</a>."]
  },
  {
    id: "anccfnp", dir: "ancc-fnp", pool: "pn", audience: "np", name: "ANCC FNP", the: "the ANCC FNP exam", group: "Nurse practitioners",
    long: "Family Nurse Practitioner board certification exam (FNP-BC)", learners: "family nurse practitioner students and graduates",
    owner: "the American Nurses Credentialing Center (ANCC)", ownerShort: "ANCC",
    trademark: "FNP-BC is a credential of the American Nurses Credentialing Center (ANCC), which is not affiliated with and does not sponsor or endorse this site.",
    exam: { blocks: 1, blockSize: 175, blockSeconds: 12600, breakSeconds: 0 }, areas: null, stages: NP_STAGES,
    facts: "This is the family nurse practitioner exam that leads to the FNP-BC credential: 175 questions in 3.5 hours, of which 150 count and 25 are unscored trial items. A new test content outline took effect on October 30, 2026: assessment (17%), diagnosis (17%), planning (19%), implementation (33%) and evaluation (13%). Older study material may still show the previous percentages. Results are reported on a scaled score with a maximum of 500; the passing score is 350.",
    format: "175 questions in one 3.5-hour sitting",
    links: [["Family nurse practitioner certification (ANCC)", "https://www.nursingworld.org/our-certifications/family-nurse-practitioner/"], ["Test content outline from October 30, 2026 (PDF)", "https://www.nursingworld.org/globalassets/study-aids/family-nurse-practitioner-tco_04062026.pdf"]],
    results: "Your real result comes from ANCC, on a scale up to 500 with a passing score of 350.", dateHint: "You book the date yourself after your application is approved. Leave it empty if you do not know it yet.",
    noOutline: "The published outline for this exam is by task (assessment, diagnosis, planning, implementation, evaluation), not by body system, so a comparison by subject is not shown.",
    title: "Free ANCC FNP Practice Questions (FNP-BC Exam) | TebScribe",
    desc: "Free ANCC FNP-BC practice questions, a timed 175-question exam and study guides for every body system. No sign-up. Not affiliated with ANCC.",
    h1: "Free ANCC FNP exam practice for nurse practitioners",
    extra: ["ANCC or AANP?", "Both lead to family NP certification. The ANCC exam (FNP-BC) puts a third of its weight on implementation. The AANP exam (FNP-C) has 150 questions and a purely clinical outline. <a href=\"/aanp-fnp/\">Practice for the AANP FNP exam</a>."]
  },
  {
    id: "imite", dir: "im-ite", pool: "im", audience: "im", name: "IM-ITE", the: "the IM-ITE", group: "Internal medicine residents",
    long: "Internal Medicine In-Training Examination", learners: "internal medicine residents",
    owner: "the American College of Physicians (ACP)", ownerShort: "ACP",
    trademark: "IM-ITE® is a registered trademark of the American College of Physicians (ACP), which is not affiliated with and does not sponsor or endorse this site.",
    exam: { blocks: 6, blockSize: 50, blockSeconds: 4200, breakSeconds: 6000 }, areas: IM_AREAS, stages: IM_STAGES,
    facts: "The Internal Medicine In-Training Examination is the American College of Physicians' yearly exam for internal medicine residents, taken through your own program (in 2026, from August 13 to September 4). It has 300 multiple-choice questions, 260 of which count, in six sections of 50 questions, with 70 minutes for each section, short breaks and a lunch break, about 9 hours in all. There is no penalty for guessing. Results are percent correct and a percentile, for feedback; it is not a certification exam. The content follows the same subject percentages as the ABIM certification exam: cardiovascular disease 14%, then endocrinology, gastroenterology, infectious disease, pulmonary disease, and rheumatology and orthopedics at 9% each.",
    format: "six 50-question sections of 70 minutes, with breaks",
    links: [["IM-ITE questions and answers (ACP)", "https://www.acponline.org/featured-products/medical-educator-resources/im-ite/im-ite-faq"], ["Useful information for the 2026 IM-ITE (PDF)", "https://www.acponline.org/sites/default/files/documents/featured-products/imite/useful-information-2026-im-ite.pdf"]],
    results: "Your real result comes from ACP through your program, as percent correct and a percentile.", dateHint: "The IM-ITE is given in late August and early September, and your program sets the date.",
    title: "Free IM-ITE Practice for Internal Medicine Residents | TebScribe",
    desc: "Free IM-ITE practice questions for internal medicine residents, a 300-question simulation and a guide for each subject. No sign-up. Not affiliated with ACP.",
    h1: "Free IM-ITE practice for internal medicine residents",
    extra: ["Studying for the boards too?", "The in-training exam uses the same subject percentages as the ABIM certification exam, so this work counts twice. <a href=\"/abim/\">Practice in the ABIM format</a>."]
  },
  {
    id: "abim", dir: "abim", pool: "im", audience: "im", name: "ABIM", the: "the ABIM exam", group: "Internal medicine residents",
    long: "ABIM Internal Medicine Certification Examination", learners: "internal medicine residents and new graduates",
    owner: "the American Board of Internal Medicine (ABIM)", ownerShort: "ABIM",
    trademark: "ABIM is the American Board of Internal Medicine, which is not affiliated with and does not sponsor or endorse this site.",
    exam: { blocks: 4, blockSize: 60, blockSeconds: 7200, breakSeconds: 6000 }, areas: IM_AREAS, stages: IM_STAGES,
    facts: "The American Board of Internal Medicine's certification exam is taken after residency, usually in August. It has up to 240 single-best-answer questions, about 35 of which are unscored trial items, in four sessions of up to 60 questions, with up to 100 minutes of break time in a day of about 10 hours. The certification blueprint gives cardiovascular disease 14%, then endocrinology, gastroenterology, infectious disease, pulmonary disease, and rheumatology and orthopedics 9% each, hematology, oncology, and nephrology and urology 6% each, with the rest spread over nine smaller subjects. Critical care, prevention, ethics, palliative care, patient safety and substance use run through all of them. The blueprint for keeping certification is a different document with different percentages.",
    format: "four 60-question sessions, with 100 minutes of break time (the two hours per session is our setting; ABIM's page gives the length of the whole day)",
    links: [["Internal medicine certification blueprint (ABIM, PDF)", "https://www.abim.org/media/wvwoy3wi/internal-medicine-cert.pdf"], ["Register, prepare and take the exam (ABIM)", "https://www.abim.org/certification/becoming-certified-in-internal-medicine/register-prepare-for-and-take-your-exam/"]],
    results: "Your real result comes from the American Board of Internal Medicine.", dateHint: "The exam is usually given in August. ABIM's website has the dates for your year.",
    title: "Free ABIM Internal Medicine Board Practice Questions | TebScribe",
    desc: "Free ABIM internal medicine board practice questions: a 240-question simulation and a study guide for each subject. No sign-up. Not affiliated with ABIM.",
    h1: "Free ABIM board practice for internal medicine",
    extra: ["Still in training?", "The same bank is set up in the in-training exam format, six sections of 50 questions. <a href=\"/im-ite/\">Practice for the IM-ITE</a>."]
  },
  {
    id: "nclexrn", dir: "nclex-rn", pool: "nu", audience: "rn", name: "NCLEX-RN", the: "the NCLEX-RN", group: "Nurses",
    long: "National Council Licensure Examination for Registered Nurses", learners: "nursing students and graduates",
    owner: "the National Council of State Boards of Nursing (NCSBN)", ownerShort: "NCSBN",
    trademark: "NCLEX, NCLEX-RN and NCLEX-PN are registered trademarks of the National Council of State Boards of Nursing, Inc. (NCSBN), which is not affiliated with and does not sponsor or endorse this site.",
    exam: { blocks: 1, blockSize: 150, blockSeconds: 18000, breakSeconds: 0 }, areas: mid(RN_RANGES), ranges: RN_RANGES, stages: NCLEX_STAGES,
    areasNote: "Ranges from the April 2026 test plan, by client-needs category. The simulation here uses the middle of each range.",
    facts: "The NCLEX-RN is the licensing exam for registered nurses in the United States. It is adaptive: the computer chooses each question from your earlier answers, and you get at least 85 and at most 150 questions in up to five hours. Fifteen questions are unscored trial items. Three case studies of six questions each are part of every exam, and about 10% of the single questions also test clinical judgment. Questions with more than one right answer can earn partial credit. The current test plan runs from April 1, 2026 to March 31, 2029. The result is pass or fail.",
    format: "150 questions, the longest version of the exam, in one 5-hour sitting (the real exam is adaptive and can stop from question 85)",
    links: [["NCLEX-RN test plan, April 2026 (PDF)", "https://www.nclex.com/files/2026_rn_test-plan.pdf"], ["NCLEX test plans (NCSBN)", "https://www.nclex.com/test-plans.page"]],
    results: "Your real result is pass or fail and comes from your nursing regulatory body.", dateHint: "You book the date after you receive your Authorization to Test. Leave it empty if you do not know it yet.",
    shared: "Many questions also appear in TebScribe&#39;s <a href=\"/nclex-pn/\">NCLEX-PN practice</a>. Questions that depend on the scope of practice are written separately for each license.",
    title: "Free NCLEX-RN Practice Questions and Study Guides | TebScribe",
    desc: "Free NCLEX-RN practice questions with select-all items, a reason for every choice, study guides and a 150-question exam. No sign-up. Not affiliated with NCSBN.",
    h1: "Free NCLEX-RN practice for nursing students and graduates",
    extra: ["What is different from the real exam.", "This tool has single-answer and select-all-that-apply questions. It does not have case studies, drag-and-drop or highlight questions, it is not adaptive, and it marks select-all questions all or nothing instead of giving partial credit. Try NCSBN&#39;s own sample items for those formats."]
  },
  {
    id: "nclexpn", dir: "nclex-pn", pool: "nu", audience: "lpn", name: "NCLEX-PN", the: "the NCLEX-PN", group: "Nurses",
    long: "National Council Licensure Examination for Practical/Vocational Nurses", learners: "practical and vocational nursing students",
    owner: "the National Council of State Boards of Nursing (NCSBN)", ownerShort: "NCSBN",
    trademark: "NCLEX, NCLEX-RN and NCLEX-PN are registered trademarks of the National Council of State Boards of Nursing, Inc. (NCSBN), which is not affiliated with and does not sponsor or endorse this site.",
    exam: { blocks: 1, blockSize: 150, blockSeconds: 18000, breakSeconds: 0 }, areas: mid(LPN_RANGES), ranges: LPN_RANGES, stages: NCLEX_STAGES,
    areasNote: "Ranges from the April 2026 test plan, by client-needs category. The simulation here uses the middle of each range.",
    facts: "The NCLEX-PN is the licensing exam for licensed practical and vocational nurses (LPN/VN) in the United States. It is adaptive: the computer chooses each question from your earlier answers, and you get at least 85 and at most 150 questions in up to five hours. Fifteen questions are unscored trial items. Three case studies of six questions each are part of every exam, and about 10% of the single questions also test clinical judgment. Questions with more than one right answer can earn partial credit. The current test plan runs from April 1, 2026 to March 31, 2029. The result is pass or fail.",
    format: "150 questions, the longest version of the exam, in one 5-hour sitting (the real exam is adaptive and can stop from question 85)",
    links: [["NCLEX-PN test plan, April 2026 (PDF)", "https://www.nclex.com/files/2026_pn_test-plan.pdf"], ["NCLEX test plans (NCSBN)", "https://www.nclex.com/test-plans.page"]],
    results: "Your real result is pass or fail and comes from your nursing regulatory body.", dateHint: "You book the date after you receive your Authorization to Test. Leave it empty if you do not know it yet.",
    shared: "Many questions also appear in TebScribe&#39;s <a href=\"/nclex-rn/\">NCLEX-RN practice</a>. Questions that depend on the scope of practice are written separately for each license.",
    title: "Free NCLEX-PN Practice Questions and Study Guides | TebScribe",
    desc: "Free NCLEX-PN practice questions with select-all items, a reason for every choice, study guides and a 150-question exam. No sign-up. Not affiliated with NCSBN.",
    h1: "Free NCLEX-PN practice for practical and vocational nursing students",
    extra: ["What is different from the real exam.", "This tool has single-answer and select-all-that-apply questions. It does not have case studies, drag-and-drop or highlight questions, it is not adaptive, and it marks select-all questions all or nothing instead of giving partial credit. Try NCSBN&#39;s own sample items for those formats."]
  },
  {
    id: "cen", dir: "cen", pool: "er", audience: "cen", name: "CEN", the: "the CEN exam", group: "Nurses",
    long: "Certified Emergency Nurse exam", learners: "emergency nurses",
    owner: "the Board of Certification for Emergency Nursing (BCEN)", ownerShort: "BCEN",
    trademark: "CEN is a credential of the Board of Certification for Emergency Nursing (BCEN), which is not affiliated with and does not sponsor or endorse this site.",
    exam: { blocks: 1, blockSize: 175, blockSeconds: 10800, breakSeconds: 0 }, areas: CEN_AREAS, stages: RN_STAGES,
    areasNote: "Worked out from the number of scored questions in each area of the July 2026 outline (150 in all), rounded to whole percentages.",
    facts: "The CEN is the certification exam for registered nurses who work in emergency care. It has 175 questions in three hours: 150 count and 25 are unscored trial items. The outline in force since July 2026 has eleven areas, led by cardiovascular (18 questions), respiratory (17), neurological (17) and medical emergencies (15), with 12 on professional issues such as triage, mass casualty, consent and forensic evidence. You need 99 of the 150 scored questions correct to pass.",
    format: "175 questions in one 3-hour sitting",
    links: [["CEN content outline, July 2026 (PDF)", "https://bcen.org/wp-content/uploads/2025/12/BCEN-CEN-ECO-2025-effective-07-2026_FINAL.pdf"], ["Questions about the CEN (BCEN)", "https://bcen.org/?p=12439"]],
    results: "Your real result comes from BCEN.", dateHint: "You choose the date after BCEN approves your application. Leave it empty if you do not know it yet.", shared: "",
    title: "Free CEN Practice Questions for Emergency Nurses | TebScribe",
    desc: "Free CEN practice questions, a timed 175-question exam and a study guide for each area of the 2026 outline. No sign-up. Not affiliated with BCEN.",
    h1: "Free CEN practice for emergency nurses",
    extra: ["New to the emergency department?", "The study guides also work as a refresher on triage, trauma, toxicology and the time-critical conditions."]
  },
  {
    id: "cmsrn", dir: "cmsrn", pool: "ms", audience: "ms", name: "CMSRN", the: "the CMSRN exam", group: "Nurses",
    long: "Certified Medical-Surgical Registered Nurse exam", learners: "medical-surgical nurses",
    owner: "the Medical-Surgical Nursing Certification Board (MSNCB)", ownerShort: "MSNCB",
    trademark: "CMSRN is a credential of the Medical-Surgical Nursing Certification Board (MSNCB), which is not affiliated with and does not sponsor or endorse this site.",
    exam: { blocks: 1, blockSize: 150, blockSeconds: 10800, breakSeconds: 0 }, areas: CMSRN_AREAS, stages: RN_STAGES,
    areasNote: "From the published blueprint: Patient/Care Management 32%, Teamwork and Collaboration 21%, Interprofessional Care 17%, Holistic Care 15% and Professional Concepts 15%. We split Patient/Care Management into four equal study subjects; that split is ours.",
    facts: "The CMSRN is a certification exam for registered nurses with experience in medical-surgical care. It has 150 multiple-choice questions in three hours: 125 count and 25 are unscored trial items. The blueprint has been in use since May 2023 and is about how a medical-surgical nurse works, not only about diseases: patient and care management (32%), nursing teamwork and collaboration (21%), interprofessional care (17%), holistic patient care (15%) and professional concepts (15%). The passing standard score is 95, about 71% of the scored questions.",
    format: "150 questions in one 3-hour sitting",
    links: [["CMSRN certification (MSNCB)", "https://www.msncb.org/CMSRN/Certification"], ["About the CMSRN blueprint (AMSN)", "https://amsn.org/Certification/CMSRN-Update"]],
    results: "Your real result comes from MSNCB, as a standard score with 95 needed to pass.", dateHint: "You choose the date after your application is approved. Leave it empty if you do not know it yet.", shared: "",
    title: "Free CMSRN Practice Questions for Med-Surg Nurses | TebScribe",
    desc: "Free CMSRN practice questions, a timed 150-question exam and study guides for every blueprint domain. No sign-up. Not affiliated with MSNCB.",
    h1: "Free CMSRN practice for medical-surgical nurses",
    extra: ["Taking the ANCC medical-surgical exam instead?", "The clinical, safety and teamwork subjects here are useful for it too, but its outline and format are different, so check the ANCC page for those."]
  }
];
for (const e of EXAMS) {
  e.checked = CHECKED;
  e.app = e.name + " Practice";
  e.outline = e.links[0][1];
  if (e.id === "panre") e.outline = e.links[1][1];
  if (e.id === "anccfnp") e.outline = e.links[1][1];
}
