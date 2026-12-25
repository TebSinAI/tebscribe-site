/*
 * TBQ.store: data layer for the exam pages (question bank, sessions, history, spaced review, analytics, plan,
 * backup). Classic script, ES2018, no dependencies, no DOM access. Everything is stored on this device only.
 *
 *   Browser:  <script src="js/store.js"></script>   then use  TBQ.store  (the default instance)
 *   Node:     const store = createRequire(import.meta.url)("../exam-prep/js/store.js").create({storage, now, fetchJson})
 *
 * ============================================================================================================
 * CONVENTIONS (read these first)
 * ============================================================================================================
 * - Nothing here throws to the caller. Methods that CHANGE something return a result object:
 *     { ok: true, ... }   or   { ok: false, error: "<code>", message: "<plain sentence>" }
 *   Error codes: "not-found" "finished" "not-in-session" "locked" "block-locked" "block-not-open" "bad-choice"
 *   "no-answer" "not-tutor" "not-exam" "exam-no-pause" "bank-not-loaded" "no-questions" "no-exam-config"
 *   "invalid" "quota" (storage full) "storage" (storage refused the write) "internal".
 *   On "quota"/"storage" the change IS applied in memory (the tab keeps working) but was NOT saved; the result
 *   also carries persisted:false. Show a "could not save, export a backup" banner; do not discard the answer.
 * - Methods that READ return the value directly (or null / [] / zeroed object when there is nothing).
 * - Objects returned by getSession / activeSession / getSettings / getPlan / getHistory are copies: mutate
 *   them freely, nothing is saved until you call a method. Question objects (getQuestion, loadBank) are shared
 *   references: treat them as read-only.
 * - All accuracies are fractions 0..1 (0.72, not 72). All "interval" values are Wilson 95% intervals [lo, hi]
 *   as fractions, or null when n = 0 (accuracy is then null too). Durations are ms unless the name says Seconds.
 * - Days are LOCAL calendar days written "YYYY-MM-DD". Timestamps are ms since epoch from the injected clock.
 * - Every string that came from the learner or from an imported file (notes, labels, custom questions, set
 *   names) is plain text. Render with textContent, never innerHTML.
 * - Confidence scale: 1 = guessing, 2 = fairly sure, 3 = certain, null = not asked / not given.
 * - Question status: "unused" (never answered), "correct" / "incorrect" (by the MOST RECENT attempt).
 *   "flagged" and "due" are independent of those. "missed" (pool and count) = answered wrong at least once, ever,
 *   including questions later answered right: the first attempt was wrong, or any later attempt was wrong.
 *   Label the two "Wrong on my last try" (incorrect) and "Ever answered wrong" (missed).
 * - Filter object (used by counts, stats, createSession, dueCount): every field optional,
 *     { step: the exam id (any id in taxonomy().steps), systems: [ids], disciplines: [ids], tags: [any-of], difficulty: [1,2,3],
 *       fileId: "<file name or custom:<setId>>",
 *       areas: ["system:cardio", "discipline:pathology"] }   any-of: a question matches when its system OR its discipline
 *                                                              is listed (weakestFilter builds this)
 *     (system / discipline / tag singular strings also work)
 *
 * ============================================================================================================
 * INSTANCE
 * ============================================================================================================
 * TBQ.store.create({ storage, now, fetchJson, dataPath, random }) -> a new independent instance
 *     storage   : { getItem, setItem, removeItem } (+ optional key(i)/length, used for recovery scans).
 *                 Default window.localStorage; if that throws (private mode) an in-memory store is used.
 *     now       : () => ms. Default Date.now.
 *     fetchJson : (url) => Promise<parsed JSON>. Default fetch(url).then(r => r.json()), rejecting on !r.ok.
 *     dataPath  : default "data/" (relative to the page).
 *     random    : () => 0..1, only used to pick a seed and ids. Default Math.random.
 * storageInfo() -> { kind: "localStorage"|"memory"|"custom", persistent: boolean, usedBytes: number|null }
 *     persistent false = answers will be lost when the tab closes; tell the learner.
 * diagnostics() -> { recovered: [keys restored from .bak], lost: [keys that were corrupt and unrecoverable],
 *                    lastError: {key, error, at}|null }
 * subscribe(fn) -> unsubscribe().  fn({type}) is called after every change; type is one of "settings"
 *     "session" "history" "plan" "bank" "custom" "reset" "import".
 * reload() -> drops in-memory caches so the next read comes from storage (use on the window "storage" event
 *     if you want to follow another tab).
 * util -> { wilson(correct, n) -> [lo,hi]|null, dayKey(ms) -> "YYYY-MM-DD", isoWeek(ms) -> "2026-W49",
 *           addDays(day, n) -> day, dayDiff(a, b) -> whole days from a to b }
 *
 * ============================================================================================================
 * 1. BANK
 * ============================================================================================================
 * loadBank({force}) -> Promise<{ questions: [q], byId: {id: q}, manifest: object|null, errors: [{file, message}] }>
 *     Fetches data/manifest.json, then every manifest.files[].file, then adds custom sets from storage.
 *     Never rejects: a file that fails is listed in errors and the rest still load (if the manifest itself
 *     fails you get manifest:null and only custom questions). Structurally broken or duplicate-id questions
 *     are skipped and reported in errors. The promise is cached; pass {force:true} to fetch again.
 * bank() -> the same object synchronously, or null before loadBank resolved.
 * getQuestion(id) -> question object (shape in docs/usmle-practice/AUTHORING.md, with step the exam id and the systems / disciplines below) or null.
 * files() -> [{ id, file, title, step, count, custom:boolean }] : manifest files then custom sets. id is what
 *     createSession({fileId}) and the filter's fileId take. count is the number of questions of that file
 *     itself (a built-in file never includes imported questions; custom sets are their own entries).
 * taxonomy() -> { steps, systems, disciplines, difficulties, confidence, errorCauses, modes, pools }
 *     each a list of { id, label } (systems / disciplines / steps also carry count = questions in the loaded
 *     bank INCLUDING imported custom sets, customCount = how many of those are imported, builtInCount = the
 *     rest; say "134 + 3 imported" rather than a bare 137). Labels: cardio "Cardiovascular", ethics "Ethics, communication & patient safety", ...
 *     steps: the built-in exam (E.id) plus any the manifest declares in manifest.steps
 *     ([{ id, label, page }]); each entry also carries page = that exam's own page relative to the app
 *     ("step-3/") or null. A step can have count 0 (no questions loaded yet): show "no questions yet".
 * examConfig(step, dayId) -> null | { step, label, blocks, blockSize, blockSeconds, breakSeconds, note, excludes,
 *     days: [{ id, label, short, tag, tagLabel, blocks, blockSize, blockSeconds, breakSeconds, items|null,
 *              count (questions of this step carrying `tag`) }], day: the chosen day | null }
 *     The exam layout from manifest.exam[step]. `days` is empty for a one-day exam. For an exam with days
 *     (none in this app: this exam layout has no days) pass dayId to get that day's layout in the top-level blocks / blockSize / ... fields (an unknown
 *     id gives the first day). `excludes` is a plain sentence about what the simulation leaves out, when the
 *     manifest gives one (this exam layout gives none); show it wherever the simulation is offered.
 * modeLabel(mode, timed) -> short name of a kind of test: "Tutor", "Tutor, timed", "Timed", "Untimed, answers at the
 *     end", "Exam simulation". createSession uses it for the default label.
 * listQuestions(filter, { pool = "all", sort }) -> [qid] matching the filter and pool (pools as in createSession), in bank
 *     order; sort:"recent" = most recently answered first. E.g. ({ systems: ["cardio"] }, { pool: "incorrect" }) = the
 *     cardiovascular questions whose most recent attempt was wrong.
 * label(kind, id) -> human label; kind is "step"|"system"|"discipline"|"difficulty"|"confidence"|"errorCause"|
 *     "mode"|"pool". Unknown ids come back unchanged.
 * counts(filter) -> { total, used, unused, correct, incorrect, missed, flagged, due }   (zeros before the bank loads)
 *     incorrect = wrong on the most recent try; missed = wrong at least once, ever (so missed >= incorrect)
 * questionStatus(id) -> { status: "unused"|"correct"|"incorrect", flagged, due:boolean, dueDay|null, attempts:n,
 *     firstAttemptCorrect: boolean|null, note: string, errorCause: string|null }
 *
 * ============================================================================================================
 * 2. SETTINGS
 * ============================================================================================================
 * getSettings() -> { theme: "auto"|"light"|"dark"|"contrast" (high contrast), easyRead: bool (false; wider letter, word and line spacing), fontScale: 0.9..1.5, timeMultiplier: 1|1.25|1.5|2,
 *     secondsPerQuestion: 30..600 (default 90), confidencePrompt: bool (true), showGlossary: bool (true),
 *     units: "us"|"si", dailyGoal: 1..500 (20), keyboardShortcuts: bool (true), reducedMotion: "auto"|"on"|"off",
 *     showTimer: bool (true; false hides the running clock on the test screen, time is still counted and the
 *     learner is still warned near the end), showPace: bool (true; the "on pace / behind" hint in timed tests) }
 * setSettings(patch) -> { ok, settings, rejected: [keys whose value was invalid and ignored] }
 * resetSettings() -> { ok, settings }
 *
 * ============================================================================================================
 * 3. SESSIONS ("tests")
 * ============================================================================================================
 * createSession(opts) -> { ok, session, requested, shortfall }      (bank must be loaded)
 *     opts: filter fields (step, systems, disciplines, tags, difficulty) plus
 *       pool   "all" (default) | "unused" | "incorrect" (wrong on the last try) | "missed" (ever answered wrong) |
 *              "flagged" | "due" | "correct"
 *       count  number of questions (default 20; exam: blocks * blockSize; fileId: the whole file)
 *       mode   WHEN EXPLANATIONS SHOW:
 *              "tutor" (default; explanation after each submitQuestion)
 *              "timed" (explanations at the end; the name is historical, the clock is the separate `timer` choice)
 *              "exam"  (simulation in blocks; see below; always timed)
 *       timer  true | false: one countdown for the test = count * secondsPerQuestion * timeMultiplier. Independent
 *              of mode: a tutor test can be timed and an end-of-test test can run without a clock (the UI then shows
 *              time used). Default: false for "tutor", true for "timed". Ignored for "exam" (always timed).
 *              Time per question (items[qid].elapsedMs) is recorded either way.
 *       order  "random" (default) | "bank";   interleave (default true): avoid runs of one system
 *       fileId take questions from one file, in bank order unless order:"random" is given explicitly
 *       qids   [question ids]: take exactly these questions (e.g. "retake the ones I missed"). Ids not in the
 *              bank and repeats are dropped; the given order is kept unless order:"random" is given
 *              explicitly. count defaults to all of them. Filters and pool, if also given, narrow the list.
 *              Not an array -> "invalid"; nothing left -> "no-questions". session.opts.explicit is then true.
 *       blocks exam only: how many blocks (default manifest.exam[step].blocks, or the day's blocks)
 *       day    exam only, for a step whose config has `days`: the day id ("day1" | "day2"). Default: the first
 *              day. Questions carrying the day's tag are drawn first; when there are too few to fill the test the
 *              rest comes from the other matching questions of the step. session.exam.day then is
 *              { id, label, short, tag, fromTag: n drawn from the tag, filled: n taken from the rest }.
 *       prefer "missed": after the never-answered questions, take the ones answered wrong (last try wrong first,
 *              then ever wrong) before the ones answered right. Never-answered and missed questions are taken
 *              alternately, so a short test has some of each. weakestFilter() sets it.
 *       label  free text;  seed  integer for a reproducible draw (default: random)
 *     Selection: seeded shuffle, never-answered questions first, then least recently answered. Choices are
 *     never shuffled. shortfall = requested - delivered when the pool is smaller than count.
 *     Exam mode: blockSize / blockSeconds / breakSeconds / blocks come ONLY from manifest.exam[step]
 *     ("no-exam-config" if absent). Blocks hold blockSize items, the last one fewer; a full day form with a published item count spreads its items evenly (232 = 4 x 20 + 8 x 19). A block within 5% of blockSize gets the full blockSeconds, a shorter block proportional time (blockSeconds * n / blockSize), all
 *     block times are multiplied by settings.timeMultiplier, and a partial exam gets a proportional share of
 *     the break pool (breakSeconds * blocksInSession / blocks). Only the current block can be answered or
 *     navigated; nextBlock() locks the block for good.
 *
 * Session object (getSession, activeSession, createSession().session):
 *   { id, label, mode, timed: boolean (a clock runs; see opts.timer), step|null, status: "active"|"paused"|"finished", createdAt, finishedAt|null, seed,
 *     opts: {the normalised options}, qids: [question ids in order], position: index of the current question,
 *     key: { qid: correct choice id }   (scoring key: never reveal before the answer is locked),
 *     items: { qid: { selected: "A"|null, first: first choice picked|null, changes: n, elapsedMs: n,
 *                     confidence: 1|2|3|null, struck: ["B"], highlights: [any JSON], flag: bool,
 *                     submitted: bool, correct: bool (only once submitted or finished), firstTime: bool } },
 *              (a question never touched has no entry; treat missing as unanswered)
 *     timer: { limitMs|null, remainingMs|null, elapsedMs, multiplier, savedAt },
 *              untimed (timed:false): limitMs/remainingMs null. exam: limit/remaining are for the CURRENT block.
 *              Sessions saved before `timed` existed are read with timed = (mode is "timed" or "exam").
 *     exam: null | { blockSize, blockSeconds, blockIndex, onBreak: bool, breakTotalMs, breakRemainingMs,
 *                    blocks: [{ start, end (exclusive), limitMs, status: "pending"|"active"|"done" }] },
 *     pauses: n, result: null | results summary (see finishSession; without items) }
 *   A finished session is stored compact: `submitted` and empty fields are dropped. `struck` and `highlights`
 *   are kept (when not empty) so review can show the learner's own marks, and so they are part of backups.
 *
 * getSession(id) -> session | null
 * listSessions() -> newest first [{ id, label, mode, timed, step, status, createdAt, finishedAt, count, answered,
 *     correct|null, accuracy|null }]   (correct / accuracy only once finished)
 * activeSession() -> the most recently created unfinished session, or null
 * recordAnswer(sid, qid, patch) -> { ok, item }
 *     patch (send only what changed): { selected: "A"|null, elapsedMs: TOTAL ms spent on this question so far,
 *     confidence: 1|2|3|null, struck: [choice ids], highlights: [any small JSON], changes: n (optional override) }
 *     Saved immediately. The store itself tracks `first` and counts `changes` (each switch from one choice to a
 *     different one). Refused when the question is locked: tutor after submitQuestion ("locked"), exam outside
 *     the current block ("block-locked" / "block-not-open"), finished session ("finished").
 * submitQuestion(sid, qid) -> { ok, correct, answer, selected, firstTime }      tutor mode only
 *     Locks the answer, writes it to the question's history and review schedule straight away (so an abandoned
 *     tutor session still counts), and tells you whether it was right. firstTime = this was the learner's
 *     first ever attempt at the question.
 * setFlag(sid, qid, on) -> { ok }      marks the item in the session AND the question itself (flagged pool)
 * setNote(sid, qid, text) -> { ok }    note belongs to the question (max 4000 chars); sid may be null
 * setPosition(sid, index) -> { ok, position }      exam: must stay inside the current block
 * tick(sid, { remainingMs, elapsedMs, blockIndex, breakRemainingMs }) -> { ok }
 *     Timer persistence. The store runs no timers: the UI counts down and calls tick every few seconds (and on
 *     visibilitychange / pagehide). After a reload, resume from session.timer.remainingMs,
 *     session.exam.blockIndex and session.exam.breakRemainingMs. Time while the page was closed is not
 *     charged. blockIndex, if sent, must equal the current block ("block-not-open" otherwise).
 * pause(sid, {force}) -> { ok }   resume(sid) -> { ok }
 *     status "paused" <-> "active". Exam mode refuses with "exam-no-pause" unless {force:true}.
 * setBreak(sid, on) -> { ok }      exam only: remembers that the learner is on a break between blocks
 * nextBlock(sid) -> { ok, done, blockIndex, recorded }      exam only
 *     Locks the current block and writes its answered questions to history at once (recorded = how many), so an
 *     unfinished multi-block simulation still counts in statistics and those questions are no longer "unused".
 *     done:true means that was the last block: call finishSession next. Otherwise
 *     the next block is active, timer is reset to its limit and position is its first question.
 * finishSession(sid) -> { ok, results }
 *     Scores the session, writes every not-yet-recorded answer to history, updates the review schedule and
 *     today's activity, stores the session compact. Unanswered questions count as incorrect in the session
 *     score but are NOT written to history (they stay "unused"). Tutor mode: an answer that was picked but never
 *     submitted counts as unanswered (not scored, not in history, the question stays unused), exactly as the
 *     End-test dialog says; listSessions().answered counts only submitted tutor answers too. Calling it twice is harmless.
 *     results: { sessionId, mode, timed, total, answered, omitted, correct, incorrect, accuracy (of total),
 *       accuracyAnswered, interval, firstAttempt: {n, correct, accuracy}, repeat: {n, correct, accuracy},
 *       totalMs, meanSeconds, confidentWrong, changes: {wrongToRight, rightToWrong, wrongToWrong},
 *       bySystem: [{id, label, n, correct, accuracy}], byDiscipline: [same], blocks: [{index, total, answered,
 *       correct}] (exam only), finishedAt,
 *       items: [{ qid, index, selected, answer, correct, ms, confidence, flag, firstTime, changes }] }
 * getResults(sid) -> the same results object for a finished session, or null
 * deleteSession(sid) -> { ok }      removes the test; question history already recorded from it is kept
 *
 * ============================================================================================================
 * 4. PER-QUESTION HISTORY
 * ============================================================================================================
 * getHistory(qid) -> null | { attempts: [last 8, oldest first: { at, selected, correct, ms, confidence,
 *     sessionId, mode, timed: a clock was running, change: null|"wrong-to-right"|"right-to-wrong"|"wrong-to-wrong" }], n: attempts ever,
 *     firstAttemptCorrect: boolean (set once, never changed by later attempts), first: { at, correct, ms,
 *     confidence, mode, change }, repeatN, repeatCorrect (attempts after the first), flag, note,
 *     cause: error cause|null, sr: { stage, intervalDays, due: "YYYY-MM-DD", last: ms } }
 * setQuestionFlag(qid, on) -> { ok }     setQuestionNote(qid, text) -> { ok }
 * setErrorCause(qid, cause) -> { ok }    cause: "knowledge"|"misread"|"timing"|"changed-answer"|"guess"|null
 * notes() -> [{ qid, note, flag }] for every question that has a note
 *
 * ============================================================================================================
 * 5. SPACED REVIEW  (Leitner-style expanding intervals, counted in local calendar days)
 * ============================================================================================================
 *   wrong answer                         -> due the next day; ladder restarts
 *   correct, confidence 1 (guessing)     -> due in 3 days; ladder restarts
 *   correct, confidence 2, 3 or not given -> due in 7, then 16, 35, 80, 180 days (stays at 180)
 * Every recorded attempt in any mode reschedules the question.
 * dueQuestions(date) -> [qid] due on or before that day (date: ms | Date | "YYYY-MM-DD"; default now), most
 *     overdue first. Once the bank is loaded, ids no longer in the bank are left out.
 * dueCount(filter, date) -> number
 *
 * ============================================================================================================
 * 6. ANALYTICS  (computed on demand from stored history)
 * ============================================================================================================
 * stats(filter, { minN = 8, limit = 5 }) -> {
 *     total, used, unused                      bank questions matching the filter
 *     firstAttempt: { n, correct, accuracy, interval }     THE headline number: first attempts only
 *     repeat:       { n, correct, accuracy, interval }     attempts after the first, never mixed into the above
 *     bySystem, byDiscipline, byStep, byDifficulty, byTag:
 *         [{ id, label, total, n, correct, accuracy, interval, meanSeconds }]   (first attempts; n may be 0)
 *     time: { n, meanSeconds, medianSeconds, targetSeconds, overTargetShare }
 *         targetSeconds = secondsPerQuestion * timeMultiplier
 *     trend: { sessions: [{ id, label, mode, at, n, correct, accuracy }] oldest first (finished tests),
 *              weeks: [{ week: "2026-W49", n, correct, accuracy, interval }] first attempts by ISO week }
 *     calibration: { levels: [{ confidence: 1|2|3, label, n, correct, accuracy }], unrated: n,
 *                    confidentWrong: n (confidence 3 and incorrect) }
 *     answerChanges: { wrongToRight, rightToWrong, wrongToWrong, total }
 *     errorCauses: { knowledge, misread, timing, "changed-answer", guess, untagged }
 *         untagged = questions whose latest attempt is incorrect and that have no cause set
 *     weakest: [{ kind: "system"|"discipline", id, label, n, correct, accuracy, interval, belowOverall }]
 *         only areas with n >= minN, ranked by the UPPER bound of the interval (lowest first), so a small
 *         unlucky sample is not called a weakness. belowOverall = the whole interval sits under the overall
 *         first-attempt accuracy.
 *     streak: { current, longest, studiedToday, lastStudyDay|null, usingFreeze, freezeAvailable }
 *         A study day = at least one answer recorded. One missed day per rolling 7 days is bridged ("freeze")
 *         and today never breaks a streak before it is over. Word it kindly; there is no penalty state.
 *     today: { answered, goal, goalMet, remaining } }
 *   With no bank loaded only the overall numbers are filled (breakdowns are empty).
 * weakestFilter(step, { areas = 3, minN = 8, kinds = ["system", "discipline"] }) -> {
 *     enough: boolean, minN, areas: [weakest rows as in stats().weakest, at most `areas`], filter|null, count,
 *     prefer: "missed", label, message, best: { kind, id, label, n }|null }
 *     The learner's weakest systems and/or subjects (disciplines) for one exam (step null/undefined = all exams), picked
 *     with the stats().weakest ranking (only areas with n >= minN first attempts). filter = { step, areas: [...] }
 *     (any-of) to pass to counts / createSession (with prefer: "missed"). enough:false when no area has minN
 *     answers yet: filter is null, message says "Answer at least 8 questions in an area to find your weakest." and
 *     best names the area closest to the minimum (null when nothing is answered). Offer a mixed test instead.
 * readiness(step) -> { enoughData, minNeeded, n, firstAttemptAccuracy, interval, timedShare,
 *     blueprintCoverage: { approximate: true, coveredShare, areas: [{ label, systems, weight: [min, max] (% of
 *     the exam), n, share (fraction of the learner's first attempts), accuracy, status: "none"|"thin"|"ok" }] }
 *     | null, message }
 *     A description of practice so far. It is NOT a score prediction: there is deliberately no three-digit
 *     score and no pass probability anywhere in this module, because we have no calibration data.
 *     minNeeded comes from manifest.readiness.minQuestions (default 100). timedShare = share of first attempts
 *     made with a clock running (any timed test or exam simulation; before the timer was its own choice: timed or
 *     exam mode).
 *
 * activity() -> { "YYYY-MM-DD": answers recorded that local day }      a copy; cheap (no bank, no history scan).
 *     Only days with at least one answer are present. Use it for calendars / heat maps.
 *
 * ============================================================================================================
 * 7. STUDY PLAN
 * ============================================================================================================
 * getPlan() -> null | { step, examDate: "YYYY-MM-DD"|null, daysPerWeek: 1..7, dailyGoal: n|null, createdAt,
 *     eligibilityEnd: "YYYY-MM-DD"|null, attemptsUsed: 0..4|null, timelineNotes: string (plain text, <= 1000) }
 *     The last three are an optional licensing-exam timeline (end of the eligibility period, attempts
 *     already used, free notes) kept from the app this file was copied from; this exam views do not show or set them. They are stored and backed up, nothing more:
 *     no calculation reads them. Render timelineNotes with textContent.
 * setPlan({ step, examDate, daysPerWeek, dailyGoal, eligibilityEnd, attemptsUsed, timelineNotes }) -> { ok, plan }
 *     Send only what changed; other fields keep their value. A malformed examDate / eligibilityEnd or an
 *     attemptsUsed outside 0..4 is refused with "invalid" (null clears the field). setPlan(null) clears the plan.
 * planStatus() -> { hasPlan, step, examDate, daysLeft|null, studyDaysLeft|null, unseen|null, dueToday, dueScope,
 *     answeredToday, dailyGoal, suggestedPerDay|null, onTrack: boolean|null,
 *     nextAction: { type: "review"|"new"|"redo"|"done"|"setup", count, pool, mode, label }, message }
 *     dueToday / unseen cover the plan's Step when the plan names one, otherwise every question on this device
 *     (all Steps and imported sets). dueScope says which: a step id | null (= everything). Label the
 *     number accordingly; dueCount({step}) gives a per-Step figure.
 *     suggestedPerDay = unseen questions / remaining study days, recomputed every call, so missed days simply
 *     re-spread the rest. Messages are neutral by design.
 *
 * ============================================================================================================
 * 8. BACKUP AND RESET
 * ============================================================================================================
 * exportAll() -> { format: "tbq-backup", version: 1, exportedAt, data: { settings, history, sessions: [..],
 *     plan, activity, custom } }      JSON-serialisable; offer it as a file download
 * importAll(obj, { merge = false }) -> { ok, imported: { questions, sessions, customSets } }
 *     Validates shape first ("invalid" otherwise; nothing is touched). merge:false replaces everything on this
 *     device. merge:true keeps local settings and plan, unions sessions and custom sets by id, and merges each
 *     question's history (attempts unioned, earliest first attempt wins). Mark, note and error cause: the side
 *     that changed last wins, a removal included (flagAt / noteAt / causeAt); entries with no change time merge
 *     the old way (either mark, local note). A history reset (resetAt) drops the other side's older attempts,
 *     and a deleted test (data.deleted.sessions) is removed here and never brought back.
 * resetAll({ keepSettings, keepCustom }) -> { ok }
 * resetHistory({ step, system, keepNotes = true, keepFlags = true, sessions = false }) -> { ok, cleared: n }
 *     Unlimited and granular. No step/system = every question. Clears attempts, first-attempt flag, schedule
 *     and error cause; notes and flags stay unless asked. sessions:true also deletes finished tests (of that
 *     step). The streak / activity log is never reset by this.
 *
 * ============================================================================================================
 * 9. CUSTOM QUESTION SETS
 * ============================================================================================================
 * importQuestions(arrayOrObject, { name, skipInvalid = false }) -> { ok, set: {id, name, count, addedAt},
 *     errors: ["<id>: <problem>"] }
 *     Accepts an array of questions, { name, questions: [...] }, or a single question. Every question is
 *     checked with the same rules as tests/check-qbank.mjs (HTML is rejected). By default one bad question
 *     rejects the whole set ("invalid" + errors); skipInvalid:true imports the good ones. Ids must not clash
 *     with the bank or another custom set. The set is available immediately as fileId "custom:<id>".
 * validateQuestion(q) -> [problem strings] (empty = valid)
 * customSets() -> [{ id, name, count, addedAt, fileId }]
 * removeCustomSet(id) -> { ok }
 *
 * ============================================================================================================
 * 10. POOL HOOKS (used by js/report.js: question corrections and questions set aside after a learner report)
 * ============================================================================================================
 * setPool({ overrides: { qid: corrected question }, exclude: [qids] }) -> { ok, changed }
 *     overrides replace built-in questions by id (never imported ones), keeping the original's file and position;
 *     a question no longer listed gets its original back. Applied now if the bank is loaded and to every later
 *     loadBank. exclude: ids left out of every NEW test (createSession); past sessions and reviews still show them.
 *     Emits "bank" when something changed. Sending only one of the two fields keeps the other as it was.
 * pool() -> { overrides: [qids in force], exclude: [qids] }       questionFile(qid) -> file name | "custom:<id>" | null
 * registerBackup(name, { exportData() -> JSON, importData(data, { merge }) })   another module's data rides along in
 *     exportAll().data.ext[name] and is handed back by importAll. resetAll / a replacing import clear every <prefix>*
 *     key, including that module's; it should reload on the "reset" / "import" events.
 *
 * ============================================================================================================
 * STORAGE KEYS (all JSON, all prefixed <prefix>)
 * ============================================================================================================
 *   <prefix>meta            { schema, createdAt }                    schema version + migration bookkeeping
 *   <prefix>settings        settings object
 *   <prefix>history         { v, q: { qid: history entry } }         + <prefix>history.bak
 *   <prefix>sessions        { v, list: [session summaries] }         + <prefix>sessions.bak
 *   <prefix>session.<id>    one session                              + .bak while the session is unfinished
 *   <prefix>plan  <prefix>activity ({ "YYYY-MM-DD": answers })  <prefix>custom ({ v, sets: [...] })
 * Writes are write-through (one setItem per change, previous good value copied to .bak first). A value that
 * does not parse is restored from .bak; a lost session index is rebuilt by scanning <prefix>session.* keys.
 * To change the stored shape: bump SCHEMA and add a function to MIGRATIONS (see below).
 */
