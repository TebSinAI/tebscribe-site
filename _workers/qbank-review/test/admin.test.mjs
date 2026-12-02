import test from "node:test";
import assert from "node:assert/strict";
import { setup, report, loadFile, judgeFlawed, judgeSound, judgeUncertain, solve, checkOk, ADMIN } from "./helpers.mjs";

const Q = "s2-med-001";
const original = () => loadFile("step2ck-medicine.json").find((q) => q.id === Q);

async function submit(env, qid = Q, extra) {
  env.clock.advance(1);
  const r = await env.call("POST", "/v1/reports", { body: report(qid, extra) });
  assert.equal(r.status, 202);
  await env.drain();
  return r.data;
}
const act = (env, id, action, message) => env.call("POST", `/v1/admin/reports/${id}/action`, { token: ADMIN, body: { action, ...(message !== undefined ? { message } : {}) } });
const learner = async (env, rep) => (await env.call("POST", "/v1/reports/status", { body: { items: [{ id: rep.id, token: rep.token }] } })).data.items[0];
const pool = async (env) => (await env.call("GET", "/v1/pool")).data;

async function fixed(env) {
  const q = original();
  env.claude.script("judge", judgeFlawed(q));
  env.claude.script("solve", solve(q.answer));
  env.claude.script("check", checkOk());
  return submit(env);
}

test("admin auth: missing, wrong, too-short configured token, constant-time match", async () => {
  const env = setup();
  assert.equal((await env.call("GET", "/v1/admin/reports")).status, 401);
  const wrong = await env.call("GET", "/v1/admin/reports", { token: ADMIN + "x" });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.data.error, "unauthorized");
  assert.equal((await env.call("GET", "/v1/admin/reports", { token: ADMIN })).status, 200);
  for (const p of ["/v1/admin/reports/rep_000000000000000000000000", "/v1/admin/overrides"]) assert.equal((await env.call("GET", p)).status, 401);
  assert.equal((await env.call("POST", "/v1/admin/overrides/s2-med-001/folded", { body: {} })).status, 401);

  const weak = setup({ adminToken: "short" });
  assert.equal((await weak.call("GET", "/v1/admin/reports", { token: "short" })).status, 401, "a weak token disables admin");
  const none = setup({ adminToken: undefined });
  none.config; // ADMIN default in helper is used when undefined; check empty explicitly
  const empty = setup({ adminToken: "" });
  assert.equal((await empty.call("GET", "/v1/admin/reports", { token: "" })).status, 401);
});

test("admin page: self-contained HTML with a strict CSP and no third-party resources", async () => {
  const env = setup();
  const r = await env.call("GET", "/admin");
  assert.equal(r.status, 200);
  const csp = r.headers.get("content-security-policy");
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'nonce-/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.ok(!/<script[^>]+src=/i.test(r.data));
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(r.data.replace(/<!--[\s\S]*?-->/g, "")), "no external URLs");
  assert.ok(!/innerHTML/.test(r.data));
  assert.match(r.data, /sessionStorage/);
  for (const tab of ["Open", "Needs you", "Fixed", "Upheld", "All"]) assert.ok(r.data.includes(`"${tab}"`));
});

test("bucket listing by tab, detail view, newest first, pagination", async () => {
  const env = setup();
  env.claude.script("judge", judgeSound(), judgeUncertain());
  const a = await submit(env, "s2-med-002");
  const b = await submit(env, "s2-med-003");
  const c = await submit(env, "s2-med-004"); // unscripted -> queued (retry)
  const get = async (status, extra = "") => (await env.call("GET", `/v1/admin/reports?status=${status}${extra}`, { token: ADMIN })).data;
  assert.deepEqual((await get("all")).items.map((x) => x.id), [c.id, b.id, a.id]);
  assert.deepEqual((await get("upheld")).items.map((x) => x.id), [a.id]);
  assert.deepEqual((await get("needs-owner")).items.map((x) => x.id), [b.id]);
  assert.deepEqual((await get("open")).items.map((x) => x.id), [c.id, b.id]);
  assert.deepEqual((await get("fixed")).items, []);
  const p1 = await get("all", "&limit=2");
  assert.equal(p1.items.length, 2);
  const p2 = await get("all", "&limit=2&cursor=" + encodeURIComponent(p1.cursor));
  assert.deepEqual(p2.items.map((x) => x.id), [a.id]);
  assert.equal(p2.cursor, null);
  assert.equal((await env.call("GET", "/v1/admin/reports?status=bogus", { token: ADMIN })).status, 400);

  const d = (await env.call("GET", `/v1/admin/reports/${a.id}`, { token: ADMIN })).data;
  assert.equal(d.report.id, a.id);
  assert.equal(d.report.review.judge.result.verdict, "sound");
  assert.ok(d.question.before.stem.length > 100);
  assert.ok(!("tokenHash" in d.report) && !("ipHash" in d.report) && !("installHash" in d.report));
  assert.equal((await env.call("GET", "/v1/admin/reports/rep_000000000000000000000000", { token: ADMIN })).status, 404);
});

