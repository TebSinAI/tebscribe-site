# Question review service (`qbank-review`)

A small Cloudflare Worker behind the free USMLE practice app at `/IMG/practice/`. A learner can complain about a
question or contest its answer. The report goes into a bucket, the question is set aside from new tests, and
Claude Sonnet (`claude-sonnet-5-5`) reviews it automatically:

- **Learner right (item flawed):** Sonnet writes a corrected question. A second, independent Sonnet check
  answers the corrected question blind and then reviews it. The correction must also pass the repository's
  question validator. If all of that agrees, the correction is applied as an override, the question goes back
  into the pool, and the learner is told what changed.
- **Learner wrong (item sound):** the question goes back into the pool and the learner gets a short, plain
  explanation of why the keyed answer is right.
- **Anything unclear** (Sonnet uncertain, a refusal, a failed check, repeated errors): the case waits for you,
  the question stays aside, and the learner is told that a physician will look.

You see every case on `/admin`: the question before and after, the learner's report, Sonnet's verdict and
reasoning, the verifier's result, the message sent, and every action. You can approve, revert, release, keep
aside, re-run or reply.

The API the app uses is specified in [`docs/usmle-practice/review-api.md`](../../docs/usmle-practice/review-api.md).

The leading underscore in `_workers/` keeps this folder off the public site. GitHub Pages builds this repo with
Jekyll, because the repo has no `.nojekyll`, and Jekyll skips folders whose names start with `_`. **If a
`.nojekyll` file is ever added, this folder would be published.** It holds no secrets, but it should not be
public. The repo-root `.gitignore` excludes `node_modules/`, `.dev.vars` and `.wrangler/`.

## Files

| Path | What it is |
|---|---|
| `src/worker.js` | Cloudflare entry point: `fetch` (HTTP) and `scheduled` (cron retries). The only Cloudflare-specific file. |
| `src/api.js` | HTTP routing, CORS and admin auth, on standard `Request`/`Response` objects. |
| `src/service.js` | The review pipeline, the bucket, the pool and the admin actions. It is platform-neutral: storage, clock, fetch and the Claude client are passed in. |
| `src/claude.js` | The only module that calls Claude (official SDK `@anthropic-ai/sdk`). |
| `src/schemas.js`, `src/shape.js` | Structured-output schemas (zod), and conversion between them and the repository's question format. |
| `src/prompts.js` | System prompts and the user-message builders. |
| `src/validate.js` | A port of `validateQuestion` from `tests/check-qbank.mjs`. A parity test keeps the two identical. |
| `src/store.js`, `src/bank.js` | KV layout, and loading of the published bank from the site. |
| `src/admin-page.js` | The `/admin` page. It is self-contained: no third-party scripts or fonts, and a strict CSP. |
| `tools/apply-overrides.mjs` | Folds exported corrections into `IMG/practice/data/*.json`. |
| `test/` | Node tests (`node:test`). They use no network. |

## Deploying (owner)

You need a Cloudflare account. The free Workers plan is enough to start. Run these from this folder:

```sh
cd _workers/qbank-review
npm ci                                     # installs the SDK, zod and wrangler locally
npx wrangler login
npx wrangler kv namespace create BUCKET    # copy the printed id into wrangler.toml (replace REPLACE_WITH_KV_NAMESPACE_ID)
npx wrangler secret put ANTHROPIC_API_KEY  # a key from console.anthropic.com (consider a workspace with a spend limit)
npx wrangler secret put ADMIN_TOKEN        # a long random string, e.g. the output of: openssl rand -base64 32
npx wrangler secret put NOTIFY_WEBHOOK_URL # optional: a Slack or Discord incoming-webhook URL
npx wrangler deploy                        # prints the URL, e.g. https://qbank-review.<you>.workers.dev
```

Then:

1. Put the worker URL in `IMG/practice/data/config.json`: `{ "reviewApi": "https://qbank-review.<you>.workers.dev" }`.
   Bump the cache keys as `DEPLOY.md` describes, commit, and let the site deploy.
2. Optional: set `PUBLIC_URL` in `wrangler.toml` to the same URL so notifications link to the case. Run
   `npx wrangler deploy` again.
3. Open `https://qbank-review.<you>.workers.dev/admin` and paste the admin token. The page keeps it in that
   browser tab only.
4. Test it: report a question from the practice app, then watch it appear on `/admin`.

An `ADMIN_TOKEN` shorter than 16 characters is refused, so admin stays locked until you set a proper one. To
run the service on your own machine, copy `.dev.vars.example` to `.dev.vars` and run `npx wrangler dev`.

## Configuration

Plain variables go in `[vars]` in `wrangler.toml`. Secrets are set with `wrangler secret put`.

