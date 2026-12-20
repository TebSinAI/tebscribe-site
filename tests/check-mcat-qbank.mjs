// Question-bank guard for /mcat/ (MCAT practice). See docs/mcat-practice/AUTHORING.md.
// A data file is { "passages": [...], "questions": [...] }. Passage questions carry passageId; discrete questions do not.
// Usage: node tests/check-mcat-qbank.mjs [file.json ...]   (no args = whole bank + manifest)
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(ROOT, "mcat", "data");
// step = exam section
export const STEPS = ["cp", "cars", "bb", "ps"];
// system = subject (what "study by subject" filters on)
export const SYSTEMS = ["biochemistry", "biology", "general-chemistry", "organic-chemistry", "physics", "psychology", "sociology", "cars-humanities", "cars-social-sciences"];
// discipline = skill: the four science reasoning skills, or the three CARS skills
export const SCI_SKILLS = ["knowledge", "reasoning", "research-design", "data-stats"];
export const CARS_SKILLS = ["foundations", "within-text", "beyond-text"];
export const DISCIPLINES = SCI_SKILLS.concat(CARS_SKILLS);
export const TRAPS = ["extreme", "out-of-scope", "true-but-irrelevant", "reversal", "half-right", "too-narrow", "too-broad", "misread-detail", "wrong-tone", "unsupported-inference"];
const STATUS = ["draft-ai", "expert-reviewed"];
const NON_Q = new Set(["manifest.json", "config.json", "guides.json"]);
const BANNED = /\b(uworld|kaplan|princeton review|blueprint|next step|jack westin|altius|examkrackers|khan academy|magoosh|medschoolcoach|berkeley review|the berkeley|mcat self prep|anki|aamc (?:sample|practice|section bank|question pack|official prep)|sketchy|pathoma)\b/i;

let bad = 0;
const fail = (m) => { bad++; console.error("FAIL " + m); };
const isStr = (v, min = 1) => typeof v === "string" && v.trim().length >= min;
const words = (s) => (String(s).match(/\S+/g) || []).length;

export function validatePassage(p, where, fail) {
  const w = `${where} ${p && p.id ? p.id : "(no id)"}`;
  if (!p || typeof p !== "object") return fail(`${w}: passage not an object`);
  if (!isStr(p.id) || !/^mp-(cp|cars|bb|ps)-[0-9]{3}$/.test(p.id)) fail(`${w}: passage id must look like mp-cp-001`);
  if (!STEPS.includes(p.section)) fail(`${w}: section "${p.section}"`);
  if (!SYSTEMS.includes(p.subject)) fail(`${w}: subject "${p.subject}"`);
  if (!isStr(p.title, 3) || p.title.length > 90) fail(`${w}: title (3-90 chars; internal, not shown during a test)`);
  if (!Array.isArray(p.paragraphs) || p.paragraphs.length < 3 || p.paragraphs.some((x) => !isStr(x, 40))) fail(`${w}: paragraphs[] needs at least 3 paragraphs of 40+ chars`);
  const n = Array.isArray(p.paragraphs) ? words(p.paragraphs.join(" ")) : 0;
  if (p.section === "cars" && (n < 450 || n > 700)) fail(`${w}: CARS passage is ${n} words (450-700)`);
  if (p.section !== "cars" && (n < 200 || n > 600)) fail(`${w}: science passage is ${n} words (200-600)`);
  for (const k of ["figure", "figure2"]) if (p[k] !== undefined) {
    const t = p[k];
    if (!t || !isStr(t.caption, 5) || !Array.isArray(t.headers) || !Array.isArray(t.rows) || !t.rows.length || t.rows.some((r) => !Array.isArray(r) || r.length !== t.headers.length)) fail(`${w}: ${k} needs caption, headers[] and rows[][] of equal width`);
  }
  const m = p.map;
  if (!m || typeof m !== "object") fail(`${w}: map missing`);
  else {
    if (!isStr(m.mainIdea, 30) || m.mainIdea.length > 300) fail(`${w}: map.mainIdea (30-300 chars)`);
    if (p.section === "cars" && (!isStr(m.tone, 3) || m.tone.length > 120)) fail(`${w}: map.tone (CARS passages)`);
    if (!Array.isArray(m.paragraphs) || (Array.isArray(p.paragraphs) && m.paragraphs.length !== p.paragraphs.length) || m.paragraphs.some((x) => !isStr(x, 10) || x.length > 220)) fail(`${w}: map.paragraphs must have one 10-220 char line per passage paragraph`);
  }
  if (!STATUS.includes(p.status)) fail(`${w}: status "${p.status}"`);
  const blob = JSON.stringify(p);
  if (/<[a-z/][^>]*>/i.test(blob)) fail(`${w}: contains HTML markup`);
  if (BANNED.test(blob)) fail(`${w}: names a commercial prep product or official item`);
}