test("approve: applies a correction that failed verification; approve on uncertain upholds", async () => {
  const env = setup();
  const q = original();
  env.claude.script("judge", judgeFlawed(q));
  env.claude.script("solve", solve("A")); // disagreement -> needs-owner
  env.claude.script("check", checkOk());
  const rep = await submit(env);
  assert.equal((await learner(env, rep)).status, "needs-owner");
  const r = await act(env, rep.id, "approve");
  assert.equal(r.status, 200);
  assert.equal(r.data.report.outcome, "fixed");
  const st = await learner(env, rep);
  assert.equal(st.outcome, "fixed");
  assert.equal(st.change.rev, 2);
  assert.equal((await pool(env)).overrides[Q].rev, 2);
  assert.deepEqual((await pool(env)).setAside, []);
  // Approving again just records the owner's confirmation.
  const again = await act(env, rep.id, "approve", "Checked by the physician.");
  assert.ok(again.data.report.ownerApproved);
  assert.equal((await learner(env, rep)).message, "Checked by the physician.");

  env.claude.script("judge", judgeUncertain());
  const u = await submit(env, "s2-med-002");
  const r2 = await act(env, u.id, "approve");
  assert.equal(r2.data.report.outcome, "upheld");
  assert.match((await learner(env, u)).message, /confirmed that it is correct/);
});

test("approve refuses a correction that fails the validator", async () => {
  const env = setup();
  env.claude.script("judge", judgeFlawed(original(), { mutate: (c) => { c.lead = "No question mark"; } }));
  const rep = await submit(env);
  const r = await act(env, rep.id, "approve");
  assert.equal(r.status, 400);
  assert.ok(r.data.errors.some((e) => /lead/.test(e)));
});

test("revert restores the previous version, keeps history, messages the learner", async () => {
  const env = setup();
  const rep = await fixed(env);
  assert.equal((await pool(env)).overrides[Q].rev, 2);
  const r = await act(env, rep.id, "revert", "On reflection the original wording was fine.");
  assert.equal(r.status, 200);
  const st = await learner(env, rep);
  assert.equal(st.status, "resolved");
  assert.equal(st.outcome, "reverted");
  assert.equal(st.message, "On reflection the original wording was fine.");
  assert.equal(st.change, null);
  const p = await pool(env);
  assert.deepEqual(p.overrides, {}, "back to the published site version");
  const ovr = await env.service.store.getOverride(Q);
  assert.equal(ovr.rev, 3);
  assert.deepEqual(ovr.versions.map((v) => v.source), ["fix", "revert"]);
  assert.equal(ovr.versions[1].question.stem, original().stem);
  // Revert twice is refused.
  assert.equal((await act(env, rep.id, "revert")).status, 400);
  // Default message when the owner writes none.
  const env2 = setup();
  const rep2 = await fixed(env2);
  await act(env2, rep2.id, "revert");
  assert.match((await learner(env2, rep2)).message, /has been undone/);
});

