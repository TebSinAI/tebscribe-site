// Unit tests for mcat/js/analytics.js (TBM.track: anonymous GA4 usage events, sent only with analytics consent).
// Run: node tests/mcat-analytics.test.mjs     No browser, no network: a fake window records what would reach gtag.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const A = require("../mcat/js/analytics.js");

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
const GRANTED = JSON.stringify({ analytics: true, decidedAt: "2026-12-01T00:00:00Z", version: 1 });
const DECLINED = JSON.stringify({ analytics: false, decidedAt: "2026-12-01T00:00:00Z", version: 1 });
function fakeWin({ consent = GRANTED, nav = {}, gtag = true, dnt, throwing = false } = {}) {
  const calls = [];
  const w = {
    calls, navigator: nav,
    location: { origin: "https://tebscribe.com", pathname: "/mcat/", href: "https://tebscribe.com/mcat/#/review/s123?x=1" },
    localStorage: throwing ? { getItem() { throw new Error("blocked"); } } : memStorage(consent == null ? {} : { tb_consent: consent })
  };
  if (dnt !== undefined) w.doNotTrack = dnt;
  if (gtag) w.gtag = (...args) => calls.push(args);
  return w;
}

let failed = 0, passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.error("FAIL " + name + "\n     " + (e && e.message)); }
}

test("nothing is sent without consent (no choice, declined, GPC, DNT, blocked storage, no gtag)", () => {
  for (const opts of [{ consent: null }, { consent: DECLINED }, { nav: { globalPrivacyControl: true } }, { nav: { doNotTrack: "1" } }, { dnt: "1" }, { throwing: true }, { consent: "not json" }, { consent: JSON.stringify({ analytics: "yes" }) }]) {
    const w = fakeWin(opts);
    const a = A.create({ win: w });
    assert.equal(a.track("mcat_view", { view: "home" }), false, JSON.stringify(opts));
    assert.equal(w.calls.length, 0, "gtag called for " + JSON.stringify(opts));
  }
  const w2 = fakeWin({ gtag: false });
  assert.equal(A.create({ win: w2 }).track("mcat_view", { view: "home" }), false);
});

test("nothing is queued before consent and replayed later", () => {
  const w = fakeWin({ consent: null });
  const a = A.create({ win: w });
  a.track("mcat_start", { mode: "full", section: "mixed", timed: true, size: 230 });
  w.localStorage.setItem("tb_consent", GRANTED);
  assert.equal(w.calls.length, 0);
  a.track("mcat_view", { view: "home" });
  assert.equal(w.calls.length, 1);
  assert.equal(w.calls[0][1], "mcat_view");
});

test("with consent: event name, allowed params, content_group and a clean page_location", () => {
  const w = fakeWin();
  const a = A.create({ win: w });
  assert.equal(a.track("mcat_start", { mode: "section", section: "cars", timed: true, size: 53 }), true);
  const [kind, name, p] = w.calls[0];
  assert.equal(kind, "event"); assert.equal(name, "mcat_start");
  assert.deepEqual(p, { mode: "section", section: "cars", timed: true, size: 53, content_group: "mcat_practice", page_location: "https://tebscribe.com/mcat/" });
});

test("allowlist drops unknown events and unknown or off-list params", () => {
  const w = fakeWin();
  const a = A.create({ win: w });
  assert.equal(a.track("practice_view", { view: "home" }), false);
  assert.equal(a.track("mcat_secret", {}), false);
  assert.equal(w.calls.length, 0);
  a.track("mcat_view", { view: "home", email: "a@b.com", question_id: "mc-cp-001", answer: "B", text: "my note" });
  assert.deepEqual(Object.keys(w.calls[0][2]).sort(), ["content_group", "page_location", "view"]);
  a.track("mcat_view", { view: "<script>" });
  assert.equal(w.calls[1][2].view, undefined, "value outside the enum is dropped");
  a.track("mcat_section_end", { section: "cp", reason: "time", pct: 50 });
  assert.deepEqual(w.calls[2][2], { section: "cp", reason: "time", content_group: "mcat_practice", page_location: "https://tebscribe.com/mcat/" });
  a.track("mcat_card_review", { subject: "my notes about biology" });
  assert.equal(w.calls[3][2].subject, undefined);
  a.track("mcat_export", { size: 4, mode: "full" });
  assert.deepEqual(Object.keys(w.calls[4][2]).sort(), ["content_group", "page_location"]);
  a.track("mcat_view", { view: "home", content_group: "other" });
  assert.equal(w.calls[5][2].content_group, "mcat_practice", "content_group cannot be overridden");
});

