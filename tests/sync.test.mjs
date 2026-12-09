// Unit tests for IMG/practice/js/sync.js (sign-in by emailed link and sync across devices): the engine against a
// stand-in for the service, with the real data layer (store.js) on each "device".
// Run alone: node tests/sync.test.mjs      Also run by tests/check-qbank.mjs (default export returns the failure count).
// No browser and no network.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const Y = require("../IMG/practice/js/sync.js");
const S = require("../IMG/practice/js/signup.js");

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/* a stand-in for the service: same statuses as app/routers/pulse_sync.py */
function server(opt = {}) {
  const st = { open: opt.open !== false, sessions: new Map(), tokens: new Map(), data: new Map(), n: 0, calls: [], limit: opt.limit || 1024 * 1024 };
  const res = (status, body) => ({ status, json: async () => body });
  st.token = (email) => { const t = "tok" + (++st.n); st.tokens.set(t, email); return t; };
  st.fetch = async (url, o) => {
    const path = url.replace(Y.API, ""), body = o.body ? JSON.parse(o.body) : null, auth = (o.headers.Authorization || "").replace(/^Bearer /, "");
    st.calls.push(o.method + " " + path);
    assert.equal(o.credentials, "omit");
    if (!st.open) return res(404, { detail: "Not found" });
    if (path === "/link") { if (!/@/.test(body.email)) return res(422, {}); st.lastLink = body; return res(202, { status: "sent" }); }
    if (path === "/session") {
      const email = st.tokens.get(body.t);
      if (!email) return res(401, {});
      st.tokens.delete(body.t);
      const s = "sess" + (++st.n); st.sessions.set(s, email);
      return res(200, { session: s, email });
    }
    const email = st.sessions.get(auth);
    if (!email) return res(401, {});
    const row = st.data.get(email);
    if (o.method === "GET") return row ? res(200, { data: JSON.parse(row.blob), updatedAt: row.at }) : res(404, {});
    if (o.method === "DELETE") { st.data.delete(email); for (const [k, v] of st.sessions) if (v === email) st.sessions.delete(k); return { status: 204 }; }
    if (o.method === "PUT") {
      const blob = JSON.stringify(body.data);
      if (Buffer.byteLength(blob) > st.limit) return res(413, {});
      if (row && body.baseUpdatedAt !== row.at) return res(409, { data: JSON.parse(row.blob), updatedAt: row.at });
      if (!row && opt.raceOnce && !st.raced) { st.raced = true; st.data.set(email, { blob: JSON.stringify(opt.raceOnce), at: "t-race" }); return res(409, { data: opt.raceOnce, updatedAt: "t-race" }); }
      const at = "t" + (++st.n); st.data.set(email, { blob, at });
      return res(200, { updatedAt: at });
    }
    return res(405, {});
  };
  return st;
}
function memory() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m }; }
/* a small stand-in for store.js: sessions by id, history by question id (merge = union) */
function fakeStore(seed = {}, storage) {
  const st = { sessions: { ...(seed.sessions || {}) }, history: { ...(seed.history || {}) }, settings: seed.settings || { theme: "light" }, imports: [] };
  return {
    _st: st,
    listSessions: () => Object.values(st.sessions),
    exportAll: () => ({ format: "tbq-backup", version: 1, data: { settings: st.settings, history: { ...st.history }, sessions: Object.values(st.sessions), custom: [] } }),
    importAll: (obj, o) => {
      if (!obj || obj.format !== "tbq-backup") return { ok: false };
      st.imports.push(!!(o && o.merge));
      // like store.js: a replacing import first clears every tbq.v1.* key on the device
      if (!(o && o.merge)) { st.sessions = {}; st.history = {}; st.settings = obj.data.settings; if (storage) for (const k of [...storage._m.keys()]) if (k.startsWith("tbq.v1.")) storage.removeItem(k); }
      for (const s of obj.data.sessions) st.sessions[s.id] = st.sessions[s.id] || s;
      Object.assign(st.history, obj.data.history);
      return { ok: true };
    }
  };
}
function device(srv, seed) {
  const storage = memory(), store = fakeStore(seed, storage);
  let t = 1000, on = true;
  const eng = Y.createEngine({ fetch: srv.fetch, storage, store, now: () => (t += 1000), online: () => on });
  return { eng, storage, store, offline: (v) => { on = !v; }, tick: (ms) => { t += ms; } };
}
const signIn = async (d, srv, email = "doc@example.com") => { const r = await d.eng.signIn(srv.token(email)); assert.equal(r.ok, true); return r; };

