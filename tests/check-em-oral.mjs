// Guard for the oral-board (practice Certifying Exam) cases of /em/: em/data/oral-exam-1.json and oral-exam-2.json.
// File: { id: "oral-<n>", title, cases: [10 cases] }. Cases 1-4 are Clinical Care Cases (kind "ccc", 15 minutes: three
// "cdm" and one "prioritization"); cases 5-10 are Communication & Procedural Cases (kind "cpc", 10 minutes: one each of
// reassessment, difficult-conversation, managing-conflict, patient-centered, procedure, ultrasound).
// Case: { id, order, kind, type, minutes, title, diagnosis, parameters[], patient{name,age,sex,arrival,complaint,summary,vitals},
//   tasks[], role|null { who, opening, emotion, lines[{cue,says}] }, steps[{ prompt, reveal|null {title, items[]}, expected[],
//   critical[], teach }], boards[] (prioritization: 3 tracking boards of patients{bed,age,complaint,vitals,report}),
//   scoring[{domain, criteria[]}], pitfalls[], debrief }. See js/oral.js. Usage: node tests/check-em-oral.mjs
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DATA = join(dirname(fileURLToPath(import.meta.url)), "..", "em", "data");
const CPC = ["reassessment", "difficult-conversation", "managing-conflict", "patient-centered", "procedure", "ultrasound"];
const COMM = ["difficult-conversation", "managing-conflict", "patient-centered"];
let bad = 0, cases = 0;
const fail = (m) => { bad++; console.error("FAIL " + m); };
const isStr = (v, min = 1) => typeof v === "string" && v.trim().length >= min;
const strs = (a, lo, hi) => Array.isArray(a) && a.length >= lo && a.length <= hi && a.every((x) => isStr(x, 3));
const ids = new Set();

for (const n of [1, 2]) {
  const f = join(DATA, `oral-exam-${n}.json`);
  if (!existsSync(f)) { fail(`oral-exam-${n}.json missing`); continue; }
  let d;
  try { d = JSON.parse(readFileSync(f, "utf8")); } catch (e) { fail(`oral-exam-${n}.json: invalid JSON (${e.message})`); continue; }
  if (d.id !== `oral-${n}` || !isStr(d.title)) fail(`oral-exam-${n}: id/title`);
  if (!Array.isArray(d.cases) || d.cases.length !== 10) { fail(`oral-exam-${n}: needs 10 cases`); continue; }
  const blob = JSON.stringify(d);
  if (/<[a-z/][^>]*>/i.test(blob)) fail(`oral-exam-${n}: contains HTML markup`);
  if (/\b(uworld|amboss|kaplan|tintinalli|rosen'?s|roberts and hedges|hippo ?em|emrap|ccme|crashcart|rosh review|board ?vitals|peer ?(ix|x|xi|xii))\b/i.test(blob)) fail(`oral-exam-${n}: names a commercial prep product or textbook`);
  if (/emma mccarty|renee marshall|john martinez/i.test(blob)) fail(`oral-exam-${n}: reuses a name from the board's sample cases`);
  const types = d.cases.map((c) => c.type);
  if (types.slice(0, 4).filter((t) => t === "cdm").length !== 3 || !types.slice(0, 4).includes("prioritization")) fail(`oral-exam-${n}: cases 1-4 must be 3 cdm + 1 prioritization`);
  if (types.slice(4).slice().sort().join() !== CPC.slice().sort().join()) fail(`oral-exam-${n}: cases 5-10 must be one each of ${CPC.join(", ")}`);
  d.cases.forEach((c, i) => {
    cases++;
    const w = `oral-exam-${n} ${c && c.id ? c.id : "case " + (i + 1)}`;
    if (!c || typeof c !== "object") return fail(`${w}: not an object`);
    if (c.id !== `oral-${n}-${String(i + 1).padStart(2, "0")}`) fail(`${w}: id should be oral-${n}-${String(i + 1).padStart(2, "0")}`);
    if (ids.has(c.id)) fail(`${w}: duplicate id`); ids.add(c.id);
    if (c.order !== i + 1) fail(`${w}: order`);
    const ccc = i < 4;
    if (c.kind !== (ccc ? "ccc" : "cpc")) fail(`${w}: kind`);
    if (c.minutes !== (ccc ? 15 : 10)) fail(`${w}: minutes`);
    if (!isStr(c.title, 5) || !isStr(c.diagnosis, 3)) fail(`${w}: title/diagnosis`);
    if (!strs(c.parameters, 2, 10)) fail(`${w}: parameters (2-10 strings)`);
    if (!c.patient || !isStr(c.patient.summary, 10)) fail(`${w}: patient.summary`);
    if (!strs(c.tasks, 1, 10)) fail(`${w}: tasks`);
    if (!Array.isArray(c.steps) || c.steps.length < 3 || c.steps.length > 10) fail(`${w}: 3-10 steps`);
    let crit = 0;
    (c.steps || []).forEach((s, j) => {
      const sw = `${w} step ${j + 1}`;
      if (!isStr(s.prompt, 8)) fail(`${sw}: prompt`);
      if (!strs(s.expected, 2, 10)) fail(`${sw}: expected (2-10)`);
      if (s.critical !== undefined && !(Array.isArray(s.critical) && s.critical.every((x) => isStr(x, 3)))) fail(`${sw}: critical`);
      crit += (s.critical || []).length;
      if (s.reveal != null && (!isStr(s.reveal.title, 3) || !Array.isArray(s.reveal.items) || !s.reveal.items.every((x) => isStr(x)))) fail(`${sw}: reveal needs title + items[]`);
    });
    if (crit < 2) fail(`${w}: at least 2 critical actions overall (has ${crit})`);
    if (COMM.includes(c.type) && (!c.role || !isStr(c.role.opening, 5) || !Array.isArray(c.role.lines) || c.role.lines.length < 3)) fail(`${w}: communication case needs a role script with an opening and 3+ lines`);
    if (c.type === "prioritization") {
      if (!Array.isArray(c.boards) || c.boards.length !== 3) fail(`${w}: prioritization needs 3 tracking boards`);
      else c.boards.forEach((b, j) => { if (!Array.isArray(b.patients) || b.patients.length < 5) fail(`${w}: board ${j + 1} needs patients`); });
    }
    if (!Array.isArray(c.scoring) || c.scoring.length < 2 || c.scoring.some((x) => !isStr(x.domain) || !strs(x.criteria, 1, 8))) fail(`${w}: scoring domains`);
    if (!strs(c.pitfalls, 2, 10)) fail(`${w}: pitfalls`);
    if (!isStr(c.debrief, 200)) fail(`${w}: debrief (min 200 chars)`);
  });
}
console.log(`${cases} oral-board cases, ${bad} failing`);
process.exit(bad ? 1 : 0);
