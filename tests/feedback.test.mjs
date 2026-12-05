// Unit tests for IMG/practice/js/feedback.js ("Tell us what you need", #/feedback): the email body, the mailto link,
// the per-exam counts and the usage-event parameters (category ids only, never the written answers).
// Run alone: node tests/feedback.test.mjs      Also run by tests/check-qbank.mjs (default export returns the failure count).
// No browser and no network.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const F = require("../IMG/practice/js/feedback.js");
const A = require("../IMG/practice/js/analytics.js");

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const SECRET1 = "The renal question 14 had two right answers, my name is Dr Zebra";
const SECRET2 = "Please add ECG images. Call me at +1 555 0100, zebra@example.com";
const FULL = { exam: "step2ck", needs: ["images", "more_questions", "ccs"], problems: SECRET1, more: SECRET2 };
const META = { version: "tbq-shell-v7", practised: [{ label: "Step 1", tests: 2, answered: 20 }, { label: "Step 2 CK", tests: 1, answered: 1 }] };

test("address, subject and version", () => {
  assert.equal(F.CONTACT, "support@tebscribe.com");
  assert.equal(F.SUBJECT, "USMLE practice feedback");
  const sw = readFileSync(new URL("../IMG/practice/sw.js", import.meta.url), "utf8").match(/var SHELL = "([^"]+)"/)[1];
  assert.equal(F.APP_VERSION, sw, "APP_VERSION follows the service worker's SHELL cache name");
});

test("the choices offered", () => {
  assert.deepEqual(F.EXAMS.map((e) => e[0]), ["step1", "step2ck", "step3", "several", "other"]);
  assert.deepEqual(F.EXAMS.map((e) => e[1]), ["Step 1", "Step 2 CK", "Step 3", "More than one", "Other"]);
  assert.deepEqual(F.NEEDS.map((n) => n[1]), ["More questions for my exam", "Clearer explanations or more high-yield points", "Images (ECGs, X-rays, photos)",
    "Full-length timed exams", "Step 3 CCS cases", "U.S. patient-interview practice", "U.S.-style note-writing practice", "Residency interview practice", "Something else"]);
  for (const [id] of F.NEEDS) assert.match(id, /^[a-z_]{1,20}$/);
  assert.ok(F.NEEDS.map((n) => n[0]).join(",").length <= 100, "all ids together fit one GA4 parameter value");
});

test("email body: every answer, in a fixed order, plus version and counts", () => {
  const body = F.buildBody(FULL, META);
  assert.equal(body, [
    "USMLE practice feedback", "",
    "Which exam are you preparing for?", "Step 2 CK", "",
    "What would help you most next?", "- More questions for my exam", "- Images (ECGs, X-rays, photos)", "- Step 3 CCS cases", "",
    "Anything that did not work or felt wrong?", SECRET1, "",
    "Anything else you want us to know?", SECRET2, "",
    "---",
    "App version: tbq-shell-v7",
    "Practised on this device: Step 1: 2 finished tests, 20 questions answered; Step 2 CK: 1 finished test, 1 question answered",
    "(Counts only. No progress details, notes or ids are attached.)"
  ].join("\n"));
});

test("email body: nothing answered", () => {
  const body = F.buildBody({}, { version: "v", practised: [] });
  assert.match(body, /Which exam are you preparing for\?\n\(not answered\)/);
  assert.match(body, /What would help you most next\?\n\(not answered\)/);
  assert.equal((body.match(/\(nothing written\)/g) || []).length, 2);
  assert.match(body, /Practised on this device: nothing yet/);
  assert.match(F.buildBody(null, null), /App version: tbq-shell-v11/, "defaults to APP_VERSION");
});

test("email body: unknown choices are ignored, text is trimmed and capped", () => {
  const body = F.buildBody({ exam: "step9", needs: ["nope", "images", "<b>"], problems: "  x\r\ny  ", more: "z".repeat(F.MAX + 500) }, META);
  assert.match(body, /preparing for\?\n\(not answered\)/);
  assert.ok(body.includes("- Images (ECGs, X-rays, photos)") && !body.includes("nope") && !body.includes("<b>"));
  assert.ok(body.includes("\nx\ny\n"));
  assert.ok(body.includes("z".repeat(F.MAX)) && !body.includes("z".repeat(F.MAX + 1)));
});

