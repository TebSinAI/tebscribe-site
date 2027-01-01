// Question-bank guard for /pa/ (PANCE) and /np/ (FNP certification practice). See docs/panp-practice/AUTHORING.md.
// PANCE: 5 choices, PANCE content and task areas; FNP: 4 choices, FNP body systems, domains and one age tag.
// Usage: node tests/check-panp-qbank.mjs [file.json ...]   (no args = whole bank + manifest)
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIRS = { pance: join(ROOT, "pa", "data"), fnp: join(ROOT, "np", "data") };
export const STEPS = ["pance", "fnp"];
export const PANCE_SYSTEMS = ["cardiovascular", "dermatologic", "endocrine", "eent", "gastrointestinal", "genitourinary", "hematologic", "infectious", "musculoskeletal", "neurologic", "psychiatric", "pulmonary", "renal", "reproductive", "professional"];
export const FNP_SYSTEMS = ["cardiovascular", "endocrine", "gastrointestinal", "genitourinary", "eent", "hematologic", "immune", "dermatologic", "musculoskeletal", "neurologic", "psychiatric", "reproductive", "pulmonary", "professional"];
export const SYSTEMS = [...new Set([...PANCE_SYSTEMS, ...FNP_SYSTEMS])];
export const FORMS = ["form-1", "form-2"];
export const AGES = ["age-newborn", "age-infant", "age-child", "age-adolescent", "age-young-adult", "age-middle-adult", "age-older-adult", "age-none"];
export const PANCE_TASKS = ["history-exam", "diagnostics", "diagnosis", "health-maintenance", "clinical-intervention", "pharmacology", "basic-science", "professional"];
export const FNP_DOMAINS = ["assess", "diagnosis", "plan", "implement", "evaluate"];
export const DISCIPLINES = [...new Set([...PANCE_TASKS, ...FNP_DOMAINS])];
const STATUS = ["draft-ai", "physician-reviewed"];
const NON_Q = new Set(["manifest.json", "labs.json", "config.json", "guides.json"]);

let bad = 0;
const fail = (m) => { bad++; console.error("FAIL " + m); };
const isStr = (v, min = 1) => typeof v === "string" && v.trim().length >= min;