(function (root) {
  "use strict";
  var E = (typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : {}).TB_EXAM;   // this page's exam settings (<page>/exam.js, written by _tools/exam-prep/build.mjs)

  const PREFIX = E.prefix;
  const SCHEMA = 1;
  // MIGRATIONS[n] upgrades stored data from schema n to n + 1. It receives { get, set, remove, keys } working on
  // raw strings. Runs once, in order, when an instance starts on older data.
  const MIGRATIONS = {};
  const K = {
    meta: PREFIX + "meta", settings: PREFIX + "settings", history: PREFIX + "history", sessions: PREFIX + "sessions",
    session: PREFIX + "session.", plan: PREFIX + "plan", activity: PREFIX + "activity", custom: PREFIX + "custom"
  };

  // Built-in exams. A manifest may declare more in manifest.steps ([{ id, label, page }]); see stepIds() below.
  const STEPS = [E.id];
  const STEP_RE = /^[a-z][a-z0-9]{2,15}$/;
  const SYSTEMS = Object.keys(E.systems);
  const DISCIPLINES = Object.keys(E.types);
  const QSTATUS = ["draft-ai", "physician-reviewed"];
  const MODES = ["tutor", "timed", "exam"];
  const POOLS = ["all", "unused", "incorrect", "missed", "flagged", "due", "correct"];
  const CAUSES = ["knowledge", "misread", "timing", "changed-answer", "guess"];
  const LABELS = {
    step: { [E.id]: E.name },
    system: E.systems,
    discipline: E.types,
    difficulty: { 1: "Easier", 2: "Moderate", 3: "Harder" },
    confidence: { 1: "Guessing", 2: "Fairly sure", 3: "Certain" },
    errorCause: { knowledge: "Did not know it", misread: "Misread the question", timing: "Ran out of time", "changed-answer": "Changed from the right answer", guess: "Guessed" },
    mode: { tutor: "Tutor", timed: "Timed", exam: "Exam simulation" },
    pool: { all: "All questions", unused: "Unused", incorrect: "Wrong on my last try", missed: "Ever answered wrong", flagged: "Flagged", due: "Due for review", correct: "Correct" }
  };
  const SETTING_DEFAULTS = {
    theme: "auto", fontScale: 1, timeMultiplier: 1, secondsPerQuestion: E.pace, confidencePrompt: true, showGlossary: true,
    units: "us", dailyGoal: 20, keyboardShortcuts: true, reducedMotion: "auto", showTimer: true, showPace: true, easyRead: false
  };
  const SETTING_CHECKS = {
    theme: (v) => ["auto", "light", "dark", "contrast"].includes(v),
    fontScale: (v) => isNum(v) && v >= 0.9 && v <= 1.5,
    timeMultiplier: (v) => [1, 1.25, 1.5, 2].includes(v),
    secondsPerQuestion: (v) => isNum(v) && v >= 30 && v <= 600,
    confidencePrompt: isBool, showGlossary: isBool, keyboardShortcuts: isBool, showTimer: isBool, showPace: isBool, easyRead: isBool,
    units: (v) => v === "us" || v === "si",
    dailyGoal: (v) => Number.isInteger(v) && v >= 1 && v <= 500,
    reducedMotion: (v) => ["auto", "on", "off"].includes(v)
  };
  const LADDER = [7, 16, 35, 80, 180];
  const MAX_ATTEMPTS = 8;
  const STAMPS = ["flagAt", "noteAt", "causeAt", "resetAt"];   // per-question change times (ms), see mergeEntry
  const MAX_GONE = 1000;
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const ID_RE = /^[a-z0-9][a-z0-9-]{2,40}$/;
  const SID_RE = /^[A-Za-z0-9_-]{1,40}$/;
  const MESSAGES = {
    "not-found": "That test no longer exists on this device.",
    finished: "This test is already finished.",
    "not-in-session": "That question is not part of this test.",
    locked: "This answer has already been submitted.",
    "block-locked": "That block is closed and cannot be reopened.",
    "block-not-open": "That block has not started yet.",
    "bad-choice": "That is not one of the answer choices.",
    "no-answer": "Choose an answer first.",
    "not-tutor": "Answers are checked at the end in this mode.",
    "not-exam": "This only applies to exam simulations.",
    "exam-no-pause": "Exam simulations run without pausing. Use break time between blocks.",
    "bank-not-loaded": "The question bank has not loaded yet.",
    "no-questions": "No questions match those choices.",
    "no-exam-config": "There is no exam layout for that step.",
    invalid: "That data is not in the expected format.",
    quota: "This browser's storage is full, so the change could not be saved. Export a backup and free some space.",
    storage: "The browser refused to save. Your work is kept only while this tab stays open.",
    internal: "Something went wrong inside the practice app."
  };

  // ---------- small helpers ----------
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function isBool(v) { return typeof v === "boolean"; }
  function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
  function isStr(v, min) { return typeof v === "string" && v.trim().length >= (min === undefined ? 1 : min); }
  function own(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); }
  function get(o, k) { return own(o, k) ? o[k] : undefined; }
  function dict(src) { const d = Object.create(null); if (isObj(src)) for (const k of Object.keys(src)) d[k] = src[k]; return d; }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function arr(v) { return v === undefined || v === null || v === "" ? [] : Array.isArray(v) ? v : [v]; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function p2(n) { return (n < 10 ? "0" : "") + n; }
  function r4(n) { return Math.round(n * 10000) / 10000; }
  function fail(code, message, extra) { return Object.assign({ ok: false, error: code, message: message || MESSAGES[code] || code }, extra || {}); }

  function dayKey(ts) { const d = new Date(ts); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  // null for anything that is not a real calendar day ("2027-02-31" does not silently become 3 March).
  function parseDay(k) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k);
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
  }
  function addDays(k, n) { const d = parseDay(k); d.setDate(d.getDate() + n); return dayKey(d.getTime()); }
  function dayDiff(a, b) {
    const x = parseDay(a), y = parseDay(b);
    return Math.round((Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) - Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / 864e5);
  }
  function isoWeek(ts) {
    const d = new Date(ts), t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    const y = t.getUTCFullYear();
    return y + "-W" + p2(Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7));
  }
  function wilson(correct, n) {
    if (!n) return null;
    const z = 1.96, z2 = z * z, p = correct / n, den = 1 + z2 / n;
    const centre = (p + z2 / (2 * n)) / den, half = (z * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n))) / den;
    return [r4(Math.max(0, centre - half)), r4(Math.min(1, centre + half))];
  }
  function ratio(c, n) { return n ? r4(c / n) : null; }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(list, rnd) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  // Re-order so that the same system does not come twice in a row where that can be avoided.
  function interleave(qs) {
    const groups = [], bySys = Object.create(null);
    for (const q of qs) { if (!bySys[q.system]) { bySys[q.system] = { sys: q.system, items: [], pos: 0 }; groups.push(bySys[q.system]); } bySys[q.system].items.push(q); }
    const out = []; let last = null;
    while (out.length < qs.length) {
      let best = null;
      for (const g of groups) {
        const left = g.items.length - g.pos;
        if (!left || g.sys === last) continue;
        if (!best || left > best.items.length - best.pos) best = g;
      }
      if (!best) best = groups.find((g) => g.pos < g.items.length);
      out.push(best.items[best.pos++]); last = best.sys;
    }
    return out;
  }
  function memoryStorage() {
    let m = Object.create(null);
    return {
      getItem: (k) => (k in m ? m[k] : null),
      setItem: (k, v) => { m[k] = String(v); },
      removeItem: (k) => { delete m[k]; },
      key: (i) => { const ks = Object.keys(m); return i < ks.length ? ks[i] : null; },
      get length() { return Object.keys(m).length; }
    };
  }
  function defaultStorage() {
    try {
      const ls = root && root.localStorage;
      if (ls) { const probe = PREFIX + "probe"; ls.setItem(probe, "1"); ls.removeItem(probe); return { storage: ls, kind: "localStorage" }; }
    } catch (e) { /* private mode or blocked: fall through */ }
    return { storage: memoryStorage(), kind: "memory" };
  }
  function defaultFetchJson(url) {
    if (typeof fetch !== "function") return Promise.reject(new Error("fetch is not available"));
    return fetch(url, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  }
  function isQuota(e) {
    return !!e && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED" || e.code === 22 || e.code === 1014);
  }

  // Port of validateQuestion from tests/check-qbank.mjs. Returns a list of problems (empty = valid).
  function validateQuestion(q, steps) {
    const e = [];
    steps = Array.isArray(steps) ? steps : STEPS;
    if (!isObj(q)) return ["not an object"];
    if (!isStr(q.id) || !ID_RE.test(q.id)) e.push("id must match [a-z0-9-]{3,41}");
    if (!steps.includes(q.step)) e.push('step "' + q.step + '"');
    if (!SYSTEMS.includes(q.system)) e.push('system "' + q.system + '"');
    if (!DISCIPLINES.includes(q.discipline)) e.push('discipline "' + q.discipline + '"');
    if (!isStr(q.topic, 3) || q.topic.length > 70) e.push("topic (3-70 chars)");
    if (![1, 2, 3].includes(q.difficulty)) e.push("difficulty must be 1, 2 or 3");
    if (!Array.isArray(q.tags) || q.tags.some((t) => typeof t !== "string" || !/^[a-z0-9-]{2,30}$/.test(t))) e.push("tags must be an array of kebab-case strings");
    if (!isStr(q.stem, 120)) e.push("stem too short (min 120 chars)");
    if (!isStr(q.lead, 15) || !/[?:]$/.test(q.lead.trim())) e.push("lead must be a question ending in ? or :");
    if (q.table !== undefined) {
      const t = q.table;
      if (!t || !Array.isArray(t.headers) || !Array.isArray(t.rows) || t.rows.some((r) => !Array.isArray(r) || r.length !== t.headers.length)) e.push("table needs headers[] and rows[][] of equal width");
    }
    const ch = q.choices;
    if (!Array.isArray(ch) || ch.length < 4 || ch.length > 8) e.push("4-8 choices required");
    else {
      ch.forEach((c, i) => {
        if (!c || c.id !== "ABCDEFGH"[i]) e.push("choice " + i + ' id must be "' + "ABCDEFGH"[i] + '"');
        if (!c || !isStr(c.text)) e.push("choice " + i + " text missing");
      });
      if (new Set(ch.map((c) => String((c && c.text) || "").trim().toLowerCase())).size !== ch.length) e.push("duplicate choice text");
      if (!lettersOk(q.answer, ch)) e.push('answer "' + q.answer + '" is not a choice id');
      const ex = q.explanation;
      if (!isObj(ex)) e.push("explanation missing");
      else {
        if (!isStr(ex.summary, 30)) e.push("explanation.summary (educational objective, min 30 chars)");
        if (!isStr(ex.correct, 150)) e.push("explanation.correct too short (min 150 chars)");
        if (!isStr(ex.pearl, 20)) e.push("explanation.pearl missing");
        if (ex.imgNote !== undefined && !isStr(ex.imgNote, 20)) e.push("explanation.imgNote too short");
        if (ex.highYield !== undefined) {
          const hy = ex.highYield;
          if (!Array.isArray(hy) || hy.length < 3 || hy.length > 6) e.push("explanation.highYield must be an array of 3-6 points");
          else {
            hy.forEach((x, i) => { if (!isStr(x, 15) || x.length > 240) e.push("explanation.highYield[" + i + "] must be 15-240 characters"); });
            if (new Set(hy.map((x) => String(x).trim().toLowerCase())).size !== hy.length) e.push("explanation.highYield has duplicate points");
          }
        }
        if (ex.mnemonic !== undefined) {
          const mn = ex.mnemonic;
          if (!mn || typeof mn !== "object") e.push("explanation.mnemonic must be an object");
          else {
            if (!["acronym", "phrase", "image", "story", "rule", "contrast"].includes(mn.type)) e.push("explanation.mnemonic.type must be acronym, phrase, image, story, rule or contrast");
            if (!["classic", "original"].includes(mn.source)) e.push("explanation.mnemonic.source must be classic or original");
            if (!isStr(mn.text, 2) || mn.text.length > 90) e.push("explanation.mnemonic.text must be 2-90 characters");
            if (mn.type === "acronym") {
              if (!Array.isArray(mn.meaning) || mn.meaning.length < 2 || mn.meaning.some((m) => !isStr(m, 2) || m.length > 120)) e.push("an acronym mnemonic needs meaning[] with one entry per letter");
              else if (isStr(mn.text)) {
                const letters = mn.text.toUpperCase().replace(/[^A-Z0-9]/g, "");
                const initials = mn.meaning.map((m) => (m.match(/[A-Za-z0-9]/) || [""])[0].toUpperCase()).join("");
                if (letters !== initials) e.push('mnemonic "' + mn.text + '" does not match the first letters of its meaning entries (' + initials + ")");
              }
            } else if (!isStr(mn.meaning, 15) || mn.meaning.length > 400) e.push("a " + mn.type + " mnemonic needs meaning as a 15-400 character explanation");
            if (mn.note !== undefined && (!isStr(mn.note, 5) || mn.note.length > 200)) e.push("explanation.mnemonic.note must be 5-200 characters");
          }
        }
        const d = isObj(ex.distractors) ? ex.distractors : {};
        for (const c of ch) if (c && !inAnswer(q, c.id) && !isStr(get(d, c.id), 25)) e.push("explanation.distractors." + c.id + " missing or too short");
        for (const k of Object.keys(d)) if (!ch.some((c) => c && c.id === k) || inAnswer(q, k)) e.push("explanation.distractors." + k + " is not a wrong choice");
      }
    }
    if (q.glossary !== undefined && (!Array.isArray(q.glossary) || q.glossary.some((g) => !g || !isStr(g.term) || !isStr(g.plain)))) e.push("glossary entries need term + plain");
    else if (q.glossary && isStr(q.stem) && isStr(q.lead)) for (const g of q.glossary) if (!(q.stem + " " + q.lead).toLowerCase().includes(g.term.toLowerCase())) e.push('glossary term "' + g.term + '" does not appear in the stem');
    if (!Array.isArray(q.refs) || q.refs.length < 1 || q.refs.some((r) => !isStr(r, 5))) e.push('refs needs at least one "what to review" string');
    if (!QSTATUS.includes(q.status)) e.push('status "' + q.status + '"');
    let blob = "";
    try { blob = JSON.stringify(q); } catch (x) { e.push("not serialisable"); }
    if (/<[a-z/][^>]*>/i.test(blob)) e.push("contains HTML markup (plain text only)");
    if (/\b(uworld|amboss|kaplan(?![- ]meier)|first aid for the usmle|nbme form|usmle-rx|boards and beyond|pathoma|sketchy)\b/i.test(blob)) e.push("names a commercial prep product");
    return e;
  }
  // An answer is one letter ("C") or, for select-all-that-apply, two or more different letters in order ("ACE").
  function lettersOk(v, ch) { return typeof v === "string" && /^[A-H]{1,8}$/.test(v) && v.split("").every((x, i, a) => (!i || a[i - 1] < x) && (!ch || ch.some((c) => c && c.id === x))); }
  const inAnswer = (q, id) => typeof q.answer === "string" && q.answer.includes(id);
  // Minimum a question needs for the app to run it (bank files are fully validated in CI, not on every load).
  function usable(q) {
    return isObj(q) && typeof q.id === "string" && ID_RE.test(q.id) && typeof q.stem === "string" && typeof q.lead === "string" &&
      Array.isArray(q.choices) && q.choices.length >= 2 && q.choices.every((c) => c && typeof c.id === "string" && typeof c.text === "string") &&
      (q.choices.some((c) => c.id === q.answer) || lettersOk(q.answer, q.choices)) && Array.isArray(q.tags || []);
  }

  function schedule(prev, correct, confidence, at) {
    let stage = 0, days = 1;
    if (correct && confidence === 1) days = 3;
    else if (correct) { const s = prev && isNum(prev.stage) ? prev.stage : 0; days = LADDER[Math.min(s, LADDER.length - 1)]; stage = s + 1; }
    return { stage: stage, intervalDays: days, due: addDays(dayKey(at), days), last: at };
  }

  // ============================================================================================================
  function create(options) {
    options = options || {};
    let storageKind = "custom", storage = options.storage;
    if (!storage) { const d = defaultStorage(); storage = d.storage; storageKind = d.kind; }
    const now = typeof options.now === "function" ? options.now : function () { return Date.now(); };
    const fetchJson = typeof options.fetchJson === "function" ? options.fetchJson : defaultFetchJson;
    const dataPath = typeof options.dataPath === "string" ? options.dataPath : E.data;
    const random = typeof options.random === "function" ? options.random : Math.random;

    const lastGood = Object.create(null);
    const diag = { recovered: [], lost: [], lastError: null };
    const listeners = [];
    let S = {};          // caches: settings, history, index, sessions{}, plan, activity, custom
    let bankState = null, bankPromise = null, fileOf = Object.create(null), idCounter = 0;

    // ---------- exams ("steps") ----------
    // The built-in list, plus any exam the loaded manifest declares in manifest.steps. Views read the list from
    // taxonomy().steps, so a new exam needs data only (manifest.steps + question files + optional exam config).
    function manifestSteps() {
      const m = bankState && bankState.manifest;
      return m && Array.isArray(m.steps) ? m.steps.filter((x) => isObj(x) && typeof x.id === "string" && STEP_RE.test(x.id)) : [];
    }
    function stepIds() { const out = STEPS.slice(); for (const x of manifestSteps()) if (!out.includes(x.id)) out.push(x.id); return out; }
    function isStep(id) { return typeof id === "string" && (STEPS.includes(id) || manifestSteps().some((x) => x.id === id)); }
    function stepMeta(id) { return manifestSteps().find((x) => x.id === id) || null; }

    // ---------- storage primitives ----------
    function rawGet(key) { try { const v = storage.getItem(key); return typeof v === "string" ? v : null; } catch (e) { return null; } }
    function rawSet(key, str) { try { storage.setItem(key, str); return null; } catch (e) { return isQuota(e) ? "quota" : "storage"; } }
    function rawDel(key) { try { storage.removeItem(key); } catch (e) { /* nothing to do */ } delete lastGood[key]; }
    function listKeys() {
      try {
        if (typeof storage.length === "number" && typeof storage.key === "function") {
          const out = [];
          for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (typeof k === "string" && k.indexOf(PREFIX) === 0) out.push(k); }
          return out;
        }
      } catch (e) { /* fall through */ }
      return null;
    }
    function parse(raw, check) {
      if (raw === null || raw === undefined) return undefined;
      try { const v = JSON.parse(raw); return v !== null && typeof v === "object" && (!check || check(v)) ? v : undefined; } catch (e) { return undefined; }
    }
    function read(key, check, useBak) {
      const raw = rawGet(key), v = parse(raw, check);
      if (v !== undefined) { lastGood[key] = raw; return v; }
      if (useBak) {
        const braw = rawGet(key + ".bak"), b = parse(braw, check);
        if (b !== undefined) { diag.recovered.push(key); rawSet(key, braw); lastGood[key] = braw; return b; }
      }
      if (raw !== null) diag.lost.push(key);
      return undefined;
    }
    function freeSpace() {
      const keys = listKeys() || [K.history + ".bak", K.sessions + ".bak"];
      for (const k of keys) if (/\.bak$/.test(k)) { try { storage.removeItem(k); } catch (e) { /* ignore */ } }
    }
    function write(key, value, useBak) {
      let str;
      try { str = JSON.stringify(value); } catch (e) { return fail("internal", null, { persisted: false }); }
      if (useBak && lastGood[key] && lastGood[key] !== str) rawSet(key + ".bak", lastGood[key]);
      let err = rawSet(key, str);
      if (err === "quota") { freeSpace(); err = rawSet(key, str); }
      if (err) { diag.lastError = { key: key, error: err, at: now() }; return fail(err, null, { persisted: false }); }
      lastGood[key] = str;
      return { ok: true };
    }
    function firstFail() { for (let i = 0; i < arguments.length; i++) if (arguments[i] && arguments[i].ok === false) return arguments[i]; return null; }
    function done(extra) {
      const results = Array.prototype.slice.call(arguments, 1), f = firstFail.apply(null, results);
      return f ? Object.assign({}, extra || {}, f) : Object.assign({ ok: true }, extra || {});
    }
    function emit(type) { for (const fn of listeners.slice()) { try { fn({ type: type }); } catch (e) { /* a listener must not break saving */ } } }
    function safe(fn) { return function () { try { return fn.apply(null, arguments); } catch (e) { return fail("internal", null, { detail: String(e && e.message || e) }); } }; }

    function migrate() {
      const meta = read(K.meta, (v) => isNum(v.schema), false);
      if (!meta) { write(K.meta, { schema: SCHEMA, createdAt: now() }); return; }
      let v = meta.schema;
      if (v >= SCHEMA) return;
      const io = { get: rawGet, set: rawSet, remove: rawDel, keys: listKeys };
      while (v < SCHEMA) { if (typeof MIGRATIONS[v] === "function") MIGRATIONS[v](io); v++; }
      write(K.meta, Object.assign({}, meta, { schema: SCHEMA, migratedAt: now() }));
    }
    try { migrate(); } catch (e) { /* never block start-up on bookkeeping */ }

    // ---------- state loaders ----------
    function settings() {
      if (!S.settings) {
        const stored = read(K.settings, isObj, false) || {}, s = Object.assign({}, SETTING_DEFAULTS);
        for (const k of Object.keys(SETTING_DEFAULTS)) if (own(stored, k) && SETTING_CHECKS[k](stored[k])) s[k] = stored[k];
        S.settings = s;
      }
      return S.settings;
    }
    function cleanEntry(e) {
      if (!isObj(e)) return null;
      const attempts = (Array.isArray(e.attempts) ? e.attempts : []).filter((a) => isObj(a) && isNum(a.at) && typeof a.correct === "boolean").map((a) => ({
        at: a.at, selected: typeof a.selected === "string" ? a.selected.slice(0, 8) : null, correct: a.correct, ms: isNum(a.ms) && a.ms >= 0 ? Math.round(a.ms) : 0,
        confidence: [1, 2, 3].includes(a.confidence) ? a.confidence : null, sessionId: typeof a.sessionId === "string" ? a.sessionId.slice(0, 40) : null,
        mode: MODES.includes(a.mode) ? a.mode : "tutor", change: ["wrong-to-right", "right-to-wrong", "wrong-to-wrong"].includes(a.change) ? a.change : null,
        timed: typeof a.timed === "boolean" ? a.timed : a.mode === "timed" || a.mode === "exam"
      })).sort((a, b) => a.at - b.at).slice(-MAX_ATTEMPTS);
      const out = { attempts: attempts, n: Math.max(isNum(e.n) ? Math.floor(e.n) : 0, attempts.length) };
      if (out.n > 0) {
        const f = isObj(e.first) && isNum(e.first.at) && typeof e.first.correct === "boolean" ? e.first : attempts[0];
        if (!f) { out.n = 0; } else {
          out.first = { at: f.at, correct: f.correct, ms: isNum(f.ms) ? f.ms : 0, confidence: [1, 2, 3].includes(f.confidence) ? f.confidence : null, mode: MODES.includes(f.mode) ? f.mode : "tutor", change: f.change || null, timed: typeof f.timed === "boolean" ? f.timed : f.mode === "timed" || f.mode === "exam" };
          out.firstAttemptCorrect = out.first.correct;
          out.repeatN = clamp(isNum(e.repeatN) ? Math.floor(e.repeatN) : out.n - 1, 0, 1e6);
          out.repeatCorrect = clamp(isNum(e.repeatCorrect) ? Math.floor(e.repeatCorrect) : 0, 0, out.repeatN);
          if (isObj(e.sr) && typeof e.sr.due === "string" && DAY_RE.test(e.sr.due) && parseDay(e.sr.due)) out.sr = { stage: isNum(e.sr.stage) ? e.sr.stage : 0, intervalDays: isNum(e.sr.intervalDays) ? e.sr.intervalDays : 1, due: e.sr.due, last: isNum(e.sr.last) ? e.sr.last : f.at };
        }
      }
      if (e.flag === true) out.flag = true;
      if (isStr(e.note)) out.note = e.note.slice(0, 4000);
      if (CAUSES.includes(e.cause)) out.cause = e.cause;
      // When the mark, note, cause or a reset last changed (ms). Kept even when the value itself is gone, so a
      // removal on one device can win over an older copy from another (see mergeEntry).
      let stamped = false;
      for (const k of STAMPS) if (isNum(e[k]) && e[k] > 0) { out[k] = Math.floor(e[k]); stamped = true; }
      return out.n || out.flag || out.note || stamped ? out : null;
    }
    function hist() {
      if (!S.history) {
        const stored = read(K.history, (v) => isObj(v.q), true), q = Object.create(null);
        if (stored) for (const id of Object.keys(stored.q)) { const e = cleanEntry(stored.q[id]); if (e) q[id] = e; }
        S.history = { v: 1, q: q, gone: cleanGone(stored && stored.gone) };
      }
      return S.history;
    }
    function saveHist() { return write(K.history, hist(), true); }
    function entry(qid) { return hist().q[qid]; }
    function entryFor(qid) { const h = hist(); return h.q[qid] || (h.q[qid] = { attempts: [], n: 0 }); }
    function prune(qid) { const e = entry(qid); if (e && !e.n && !e.flag && !e.note && !STAMPS.some((k) => e[k])) delete hist().q[qid]; }
    // Deleted tests: { sessionId: deletedAt }. Travels in a backup so a merge does not bring a deleted test back.
    function cleanGone(g) {
      const out = Object.create(null);
      if (isObj(g)) for (const id of Object.keys(g)) if (SID_RE.test(id) && isNum(g[id]) && g[id] > 0) out[id] = Math.floor(g[id]);
      const ids = Object.keys(out);
      if (ids.length > MAX_GONE) { ids.sort((x, y) => out[x] - out[y]); for (const id of ids.slice(0, ids.length - MAX_GONE)) delete out[id]; }
      return out;
    }
    function markGone(sid) { const h = hist(); h.gone[sid] = now(); h.gone = cleanGone(h.gone); }
    function activity() {
      if (!S.activity) {
        const stored = read(K.activity, isObj, false), a = Object.create(null);
        if (stored) for (const k of Object.keys(stored)) if (DAY_RE.test(k) && parseDay(k) && isNum(stored[k]) && stored[k] > 0) a[k] = Math.floor(stored[k]);
        S.activity = a;
      }
      return S.activity;
    }
    function saveActivity() {
      const a = activity(), keys = Object.keys(a).sort();
      while (keys.length > 800) delete a[keys.shift()];
      return write(K.activity, a, false);
    }
    function plan() {
      if (S.plan === undefined) { const p = read(K.plan, isObj, false); S.plan = p ? cleanPlan(p) : null; }
      return S.plan;
    }
    function cleanPlan(p) {
      if (!isObj(p)) return null;
      return {
        step: STEPS.includes(p.step) || (typeof p.step === "string" && STEP_RE.test(p.step) && (!bankState || isStep(p.step))) ? p.step : null,
        examDate: typeof p.examDate === "string" && DAY_RE.test(p.examDate) && parseDay(p.examDate) ? p.examDate : null,
        daysPerWeek: Number.isInteger(p.daysPerWeek) && p.daysPerWeek >= 1 && p.daysPerWeek <= 7 ? p.daysPerWeek : 6,
        dailyGoal: Number.isInteger(p.dailyGoal) && p.dailyGoal >= 1 && p.dailyGoal <= 500 ? p.dailyGoal : null,
        createdAt: isNum(p.createdAt) ? p.createdAt : now(),
        // Optional timeline fields (not shown in this exam views): a plain record, never used in any calculation.
        eligibilityEnd: typeof p.eligibilityEnd === "string" && DAY_RE.test(p.eligibilityEnd) && parseDay(p.eligibilityEnd) ? p.eligibilityEnd : null,
        attemptsUsed: Number.isInteger(p.attemptsUsed) && p.attemptsUsed >= 0 && p.attemptsUsed <= 4 ? p.attemptsUsed : null,
        timelineNotes: typeof p.timelineNotes === "string" ? p.timelineNotes.replace(/\r\n?/g, "\n").slice(0, 1000) : ""
      };
    }
    function custom() {
      if (!S.custom) {
        const stored = read(K.custom, (v) => Array.isArray(v.sets), false);
        S.custom = { v: 1, sets: stored ? stored.sets.filter((s) => isObj(s) && typeof s.id === "string" && Array.isArray(s.questions)) : [] };
      }
      return S.custom;
    }

    // ---------- sessions: storage ----------
    function validSession(v) { return typeof v.id === "string" && SID_RE.test(v.id) && Array.isArray(v.qids) && MODES.includes(v.mode); }
    function hydrate(s) {
      s.items = dict(s.items); s.key = dict(s.key);
      if (!isObj(s.timer)) s.timer = { limitMs: null, remainingMs: null, elapsedMs: 0, multiplier: 1, savedAt: s.createdAt || 0 };
      if (!["active", "paused", "finished"].includes(s.status)) s.status = "active";
      if (!isNum(s.position)) s.position = 0;
      if (s.mode === "exam" && !(isObj(s.exam) && Array.isArray(s.exam.blocks) && s.exam.blocks.length)) s.exam = null;
      // Sessions saved before the timer became its own choice: tutor ran without a clock, timed and exam with one.
      if (typeof s.timed !== "boolean") s.timed = s.mode === "exam" || s.mode === "timed" || s.timer.limitMs != null;
      if (s.mode === "exam") s.timed = true;
      return s;
    }
    function loadSession(id) {
      if (typeof id !== "string" || !SID_RE.test(id)) return null;
      if (!S.sessions) S.sessions = Object.create(null);
      if (S.sessions[id]) return S.sessions[id];
      const s = read(K.session + id, (v) => validSession(v) && v.id === id, true);
      if (!s) return null;
      return (S.sessions[id] = hydrate(s));
    }
    function summary(s) {
      const o = { id: s.id, label: s.label, mode: s.mode, timed: !!s.timed, step: s.step || null, status: s.status, createdAt: s.createdAt, finishedAt: s.finishedAt || null, count: s.qids.length };
      if (s.status === "finished" && s.result) { o.answered = s.result.answered; o.correct = s.result.correct; o.firstN = s.result.firstAttempt.n; o.firstCorrect = s.result.firstAttempt.correct; }
      return o;
    }
    function index() {
      if (!S.index) {
        let idx = read(K.sessions, (v) => Array.isArray(v.list), true);
        if (idx) idx.list = idx.list.filter((e) => isObj(e) && typeof e.id === "string" && SID_RE.test(e.id));
        else {
          // Index missing or unreadable: rebuild it from the session keys themselves.
          idx = { v: 1, list: [] };
          const seen = Object.create(null);
          for (const k of listKeys() || []) {
            if (k.indexOf(K.session) !== 0) continue;
            const id = k.slice(K.session.length).replace(/\.bak$/, "");
            if (seen[id]) continue;
            seen[id] = true;
            const s = loadSession(id);
            if (s) idx.list.push(summary(s));
          }
          if (idx.list.length) { S.index = idx; write(K.sessions, idx, true); }
        }
        S.index = idx;
      }
      return S.index;
    }
    function saveIndexFor(s) {
      const idx = index(), sum = summary(s), i = idx.list.findIndex((e) => e.id === s.id);
      if (i < 0) idx.list.push(sum);
      else { if (JSON.stringify(idx.list[i]) === JSON.stringify(sum)) return { ok: true }; idx.list[i] = sum; }
      return write(K.sessions, idx, true);
    }
    function saveSession(s) {
      const r = write(K.session + s.id, s, s.status !== "finished");
      if (r.ok && s.status === "finished") { try { storage.removeItem(K.session + s.id + ".bak"); } catch (e) { /* ignore */ } }
      return r;
    }
    function openSession(sid) {
      const s = loadSession(sid);
      if (!s) return { err: fail("not-found") };
      if (s.status === "finished") return { err: fail("finished") };
      return { s: s };
    }
    function lockState(s, qid) {
      const i = s.qids.indexOf(qid);
      if (i < 0) return "not-in-session";
      if (s.exam) {
        const b = s.exam.blocks.findIndex((x) => i >= x.start && i < x.end);
        if (b < s.exam.blockIndex || (b === s.exam.blockIndex && s.exam.blocks[b].status === "done")) return "block-locked";
        if (b > s.exam.blockIndex) return "block-not-open";
      }
      const it = s.items[qid];
      if (it && it.submitted) return "locked";
      return null;
    }
    function item(s, qid) { return s.items[qid] || (s.items[qid] = { selected: null, first: null, changes: 0, elapsedMs: 0, confidence: null }); }

    // ---------- bank ----------
    function addToBank(b, q, file) {
      if (!usable(q)) { b.errors.push({ file: file, message: "skipped a malformed question" + (q && typeof q.id === "string" ? " (" + q.id.slice(0, 41) + ")" : "") }); return false; }
      if (b.byId[q.id]) { b.errors.push({ file: file, message: "duplicate id " + q.id + " skipped" }); return false; }
      if (poolOverrides[q.id] && String(file).indexOf("custom:") !== 0) { poolOriginals[q.id] = q; q = poolOverrides[q.id]; }
      b.byId[q.id] = q; b.questions.push(q); fileOf[q.id] = file;
      return true;
    }
    // An exam simulation follows the published content outline: each subject gets its share of the questions
    // (largest remainder), unseen questions first; a subject with too few leaves its places to the others.
    function drawByOutline(cands, n, step, draw) {
      const bp = bankState && bankState.manifest && bankState.manifest.blueprint, areas = bp && bp[step] && bp[step].areas;
      if (!Array.isArray(areas) || !areas.length) return draw(cands, n);
      const rows = areas.map((a) => ({ w: (a.min + a.max) / 2, qs: cands.filter((q) => a.systems.includes(q.system)) })).filter((r) => r.qs.length && r.w > 0);
      const total = rows.reduce((x, r) => x + r.w, 0);
      if (!total) return draw(cands, n);
      for (const r of rows) { r.exact = n * r.w / total; r.take = Math.floor(r.exact); }
      let left = n - rows.reduce((x, r) => x + r.take, 0);
      for (const r of rows.slice().sort((a, b) => (b.exact - b.take) - (a.exact - a.take))) if (left > 0) { r.take++; left--; }
      const out = [], have = new Set();
      for (const r of rows) for (const q of draw(r.qs, r.take)) { out.push(q); have.add(q.id); }
      if (out.length < n) out.push(...draw(cands.filter((q) => !have.has(q.id)), n - out.length));
      return out;
    }
    // ---------- pool hooks (see 10.) ----------
    let poolOverrides = Object.create(null), poolOriginals = Object.create(null), poolExclude = new Set();
    function setPool(p) {
      p = isObj(p) ? p : {};
      let changed = false;
      if (Array.isArray(p.exclude)) {
        const next = new Set(p.exclude.filter((x) => typeof x === "string"));
        if (next.size !== poolExclude.size || [...next].some((x) => !poolExclude.has(x))) changed = true;
        poolExclude = next;
      }
      if (isObj(p.overrides)) {
        const next = Object.create(null);
        for (const id of Object.keys(p.overrides)) { const q = p.overrides[id]; if (usable(q) && q.id === id) next[id] = q; }
        poolOverrides = next;
        if (bankState) {
          bankState.questions.forEach((q, i) => {
            if (String(fileOf[q.id]).indexOf("custom:") === 0) return;
            const want = next[q.id] || poolOriginals[q.id] || q;
            if (want === q) return;
            if (!poolOriginals[q.id]) poolOriginals[q.id] = q;
            if (!next[q.id]) delete poolOriginals[q.id];
            bankState.questions[i] = want; bankState.byId[q.id] = want; changed = true;
          });
        }
      }
      if (changed) emit("bank");
      return { ok: true, changed: changed };
    }
    const backupParts = Object.create(null);
    function extExport() {
      const out = {};
      for (const k of Object.keys(backupParts)) { try { const v = backupParts[k].exportData(); if (v !== undefined) out[k] = clone(v); } catch (e) { /* skip that part */ } }
      return out;
    }
    function extImport(ext, merge) {
      if (!isObj(ext)) return;
      for (const k of Object.keys(backupParts)) { if (own(ext, k)) { try { backupParts[k].importData(ext[k], { merge: merge }); } catch (e) { /* skip that part */ } } }
    }
    function addCustomToBank(b) {
      for (const set of custom().sets) for (const q of set.questions) addToBank(b, q, "custom:" + set.id);
    }
    function loadBank(o) {
      if (bankPromise && !(o && o.force)) return bankPromise;
      const b = { questions: [], byId: Object.create(null), manifest: null, errors: [] };
      const p = Promise.resolve().then(() => fetchJson(typeof options.manifest === "string" ? options.manifest : E.manifest)).then((m) => {
        if (!isObj(m)) throw new Error("manifest is not an object");
        b.manifest = m;
        const files = (Array.isArray(m.files) ? m.files : []).filter((f) => isObj(f) && typeof f.file === "string" && /^[A-Za-z0-9._-]+\.json$/.test(f.file));
        return Promise.all(files.map((f) => Promise.resolve().then(() => fetchJson(dataPath + f.file)).then(
          (list) => ({ file: f.file, list: list }), (e) => ({ file: f.file, error: String((e && e.message) || e) }))));
      }, (e) => { b.errors.push({ file: "manifest.json", message: String((e && e.message) || e) }); return []; }).then((loaded) => {
        fileOf = Object.create(null);
        for (const f of loaded) {
          if (f.error) { b.errors.push({ file: f.file, message: f.error }); continue; }
          if (!Array.isArray(f.list)) { b.errors.push({ file: f.file, message: "not an array of questions" }); continue; }
          for (const q of f.list) {
            // a pool serves several exams: keep the questions written for this audience and file them under this exam
            if (isObj(q) && Array.isArray(q.exams)) { if (!q.exams.includes(E.audience)) continue; q.step = E.id; }
            addToBank(b, q, f.file);
          }
        }
        try { addCustomToBank(b); } catch (e) { b.errors.push({ file: "custom", message: String((e && e.message) || e) }); }
        bankState = b;
        S.plan = undefined;   // a plan for an exam declared only in the manifest is recognisable from now on
        emit("bank");
        return b;
      }).catch((e) => { b.errors.push({ file: "*", message: String((e && e.message) || e) }); bankState = b; return b; });
      bankPromise = p;
      return p;
    }
    function getQuestion(id) { return (bankState && typeof id === "string" && bankState.byId[id]) || null; }
    function files() {
      const out = [], m = bankState && bankState.manifest;
      const loaded = Object.create(null);
      if (bankState) for (const q of bankState.questions) { const k = fileOf[q.id]; loaded[k] = (loaded[k] || 0) + 1; }
      // count = questions really loaded from that file (falls back to the manifest number before the bank is in).
      if (m && Array.isArray(m.files)) for (const f of m.files) if (isObj(f) && typeof f.file === "string") out.push({ id: f.file, file: f.file, title: f.title || f.file, step: f.step || null, count: bankState ? loaded[f.file] || 0 : isNum(f.count) ? f.count : null, custom: false });
      for (const s of custom().sets) out.push({ id: "custom:" + s.id, file: null, title: s.name, step: null, count: s.questions.length, custom: true });
      return out;
    }
    function label(kind, id) {
      const t = LABELS[kind], v = t && get(t, String(id));
      if (v) return v;
      if (kind === "step") { const m = stepMeta(id); if (m && isStr(m.label)) return m.label.trim().slice(0, 40); }
      return id;
    }
    // Short name of a kind of test for labels and lists: when explanations show (mode) plus whether a clock runs.
    function modeLabel(mode, timed) {
      if (mode === "exam") return label("mode", "exam");
      if (mode === "timed") return timed === false ? "Untimed, answers at the end" : "Timed";
      return timed === true ? "Tutor, timed" : "Tutor";
    }
    function taxonomy() {
      const qs = bankState ? bankState.questions : [];
      const list = (kind, ids, field) => ids.map((id) => {
        const o = { id: id, label: label(kind, id) };
        if (field) {
          o.count = 0; o.customCount = 0;
          for (const q of qs) if (q[field] === id) { o.count++; if (String(fileOf[q.id]).indexOf("custom:") === 0) o.customCount++; }
          o.builtInCount = o.count - o.customCount;
        }
        return o;
      });
      const steps = list("step", stepIds(), "step");
      // page = the exam's own page, relative to the app ("step-3/"), when the manifest names one
      for (const o of steps) { const m = stepMeta(o.id); o.page = m && typeof m.page === "string" && /^[a-z0-9-]+\/$/.test(m.page) ? m.page : null; }
      return {
        steps: steps, systems: list("system", SYSTEMS, "system"), disciplines: list("discipline", DISCIPLINES, "discipline"),
        difficulties: list("difficulty", [1, 2, 3]), confidence: list("confidence", [1, 2, 3]), errorCauses: list("errorCause", CAUSES),
        modes: list("mode", MODES), pools: list("pool", POOLS)
      };
    }
    // Normalised exam layout for a step, or null when the manifest has none. A step may split into days:
    //   manifest.exam[step].days = [{ id, label, short, blocks, tag, tagLabel, items, blockSize?, blockSeconds?, breakSeconds? }]
    // Each day inherits blockSize / blockSeconds / breakSeconds from the step. `tag` names the question tag that day
    // draws from. Steps without `days` behave exactly as before.
    function examConfig(step, dayId) {
      const m = bankState && bankState.manifest, ex = m && isObj(m.exam) && typeof step === "string" ? get(m.exam, step) : null;
      if (!isObj(ex) || !(ex.blockSize >= 1) || !(ex.blockSeconds >= 1) || !(ex.blocks >= 1)) return null;
      const base = { step: step, label: isStr(ex.label) ? ex.label : label("step", step), blocks: Math.floor(ex.blocks), blockSize: Math.floor(ex.blockSize), blockSeconds: ex.blockSeconds,
        breakSeconds: isNum(ex.breakSeconds) && ex.breakSeconds >= 0 ? ex.breakSeconds : 0, note: isStr(ex.note) ? ex.note : "", excludes: isStr(ex.excludes) ? ex.excludes : "", days: [], day: null };
      const seen = Object.create(null);
      for (const d of Array.isArray(ex.days) ? ex.days : []) {
        if (!isObj(d) || typeof d.id !== "string" || !/^[a-z0-9-]{1,20}$/.test(d.id) || seen[d.id] || !(d.blocks >= 1)) continue;
        seen[d.id] = true;
        const tag = typeof d.tag === "string" && /^[a-z0-9-]{2,30}$/.test(d.tag) ? d.tag : null;
        let n = 0;
        if (tag) for (const q of bankState.questions) if (q.step === step && (q.tags || []).includes(tag)) n++;
        base.days.push({ id: d.id, label: isStr(d.label) ? d.label : d.id, short: isStr(d.short) ? d.short : isStr(d.label) ? d.label : d.id, tag: tag,
          tagLabel: isStr(d.tagLabel) ? d.tagLabel : null, blocks: Math.floor(d.blocks), blockSize: d.blockSize >= 1 ? Math.floor(d.blockSize) : base.blockSize,
          blockSeconds: d.blockSeconds >= 1 ? d.blockSeconds : base.blockSeconds, breakSeconds: isNum(d.breakSeconds) && d.breakSeconds >= 0 ? d.breakSeconds : base.breakSeconds,
          items: isNum(d.items) && d.items > 0 ? Math.floor(d.items) : null, count: n });
      }
      if (dayId !== undefined && dayId !== null && base.days.length) {
        // an unknown or missing day falls back to the first one: a step with days is always simulated one day at a time
        const d = base.days.find((x) => x.id === dayId) || base.days[0];
        base.day = d; base.blocks = d.blocks; base.blockSize = d.blockSize; base.blockSeconds = d.blockSeconds; base.breakSeconds = d.breakSeconds;
      }
      return base;
    }
    function normFilter(f) {
      f = isObj(f) ? f : {};
      return {
        step: isStep(f.step) ? f.step : null,
        systems: arr(f.systems !== undefined ? f.systems : f.system).filter((x) => typeof x === "string"),
        disciplines: arr(f.disciplines !== undefined ? f.disciplines : f.discipline).filter((x) => typeof x === "string"),
        tags: arr(f.tags !== undefined ? f.tags : f.tag).filter((x) => typeof x === "string"),
        difficulty: arr(f.difficulty).map(Number).filter((x) => [1, 2, 3].includes(x)),
        fileId: typeof f.fileId === "string" && f.fileId ? f.fileId : null,
        areas: arr(f.areas).map(parseAreaKey).filter(Boolean)
      };
    }
    // "system:cardio" | "discipline:pathology" ("subject:" is accepted for discipline) -> { kind, id } | null
    function parseAreaKey(x) {
      const m = typeof x === "string" ? /^(system|discipline|subject):([a-z0-9-]{1,40})$/.exec(x) : null;
      return m ? { kind: m[1] === "system" ? "system" : "discipline", id: m[2] } : null;
    }
    function isEmptyFilter(f) { return !f.step && !f.systems.length && !f.disciplines.length && !f.tags.length && !f.difficulty.length && !f.fileId && !f.areas.length; }
    function matches(q, f) {
      if (f.step && q.step !== f.step) return false;
      if (f.systems.length && !f.systems.includes(q.system)) return false;
      if (f.disciplines.length && !f.disciplines.includes(q.discipline)) return false;
      if (f.difficulty.length && !f.difficulty.includes(q.difficulty)) return false;
      if (f.tags.length && !(q.tags || []).some((t) => f.tags.includes(t))) return false;
      if (f.fileId && fileOf[q.id] !== f.fileId) return false;
      if (f.areas.length && !f.areas.some((a) => q[a.kind] === a.id)) return false;
      return true;
    }
    function lastAttempt(e) { return e && e.attempts.length ? e.attempts[e.attempts.length - 1] : null; }
    function statusOf(e) { if (!e || !e.n) return "unused"; const l = lastAttempt(e); return (l ? l.correct : e.firstAttemptCorrect) ? "correct" : "incorrect"; }
    function isDue(e, day) { return !!(e && e.n && e.sr && e.sr.due <= day); }
    // Wrong at least once, ever: the first attempt, a counted repeat, or a kept attempt was wrong.
    function everWrong(e) {
      if (!e || !e.n) return false;
      if (e.firstAttemptCorrect === false || (e.first && e.first.correct === false)) return true;
      if ((e.repeatN || 0) > (e.repeatCorrect || 0)) return true;
      return e.attempts.some((a) => !a.correct);
    }
    function inPool(qid, pool, day) {
      const e = entry(qid);
      switch (pool) {
        case "unused": return !e || !e.n;
        case "incorrect": return statusOf(e) === "incorrect";
        case "missed": return everWrong(e);
        case "correct": return statusOf(e) === "correct";
        case "flagged": return !!(e && e.flag);
        case "due": return isDue(e, day);
        default: return true;
      }
    }
    function counts(filter) {
      const out = { total: 0, used: 0, unused: 0, correct: 0, incorrect: 0, missed: 0, flagged: 0, due: 0 };
      if (!bankState) return out;
      const f = normFilter(filter), day = dayKey(now());
      for (const q of bankState.questions) {
        if (!matches(q, f)) continue;
        const e = entry(q.id), st = statusOf(e);
        out.total++; out[st]++;
        if (st !== "unused") out.used++;
        if (everWrong(e)) out.missed++;
        if (e && e.flag) out.flagged++;
        if (isDue(e, day)) out.due++;
      }
      return out;
    }
    // Question ids matching a filter and a pool, in bank order; sort:"recent" puts the most recently answered first.
    function listQuestions(filter, opt) {
      if (!bankState) return [];
      opt = isObj(opt) ? opt : {};
      const f = normFilter(filter), day = dayKey(now()), pool = POOLS.includes(opt.pool) ? opt.pool : "all";
      const out = bankState.questions.filter((q) => matches(q, f) && inPool(q.id, pool, day));
      if (opt.sort === "recent") {
        const at = (q) => { const l = lastAttempt(entry(q.id)); return l ? l.at : 0; };
        out.sort((a, b) => at(b) - at(a));
      }
      return out.map((q) => q.id);
    }
    function questionStatus(id) {
      const e = entry(id), day = dayKey(now());
      return {
        status: statusOf(e), flagged: !!(e && e.flag), due: isDue(e, day), dueDay: e && e.n && e.sr ? e.sr.due : null, attempts: e ? e.n : 0,
        firstAttemptCorrect: e && e.n ? e.firstAttemptCorrect : null, note: (e && e.note) || "", errorCause: (e && e.cause) || null
      };
    }

    // ---------- settings ----------
    function getSettings() { return Object.assign({}, settings()); }
    function setSettings(patch) {
      const s = settings(), rejected = [];
      if (isObj(patch)) for (const k of Object.keys(patch)) { if (own(SETTING_CHECKS, k) && SETTING_CHECKS[k](patch[k])) s[k] = patch[k]; else rejected.push(k); }
      const r = write(K.settings, s, false);
      emit("settings");
      return done({ settings: getSettings(), rejected: rejected }, r);
    }
    function resetSettings() { S.settings = Object.assign({}, SETTING_DEFAULTS); const r = write(K.settings, S.settings, false); emit("settings"); return done({ settings: getSettings() }, r); }

    // ---------- history ----------
    function recordAttempt(qid, a) {
      const e = entryFor(qid);
      const dup = a.sessionId && e.attempts.find((x) => x.sessionId === a.sessionId);
      if (dup) return { firstTime: e.n === 1 && e.first && e.first.at === dup.at, duplicate: true };
      const firstTime = !e.n;
      const rec = { at: a.at, selected: a.selected, correct: !!a.correct, ms: Math.max(0, Math.round(a.ms || 0)), confidence: [1, 2, 3].includes(a.confidence) ? a.confidence : null, sessionId: a.sessionId || null, mode: a.mode, change: a.change || null, timed: !!a.timed };
      e.attempts.push(rec);
      if (e.attempts.length > MAX_ATTEMPTS) e.attempts.splice(0, e.attempts.length - MAX_ATTEMPTS);
      e.n++;
      if (firstTime) {
        e.firstAttemptCorrect = rec.correct;
        e.first = { at: rec.at, correct: rec.correct, ms: rec.ms, confidence: rec.confidence, mode: rec.mode, change: rec.change, timed: rec.timed };
        e.repeatN = 0; e.repeatCorrect = 0;
      } else { e.repeatN = (e.repeatN || 0) + 1; if (rec.correct) e.repeatCorrect = (e.repeatCorrect || 0) + 1; }
      e.sr = schedule(e.sr, rec.correct, rec.confidence, rec.at);
      const act = activity(), day = dayKey(rec.at);
      act[day] = (act[day] || 0) + 1;
      return { firstTime: firstTime, duplicate: false };
    }
    function classifyChange(it, answer) {
      if (!it.first || it.first === it.selected) return null;
      const was = it.first === answer, is = it.selected === answer;
      return was ? (is ? null : "right-to-wrong") : is ? "wrong-to-right" : "wrong-to-wrong";
    }
    // An entry that only remembers when something was removed (see STAMPS) reads as "no history".
    function getHistory(qid) { const e = typeof qid === "string" ? entry(qid) : null; return e && (e.n || e.flag || e.note) ? clone(e) : null; }
    function setQuestionFlag(qid, on) {
      if (typeof qid !== "string" || !qid) return fail("invalid");
      const e = entryFor(qid);
      if (on) e.flag = true; else delete e.flag;
      e.flagAt = now();
      prune(qid);
      const r = saveHist(); emit("history");
      return done(null, r);
    }
    function setQuestionNote(qid, text) {
      if (typeof qid !== "string" || !qid) return fail("invalid");
      const e = entryFor(qid), t = typeof text === "string" ? text.slice(0, 4000) : "";
      if (t.trim()) e.note = t; else delete e.note;
      e.noteAt = now();
      prune(qid);
      const r = saveHist(); emit("history");
      return done(null, r);
    }
    function setErrorCause(qid, cause) {
      if (typeof qid !== "string" || !(cause === null || cause === undefined || CAUSES.includes(cause))) return fail("invalid");
      const e = entry(qid);
      if (!e || !e.n) return fail("invalid", "That question has not been answered yet.");
      if (cause) e.cause = cause; else delete e.cause;
      e.causeAt = now();
      const r = saveHist(); emit("history");
      return done(null, r);
    }
    function notes() {
      const q = hist().q, out = [];
      for (const id of Object.keys(q)) if (q[id].note) out.push({ qid: id, note: q[id].note, flag: !!q[id].flag });
      return out;
    }

    // ---------- spaced review ----------
    function toDay(d) {
      if (typeof d === "string" && DAY_RE.test(d) && parseDay(d)) return d;
      if (d instanceof Date && isFinite(d.getTime())) return dayKey(d.getTime());
      return dayKey(isNum(d) ? d : now());
    }
    function dueList(filter, date) {
      const day = toDay(date), q = hist().q, f = normFilter(filter), out = [];
      for (const id of Object.keys(q)) {
        if (!isDue(q[id], day)) continue;
        if (bankState) { const qq = bankState.byId[id]; if (!qq || !matches(qq, f)) continue; }
        out.push(id);
      }
      return out.sort((a, b) => (q[a].sr.due < q[b].sr.due ? -1 : q[a].sr.due > q[b].sr.due ? 1 : a < b ? -1 : 1));
    }
    function dueQuestions(date) { return dueList(null, date); }
    function dueCount(filter, date) { return dueList(filter, date).length; }

    // ---------- sessions: API ----------
    function newId() {
      for (;;) {
        const id = "s" + now().toString(36) + (idCounter++).toString(36) + Math.floor(random() * 1296).toString(36);
        if (rawGet(K.session + id) === null && !(S.sessions && S.sessions[id])) return id;
      }
    }
    function createSession(opts) {
      if (!bankState) return fail("bank-not-loaded");
      opts = isObj(opts) ? opts : {};
      const f = normFilter(opts), set = settings(), day = dayKey(now());
      const mode = MODES.includes(opts.mode) ? opts.mode : "tutor";
      // The clock is its own choice: explanations after each question (tutor) or at the end (timed), with or without
      // a timer. Default: tutor untimed, timed with a clock. An exam simulation is always timed.
      const timed = mode === "exam" ? true : typeof opts.timer === "boolean" ? opts.timer : mode === "timed";
      const pool = POOLS.includes(opts.pool) ? opts.pool : "all";
      // Explicit ids: unknown and repeated ids are dropped, the given order is kept unless order:"random" is asked.
      let explicit = null;
      if (opts.qids !== undefined && opts.qids !== null) {
        if (!Array.isArray(opts.qids)) return fail("invalid", "qids must be a list of question ids.");
        const seenIds = new Set();
        explicit = [];
        for (const id of opts.qids.slice(0, 5000)) {
          const q = typeof id === "string" ? bankState.byId[id] : null;
          if (q && !seenIds.has(id)) { seenIds.add(id); explicit.push(q); }
        }
      }
      const order = opts.order === "bank" || opts.order === "random" ? opts.order : f.fileId || explicit ? "bank" : "random";
      const cands = (explicit ? explicit.filter((q) => matches(q, f) && inPool(q.id, pool, day)) : bankState.questions.filter((q) => matches(q, f) && inPool(q.id, pool, day))).filter((q) => !poolExclude.has(q.id));
      if (!cands.length) return fail("no-questions");
      let step = f.step, ex = null;
      if (mode === "exam") {
        step = step || cands[0].step;
        ex = examConfig(step, typeof opts.day === "string" ? opts.day : "");
        if (!ex) return fail("no-exam-config");
      }
      const xday = ex && ex.day ? ex.day : null;
      let requested = Number.isInteger(opts.count) && opts.count > 0 ? opts.count : null;
      if (requested === null) {
        if (mode === "exam") {
          requested = (Number.isInteger(opts.blocks) && opts.blocks > 0 ? Math.min(opts.blocks, ex.blocks) : ex.blocks) * ex.blockSize;
          // a day with a published item count (a manifest day with `items`; this exam has none) never asks for more than that
          if (xday && xday.items) requested = Math.min(requested, xday.items);
        }
        else requested = f.fileId || explicit ? cands.length : 20;
      }
      requested = Math.min(requested, 2000);
      const seed = Number.isInteger(opts.seed) ? opts.seed >>> 0 : Math.floor(random() * 4294967296) >>> 0;
      const rnd = mulberry32(seed);
      let chosen, dayInfo = null;
      // Exam day (only for a manifest layout with days; this exam has none): draw from the questions carrying that day's tag. When the tag has too few to
      // fill the test, the rest comes from the other questions that match (the whole step, unless filters narrow it).
      const prefer = opts.prefer === "missed" ? "missed" : null;
      const draw = (list, n) => {
        const unseen = [], seen = [];
        for (const q of shuffle(list, rnd)) { const e = entry(q.id); (e && e.n ? seen : unseen).push(q); }
        const lastAt = (q) => { const l = lastAttempt(entry(q.id)); return l ? l.at : 0; };
        seen.sort((a, b) => lastAt(a) - lastAt(b));
        if (prefer !== "missed") return unseen.concat(seen).slice(0, n);
        // never answered and answered wrong (last try wrong first, then ever wrong), taken alternately; then the rest
        const rank = (q) => { const e = entry(q.id); return statusOf(e) === "incorrect" ? 0 : everWrong(e) ? 1 : 2; };
        const wrong = seen.filter((q) => rank(q) < 2).sort((a, b) => rank(a) - rank(b)), rest = seen.filter((q) => rank(q) === 2), mixed = [];
        for (let i = 0; i < Math.max(unseen.length, wrong.length); i++) { if (i < unseen.length) mixed.push(unseen[i]); if (i < wrong.length) mixed.push(wrong[i]); }
        return mixed.concat(rest).slice(0, n);
      };
      if (xday && !explicit && !f.fileId && order !== "bank") {
        const tagged = xday.tag ? cands.filter((q) => (q.tags || []).includes(xday.tag)) : [];
        chosen = draw(tagged, requested);
        const fromTag = chosen.length;
        if (fromTag < requested) { const have = new Set(chosen.map((q) => q.id)); chosen = chosen.concat(draw(cands.filter((q) => !have.has(q.id)), requested - fromTag)); }
        dayInfo = { id: xday.id, label: xday.label, short: xday.short, tag: xday.tag, fromTag: fromTag, filled: chosen.length - fromTag };
        chosen = opts.interleave === false ? shuffle(chosen, rnd) : interleave(shuffle(chosen, rnd));
      } else if (order === "bank" && explicit) chosen = cands.slice(0, requested);
      else if (order === "bank") {
        // Bank order: when there are more candidates than asked for, still prefer never-answered ones.
        if (cands.length <= requested) chosen = cands;
        else {
          const unseen = cands.filter((q) => !entry(q.id) || !entry(q.id).n), take = new Set(unseen.slice(0, requested).map((q) => q.id));
          for (const q of cands) { if (take.size >= requested) break; take.add(q.id); }
          chosen = cands.filter((q) => take.has(q.id));
        }
      } else {
        chosen = mode === "exam" && !explicit && pool === "all" ? drawByOutline(cands, requested, step, draw) : draw(cands, requested);
        chosen = opts.interleave === false ? shuffle(chosen, rnd) : interleave(shuffle(chosen, rnd));
      }
      const t = now(), mult = set.timeMultiplier, n = chosen.length;
      const s = {
        id: newId(), v: 1, label: isStr(opts.label) ? opts.label.trim().slice(0, 80) : modeLabel(mode, timed) + " · " + n + (n === 1 ? " question" : " questions"),
        mode: mode, timed: timed, step: step || null, status: "active", createdAt: t, finishedAt: null, seed: seed,
        opts: { step: f.step, systems: f.systems, disciplines: f.disciplines, tags: f.tags, difficulty: f.difficulty, fileId: f.fileId, areas: f.areas.map((a) => a.kind + ":" + a.id), pool: pool, count: requested, mode: mode, timer: timed, order: order, explicit: !!explicit, day: xday ? xday.id : null, prefer: prefer },
        qids: chosen.map((q) => q.id), position: 0, key: Object.create(null), items: Object.create(null),
        timer: { limitMs: null, remainingMs: null, elapsedMs: 0, multiplier: mult, savedAt: t }, exam: null, pauses: 0, result: null
      };
      for (const q of chosen) s.key[q.id] = q.answer;
      if (timed && mode !== "exam") s.timer.limitMs = s.timer.remainingMs = Math.round(n * set.secondsPerQuestion * mult * 1000);
      if (mode === "exam") {
        const blocks = [];
        // Blocks of blockSize, the last one shorter. A full day form with a published item count (for example
        // 232 in 12 blocks) instead spreads the items evenly, larger blocks first (4 x 20 + 8 x 19), as on the real
        // exam. A block within 5% of full size gets the full block time; a shorter one gets proportional time.
        const nb = Math.ceil(n / ex.blockSize), even = !!(xday && xday.items && n === xday.items && nb === ex.blocks);
        const small = even ? Math.floor(n / nb) : ex.blockSize, extra = even ? n - small * nb : 0, slack = Math.floor(ex.blockSize * 0.05);
        for (let b = 0, start = 0; b < nb; b++) {
          const size = Math.min(n - start, small + (b < extra ? 1 : 0)), end = start + size;
          const share = size >= ex.blockSize - slack ? 1 : size / ex.blockSize;
          blocks.push({ start: start, end: end, limitMs: Math.round(ex.blockSeconds * 1000 * mult * share), status: start === 0 ? "active" : "pending" });
          start = end;
        }
        const brk = Math.round((isNum(ex.breakSeconds) ? ex.breakSeconds : 0) * 1000 * Math.min(1, blocks.length / ex.blocks));
        s.exam = { blockSize: ex.blockSize, blockSeconds: ex.blockSeconds, blockIndex: 0, onBreak: false, breakTotalMs: brk, breakRemainingMs: brk, blocks: blocks };
        if (xday) s.exam.day = dayInfo || { id: xday.id, label: xday.label, short: xday.short, tag: xday.tag, fromTag: null, filled: null };
        // A partial simulation is never called a "full simulation", whatever label the caller sent.
        if (blocks.length < ex.blocks && /\bfull simulation\b/i.test(s.label)) s.label = s.label.replace(/\bfull simulation\b/i, "simulation, " + blocks.length + (blocks.length === 1 ? " block" : " blocks"));
        s.timer.limitMs = s.timer.remainingMs = blocks[0].limitMs;
      }
      if (!S.sessions) S.sessions = Object.create(null);
      S.sessions[s.id] = s;
      const r1 = saveSession(s), r2 = saveIndexFor(s);
      emit("session");
      return done({ session: clone(s), requested: requested, shortfall: Math.max(0, requested - n) }, r1, r2);
    }
    function getSession(id) { const s = loadSession(id); return s ? clone(s) : null; }
    // Does this item count as answered? Tutor mode: only once submitted (an answer picked but never submitted is not
    // scored and stays unused, as the End-test dialog says). Other modes: any selected choice.
    function isScored(s, it) {
      if (!it || it.selected === null || it.selected === undefined) return false;
      return s.mode === "tutor" ? !!(it.submitted || it.recorded) : true;
    }
    function listSessions() {
      return index().list.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map((e) => {
        const o = { id: e.id, label: e.label, mode: e.mode, timed: typeof e.timed === "boolean" ? e.timed : e.mode !== "tutor", step: e.step || null, status: e.status, createdAt: e.createdAt, finishedAt: e.finishedAt || null, count: e.count, answered: 0, correct: null, accuracy: null };
        if (e.status === "finished") { o.answered = e.answered || 0; o.correct = e.correct || 0; o.accuracy = ratio(o.correct, e.count); }
        else { const s = loadSession(e.id); if (s) o.answered = s.qids.reduce((n, q) => n + (isScored(s, s.items[q]) ? 1 : 0), 0); }
        return o;
      });
    }
    function activeSession() {
      const open = index().list.filter((e) => e.status !== "finished").sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      for (const e of open) { const s = loadSession(e.id); if (s && s.status !== "finished") return clone(s); }
      return null;
    }
    function recordAnswer(sid, qid, patch) {
      const o = openSession(sid); if (o.err) return o.err;
      const s = o.s, lock = lockState(s, qid);
      if (lock) return fail(lock);
      patch = isObj(patch) ? patch : {};
      if (own(patch, "selected") && patch.selected !== null) {
        const q = getQuestion(qid);
        if (typeof patch.selected !== "string" || !lettersOk(patch.selected, q && q.choices) || (patch.selected.length > 1 && q && q.answer.length < 2)) return fail("bad-choice");
      }
      const it = item(s, qid);
      if (own(patch, "selected")) {
        const v = patch.selected;
        // select-all: building up the set letter by letter is not "changing the answer"
        if (String((s.key || {})[qid] || "").length > 1) it.first = v;
        else if (v !== null && it.first === null) it.first = v;
        else if (v !== null && it.selected !== v && (it.selected !== null || it.last !== v)) it.changes++;
        if (v === null && it.selected !== null) it.last = it.selected;
        it.selected = v;
      }
      if (isNum(patch.changes) && patch.changes >= 0) it.changes = Math.floor(patch.changes);
      if (isNum(patch.elapsedMs) && patch.elapsedMs >= 0) it.elapsedMs = Math.round(patch.elapsedMs);
      if (own(patch, "confidence")) it.confidence = [1, 2, 3].includes(patch.confidence) ? patch.confidence : null;
      if (Array.isArray(patch.struck)) it.struck = patch.struck.filter((x) => typeof x === "string" && /^[A-H]$/.test(x)).slice(0, 8);
      if (Array.isArray(patch.highlights)) { const h = clone(patch.highlights.slice(0, 200)); it.highlights = JSON.stringify(h).length <= 20000 ? h : it.highlights || []; }
      const r = saveSession(s);
      return done({ item: clone(it) }, r);
    }
    function submitQuestion(sid, qid) {
      const o = openSession(sid); if (o.err) return o.err;
      const s = o.s;
      if (s.mode !== "tutor") return fail("not-tutor");
      const lock = lockState(s, qid);
      if (lock === "locked") { const d = s.items[qid]; return { ok: true, correct: !!d.correct, answer: s.key[qid], selected: d.selected, firstTime: !!d.firstTime, already: true }; }
      if (lock) return fail(lock);
      const it = s.items[qid];
      if (!it || it.selected === null || it.selected === undefined) return fail("no-answer");
      const answer = s.key[qid];
      it.correct = it.selected === answer;
      it.submitted = true;
      const rec = recordAttempt(qid, { at: now(), selected: it.selected, correct: it.correct, ms: it.elapsedMs, confidence: it.confidence, sessionId: s.id, mode: s.mode, timed: !!s.timed, change: classifyChange(it, answer) });
      it.recorded = true; it.firstTime = rec.firstTime;
      const r1 = saveHist(), r2 = saveSession(s), r3 = saveActivity();
      emit("history");
      return done({ correct: it.correct, answer: answer, selected: it.selected, firstTime: rec.firstTime }, r1, r2, r3);
    }
    function setFlag(sid, qid, on) {
      const o = openSession(sid); if (o.err) return o.err;
      const s = o.s;
      if (s.qids.indexOf(qid) < 0) return fail("not-in-session");
      const it = item(s, qid);
      if (on) it.flag = true; else delete it.flag;
      const e = entryFor(qid);
      if (on) e.flag = true; else delete e.flag;
      e.flagAt = now();
      prune(qid);
      const r1 = saveSession(s), r2 = saveHist();
      emit("history");
      return done(null, r1, r2);
    }
    function setNote(sid, qid, text) { return setQuestionNote(qid, text); }
    function setPosition(sid, i) {
      const o = openSession(sid); if (o.err) return o.err;
      const s = o.s;
      if (!Number.isInteger(i) || i < 0 || i >= s.qids.length) return fail("invalid");
      if (s.exam) { const b = s.exam.blocks[s.exam.blockIndex]; if (i < b.start) return fail("block-locked"); if (i >= b.end) return fail("block-not-open"); }
      if (s.position === i) return { ok: true, position: i };
      s.position = i;
      return done({ position: i }, saveSession(s));
    }
    function tick(sid, t) {
      const o = openSession(sid); if (o.err) return o.err;
      const s = o.s; t = isObj(t) ? t : {};
      if (s.exam && t.blockIndex !== undefined && t.blockIndex !== null && t.blockIndex !== s.exam.blockIndex) return fail("block-not-open");
      if (isNum(t.remainingMs) && s.timer.limitMs !== null) s.timer.remainingMs = clamp(Math.round(t.remainingMs), 0, s.timer.limitMs);
      if (isNum(t.elapsedMs) && t.elapsedMs >= 0) s.timer.elapsedMs = Math.round(t.elapsedMs);
      if (s.exam && isNum(t.breakRemainingMs)) s.exam.breakRemainingMs = clamp(Math.round(t.breakRemainingMs), 0, s.exam.breakTotalMs);
      s.timer.savedAt = now();
      return done(null, saveSession(s));
    }
    function setStatus(s, status) {
      if (s.status === status) return { ok: true };
      s.status = status;
      if (status === "paused") s.pauses = (s.pauses || 0) + 1;
      const r1 = saveSession(s), r2 = saveIndexFor(s);
      emit("session");
      return done(null, r1, r2);
    }
    function pause(sid, opt) {
      const o = openSession(sid); if (o.err) return o.err;
      if (o.s.mode === "exam" && !(opt && opt.force)) return fail("exam-no-pause");
      return setStatus(o.s, "paused");
    }
    function resume(sid) { const o = openSession(sid); if (o.err) return o.err; return setStatus(o.s, "active"); }
    function setBreak(sid, on) {
      const o = openSession(sid); if (o.err) return o.err;
      if (!o.s.exam) return fail("not-exam");
      o.s.exam.onBreak = !!on;
      return done(null, saveSession(o.s));
    }
    function nextBlock(sid) {
      const o = openSession(sid); if (o.err) return o.err;
      const s = o.s, x = s.exam;
      if (!x) return fail("not-exam");
      const closing = x.blocks[x.blockIndex];
      closing.status = "done";
      x.onBreak = false;
      // A closed block can never change again, so its answers go into history now: an unfinished multi-block
      // simulation then counts in statistics and its answered questions stop being served as unused.
      // finishSession does not record them a second time (it.blockRecorded; a different flag from the tutor-submit
      // `recorded`, because js/analytics.js still reports these answers when the simulation is finished).
      let rec = 0;
      for (let i = closing.start; i < closing.end; i++) {
        const qid = s.qids[i], it = s.items[qid];
        if (!isScored(s, it) || it.recorded || it.blockRecorded) continue;
        const ok = it.selected === s.key[qid];
        it.firstTime = recordAttempt(qid, { at: now(), selected: it.selected, correct: ok, ms: it.elapsedMs, confidence: it.confidence, sessionId: s.id, mode: s.mode, timed: !!s.timed, change: classifyChange(it, s.key[qid]) }).firstTime;
        it.blockRecorded = true; rec++;
      }
      const rh = rec ? saveHist() : null, ra = rec ? saveActivity() : null;
      if (rec) emit("history");
      if (x.blockIndex >= x.blocks.length - 1) { s.timer.remainingMs = 0; return done({ done: true, blockIndex: x.blockIndex, recorded: rec }, saveSession(s), rh, ra); }
      x.blockIndex++;
      const b = x.blocks[x.blockIndex];
      b.status = "active";
      s.timer.limitMs = s.timer.remainingMs = b.limitMs;
      s.timer.savedAt = now();
      s.position = b.start;
      return done({ done: false, blockIndex: x.blockIndex, recorded: rec }, saveSession(s), rh, ra);
    }
    function buildResults(s) {
      const res = clone(s.result);
      if (typeof res.timed !== "boolean") res.timed = !!s.timed;
      res.items = s.qids.map((qid, i) => {
        const it = s.items[qid] || {};
        return { qid: qid, index: i, selected: it.selected === undefined ? null : it.selected, answer: s.key[qid], correct: !!it.correct, ms: it.elapsedMs || 0, confidence: it.confidence || null, flag: !!it.flag, firstTime: !!it.firstTime, changes: it.changes || 0 };
      });
      return res;
    }
    function finishSession(sid) {
      const s = loadSession(sid);
      if (!s) return fail("not-found");
      if (s.status === "finished" && s.result) return { ok: true, already: true, results: buildResults(s) };
      const at = now(), items = Object.create(null), sys = Object.create(null), disc = Object.create(null);
      const res = { sessionId: s.id, mode: s.mode, timed: !!s.timed, total: s.qids.length, answered: 0, omitted: 0, correct: 0, incorrect: 0, accuracy: null, accuracyAnswered: null, interval: null,
        firstAttempt: { n: 0, correct: 0, accuracy: null }, repeat: { n: 0, correct: 0, accuracy: null }, totalMs: 0, meanSeconds: null, confidentWrong: 0,
        changes: { wrongToRight: 0, rightToWrong: 0, wrongToWrong: 0 }, bySystem: [], byDiscipline: [], finishedAt: at };
      const bump = (map, id, ok) => { const a = map[id] || (map[id] = { n: 0, correct: 0 }); a.n++; if (ok) a.correct++; };
      const correctAt = [];
      s.qids.forEach((qid, i) => {
        const it = s.items[qid], q = getQuestion(qid), answered = isScored(s, it);
        const ok = answered && it.selected === s.key[qid];
        correctAt[i] = answered ? ok : null;
        bump(sys, q ? q.system : "unknown", ok); bump(disc, q ? q.discipline : "unknown", ok);
        const marks = (c) => {
          if (it && Array.isArray(it.struck) && it.struck.length) c.struck = it.struck;
          if (it && Array.isArray(it.highlights) && it.highlights.length) c.highlights = it.highlights;
          return c;
        };
        if (!answered) {
          res.omitted++;
          const c = marks({});
          if (it && it.flag) c.flag = true;
          if (c.flag || c.struck || c.highlights) items[qid] = c;
          return;
        }
        const change = classifyChange(it, s.key[qid]);
        let firstTime = !!it.firstTime;
        if (!it.recorded && !it.blockRecorded) firstTime = recordAttempt(qid, { at: at, selected: it.selected, correct: ok, ms: it.elapsedMs, confidence: it.confidence, sessionId: s.id, mode: s.mode, timed: !!s.timed, change: change }).firstTime;
        res.answered++; if (ok) res.correct++;
        const bucket = firstTime ? res.firstAttempt : res.repeat;
        bucket.n++; if (ok) bucket.correct++;
        res.totalMs += it.elapsedMs || 0;
        if (!ok && it.confidence === 3) res.confidentWrong++;
        if (change === "wrong-to-right") res.changes.wrongToRight++; else if (change === "right-to-wrong") res.changes.rightToWrong++; else if (change === "wrong-to-wrong") res.changes.wrongToWrong++;
        const c = { selected: it.selected, correct: ok };
        if (it.first && it.first !== it.selected) c.first = it.first;
        if (it.changes) c.changes = it.changes;
        if (it.elapsedMs) c.elapsedMs = it.elapsedMs;
        if (it.confidence) c.confidence = it.confidence;
        if (it.flag) c.flag = true;
        if (firstTime) c.firstTime = true;
        items[qid] = marks(c);
      });
      res.incorrect = res.total - res.correct;
      res.accuracy = ratio(res.correct, res.total); res.accuracyAnswered = ratio(res.correct, res.answered); res.interval = wilson(res.correct, res.total);
      res.firstAttempt.accuracy = ratio(res.firstAttempt.correct, res.firstAttempt.n); res.repeat.accuracy = ratio(res.repeat.correct, res.repeat.n);
      res.meanSeconds = res.answered ? Math.round(res.totalMs / res.answered / 100) / 10 : null;
      const rows = (map, kind) => Object.keys(map).map((id) => ({ id: id, label: label(kind, id), n: map[id].n, correct: map[id].correct, accuracy: ratio(map[id].correct, map[id].n) })).sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1));
      res.bySystem = rows(sys, "system"); res.byDiscipline = rows(disc, "discipline");
      if (s.exam) {
        res.blocks = s.exam.blocks.map((b, i) => { const part = correctAt.slice(b.start, b.end); return { index: i, total: b.end - b.start, answered: part.filter((x) => x !== null).length, correct: part.filter((x) => x === true).length }; });
        s.exam.blocks.forEach((b) => { b.status = "done"; }); s.exam.onBreak = false;
      }
      s.items = items; s.status = "finished"; s.finishedAt = at; s.result = res; s.timer.savedAt = at;
      const r1 = saveHist(), r2 = saveActivity(), r3 = saveSession(s), r4w = saveIndexFor(s);
      emit("session"); emit("history");
      return done({ results: buildResults(s) }, r1, r2, r3, r4w);
    }
    function getResults(sid) { const s = loadSession(sid); return s && s.status === "finished" && s.result ? buildResults(s) : null; }
    function dropSession(id) {
      rawDel(K.session + id); rawDel(K.session + id + ".bak");
      if (S.sessions) delete S.sessions[id];
    }
    function deleteSession(sid) {
      if (typeof sid !== "string" || !SID_RE.test(sid)) return fail("not-found");
      const idx = index(), i = idx.list.findIndex((e) => e.id === sid);
      if (i < 0 && !loadSession(sid)) return fail("not-found");
      dropSession(sid);
      if (i >= 0) idx.list.splice(i, 1);
      markGone(sid);
      const r = write(K.sessions, idx, true), r2 = saveHist();
      emit("session");
      return done(null, r, r2);
    }

    // ---------- analytics ----------
    function newAgg() { return { n: 0, correct: 0, ms: 0, msN: 0, total: 0 }; }
    function addFirst(a, f) { a.n++; if (f.correct) a.correct++; if (f.ms > 0) { a.ms += f.ms; a.msN++; } }
    function aggRow(kind, id, a) {
      return { id: id, label: label(kind, id), total: a.total, n: a.n, correct: a.correct, accuracy: ratio(a.correct, a.n), interval: wilson(a.correct, a.n), meanSeconds: a.msN ? Math.round(a.ms / a.msN / 100) / 10 : null };
    }
    function streakInfo() {
      const act = activity(), today = dayKey(now()), days = Object.keys(act).filter((k) => act[k] > 0).sort();
      let run = 0, longest = 0, prev = null, lastFreeze = null;
      const freezeOk = (day) => lastFreeze === null || dayDiff(lastFreeze, day) >= 7;
      for (const d of days) {
        if (prev === null) run = 1;
        else {
          const gap = dayDiff(prev, d), missed = addDays(prev, 1);
          if (gap === 1) run++;
          else if (gap === 2 && freezeOk(missed)) { run++; lastFreeze = missed; }
          else run = 1;
        }
        if (run > longest) longest = run;
        prev = d;
      }
      const gap = prev === null ? Infinity : dayDiff(prev, today);
      // gap 0 = studied today; 1 = today not done yet; 2 = yesterday missed, bridged if a freeze is free.
      const bridged = gap === 2 && freezeOk(addDays(prev, 1));
      const alive = gap <= 1 || bridged;
      return { current: alive ? run : 0, longest: longest, studiedToday: gap === 0, lastStudyDay: prev, usingFreeze: bridged, freezeAvailable: bridged ? false : freezeOk(gap === 0 ? addDays(today, 1) : today) };
    }
    function todayInfo() {
      const goal = (plan() && plan().dailyGoal) || settings().dailyGoal, answered = activity()[dayKey(now())] || 0;
      return { answered: answered, goal: goal, goalMet: answered >= goal, remaining: Math.max(0, goal - answered) };
    }
    function stats(filter, opt) {
      const f = normFilter(filter), all = isEmptyFilter(f), set = settings(), q = hist().q;
      const minN = opt && Number.isInteger(opt.minN) && opt.minN > 0 ? opt.minN : 8, limit = opt && Number.isInteger(opt.limit) && opt.limit > 0 ? opt.limit : 5;
      const first = newAgg(), rep = { n: 0, correct: 0 };
      const by = { system: Object.create(null), discipline: Object.create(null), step: Object.create(null), difficulty: Object.create(null), tag: Object.create(null) };
      const slot = (kind, id) => by[kind][id] || (by[kind][id] = newAgg());
      const weeks = Object.create(null), conf = { 1: { n: 0, correct: 0 }, 2: { n: 0, correct: 0 }, 3: { n: 0, correct: 0 } };
      const changes = { wrongToRight: 0, rightToWrong: 0, wrongToWrong: 0, total: 0 };
      const causes = { knowledge: 0, misread: 0, timing: 0, "changed-answer": 0, guess: 0, untagged: 0 };
      const times = [];
      let total = 0, used = 0, unrated = 0;
      const target = set.secondsPerQuestion * set.timeMultiplier;
      const take = (e, qq) => {
        const fa = e.first;
        addFirst(first, fa);
        rep.n += e.repeatN || 0; rep.correct += e.repeatCorrect || 0;
        if (fa.ms > 0) times.push(fa.ms / 1000);
        const w = isoWeek(fa.at), wk = weeks[w] || (weeks[w] = { n: 0, correct: 0 });
        wk.n++; if (fa.correct) wk.correct++;
        if (fa.confidence) { conf[fa.confidence].n++; if (fa.correct) conf[fa.confidence].correct++; } else unrated++;
        if (fa.change === "wrong-to-right") changes.wrongToRight++; else if (fa.change === "right-to-wrong") changes.rightToWrong++; else if (fa.change === "wrong-to-wrong") changes.wrongToWrong++;
        if (e.cause) causes[e.cause]++; else if (statusOf(e) === "incorrect") causes.untagged++;
        if (qq) {
          addFirst(slot("system", qq.system), fa); addFirst(slot("discipline", qq.discipline), fa); addFirst(slot("step", qq.step), fa); addFirst(slot("difficulty", qq.difficulty), fa);
          for (const t of qq.tags || []) addFirst(slot("tag", t), fa);
        }
      };
      if (bankState) {
        for (const qq of bankState.questions) {
          if (!matches(qq, f)) continue;
          total++;
          slot("system", qq.system).total++; slot("discipline", qq.discipline).total++; slot("step", qq.step).total++; slot("difficulty", qq.difficulty).total++;
          for (const t of qq.tags || []) slot("tag", t).total++;
          const e = q[qq.id];
          if (e && e.n && e.first) { used++; take(e, qq); }
        }
      } else if (all) {
        for (const id of Object.keys(q)) { const e = q[id]; if (e.n && e.first) { used++; take(e, null); } }
      }
      changes.total = changes.wrongToRight + changes.rightToWrong + changes.wrongToWrong;
      const order = { system: SYSTEMS, discipline: DISCIPLINES, step: stepIds(), difficulty: ["1", "2", "3"] };
      const rows = (kind) => Object.keys(by[kind]).sort((a, b) => {
        const o = order[kind]; if (!o) return by[kind][b].n - by[kind][a].n || (a < b ? -1 : 1);
        const ia = o.indexOf(a), ib = o.indexOf(b); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      }).map((id) => aggRow(kind, kind === "difficulty" ? Number(id) : id, by[kind][id]));
      const out = {
        total: total, used: used, unused: Math.max(0, total - used),
        firstAttempt: { n: first.n, correct: first.correct, accuracy: ratio(first.correct, first.n), interval: wilson(first.correct, first.n) },
        repeat: { n: rep.n, correct: rep.correct, accuracy: ratio(rep.correct, rep.n), interval: wilson(rep.correct, rep.n) },
        bySystem: rows("system"), byDiscipline: rows("discipline"), byStep: rows("step"), byDifficulty: rows("difficulty"), byTag: rows("tag")
      };
      times.sort((a, b) => a - b);
      const mid = times.length >> 1;
      out.time = {
        n: times.length, meanSeconds: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length * 10) / 10 : null,
        medianSeconds: times.length ? Math.round((times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2) * 10) / 10 : null,
        targetSeconds: target, overTargetShare: times.length ? r4(times.filter((t) => t > target).length / times.length) : null
      };
      out.trend = {
        sessions: index().list.filter((e) => e.status === "finished" && (!f.step || e.step === f.step || !e.step)).sort((a, b) => (a.finishedAt || 0) - (b.finishedAt || 0))
          .map((e) => ({ id: e.id, label: e.label, mode: e.mode, at: e.finishedAt, n: e.count, correct: e.correct || 0, accuracy: ratio(e.correct || 0, e.count) })),
        weeks: Object.keys(weeks).sort().map((w) => ({ week: w, n: weeks[w].n, correct: weeks[w].correct, accuracy: ratio(weeks[w].correct, weeks[w].n), interval: wilson(weeks[w].correct, weeks[w].n) }))
      };
      out.calibration = { levels: [1, 2, 3].map((c) => ({ confidence: c, label: label("confidence", c), n: conf[c].n, correct: conf[c].correct, accuracy: ratio(conf[c].correct, conf[c].n) })), unrated: unrated, confidentWrong: conf[3].n - conf[3].correct };
      out.answerChanges = changes;
      out.errorCauses = causes;
      const overall = out.firstAttempt.accuracy, weak = [];
      for (const kind of ["system", "discipline"]) for (const row of kind === "system" ? out.bySystem : out.byDiscipline) {
        if (row.n >= minN) weak.push({ kind: kind, id: row.id, label: row.label, n: row.n, correct: row.correct, accuracy: row.accuracy, interval: row.interval, belowOverall: overall !== null && row.interval[1] < overall });
      }
      weak.sort((a, b) => a.interval[1] - b.interval[1] || a.accuracy - b.accuracy || b.n - a.n);
      out.weakest = weak.slice(0, limit);
      out.streak = streakInfo();
      out.today = todayInfo();
      return out;
    }
    function weakestFilter(step, opt) {
      opt = isObj(opt) ? opt : {};
      step = isStep(step) ? step : null;
      const want = Number.isInteger(opt.areas) && opt.areas > 0 ? Math.min(opt.areas, 10) : 3;
      const minN = Number.isInteger(opt.minN) && opt.minN > 0 ? opt.minN : 8;
      const kinds = arr(opt.kinds).filter((k) => k === "system" || k === "discipline");
      const use = kinds.length ? kinds : ["system", "discipline"];
      const st = stats(step ? { step: step } : null, { minN: minN, limit: 100 });
      const picked = st.weakest.filter((w) => use.includes(w.kind)).slice(0, want);
      const out = { enough: picked.length > 0, minN: minN, areas: picked, filter: null, count: 0, prefer: "missed", label: "", message: "", best: null };
      if (!picked.length) {
        let best = null;
        for (const kind of use) for (const row of kind === "system" ? st.bySystem : st.byDiscipline) {
          if (row.n > 0 && (!best || row.n > best.n)) best = { kind: kind, id: row.id, label: row.label, n: row.n };
        }
        out.best = best;
        out.message = "Answer at least " + minN + " questions in an area to find your weakest." + (best ? " So far your most-answered area is " + best.label + ", with " + best.n + "." : "");
        return out;
      }
      out.filter = { step: step, areas: picked.map((w) => w.kind + ":" + w.id) };
      out.count = counts(out.filter).total;
      const names = picked.map((w) => w.label);
      out.label = "Weakest areas: " + (names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1]);
      out.message = "Your weakest " + (picked.length === 1 ? "area is " : picked.length + " areas are ") + out.label.slice(15) + ", by first-try accuracy (areas with at least " + minN + " answers).";
      return out;
    }
    function pct(x) { return Math.round(x * 100) + "%"; }
    function readiness(step) {
      step = isStep(step) ? step : null;
      const m = bankState && bankState.manifest, q = hist().q;
      const minNeeded = m && isObj(m.readiness) && Number.isInteger(m.readiness.minQuestions) && m.readiness.minQuestions > 0 ? m.readiness.minQuestions : 100;
      let n = 0, correct = 0, timed = 0;
      const bySys = Object.create(null);
      for (const id of Object.keys(q)) {
        const e = q[id];
        if (!e.n || !e.first) continue;
        const qq = bankState ? bankState.byId[id] : null;
        if (bankState && !qq) continue;
        if (step && (!qq || qq.step !== step)) continue;
        n++; if (e.first.correct) correct++;
        if (typeof e.first.timed === "boolean" ? e.first.timed : e.first.mode === "timed" || e.first.mode === "exam") timed++;
        if (qq) { const a = bySys[qq.system] || (bySys[qq.system] = { n: 0, correct: 0 }); a.n++; if (e.first.correct) a.correct++; }
      }
      const bp = step && m && isObj(m.blueprint) ? get(m.blueprint, step) : null;
      let coverage = null;
      if (isObj(bp) && Array.isArray(bp.areas)) {
        const areas = bp.areas.filter((a) => isObj(a) && Array.isArray(a.systems)).map((a) => {
          let an = 0, ac = 0;
          for (const s of a.systems) if (bySys[s]) { an += bySys[s].n; ac += bySys[s].correct; }
          return { label: a.label || a.systems.map((s) => label("system", s)).join(" + "), systems: a.systems.slice(), weight: [isNum(a.min) ? a.min : null, isNum(a.max) ? a.max : null], n: an, share: ratio(an, n), accuracy: ratio(ac, an), status: an === 0 ? "none" : an < 5 ? "thin" : "ok" };
        });
        coverage = { approximate: true, coveredShare: areas.length ? r4(areas.filter((a) => a.status === "ok").length / areas.length) : null, areas: areas };
      }
      const acc = ratio(correct, n), interval = wilson(correct, n), enough = n >= minNeeded;
      const timedShare = ratio(timed, n);
      let message;
      if (!n) message = "No answers yet. Once you have answered some questions, this page describes how your practice is going.";
      else if (!enough) message = "Still early: the range below is wide and will narrow as you answer more questions for the first time. It describes your practice here and is not a score prediction.";
      else {
        message = "On first attempts you answered " + pct(acc) + " correctly (likely range " + pct(interval[0]) + " to " + pct(interval[1]) + "). This describes your practice in this question set; it is not a score prediction and says nothing certain about exam day.";
        if (timedShare !== null && timedShare < 0.3) message += " Most of it was untimed, so add timed blocks to see how you do at exam pace.";
        if (coverage && coverage.coveredShare !== null && coverage.coveredShare < 0.7) message += " Some content areas have had little or no practice yet.";
      }
      return { enoughData: enough, minNeeded: minNeeded, n: n, firstAttemptAccuracy: acc, interval: interval, timedShare: timedShare, blueprintCoverage: coverage, message: message };
    }

    // ---------- study plan ----------
    function getPlan() { const p = plan(); return p ? Object.assign({}, p) : null; }
    function setPlan(p) {
      if (p === null || p === undefined) { S.plan = null; rawDel(K.plan); emit("plan"); return { ok: true, plan: null }; }
      if (!isObj(p)) return fail("invalid");
      const cur = plan() || {};
      const next = cleanPlan(Object.assign({ createdAt: cur.createdAt || now() }, cur, p));
      if (own(p, "examDate") && p.examDate && next.examDate !== p.examDate) return fail("invalid", "The exam date should look like 2027-03-15.");
      if (own(p, "eligibilityEnd") && p.eligibilityEnd && next.eligibilityEnd !== p.eligibilityEnd) return fail("invalid", "The eligibility end date should look like 2027-03-15.");
      if (own(p, "attemptsUsed") && p.attemptsUsed !== null && p.attemptsUsed !== undefined && next.attemptsUsed !== p.attemptsUsed) return fail("invalid", "Attempts used should be a whole number from 0 to 4.");
      S.plan = next;
      const r = write(K.plan, next, false);
      emit("plan");
      return done({ plan: getPlan() }, r);
    }
    function planStatus() {
      const p = plan(), today = dayKey(now()), t = todayInfo(), step = p ? p.step : null;
      const c = bankState ? counts(step ? { step: step } : null) : null;
      const out = { hasPlan: !!p, step: step, examDate: p ? p.examDate : null, daysLeft: null, studyDaysLeft: null, unseen: c ? c.unused : null,
        dueToday: bankState ? c.due : dueList(null).length, dueScope: step, answeredToday: t.answered, dailyGoal: t.goal, suggestedPerDay: null, onTrack: null, nextAction: null, message: "" };
      if (p && p.examDate) {
        out.daysLeft = Math.max(0, dayDiff(today, p.examDate));
        out.studyDaysLeft = Math.max(1, Math.round(out.daysLeft * p.daysPerWeek / 7));
        if (c) { out.suggestedPerDay = Math.ceil(c.unused / out.studyDaysLeft); out.onTrack = out.suggestedPerDay <= t.goal; }
      }
      const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
      const newCount = c ? Math.min(c.unused, Math.max(1, Math.min(t.remaining || t.goal, Math.max(t.goal, out.suggestedPerDay || 0)))) : 0;
      if (!bankState) out.nextAction = { type: "setup", count: 0, pool: null, mode: null, label: "Load the question bank" };
      else if (out.dueToday > 0) { const n = Math.min(out.dueToday, Math.max(t.goal, 10)); out.nextAction = { type: "review", count: n, pool: "due", mode: "tutor", label: "Review " + plural(n, "due question") }; }
      else if (t.goalMet && c.unused > 0) out.nextAction = { type: "done", count: Math.min(c.unused, 10), pool: "unused", mode: "timed", label: "Today's goal is met. Optional: " + plural(Math.min(c.unused, 10), "more mixed, timed question") };
      else if (c.unused > 0) out.nextAction = { type: "new", count: newCount, pool: "unused", mode: "timed", label: plural(newCount, "mixed timed question") };
      else if (c.incorrect > 0) { const n = Math.min(c.incorrect, t.goal); out.nextAction = { type: "redo", count: n, pool: "incorrect", mode: "tutor", label: "Redo " + plural(n, "question") + " you missed" }; }
      else out.nextAction = { type: "done", count: 0, pool: null, mode: null, label: c.total ? "Every question is done and nothing is due today" : "No questions available yet" };
      if (!p) out.message = "Set an exam date to get a daily suggestion. It is optional.";
      else if (!p.examDate) out.message = "Add an exam date whenever you have one; until then the daily goal is " + t.goal + ".";
      else if (out.daysLeft === 0) out.message = "Your exam date is here. Light review only, then rest.";
      else if (out.suggestedPerDay === null) out.message = plural(out.daysLeft, "day") + " to your exam date.";
      else if (!c.unused) out.message = plural(out.daysLeft, "day") + " left and every question has been seen. Reviews and missed questions are the best use of time now.";
      else if (out.onTrack) out.message = plural(out.daysLeft, "day") + " left. About " + plural(out.suggestedPerDay, "new question") + " per study day covers everything in time.";
      else out.message = plural(out.daysLeft, "day") + " left. Covering every remaining question would take about " + plural(out.suggestedPerDay, "new question") + " per study day; you can raise the goal, move the date or simply prioritise your weaker areas.";
      return out;
    }

    // ---------- backup / reset ----------
    function allSessions() { const out = []; for (const e of index().list) { const s = loadSession(e.id); if (s) out.push(s); } return out; }
    function exportAll() {
      try {
        return clone({ format: "tbq-backup", version: 1, schema: SCHEMA, exportedAt: now(), data: { settings: settings(), history: hist().q, sessions: allSessions(), plan: plan(), activity: activity(), custom: custom().sets, deleted: { sessions: hist().gone }, ext: extExport() } });
      } catch (e) { return { format: "tbq-backup", version: 1, schema: SCHEMA, exportedAt: now(), data: { settings: getSettings(), history: {}, sessions: [], plan: null, activity: {}, custom: [] } }; }
    }
    // The part of an entry that survives a reset made at R on another device: attempts after R only.
    function afterReset(e, R) {
      if (!R || (e.resetAt || 0) >= R || !e.n || (e.first && e.first.at > R)) return e;
      const at = e.attempts.filter((x) => x.at > R), o = { attempts: at, n: at.length };
      if (at.length) {
        const f = at[0];
        o.first = { at: f.at, correct: f.correct, ms: f.ms || 0, confidence: f.confidence || null, mode: f.mode, change: f.change || null, timed: !!f.timed };
        o.firstAttemptCorrect = f.correct; o.repeatN = at.length - 1; o.repeatCorrect = at.slice(1).filter((x) => x.correct).length;
        if (e.sr && e.sr.last > R) o.sr = e.sr;
      }
      for (const k of ["flag", "note", "cause"].concat(STAMPS)) if (e[k]) o[k] = e[k];
      return o;
    }
    // Mark, note and cause: the side that changed it last wins, and a removal counts as a change. Entries saved
    // before changes were timed carry no time: two of those merge the old way (either mark, this device's note).
    function newest(out, a, b, key, atKey) {
      const ta = a[atKey] || 0, tb = b[atKey] || 0, v = ta === tb ? a[key] || b[key] : ta > tb ? a[key] : b[key];
      if (v) out[key] = v;
      if (ta || tb) out[atKey] = Math.max(ta, tb);
    }
    function mergeEntry(a, b) {
      if (!a) return b; if (!b) return a;
      const R = Math.max(a.resetAt || 0, b.resetAt || 0);
      a = afterReset(a, R); b = afterReset(b, R);
      const seen = Object.create(null), attempts = [];
      for (const x of a.attempts.concat(b.attempts)) { const k = x.at + "|" + x.sessionId; if (!seen[k]) { seen[k] = true; attempts.push(x); } }
      attempts.sort((x, y) => x.at - y.at);
      const out = { attempts: attempts.slice(-MAX_ATTEMPTS), n: Math.max(a.n, b.n, attempts.length) };
      const fa = a.first, fb = b.first, f = fa && fb ? (fa.at <= fb.at ? fa : fb) : fa || fb;
      if (f) {
        out.first = f; out.firstAttemptCorrect = f.correct;
        if (attempts.length === out.n) {
          // Nothing was lost to the 8-attempt cap, so the repeat counters can be recounted exactly.
          out.repeatN = out.n - 1;
          out.repeatCorrect = attempts.slice(1).filter((x) => x.correct).length;
        } else {
          out.repeatN = Math.max(a.repeatN || 0, b.repeatN || 0, out.n - 1);
          out.repeatCorrect = Math.min(out.repeatN, Math.max(a.repeatCorrect || 0, b.repeatCorrect || 0));
        }
        const sa = a.sr, sb = b.sr; out.sr = sa && sb ? (sa.last >= sb.last ? sa : sb) : sa || sb;
        if (!out.sr) delete out.sr;
      } else out.n = 0;
      newest(out, a, b, "flag", "flagAt");
      newest(out, a, b, "note", "noteAt");
      newest(out, a, b, "cause", "causeAt");
      if (R) out.resetAt = R;
      return out;
    }
    function cleanSet(s) {
      if (!isObj(s) || typeof s.id !== "string" || !SID_RE.test(s.id) || !Array.isArray(s.questions)) return null;
      const qs = s.questions.filter((q) => validateQuestion(q).length === 0);
      return qs.length ? { id: s.id, name: isStr(s.name) ? s.name.slice(0, 80) : "Imported set", addedAt: isNum(s.addedAt) ? s.addedAt : now(), questions: qs } : null;
    }
    function importAll(obj, opt) {
      if (!isObj(obj) || obj.format !== "tbq-backup" || !isNum(obj.version) || obj.version > 1 || !isObj(obj.data)) return fail("invalid", "That file is not a practice backup from this app.");
      const d = obj.data, merge = !!(opt && opt.merge);
      if ((d.history !== undefined && !isObj(d.history)) || (d.sessions !== undefined && !Array.isArray(d.sessions)) || (d.custom !== undefined && !Array.isArray(d.custom)) ||
        (d.settings !== undefined && d.settings !== null && !isObj(d.settings)) || (d.activity !== undefined && d.activity !== null && !isObj(d.activity))) return fail("invalid", "That backup file is damaged or was edited.");
      const inHist = Object.create(null);
      for (const id of Object.keys(d.history || {})) { if (id.length > 60) continue; const e = cleanEntry(d.history[id]); if (e) inHist[id] = e; }
      const inSessions = (d.sessions || []).filter((s) => isObj(s) && validSession(s) && s.qids.length <= 5000 && s.qids.every((x) => typeof x === "string")).map((s) => hydrate(clone(s)));
      const inSets = (d.custom || []).map(cleanSet).filter(Boolean);
      const inGone = cleanGone(isObj(d.deleted) ? d.deleted.sessions : null);
      const results = [];
      if (!merge) {
        wipe();
        if (isObj(d.settings)) { S.settings = undefined; const s = Object.assign({}, SETTING_DEFAULTS); for (const k of Object.keys(SETTING_DEFAULTS)) if (own(d.settings, k) && SETTING_CHECKS[k](d.settings[k])) s[k] = d.settings[k]; S.settings = s; results.push(write(K.settings, s, false)); }
        if (isObj(d.plan)) { S.plan = cleanPlan(d.plan); results.push(write(K.plan, S.plan, false)); }
      }
      const h = hist();
      for (const id of Object.keys(inHist)) h.q[id] = merge ? mergeEntry(h.q[id], inHist[id]) : inHist[id];
      for (const id of Object.keys(inGone)) h.gone[id] = Math.max(h.gone[id] || 0, inGone[id]);
      h.gone = cleanGone(h.gone);
      results.push(saveHist());
      const act = activity();
      if (isObj(d.activity)) for (const k of Object.keys(d.activity)) if (DAY_RE.test(k) && parseDay(k) && isNum(d.activity[k]) && d.activity[k] > 0) act[k] = Math.max(act[k] || 0, Math.floor(d.activity[k]));
      results.push(saveActivity());
      const idx = index();
      let nSessions = 0;
      if (!S.sessions) S.sessions = Object.create(null);
      // A test deleted on another device goes here too, and is not brought back by an older copy.
      for (const id of Object.keys(h.gone)) { const i = idx.list.findIndex((e) => e.id === id); if (i >= 0) { dropSession(id); idx.list.splice(i, 1); } }
      for (const s of inSessions) {
        if (h.gone[s.id]) continue;
        const existing = loadSession(s.id);
        if (existing && !(existing.status !== "finished" && s.status === "finished")) continue;
        if (s.status === "finished" && !isObj(s.result)) continue;
        S.sessions[s.id] = s;
        results.push(saveSession(s));
        const sum = summary(s), i = idx.list.findIndex((e) => e.id === s.id);
        if (i < 0) idx.list.push(sum); else idx.list[i] = sum;
        nSessions++;
      }
      results.push(write(K.sessions, idx, true));
      const c = custom();
      let nSets = 0;
      for (const set of inSets) { if (c.sets.some((x) => x.id === set.id)) continue; c.sets.push(set); nSets++; }
      if (nSets) results.push(write(K.custom, c, false));
      if (bankState) rebuildCustomInBank();
      extImport(d.ext, merge);
      emit("import");
      return done({ imported: { questions: Object.keys(inHist).length, sessions: nSessions, customSets: nSets } }, ...results);
    }
    function wipe(opt) {
      const keepSettings = !!(opt && opt.keepSettings), keepCustom = !!(opt && opt.keepCustom);
      const keys = listKeys() || [K.settings, K.history, K.history + ".bak", K.sessions, K.sessions + ".bak", K.plan, K.activity, K.custom].concat(
        (S.index ? S.index.list : (read(K.sessions, (v) => Array.isArray(v.list), true) || { list: [] }).list).reduce((a, e) => a.concat([K.session + e.id, K.session + e.id + ".bak"]), []));
      for (const k of keys) {
        if (k === K.meta || (keepSettings && k === K.settings) || (keepCustom && k === K.custom)) continue;
        rawDel(k);
      }
      const keptSettings = keepSettings ? S.settings : undefined, keptCustom = keepCustom ? S.custom : undefined;
      S = {};
      if (keptSettings) S.settings = keptSettings;
      if (keptCustom) S.custom = keptCustom;
      S.plan = undefined;
      return true;
    }
    function resetAll(opt) {
      wipe(opt);
      if (bankState && !(opt && opt.keepCustom)) rebuildCustomInBank();
      emit("reset");
      return { ok: true };
    }
    function resetHistory(opt) {
      opt = isObj(opt) ? opt : {};
      const step = isStep(opt.step) ? opt.step : null, system = typeof opt.system === "string" && opt.system ? opt.system : null;
      if ((opt.step && !step) || (system && !SYSTEMS.includes(system))) return fail("invalid");
      if ((step || system) && !bankState) return fail("bank-not-loaded");
      const keepNotes = opt.keepNotes !== false, keepFlags = opt.keepFlags !== false, h = hist();
      let cleared = 0;
      for (const id of Object.keys(h.q)) {
        if (step || system) { const q = bankState.byId[id]; if (!q || (step && q.step !== step) || (system && q.system !== system)) continue; }
        const e = h.q[id], keep = { attempts: [], n: 0 }, t = now();
        if (e.n) cleared++;
        for (const k of STAMPS) if (e[k]) keep[k] = e[k];
        if (e.n || e.resetAt) keep.resetAt = t;
        if (keepFlags) { if (e.flag) keep.flag = true; } else if (e.flag || e.flagAt) keep.flagAt = t;
        if (keepNotes) { if (e.note) keep.note = e.note; } else if (e.note || e.noteAt) keep.noteAt = t;
        if (e.cause || e.causeAt) keep.causeAt = t;
        h.q[id] = keep; prune(id);
      }
      const results = [saveHist()];
      if (opt.sessions === true) {
        const idx = index();
        idx.list = idx.list.filter((e) => { if (e.status !== "finished" || (step && e.step !== step)) return true; dropSession(e.id); markGone(e.id); return false; });
        results.push(write(K.sessions, idx, true), saveHist());
      }
      emit("history");
      return done({ cleared: cleared }, ...results);
    }

    // ---------- custom sets ----------
    function rebuildCustomInBank() {
      const b = bankState;
      b.questions = b.questions.filter((q) => { if (String(fileOf[q.id]).indexOf("custom:") !== 0) return true; delete b.byId[q.id]; delete fileOf[q.id]; return false; });
      addCustomToBank(b);
    }
    function importQuestions(input, opt) {
      opt = isObj(opt) ? opt : {};
      let list = null, name = opt.name;
      if (Array.isArray(input)) list = input;
      else if (isObj(input) && Array.isArray(input.questions)) { list = input.questions; if (!isStr(name)) name = input.name || input.title; }
      else if (isObj(input) && input.id !== undefined) list = [input];
      if (!list || !list.length) return fail("invalid", "No questions were found in that file.", { errors: ["expected an array of questions"] });
      if (list.length > 2000) return fail("invalid", "That set is too large (2000 questions at most).", { errors: ["too many questions"] });
      const c = custom(), taken = new Set(), errors = [], good = [];
      for (const s of c.sets) for (const q of s.questions) taken.add(q.id);
      if (bankState) for (const q of bankState.questions) taken.add(q.id);
      list.forEach((q, i) => {
        const where = q && typeof q.id === "string" ? q.id.slice(0, 41) : "question " + (i + 1);
        const probs = validateQuestion(q, stepIds());
        if (!probs.length && taken.has(q.id)) probs.push("id is already used by another question");
        if (probs.length) { for (const p of probs.slice(0, 6)) errors.push(where + ": " + p); return; }
        taken.add(q.id); good.push(clone(q));
      });
      if (!good.length || (errors.length && !opt.skipInvalid)) return fail("invalid", errors.length + " problem" + (errors.length === 1 ? "" : "s") + " found; nothing was imported.", { errors: errors.slice(0, 200) });
      const set = { id: "c" + now().toString(36) + (idCounter++).toString(36), name: isStr(name) ? String(name).trim().slice(0, 80) : "My questions", addedAt: now(), questions: good };
      c.sets.push(set);
      const r = write(K.custom, c, false);
      if (!r.ok) { c.sets.pop(); return Object.assign({ errors: errors }, r); }
      if (bankState) rebuildCustomInBank();
      emit("custom");
      return { ok: true, set: { id: set.id, name: set.name, count: good.length, addedAt: set.addedAt, fileId: "custom:" + set.id }, errors: errors };
    }
    function customSets() { return custom().sets.map((s) => ({ id: s.id, name: s.name, count: s.questions.length, addedAt: s.addedAt, fileId: "custom:" + s.id })); }
    function removeCustomSet(id) {
      const c = custom(), i = c.sets.findIndex((s) => s.id === id);
      if (i < 0) return fail("not-found", "That question set is not on this device.");
      c.sets.splice(i, 1);
      const r = write(K.custom, c, false);
      if (bankState) rebuildCustomInBank();
      emit("custom");
      return done(null, r);
    }

    function storageInfo() {
      let used = null;
      const keys = listKeys();
      if (keys) { used = 0; for (const k of keys) { const v = rawGet(k); used += k.length + (v ? v.length : 0); } }
      return { kind: storageKind, persistent: storageKind !== "memory", usedBytes: used };
    }
    function orElse(fn, fallback) { return function () { try { return fn.apply(null, arguments); } catch (e) { return typeof fallback === "function" ? fallback() : fallback; } }; }

    return {
      create: create, SCHEMA: SCHEMA, PREFIX: PREFIX,
      util: { wilson: wilson, dayKey: dayKey, isoWeek: isoWeek, addDays: addDays, dayDiff: dayDiff },
      storageInfo: orElse(storageInfo, { kind: storageKind, persistent: false, usedBytes: null }),
      diagnostics: () => ({ recovered: diag.recovered.slice(), lost: diag.lost.slice(), lastError: diag.lastError }),
      subscribe: (fn) => { if (typeof fn !== "function") return () => {}; listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
      reload: () => { S = {}; },
      // bank
      loadBank: loadBank, bank: () => bankState, getQuestion: getQuestion, files: orElse(files, () => []), taxonomy: taxonomy, label: label,
      modeLabel: modeLabel, listQuestions: orElse(listQuestions, () => []),
      examConfig: orElse(examConfig, null),
      counts: orElse(counts, () => ({ total: 0, used: 0, unused: 0, correct: 0, incorrect: 0, missed: 0, flagged: 0, due: 0 })),
      questionStatus: orElse(questionStatus, () => ({ status: "unused", flagged: false, due: false, dueDay: null, attempts: 0, firstAttemptCorrect: null, note: "", errorCause: null })),
      // settings
      getSettings: orElse(getSettings, () => Object.assign({}, SETTING_DEFAULTS)), setSettings: safe(setSettings), resetSettings: safe(resetSettings),
      // sessions
      createSession: safe(createSession), getSession: orElse(getSession, null), listSessions: orElse(listSessions, () => []), activeSession: orElse(activeSession, null),
      recordAnswer: safe(recordAnswer), submitQuestion: safe(submitQuestion), setFlag: safe(setFlag), setNote: safe(setNote), setPosition: safe(setPosition),
      tick: safe(tick), pause: safe(pause), resume: safe(resume), setBreak: safe(setBreak), nextBlock: safe(nextBlock), finishSession: safe(finishSession),
      getResults: orElse(getResults, null), deleteSession: safe(deleteSession),
      // history
      getHistory: orElse(getHistory, null), setQuestionFlag: safe(setQuestionFlag), setQuestionNote: safe(setQuestionNote), setErrorCause: safe(setErrorCause), notes: orElse(notes, () => []),
      // spaced review
      dueQuestions: orElse(dueQuestions, () => []), dueCount: orElse(dueCount, 0),
      // analytics
      stats: stats, readiness: readiness, weakestFilter: weakestFilter,
      // plan
      getPlan: orElse(getPlan, null), setPlan: safe(setPlan), planStatus: planStatus,
      activity: orElse(() => Object.assign({}, activity()), () => ({})),
      // backup / reset
      exportAll: exportAll, importAll: safe(importAll), resetAll: safe(resetAll), resetHistory: safe(resetHistory),
      // custom sets
      importQuestions: safe(importQuestions), validateQuestion: (q) => validateQuestion(q, stepIds()), customSets: orElse(customSets, () => []), removeCustomSet: safe(removeCustomSet),
      // pool hooks (js/report.js)
      setPool: safe(setPool), pool: () => ({ overrides: Object.keys(poolOverrides), exclude: [...poolExclude] }),
      questionFile: (id) => (typeof id === "string" && fileOf[id]) || null,
      registerBackup: (name, part) => { if (typeof name === "string" && part && typeof part.exportData === "function" && typeof part.importData === "function") backupParts[name] = part; }
    };
  }

  const api = create();
  if (root) { root.TBQ = root.TBQ || {}; root.TBQ.store = api; }
  if (typeof module !== "undefined" && module && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : null);
