// The review service, independent of the hosting platform. Everything it touches is injected:
//   kv      KV-like storage (see store.js)          fetch   fetch() for the public site and the webhook
//   now     () => ms since epoch (fake in tests)    claude  { structured({purpose, system, user}) } (claude.js)
//   config  readConfig(env)
import { createStore } from "./store.js";
import { createBank } from "./bank.js";
import { questionErrors } from "./validate.js";
import { toModelShape, fromModelShape, blindQuestion, answerText } from "./shape.js";
import { JUDGE_SYSTEM, judgeUser, SOLVE_SYSTEM, solveUser, CHECK_SYSTEM, checkUser } from "./prompts.js";
import { randomHex, randomToken, sha256Hex, safeEqual, dayKey, nextUtcMidnight, clone } from "./util.js";

export const KINDS = ["wrong-key", "two-answers", "outdated", "explanation-error", "unclear", "typo", "other"];
export const ACTIONS = ["approve", "revert", "release", "keep-aside", "rerun", "reply"];
const ID_RE = /^[a-z0-9][a-z0-9-]{2,40}$/;
const REPORT_ID_RE = /^rep_[a-f0-9]{24}$/;
const INSTALL_RE = /^[A-Za-z0-9_-]{16,64}$/;
const LETTER_RE = /^[A-H]$/;
const MAX_MESSAGE = 2000;
const MAX_OWNER_MESSAGE = 4000;

export const MSG = {
  needsOwner:
    "Thank you for your report.\n\nThe automatic review could not reach a safe decision about this question, so the physician who runs this site will look at it personally. Until then, the question is left out of new practice tests.\n\nYou do not need to do anything else.",
  released:
    "Thank you for your report.\n\nThe physician who runs this site reviewed it and returned the question to the practice pool without changes.",
  upheldByOwner:
    "Thank you for your report.\n\nThe physician who runs this site reviewed the question and confirmed that it is correct as written.",
  reverted:
    "Thank you for your report.\n\nAn earlier correction to this question was reviewed by the physician who runs this site and has been undone. The question is back to its previous version.",
};

export class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export function createService({ kv, fetch, now = () => Date.now(), claude, config, log = () => {} }) {
  const store = createStore(kv);
  const bank = createBank({ fetch, siteOrigin: config.siteOrigin, store, now, ttlMs: config.bankCacheSeconds * 1000 });

  const hist = (rec, by, action, note) => {
    rec.history.push({ at: now(), by, action, ...(note ? { note: String(note) } : {}) });
    rec.updatedAt = now();
  };

  // ---------- question versions, overrides and the pool ----------

  async function currentVersion(qid) {
    const pub = await bank.get(qid);
    if (!pub) throw new HttpError(404, "unknown-question", "This question is not in the published question bank.");
    const ovr = await store.getOverride(qid);
    if (ovr && ovr.active) return { question: ovr.question, rev: ovr.rev, priorFixes: ovr.summary || "earlier correction", source: "override" };
    return { question: pub.question, rev: ovr ? ovr.rev : 1, priorFixes: null, source: "site" };
  }

  function poolEntry(ovr) {
    return { rev: ovr.rev, at: ovr.at, summary: ovr.summary, question: ovr.question };
  }

  async function refreshPool(qids) {
    const pool = await store.getPool();
    let changed = false;
    const aside = new Set(pool.setAside);
    for (const qid of qids) {
      const st = await store.getQState(qid);
      const isAside = st.holding.length > 0 || !!st.keepAside;
      if (isAside !== aside.has(qid)) { changed = true; isAside ? aside.add(qid) : aside.delete(qid); }
      const ovr = await store.getOverride(qid);
      const want = ovr && ovr.active ? poolEntry(ovr) : null;
      const have = pool.overrides[qid] || null;
      if (JSON.stringify(want) !== JSON.stringify(have)) {
        changed = true;
        if (want) pool.overrides[qid] = want; else delete pool.overrides[qid];
      }
    }
    if (changed) {
      pool.setAside = [...aside].sort();
      pool.version += 1;
      pool.updatedAt = now();
      await store.putPool(pool);
    }
    return pool;
  }

  /** Full rebuild from the per-question records (run by the scheduled handler to repair any drift). */
  async function reconcilePool() {
    const qs = (await store.listAll("q:")).map((k) => k.name.slice(2));
    const os = (await store.listAll("ovr:")).map((k) => k.name.slice(4));
    const pool = await store.getPool();
    const all = new Set([...qs, ...os, ...pool.setAside, ...Object.keys(pool.overrides)]);
    return refreshPool([...all]);
  }