export function validateQuestion(q, where, fail) {
  const w = `${where} ${q && q.id ? q.id : "(no id)"}`;
  if (!q || typeof q !== "object") return fail(`${w}: not an object`);
  if (!isStr(q.id) || !/^[a-z0-9][a-z0-9-]{2,40}$/.test(q.id)) fail(`${w}: id must match [a-z0-9-]{3,41}`);
  if (!STEPS.includes(q.step)) fail(`${w}: step "${q.step}"`);
  const fnp = q.step === "fnp";
  if (!(fnp ? FNP_SYSTEMS : PANCE_SYSTEMS).includes(q.system)) fail(`${w}: system "${q.system}" is not a ${q.step} system`);
  if (!(fnp ? FNP_DOMAINS : PANCE_TASKS).includes(q.discipline)) fail(`${w}: discipline "${q.discipline}" is not a ${q.step} ${fnp ? "domain" : "task area"}`);
  if (!fnp && (q.system === "professional") !== (q.discipline === "professional")) fail(`${w}: PANCE professional-practice questions use system and discipline "professional" together`);
  if (q.id && !new RegExp("^" + (fnp ? "np" : "pa") + "-").test(q.id)) fail(`${w}: ${q.step} ids start with ${fnp ? "np-" : "pa-"}`);
  if (!isStr(q.topic, 3) || q.topic.length > 70) fail(`${w}: topic (3-70 chars)`);
  if (![1, 2, 3].includes(q.difficulty)) fail(`${w}: difficulty must be 1, 2 or 3`);
  if (!Array.isArray(q.tags) || q.tags.some((t) => !/^[a-z0-9-]{2,30}$/.test(t))) fail(`${w}: tags must be an array of kebab-case strings`);
  else {
    if (q.tags.filter((t) => FORMS.includes(t)).length !== 1) fail(`${w}: tags need exactly one of ${FORMS.join(", ")}`);
    const nAge = q.tags.filter((t) => AGES.includes(t)).length;
    if (q.step === "fnp" && nAge !== 1) fail(`${w}: FNP questions need exactly one of ${AGES.join(", ")}`);
    if (q.step === "pance" && nAge) fail(`${w}: PANCE questions use peds / geriatric tags, not age-* tags`);
  }
  if (!isStr(q.stem, 40)) fail(`${w}: stem too short (min 40 chars)`);
  if (!isStr(q.lead, 15) || !/[?:]$/.test(q.lead.trim())) fail(`${w}: lead must be a question ending in ? or :`);
  if (q.table !== undefined) {
    const t = q.table;
    if (!t || !Array.isArray(t.headers) || !Array.isArray(t.rows) || t.rows.some((r) => !Array.isArray(r) || r.length !== t.headers.length)) fail(`${w}: table needs headers[] and rows[][] of equal width`);
  }
  const ch = q.choices;
  const nCh = q.step === "fnp" ? 4 : 5;
  if (!Array.isArray(ch) || ch.length !== nCh) fail(`${w}: exactly ${nCh} choices required for ${q.step}`);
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
  if (/\b(uworld|amboss|kaplan(?![- ]meier)|first aid for the usmle|nbme form|usmle-rx|boards and beyond|pathoma|sketchy|truelearn|fiser|behind the knife|surgpass|boardvitals|statpearls|qstream|absite quest|sabiston|schwartz|score portal|tintinalli|rosen'?s|roberts and hedges|hippo ?em|em:rap|emrap|ccme|crashcart|rosh review|peer ?(ix|x|xi|xii)|board ?vitals|abem sample|pance prep pearls|rosh|smarty pance|pance pros|fitzgerald|leik|apea|barkley|hippo pance|exam master|nccpa sample|aanp sample|ancc sample)\b/i.test(blob)) fail(`${w}: names a commercial prep product (content must be original and self-contained)`);
}

function main() {
  const args = process.argv.slice(2);
  const bankFiles = (dir) => existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json") && !NON_Q.has(f) && !/^guides/.test(f)).sort().map((f) => join(dir, f)) : [];
  const files = args.length ? args : Object.values(DIRS).flatMap(bankFiles);
  const ids = new Map(), letters = {}, perStep = {}, perSystem = {};
  const noHY = [];
  const perForm = {}, perFormSystem = {}, perAge = {};
  let withMn = 0;
  let n = 0;
  for (const f of files) {
    let arr;
    try { arr = JSON.parse(readFileSync(f, "utf8")); } catch (e) { fail(`${basename(f)}: invalid JSON (${e.message})`); continue; }
    if (!Array.isArray(arr)) { fail(`${basename(f)}: top level must be an array of questions`); continue; }
    const fl = {};
    for (const q of arr) {
      validateQuestion(q, basename(f), fail);
      if (q && q.id) { if (ids.has(q.id)) fail(`${basename(f)} ${q.id}: duplicate id (also in ${ids.get(q.id)})`); else ids.set(q.id, basename(f)); }
      if (q && q.answer) { letters[q.answer] = (letters[q.answer] || 0) + 1; fl[q.answer] = (fl[q.answer] || 0) + 1; }
      if (q) { perStep[q.step] = (perStep[q.step] || 0) + 1; perSystem[q.system] = (perSystem[q.system] || 0) + 1; }
      if (q && Array.isArray(q.tags)) {
        const fm = q.step + ":" + (q.tags.find((t) => FORMS.includes(t)) || "?");
        const ag = q.step === "fnp" ? q.tags.find((t) => AGES.includes(t)) || "?" : q.tags.includes("peds") ? "peds" : q.tags.includes("geriatric") ? "geriatric" : "adult";
        perForm[fm] = (perForm[fm] || 0) + 1; perAge[q.step + ":" + ag] = (perAge[q.step + ":" + ag] || 0) + 1;
        const k = fm + ":" + q.system; perFormSystem[k] = (perFormSystem[k] || 0) + 1;
      }
      if (q && q.explanation && !Array.isArray(q.explanation.highYield)) noHY.push(q.id);
      if (q && q.explanation && q.explanation.mnemonic) withMn++;
      n++;
    }
    const top = Math.max(0, ...Object.values(fl));
    const cap = arr.length && arr[0] && arr[0].step === "fnp" ? 0.4 : 0.34;
    if (arr.length >= 12 && top / arr.length > cap) fail(`${basename(f)}: one answer letter is correct in ${top}/${arr.length} questions (spread the correct answers; max ${Math.round(cap * 100)}%)`);
  }
  // Every question in the shipped bank must carry high-yield points (custom imports may omit them).
  if (noHY.length) fail(`${noHY.length} question(s) have no explanation.highYield, e.g. ${noHY.slice(0, 5).join(", ")}`);
  if (!args.length) for (const [step, DATA] of Object.entries(DIRS)) {
    const mf = join(DATA, "manifest.json");
    if (!existsSync(mf)) fail(DATA + "/manifest.json missing");
    else {
      const m = JSON.parse(readFileSync(mf, "utf8"));
      const listed = (m.files || []).map((x) => x.file).sort();
      const onDisk = bankFiles(DATA).map((f) => basename(f)).sort();
      for (const f of onDisk) if (!f.startsWith(step + "-")) fail(`${DATA}/${f}: only ${step}-*.json files belong here`);
      if (listed.join() !== onDisk.join()) fail(`manifest.json files [${listed}] do not match data/ [${onDisk}]`);
      for (const x of m.files || []) {
        const real = JSON.parse(readFileSync(join(DATA, x.file), "utf8")).length;
        if (x.count !== real) fail(`manifest.json: ${x.file} count ${x.count} but file has ${real}`);
      }
    }
  }
  console.log(`${files.length} question files, ${n} questions, steps ${JSON.stringify(perStep)}, answers ${JSON.stringify(letters)}, ${n - noHY.length} with high-yield points, ${withMn} with a memory aid, ${bad} failing`);
  if (!args.length) console.log("by system " + JSON.stringify(perSystem));
  console.log("by form " + JSON.stringify(perForm) + ", by age " + JSON.stringify(perAge));
  if (!args.length) console.log("by form and system " + JSON.stringify(perFormSystem));
  return bad;
}

if (process.argv[1] && process.argv[1].endsWith("check-panp-qbank.mjs")) process.exit(main() ? 1 : 0);
