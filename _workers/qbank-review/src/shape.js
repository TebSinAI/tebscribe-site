// Converts between the repository's question format (docs/usmle-practice/AUTHORING.md) and the "model shape"
// used in structured outputs. Structured outputs need every object to have fixed keys, so the two places where
// the repository format uses dynamic keys or a string-or-array value are reshaped:
//   explanation.distractors  {"A": "...", "C": "..."}   <->  [{ choice: "A", text: "..." }, ...]
//   explanation.mnemonic.meaning  string[] | string     <->  meaningList (acronym) | meaningText (phrase, image)
// Keys are emitted in the repository's usual order so a folded correction diffs cleanly.

const ORDER = ["id", "step", "system", "discipline", "topic", "difficulty", "tags", "stem", "table", "lead", "choices", "answer", "explanation", "glossary", "refs", "status"];
const EX_ORDER = ["summary", "correct", "distractors", "pearl", "imgNote", "highYield", "mnemonic"];

export function toModelShape(q) {
  const m = JSON.parse(JSON.stringify(q));
  const ex = m.explanation;
  if (ex && typeof ex === "object") {
    if (ex.distractors && typeof ex.distractors === "object" && !Array.isArray(ex.distractors)) {
      ex.distractors = Object.entries(ex.distractors).map(([choice, text]) => ({ choice, text }));
    }
    const mn = ex.mnemonic;
    if (mn && typeof mn === "object") {
      if (Array.isArray(mn.meaning)) mn.meaningList = mn.meaning;
      else if (typeof mn.meaning === "string") mn.meaningText = mn.meaning;
      delete mn.meaning;
    }
  }
  return m;
}

export function fromModelShape(m) {
  const q = JSON.parse(JSON.stringify(m));
  const ex = q.explanation;
  if (ex && typeof ex === "object") {
    if (Array.isArray(ex.distractors)) {
      const d = {};
      for (const it of ex.distractors) if (it && typeof it.choice === "string") d[it.choice] = it.text;
      ex.distractors = d;
    }
    const mn = ex.mnemonic;
    if (mn && typeof mn === "object") {
      const meaning = mn.type === "acronym" ? (mn.meaningList ?? mn.meaningText) : (mn.meaningText ?? mn.meaningList);
      delete mn.meaningList; delete mn.meaningText;
      const out = { type: mn.type, source: mn.source, text: mn.text, meaning };
      if (mn.note !== undefined && mn.note !== null && mn.note !== "") out.note = mn.note;
      ex.mnemonic = out;
    }
    for (const k of ["imgNote", "mnemonic"]) if (ex[k] === null) delete ex[k];
    q.explanation = orderKeys(ex, EX_ORDER);
  }
  for (const k of ["table", "glossary"]) if (q[k] === null) delete q[k];
  if (q.table && q.table.caption == null) delete q.table.caption;
  return orderKeys(q, ORDER);
}

function orderKeys(obj, order) {
  const out = {};
  for (const k of order) if (obj[k] !== undefined) out[k] = obj[k];
  for (const k of Object.keys(obj)) if (!(k in out) && obj[k] !== undefined) out[k] = obj[k];
  return out;
}

/** The question as the blind solver sees it: no key, no explanation, no review pointers. */
export function blindQuestion(q) {
  const out = { step: q.step, stem: q.stem };
  if (q.table) out.table = q.table;
  out.lead = q.lead;
  out.choices = q.choices;
  if (q.glossary) out.glossary = q.glossary;
  return out;
}

export function answerText(q) {
  const c = (q.choices || []).find((x) => x.id === q.answer);
  return c ? String(c.text).trim().toLowerCase() : "";
}
