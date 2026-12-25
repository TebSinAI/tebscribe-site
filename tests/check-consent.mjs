// Every public HTML page: no static gtag tag, exactly one tb-consent.js include, one consent-open link.
// Usage: node tests/check-consent.mjs [site-root]
// The site root defaults to the repo root (the folder above this file), whatever the current
// working directory is, so the check can never silently pass by scanning an empty folder.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");
const SKIP = new Set([".git", "_research", "node_modules", "tests", ".dispatch", "assets"]);
function walk(d, out = []) {
  for (const n of readdirSync(d)) {
    if (SKIP.has(n)) continue;
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (n.endsWith(".html")) out.push(p);
  }
  return out;
}
const count = (s, re) => (s.match(re) || []).length;
let bad = 0;
const files = walk(ROOT);
for (const f of files) {
  const s = readFileSync(f, "utf8");
  const gtag = count(s, /<script[^>]*src=["'][^"']*googletagmanager\.com\/gtag\/js/g);
  const inc = count(s, /<script[^>]*src=["']\/tb-consent\.js(\?v=\d+)?["']/g);
  const link = count(s, /data-tb-consent-open/g);
  // tb-track.js (site-wide click / scroll / form events): once on every page, before tb-consent.js, except the
  // practice app, which has its own allowlisted events (IMG/practice/js/analytics.js).
  const isApp = ["IMG/practice/index.html", "surgery/index.html", "mcat/index.html", "pance/index.html", "panre/index.html", "aanp-fnp/index.html", "ancc-fnp/index.html", "im-ite/index.html", "abim/index.html", "nclex-rn/index.html", "nclex-pn/index.html", "cen/index.html", "cmsrn/index.html"].includes(relative(ROOT, f).split("\\").join("/"));
  const trk = count(s, /<script[^>]*src=["']\/tb-track\.js(\?v=\d+)?["']/g);
  const order = s.indexOf("/tb-track.js") < s.indexOf("/tb-consent.js");
  if (trk !== (isApp ? 0 : 1) || (!isApp && !order)) {
    bad++;
    console.error(`FAIL ${relative(ROOT, f)}: tb-track include=${trk} (want ${isApp ? 0 : 1}${isApp ? "" : ", before tb-consent.js"})`);
  }
  if (gtag !== 0 || inc !== 1 || link !== 1) {
    bad++;
    console.error(`FAIL ${relative(ROOT, f)}: static gtag=${gtag} (want 0), tb-consent include=${inc} (want 1), open link=${link} (want 1)`);
  }
}
if (files.length === 0) {
  bad++;
  console.error(`FAIL: no HTML pages found under ${ROOT} (wrong site root?)`);
}
console.log(`${files.length} pages checked, ${bad} failing`);
process.exit(bad ? 1 : 0);