export function validateQuestion(q, where, fail, passages) {
  const w = `${where} ${q && q.id ? q.id : "(no id)"}`;
  if (!q || typeof q !== "object") return fail(`${w}: not an object`);
  if (!isStr(q.id) || !/^mc-(cp|cars|bb|ps)-[0-9]{3}$/.test(q.id)) fail(`${w}: id must look like mc-cp-001`);
  if (!STEPS.includes(q.step)) fail(`${w}: step "${q.step}"`);
  if (!SYSTEMS.includes(q.system)) fail(`${w}: system "${q.system}"`);
  const cars = q.step === "cars";
  if (!(cars ? CARS_SKILLS : SCI_SKILLS).includes(q.discipline)) fail(`${w}: discipline "${q.discipline}" not a ${cars ? "CARS" : "science"} skill`);
  if (cars && !q.passageId) fail(`${w}: every CARS question needs a passageId`);
  if (q.passageId !== undefined) {
    const p = passages && passages.get(q.passageId);
    if (!p) fail(`${w}: passageId "${q.passageId}" not found in the same file`);
    else if (p.section !== q.step) fail(`${w}: passage section ${p.section} differs from step ${q.step}`);
  }
  if (!isStr(q.topic, 3) || q.topic.length > 70) fail(`${w}: topic (3-70 chars)`);
  if (![1, 2, 3].includes(q.difficulty)) fail(`${w}: difficulty must be 1, 2 or 3`);
  if (!Array.isArray(q.tags) || q.tags.some((t) => !/^[a-z0-9-]{2,30}$/.test(t))) fail(`${w}: tags must be kebab-case strings`);
  if (q.passageId) { if (q.stem !== undefined && q.stem !== "" && !isStr(q.stem, 20)) fail(`${w}: stem, if given, min 20 chars`); }
  else if (!isStr(q.stem, 60)) fail(`${w}: discrete question stem too short (min 60 chars)`);
  if (!isStr(q.lead, 10) || !/[?:.]$/.test(q.lead.trim())) fail(`${w}: lead must be a question ending in ?, : or .`);
  if (q.table !== undefined) {
    const t = q.table;
    if (!t || !Array.isArray(t.headers) || !Array.isArray(t.rows) || t.rows.some((r) => !Array.isArray(r) || r.length !== t.headers.length)) fail(`${w}: table needs headers[] and rows[][] of equal width`);
  }
  if (q.ref !== undefined && (!Array.isArray(q.ref) || q.ref.some((i) => !Number.isInteger(i) || i < 1 || (passages && passages.get(q.passageId) && i > passages.get(q.passageId).paragraphs.length)))) fail(`${w}: ref must list 1-based paragraph numbers in the passage`);
  if (cars && (!Array.isArray(q.ref) || !q.ref.length)) fail(`${w}: CARS questions need ref (paragraphs holding the evidence)`);
  const ch = q.choices;
  if (!Array.isArray(ch) || ch.length !== 4) fail(`${w}: exactly 4 choices (A-D)`);
  else {
    ch.forEach((c, i) => {
      if (!c || c.id !== "ABCD"[i]) fail(`${w}: choice ${i} id must be "${"ABCD"[i]}"`);
      if (!c || !isStr(c.text)) fail(`${w}: choice ${i} text missing`);
    });
    if (new Set(ch.map((c) => (c.text || "").trim().toLowerCase())).size !== ch.length) fail(`${w}: duplicate choice text`);
    if (!ch.some((c) => c.id === q.answer)) fail(`${w}: answer "${q.answer}" is not a choice id`);
    else {
      // Test-wise students pick the longest choice: the key must not stand out by length.
      const keyLen = (ch.find((c) => c.id === q.answer).text || "").length;
      const maxWrong = Math.max(...ch.filter((c) => c.id !== q.answer).map((c) => (c.text || "").length));
      if (keyLen > maxWrong * 1.15 && keyLen - maxWrong > 8) fail(`${w}: the correct choice (${keyLen} chars) is clearly longer than every wrong choice (max ${maxWrong}); even out the lengths`);
    }
    const ex = q.explanation;
    if (!ex || typeof ex !== "object") fail(`${w}: explanation missing`);
    else {
      if (!isStr(ex.summary, 30)) fail(`${w}: explanation.summary (min 30 chars)`);
      if (!isStr(ex.correct, 120)) fail(`${w}: explanation.correct too short (min 120 chars)`);
      if (!isStr(ex.pearl, 20)) fail(`${w}: explanation.pearl missing`);
      const hy = ex.highYield;
      if (!Array.isArray(hy) || hy.length < 3 || hy.length > 6) fail(`${w}: explanation.highYield must be 3-6 points`);
      else hy.forEach((h, i) => { if (!isStr(h, 15) || h.length > 240) fail(`${w}: explanation.highYield[${i}] must be 15-240 characters`); });
      const mn = ex.mnemonic;
      if (!mn || typeof mn !== "object") fail(`${w}: explanation.mnemonic missing`);
      else {
        if (!["acronym", "phrase", "image", "story", "rule", "contrast"].includes(mn.type)) fail(`${w}: mnemonic.type`);
        if (!["classic", "original"].includes(mn.source)) fail(`${w}: mnemonic.source must be classic or original`);
        if (!isStr(mn.text, 2) || mn.text.length > 90) fail(`${w}: mnemonic.text must be 2-90 characters`);
        if (mn.type === "acronym") {
          if (!Array.isArray(mn.meaning) || mn.meaning.length < 2 || mn.meaning.some((m) => !isStr(m, 2) || m.length > 120)) fail(`${w}: an acronym needs meaning[] with one entry per letter`);
          else if (isStr(mn.text)) {
            const letters = mn.text.toUpperCase().replace(/[^A-Z0-9]/g, "");
            const initials = mn.meaning.map((m) => (m.match(/[A-Za-z0-9]/) || [""])[0].toUpperCase()).join("");
            if (letters !== initials) fail(`${w}: mnemonic "${mn.text}" does not match its meaning initials (${initials})`);
          }
        } else if (!isStr(mn.meaning, 15) || mn.meaning.length > 400) fail(`${w}: a ${mn.type} mnemonic needs meaning (15-400 chars)`);
        if (mn.note !== undefined && (!isStr(mn.note, 5) || mn.note.length > 200)) fail(`${w}: mnemonic.note 5-200 characters`);
      }
      const d = ex.distractors || {};
      for (const c of ch) if (c.id !== q.answer && !isStr(d[c.id], 25)) fail(`${w}: explanation.distractors.${c.id} missing or too short`);
      for (const k of Object.keys(d)) if (!ch.some((c) => c.id === k) || k === q.answer) fail(`${w}: explanation.distractors.${k} is not a wrong choice`);
      if (cars) {
        const t = ex.traps || {};
        for (const c of ch) if (c.id !== q.answer && !TRAPS.includes(t[c.id])) fail(`${w}: explanation.traps.${c.id} must be one of ${TRAPS.join(", ")}`);
        if (!isStr(ex.qtype, 3)) fail(`${w}: explanation.qtype (CARS question type) missing`);
      }
    }
  }
  if (!Array.isArray(q.refs) || q.refs.length < 1 || q.refs.some((r) => !isStr(r, 5))) fail(`${w}: refs needs at least one "what to review" string`);
  if (!STATUS.includes(q.status)) fail(`${w}: status "${q.status}"`);
  const blob = JSON.stringify(q);
  if (/<[a-z/][^>]*>/i.test(blob)) fail(`${w}: contains HTML markup (plain text only)`);
  if (BANNED.test(blob)) fail(`${w}: names a commercial prep product or official item`);
}

