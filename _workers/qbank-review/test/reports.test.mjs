import test from "node:test";
import assert from "node:assert/strict";
import { setup, report, newInstall, ORIGIN } from "./helpers.mjs";

const Q = "s2-med-001";

test("accepting a report: validation", async () => {
  const { call } = setup();
  const cases = [
    [{ ...report(Q), kind: "nonsense" }, /kind/],
    [{ ...report(Q), questionId: "../etc" }, /questionId/],
    [{ ...report(Q), proposedAnswer: "Z" }, /proposedAnswer/],
    [{ ...report(Q), selected: 3 }, /selected/],
    [{ ...report(Q), message: "x".repeat(2001) }, /2000/],
    [{ ...report(Q), kind: "other", message: "   " }, /describe/],
    [{ ...report(Q), installId: "short" }, /installId/],
    [{ ...report(Q), appVersion: "<script>" }, /appVersion/],
  ];
  for (const [body, re] of cases) {
    const r = await call("POST", "/v1/reports", { body });
    assert.equal(r.status, 400, JSON.stringify(body).slice(0, 80));
    assert.equal(r.data.error, "bad-request");
    assert.match(r.data.message, re);
  }
  assert.equal((await call("POST", "/v1/reports", { body: "{not json" })).status, 400);
  assert.equal((await call("POST", "/v1/reports", { body: [1, 2] })).status, 400);
  const ok = await call("POST", "/v1/reports", { body: { ...report(Q), message: "x".repeat(2000), proposedAnswer: null, selected: undefined } });
  assert.equal(ok.status, 202);
});

test("accepting a report: unknown question, success, set-aside, contract shape", async () => {
  const { call } = setup();
  const unknown = await call("POST", "/v1/reports", { body: report("s9-nope-001") });
  assert.equal(unknown.status, 404);
  assert.equal(unknown.data.error, "unknown-question");

  const r = await call("POST", "/v1/reports", { body: report(Q) });
  assert.equal(r.status, 202);
  assert.deepEqual(Object.keys(r.data).sort(), ["id", "questionId", "status", "token"]);
  assert.match(r.data.id, /^rep_[a-f0-9]{24}$/);
  assert.ok(r.data.token.length >= 22, "128-bit token");
  assert.equal(r.data.status, "queued");
  assert.equal(r.headers.get("access-control-allow-origin"), ORIGIN);

  const pool = await call("GET", "/v1/pool");
  assert.equal(pool.status, 200);
  assert.deepEqual(pool.data.setAside, [Q]);
  assert.equal(pool.headers.get("cache-control"), "public, max-age=60");
  assert.ok(pool.data.version >= 1);
});

test("tokens are stored only as hashes; IPs and install ids only as salted hashes", async () => {
  const { call, kv } = setup();
  const body = report(Q);
  const r = await call("POST", "/v1/reports", { body, ip: "198.51.100.77" });
  const dump = [...kv._map.entries()].map(([k, v]) => k + " " + v.value).join("\n");
  assert.ok(!dump.includes(r.data.token), "token not stored in clear");
  assert.ok(!dump.includes("198.51.100.77"), "IP not stored in clear");
  assert.ok(!dump.includes(body.installId), "install id not stored in clear");
});

