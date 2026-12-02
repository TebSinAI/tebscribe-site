#!/usr/bin/env node
// Folds corrections exported from the review service (GET /v1/admin/overrides, or "Download overrides file" on
// /admin) into the repository's question files, validates them, and prints what changed.
//
//   node _workers/qbank-review/tools/apply-overrides.mjs <overrides.json> [--data <dir>] [--dry-run]
//
// --data defaults to IMG/practice/data. Only the corrected questions are rewritten; the rest of each file is
// kept byte for byte (files already in `JSON.stringify(arr, null, 2) + "\n"` form stay in that form). The changed
// files are checked with tests/check-qbank.mjs; if the check fails, the files are restored.
// Afterwards: bump the ?v= cache keys as DEPLOY.md says, deploy, then mark each question as folded on /admin
// (or POST /v1/admin/overrides/<id>/folded).
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname, basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const CHECK = join(REPO, "tests", "check-qbank.mjs");
const NON_Q = new Set(["manifest.json", "labs.json", "config.json"]);

function usage(msg) {
  if (msg) console.error(msg);
  console.error("usage: node _workers/qbank-review/tools/apply-overrides.mjs <overrides.json> [--data <dir>] [--dry-run]");
  process.exit(2);
}

/** Offsets [start, end) of each element of a top-level JSON array, found with a string-aware scan. */
export function elementSpans(text) {
  const spans = [];
  let i = text.indexOf("[");
  if (i < 0) return null;
  let depth = 0, inStr = false, esc = false, start = -1;
  for (i = i + 1; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; if (depth === 0 && start < 0) start = i; continue; }
    if (ch === "{" || ch === "[") { if (depth === 0) start = i; depth++; continue; }
    if (ch === "}" || ch === "]") {
      if (depth === 0) break; // end of the top-level array
      depth--;
      if (depth === 0) { spans.push([start, i + 1]); start = -1; }
    }
  }
  return spans;
}

/** Replace the given array elements in the file text, keeping everything else as it is. */
export function rewriteFile(text, arr, replacements) {
  const next = arr.map((q) => (q && replacements.has(q.id) ? replacements.get(q.id) : q));
  if (text === JSON.stringify(arr, null, 2) + "\n") return JSON.stringify(next, null, 2) + "\n";
  const spans = elementSpans(text);
  if (spans && spans.length === arr.length) {
    let out = text;
    for (let k = arr.length - 1; k >= 0; k--) {
      const q = arr[k];
      if (!q || !replacements.has(q.id)) continue;
      const [s, e] = spans[k];
      const lineStart = text.lastIndexOf("\n", s) + 1;
      const indent = text.slice(lineStart, s).match(/^\s*/)[0];
      const body = JSON.stringify(replacements.get(q.id), null, 2).split("\n").join("\n" + indent);
      out = out.slice(0, s) + body + out.slice(e);
    }
    try {
      if (isDeepStrictEqual(JSON.parse(out), next)) return out;
    } catch { /* fall through */ }
  }
  return JSON.stringify(next, null, 2) + "\n"; // fallback: whole file in the standard form
}

function describe(before, after) {
  const changes = [];
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (k === "explanation") {
      const a = before.explanation || {}, b = after.explanation || {};
      for (const e of new Set([...Object.keys(a), ...Object.keys(b)])) if (!isDeepStrictEqual(a[e], b[e])) changes.push("explanation." + e);
    } else if (!isDeepStrictEqual(before[k], after[k])) changes.push(k);
  }
  return changes;
}

async function main() {
  const args = process.argv.slice(2);
  let file = null, dataDir = join(REPO, "IMG", "practice", "data"), dry = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--data") dataDir = resolve(args[++i] || usage("--data needs a directory"));
    else if (args[i] === "--dry-run") dry = true;
    else if (args[i].startsWith("-")) usage("unknown option " + args[i]);
    else file = args[i];
  }
  if (!file) usage();
  const exported = JSON.parse(readFileSync(file, "utf8"));
  const overrides = exported && exported.overrides && typeof exported.overrides === "object" ? exported.overrides : exported;
  const wanted = new Map();
  for (const [id, o] of Object.entries(overrides || {})) {
    if (!o || !o.question || o.question.id !== id) { console.error(`skip ${id}: entry has no question with that id`); continue; }
    wanted.set(id, o);
  }
  if (!wanted.size) { console.log("No corrections to apply."); return 0; }

  const { validateQuestion } = await import(CHECK);
  let invalid = 0;
  for (const [id, o] of wanted) validateQuestion(o.question, "override", (m) => { invalid++; console.error("FAIL " + m); });
  if (invalid) { console.error(`${invalid} validation failure(s); nothing written.`); return 1; }

  const files = readdirSync(dataDir).filter((f) => f.endsWith(".json") && !NON_Q.has(f)).sort();
  const originals = new Map();
  const found = new Set();
  for (const f of files) {
    const path = join(dataDir, f);
    const text = readFileSync(path, "utf8");
    const arr = JSON.parse(text);
    if (!Array.isArray(arr)) continue;
    const repl = new Map();
    for (const q of arr) {
      if (!q || !wanted.has(q.id)) continue;
      const o = wanted.get(q.id);
      found.add(q.id);
      const changes = describe(q, o.question);
      if (!changes.length) { console.log(`${f} ${q.id}: already matches revision ${o.rev}`); continue; }
      repl.set(q.id, o.question);
      const key = q.answer !== o.question.answer ? `, key ${q.answer} -> ${o.question.answer}` : "";
      console.log(`${f} ${q.id}: revision ${o.rev}${key}; changed ${changes.join(", ")}`);
      if (o.summary) console.log(`    ${o.summary}`);
    }
    if (!repl.size) continue;
    originals.set(path, text);
    if (!dry) writeFileSync(path, rewriteFile(text, arr, repl));
  }
  for (const id of wanted.keys()) if (!found.has(id)) console.error(`WARN ${id}: not found in ${dataDir} (question removed or renamed?)`);

  if (dry) { console.log(`Dry run: ${originals.size} file(s) would change.`); return 0; }
  if (!originals.size) { console.log("Nothing changed."); return 0; }
  const r = spawnSync(process.execPath, [CHECK, ...originals.keys()], { encoding: "utf8" });
  process.stdout.write(r.stdout || "");
  process.stderr.write(r.stderr || "");
  if (r.status !== 0) {
    for (const [path, text] of originals) writeFileSync(path, text);
    console.error("tests/check-qbank.mjs failed; the files were restored.");
    return 1;
  }
  console.log(`Updated ${originals.size} file(s): ${[...originals.keys()].map((p) => basename(p)).join(", ")}`);
  console.log("Next: bump the ?v= cache keys (DEPLOY.md), commit, deploy, then mark each question as folded on /admin.");
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code), (e) => { console.error(e.stack || String(e)); process.exit(1); });
}
