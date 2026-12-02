// apply-overrides.mjs on temporary copies of real data files.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { DATA, REPO } from "./helpers.mjs";
import { rewriteFile } from "../tools/apply-overrides.mjs";

const TOOL = join(REPO, "_workers", "qbank-review", "tools", "apply-overrides.mjs");

function tmpCopy(files) {
  const dir = mkdtempSync(join(tmpdir(), "qbank-fold-"));
  for (const f of files) copyFileSync(join(DATA, f), join(dir, f));
  return dir;
}
const run = (args) => spawnSync(process.execPath, [TOOL, ...args], { encoding: "utf8" });

test("folds a correction into a standard-format file, validates, prints the change", () => {
  const file = "step2ck-block1.json"; // already JSON.stringify(arr, null, 2) + "\n"
  const dir = tmpCopy([file]);
  try {
    const arr = JSON.parse(readFileSync(join(dir, file), "utf8"));
    const q = JSON.parse(JSON.stringify(arr[3]));
    q.explanation.pearl = "A corrected pearl that is long enough to pass the validator.";
    const ov = join(dir, "overrides.json");
    writeFileSync(ov, JSON.stringify({ exportedAt: 1, count: 1, overrides: { [q.id]: { rev: 2, summary: "Fixed the pearl.", question: q } } }));
    const r = run([ov, "--data", dir]);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.match(r.stdout, new RegExp(`${q.id}: revision 2; changed explanation.pearl`));
    assert.match(r.stdout, /0 failing/);
    const after = readFileSync(join(dir, file), "utf8");
    const next = JSON.parse(after);
    assert.deepEqual(next[3], q);
    assert.equal(after, JSON.stringify(next, null, 2) + "\n", "standard formatting kept");
    // Running again is a no-op.
    assert.match(run([ov, "--data", dir]).stdout, /already matches revision 2/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("in a file with compact formatting only the corrected question is rewritten", () => {
  const file = "step2ck-medicine.json"; // has inline tag arrays: not the standard form
  const dir = tmpCopy([file]);
  try {
    const before = readFileSync(join(dir, file), "utf8");
    const arr = JSON.parse(before);
    const q = JSON.parse(JSON.stringify(arr[0]));
    q.stem = q.stem.replace("tearing", "ripping");
    const out = rewriteFile(before, arr, new Map([[q.id, q]]));
    assert.deepEqual(JSON.parse(out)[0], q);
    assert.deepEqual(JSON.parse(out).slice(1), arr.slice(1));
    const tail = before.slice(before.indexOf('"id": "' + arr[1].id));
    assert.ok(out.endsWith(tail), "everything after the corrected question is byte-identical");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("an invalid correction is refused and nothing is written; dry run writes nothing", () => {
  const file = "step2ck-block1.json";
  const dir = tmpCopy([file]);
  try {
    const before = readFileSync(join(dir, file), "utf8");
    const q = JSON.parse(before)[0];
    const bad = { ...q, lead: "no question mark" };
    const ov = join(dir, "bad.json");
    writeFileSync(ov, JSON.stringify({ overrides: { [q.id]: { rev: 2, question: bad } } }));
    const r = run([ov, "--data", dir]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /lead must be a question/);
    assert.equal(readFileSync(join(dir, file), "utf8"), before);

    const good = { ...q, explanation: { ...q.explanation, pearl: "Another valid pearl that is long enough." } };
    writeFileSync(ov, JSON.stringify({ overrides: { [q.id]: { rev: 2, question: good } } }));
    const d = run([ov, "--data", dir, "--dry-run"]);
    assert.equal(d.status, 0);
    assert.match(d.stdout, /Dry run: 1 file/);
    assert.equal(readFileSync(join(dir, file), "utf8"), before);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