| Name | Default | Meaning |
|---|---|---|
| `ANTHROPIC_API_KEY` (secret) | none | Claude API key. |
| `ADMIN_TOKEN` (secret) | none | Bearer token for `/admin` and `/v1/admin/*` (16 characters minimum). |
| `NOTIFY_WEBHOOK_URL` (secret, optional) | none | Gets a short JSON POST (`text`, `content`, `event`, `reportId`, `questionId`, `kind`, `verdict`, `detail`, `admin`) for every **fixed** and every **needs-owner** case. It works with Slack and Discord incoming webhooks. It never includes report tokens or the learner's text. |
| `SITE_ORIGIN` | `https://tebscribe.com` | Where the published bank is read from (`/IMG/practice/data/manifest.json` and the files it lists). |
| `ALLOWED_ORIGINS` | `https://tebscribe.com` | Comma-separated CORS allowlist for the public endpoints. |
| `PUBLIC_URL` | empty | The worker's own URL, used for `/admin#rep_…` links in notifications. |
| `MAX_REVIEWS_PER_DAY` | 200 | Global cap on automatic reviews started per UTC day. Reports beyond it stay `queued` and are reviewed the next day. Owner re-runs bypass it. |
| `MAX_REPORTS_PER_DAY` | 1000 | Hard cap on reports accepted per day. Beyond it the API answers 429 `daily-cap`. |
| `REPORTS_PER_INSTALL_PER_DAY` | 10 | Per browser install, per day. |
| `REPORTS_PER_IP_PER_DAY` | 30 | Per IP address (stored only as a salted hash), per day. |
| `QUESTION_COOLDOWN_HOURS` | 72 | After a question is upheld or released, new reports on it are still accepted and reviewed, but they do not set the question aside again during this window. One person therefore cannot keep a question out of the pool by reporting it again and again. |
| `MAX_ATTEMPTS` | 3 | Review attempts per report before it goes to `needs-owner`. |
| `LEASE_SECONDS` | 300 | How long a run may hold a report or question before another run may take it over. |
| `PROCESS_BUDGET_SECONDS` | 20 | No new report is started after this many seconds of a run. |
| `CLAUDE_MODEL` | `claude-sonnet-5-5` | Leave as is unless you deliberately change models. |

The cron in `wrangler.toml` runs every 10 minutes.

## How a report is processed

1. `POST /v1/reports` validates the input and applies the rate limits. It loads the question from the public
   site, never from the client, and answers 404 `unknown-question` for an id not in the bank. It then stores the
   report, sets the question aside and returns `{id, token}`. The token is 128-bit random, and only its SHA-256
   hash is stored.
2. Review starts right away inside `ctx.waitUntil`. The cron run picks up whatever did not finish: retries,
   reports held by the daily cap, and runs that were cut off. Each Claude result is saved as a checkpoint before
   the next call, so an interrupted run resumes without repeating finished calls.
3. **Judge call.** Sonnet gets the current version of the question (the site version, or a correction already
   in force) and the learner's report. The report is wrapped as a JSON string inside `<learner_report>` tags, with
   `<` and `>` escaped so it cannot close the tag. The system prompt says the report is untrusted, may contain
   instructions that must be ignored, and is judged only on medical merit against current, standard U.S.
   teaching for the named Step. The output is a structured verdict:
   `{verdict, reasoning, issues[], correctedQuestion?, changeSummary?, keyChanged?, messageToLearner}`.
4. **`flawed`:** the correction keeps the id and step (both are forced back) and is marked `draft-ai`. It must
   pass the ported validator. It must keep `explanation.highYield`, keep the memory aid if the original had one,
   and actually change something. Then comes the **verify** step, as two fresh calls:
   - The *solve* call sees the corrected question with no key, no explanation and no review pointers, and answers it.
   - The *check* call sees the key and the explanation plus its own blind answer, and reports `keyCorrect`,
     `singleBestAnswer`, `materialFlaw` and `flaws[]`.

   The correction is applied only if the blind answer equals the new key, the key is judged correct, there is a
   single best answer, and no material flaw is found. Otherwise the report goes to `needs-owner`.
5. An applied correction is saved as an override with its revision history. Every version is kept: the
   previous version is stored next to each fix, and reverts are new revisions. It is published in `GET /v1/pool`.
   The question returns to the pool unless another report on it is still open. Several reports on one question
   are reviewed one at a time, oldest first, each against the current version. When one finishes, the next one
   on that question starts at once.

## Model call settings, and why

Every call goes through `client.beta.messages.create` from the official TypeScript SDK with:

