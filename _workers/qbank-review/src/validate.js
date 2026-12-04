// Port of validateQuestion() from tests/check-qbank.mjs (the repository's question validator), kept
// byte-for-byte equivalent in behaviour so a correction accepted here would also pass the repository check.
// test/validate-parity.test.mjs runs both on the same fixtures and fails if they ever drift apart.
// If you change the rules in tests/check-qbank.mjs, copy the function here again.
export const STEPS = ["step1", "step2ck", "step3"];
export const SYSTEMS = ["general", "immune-heme", "neuro-psych", "msk-skin", "cardio", "resp", "renal", "gi", "repro", "endo", "multisystem", "biostats", "ethics"];
export const DISCIPLINES = ["anatomy", "physiology", "biochem-genetics", "pathology", "pharmacology", "microbiology", "immunology", "behavioral", "biostats", "ethics-communication", "patient-safety", "medicine", "surgery", "pediatrics", "obgyn", "psychiatry", "emergency", "preventive"];
export const STATUS = ["draft-ai", "physician-reviewed"];

const isStr = (v, min = 1) => typeof v === "string" && v.trim().length >= min;

export function validateQuestion(q, where, fail) {
  const w = `${where} ${q && q.id ? q.id : "(no id)"}`;
  if (!q || typeof q !== "object") return fail(`${w}: not an object`);
  if (!isStr(q.id) || !/^[a-z0-9][a-z0-9-]{2,40}$/.test(q.id)) fail(`${w}: id must match [a-z0-9-]{3,41}`);
  if (!STEPS.includes(q.step)) fail(`${w}: step "${q.step}"`);
  if (!SYSTEMS.includes(q.system)) fail(`${w}: system "${q.system}"`);
  if (!DISCIPLINES.includes(q.discipline)) fail(`${w}: discipline "${q.discipline}"`);
  if (!isStr(q.topic, 3) || q.topic.length > 70) fail(`${w}: topic (3-70 chars)`);
  if (![1, 2, 3].includes(q.difficulty)) fail(`${w}: difficulty must be 1, 2 or 3`);
  if (!Array.isArray(q.tags) || q.tags.some((t) => !/^[a-z0-9-]{2,30}$/.test(t))) fail(`${w}: tags must be an array of kebab-case strings`);
  if (!isStr(q.stem, 120)) fail(`${w}: stem too short (min 120 chars)`);
  if (!isStr(q.lead, 15) || !/[?:]$/.test(q.lead.trim())) fail(`${w}: lead must be a question ending in ? or :`);
  if (q.table !== undefined) {
    const t = q.table;
    if (!t || !Array.isArray(t.headers) || !Array.isArray(t.rows) || t.rows.some((r) => !Array.isArray(r) || r.length !== t.headers.length)) fail(`${w}: table needs headers[] and rows[][] of equal width`);
  }
  const ch = q.choices;
  if (!Array.isArray(ch) || ch.length < 4 || ch.length > 8) fail(`${w}: 4-8 choices required`);
  else {
    ch.forEach((c, i) => {
      if (!c || c.id !== "ABCDEFGH"[i]) fail(`${w}: choice ${i} id must be "${"ABCDEFGH"[i]}"`);
      if (!c || !isStr(c.text)) fail(`${w}: choice ${i} text missing`);
    });
    if (new Set(ch.map((c) => (c.text || "").trim().toLowerCase())).size !== ch.length) fail(`${w}: duplicate choice text`);
    if (!ch.some((c) => c.id === q.answer)) fail(`${w}: answer "${q.answer}" is not a choice id`);
    const ex = q.explanation;
    if (!ex || typeof ex !== "object") fail(`${w}: explanation missing`);
    else {
      if (!isStr(ex.summary, 30)) fail(`${w}: explanation.summary (educational objective, min 30 chars)`);
      if (!isStr(ex.correct, 150)) fail(`${w}: explanation.correct too short (min 150 chars)`);
      if (!isStr(ex.pearl, 20)) fail(`${w}: explanation.pearl missing`);
      if (ex.imgNote !== undefined && !isStr(ex.imgNote, 20)) fail(`${w}: explanation.imgNote too short`);
      if (ex.highYield !== undefined) {
        const hy = ex.highYield;
        if (!Array.isArray(hy) || hy.length < 3 || hy.length > 6) fail(`${w}: explanation.highYield must be an array of 3-6 points`);
        else {
          hy.forEach((h, i) => { if (!isStr(h, 15) || h.length > 240) fail(`${w}: explanation.highYield[${i}] must be 15-240 characters`); });
          if (new Set(hy.map((h) => String(h).trim().toLowerCase())).size !== hy.length) fail(`${w}: explanation.highYield has duplicate points`);
        }
      }
      if (ex.mnemonic !== undefined) {
        const mn = ex.mnemonic;
        if (!mn || typeof mn !== "object") fail(`${w}: explanation.mnemonic must be an object`);
        else {
          if (!["acronym", "phrase", "image", "story", "rule", "contrast"].includes(mn.type)) fail(`${w}: explanation.mnemonic.type must be acronym, phrase, image, story, rule or contrast`);
          if (!["classic", "original"].includes(mn.source)) fail(`${w}: explanation.mnemonic.source must be classic or original`);
          if (!isStr(mn.text, 2) || mn.text.length > 90) fail(`${w}: explanation.mnemonic.text must be 2-90 characters`);
          if (mn.type === "acronym") {
            if (!Array.isArray(mn.meaning) || mn.meaning.length < 2 || mn.meaning.some((m) => !isStr(m, 2) || m.length > 120)) fail(`${w}: an acronym mnemonic needs meaning[] with one entry per letter`);
            else if (isStr(mn.text)) {
              const letters = mn.text.toUpperCase().replace(/[^A-Z0-9]/g, "");
              const initials = mn.meaning.map((m) => (m.match(/[A-Za-z0-9]/) || [""])[0].toUpperCase()).join("");
              if (letters !== initials) fail(`${w}: mnemonic "${mn.text}" does not match the first letters of its meaning entries (${initials})`);
            }
          } else if (!isStr(mn.meaning, 15) || mn.meaning.length > 400) fail(`${w}: a ${mn.type} mnemonic needs meaning as a 15-400 character explanation`);
          if (mn.note !== undefined && (!isStr(mn.note, 5) || mn.note.length > 200)) fail(`${w}: explanation.mnemonic.note must be 5-200 characters`);
        }
      }
      const d = ex.distractors || {};
      for (const c of ch) if (c.id !== q.answer && !isStr(d[c.id], 25)) fail(`${w}: explanation.distractors.${c.id} missing or too short`);
      for (const k of Object.keys(d)) if (!ch.some((c) => c.id === k) || k === q.answer) fail(`${w}: explanation.distractors.${k} is not a wrong choice`);
    }
  }
  if (q.glossary !== undefined && (!Array.isArray(q.glossary) || q.glossary.some((g) => !g || !isStr(g.term) || !isStr(g.plain)))) fail(`${w}: glossary entries need term + plain`);
  if (q.glossary) for (const g of q.glossary) if (!(q.stem + " " + q.lead).toLowerCase().includes(g.term.toLowerCase())) fail(`${w}: glossary term "${g.term}" does not appear in the stem`);
  if (!Array.isArray(q.refs) || q.refs.length < 1 || q.refs.some((r) => !isStr(r, 5))) fail(`${w}: refs needs at least one "what to review" string`);
  if (!STATUS.includes(q.status)) fail(`${w}: status "${q.status}"`);
  const blob = JSON.stringify(q);
  if (/<[a-z/][^>]*>/i.test(blob)) fail(`${w}: contains HTML markup (plain text only; use \\n\\n for paragraphs)`);
  if (/\b(uworld|amboss|kaplan(?![- ]meier)|first aid for the usmle|nbme form|usmle-rx|boards and beyond|pathoma|sketchy)\b/i.test(blob)) fail(`${w}: names a commercial prep product (content must be original and self-contained)`);
}

/** Convenience wrapper: returns the list of failure messages (empty = valid). */
export function questionErrors(q, where = "correction") {
  const errors = [];
  validateQuestion(q, where, (m) => { errors.push(m); });
  return errors;
}