  async function getPool() {
    const p = await store.getPool();
    return { version: p.version, updatedAt: p.updatedAt, setAside: p.setAside, overrides: p.overrides };
  }

  async function applyCorrection(qid, corrected, { summary, reportId, keyChanged, by }) {
    const cur = await currentVersion(qid);
    const ovr = (await store.getOverride(qid)) || { questionId: qid, rev: 1, active: false, versions: [] };
    const rev = Math.max(ovr.rev, cur.rev) + 1;
    ovr.versions.push({
      rev, at: now(), source: "fix", by, reportId, summary, keyChanged,
      question: corrected,
      previous: { rev: cur.rev, source: cur.source, question: cur.question, summary: cur.source === "override" ? ovr.summary : null },
    });
    Object.assign(ovr, { rev, at: now(), active: true, question: corrected, summary, reportId, keyChanged, folded: false });
    await store.putOverride(qid, ovr);
    return rev;
  }

  // ---------- per-question state ----------

  async function releaseFromQuestion(rec, { cooldown }) {
    const st = await store.getQState(rec.questionId);
    st.open = st.open.filter((x) => x !== rec.id);
    st.holding = st.holding.filter((x) => x !== rec.id);
    if (cooldown && st.holding.length === 0 && !st.keepAside) st.cooldownUntil = now() + config.questionCooldownHours * 3_600_000;
    await store.putQState(rec.questionId, st);
  }

  async function holdQuestion(rec) {
    const st = await store.getQState(rec.questionId);
    if (!st.open.includes(rec.id)) st.open.push(rec.id);
    if (rec.holdsAside && !st.holding.includes(rec.id)) st.holding.push(rec.id);
    await store.putQState(rec.questionId, st);
  }

  // ---------- outcomes ----------

  async function resolve(rec, outcome, message, { change = null, by = "system", note } = {}) {
    rec.status = "resolved";
    rec.outcome = outcome;
    rec.learnerMessage = message;
    if (change) rec.change = change;
    rec.leaseUntil = 0;
    hist(rec, by, `resolved:${outcome}`, note);
    await releaseFromQuestion(rec, { cooldown: outcome === "upheld" || outcome === "released" });
    await store.saveReport(rec);
    await refreshPool([rec.questionId]);
  }

  async function needsOwner(rec, reason) {
    rec.status = "needs-owner";
    rec.outcome = null;
    rec.learnerMessage = MSG.needsOwner;
    rec.leaseUntil = 0;
    rec.review = rec.review || {};
    rec.review.decision = reason;
    hist(rec, "system", "needs-owner", reason);
    await holdQuestion(rec);
    await store.saveReport(rec);
    await refreshPool([rec.questionId]);
    await notify("needs-owner", rec, reason);
  }

