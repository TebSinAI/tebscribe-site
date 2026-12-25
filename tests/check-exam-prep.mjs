// Question-bank and study-guide guard for /exam-prep/ (PA, NP, internal medicine and nursing exam pages).
// Usage: node tests/check-exam-prep.mjs [file.json ...]   (no args = every pool, all guides)
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SYSTEMS, typesOf, AUDIENCES } from "../_tools/exam-prep/taxonomy.mjs";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "exam-prep", "data");
let bad = 0;
const fail = (m) => { bad++; console.error("FAIL " + m); };
const str = (v, min = 1, max = 1e6) => typeof v === "string" && v.trim().length >= min && v.length <= max;
const MARKUP = /<[a-z/][^>]*>/i;
const BRANDS = /\b(uworld|amboss|kaplan(?![- ]meier)|first aid for the|nbme form|usmle-rx|boards and beyond|pathoma|sketchy|truelearn|boardvitals|statpearls|rosh|hippo education|smarty ?pance|fitzgerald|leik|barkley|mksap|picmonic|osmosis|medstudy|pance prep pearls|lange|saunders|hurst|nurseslabs|simplenursing|registerednursern|nurse\.org|bootcamp|sheehy|solheim)\b/i;
function mnemonic(mn, w) {
  if (!["acronym", "phrase", "image", "story", "rule", "contrast"].includes(mn.type)) fail(`${w}: mnemonic.type`);
  if (!["classic", "original"].includes(mn.source)) fail(`${w}: mnemonic.source`);
  if (!str(mn.text, 2, 90)) fail(`${w}: mnemonic.text must be 2-90 characters`);
  if (mn.type === "acronym") {
    if (!Array.isArray(mn.meaning) || mn.meaning.length < 2 || mn.meaning.some((m) => !str(m, 2, 120))) return fail(`${w}: an acronym needs meaning[] with one entry per letter`);
    const a = String(mn.text).toUpperCase().replace(/[^A-Z0-9]/g, ""), b = mn.meaning.map((m) => (m.match(/[A-Za-z0-9]/) || [""])[0].toUpperCase()).join("");
    if (a !== b) fail(`${w}: mnemonic "${mn.text}" does not match its meaning entries (${b})`);
  } else if (!str(mn.meaning, 15, 400)) fail(`${w}: mnemonic.meaning must be 15-400 characters`);
  if (mn.note !== undefined && !str(mn.note, 5, 200)) fail(`${w}: mnemonic.note must be 5-200 characters`);
}
function table(t, w) { if (!str(t.title || t.caption, 3) || !Array.isArray(t.headers) || !Array.isArray(t.rows) || !t.rows.length || t.rows.some((r) => !Array.isArray(r) || r.length !== t.headers.length)) fail(`${w}: table needs a title, headers[] and rows[][] of equal width`); }
export function question(q, w, pool) {
  w += " " + (q && q.id);
  if (!q || !str(q.id) || !/^[a-z0-9][a-z0-9-]{2,40}$/.test(q.id)) return fail(`${w}: id`);
  if (q.step !== pool) fail(`${w}: step must be "${pool}"`);
  if (!SYSTEMS[pool][q.system]) fail(`${w}: system "${q.system}"`);
  if (!typesOf(pool)[q.discipline]) fail(`${w}: discipline "${q.discipline}"`);
  if (!Array.isArray(q.exams) || !q.exams.length || q.exams.some((x) => !AUDIENCES[pool].includes(x))) fail(`${w}: exams must list ${AUDIENCES[pool]}`);
  if (!str(q.topic, 3, 70)) fail(`${w}: topic (3-70 characters)`);
  if (![1, 2, 3].includes(q.difficulty)) fail(`${w}: difficulty`);
  if (!Array.isArray(q.tags) || q.tags.some((t) => !/^[a-z0-9-]{2,30}$/.test(t))) fail(`${w}: tags`);
  if (!str(q.stem, 120)) fail(`${w}: stem too short (min 120)`);
  if (!str(q.lead, 15) || !/[?:]$/.test(q.lead.trim())) fail(`${w}: lead`);
  if (/\b(except|not true|least likely|all of the above|none of the above)\b/i.test(q.lead)) fail(`${w}: negative lead`);
  if (q.table !== undefined) table(q.table, w);
  const ch = q.choices, ex = q.explanation || {};
  if (!Array.isArray(ch) || ch.length < 4 || ch.length > 8) return fail(`${w}: 4-8 choices`);
  ch.forEach((c, i) => { if (c.id !== "ABCDEFGH"[i] || !str(c.text)) fail(`${w}: choice ${i}`); });
  if (new Set(ch.map((c) => c.text.trim().toLowerCase())).size !== ch.length) fail(`${w}: duplicate choices`);
  const ans = String(q.answer || ""), right = (id) => ans.includes(id);
  if (!/^[A-H]+$/.test(ans) || ans.split("").some((x, i, a) => (i && a[i - 1] >= x) || !ch.some((c) => c.id === x))) fail(`${w}: answer (one letter, or letters in order for select-all)`);
  if (ans.length > 1) {   // select all that apply: the NCLEX pool only
    if (pool !== "nu") fail(`${w}: select-all questions are for the nu pool`);
    if (ch.length < 5 || ch.length > 6 || ans.length > ch.length - 1) fail(`${w}: select-all needs 5-6 choices with at least one wrong`);
    if (/select all/i.test(q.lead)) fail(`${w}: leave "Select all that apply" out of the lead, the app adds it`);
  } else if (["nu", "er", "ms"].includes(pool) && ch.length !== 4) fail(`${w}: nursing questions with one answer have four choices`);
  if (!str(ex.summary, 30)) fail(`${w}: summary (min 30)`);
  if (!str(ex.correct, 150)) fail(`${w}: correct (min 150)`);
  if (!str(ex.pearl, 20)) fail(`${w}: pearl (min 20)`);
  if (ex.imgNote !== undefined) fail(`${w}: imgNote is not used here`);
  const hy = ex.highYield;
  if (!Array.isArray(hy) || hy.length < 3 || hy.length > 6 || hy.some((x) => !str(x, 15, 240)) || new Set(hy).size !== hy.length) fail(`${w}: highYield needs 3-6 different points of 15-240 characters`);
  if (ex.mnemonic !== undefined) mnemonic(ex.mnemonic, w);
  const d = ex.distractors || {};
  for (const c of ch) if (!right(c.id) && !str(d[c.id], 25)) fail(`${w}: distractors.${c.id}`);
  for (const k of Object.keys(d)) if (right(k) || !ch.some((c) => c.id === k)) fail(`${w}: distractors.${k} is not a wrong choice`);
  for (const g of q.glossary || []) if (!str(g.term) || !str(g.plain) || !(q.stem + " " + q.lead).toLowerCase().includes(g.term.toLowerCase())) fail(`${w}: glossary "${g.term}"`);
  if (!Array.isArray(q.refs) || !q.refs.length || q.refs.some((r) => !str(r, 5))) fail(`${w}: refs`);
  if (!["draft-ai", "physician-reviewed"].includes(q.status)) fail(`${w}: status`);
  const s = JSON.stringify(q);
  if (MARKUP.test(s)) fail(`${w}: markup`);
  if (BRANDS.test(s)) fail(`${w}: names a commercial prep product`);
  if (/[—]/.test(s)) fail(`${w}: em dash (use a comma, colon or full stop)`);
  if (/\b(USMLE|international (medical )?graduate|Step [123]\b(?!:| (of|therapy|up)))/.test(s)) fail(`${w}: mentions the USMLE or another exam`);
}
export function guide(g, w, pool) {
  w += " guide " + (g && g.system);
  if (!g || !SYSTEMS[pool][g.system]) return fail(`${w}: system`);
  if (!str(g.overview, 150, 900)) fail(`${w}: overview (150-900 characters)`);
  if (!Array.isArray(g.mustKnow) || g.mustKnow.length < 14 || g.mustKnow.some((x) => !str(x, 20, 320))) fail(`${w}: mustKnow needs 14+ facts of 20-320 characters`);
  if (!Array.isArray(g.mnemonics) || g.mnemonics.length < 5) fail(`${w}: mnemonics needs 5+`); else g.mnemonics.forEach((m) => mnemonic(m, w));
  if (!Array.isArray(g.tools) || g.tools.length < 3) fail(`${w}: tools needs 3+`);
  else for (const t of g.tools) { if (t.kind === "table") table(t, w); else if (t.kind !== "algorithm" || !str(t.title, 5) || !Array.isArray(t.steps) || t.steps.length < 4 || t.steps.some((s) => !str(s, 10))) fail(`${w}: tool "${t.title}"`); }
  if (!Array.isArray(g.traps) || g.traps.length < 6 || g.traps.some((x) => !str(x, 25, 320))) fail(`${w}: traps needs 6+ of 25-320 characters`);
  const f = g.focus || {};
  for (const a of AUDIENCES[pool]) if (!Array.isArray(f[a]) || f[a].length < 3 || f[a].some((x) => !str(x, 25, 320))) fail(`${w}: focus.${a} needs 3+ points of 25-320 characters`);
  const s = JSON.stringify(g);
  if (MARKUP.test(s) || BRANDS.test(s) || /—/.test(s)) fail(`${w}: markup, brand name or em dash`);
}
function main() {
  const args = process.argv.slice(2).map((f) => resolve(f)), ids = new Map(), stat = {};
  const files = args.length ? args : Object.keys(SYSTEMS).flatMap((p) => readdirSync(join(ROOT, p)).filter((f) => f.endsWith(".json")).map((f) => join(ROOT, p, f)));
  const guides = Object.fromEntries(Object.keys(SYSTEMS).map((p) => [p, new Set()]));
  for (const f of files) {
    const pool = basename(dirname(f)), name = pool + "/" + basename(f);
    let v; try { v = JSON.parse(readFileSync(f, "utf8")); } catch (e) { fail(`${name}: ${e.message}`); continue; }
    if (basename(f).startsWith("guide")) { for (const g of v.guides || [v]) { guide(g, name, pool); if (g.system) guides[pool].add(g.system); } continue; }
    const fl = {}; let longest = 0, multi = 0, single = 0;
    for (const q of v) {
      question(q, name, pool);
      if (ids.has(q.id)) fail(`${name}: duplicate id ${q.id} (${ids.get(q.id)})`); ids.set(q.id, name);
      if (String(q.answer).length > 1) { multi++; for (const x of q.exams || []) { const k = x + ":" + q.system; stat[k] = (stat[k] || 0) + 1; } continue; }
      fl[q.answer] = (fl[q.answer] || 0) + 1; single++;
      const L = q.choices.map((c) => c.text.length), a = q.choices.findIndex((c) => c.id === q.answer), o = L.filter((_, i) => i !== a);
      if (L[a] > Math.max(...o) * 1.25) longest++;
      for (const x of q.exams || []) { const k = x + ":" + q.system; stat[k] = (stat[k] || 0) + 1; }
    }
    if (single >= 12 && Math.max(...Object.values(fl)) / single > (/-2\.json/.test(name) ? 0.45 : v[0].choices.length === 4 || pool === "nu" ? 0.38 : 0.34)) fail(`${name}: one letter is correct too often ${JSON.stringify(fl)}`);
    if (single >= 12 && longest / single > 0.3 && !/-2\.json/.test(name)) fail(`${name}: the correct choice is clearly the longest in ${longest}/${single}`);
  }
  if (!args.length) for (const p of Object.keys(SYSTEMS)) for (const s of Object.keys(SYSTEMS[p])) if (!guides[p].has(s)) fail(`${p}: no study guide for ${s}`);
  console.log(`${files.length} files, ${ids.size} questions, ${bad} failing\n${JSON.stringify(stat)}`);
  return bad;
}
if (process.argv[1] && process.argv[1].endsWith("check-exam-prep.mjs")) process.exit(main() ? 1 : 0);
