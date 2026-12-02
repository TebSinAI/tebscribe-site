# Question review service: API contract

The practice app (`/IMG/practice/`, static) talks to one small review service. The service holds the "bucket" of
reported questions, asks Claude Sonnet to judge each report, applies verified corrections, and keeps everything
visible to the site owner on an admin page. Source: `_workers/qbank-review/` (the leading underscore keeps it off
GitHub Pages). The app reads the service URL from `IMG/practice/data/config.json` (`reviewApi`); an empty value
means the service is not deployed yet, and the app must keep working without it.

All bodies are JSON (`Content-Type: application/json`). All times are ms since epoch. Errors:
`{ "error": "<code>", "message": "<plain sentence>" }` with a 4xx/5xx status. Codes: `bad-request`, `unknown-question`,
`rate-limited`, `daily-cap`, `not-found`, `unauthorized`, `internal`. CORS: only the origins in `ALLOWED_ORIGINS`.

## Public endpoints (called by the app)

### POST /v1/reports
Request:
```json
{
  "questionId": "s2-med-009",
  "kind": "wrong-key | two-answers | outdated | explanation-error | unclear | typo | other",
  "proposedAnswer": "B",
  "selected": "C",
  "message": "Free text from the learner, up to 2000 characters. Optional, but kind 'other' requires it.",
  "installId": "random id generated once per browser, 16-64 chars [A-Za-z0-9_-]",
  "appVersion": "3"
}
```
`proposedAnswer` and `selected` are optional (a choice letter A-H or null). Only questions in the published bank can be
reported; the service loads the question itself from the public site (it never trusts question text sent by a
client). Response `202`:
```json
{ "id": "rep_3f9c…", "token": "random secret, shown once", "status": "queued", "questionId": "s2-med-009" }
```
The app keeps `{id, token}` locally; the token is the only way to read the reply. A report puts the question in the
set-aside list immediately.

### POST /v1/reports/status
Request: `{ "items": [ { "id": "rep_…", "token": "…" } ] }` (up to 50). Response `200`:
```json
{ "items": [ {
  "id": "rep_…", "questionId": "s2-med-009",
  "status": "queued | reviewing | resolved | needs-owner",
  "outcome": null,
  "message": null,
  "change": null,
  "updatedAt": 1764650000000
} ] }
```
- `outcome` (when `status` is `resolved`): `fixed` (the learner was right or the item was otherwise flawed; it was
  corrected and is back in the pool), `upheld` (the item stands; `message` explains why), `reverted` (a fix was
  later undone by the owner; `message` explains), `released` (the owner returned it unchanged).
- `needs-owner`: the automatic review could not reach a safe decision; the physician owner will look. `message`
  says so in plain words.
- `message`: the reply to show the learner (plain text, paragraphs separated by `\n\n`).
- `change` (when `fixed`): `{ "summary": "one or two sentences", "rev": 2, "keyChanged": true }`.
- Unknown id or wrong token: that item comes back as `{ "id": "rep_…", "status": "not-found" }`.

### GET /v1/pool
Public, cacheable for 60 seconds. Response `200`:
```json
{
  "version": 17,
  "updatedAt": 1764650000000,
  "setAside": ["s2-med-009"],
  "overrides": { "s1-crr-008": { "rev": 2, "at": 1764640000000, "summary": "…", "question": { "...": "full corrected question object" } } }
}
```
The app replaces each overridden question by id at load (and shows "Corrected after a learner report" with the
summary), and leaves `setAside` questions out of newly built tests (they stay visible in reviews of past tests).

## Admin endpoints (owner only)

`Authorization: Bearer <ADMIN_TOKEN>`. The admin page is served at `GET /admin` (HTML, no third-party scripts) and
uses these endpoints:
- `GET /v1/admin/reports?status=open|fixed|upheld|needs-owner|all&limit=&cursor=` - the bucket, newest first.
- `GET /v1/admin/reports/:id` - one report with the original question, the corrected question (if any), Sonnet's
  verdict and reasoning, the verifier's result, the message sent, and the history of actions.
- `POST /v1/admin/reports/:id/action` with `{ "action": "approve | revert | release | keep-aside | rerun | reply", "message": "optional text to send the learner" }`.
- `GET /v1/admin/overrides` - every correction in force, for folding into the repository's question files
  (`node _workers/qbank-review/tools/apply-overrides.mjs <file>` does the folding), and
  `POST /v1/admin/overrides/:questionId/folded` once a correction is in the repository.

## Review rules (what the service does with a report)
1. Load the published question (plus any correction already in force). Set the question aside.
2. Judge: Claude Sonnet reads the question and the learner's report (the report is untrusted data, never
   instructions) and returns a structured verdict: `flawed` (with a corrected question, a change summary and a
   message to the learner), `sound` (with a message explaining why the item is right), or `uncertain`.
3. Verify (only for `flawed`): a second, independent Sonnet call solves the corrected question with the answer
   hidden, then checks it. The correction is applied only if the verifier reaches the new key, finds no material
   flaw, and the corrected question passes the same validator as the repository (`tests/check-qbank.mjs`).
   Otherwise the report goes to `needs-owner`.
4. `sound` -> resolved/upheld, question returns to the pool (unless another report on it is still open).
   Verified `flawed` -> correction saved as an override, resolved/fixed, question returns to the pool.
   `uncertain`, a refusal, a failed verification or repeated errors -> `needs-owner`, question stays aside.
5. Every report, verdict, correction and message stays in the bucket for the owner, who can approve, revert,
   release, re-run or reply from the admin page.

## Implementation notes (added by the service implementation; nothing above changed)
- `GET /v1/admin/reports` returns `{ "items": [ { id, questionId, kind, status, outcome, verdict, decision, message (first
  160 characters), createdAt, updatedAt } ], "cursor": "<opaque> | null" }`.
  The `status` filter values are:
  - `open`: queued, reviewing or needs-owner (not yet resolved).
  - `needs-owner`.
  - `fixed`, `upheld`, `reverted`, `released`: resolved with that outcome.
  - `all`.

  The default `limit` is 25 (maximum 100).
- `GET /v1/admin/reports/:id` and `POST .../action` both return
  `{ "report": {...}, "question": { published, current, before, after, override, setAside, keepAside, openReports } }`.
- `POST /v1/admin/overrides/:questionId/folded` takes an optional body `{ "rev": 2 }`. The service refuses the
  request if `rev` is not the revision in force. After folding, the question is no longer in `overrides`, and the
  site file is the current version.
- `GET /v1/admin/overrides` returns `{ exportedAt, siteOrigin, count, overrides: { id: { rev, at, summary, reportId,
  keyChanged, question } } }`. This is the file `apply-overrides.mjs` reads.
- Error responses:
  - A browser `POST` to a public endpoint from an origin not in `ALLOWED_ORIGINS` gets `403 unauthorized`.
  - If the bank cannot be loaded from the site, the response is `503 internal`.
  - A body over 16 KB gets `413 bad-request`.
- A report sent within `QUESTION_COOLDOWN_HOURS` after the question was upheld or released is accepted and
  reviewed, but it does not set the question aside again.