test("same list tag and recorded sentence as the sign-up form; token only from the sync route", () => {
  assert.equal(Y.SOURCE, S.SOURCE);
  assert.equal(Y.DISCLOSURE, S.DISCLOSURE);
  assert.equal(Y.API, "https://tebiq.com/api/pulse/sync");
  assert.equal(Y.tokenFromHash("#/sync?t=abc123"), "abc123");
  assert.equal(Y.tokenFromHash("#/sync?x=1&t=a%2Db"), "a-b");
  for (const h of ["", "#/home", "#/sync", "#/save?t=abc", "#/sync?tt=abc", "#/sync?t=", "#/sync?t=" + "x".repeat(201)]) assert.equal(Y.tokenFromHash(h), null, h);
});

test("link request: outcomes by status", () => {
  const k = (s) => Y.linkOutcome(s).kind;
  assert.deepEqual([202, 404, 422, 400, 429, 500, "network", "offline"].map(k), ["sent", "closed", "invalid", "invalid", "rate", "failed", "network", "offline"]);
  assert.equal(Y.linkOutcome(202).ok, true);
});

test("closed service: not live, link says not open, nothing is stored", async () => {
  const srv = server({ open: false }), d = device(srv);
  assert.equal(d.eng.live(), false);
  assert.equal(await d.eng.probe(), false);
  assert.equal(d.eng.live(), false);
  assert.equal((await d.eng.requestLink("doc@example.com", {})).kind, "closed");
  assert.equal((await d.eng.signIn("anything")).kind, "closed");
  assert.equal(d.eng.state(), null);
  assert.equal((await d.eng.sync()).kind, "signedout");
});

test("open service: probe is cached; the link request carries email, tag and campaign tags only", async () => {
  const srv = server(), d = device(srv);
  assert.equal(await d.eng.probe(), true);
  assert.equal(d.eng.live(), true);
  const before = srv.calls.length;
  await d.eng.probe();
  assert.equal(srv.calls.length, before, "cached");
  const r = await d.eng.requestLink("  doc@example.com ", { utm_source: "linkedin", other: "x" });
  assert.equal(r.kind, "sent");
  assert.deepEqual(srv.lastLink, { email: "doc@example.com", source: "img-practice", utm: { utm_source: "linkedin" } });
  assert.equal(d.eng.state(), null, "asking for a link does not sign in");
});

test("a link works once", async () => {
  const srv = server(), a = device(srv), b = device(srv), t = srv.token("doc@example.com");
  assert.equal((await a.eng.signIn(t)).ok, true);
  assert.equal(a.eng.state().email, "doc@example.com");
  assert.equal((await b.eng.signIn(t)).kind, "expired");
  assert.equal(b.eng.state(), null);
});