test("rate limits: per install, per IP, duplicate report, global daily cap", async () => {
  const { call, clock } = setup({ env: { REPORTS_PER_INSTALL_PER_DAY: "2", REPORTS_PER_IP_PER_DAY: "3", MAX_REPORTS_PER_DAY: "5" } });
  const inst = newInstall();
  assert.equal((await call("POST", "/v1/reports", { body: report(Q, { installId: inst }) })).status, 202);
  const dup = await call("POST", "/v1/reports", { body: report(Q, { installId: inst }) });
  assert.equal(dup.status, 429);
  assert.match(dup.data.message, /already reported/);
  assert.equal((await call("POST", "/v1/reports", { body: report("s2-med-002", { installId: inst }) })).status, 202);
  const third = await call("POST", "/v1/reports", { body: report("s2-med-003", { installId: inst }) });
  assert.equal(third.status, 429);
  assert.equal(third.data.error, "rate-limited");

  // Same IP, new install: the IP limit (3) is reached after one more.
  assert.equal((await call("POST", "/v1/reports", { body: report("s2-med-004") })).status, 202);
  const ipLimited = await call("POST", "/v1/reports", { body: report("s2-med-005") });
  assert.equal(ipLimited.status, 429);
  assert.match(ipLimited.data.message, /network/);

  // Global cap of 5 accepted reports per day.
  assert.equal((await call("POST", "/v1/reports", { body: report("s2-med-005"), ip: "192.0.2.1" })).status, 202);
  assert.equal((await call("POST", "/v1/reports", { body: report("s2-med-006"), ip: "192.0.2.2" })).status, 202);
  const capped = await call("POST", "/v1/reports", { body: report("s2-med-006"), ip: "192.0.2.3" });
  assert.equal(capped.status, 429);
  assert.equal(capped.data.error, "daily-cap");

  // Next day the counters are fresh.
  clock.advance(86_400_000);
  assert.equal((await call("POST", "/v1/reports", { body: report("s2-med-006"), ip: "192.0.2.3" })).status, 202);
});

test("status lookup: right token, wrong token, unknown id, limits; never another learner's text", async () => {
  const { call } = setup();
  const a = (await call("POST", "/v1/reports", { body: report(Q, { message: "SECRET-A text" }) })).data;
  const b = (await call("POST", "/v1/reports", { body: report("s2-med-002", { message: "SECRET-B text" }) })).data;
  const r = await call("POST", "/v1/reports/status", { body: { items: [{ id: a.id, token: a.token }, { id: b.id, token: a.token }, { id: "rep_" + "0".repeat(24), token: "x" }, { id: "garbage", token: 5 }] } });
  assert.equal(r.status, 200);
  const [ia, ib, ic, id] = r.data.items;
  assert.deepEqual(ia, { id: a.id, questionId: Q, status: "queued", outcome: null, message: null, change: null, updatedAt: ia.updatedAt });
  assert.deepEqual(ib, { id: b.id, status: "not-found" });
  assert.equal(ic.status, "not-found");
  assert.equal(id.status, "not-found");
  assert.ok(!JSON.stringify(r.data).includes("SECRET"), "learner text is never returned");
  const tooMany = await call("POST", "/v1/reports/status", { body: { items: Array.from({ length: 51 }, () => ({ id: a.id, token: a.token })) } });
  assert.equal(tooMany.status, 400);
  assert.equal((await call("POST", "/v1/reports/status", { body: {} })).status, 400);
});

test("CORS: allowlisted origin gets headers, others are refused", async () => {
  const { call } = setup({ env: { ALLOWED_ORIGINS: "https://tebscribe.com, http://localhost:8080" } });
  const pre = await call("OPTIONS", "/v1/reports", { headers: { "access-control-request-method": "POST" } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), ORIGIN);
  assert.match(pre.headers.get("access-control-allow-headers"), /content-type/);
  const pre2 = await call("OPTIONS", "/v1/reports/status", { origin: "http://localhost:8080" });
  assert.equal(pre2.headers.get("access-control-allow-origin"), "http://localhost:8080");

  const evil = await call("OPTIONS", "/v1/reports", { origin: "https://evil.example" });
  assert.equal(evil.status, 403);
  assert.equal(evil.headers.get("access-control-allow-origin"), null);
  const evilPost = await call("POST", "/v1/reports", { body: report(Q), origin: "https://evil.example" });
  assert.equal(evilPost.status, 403);
  const evilPool = await call("GET", "/v1/pool", { origin: "https://evil.example" });
  assert.equal(evilPool.status, 200);
  assert.equal(evilPool.headers.get("access-control-allow-origin"), null);
  // Admin endpoints never send CORS headers.
  const adm = await call("OPTIONS", "/v1/admin/reports");
  assert.equal(adm.status, 403);
  // No Origin (curl, server-to-server) is allowed.
  assert.equal((await call("POST", "/v1/reports", { body: report(Q), origin: null })).status, 202);
});
