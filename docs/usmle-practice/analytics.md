# USMLE practice app: usage events in Google Analytics

The practice app at `/IMG/practice/` sends a few anonymous usage events to the site's Google Analytics 4 property
(`G-1XZK7XBL67`, the same one `tb-consent.js` loads for the rest of tebscribe.com). This page lists every event,
what to register in GA4 so you can see them, and how to answer three questions:

- (a) How are the question pages used?
- (b) How many questions are used?
- (c) Did learners have problems with questions?
- (d) What do learners ask for? (the feedback page)

Code: `IMG/practice/js/analytics.js` (the allowlist and the consent gate; most events), `js/report-ui.js` (report
dialog opened, email fallback), `js/exam-page.js` (the three exam landing pages), `js/signup.js` (email sign-up and the
tebIQ Academy card), `js/feedback.js` (the "Tell us what you need" page, `#/feedback`). Tests: `tests/analytics.test.mjs`,
`tests/signup.test.mjs` and `tests/feedback.test.mjs`, run by `node tests/check-qbank.mjs`.

## Read this first: what GA can and cannot show

- **GA only counts visitors who clicked Accept** on the cookie banner. Visitors who decline, never choose, or have
  Do Not Track or Global Privacy Control turned on send nothing. Every number below is a **lower bound** on real use.
  The first-party beacon (`tb-beacon.js`) still counts page opens of `/IMG/practice/` for everyone else, but it does
  not see anything inside the app.
- An event is sent only at the moment consent is granted. Nothing is queued before the visitor chooses, so the screen
  the visitor was on when they clicked Accept is not counted; everything after it is.
- **Custom dimensions only apply from the moment you register them.** Events sent earlier still count in Events
  reports, but their parameters cannot be broken down retroactively. Register the dimensions below first.
- Standard GA reports can take 24 to 48 hours to fill. Realtime and DebugView are immediate.
- What is never sent: note text, report text, answer text, anything written on the feedback page, the install id,
  report tokens or ids, test (session) ids, emails or names. Questions from a set a learner imported are sent as `question_id = custom`. The page address is
  sent as `https://tebscribe.com/IMG/practice/` only (no `#/exam/...` part).

## Events and parameters

Every event also carries `page_location` (origin and path only).

