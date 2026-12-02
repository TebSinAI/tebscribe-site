// Test doubles: in-memory KV, fake clock, scripted Claude client, fake public site. No network.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createService } from "../src/service.js";
import { readConfig } from "../src/config.js";
import { handle } from "../src/api.js";
import { toModelShape } from "../src/shape.js";
import { _resetBankMemo } from "../src/bank.js";

export const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
export const DATA = join(REPO, "IMG", "practice", "data");
export const SITE = "https://site.test";
export const ADMIN = "test-admin-token-0123456789abcdef";
export const ORIGIN = "https://tebscribe.com";

export function loadFile(name) {
  return JSON.parse(readFileSync(join(DATA, name), "utf8"));
}

export function memoryKV(clock) {
  const m = new Map(); // key -> { value, metadata, exp }
  const live = (k) => {
    const e = m.get(k);
    if (!e) return null;
    if (e.exp && clock && clock.now() >= e.exp) { m.delete(k); return null; }
    return e;
  };
  return {
    _map: m,
    async get(k) { const e = live(k); return e ? e.value : null; },
    async put(k, v, opts = {}) {
      m.set(k, { value: String(v), metadata: opts.metadata ?? null, exp: opts.expirationTtl && clock ? clock.now() + opts.expirationTtl * 1000 : 0 });
    },
    async delete(k) { m.delete(k); },
    async list({ prefix = "", cursor, limit = 1000 } = {}) {
      const keys = [...m.keys()].filter((k) => k.startsWith(prefix) && live(k)).sort();
      const start = cursor ? Number(cursor) : 0;
      const page = keys.slice(start, start + limit);
      const done = start + limit >= keys.length;
      return { keys: page.map((name) => ({ name, metadata: m.get(name).metadata })), list_complete: done, cursor: done ? undefined : String(start + limit) };
    },
  };
}

export function fakeClock(start = Date.UTC(2026, 11, 2, 10, 0, 0)) {
  let t = start;
  return { now: () => t, advance: (ms) => { t += ms; }, set: (v) => { t = v; } };
}

/** Scripted Claude: push results per purpose; each call shifts one. A function entry is called with the request. */
export function fakeClaude() {
  const queues = { judge: [], solve: [], check: [] };
  const calls = [];
  return {
    calls, queues,
    script(purpose, ...results) { queues[purpose].push(...results); return this; },
    async structured(req) {
      calls.push(req);
      const q = queues[req.purpose];
      if (!q.length) throw Object.assign(new Error(`fake Claude: no scripted result for ${req.purpose}`), { code: "unscripted", retryable: true });
      let r = q.shift();
      if (typeof r === "function") r = await r(req);
      if (r instanceof Error) throw r;
      return r;
    },
  };
}

export const ok = (data) => ({ ok: true, data, meta: { model: "claude-sonnet-5-5", stopReason: "end_turn", usage: { input: 3000, output: 1500 } } });
export const refusal = (category = "general_harms") => ({ ok: false, kind: "refusal", category, meta: { model: "claude-sonnet-5-5", stopReason: "refusal" } });

/** A small published bank served by a fake fetch, plus a webhook sink. */
export function fakeSite(files = { "step2ck-medicine.json": loadFile("step2ck-medicine.json").slice(0, 6) }) {
  const webhooks = [];
  let siteFetches = 0;
  const manifest = { version: 1, files: Object.entries(files).map(([file, arr]) => ({ file, count: arr.length })) };
  const fetch = async (url, init = {}) => {
    url = String(url);
    if (url.startsWith("https://hooks.test/")) { webhooks.push(JSON.parse(init.body)); return new Response("ok"); }
    if (url.startsWith(SITE + "/IMG/practice/data/")) {
      siteFetches++;
      const name = url.slice((SITE + "/IMG/practice/data/").length);
      if (name === "manifest.json") return Response.json(manifest);
      if (files[name]) return Response.json(files[name]);
      return new Response("not found", { status: 404 });
    }
    throw new Error("unexpected fetch " + url);
  };
  return { fetch, webhooks, files, get siteFetches() { return siteFetches; } };
}