test("mcat_app: install and offline actions only, from a fixed list", () => {
  const w = fakeWin();
  const a = A.create({ win: w });
  assert.equal(a.track("mcat_app", { action: "installed", platform: "ios" }), true);
  assert.deepEqual(w.calls[0][2], { action: "installed", content_group: "mcat_practice", page_location: "https://tebscribe.com/mcat/" });
  a.track("mcat_app", { action: "something else" });
  assert.equal(w.calls[1][2].action, undefined, "action outside the list is dropped");
  a.track("mcat_view", { view: "quick" });
  assert.equal(w.calls[2][2].view, "quick");
});

test("params are clamped: pct rounded to 10 within 0..100, size within 0..300, streak bucketed", () => {
  const w = fakeWin();
  const a = A.create({ win: w });
  a.track("mcat_complete", { mode: "full", section: "mixed", timed: true, size: 9999, pct: 67 });
  assert.equal(w.calls[0][2].pct, 70); assert.equal(w.calls[0][2].size, 300);
  a.track("mcat_complete", { mode: "custom", section: "cp", timed: false, size: -5, pct: 140 });
  assert.equal(w.calls[1][2].pct, 100); assert.equal(w.calls[1][2].size, 0);
  a.track("mcat_complete", { mode: "custom", section: "cp", timed: "yes", size: "12", pct: NaN });
  assert.equal(w.calls[2][2].timed, undefined); assert.equal(w.calls[2][2].size, undefined); assert.equal(w.calls[2][2].pct, undefined);
  a.track("mcat_complete", { mode: "custom", section: "cp", timed: false, size: 10, pct: 4 });
  assert.equal(w.calls[3][2].pct, 0);
  a.track("mcat_cars_daily", { streak: 5 });
  assert.equal(w.calls[4][2].streak, "4-7");
  a.track("mcat_cars_daily", { streak: 400 });
  assert.equal(w.calls[5][2].streak, "31+");
  a.track("mcat_cars_daily", { streak: "lots" });
  assert.equal(w.calls[6][2].streak, undefined);
  assert.equal(A.streakBucket(1), "1"); assert.equal(A.streakBucket(3), "2-3"); assert.equal(A.streakBucket(14), "8-14"); assert.equal(A.streakBucket(30), "15-30");
});

test("store hooks: createSession -> mcat_start, finishSession -> mcat_complete (once), exportAll -> mcat_export", () => {
  const w = fakeWin();
  const session = { id: "s1", mode: "section", timed: true, needs: ["cars"], sections: [{ sec: "cars", qids: ["a", "b", "c"] }] };
  let finished = false;
  const store = {
    createSession: () => ({ ok: true, session }),
    finishSession: () => { const r = { ok: true, already: finished, session, results: { pct: 33 } }; finished = true; return r; },
    exportAll: () => ({ app: "tbm" })
  };
  A.create({ win: w, store });
  store.createSession({}); store.finishSession("s1"); store.finishSession("s1"); store.exportAll();
  assert.deepEqual(w.calls.map((c) => c[1]), ["mcat_start", "mcat_complete", "mcat_export"]);
  assert.deepEqual(w.calls[0][2], { mode: "section", section: "cars", timed: true, size: 3, content_group: "mcat_practice", page_location: "https://tebscribe.com/mcat/" });
  assert.equal(w.calls[1][2].pct, 30);
});

test("route views: mcat_view with known names only, de-duplicated within 2 s", () => {
  const w = fakeWin();
  let t = 0;
  const a = A.create({ win: w, now: () => t });
  a.onRoute({ name: "home", path: "/" });
  a.onRoute({ name: "home", path: "/" });
  t = 3000; a.onRoute({ name: "home", path: "/" });
  a.onRoute({ name: "weird-view", path: "/weird" });
  assert.deepEqual(w.calls.map((c) => c[2].view), ["home", "home", "other"]);
});

test("track never throws", () => {
  const w = fakeWin();
  w.gtag = () => { throw new Error("boom"); };
  assert.equal(A.create({ win: w }).track("mcat_view", { view: "home" }), false);
  assert.equal(A.create({ win: null }).track("mcat_view", { view: "home" }), false);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