  async function notify(event, rec, detail) {
    const url = config.notifyWebhookUrl;
    if (!url) return;
    const link = config.publicUrl ? `${config.publicUrl}/admin#${rec.id}` : null;
    const line = event === "fixed"
      ? `Question ${rec.questionId} was corrected after a learner report (${rec.kind}): ${rec.change?.summary || ""}`
      : `Question ${rec.questionId} needs your review (${rec.kind}): ${detail || ""}`;
    const text = `[USMLE review] ${line}${link ? `\n${link}` : ""}`.slice(0, 1800);
    try {
      await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, content: text, event, reportId: rec.id, questionId: rec.questionId, kind: rec.kind, verdict: rec.review?.judge?.result?.verdict || null, detail: detail || null, admin: link }),
      });
    } catch (e) {
      log("notify failed", String(e));
    }
  }

  // ---------- accepting a report ----------

  async function acceptReport(body, { ip } = {}) {
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "bad-request", "The request body must be a JSON object.");
    const { questionId, kind, proposedAnswer, selected, message, installId, appVersion } = body;
    const bad = (m) => { throw new HttpError(400, "bad-request", m); };
    if (typeof questionId !== "string" || !ID_RE.test(questionId)) bad("questionId is missing or not a valid question id.");
    if (!KINDS.includes(kind)) bad("kind must be one of: " + KINDS.join(", ") + ".");
    for (const [k, v] of [["proposedAnswer", proposedAnswer], ["selected", selected]]) {
      if (v !== undefined && v !== null && !(typeof v === "string" && LETTER_RE.test(v))) bad(`${k} must be a choice letter A-H or null.`);
    }
    if (message !== undefined && message !== null && typeof message !== "string") bad("message must be text.");
    const msg = typeof message === "string" ? message.trim() : "";
    if (msg.length > MAX_MESSAGE) bad(`message is longer than ${MAX_MESSAGE} characters.`);
    if (kind === "other" && !msg) bad("Please describe the problem in the message.");
    if (typeof installId !== "string" || !INSTALL_RE.test(installId)) bad("installId must be 16-64 characters of A-Z, a-z, 0-9, _ or -.");
    if (appVersion !== undefined && appVersion !== null && !(typeof appVersion === "string" && /^[A-Za-z0-9._-]{1,20}$/.test(appVersion))) bad("appVersion is not valid.");

    const t = now();
    const day = dayKey(t);
    const salt = await store.salt();
    const installHash = await sha256Hex(`${salt}:install:${installId}`);
    const ipHash = ip ? await sha256Hex(`${salt}:ip:${ip}`) : null;

    if ((await store.count(`cnt:reports:${day}`)) >= config.maxReportsPerDay) {
      throw new HttpError(429, "daily-cap", "The review service has received its maximum number of reports for today. Please try again tomorrow.");
    }
    if ((await store.count(`cnt:install:${installHash}:${day}`)) >= config.reportsPerInstallPerDay) {
      throw new HttpError(429, "rate-limited", "You have sent the maximum number of reports for today. Please try again tomorrow.");
    }
    if (ipHash && (await store.count(`cnt:ip:${ipHash}:${day}`)) >= config.reportsPerIpPerDay) {
      throw new HttpError(429, "rate-limited", "Too many reports have come from this network today. Please try again tomorrow.");
    }

    let pub;
    try { pub = await bank.get(questionId); } catch (e) {
      log("bank load failed", String(e));
      throw new HttpError(503, "internal", "The question bank could not be loaded. Please try again later.");
    }
    if (!pub) throw new HttpError(404, "unknown-question", "This question is not in the published question bank.");

    const st = await store.getQState(questionId);
    for (const otherId of st.open) {
      const other = await store.getReport(otherId);
      if (other && other.installHash === installHash) {
        throw new HttpError(429, "rate-limited", "You already reported this question. Your earlier report is still being reviewed.");
      }
    }

    const id = "rep_" + randomHex(12);
    const token = randomToken(16);
    const holdsAside = !(st.cooldownUntil && t < st.cooldownUntil);
    const rec = {
      id, tokenHash: await sha256Hex(token), questionId, kind,
      proposedAnswer: proposedAnswer || null, selected: selected || null, message: msg,
      appVersion: appVersion || null, installHash, ipHash,
      createdAt: t, updatedAt: t,
      status: "queued", outcome: null, learnerMessage: null, change: null,
      holdsAside, attempts: 0, leaseUntil: 0, notBefore: 0, lastError: null,
      review: null, history: [],
    };
    hist(rec, "learner", "reported", holdsAside ? null : "question recently reviewed: left in the pool (cooldown)");
    await store.bump(`cnt:reports:${day}`);
    await store.bump(`cnt:install:${installHash}:${day}`);
    if (ipHash) await store.bump(`cnt:ip:${ipHash}:${day}`);
    await store.saveReport(rec);
    await holdQuestion(rec);
    await refreshPool([questionId]);
    return { id, token, status: "queued", questionId };
  }

  // ---------- status lookup (learner) ----------

  async function statusLookup(body) {
    const items = body && Array.isArray(body.items) ? body.items : null;
    if (!items) throw new HttpError(400, "bad-request", "items must be a list of {id, token}.");
    if (items.length > 50) throw new HttpError(400, "bad-request", "At most 50 items per request.");
    const out = [];
    for (const it of items) {
      const id = it && typeof it.id === "string" ? it.id : "";
      const token = it && typeof it.token === "string" ? it.token : "";
      const rec = REPORT_ID_RE.test(id) && token && token.length <= 64 ? await store.getReport(id) : null;
      if (!rec || !(await safeEqual(await sha256Hex(token), rec.tokenHash))) {
        out.push({ id: String(id).slice(0, 40), status: "not-found" });
        continue;
      }
      out.push({
        id: rec.id, questionId: rec.questionId, status: rec.status,
        outcome: rec.status === "resolved" ? rec.outcome : null,
        message: rec.status === "resolved" || rec.status === "needs-owner" ? rec.learnerMessage : null,
        change: rec.status === "resolved" && rec.outcome === "fixed" ? rec.change : null,
        updatedAt: rec.updatedAt,
      });
    }
    return { items: out };
  }

  // ---------- the review pipeline ----------

  async function callClaude(rec, purpose, system, user) {
    const r = await claude.structured({ purpose, system, user });
    rec.review.calls = (rec.review.calls || 0) + 1;
    if (r.meta?.usage) {
      const u = rec.review.usage || { input: 0, output: 0 };
      rec.review.usage = { input: u.input + (r.meta.usage.input || 0), output: u.output + (r.meta.usage.output || 0) };
    }
    return r;
  }

  async function processReport(id) {
    const rec = await store.getReport(id);
    if (!rec) return "missing";
    const t = now();
    if (rec.status !== "queued" && rec.status !== "reviewing") return "not-pending";
    if (rec.status === "reviewing" && rec.leaseUntil > t) return "leased";
    if (rec.notBefore && rec.notBefore > t) return "waiting";

    // Several reports on one question: oldest first, one at a time, each against the current version.
    const st = await store.getQState(rec.questionId);
    const pending = [];
    for (const oid of st.open) {
      if (oid === rec.id) { pending.push(rec); continue; }
      const o = await store.getReport(oid);
      if (o && (o.status === "queued" || o.status === "reviewing")) pending.push(o);
    }
    pending.sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
    if (pending.length && pending[0].id !== rec.id) return "behind";

    const lockOwner = rec.id + ":" + randomHex(4);
    if (!(await store.tryLock("q:" + rec.questionId, lockOwner, t + config.leaseMs, t))) return "locked";
    try {
      return await runReview(rec);
    } finally {
      await store.unlock("q:" + rec.questionId, lockOwner);
    }
  }

  async function runReview(rec) {
    const t = now();
    if (rec.attempts >= config.maxAttempts) {
      await needsOwner(rec, `automatic review failed ${rec.attempts} times (last error: ${rec.lastError || "unknown"})`);
      return "needs-owner";
    }
    let cur;
    try {
      cur = await currentVersion(rec.questionId);
    } catch (e) {
      if (e instanceof HttpError) { await needsOwner(rec, "question is no longer in the published bank"); return "needs-owner"; }
      return requeue(rec, { code: "site", message: String(e.message || e), retryable: true });
    }
    // A checkpoint from an older version of the question is discarded (another report changed it meanwhile).
    if (rec.review && rec.review.baseRev !== cur.rev) rec.review = null;
    const fresh = !rec.review || !rec.review.judge;
    if (fresh && !rec.ownerRerun) {
      if ((await store.count(`cnt:reviews:${dayKey(t)}`)) >= config.maxReviewsPerDay) {
        rec.status = "queued";
        rec.notBefore = nextUtcMidnight(t);
        hist(rec, "system", "waiting", "daily review cap reached; will be reviewed tomorrow");
        await store.saveReport(rec);
        return "capped";
      }
    }
    if (!rec.review) rec.review = { baseRev: cur.rev, original: cur.question };
    rec.status = "reviewing";
    rec.leaseUntil = t + config.leaseMs;
    rec.attempts += 1;
    hist(rec, "system", "review-started", `attempt ${rec.attempts}, revision ${cur.rev}`);
    await store.saveReport(rec);
    if (fresh) await store.bump(`cnt:reviews:${dayKey(t)}`);

    try {
      const rv = rec.review;
      if (!rv.judge) {
        const r = await callClaude(rec, "judge", JUDGE_SYSTEM, judgeUser({ question: toModelShape(cur.question), rev: cur.rev, priorFixes: cur.priorFixes, report: rec }));
        if (!r.ok) {
          rv.judge = { at: now(), refusal: true, category: r.category, meta: r.meta };
          await needsOwner(rec, `Claude declined to review (refusal${r.category ? ": " + r.category : ""})`);
          return "needs-owner";
        }
        rv.judge = { at: now(), result: r.data, meta: r.meta };
        await store.saveReport(rec); // checkpoint
      }
      const j = rv.judge.result;
      if (!j) { await needsOwner(rec, "earlier judge call was declined"); return "needs-owner"; }
      if (j.verdict === "sound") {
        rv.decision = "sound: the item stands";
        await resolve(rec, "upheld", j.messageToLearner);
        return "upheld";
      }
      if (j.verdict !== "flawed") {
        await needsOwner(rec, "Sonnet was uncertain");
        return "needs-owner";
      }
      if (!j.correctedQuestion) { await needsOwner(rec, "verdict flawed but no corrected question was returned"); return "needs-owner"; }

      if (!rv.corrected) {
        const corrected = fromModelShape(j.correctedQuestion);
        corrected.id = cur.question.id;
        corrected.step = cur.question.step;
        corrected.status = "draft-ai";
        rv.corrected = corrected;
        const errors = correctionErrors(corrected, cur.question);
        rv.validation = { ok: errors.length === 0, errors };
        rv.keyChanged = corrected.answer !== cur.question.answer || answerText(corrected) !== answerText(cur.question);
        await store.saveReport(rec);
      }
      if (!rv.validation.ok) {
        await needsOwner(rec, "the proposed correction failed the question validator: " + rv.validation.errors.slice(0, 3).join("; "));
        return "needs-owner";
      }

      if (!rv.solve) {
        const r = await callClaude(rec, "solve", SOLVE_SYSTEM, solveUser({ blind: blindQuestion(rv.corrected) }));
        if (!r.ok) { rv.solve = { at: now(), refusal: true, category: r.category, meta: r.meta }; await needsOwner(rec, "verifier declined (refusal)"); return "needs-owner"; }
        rv.solve = { at: now(), result: r.data, meta: r.meta };
        await store.saveReport(rec);
      }
      if (!rv.solve.result) { await needsOwner(rec, "verifier declined (refusal)"); return "needs-owner"; }
      if (!rv.check) {
        const r = await callClaude(rec, "check", CHECK_SYSTEM, checkUser({ question: toModelShape(rv.corrected), solve: rv.solve.result }));
        if (!r.ok) { rv.check = { at: now(), refusal: true, category: r.category, meta: r.meta }; await needsOwner(rec, "verifier declined (refusal)"); return "needs-owner"; }
        rv.check = { at: now(), result: r.data, meta: r.meta };
        await store.saveReport(rec);
      }
      if (!rv.check.result) { await needsOwner(rec, "verifier declined (refusal)"); return "needs-owner"; }

      const s = rv.solve.result, c = rv.check.result;
      const problems = [];
      if (s.answer !== rv.corrected.answer) problems.push(`the verifier answered ${s.answer} but the new key is ${rv.corrected.answer}`);
      if (c.materialFlaw) problems.push("the verifier found a material flaw" + (c.flaws.length ? ": " + c.flaws.join("; ") : ""));
      if (!c.singleBestAnswer) problems.push("the verifier does not see a single best answer");
      if (!c.keyCorrect) problems.push("the verifier thinks the key is wrong");
      rv.verified = problems.length === 0;
      if (!rv.verified) {
        await needsOwner(rec, "verification failed: " + problems.join("; "));
        return "needs-owner";
      }
      const summary = (j.changeSummary || "The question was corrected after a learner report.").trim();
      const rev = await applyCorrection(rec.questionId, rv.corrected, { summary, reportId: rec.id, keyChanged: rv.keyChanged, by: "system" });
      rv.appliedRev = rev;
      rv.decision = `fixed and verified: revision ${rev}`;
      await resolve(rec, "fixed", j.messageToLearner, { change: { summary, rev, keyChanged: rv.keyChanged } });
      await notify("fixed", rec);
      return "fixed";
    } catch (e) {
      return requeue(rec, e);
    }
  }

  async function requeue(rec, e) {
    const code = e.code || "error";
    rec.lastError = `${code}: ${String(e.message || e).slice(0, 300)}`;
    rec.leaseUntil = 0;
    if (e.pauseUntilTomorrow) {
      rec.status = "queued";
      rec.attempts = Math.max(0, rec.attempts - 1);
      rec.notBefore = nextUtcMidnight(now());
      hist(rec, "system", "waiting", rec.lastError);
      await store.saveReport(rec);
      await notify("needs-owner", rec, "Claude API spend cap reached; reviews paused until tomorrow");
      return "paused";
    }
    const retryable = e.retryable ?? true; // unexpected errors (storage, network) are worth another try
    if (retryable && rec.attempts < config.maxAttempts) {
      rec.status = "queued";
      rec.notBefore = now() + 60_000 * 2 ** (rec.attempts - 1);
      hist(rec, "system", "retry-scheduled", rec.lastError);
      await store.saveReport(rec);
      return "retry";
    }
    await needsOwner(rec, `automatic review failed: ${rec.lastError}`);
    return "needs-owner";
  }

  function correctionErrors(corrected, original) {
    const errors = questionErrors(corrected, "correction");
    const ex = corrected.explanation || {};
    if (!Array.isArray(ex.highYield)) errors.push("correction: explanation.highYield is required");
    if (original.explanation && original.explanation.mnemonic && !ex.mnemonic) errors.push("correction: the original memory aid (explanation.mnemonic) was dropped");
    if (JSON.stringify(corrected) === JSON.stringify({ ...original, status: "draft-ai" })) errors.push("correction: no change from the current version");
    return errors;
  }

  /** Work through the queue, oldest first, until the time budget is used. */
  async function processPending({ budgetMs = config.processBudgetMs, only } = {}) {
    const start = now();
    const ids = only ? [only] : await store.queueIds();
    const results = {};
    const run = async (id) => {
      try {
        results[id] = await processReport(id);
      } catch (e) {
        log("processReport failed", id, String(e && e.stack || e));
        results[id] = "error";
      }
    };
    for (const id of ids) {
      if (now() - start > budgetMs) break;
      await run(id);
    }
    // After a report on a question is finished, go straight on to the next report waiting on that question.
    if (only) {
      for (let i = 0; i < 5 && ["upheld", "fixed", "needs-owner"].includes(results[ids[ids.length - 1]]); i++) {
        const rec = await store.getReport(ids[ids.length - 1]);
        const next = await nextPendingOn(rec.questionId);
        if (!next || results[next] || now() - start > budgetMs) break;
        ids.push(next);
        await run(next);
      }
    }
    return results;
  }

  async function nextPendingOn(qid) {
    const st = await store.getQState(qid);
    const recs = [];
    for (const id of st.open) {
      const r = await store.getReport(id);
      if (r && r.status === "queued" && !(r.notBefore > now())) recs.push(r);
    }
    recs.sort((a, b) => a.createdAt - b.createdAt);
    return recs.length ? recs[0].id : null;
  }

  // ---------- admin ----------

  const FILTERS = {
    open: (m) => ["queued", "reviewing", "needs-owner"].includes(m.s),
    "needs-owner": (m) => m.s === "needs-owner",
    fixed: (m) => m.s === "resolved" && m.o === "fixed",
    upheld: (m) => m.s === "resolved" && m.o === "upheld",
    reverted: (m) => m.s === "resolved" && m.o === "reverted",
    released: (m) => m.s === "resolved" && m.o === "released",
    all: () => true,
  };

  async function listReports({ status = "open", limit = 25, cursor } = {}) {
    const f = FILTERS[status];
    if (!f) throw new HttpError(400, "bad-request", "status must be one of: " + Object.keys(FILTERS).join(", ") + ".");
    limit = Math.min(Math.max(Number.parseInt(limit, 10) || 25, 1), 100);
    let pos = { c: undefined, skip: 0 };
    if (cursor) {
      try { pos = JSON.parse(atob(String(cursor))); } catch { throw new HttpError(400, "bad-request", "cursor is not valid."); }
    }
    const ids = [];
    let next = null;
    for (;;) {
      const page = await store.listIndex({ cursor: pos.c });
      const keys = page.keys;
      let i = pos.skip;
      for (; i < keys.length && ids.length < limit; i++) if (f(keys[i].metadata || {})) ids.push(keys[i].name.split(":")[2]);
      if (ids.length >= limit) {
        if (i < keys.length) next = { c: pos.c, skip: i };
        else if (!page.list_complete) next = { c: page.cursor, skip: 0 };
        break;
      }
      if (page.list_complete) break;
      pos = { c: page.cursor, skip: 0 };
    }
    const items = [];
    for (const id of ids) {
      const r = await store.getReport(id);
      if (!r) continue;
      items.push({
        id: r.id, questionId: r.questionId, kind: r.kind, status: r.status, outcome: r.outcome,
        verdict: r.review?.judge?.result?.verdict || (r.review?.judge?.refusal ? "refusal" : null),
        decision: r.review?.decision || null,
        message: r.message ? r.message.slice(0, 160) : "",
        createdAt: r.createdAt, updatedAt: r.updatedAt,
      });
    }
    return { items, cursor: next ? btoa(JSON.stringify(next)) : null };
  }

  function adminView(rec) {
    const { tokenHash, ipHash, installHash, ...rest } = rec;
    return { ...rest, reporter: installHash ? installHash.slice(0, 10) : null };
  }

  async function getReport(id) {
    const rec = REPORT_ID_RE.test(id) ? await store.getReport(id) : null;
    if (!rec) throw new HttpError(404, "not-found", "No report with this id.");
    let published = null, current = null;
    try { published = (await bank.get(rec.questionId))?.question || null; current = await currentVersion(rec.questionId); } catch { /* site unreachable */ }
    const ovr = await store.getOverride(rec.questionId);
    const st = await store.getQState(rec.questionId);
    return {
      report: adminView(rec),
      question: {
        published,
        current: current ? { rev: current.rev, source: current.source, question: current.question } : null,
        before: rec.review?.original || null,
        after: rec.review?.corrected || null,
        override: ovr ? { rev: ovr.rev, active: ovr.active, folded: !!ovr.folded, summary: ovr.summary, versions: ovr.versions.map((v) => ({ rev: v.rev, at: v.at, source: v.source, by: v.by, reportId: v.reportId, summary: v.summary })) } : null,
        setAside: st.holding.length > 0 || !!st.keepAside,
        keepAside: !!st.keepAside,
        openReports: st.open,
      },
    };
  }

  async function adminAction(id, body) {
    const rec = REPORT_ID_RE.test(id) ? await store.getReport(id) : null;
    if (!rec) throw new HttpError(404, "not-found", "No report with this id.");
    const action = body && body.action;
    if (!ACTIONS.includes(action)) throw new HttpError(400, "bad-request", "action must be one of: " + ACTIONS.join(", ") + ".");
    if (body.message !== undefined && body.message !== null && typeof body.message !== "string") throw new HttpError(400, "bad-request", "message must be text.");
    const msg = typeof body.message === "string" ? body.message.trim() : "";
    if (msg.length > MAX_OWNER_MESSAGE) throw new HttpError(400, "bad-request", `message is longer than ${MAX_OWNER_MESSAGE} characters.`);
    const bad = (m) => { throw new HttpError(400, "bad-request", m); };
    const rv = rec.review || {};
    const unresolved = rec.status !== "resolved";
    let processNow = false;

    switch (action) {
      case "approve": {
        if (unresolved && rv.corrected && !rv.appliedRev) {
          const cur = await currentVersion(rec.questionId);
          if (cur.rev !== rv.baseRev) bad("The question has changed since this correction was proposed. Re-run the review instead.");
          const errors = correctionErrors(rv.corrected, cur.question);
          if (errors.length) throw new HttpError(400, "bad-request", "The proposed correction fails the question validator, so it cannot be applied.", { errors });
          const j = rv.judge?.result || {};
          const summary = (j.changeSummary || "The question was corrected after a learner report.").trim();
          const keyChanged = rv.corrected.answer !== cur.question.answer || answerText(rv.corrected) !== answerText(cur.question);
          const rev = await applyCorrection(rec.questionId, rv.corrected, { summary, reportId: rec.id, keyChanged, by: "owner" });
          rv.appliedRev = rev;
          rv.decision = `correction approved by the owner: revision ${rev}`;
          await clearKeepAside(rec.questionId);
          await resolve(rec, "fixed", msg || j.messageToLearner || MSG.upheldByOwner, { change: { summary, rev, keyChanged }, by: "owner", note: "approved the proposed correction" });
        } else if (!unresolved) {
          rec.ownerApproved = now();
          if (msg) rec.learnerMessage = msg;
          hist(rec, "owner", "approve", msg || "confirmed the automatic decision");
          await store.saveReport(rec);
        } else {
          const j = rv.judge?.result;
          await clearKeepAside(rec.questionId);
          await resolve(rec, "upheld", msg || (j && j.verdict === "sound" ? j.messageToLearner : MSG.upheldByOwner), { by: "owner", note: "confirmed the question stands" });
        }
        break;
      }
      case "revert": {
        if (!(rec.status === "resolved" && rec.outcome === "fixed" && rv.appliedRev)) bad("Only a report whose correction was applied can be reverted.");
        const ovr = await store.getOverride(rec.questionId);
        if (!ovr || !ovr.active || ovr.rev !== rv.appliedRev) {
          bad(ovr && ovr.folded ? "This correction has been folded into the repository; change the question file instead." : "A later change to this question exists. Revert that one first.");
        }
        const fix = [...ovr.versions].reverse().find((v) => v.source === "fix" && v.rev === rv.appliedRev);
        const prev = fix.previous;
        const rev = ovr.rev + 1;
        ovr.versions.push({ rev, at: now(), source: "revert", by: "owner", reportId: rec.id, revertOf: rv.appliedRev, summary: "Reverted to the previous version", question: prev.question });
        if (prev.source === "site") Object.assign(ovr, { rev, at: now(), active: false, question: null, summary: null, reportId: rec.id });
        else Object.assign(ovr, { rev, at: now(), active: true, question: prev.question, summary: prev.summary || "Corrected after a learner report", reportId: rec.id });
        await store.putOverride(rec.questionId, ovr);
        rv.revertedRev = rev;
        rec.status = "resolved";
        rec.outcome = "reverted";
        rec.learnerMessage = msg || MSG.reverted;
        rec.change = null;
        hist(rec, "owner", "revert", `restored revision ${prev.rev} as revision ${rev}${msg ? "; message: " + msg : ""}`);
        await store.saveReport(rec);
        await refreshPool([rec.questionId]);
        break;
      }
      case "release": {
        if (rec.status === "resolved" && rec.outcome === "fixed") bad("This report's correction is in force. Use revert to undo it.");
        await clearKeepAside(rec.questionId);
        if (rec.status === "resolved") {
          hist(rec, "owner", "release", msg || null);
          if (msg) rec.learnerMessage = msg;
          await store.saveReport(rec);
          await refreshPool([rec.questionId]);
        } else {
          await resolve(rec, "released", msg || MSG.released, { by: "owner", note: "returned the question unchanged" });
        }
        break;
      }
      case "keep-aside": {
        const st = await store.getQState(rec.questionId);
        st.keepAside = true;
        await store.putQState(rec.questionId, st);
        if (unresolved) {
          rec.status = "needs-owner";
          rec.learnerMessage = msg || rec.learnerMessage || MSG.needsOwner;
          rec.leaseUntil = 0;
        } else if (msg) rec.learnerMessage = msg;
        hist(rec, "owner", "keep-aside", msg || null);
        await store.saveReport(rec);
        await refreshPool([rec.questionId]);
        break;
      }
      case "rerun": {
        if (rec.status === "reviewing" && rec.leaseUntil > now()) bad("This report is being reviewed right now.");
        if (rec.status === "resolved" && rec.outcome === "fixed") bad("This report's correction is in force. Revert it first, or file a new report.");
        rec.previousReviews = [...(rec.previousReviews || []), rec.review].filter(Boolean).slice(-5);
        rec.review = null;
        rec.status = "queued";
        rec.outcome = null;
        rec.learnerMessage = null;
        rec.change = null;
        rec.attempts = 0;
        rec.notBefore = 0;
        rec.leaseUntil = 0;
        rec.lastError = null;
        rec.ownerRerun = true;
        hist(rec, "owner", "rerun", msg || null);
        await holdQuestion(rec);
        await store.saveReport(rec);
        await refreshPool([rec.questionId]);
        processNow = true;
        break;
      }
      case "reply": {
        if (!msg) bad("reply needs a message.");
        rec.learnerMessage = msg;
        hist(rec, "owner", "reply", msg);
        await store.saveReport(rec);
        break;
      }
    }
    const view = await getReport(rec.id);
    return { ...view, processNow };
  }

  async function clearKeepAside(qid) {
    const st = await store.getQState(qid);
    if (st.keepAside) { st.keepAside = false; await store.putQState(qid, st); }
  }

  async function listOverrides() {
    const out = {};
    for (const k of await store.listAll("ovr:")) {
      const o = await store.getOverride(k.name.slice(4));
      if (o && o.active) out[o.questionId] = { rev: o.rev, at: o.at, summary: o.summary, reportId: o.reportId, keyChanged: !!o.keyChanged, question: o.question };
    }
    return { exportedAt: now(), siteOrigin: config.siteOrigin, count: Object.keys(out).length, overrides: out };
  }

  async function markFolded(qid, body = {}) {
    if (!ID_RE.test(qid)) throw new HttpError(404, "not-found", "No correction for this question.");
    const o = await store.getOverride(qid);
    if (!o || !o.active) throw new HttpError(404, "not-found", "No correction in force for this question.");
    if (body && body.rev !== undefined && body.rev !== o.rev) throw new HttpError(400, "bad-request", `The correction in force is revision ${o.rev}, not ${body.rev}.`);
    o.versions.push({ rev: o.rev, at: now(), source: "folded", by: "owner", summary: "Folded into the repository question files" });
    Object.assign(o, { active: false, folded: true, foldedRev: o.rev, foldedAt: now() });
    await store.putOverride(qid, o);
    await refreshPool([qid]);
    return { questionId: qid, rev: o.rev, folded: true };
  }

  return {
    store, bank, acceptReport, statusLookup, getPool, processReport, processPending, reconcilePool,
    listReports, getReport, adminAction, listOverrides, markFolded, currentVersion,
    _clone: clone,
  };
}
