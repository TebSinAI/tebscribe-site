// Writes mcat/data/manifest.json from the question files in mcat/data/ (every *.json except manifest.json,
// config.json and guides.json). Adds "guides": true when mcat/data/guides.json exists. Section comes from the file's questions (their "step"), else from the file name.
// Usage: node tests/mcat-build-manifest.mjs        then: node tests/check-mcat-qbank.mjs
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DATA = join(dirname(fileURLToPath(import.meta.url)), "..", "mcat", "data");
const SKIP = new Set(["manifest.json", "config.json", "guides.json"]);
const ORDER = ["cp", "cars", "bb", "ps"];
const files = readdirSync(DATA).filter((f) => f.endsWith(".json") && !SKIP.has(f));
const rows = files.map((f) => {
  const doc = JSON.parse(readFileSync(join(DATA, f), "utf8"));
  const qs = Array.isArray(doc.questions) ? doc.questions : [];
  const m = f.match(/mcat-(cp|cars|bb|ps)-/);
  const section = (qs[0] && qs[0].step) || (m && m[1]) || "cp";
  return { file: f, section, count: qs.length };
});
rows.sort((a, b) => ORDER.indexOf(a.section) - ORDER.indexOf(b.section) || a.file.localeCompare(b.file, "en", { numeric: true }));
const out = { version: 1, files: rows };
// The optional study guides file: the app only requests it when the manifest says it is there.
if (existsSync(join(DATA, "guides.json"))) out.guides = true;
writeFileSync(join(DATA, "manifest.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`manifest.json: ${rows.length} files, ${rows.reduce((n, r) => n + r.count, 0)} questions`);
