// Subjects, question types and pools shared by the exam pages built on /exam-prep/ (PA, NP, internal medicine and nursing).
export const TYPES = { diagnosis: "Diagnosis", workup: "History, exam & tests", treatment: "Treatment & next step", pharm: "Medications & safety", prevention: "Prevention & education", mechanism: "Basic science & mechanisms", professional: "Ethics, statistics & professional practice" };
// nursing pools: named after what a nurse does with the information
export const NURSE_TYPES = { assess: "Assessment & recognizing cues", priority: "Priorities & who to see first", action: "Nursing actions & interventions", meds: "Medications & safe administration", teach: "Teaching & discharge", lead: "Delegation, ethics & law" };
export const typesOf = (pool) => (["nu", "er", "ms"].includes(pool) ? NURSE_TYPES : TYPES);
export const SYSTEMS = {
  pn: { cardio: "Cardiovascular", pulm: "Pulmonary", gi: "Gastrointestinal & nutrition", msk: "Musculoskeletal", id: "Infectious disease", neuro: "Neurologic", psych: "Psychiatry & behavioral health", repro: "Reproductive & pregnancy", endo: "Endocrine", eent: "Eyes, ears, nose & throat", heme: "Hematology & oncology", renal: "Renal & electrolytes", derm: "Dermatology", gu: "Genitourinary", pro: "Professional practice, prevention & statistics" },
  im: { cardio: "Cardiovascular disease", pulm: "Pulmonary & critical care", gi: "Gastroenterology & hepatology", id: "Infectious disease", endo: "Endocrinology, diabetes & metabolism", rheum: "Rheumatology & orthopedics", heme: "Hematology", onc: "Medical oncology", renal: "Nephrology, urology & acid-base", neuro: "Neurology", psych: "Psychiatry & substance use", general: "Outpatient, geriatric & multispecialty care", pro: "Ethics, statistics, safety & palliative care" },
  // NCLEX-RN and NCLEX-PN: the eight client-needs categories of the test plans
  nu: { care: "Management & coordination of care", safety: "Safety & infection prevention", promo: "Health promotion & maintenance", psych: "Psychosocial integrity", comfort: "Basic care & comfort", pharm: "Medications & IV therapy", risk: "Reduction of risk potential", adapt: "Physiological adaptation" },
  // CEN: the eleven areas of the content outline
  er: { cardio: "Cardiovascular emergencies", resp: "Respiratory emergencies", neuro: "Neurological emergencies", gi: "Gastrointestinal emergencies", gugyn: "Genitourinary, gynecologic & obstetric emergencies", mental: "Mental health emergencies", medical: "Medical emergencies", ortho: "Musculoskeletal & wound emergencies", heent: "Head, eye, ear, nose & throat emergencies", enviro: "Environment, toxicology & communicable disease", pro: "Professional issues" },
  // CMSRN: the five blueprint domains, with Patient/Care Management (32%) split into four study subjects
  ms: { clinical: "Patient care: medical conditions & nutrition", safety: "Patient care: safety & infection prevention", meds: "Patient care: medications & pain", surgical: "Patient care: surgery & procedures", holistic: "Holistic patient care", interpro: "Interprofessional care", concepts: "Professional concepts", team: "Nursing teamwork & collaboration" }
};
// which exams may use a question: "pa" = PANCE and PANRE, "np" = AANP and ANCC family NP, "im" = IM-ITE and ABIM,
// "rn" / "lpn" = NCLEX-RN / NCLEX-PN, "cen" = CEN, "ms" = CMSRN
export const AUDIENCES = { pn: ["pa", "np"], im: ["im"], nu: ["rn", "lpn"], er: ["cen"], ms: ["ms"] };
