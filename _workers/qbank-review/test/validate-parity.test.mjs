// The worker's ported validator must give exactly the same verdicts as tests/check-qbank.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { validateQuestion as repoValidate } from "../../../tests/check-qbank.mjs";
import { validateQuestion as workerValidate } from "../src/validate.js";
import { DATA, loadFile } from "./helpers.mjs";

const run = (fn, q) => { const out = []; fn(q, "fixture", (m) => out.push(m)); return out; };

function fixtures() {
  const all = [];
  for (const f of readdirSync(DATA).filter((x) => x.endsWith(".json") && !["manifest.json", "labs.json"].includes(x))) {
    const arr = loadFile(f);
    if (Array.isArray(arr)) all.push(...arr); // skips non-question files such as config.json
  }
  const base = all[0];
  const m = (fn) => { const q = JSON.parse(JSON.stringify(base)); fn(q); return q; };
  const bad = [
    m((q) => { q.id = "Bad Id"; }), m((q) => { q.step = "step4"; }), m((q) => { q.system = "x"; }), m((q) => { q.discipline = "x"; }),
    m((q) => { q.topic = "ab"; }), m((q) => { q.difficulty = 4; }), m((q) => { q.tags = ["Bad Tag"]; }), m((q) => { q.stem = "short"; }),
    m((q) => { q.lead = "No ending"; }), m((q) => { q.table = { headers: ["a"], rows: [["1", "2"]] }; }), m((q) => { q.choices = q.choices.slice(0, 3); }),
    m((q) => { q.choices[1].id = "Z"; }), m((q) => { q.choices[2].text = q.choices[0].text; }), m((q) => { q.answer = "H"; }),
    m((q) => { delete q.explanation; }), m((q) => { q.explanation.summary = "x"; }), m((q) => { q.explanation.correct = "too short"; }),
    m((q) => { q.explanation.pearl = ""; }), m((q) => { q.explanation.imgNote = "x"; }), m((q) => { q.explanation.highYield = ["a"]; }),
    m((q) => { q.explanation.highYield = ["same point repeated here", "same point repeated here", "another point that is fine"]; }),
    m((q) => { q.explanation.mnemonic = { type: "acronym", source: "classic", text: "ABC", meaning: ["Apple", "Banana", "Dog"] }; }),
    m((q) => { q.explanation.mnemonic = { type: "phrase", source: "new", text: "x", meaning: "short" }; }),
    m((q) => { q.explanation.mnemonic = "nope"; }),
    m((q) => { delete q.explanation.distractors[Object.keys(q.explanation.distractors)[0]]; }),
    m((q) => { q.explanation.distractors[q.answer] = "the key should not have a distractor entry"; }),
    m((q) => { q.glossary = [{ term: "zzzz-not-in-stem", plain: "x" }]; }), m((q) => { q.refs = []; }), m((q) => { q.status = "final"; }),
    m((q) => { q.stem += " <b>bold</b>"; }), m((q) => { q.explanation.pearl += " As in UWorld."; }), null, "string", 42,
  ];
  return [...all, ...bad];
}

test("ported validator matches tests/check-qbank.mjs on the whole bank and on broken fixtures", () => {
  const fx = fixtures();
  assert.ok(fx.length > 300);
  let failing = 0;
  for (const q of fx) {
    const a = run(repoValidate, q), b = run(workerValidate, q);
    assert.deepEqual(b, a, `mismatch for ${q && q.id}`);
    if (a.length) failing++;
  }
  assert.ok(failing >= 30, "the broken fixtures really fail");
});
