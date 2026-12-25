// Settings of every exam page built on /exam-prep/. Edit here, then run: node _tools/exam-prep/build.mjs
// Facts were read on the owners' own pages on December 25, 2026 (see docs/exam-prep/README.md for the sources).
const CHECKED = "December 25, 2026";

const PANCE_AREAS = { cardio: 11, pulm: 9, gi: 8, msk: 8, id: 7, neuro: 7, psych: 7, repro: 7, endo: 6, eent: 6, heme: 5, renal: 5, derm: 4, gu: 4, pro: 6 };
const PANRE_AREAS = { cardio: 12, gi: 10, pulm: 10, endo: 8, eent: 8, msk: 8, id: 7, psych: 7, derm: 5, gu: 5, neuro: 5, repro: 5, heme: 4, renal: 4, pro: 2 };
// IM: 18 published categories grouped onto our 13 subjects. general = dermatology 3, geriatrics 3, obstetrics and
// gynecology 3, allergy 2, ophthalmology 1, otolaryngology and dental 1; pro = miscellaneous 2.
const IM_AREAS = { cardio: 14, endo: 9, gi: 9, id: 9, pulm: 9, rheum: 9, heme: 6, onc: 6, renal: 6, neuro: 4, psych: 4, general: 13, pro: 2 };

const PA_STAGES = [["pa1", "PA student, didactic year"], ["pa2", "PA student, clinical year"], ["grad", "Graduate preparing for the PANCE"], ["pac", "Certified PA, recertifying"], ["other", "Other"]];
const NP_STAGES = [["npstudent", "NP student"], ["npgrad", "NP graduate preparing for the exam"], ["np", "Certified NP"], ["other", "Other"]];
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
  }
];
for (const e of EXAMS) {
  e.checked = CHECKED;
  e.app = e.name + " Practice";
  e.outline = e.links[0][1];
  if (e.id === "panre") e.outline = e.links[1][1];
  if (e.id === "anccfnp") e.outline = e.links[1][1];
}