| Event | When | Parameters |
|---|---|---|
| `practice_view` | Every screen change in the app; once per open of an exam landing page | `view`: home, build, exam, results, review, question, stats, plan, browse, settings, help, messages, highyield, start, feedback, memorize (the "How to memorize for the USMLE" guide), `exam_page` (the landing pages step-1/, step-2-ck/, step-3/) or other. `step` when known (step1, step2ck, step3) |
| `practice_test_start` | A test is created | `step`, `mode`, `timed`, `question_count`, `pool`, `source`, `file` (only when a whole question file was started, e.g. `step2ck-block1`), `day` (Step 3 simulation: day1 or day2), `blocks` (exam simulation) |
| `practice_question_answered` | Once per question, when the answer becomes final: on Submit in tutor mode; when the test ends for end-of-test and exam simulations (one event per answered question) | `question_id`, `step`, `system`, `discipline`, `correct` (true/false), `first_attempt` (true = the learner's first ever try at this question), `mode`, `timed`, `confidence` (1 guessing, 2 fairly sure, 3 certain, or `none`), `seconds` (time on the question, rounded) |
| `practice_test_finish` | A test ends (finished, ended early, or time ran out) | `step`, `mode`, `timed`, `question_count`, `answered`, `unanswered`, `correct`, `percent_correct` (0 to 100, of all questions in the test), `minutes` (rounded), `day` (Step 3 simulation) |
| `practice_report_open` | The "Report a problem" dialog opens | `question_id`, `step`, `route` (what the dialog offers: `service`, `queued_offline`, `email_fallback` when the review service is off, `custom_set` for an imported question) |
| `practice_report_submit` | A report is sent to the review service, or saved to send later | `question_id`, `kind`, `step`, `route` (`service` = sent now, `queued_offline` = saved on the device, sent when the connection is back), `keep_out` (the learner kept the question out of their tests) |
| `practice_report_fallback` | The learner used the email link or "Copy question ID" instead | `question_id`, `step`, `action` (`email` or `copy_id`), `route` (`email_fallback`, `queued_offline` or `custom_set`) |
| `practice_report_result` | The app learns a report was decided (from its regular status check) | `question_id`, `kind`, `step`, `outcome`: `fixed` (question corrected), `upheld` (the answer stands), `needs_owner` (waiting for you), `reverted`, `released` |
| `practice_highyield_view` | The High-yield review screen opens | `step`, `group` (`system` or `subject`) |
| `practice_flag` | A question is flagged or unflagged | `question_id`, `on` (true/false), `step` |
| `practice_backup` | A backup file is exported or imported | `action` (`export`, `import`), `merge`, `ok` (import only) |
| `practice_signup` | The learner pressed Subscribe on the optional "Get updates by email" form and the mailing-list service answered (or could not be reached) | `placement` (`home`, `settings`, `results`), `result` (`ok` = subscribed or already on the list, `error`). Never the email address |
| `generate_lead` | GA's recommended lead event, sent with `practice_signup` when the reply is 201 (a new subscriber) | `form` = `practice_app` (the /IMG/ page sends `img_roadmap`, the early-access page `img_spots`) |
| `sign_up` | The name shared with tebiq.com for a new sign-up; sent together with `generate_lead` (a new subscriber) | `method` = `practice_app` |
| `practice_start` | A block starts: any new test (block 1) and each further block of an exam simulation | `step` (`1`, `2ck`, `3`, `mixed`), `mode`, `timed`, `block` |
| `practice_complete` | A block finishes: a test is finished, or a simulation block is closed. Key event in GA | same |
| `practice_academy_click` | A link on the tebIQ Academy card under a test's results | `link` (`spots` = "Join the early-access list", `email` = "Get updates by email" opened the form), `placement` = `results` |
| `practice_feedback` | The learner pressed "Send by email" or "Copy feedback" on the feedback page (`#/feedback`). The message itself goes by the learner's own email app to support@tebscribe.com; GA only sees the ticked choices | `exam` (`step1`, `step2ck`, `step3`, `several` = more than one, `other`; absent if not answered), `needs` (the ticked boxes as a comma-separated list, in this order: `more_questions`, `explanations`, `images`, `full_exams`, `ccs`, `interview`, `notes`, `residency`, `other`; absent if none), `action` (`email` or `copy`). Never the written answers |

Values used above:

- `mode` is *when explanations show*: `tutor` (after each question), `timed` (at the end of the test; the name is
  historical), `exam` (exam simulation in blocks). Whether a clock runs is the separate `timed` true/false.
- `source`: `quickstart` (Home screen buttons, including "Start 10 practice questions"), `builder` (New test screen),
  `start_link` (the "Start 10 practice questions" link on an exam landing page), `retry` (retake missed questions /
  try again from results, performance or high-yield), `file` (a whole file such as Step 2 CK Block 1),
  `plan` (Study plan screen), `other`. Tests started from the "How do you want to practise?" chooser (Home and the New
  test screen) carry the choice instead: `simulation` (Full simulated exam), `system` (By body system), `subject`
  (By subject), `weakest` (My weakest areas), `missed` (Everything I got wrong, or its "Only wrong on my last try"
  option; `pool` tells them apart). On the New test screen the chooser's source is kept only while the choices still
  fit it (for example, `simulation` only while the kind of test is still an exam simulation of all systems).
- `pool`: `all`, `unused`, `incorrect` (wrong on the last try), `missed` (ever answered wrong, even if later right),
  `flagged`, `due`, `correct`, or `explicit` (a fixed list of questions, as in
  a retry).
- `kind` (report): `wrong-key`, `two-answers`, `outdated`, `explanation-error`, `unclear`, `typo`, `other`.
- `system` and `discipline` are the ids from `docs/usmle-practice/AUTHORING.md` (cardio, renal, ...; medicine,
  pathology, ...).

## Step 1: register custom dimensions (once)

GA4 > **Admin** (gear, bottom left) > under *Property*, **Data display** > **Custom definitions** >
**Custom dimensions** tab > **Create custom dimension**. For each row: *Dimension name* as shown, *Scope* = **Event**,
*Event parameter* = the same name. Save.

| Dimension name | Event parameter |
|---|---|
| question_id | question_id |
| step | step |
| system | system |
| discipline | discipline |
| mode | mode |
| kind | kind |
| outcome | outcome |
| route | route |
| view | view |
| source | source |
| exam | exam |
| needs | needs |

Optional, if you want them too: `correct`, `first_attempt`, `confidence`, `timed`, `pool`, `action`, `day`.
(`correct` is the one most worth adding: it lets you split answers into right and wrong. Event-scoped custom
dimensions are limited to 50 per property; this uses 12 to 19.)

Optional custom **metrics** (same page, **Custom metrics** tab, Scope = Event, Unit of measurement = Standard), with
the same name as the *Event parameter*: `seconds`, `question_count`, `answered`, `unanswered`, `percent_correct`,
`minutes`. They let you sum or average these numbers in Explore. Note: `correct` is a number on
`practice_test_finish` (how many were right) but true/false on `practice_question_answered`; register it as a
dimension for the per-question view.

Also recommended, under Admin > **Data streams** > the web stream > **Enhanced measurement** (gear) > **Page views** >
*Show advanced settings*: turn **off** "Page changes based on browser history events". The app changes screens with
`#/...` addresses, which would otherwise be counted as extra page views (and could include a test id in the address);
`practice_view` replaces them.

To check that events arrive: open the app in a browser, click Accept on the banner, answer a question, and look at
GA4 > **Reports** > **Realtime** (Event count by Event name) within a minute. For a detailed look,
Admin > **DebugView** after installing Google's "Tag Assistant" browser extension.

## (a) How are the question pages used?

1. **Reports > Engagement > Events.** Click `practice_view`. The event count is screens opened inside the app.
2. To split by screen: on the event detail page (or in **Explore**, see below) use the `view` dimension.
   In Engagement > Events you can also click the pencil (Customize report) > Dimensions > add **view** as a
   dimension option, then pick it in the table's dimension menu.
3. **Explore** (left menu) > **Free form** > *Variables*: add dimensions `Event name`, `view`, `step`, `Date`; metric
   `Event count`, `Total users`. *Settings*: Rows = `view`, Columns = `step`, Values = `Event count`,
   Filter = `Event name` exactly matches `practice_view`. This shows which screens are used, per exam.
   Rows `view = exam_page` are the three landing pages.
4. Tests started: same Explore, filter `Event name = practice_test_start`, Rows = `source`, Columns = `mode`.
   Shows whether people use Home quick starts, the builder or the landing page links, and tutor vs end-of-test.
5. Completion: compare the event counts of `practice_test_start` and `practice_test_finish` (Engagement > Events) for
   the same dates.
6. **Reports > Realtime** shows who is in the app right now (Event count by Event name, and the `view` of
   `practice_view` if you click the event).

## (b) How many questions are used?

1. **Questions answered per day:** Explore > Free form. Rows = `Date`, Values = `Event count`, Filter = `Event name`
   exactly matches `practice_question_answered`. Switch the visualization to a line chart for a trend. Add
   Columns = `step` to split by exam.
2. **How many different questions were used:** same Explore, Rows = `question_id`, Values = `Event count`.
   The number of rows (shown under the table) is the count of distinct questions answered in the date range.
   Compare with the bank size (384 today; see `IMG/practice/data/manifest.json`).
3. **Per-question accuracy** (needs `correct` registered as a dimension): Explore > Free form,
   Rows = `question_id`, Columns = `correct`, Values = `Event count`, Filter = `Event name = practice_question_answered`.
   Each row shows how many answers were right (true) and wrong (false). Add a second filter `first_attempt = true`
   (if registered) for first tries only, which is the fairer difficulty measure. A question that almost everyone gets
   wrong, or almost everyone gets right, is worth a look. Export (top right, Download) to a sheet to compute
   percentages.
4. **By topic:** Rows = `system` (or `discipline`), Columns = `correct`, same filter.
5. **Time on questions:** with the `seconds` custom metric: Rows = `question_id`, Values = `seconds` and `Event count`
   (average = seconds / count).
6. **Test size and score:** filter `Event name = practice_test_finish`, Rows = `mode`, Values = `Event count` plus
   the `question_count`, `answered` and `percent_correct` metrics if you created them.

## (c) Did learners have problems with questions?

1. **Reports sent:** Explore > Free form, Rows = `question_id`, Columns = `kind`, Values = `Event count`,
   Filter = `Event name = practice_report_submit`. The most reported questions are at the top. `route` shows whether
   the report reached the review service at once (`service`) or was saved offline first (`queued_offline`).
2. **Dialog opened but nothing sent:** compare `practice_report_open` and `practice_report_submit` by `question_id`.
   Many opens without a submit can mean the form is confusing, or the learner only wanted to look.
3. **Email instead of the service:** `practice_report_fallback` by `question_id` and `action`. When the review
   service is off (`reviewApi` empty in `IMG/practice/data/config.json`) every report goes this way, so check your
   support inbox for those questions.
4. **What the reviews decided:** filter `Event name = practice_report_result`, Rows = `outcome`, then add
   `question_id` as a second row dimension. `fixed` = the question was corrected, `upheld` = the answer stood,
   `needs_owner` = waiting for you on the review service's admin page. The service's own admin page remains the
   record of every report and reply; GA only shows the counts of consenting visitors.
5. **Indirect signs:** in (b) step 3, questions with very low first-attempt accuracy or long times, and flagged
   questions (`practice_flag` with `on = true`, by `question_id`), are candidates for a review even without a report.

## (d) What do learners ask for?

The feedback page (`#/feedback`, "Tell us what you need") has no server: the full answers, including what learners write,
arrive only as emails in the support@tebscribe.com inbox (subject "USMLE practice feedback"). GA counts the ticked
choices of consenting visitors, which is enough to see what is asked for most. Register `exam` and `needs` first
(Step 1 above).

1. **How often feedback is sent:** Reports > Engagement > Events > `practice_feedback`. Split by `action`: `email` means
   the learner opened their email app (not that they pressed Send there), `copy` means they copied the text. Compare
   with the number of emails that actually arrived.
2. **What learners ask for (the main report):** Explore > Free form. Rows = `needs`, Values = `Event count`,
   Filter = `Event name` exactly matches `practice_feedback`. Each row is one combination of ticked boxes, for example
   `more_questions,images`.
3. **Per item:** because `needs` holds a list, count one item at a time with a second filter, `needs` contains `images`
   (or `ccs`, `interview`, ...), and read the total. Or Download the table from step 2 (top right) and split the column
   on commas in a sheet. The nine ids are listed in the events table above.
4. **By exam:** add Columns = `exam` to the table in step 2 to see, for example, whether Step 3 learners ask for `ccs`.
5. A learner who presses both buttons, or presses one twice, is counted each time. `Total users` next to `Event count`
   shows how many different people sent feedback.

## Limits to keep in mind

- GA4 keeps event-level data for 2 or 14 months (Admin > Data collection and modification > Data retention); set it to
  14 months if you want year-long question statistics in Explore.
- Explore tables can show "(other)" rows when a dimension has very many values in a day; that is unlikely at this size.
- An exam simulation sends one `practice_question_answered` per answered question when it ends (up to a few hundred
  at once); GA accepts them, but a visitor who closes the tab at exactly that moment can lose some.
- Do Not Track and Global Privacy Control stop these app events. `tb-consent.js` itself treats Global Privacy
  Control as Decline; Do Not Track alone does not stop the site's own GA page view, only these app events.
