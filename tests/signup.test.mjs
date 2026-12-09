// Unit tests for IMG/practice/js/signup.js (the optional "Get updates by email" form): request body and response mapping.
// Run alone: node tests/signup.test.mjs      Also run by tests/check-qbank.mjs (default export returns the failure count).
// No browser and no network.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const S = require("../IMG/practice/js/signup.js");

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("same endpoint as the /IMG/ form, this app's own list tag and its recorded sentence", () => {
  assert.equal(S.ENDPOINT, "https://tebiq.com/api/pulse/subscribe");
  assert.equal(S.SOURCE, "img-practice");
  assert.equal(S.DISCLOSURE, "No ads. We never sell your data. We use your email to sign you in on your devices and to tell you about new tebScribe products and features. Unsubscribe anytime.");
});

test("request body: trimmed email, source img-practice, only the campaign tags", () => {
  assert.deepEqual(S.requestBody("  doc@example.com ", { utm_source: "linkedin", utm_medium: "social", utm_campaign: "always_on", other: "x", utm_term: 5 }),
    { email: "doc@example.com", source: "img-practice", utm: { utm_source: "linkedin", utm_medium: "social", utm_campaign: "always_on" } });
  assert.deepEqual(S.requestBody("a@b.co", undefined), { email: "a@b.co", source: "img-practice", utm: {} });
  assert.deepEqual(S.requestBody("a@b.co", null).utm, {});
  assert.equal(S.requestBody("a@b.co", { utm_content: "x".repeat(80) }).utm.utm_content.length, 64);
  assert.deepEqual(Object.keys(S.requestBody("a@b.co", {})).sort(), ["email", "source", "utm"]);
});

test("email check", () => {
  for (const ok of ["doc@example.com", " doc.name+tag@sub.example.org "]) assert.equal(S.validEmail(ok), true, ok);
  for (const bad of ["", "   ", "doc", "doc@", "@example.com", "doc@example", "doc@example.c", "a b@example.com", null, undefined, "x".repeat(250) + "@example.com"]) assert.equal(S.validEmail(bad), false, String(bad));
});

test("response mapping", () => {
  const m = (s) => { const r = S.outcome(s); return [r.ok, r.kind, r.result, r.lead, r.message]; };
  assert.deepEqual(m(201), [true, "created", "ok", true, "Subscribed. Thank you."]);
  assert.deepEqual(m(200), [true, "exists", "ok", false, "You are already on the list. Thank you."]);
  assert.deepEqual(m(204), [true, "exists", "ok", false, S.MSG.exists]);
  assert.deepEqual(m(400), [false, "invalid", "error", false, "Please check the email address and try again."]);
  assert.deepEqual(m(422), [false, "invalid", "error", false, S.MSG.invalid]);
  assert.deepEqual(m(429), [false, "rate", "error", false, "Too many tries. Please try again later."]);
  for (const s of [301, 403, 404, 500, 502, 503, 0, NaN]) assert.deepEqual(m(s), [false, "failed", "error", false, "Could not subscribe right now. Please try again later."], String(s));
  assert.deepEqual(m("network"), [false, "network", "error", false, S.MSG.network]);
  assert.deepEqual(m("offline"), [false, "offline", null, false, S.MSG.offline], "offline: nothing was sent, so no event");
  // only a new subscriber (201) is a lead
  assert.deepEqual([200, 201, 202, 400, 429, 500].filter((s) => S.outcome(s).lead), [201]);
});

export default async function runAll() {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); } catch (e) { failed++; console.error(`FAIL signup: ${name}\n  ${String((e && e.stack) || e).split("\n").slice(0, 6).join("\n  ")}`); }
  }
  console.log(`signup tests: ${tests.length - failed}/${tests.length} passed, ${failed} failing`);
  return failed;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit((await runAll()) ? 1 : 0);