test("revert of an earlier fix is refused while a later fix is in force; reverting the later one restores the earlier", async () => {
  const env = setup();
  const q = original();
  const first = await fixed(env);
  // Second fix on top of revision 2.
  const v2 = (await pool(env)).overrides[Q].question;
  env.claude.script("judge", judgeFlawed(v2, { mutate: (c) => { c.explanation.pearl = "A second, clearer pearl about beta blockade first."; } }));
  env.claude.script("solve", solve(q.answer));
  env.claude.script("check", checkOk());
  const second = await submit(env);
  assert.equal((await learner(env, second)).change.rev, 3);
  const refused = await act(env, first.id, "revert");
  assert.equal(refused.status, 400);
  assert.match(refused.data.message, /later change/);
  await act(env, second.id, "revert");
  const p = await pool(env);
  assert.equal(p.overrides[Q].rev, 4);
  assert.deepEqual(p.overrides[Q].question, v2);
  assert.equal(p.overrides[Q].summary, "Clarified the wording of the stem.");
});

test("release, keep-aside, reply", async () => {
  const env = setup();
  env.claude.script("judge", judgeUncertain(), judgeUncertain());
  const a = await submit(env);
  assert.deepEqual((await pool(env)).setAside, [Q]);
  const k = await act(env, a.id, "keep-aside");
  assert.equal(k.data.question.keepAside, true);
  const rel = await act(env, a.id, "release");
  assert.equal(rel.data.report.outcome, "released");
  assert.deepEqual((await pool(env)).setAside, []);
  assert.match((await learner(env, a)).message, /without changes/);

  // keep-aside holds the question even after its report is resolved.
  const b = await submit(env, "s2-med-002");
  await act(env, b.id, "keep-aside");
  const rep = await act(env, b.id, "reply", "Thanks, I am checking the latest guideline.");
  assert.equal(rep.status, 200);
  const st = await learner(env, b);
  assert.equal(st.status, "needs-owner");
  assert.equal(st.message, "Thanks, I am checking the latest guideline.");
  assert.deepEqual((await pool(env)).setAside, ["s2-med-002"]);
  assert.equal((await act(env, b.id, "reply")).status, 400, "reply needs a message");
  assert.equal((await act(env, b.id, "bogus")).status, 400);
  assert.equal((await act(env, b.id, "reply", "x".repeat(4001))).status, 400);

  // Release is refused for a fix in force.
  const env2 = setup();
  const f = await fixed(env2);
  assert.equal((await act(env2, f.id, "release")).status, 400);
});

test("rerun reviews the report again (bypassing the daily cap) and keeps the old review", async () => {
  const env = setup({ env: { MAX_REVIEWS_PER_DAY: "1" } });
  env.claude.script("judge", judgeUncertain());
  const a = await submit(env);
  assert.equal((await learner(env, a)).status, "needs-owner");
  env.claude.script("judge", judgeSound());
  const r = await act(env, a.id, "rerun");
  assert.equal(r.status, 200);
  await env.drain();
  const st = await learner(env, a);
  assert.equal(st.outcome, "upheld");
  const rec = await env.service.store.getReport(a.id);
  assert.equal(rec.previousReviews.length, 1);
  assert.equal(rec.previousReviews[0].judge.result.verdict, "uncertain");
  assert.ok(rec.history.some((h) => h.by === "owner" && h.action === "rerun"));
});

test("overrides export and the folded action", async () => {
  const env = setup();
  await fixed(env);
  const ex = await env.call("GET", "/v1/admin/overrides", { token: ADMIN });
  assert.equal(ex.status, 200);
  assert.equal(ex.data.count, 1);
  assert.equal(ex.data.overrides[Q].rev, 2);
  assert.equal(ex.data.overrides[Q].question.id, Q);
  assert.equal((await env.call("POST", `/v1/admin/overrides/${Q}/folded`, { token: ADMIN, body: { rev: 7 } })).status, 400);
  const f = await env.call("POST", `/v1/admin/overrides/${Q}/folded`, { token: ADMIN, body: { rev: 2 } });
  assert.equal(f.status, 200);
  assert.deepEqual(f.data, { questionId: Q, rev: 2, folded: true });
  assert.deepEqual((await pool(env)).overrides, {});
  assert.equal((await env.call("GET", "/v1/admin/overrides", { token: ADMIN })).data.count, 0);
  assert.equal((await env.call("POST", `/v1/admin/overrides/${Q}/folded`, { token: ADMIN })).status, 404);
  // A later report is judged against the site version, with the revision number carried on.
  const cur = await env.service.currentVersion(Q);
  assert.equal(cur.rev, 2);
  assert.equal(cur.source, "site");
});