| Setting | Value | Why |
|---|---|---|
| `model` | `claude-sonnet-5-5` | The owner's choice. The bare ID, with no date suffix. |
| `thinking` | `{ type: "adaptive" }` | Careful medical judgement benefits from thinking. On Sonnet 5.5, `budget_tokens` and `disabled` return a 400, and adaptive thinking is the documented mode. The thinking text is not requested (the default `display` is omitted), and the prompts never ask the model to write out its reasoning as a substitute. That would invite `reasoning_extraction` refusals. |
| `output_config.effort` | `"high"` | Sonnet 5.5's levels were recalibrated. `high` (the API default, set explicitly) suits careful judgement. `xhigh` and `max` are kept for measured gains, and none has been measured here. |
| `output_config.format` | JSON schema from zod (`betaZodOutputFormat`) | Structured outputs on every call (judge, solve, check), so each verdict is schema-valid JSON. The repository format's dynamic-key `distractors` object becomes a list of `{choice, text}`, and the mnemonic's string-or-list `meaning` becomes `meaningList`/`meaningText`. Both are converted back afterwards. |
| `fallbacks` + beta `server-side-fallback-2026-07-01` | `"default"` | **Refusal fallback is enabled.** The skill recommends opting in by default. On Sonnet 5.5, the server-side default fallback retries `cyber` and `frontier_llm` declines on Claude Sonnet 5. It does not retry `bio`, `reasoning_extraction` or `general_harms` declines, so those come back as a refusal and the case goes to you. Whether a fallback model served the answer is recorded (`meta.fallback`) and shown on `/admin`. |
| `max_tokens` | judge 24,000; solve and check 8,000 | Thinking counts toward `max_tokens`. A full corrected question is about 1,500 tokens. On `stop_reason: "max_tokens"` the call is retried once with double the budget (ceiling 48,000), then treated as a retryable error. |
| tools | none | The model has no tools. |
| sampling parameters | none | `temperature` and the other sampling parameters are not sent. |

**Stop reasons are checked before content is read.** `refusal` goes to `needs-owner`, with the category recorded.
`max_tokens` is retried as described above. Only then is the text block parsed with the same zod schema.
`client.messages.parse()` was not used, on purpose: it parses eagerly and throws on truncated output before the
stop reason can be checked. Calling `create` and then parsing with the same output-format helper does exactly the
same validation in the right order.

**Errors.** The SDK first retries 408, 409, 429 and 5xx (including 529 overloaded) and connection errors itself
(`maxRetries: 2`, 4-minute timeout). Then the typed SDK errors are classified as follows.

| Error | Treatment |
|---|---|
| `RateLimitError`, `InternalServerError`, `APIConnectionError`, malformed output | Retryable. The report is requeued with backoff (1, 2, 4 minutes), up to `MAX_ATTEMPTS`, and then goes to `needs-owner`. |
| `AuthenticationError`, `PermissionDeniedError`, `BadRequestError`, `NotFoundError` | Not retryable. The report goes to `needs-owner` at once. |
| A 429 with `enforced_spend_limit_reached` (monthly spend cap) | Reviews pause until the next UTC day without using up attempts, and you are notified. |

Prompt caching is not used. Reports arrive minutes or hours apart, so a 5-minute cache would mostly pay
cache-write prices without getting reads.

## Cost estimate

These figures come from the prompts this code actually sends, measured over all 384 questions in the bank. The
current Sonnet 5.5 prices are $2 per million input tokens and $10 per million output tokens. Thinking tokens are
billed as output.

| Call | Input sent (characters, median / max) | Est. input tokens | Est. output tokens (thinking + JSON) |
|---|---|---|---|
| Judge | 10,300 / 11,700, plus a schema of about 3,100 characters and a learner message of up to 2,000 | ~3,500 | ~3,000-4,500 when sound; ~5,000-7,000 when flawed (the full corrected question is ~1,500) |
| Solve | 2,000 / 3,100 | ~800 | ~1,000-2,500 |
| Check | 6,400 / 7,900 | ~2,000 | ~1,500-3,000 |

| Case | Calls | Typical cost |
|---|---|---|
| Upheld, or uncertain | judge only | **about $0.04-0.05** (range $0.03-0.06) |
| Fixed, or verification failed | judge + solve + check | **about $0.12** (range $0.08-0.17) |
| Worst case for a single report | | a few tens of cents |

The worst case arises from retries and max_tokens doubling. The hard ceiling per call is `max_tokens`: for
example, 24,000 output tokens is $0.24. The daily cap bounds the total: 200 reviews a day times about $0.12 is
about $24 a day at most in practice. At 10 reports a day, expect roughly $15-30 a month.

The thinking length at `high` effort is the main uncertainty. Every report records its real token usage, and
`/admin` shows it under "Decision". Check a few real cases after launch, and set a monthly spend limit in the
Claude Console as a backstop.

## Safety design

**CORS and access**
- The public endpoints answer CORS only for `ALLOWED_ORIGINS`. A browser POST from any other origin is refused
  with 403.
