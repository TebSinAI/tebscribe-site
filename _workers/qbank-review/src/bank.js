// Loads the published question bank from the public site (never from the client):
// SITE_ORIGIN/IMG/practice/data/manifest.json and every file it lists. Cached in memory per isolate and in
// storage (bank:v1) so a cold start does not refetch 16 files.

const memo = new Map(); // siteOrigin -> { at, byId }

export function createBank({ fetch, siteOrigin, store, now, ttlMs = 600_000 }) {
  async function load() {
    const base = `${siteOrigin}/IMG/practice/data/`;
    const res = await fetch(base + "manifest.json", { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`manifest.json: HTTP ${res.status}`);
    const manifest = await res.json();
    const files = (manifest.files || []).map((f) => f.file).filter((f) => typeof f === "string" && /^[a-z0-9][a-z0-9-]*\.json$/.test(f));
    const byId = {};
    await Promise.all(files.map(async (file) => {
      const r = await fetch(base + file, { headers: { accept: "application/json" } });
      if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
      const arr = await r.json();
      if (!Array.isArray(arr)) return;
      for (const q of arr) if (q && typeof q.id === "string") byId[q.id] = { file, question: q };
    }));
    if (!Object.keys(byId).length) throw new Error("question bank is empty");
    return byId;
  }

  async function index() {
    const t = now();
    const m = memo.get(siteOrigin);
    if (m && t - m.at < ttlMs) return m.byId;
    const cached = await store.getJSON("bank:v1");
    if (cached && cached.origin === siteOrigin && t - cached.at < ttlMs) {
      memo.set(siteOrigin, { at: cached.at, byId: cached.byId });
      return cached.byId;
    }
    try {
      const byId = await load();
      memo.set(siteOrigin, { at: t, byId });
      await store.putJSON("bank:v1", { origin: siteOrigin, at: t, byId }, { expirationTtl: 86_400 });
      return byId;
    } catch (e) {
      // Site unreachable: fall back to the last good copy, however old.
      if (m) return m.byId;
      if (cached && cached.origin === siteOrigin) return cached.byId;
      throw e;
    }
  }

  return {
    /** @returns {Promise<{file:string, question:object}|null>} the published question, or null if unknown */
    async get(id) {
      const byId = await index();
      return Object.prototype.hasOwnProperty.call(byId, id) ? byId[id] : null;
    },
    clear() { memo.delete(siteOrigin); },
  };
}

export function _resetBankMemo() { memo.clear(); }
