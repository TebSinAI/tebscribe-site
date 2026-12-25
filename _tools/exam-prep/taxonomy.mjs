// Subjects, question types and pools shared by the exam pages built on /exam-prep/ (PANCE, PANRE, NP and internal medicine).
export const TYPES = { diagnosis: "Diagnosis", workup: "History, exam & tests", treatment: "Treatment & next step", pharm: "Medications & safety", prevention: "Prevention & education", mechanism: "Basic science & mechanisms", professional: "Ethics, statistics & professional practice" };
export const SYSTEMS = {
  pn: { cardio: "Cardiovascular", pulm: "Pulmonary", gi: "Gastrointestinal & nutrition", msk: "Musculoskeletal", id: "Infectious disease", neuro: "Neurologic", psych: "Psychiatry & behavioral health", repro: "Reproductive & pregnancy", endo: "Endocrine", eent: "Eyes, ears, nose & throat", heme: "Hematology & oncology", renal: "Renal & electrolytes", derm: "Dermatology", gu: "Genitourinary", pro: "Professional practice, prevention & statistics" },
  im: { cardio: "Cardiovascular disease", pulm: "Pulmonary & critical care", gi: "Gastroenterology & hepatology", id: "Infectious disease", endo: "Endocrinology, diabetes & metabolism", rheum: "Rheumatology & orthopedics", heme: "Hematology", onc: "Medical oncology", renal: "Nephrology, urology & acid-base", neuro: "Neurology", psych: "Psychiatry & substance use", general: "Outpatient, geriatric & multispecialty care", pro: "Ethics, statistics, safety & palliative care" }
};
// which exams may use a question: "pa" = PANCE and PANRE, "np" = AANP and ANCC family NP, "im" = IM-ITE and ABIM
export const AUDIENCES = { pn: ["pa", "np"], im: ["im"] };
