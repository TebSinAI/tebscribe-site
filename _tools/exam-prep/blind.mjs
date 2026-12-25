// Second-read helper. Prints questions WITHOUT the key, so a reader can answer first; --key prints the keys and explanations.
//   node _tools/exam-prep/blind.mjs exam-prep/data/pn/cardio.json [--key]
import { readFileSync } from "node:fs";
const key = process.argv.includes("--key");
for (const f of process.argv.slice(2).filter((a) => a !== "--key")) for (const q of JSON.parse(readFileSync(f, "utf8"))) {
  if (key) { console.log(`\n${q.id} KEY ${q.answer} (${q.topic})\n${JSON.stringify(q.explanation)}`); continue; }
  console.log(`\n## ${q.id}\n${q.stem}${q.table ? "\n" + JSON.stringify(q.table) : ""}\n${q.lead}\n${q.choices.map((c) => c.id + ". " + c.text).join("\n")}`);
}