export function validateFile(doc, name, fail) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc) || !Array.isArray(doc.questions)) { fail(`${name}: top level must be { passages: [], questions: [] }`); return { questions: [], passages: [] }; }
  const passages = Array.isArray(doc.passages) ? doc.passages : [];
  const pm = new Map();
  for (const p of passages) { validatePassage(p, name, fail); if (p && p.id) { if (pm.has(p.id)) fail(`${name} ${p.id}: duplicate passage id`); pm.set(p.id, p); } }
  for (const q of doc.questions) validateQuestion(q, name, fail, pm);
  for (const p of passages) {
    const n = doc.questions.filter((q) => q && q.passageId === p.id).length;
    const lo = p.section === "cars" ? 5 : 4, hi = p.section === "cars" ? 7 : 7;
    if (n < lo || n > hi) fail(`${name} ${p.id}: has ${n} questions (${lo}-${hi})`);
  }
  return { questions: doc.questions, passages };
}

function main() {
  const args = process.argv.slice(2);
  const files = args.length ? args : (existsSync(DATA) ? readdirSync(DATA).filter((f) => f.endsWith(".json") && !NON_Q.has(f)).sort().map((f) => join(DATA, f)) : []);
  const mns = new Map();
  const ids = new Map(), pids = new Map(), letters = {}, perStep = {}, perSystem = {}, perSkill = {};
  let n = 0, np = 0, nd = 0;
  for (const f of files) {
    let doc;
    try { doc = JSON.parse(readFileSync(f, "utf8")); } catch (e) { fail(`${basename(f)}: invalid JSON (${e.message})`); continue; }
    const r = validateFile(doc, basename(f), fail);
    for (const p of r.passages) if (p && p.id) { if (pids.has(p.id)) fail(`${basename(f)} ${p.id}: duplicate passage id (also in ${pids.get(p.id)})`); else pids.set(p.id, basename(f)); np++; }
    const fl = {};
    for (const q of r.questions) {
      if (!q) continue;
      if (q.id) { if (ids.has(q.id)) fail(`${basename(f)} ${q.id}: duplicate id (also in ${ids.get(q.id)})`); else ids.set(q.id, basename(f)); }
      const mt = q.explanation && q.explanation.mnemonic && String(q.explanation.mnemonic.text || "").trim().toLowerCase();
      if (mt) { if (mns.has(mt)) fail(`${basename(f)} ${q.id}: memory aid "${q.explanation.mnemonic.text}" repeats ${mns.get(mt)}; write a new one`); else mns.set(mt, q.id); }
      if (q.answer) { letters[q.answer] = (letters[q.answer] || 0) + 1; fl[q.answer] = (fl[q.answer] || 0) + 1; }
      perStep[q.step] = (perStep[q.step] || 0) + 1; perSystem[q.system] = (perSystem[q.system] || 0) + 1; perSkill[q.discipline] = (perSkill[q.discipline] || 0) + 1;
      if (!q.passageId) nd++;
      n++;
    }
    const top = Math.max(0, ...Object.values(fl));
    if (r.questions.length >= 12 && top / r.questions.length > 0.36) fail(`${basename(f)}: one answer letter is correct in ${top}/${r.questions.length} questions (max 36%)`);
  }
  if (!args.length) {
    const mf = join(DATA, "manifest.json");
    if (!existsSync(mf)) fail("mcat/data/manifest.json missing");
    else {
      const m = JSON.parse(readFileSync(mf, "utf8"));
      const listed = (m.files || []).map((x) => x.file).sort();
      const onDisk = files.map((f) => basename(f)).sort();
      if (listed.join() !== onDisk.join()) fail(`manifest.json files do not match mcat/data/`);
      for (const x of m.files || []) {
        const real = JSON.parse(readFileSync(join(DATA, x.file), "utf8")).questions.length;
        if (x.count !== real) fail(`manifest.json: ${x.file} count ${x.count} but file has ${real}`);
      }
    }
  }
  console.log(`${files.length} files, ${np} passages, ${n} questions (${nd} discrete), sections ${JSON.stringify(perStep)}, answers ${JSON.stringify(letters)}, ${bad} failing`);
  if (!args.length) console.log("by subject " + JSON.stringify(perSystem) + "\nby skill " + JSON.stringify(perSkill));
  return bad;
}

if (process.argv[1] && process.argv[1].endsWith("check-mcat-qbank.mjs")) process.exit(main() ? 1 : 0);