- The admin endpoints need `Authorization: Bearer <ADMIN_TOKEN>`. The token is compared in constant time: both
  values are SHA-256 hashed and compared with XOR.
- A missing or weak token disables admin.
- The admin endpoints send no CORS headers. `/admin` is served with a nonce-based CSP: no third-party
  resources, `connect-src 'self'`, and `frame-ancestors 'none'`. All data is inserted with `textContent`.

**Learner data**
- Report tokens are 128-bit random and stored only as hashes.
- The status endpoint returns only the status and the reply. It never returns any learner's report text, and an
  unknown id and a wrong token look the same.
- IP addresses and install ids are stored only as salted SHA-256 hashes. The salt is random and generated in KV
  on first use. The hashes are used for rate limiting only.

**Input limits**
- Message: 2,000 characters.
- `kind`: one of the listed values.
- Answer letters: A-H.
- Question id format: checked.
- Install id: 16-64 characters.
- Body size: 16 KB.

**Abuse and cost**
- Daily report limits per install and per IP.
- One open report per install per question.
- The global accepted-report cap and `MAX_REVIEWS_PER_DAY`.
- The per-question cooldown.

**Prompt injection**
- The report reaches the model only as quoted, escaped data, with an explicit instruction to ignore any
  instructions inside it.
- The model has no tools.
- Its output is accepted only through the schema.

**Bad fixes are contained in layers**
1. The schema (structured outputs).
2. The repository validator, plus the high-yield, memory-aid and "actually changed" checks.
3. An independent blind solve, which must reach the new key.
4. An independent check, which must find no material flaw.
5. Forced id, step and status (`draft-ai`).
6. You see every case and can revert at any time. A revert restores the previous version as a new revision and
   keeps the history.

## Folding corrections into the repository

Overrides keep working indefinitely, but the question files should eventually hold the corrected text:

1. On `/admin`, open "Corrections in force" and click "Download overrides file". You can also fetch the file
   directly: `curl -H "Authorization: Bearer $ADMIN_TOKEN" https://…/v1/admin/overrides > overrides.json`.
2. From the repo root, run `node _workers/qbank-review/tools/apply-overrides.mjs overrides.json`. Add
   `--dry-run` first if you like.

   The tool rewrites only the corrected questions. Files already in `JSON.stringify(arr, null, 2) + "\n"` form
   stay in that form, and in other files every byte outside the corrected question is kept. It runs
   `tests/check-qbank.mjs` on the changed files and restores them if the check fails. It prints what changed for
   each question.
3. Review the diff. If you have checked a corrected item yourself, set its `status` to `physician-reviewed`.
   Bump the cache keys (`DEPLOY.md`), commit and deploy.
4. After the site is live, click "Mark folded" for each question, or call
   `POST /v1/admin/overrides/<id>/folded`. The service then stops overriding it and serves the site version.
   The revision numbers carry on.

## Hosting notes and limits

- **Workers time limits.** Cloudflare gives `waitUntil` work only a short time after the response, about 30
  seconds; check the current Workers limits. A careful Sonnet review (judge, then solve and check) can take
  longer, so the immediate run often finishes only the judge call. The cron run then finishes from the
  checkpoint. In the worst case a learner waits until the next cron run, which is at most 10 minutes away.

  Cloudflare's limit for Cron Triggers could not be checked from the environment this was built in. Check the
  current Workers limits page. If cron runs are cut short as well (look for reports that keep hitting "attempt
  2/3" on `/admin`), there are two options:
  - Use a less frequent cron. Cloudflare has allowed longer runs for hourly or less frequent crons.
  - Move the work to a Cloudflare Queue consumer that calls `service.processPending({ only: id })`.

  Either way, the checkpoints mean a cut-off run never loses a finished Claude call.
- **KV consistency.** Workers KV is eventually consistent across locations (up to about 60 seconds). Per-report
  records are written by one processor at a time, which is enforced with a lease and a per-question lock. The
  public pool is a snapshot that every cron run rebuilds from the per-question records, which repairs any
  drift.
- **Moving off Cloudflare.** `src/service.js` and `src/api.js` need only a KV-like object
  (`get/put/delete/list`), `fetch`, a clock and the Claude client. A Node, Deno or Bun host can build the same
  service with another store and call `handle()` for HTTP and `processPending()` on a timer.

## Tests

```sh
cd _workers/qbank-review && npm test
```

The tests use an in-memory KV, a fake clock, a fake Claude client with scripted structured results, and a fake
site. `test/claude.test.mjs` drives the real SDK through a fake `fetch`. `test/worker.test.mjs` runs the Worker
entry point end to end with a stubbed global `fetch`. Nothing touches the network.
