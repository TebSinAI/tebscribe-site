# Deploying tebscribe.com

Static site on GitHub Pages (repo root = site root). The landing-train orchestrator publishes; builders never deploy.

## Checks before landing

    node --check tb-consent.js && node --check tb-beacon.js
    node tests/check-consent.mjs
    node tests/check-jsonld.mjs
    node tests/check-publish-safety.mjs
    node tests/check-referrer.mjs
    node tests/check-seo.mjs
    node tests/check-qbank.mjs
    node tests/check-exam-prep.mjs && node tests/exam-prep.test.mjs

`check-seo.mjs` fails if an indexable page lacks a self canonical, a unique title (<= 65 chars) or description (<= 160), `tb-beacon.js`, or a sitemap entry; if a noindex page is in `sitemap.xml`; if an outbound link to tebiq.com / tebchart.com / tebdictate.com has no UTMs; or if the homepage JSON-LD, the globe mount, `robots.txt` or the claims rules regress.

`check-qbank.mjs` validates every question file under `IMG/practice/data/` against `docs/usmle-practice/AUTHORING.md`,
checks `manifest.json` lists exactly the files on disk, and runs the data-layer tests (`tests/qbank-store.test.mjs`).
After changing any file under `IMG/practice/`, bump the `?v=` query in `IMG/practice/index.html` and the shell cache name
in `IMG/practice/sw.js` so returning visitors get the new files.
The exam pages (`IMG/practice/step-1/`, `step-2-ck/`, `step-3/`) load `practice.css`, `exam-page.css` and `js/exam-page.js` with the same
`?v=`: bump it there too. Their block counts and times are static text that `tests/qbank-store.test.mjs` compares with
`data/manifest.json` (`exam`), so change both together.

After adding, renaming or editing a page, regenerate the sitemap (lastmod = git commit date, or today for uncommitted files) and commit it:

    node tests/gen-sitemap.mjs --write

## After deploy

Ping IndexNow so Bing / ChatGPT search re-crawl. The key file is served at
`https://tebscribe.com/95ec06effaa430ffd3984f7f087bfe3b.txt` (confirm it returns the key first).

    Key: 95ec06effaa430ffd3984f7f087bfe3b
    curl "https://api.indexnow.org/indexnow?url=https://tebscribe.com/&key=95ec06effaa430ffd3984f7f087bfe3b"

A 200 or 202 response means accepted. Also fetch `https://tebscribe.com/llms.txt` to confirm it is live (404 = not published yet).

### IndexNow for every page (one POST)

The GET above only submits `/`. After a deploy that changes several pages, submit every sitemap URL in one request
(Bing, and through it ChatGPT search and other IndexNow partners, re-crawl them). The key file must return the key first.

    curl -s https://tebscribe.com/95ec06effaa430ffd3984f7f087bfe3b.txt   # must print the key
    node -e '
      const xml = require("fs").readFileSync("sitemap.xml", "utf8");
      const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
      console.log(JSON.stringify({ host: "tebscribe.com", key: "95ec06effaa430ffd3984f7f087bfe3b",
        keyLocation: "https://tebscribe.com/95ec06effaa430ffd3984f7f087bfe3b.txt", urlList }));
    ' > "$TMPDIR/indexnow.json"
    curl -s -o /dev/null -w "%{http_code}\n" -X POST "https://api.indexnow.org/IndexNow" \
      -H "Content-Type: application/json; charset=utf-8" --data @"$TMPDIR/indexnow.json"

200 or 202 means accepted (up to 10,000 URLs per POST; we send 17). 422 usually means the key file is not reachable yet.
Google does not take IndexNow: use the sitemap in Search Console. Submit `https://tebscribe.com/sitemap.xml` there and in
Bing Webmaster Tools once, then they re-read it on their own.

## Question review service (USMLE practice)

The "report a question" feature in `/IMG/practice/` talks to a separate Cloudflare Worker in `_workers/qbank-review/`.
The leading underscore keeps it off GitHub Pages: Jekyll skips `_` folders, so do not add a `.nojekyll` file.
It is deployed with `wrangler`, not by the Pages publish. The steps are in `_workers/qbank-review/README.md`:
create the KV namespace, set the `ANTHROPIC_API_KEY` and `ADMIN_TOKEN` secrets, `npx wrangler deploy`, then put
the worker URL in `IMG/practice/data/config.json` (`reviewApi`). An empty `reviewApi` keeps the feature off.
Its tests run with `cd _workers/qbank-review && npm test`. Its API contract is `docs/usmle-practice/review-api.md`.
To fold corrections from the service into the question files, run
`node _workers/qbank-review/tools/apply-overrides.mjs <overrides.json>`. Then bump the `?v=` keys as above.