export function setup(overrides = {}) {
  _resetBankMemo();
  const clock = fakeClock();
  const kv = memoryKV(clock);
  const site = fakeSite(overrides.files);
  const claude = fakeClaude();
  const config = readConfig({
    SITE_ORIGIN: SITE, ALLOWED_ORIGINS: ORIGIN, NOTIFY_WEBHOOK_URL: "https://hooks.test/x", PUBLIC_URL: "https://review.test",
    ...(overrides.env || {}),
  });
  const service = createService({ kv, fetch: site.fetch, now: clock.now, claude, config });
  const pending = [];
  const call = async (method, path, { body, token, origin = ORIGIN, ip = "203.0.113.5", headers = {} } = {}) => {
    const h = { ...headers };
    if (origin) h.origin = origin;
    if (body !== undefined) h["content-type"] = "application/json";
    if (token) h.authorization = "Bearer " + token;
    const req = new Request("https://review.test" + path, { method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
    const res = await handle(req, { service, config, adminToken: overrides.adminToken ?? ADMIN, waitUntil: (p) => pending.push(p), clientIp: ip });
    let data = null;
    const text = await res.text();
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, headers: res.headers, data };
  };
  const drain = async () => { while (pending.length) await pending.shift(); };
  return { clock, kv, site, claude, config, service, call, drain, pending };
}

let installN = 0;
export const newInstall = () => `install_${String(++installN).padStart(12, "0")}`;

export function report(qid, extra = {}) {
  return { questionId: qid, kind: "wrong-key", proposedAnswer: "E", selected: "E", message: "I think nitroprusside is right.", installId: newInstall(), appVersion: "3", ...extra };
}

/** A valid correction of q (model shape): fixes wording in the stem and pearl, same key. */
export function correctionOf(q, { keySwap = false, mutate } = {}) {
  const c = JSON.parse(JSON.stringify(q));
  c.stem = c.stem.replace(/\.$/, "") + ". (Corrected wording.)";
  c.explanation.pearl = c.explanation.pearl + " Corrected after review.";
  c.status = "draft-ai";
  if (keySwap) {
    // Move the keyed answer's text to another letter and swap the explanations to match.
    const k = c.answer;
    const other = c.choices.find((x) => x.id !== k).id;
    const ki = c.choices.findIndex((x) => x.id === k), oi = c.choices.findIndex((x) => x.id === other);
    const t = c.choices[ki].text; c.choices[ki].text = c.choices[oi].text; c.choices[oi].text = t;
    c.explanation.distractors[k] = c.explanation.distractors[other];
    delete c.explanation.distractors[other];
    c.answer = other;
  }
  if (mutate) mutate(c);
  return toModelShape(c);
}

export function judgeFlawed(q, opts = {}) {
  const cq = correctionOf(q, opts);
  return ok({
    verdict: "flawed", reasoning: "The stem wording was misleading.", issues: [{ type: "unclear", detail: "Ambiguous wording." }],
    correctedQuestion: cq, changeSummary: "Clarified the wording of the stem.", keyChanged: !!opts.keySwap,
    messageToLearner: "Thank you. You were right that the wording was unclear. We have corrected the question.",
  });
}
export const judgeSound = () => ok({ verdict: "sound", reasoning: "Beta blockade first.", issues: [], messageToLearner: "Thank you for your report. The keyed answer is correct because a beta blocker comes first." });
export const judgeUncertain = () => ok({ verdict: "uncertain", reasoning: "Guidelines differ.", issues: [], messageToLearner: "A physician will review." });
export const solve = (answer) => ok({ answer, confidence: "high", justification: "Classic presentation." });
export const checkOk = () => ok({ keyCorrect: true, singleBestAnswer: true, materialFlaw: false, flaws: [], assessment: "Sound item." });
export const checkFlaw = () => ok({ keyCorrect: true, singleBestAnswer: false, materialFlaw: true, flaws: ["Two defensible answers."], assessment: "Not sound." });