test("mailto link: address, subject and body, all encoded", () => {
  const body = F.buildBody(FULL, META), href = F.mailtoHref(body);
  assert.ok(href.startsWith("mailto:support@tebscribe.com?subject=USMLE%20practice%20feedback&body="));
  const u = new URL(href);
  assert.equal(u.searchParams.get("subject"), "USMLE practice feedback");
  assert.equal(decodeURIComponent(href.split("&body=")[1]), body);
  assert.ok(!/[\s\n]/.test(href), "no raw spaces or line breaks");
  assert.equal(href.split("&").length, 2, "an & in the text cannot add a parameter");
  assert.equal(decodeURIComponent(F.mailtoHref("a&cc=x@y.z").split("&body=")[1]), "a&cc=x@y.z");
});

test("per-exam counts: finished tests and answered questions only", () => {
  const sessions = [{ id: "s-secret-1", step: "step1", status: "finished" }, { id: "s-2", step: "step1", status: "finished" }, { id: "s-3", step: "step1", status: "active" }, { id: "s-4", step: "step3", status: "finished" }];
  const steps = [{ id: "step1", label: "Step 1" }, { id: "step2ck", label: "Step 2 CK" }, { id: "step3", label: "Step 3" }];
  const used = { step1: 25, step2ck: 0, step3: 4 };
  const p = F.practised(sessions, steps, (id) => used[id]);
  assert.deepEqual(p, [{ label: "Step 1", tests: 2, answered: 25 }, { label: "Step 3", tests: 1, answered: 4 }]);
  assert.ok(!JSON.stringify(p).includes("s-"), "no session ids");
  assert.deepEqual(F.practised(null, null, () => 0), []);
  assert.deepEqual(F.practised([], steps, () => { throw new Error("x"); }), []);
});

test("analytics parameters: ids only, never the written answers", () => {
  assert.deepEqual(F.analyticsParams(FULL, "email"), { action: "email", exam: "step2ck", needs: "more_questions,images,ccs" });
  assert.deepEqual(F.analyticsParams(FULL, "copy"), { action: "copy", exam: "step2ck", needs: "more_questions,images,ccs" });
  assert.deepEqual(F.analyticsParams({}, "copy"), { action: "copy" });
  assert.deepEqual(F.analyticsParams({ exam: "x", needs: ["y"] }, "weird"), { action: "email" });
  const all = F.analyticsParams({ exam: "several", needs: F.NEEDS.map((n) => n[0]), problems: SECRET1, more: SECRET2 }, "email");
  assert.deepEqual(Object.keys(all).sort(), ["action", "exam", "needs"]);
  const s = JSON.stringify(all);
  for (const bit of ["Zebra", "zebra", "555", "renal", "ECG", "@"]) assert.ok(!s.includes(bit), bit);
});

test("analytics: practice_feedback is allowlisted and reaches GA only with consent, with the list intact", () => {
  assert.ok(A.EVENTS.includes("practice_feedback"));
  for (const k of ["exam", "needs", "action"]) assert.ok(A.PARAMS.includes(k), k);
  const calls = [];
  const store = new Map([["tb_consent", JSON.stringify({ analytics: true })]]);
  const win = { navigator: {}, location: { origin: "https://tebscribe.com", pathname: "/IMG/practice/" }, localStorage: { getItem: (k) => store.get(k) ?? null }, gtag: (...a) => calls.push(a) };
  const a = A.create({ win });
  const all = F.analyticsParams({ exam: "several", needs: F.NEEDS.map((n) => n[0]) }, "email");
  a.track("practice_feedback", Object.assign({ problems: SECRET1, more: SECRET2, text: SECRET1 }, all));
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][2], { exam: "several", needs: F.NEEDS.map((n) => n[0]).join(","), action: "email", page_location: "https://tebscribe.com/IMG/practice/", transport_type: "beacon" });
  // only a plain list of lower-case ids passes as needs
  for (const bad of ["images, ccs", "Images", "images,", ",images", "images;ccs", "a@b.c", SECRET1, "a,".repeat(60) + "a"]) assert.equal(A.sanitize({ needs: bad }).needs, undefined, bad);
  assert.equal(A.sanitize({ needs: "images" }).needs, "images");
  // declined: nothing
  store.set("tb_consent", JSON.stringify({ analytics: false }));
  a.track("practice_feedback", all);
  assert.equal(calls.length, 1);
});

export default async function runAll() {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); } catch (e) { failed++; console.error(`FAIL feedback: ${name}\n  ${String((e && e.stack) || e).split("\n").slice(0, 6).join("\n  ")}`); }
  }
  console.log(`feedback tests: ${tests.length - failed}/${tests.length} passed, ${failed} failing`);
  return failed;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit((await runAll()) ? 1 : 0);
