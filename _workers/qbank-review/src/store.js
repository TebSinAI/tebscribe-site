// Bucket storage on a KV-like interface: get(key) -> string|null, put(key, value, {expirationTtl, metadata}),
// delete(key), list({prefix, cursor, limit}) -> {keys:[{name, metadata}], list_complete, cursor}.
// Cloudflare KV matches this directly; test/helpers.mjs has an in-memory version.
//
// Keys
//   rep:<id>                 the report record (everything the owner sees)
//   ix:<invTs>:<id>          admin index, newest first; metadata {s,o,q,k,t,v}
//   qu:<ts>:<id>             work queue (present while status is queued or reviewing), oldest first
//   q:<questionId>           per-question state {open[], holding[], keepAside, cooldownUntil, lastReleasedAt}
//   ovr:<questionId>         correction in force + revision history
//   pool                     the public pool snapshot served by GET /v1/pool
//   cnt:<kind>:<...>:<day>   daily counters (expire after two days)
//   meta:salt                random salt for hashing IPs and install ids (generated on first use)
//   bank:v1                  cached copy of the published question bank
import { invTs, padTs, randomHex } from "./util.js";

export function createStore(kv) {
  const getJSON = async (key) => {
    const v = await kv.get(key);
    if (v == null) return null;
    try { return JSON.parse(v); } catch { return null; }
  };
  const putJSON = (key, value, opts) => kv.put(key, JSON.stringify(value), opts);

  async function listAll(prefix, max = 10_000) {
    const out = [];
    let cursor;
    do {
      const r = await kv.list({ prefix, cursor, limit: 1000 });
      out.push(...r.keys);
      cursor = r.list_complete ? undefined : r.cursor;
    } while (cursor && out.length < max);
    return out;
  }

  const store = {
    getJSON, putJSON, listAll,

    getReport: (id) => getJSON(`rep:${id}`),
    async saveReport(rec) {
      await putJSON(`rep:${rec.id}`, rec);
      await kv.put(`ix:${invTs(rec.createdAt)}:${rec.id}`, "1", {
        metadata: { s: rec.status, o: rec.outcome || null, q: rec.questionId, k: rec.kind, t: rec.createdAt, v: rec.judge?.verdict || null },
      });
      const qk = `qu:${padTs(rec.createdAt)}:${rec.id}`;
      if (rec.status === "queued" || rec.status === "reviewing") await kv.put(qk, "1");
      else await kv.delete(qk);
    },
    async listIndex({ cursor, limit = 1000 } = {}) {
      return kv.list({ prefix: "ix:", cursor, limit });
    },
    async queueIds() {
      return (await listAll("qu:")).map((k) => k.name.split(":")[2]);
    },

    async getQState(qid) {
      return (await getJSON(`q:${qid}`)) || { open: [], holding: [], keepAside: false, cooldownUntil: 0 };
    },
    putQState: (qid, st) => putJSON(`q:${qid}`, st),

    getOverride: (qid) => getJSON(`ovr:${qid}`),
    putOverride: (qid, o) => putJSON(`ovr:${qid}`, o),

    async getPool() {
      return (await getJSON("pool")) || { version: 0, updatedAt: 0, setAside: [], overrides: {} };
    },
    putPool: (p) => putJSON("pool", p),

    async count(key) {
      return Number((await kv.get(key)) || 0);
    },
    async bump(key, by = 1) {
      const n = Number((await kv.get(key)) || 0) + by;
      await kv.put(key, String(n), { expirationTtl: 2 * 86_400 });
      return n;
    },

    async salt() {
      let s = await kv.get("meta:salt");
      if (!s) { s = randomHex(32); await kv.put("meta:salt", s); }
      return s;
    },

    // Short-lived lock so two processors (waitUntil and cron) do not review the same question at once.
    async tryLock(name, owner, until, now) {
      const cur = await getJSON(`lock:${name}`);
      if (cur && cur.until > now && cur.owner !== owner) return false;
      await putJSON(`lock:${name}`, { owner, until });
      return true;
    },
    async unlock(name, owner) {
      const cur = await getJSON(`lock:${name}`);
      if (cur && cur.owner === owner) await kv.delete(`lock:${name}`);
    },
  };
  return store;
}