test("first device saves; a new empty device loads the copy whole; a used device merges", async () => {
  const srv = server();
  const a = device(srv, { sessions: { s1: { id: "s1" } }, history: { q1: 1 }, settings: { theme: "dark" } });
  await signIn(a, srv);
  let r = await a.eng.sync();
  assert.deepEqual([r.ok, r.kind], [true, "synced"]);
  assert.equal(srv.data.size, 1);

  const b = device(srv);                       // nothing on it
  await signIn(b, srv);
  r = await b.eng.sync();
  assert.deepEqual([r.ok, r.kind], [true, "merged"]);
  assert.deepEqual(b.store._st.imports, [false], "empty device: replace, so settings come too");
  assert.equal(b.store._st.settings.theme, "dark");
  assert.deepEqual(Object.keys(b.store._st.sessions), ["s1"]);

  const c = device(srv, { sessions: { s9: { id: "s9" } }, history: { q9: 1 }, settings: { theme: "light" } });
  await signIn(c, srv);
  r = await c.eng.sync();
  assert.equal(r.kind, "merged");
  assert.deepEqual(c.store._st.imports, [true], "a device with practice on it merges");
  assert.equal(c.store._st.settings.theme, "light", "its own settings are kept");
  assert.deepEqual(Object.keys(c.store._st.sessions).sort(), ["s1", "s9"]);
  const saved = JSON.parse([...srv.data.values()][0].blob);
  assert.deepEqual(saved.data.sessions.map((s) => s.id).sort(), ["s1", "s9"], "the merged result was saved back");

  r = await a.eng.sync();                      // device A picks up C's session
  assert.equal(r.kind, "merged");
  assert.deepEqual(Object.keys(a.store._st.sessions).sort(), ["s1", "s9"]);
});

test("a new empty device stays signed in after it loads the copy", async () => {
  const srv = server(), a = device(srv, { history: { q1: { n: 1 } } }), b = device(srv);
  await a.eng.signIn(srv.token("doc@example.com")); await a.eng.sync();
  b.storage.setItem("tbq.v1.ui", JSON.stringify({ theme: "dark" }));
  await b.eng.signIn(srv.token("doc@example.com"));
  assert.equal((await b.eng.sync()).ok, true);
  assert.deepEqual(b.store._st.imports, [false], "loaded whole");
  assert.notEqual(b.eng.state(), null, "the replacing import must not take the sign-in with it");
  assert.equal(b.eng.live(), true);
  assert.equal(JSON.parse(b.storage.getItem("tbq.v1.ui")).theme, "dark");
  assert.equal((await b.eng.sync()).ok, true, "and the next sync still works");
});
test("nothing changed: one read, no write", async () => {
  const srv = server(), a = device(srv, { sessions: { s1: { id: "s1" } } });
  await signIn(a, srv); await a.eng.sync();
  srv.calls.length = 0;
  const r = await a.eng.sync();
  assert.equal(r.kind, "synced");
  assert.deepEqual(srv.calls, ["GET /data"]);
  a.store._st.sessions.s2 = { id: "s2" }; a.eng.markDirty();
  srv.calls.length = 0;
  await a.eng.sync();
  assert.deepEqual(srv.calls, ["GET /data", "PUT /data"]);
  assert.equal(a.eng.state().dirty, false);
});

test("two devices save at the same moment: the 409 copy is merged and saved again", async () => {
  const other = { format: "tbq-backup", version: 1, data: { settings: {}, history: { qx: 1 }, sessions: [{ id: "sx" }], custom: [] } };
  const srv = server({ raceOnce: other }), a = device(srv, { sessions: { s1: { id: "s1" } } });
  await signIn(a, srv);
  const r = await a.eng.sync();
  assert.deepEqual([r.ok, r.kind], [true, "merged"]);
  assert.deepEqual(srv.calls.filter((c) => c !== "POST /session"), ["GET /data", "PUT /data", "PUT /data"]);
  const saved = JSON.parse([...srv.data.values()][0].blob);
  assert.deepEqual(saved.data.sessions.map((s) => s.id).sort(), ["s1", "sx"]);
});

test("overlapping calls share one run; changes during a sync stay marked", async () => {
  const srv = server(), a = device(srv, { sessions: { s1: { id: "s1" } } });
  await signIn(a, srv);
  const p1 = a.eng.sync(), p2 = a.eng.sync();
  assert.equal(p1, p2);
  await p1;
  assert.equal(srv.calls.filter((c) => c === "PUT /data").length, 1);
});

