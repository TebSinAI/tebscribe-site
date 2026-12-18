#!/usr/bin/env python3
"""SEO audit for the static site. Usage: python3 scripts/seo_audit.py [site-root]  (stdlib only; exit 1 on any failure).

Checks every HTML page: internal links resolve, JSON-LD parses. Every indexable (no noindex) page: one H1, unique <title> <= 60,
unique meta description <= 155, absolute canonical, viewport, html lang, Open Graph + Twitter tags, alt on every <img>.
Site level: robots.txt has Sitemap + the AI/search bot groups, sitemap URLs map to existing indexable pages and
every indexable page is listed.
"""
import json, os, re, sys
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote

ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), ".."))
ORIGIN = "https://tebscribe.com"
SKIP_DIRS = {".git", ".trash", "node_modules", "tests", "scripts", "docs", "_research", "_workers", "assets"}
BOTS = ["Googlebot", "Bingbot", "OAI-SearchBot", "GPTBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "Claude-SearchBot",
        "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot-Extended"]
fails = []
def fail(msg): fails.append(msg)

class P(HTMLParser):
    def __init__(s):
        super().__init__(convert_charrefs=True)
        s.h1 = 0; s.title = None; s._in = None; s.meta = {}; s.links = []; s.hrefs = []; s.imgs = []; s.ld = []
        s.lang = None; s.canon = None; s._ld = False; s._buf = ""; s.viewport = False
    def handle_starttag(s, t, a):
        a = dict(a)
        if t == "html": s.lang = a.get("lang")
        elif t == "h1": s.h1 += 1
        elif t == "title": s._in = "title"; s.title = ""
        elif t == "meta":
            k = a.get("name") or a.get("property")
            if k: s.meta[k.lower()] = a.get("content", "")
            if a.get("name") == "viewport": s.viewport = True
        elif t == "link" and a.get("rel") == "canonical": s.canon = a.get("href")
        elif t == "a" and a.get("href"): s.hrefs.append(a["href"])
        elif t == "img": s.imgs.append(a)
        elif t == "script" and a.get("type") == "application/ld+json": s._ld = True; s._buf = ""
    def handle_endtag(s, t):
        if t == "title": s._in = None
        if t == "script" and s._ld: s.ld.append(s._buf); s._ld = False
    def handle_data(s, d):
        if s._in == "title": s.title += d
        if s._ld: s._buf += d

pages = {}
for d, dirs, files in os.walk(ROOT):
    dirs[:] = [x for x in dirs if x not in SKIP_DIRS and not x.startswith(".")]
    for f in files:
        if f.endswith(".html"):
            p = os.path.join(d, f); rel = os.path.relpath(p, ROOT)
            p_ = P(); src = open(p, encoding="utf-8").read(); p_.feed(src)
            pages[rel] = (p_, src)

def url_path(rel):
    r = "/" + rel
    return r[:-10] if r.endswith("/index.html") else r

def noindex(p): return "noindex" in p.meta.get("robots", "").lower()

def resolves(href, from_rel):
    u = urlsplit(href)
    if u.scheme in ("mailto", "tel", "javascript", "data", "sms", "itms-apps") or href.startswith("#") or not href.strip(): return True
    if u.scheme in ("http", "https"):
        if u.netloc.lower() not in ("tebscribe.com", "www.tebscribe.com"): return True
        path = u.path or "/"
    elif u.netloc: return True
    else:
        path = u.path
        if not path: return True
        if not path.startswith("/"): path = os.path.normpath(os.path.join("/" + os.path.dirname(from_rel), path))
    path = unquote(path)
    cand = os.path.join(ROOT, path.lstrip("/"))
    return os.path.isfile(cand) or os.path.isfile(os.path.join(cand, "index.html")) or os.path.isfile(cand + ".html")

titles, descs = {}, {}
for rel, (p, src) in sorted(pages.items()):
    for h in p.hrefs:
        if not resolves(h, rel): fail(f"{rel}: broken internal link {h}")
    for i, raw in enumerate(p.ld):
        try: json.loads(raw)
        except Exception as e: fail(f"{rel}: JSON-LD block {i} does not parse ({e})")
    if noindex(p): continue
    t = (p.title or "").strip(); d = p.meta.get("description", "").strip()
    if p.h1 != 1: fail(f"{rel}: {p.h1} H1 elements (want 1)")
    if not t: fail(f"{rel}: no <title>")
    elif len(t) > 60: fail(f"{rel}: title {len(t)} chars (max 60)")
    if t in titles: fail(f"{rel}: title duplicates {titles[t]}")
    titles.setdefault(t, rel)
    if not d: fail(f"{rel}: no meta description")
    elif len(d) > 155: fail(f"{rel}: description {len(d)} chars (max 155)")
    if d in descs: fail(f"{rel}: description duplicates {descs[d]}")
    descs.setdefault(d, rel)
    if not (p.canon and p.canon.startswith(ORIGIN)): fail(f"{rel}: canonical missing or not absolute ({p.canon})")
    elif p.canon.rstrip("/") != (ORIGIN + url_path(rel)).rstrip("/") and not rel.endswith("index.html"):
        fail(f"{rel}: canonical {p.canon} differs from its own URL")
    if not p.viewport: fail(f"{rel}: no viewport meta")
    if not p.lang: fail(f"{rel}: <html> has no lang")
    for k in ("og:title", "og:description", "og:url", "og:image", "og:type", "twitter:card"):
        if not p.meta.get(k): fail(f"{rel}: missing {k}")
    for im in p.imgs:
        if "alt" not in im: fail(f"{rel}: <img src={im.get('src')}> has no alt")

# robots.txt
rob = open(os.path.join(ROOT, "robots.txt")).read()
if not re.search(r"^Sitemap:\s*https://\S+", rob, re.M): fail("robots.txt: no absolute Sitemap line")
for b in BOTS:
    if not re.search(rf"^User-agent:\s*{re.escape(b)}\s*$", rob, re.M | re.I): fail(f"robots.txt: no group for {b}")

# sitemap
sm = open(os.path.join(ROOT, "sitemap.xml")).read()
locs = re.findall(r"<loc>([^<]+)</loc>", sm)
indexable = {ORIGIN + url_path(r) for r, (p, _) in pages.items() if not noindex(p)}
for l in locs:
    if not l.startswith(ORIGIN): fail(f"sitemap: {l} is not an absolute tebscribe.com URL")
    elif l not in indexable: fail(f"sitemap: {l} is not an indexable page in the repo")
for u in sorted(indexable - set(locs)): fail(f"sitemap: indexable page {u} not listed")
if not all(re.search(r"<lastmod>\d{4}-\d\d-\d\d</lastmod>", b) for b in re.findall(r"<url>.*?</url>", sm, re.S)): fail("sitemap: an entry has no lastmod")

n_idx = sum(1 for p, _ in pages.values() if not noindex(p))
print(f"{len(pages)} pages ({n_idx} indexable), {len(locs)} sitemap URLs, {len(fails)} failures")
for f in fails: print("FAIL", f)
sys.exit(1 if fails else 0)
