// Small platform-neutral helpers (Web Crypto, encoding, time). Works in Cloudflare Workers and Node 20+.

const enc = new TextEncoder();

export function randomHex(bytes) {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function randomToken(bytes = 16) {
  // 128-bit by default, base64url without padding
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(text) {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(String(text)));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Constant-time comparison of two strings: both are hashed first so length differences leak nothing. */
export async function safeEqual(a, b) {
  const [x, y] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(String(a ?? ""))),
    crypto.subtle.digest("SHA-256", enc.encode(String(b ?? ""))),
  ]);
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}

export const DAY_MS = 86_400_000;
export const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);
export const nextUtcMidnight = (ms) => (Math.floor(ms / DAY_MS) + 1) * DAY_MS;

/** Inverted, zero-padded timestamp so KV's lexicographic listing returns newest first. */
export const invTs = (ms) => String(9_999_999_999_999 - ms).padStart(13, "0");
export const padTs = (ms) => String(ms).padStart(13, "0");

export function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

export function intVar(v, dflt) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : dflt;
}