test("signed out elsewhere (401): the session is dropped, practice data is untouched", async () => {
  const srv = server(), a = device(srv, { sessions: { s1: { id: "s1" } } }), b = device(srv);
  await signIn(a, srv); await a.eng.sync();
  await signIn(b, srv); await b.eng.sync();
  assert.equal((await b.eng.removeAll()).ok, true);
  assert.equal(b.eng.state(), null);
  assert.equal(srv.data.size, 0);
  assert.deepEqual(Object.keys(b.store._st.sessions), ["s1"], "the device keeps its data");
  const r = await a.eng.sync();
  assert.equal(r.kind, "signedout");
  assert.equal(a.eng.state(), null);
  assert.deepEqual(Object.keys(a.store._st.sessions), ["s1"]);
});

test("over 1 MB: reported, still signed in, still marked to save", async () => {
  const srv = server({ limit: 200 }), a = device(srv, { history: { q: "x".repeat(400) } });
  await signIn(a, srv);
  const r = await a.eng.sync();
  assert.deepEqual([r.ok, r.kind], [false, "toobig"]);
  assert.ok(a.eng.state());
  assert.equal(a.eng.state().dirty, true);
});

test("offline and network failures never throw and never sign out", async () => {
  const srv = server(), a = device(srv, { sessions: { s1: { id: "s1" } } });
  await signIn(a, srv);
  a.offline(true);
  assert.equal((await a.eng.sync()).kind, "offline");
  assert.equal((await a.eng.requestLink("doc@example.com")).kind, "offline");
  a.offline(false);
  const broken = Y.createEngine({ fetch: async () => { throw new Error("down"); }, storage: a.storage, store: a.store, now: () => 5, online: () => true });
  assert.equal((await broken.sync()).kind, "network");
  assert.ok(broken.state());
  const thrower = Y.createEngine({ fetch: () => { throw new Error("sync throw"); }, storage: a.storage, store: a.store, now: () => 5, online: () => true });
  assert.equal((await thrower.sync()).kind, "network");
});

test("sign out on this device only forgets the session", async () => {
  const srv = server(), a = device(srv, { sessions: { s1: { id: "s1" } } });
  await signIn(a, srv); await a.eng.sync();
  a.eng.signOut();
  assert.equal(a.eng.state(), null);
  assert.equal(srv.data.size, 1, "the saved copy stays");
  assert.equal(a.storage.getItem(Y.KEY), null);
});

test("a saved copy that cannot be read is replaced by this device's data, not loaded", async () => {
  const srv = server(), a = device(srv, { sessions: { s1: { id: "s1" } } });
  await signIn(a, srv);
  srv.data.set("doc@example.com", { blob: JSON.stringify({ nope: true }), at: "t-bad" });
  const r = await a.eng.sync();
  assert.equal(r.ok, true);
  assert.equal(JSON.parse(srv.data.get("doc@example.com").blob).format, "tbq-backup");
});

test("the app wires it in: route, script tag, the recorded sentence next to both forms", () => {
  const rd = (p) => readFileSync(new URL("../IMG/practice/" + p, import.meta.url), "utf8");
  assert.match(rd("js/app.js"), /\n\s+sync: \{ title: "Sync"/);
  const html = rd("index.html");
  assert.ok(html.indexOf("js/signup.js") < html.indexOf("js/sync.js") && html.indexOf("js/sync.js") < html.indexOf("js/grow.js"), "signup, sync, grow in that order");
  assert.match(rd("js/signup.js"), /tbq-muted#" \+ id \+ "-note", null, DISCLOSURE\)/);
  assert.match(rd("js/sync.js"), /tbq-muted#" \+ id \+ "-note", null, DISCLOSURE\)/);
  assert.doesNotMatch(rd("js/sync.js"), /\.innerHTML\s*=/);
  assert.doesNotMatch(rd("js/sync.js"), /T\.track\([^)]*email/);
});

export default async function runAll() {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); } catch (e) { failed++; console.error(`FAIL sync: ${name}\n  ${String((e && e.stack) || e).split("\n").slice(0, 6).join("\n  ")}`); }
  }
  console.log(`sync tests: ${tests.length - failed}/${tests.length} passed, ${failed} failing`);
  return failed;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit((await runAll()) ? 1 : 0);
