/* store.js — data and saved progress for /mcat/ (MCAT Practice by TebScribe).
 * Classic script (window.TBM.store) and a CommonJS module for node tests:
 *   const S = require("../mcat/js/store.js"); const store = S.create({ storage, now, fetchJson, random });
 * No dependencies. Everything is kept in localStorage under the prefix "tbm:" (nothing leaves the browser).
 *
 * BANK  data/manifest.json lists the question files and their section; files load lazily per section (ensure()).
 *   Passage questions keep their file order. A "unit" is one passage with some of its questions ({pid, qids}) or one
 *   discrete question ({qid}). Sessions are built from units, so a passage always stays whole.
 *
 * KEYS  tbm:qp        { qid: { a attempts, c correct, last 1|0, t time, ms total ms, f flagged 1|0 } }
 *       tbm:srs       { "q:<qid>" | "c:<qid>": { box, due (day number), streak, lastOk, n, learned } }
 *       tbm:agg       { traps: {type: n}, qtypes: {qtype: {a, c}}, pace: {section: {n, ms}}, read: {n, ms} }
 *       tbm:sessions  [ summary of each test, newest first ]      tbm:s:<id>  the full test
 *       tbm:active    id of the test in progress                  tbm:cars    CARS daily streak + trainer options
 *       tbm:settings  { theme }
 * SPACED REVIEW  missed questions and "Not yet" cards come back after 1, 3, 7, 14, 30 days; three correct recalls on
 *   separate days = learned. Learned items stay on the 14- and 30-day maintenance reviews (then every 30 days).
 *   A miss starts again at 1 day. Only the first grade of a day moves an item: a miss and a correct answer on the
 *   same day keep it due tomorrow.
 */
(function (root) {
  "use strict";

  var PREFIX = "tbm:";
  var SECTIONS = {
    cp: { id: "cp", name: "Chemical and Physical Foundations of Biological Systems", short: "Chem/Phys", abbr: "C/P", q: 59, min: 95, passages: 10, discretes: 15, sci: true },
    cars: { id: "cars", name: "Critical Analysis and Reasoning Skills", short: "CARS", abbr: "CARS", q: 53, min: 90, passages: 9, discretes: 0, sci: false },
    bb: { id: "bb", name: "Biological and Biochemical Foundations of Living Systems", short: "Bio/Biochem", abbr: "B/B", q: 59, min: 95, passages: 10, discretes: 15, sci: true },
    ps: { id: "ps", name: "Psychological, Social, and Biological Foundations of Behavior", short: "Psych/Soc", abbr: "P/S", q: 59, min: 95, passages: 10, discretes: 15, sci: true }
  };
  var ORDER = ["cp", "cars", "bb", "ps"];
  var BREAKS = { cp: 10, cars: 30, bb: 10 };            // optional break (minutes) after that section in a full-length exam
  var HALF = { passages: 5, discretes: 8 };
  var SRS_DAYS = [1, 3, 7, 14, 30];
  var LEARNED = 3;
  var SUBJECTS = {
    "biochemistry": "Biochemistry", "biology": "Biology", "general-chemistry": "General chemistry", "organic-chemistry": "Organic chemistry",
    "physics": "Physics", "psychology": "Psychology", "sociology": "Sociology", "cars-humanities": "CARS: humanities", "cars-social-sciences": "CARS: social sciences"
  };
  var SKILLS = {
    "knowledge": "Knowledge of scientific concepts", "reasoning": "Scientific reasoning and problem solving", "research-design": "Research design and execution",
    "data-stats": "Data-based and statistical reasoning", "foundations": "Foundations of comprehension", "within-text": "Reasoning within the text", "beyond-text": "Reasoning beyond the text"
  };
  // "High-yield" pool: difficulty >= 2 in the subjects with the largest share of the exam, plus anything tagged high-yield.
  var TOP_SUBJECTS = ["biochemistry", "biology", "general-chemistry", "psychology"];
  var POOLS = ["all", "unused", "incorrect", "flagged", "highyield", "due"];
  var MAX_SESSIONS = 60;

  function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  // Seconds per question at the real pace of the section (95 min / 59, 90 min / 53).
  function paceSec(sec) { var S = SECTIONS[sec] || SECTIONS.cp; return (S.min * 60) / S.q; }
  function dayNum(ts) { var d = new Date(ts); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); }
  function dateStr(ts) { var d = new Date(ts); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function dayOfStr(ds) { var p = ds.split("-").map(Number); return dayNum(new Date(p[0], p[1] - 1, p[2], 12).getTime()); }
  function dayStart(day) { var d = new Date(day * 86400000); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12).getTime(); }
  function hash(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // Next state of a spaced-review item after a recall. Pure (exported for tests).
  function srsNext(item, correct, day) {
    var it = isObj(item) ? clone(item) : { box: -1, streak: 0, lastOk: null, n: 0, learned: false };
    it.n = (it.n || 0) + 1;
    // Already graded today: a correct answer after a miss (or a second correct answer) the same day changes nothing.
    if (correct && (it.lastMiss === day || it.lastOk === day)) return it;
    if (!correct) { it.box = 0; it.streak = 0; it.due = day + SRS_DAYS[0]; it.learned = false; it.lastMiss = day; return it; }
    if (it.lastOk !== day) { it.streak = (it.streak || 0) + 1; it.lastOk = day; }
    it.box = Math.min((typeof it.box === "number" ? it.box : -1) + 1, SRS_DAYS.length - 1);
    it.due = day + SRS_DAYS[it.box];
    it.learned = it.streak >= LEARNED;
    return it;
  }

  function create(opt) {
    opt = opt || {};
    var storage = opt.storage || (typeof localStorage !== "undefined" ? localStorage : null);
    var now = opt.now || function () { return Date.now(); };
    var random = opt.random || Math.random;
    var fetchJson = opt.fetchJson || function (url) {
      return fetch(url, { credentials: "same-origin" }).then(function (r) { if (!r.ok) throw new Error(url + " " + r.status); return r.json(); });
    };
    var base = opt.base || "data/";

    /* ---------- storage ---------- */
    function get(k, dflt) {
      try { var v = storage && storage.getItem(PREFIX + k); return v == null ? dflt : JSON.parse(v); } catch (e) { return dflt; }
    }
    function set(k, v) {
      try { storage.setItem(PREFIX + k, JSON.stringify(v)); return true; } catch (e) { return false; }
    }
    function del(k) { try { storage.removeItem(PREFIX + k); } catch (e) {} }
    function allKeys() {
      var out = [];
      try { for (var i = 0; i < storage.length; i++) { var k = storage.key(i); if (k && k.indexOf(PREFIX) === 0) out.push(k); } } catch (e) {}
      return out;
    }

    /* ---------- bank ---------- */
    var manifest = null, manifestP = null;
    var loaded = {}, loading = {};
    var Q = Object.create(null), P = Object.create(null), PQ = Object.create(null);
    var qList = [], pList = [];

    function loadManifest() {
      if (manifest) return Promise.resolve(manifest);
      if (!manifestP) manifestP = Promise.resolve().then(function () { return fetchJson(base + "manifest.json"); }).then(function (m) {
        if (!m || !Array.isArray(m.files)) throw new Error("manifest.json is not valid");
        manifest = m; return m;
      }, function (e) { manifestP = null; throw e; });
      return manifestP;
    }
    function addDoc(doc) {
      if (!doc || !Array.isArray(doc.questions)) return;
      (doc.passages || []).forEach(function (p) { if (p && p.id && !P[p.id]) { P[p.id] = p; PQ[p.id] = []; pList.push(p); } });
      doc.questions.forEach(function (q) {
        if (!q || !q.id || Q[q.id]) return;
        Q[q.id] = q; qList.push(q);
        if (q.passageId) { (PQ[q.passageId] = PQ[q.passageId] || []).push(q.id); }
      });
    }
    function ensure(secs) {
      secs = (secs || ORDER).filter(function (s) { return SECTIONS[s]; });
      return loadManifest().then(function (m) {
        var jobs = [];
        m.files.forEach(function (f) {
          if (secs.indexOf(f.section) < 0 || loaded[f.file]) return;
          if (!loading[f.file]) loading[f.file] = Promise.resolve().then(function () { return fetchJson(base + f.file); }).then(function (doc) {
            addDoc(doc); loaded[f.file] = true;
          }, function (e) { delete loading[f.file]; throw e; });
          jobs.push(loading[f.file]);
        });
        return Promise.all(jobs);
      }).then(function () { return api; });
    }
    function loadedFiles() { return Object.keys(loaded).map(function (f) { return base + f; }); }
    function allFiles() { return manifest ? manifest.files.map(function (f) { return base + f.file; }) : []; }
    function bankCounts() {
      var out = {};
      ORDER.forEach(function (s) { out[s] = 0; });
      if (manifest) manifest.files.forEach(function (f) { if (out[f.section] != null) out[f.section] += f.count || 0; });
      return out;
    }
    function getQuestion(id) { return Q[id] || null; }
    function getPassage(id) { return P[id] || null; }
    function passageQids(pid) { return (PQ[pid] || []).slice(); }
    function questions(filter) { return qList.filter(filter || function () { return true; }); }
    function passages(sec) { return pList.filter(function (p) { return !sec || p.section === sec; }); }
    function isHighYield(q) {
      if (!q) return false;
      if (Array.isArray(q.tags) && q.tags.indexOf("high-yield") > -1) return true;
      return q.difficulty >= 2 && TOP_SUBJECTS.indexOf(q.system) > -1;
    }

    /* ---------- progress ---------- */
    // Readers fall back to defaults when saved data has the wrong shape (an old or hand-edited backup), so a bad
    // value never breaks a screen.
    function objMap(k) {
      var v = get(k, {});
      if (!isObj(v)) return {};
      Object.keys(v).forEach(function (id) { if (!isObj(v[id])) delete v[id]; });
      return v;
    }
    function qp() { return objMap("qp"); }
    function srsAll() { return objMap("srs"); }
    function today() { return dayNum(now()); }
    function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

    function srsGrade(key, correct) {
      var all = srsAll();
      all[key] = srsNext(all[key], !!correct, today());
      set("srs", all);
      return all[key];
    }
    function srsGet(key) { return srsAll()[key] || null; }
    function dueKeys(prefix) {
      var d = today(), all = srsAll();
      return Object.keys(all).filter(function (k) { var it = all[k]; return (!prefix || k.indexOf(prefix) === 0) && isObj(it) && typeof it.due === "number" && it.due <= d; });
    }
    function dueCount() { return dueKeys().length; }
    function dueQids() { return dueKeys("q:").map(function (k) { return k.slice(2); }); }

    // One answer becomes part of the learner's record (progress, spaced review, CARS trap and pacing tallies).
    function recordAnswer(qid, sel, ms) {
      var q = Q[qid]; if (!q) return null;
      var ok = sel != null && sel === q.answer;
      var all = qp(), r = all[qid] || { a: 0, c: 0, ms: 0 };
      r.a++; if (ok) r.c++; if (sel == null) r.b = (r.b || 0) + 1; r.last = ok ? 1 : 0; r.t = now(); r.ms = (r.ms || 0) + Math.max(0, Math.round(ms || 0));
      all[qid] = r; set("qp", all);
      var key = "q:" + qid, have = srsGet(key);
      if (!ok || have) srsGrade(key, ok);
      var agg = aggObj();
      var pc = agg.pace[q.step] = agg.pace[q.step] || { n: 0, ms: 0 };
      if (ms > 0) { pc.n++; pc.ms += Math.round(ms); }
      var ex = q.explanation || {};
      if (q.step === "cars") {
        if (ex.qtype) { var t = agg.qtypes[ex.qtype] = agg.qtypes[ex.qtype] || { a: 0, c: 0 }; t.a++; if (ok) t.c++; }
        if (!ok && sel && ex.traps && ex.traps[sel]) agg.traps[ex.traps[sel]] = (agg.traps[ex.traps[sel]] || 0) + 1;
      }
      set("agg", agg);
      return { correct: ok };
    }
    function setQuestionFlag(qid, on) {
      var all = qp(), r = all[qid] || { a: 0, c: 0, ms: 0 };
      if (on) r.f = 1; else delete r.f;
      all[qid] = r; set("qp", all);
    }
    function progress() { return qp(); }
    function aggObj() {
      var a = get("agg", {});
      if (!isObj(a)) a = {};
      ["pace", "traps", "qtypes"].forEach(function (k) { if (!isObj(a[k])) a[k] = {}; });
      if (a.read != null && !isObj(a.read)) delete a.read;
      return a;
    }
    function agg() { return aggObj(); }
    function addReading(ms) {
      var a = aggObj(); a.read = a.read || { n: 0, ms: 0 }; a.read.n++; a.read.ms += Math.max(0, Math.round(ms || 0)); set("agg", a);
    }

    function passageSeen(pid, prog) { prog = prog || qp(); return (PQ[pid] || []).some(function (id) { return prog[id] && prog[id].a > 0; }); }

    /* ---------- building tests ---------- */
    // qids -> units, keeping passage questions together in passage order.
    function unitsFromQids(qids) {
      var seen = {}, units = [], byP = {};
      qids.forEach(function (id) {
        var q = Q[id]; if (!q || seen[id]) return; seen[id] = 1;
        if (q.passageId) {
          if (!byP[q.passageId]) { byP[q.passageId] = { pid: q.passageId, qids: [] }; units.push(byP[q.passageId]); }
          byP[q.passageId].qids.push(id);
        } else units.push({ qid: id });
      });
      units.forEach(function (u) { if (u.pid) { var order = PQ[u.pid] || []; u.qids.sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); }); } });
      return units;
    }
    function unitQids(units) { var out = []; units.forEach(function (u) { if (u.pid) out.push.apply(out, u.qids); else out.push(u.qid); }); return out; }
    // Science sections: passages with the discrete questions spread between them (as on the real test).
    function interleave(pUnits, dUnits) {
      if (!dUnits.length) return pUnits.slice();
      if (!pUnits.length) return dUnits.slice();
      var out = [], groups = 3, per = Math.ceil(dUnits.length / groups), pp = Math.ceil(pUnits.length / groups), di = 0, pi = 0;
      for (var g = 0; g < groups; g++) {
        out.push.apply(out, pUnits.slice(pi, pi + pp)); pi += pp;
        out.push.apply(out, dUnits.slice(di, di + per)); di += per;
      }
      out.push.apply(out, pUnits.slice(pi)); out.push.apply(out, dUnits.slice(di));
      return out;
    }
    // Ordered candidates: unseen first, random within each tier.
    function preferUnseen(items, seenFn) {
      var a = [], b = [];
      shuffle(items).forEach(function (x) { (seenFn(x) ? b : a).push(x); });
      return a.concat(b);
    }
    // A section form: real length (10 passages + 15 discretes; CARS 9 passages) or half (5 + 8; CARS 5).
    function buildSection(sec, o) {
      o = o || {};
      var S = SECTIONS[sec], prog = qp();
      var nP = o.half ? (sec === "cars" ? 5 : HALF.passages) : S.passages;
      var nD = sec === "cars" ? 0 : (o.half ? HALF.discretes : S.discretes);
      var excl = o.exclude || {};
      var ps = preferUnseen(passages(sec).filter(function (p) { return (PQ[p.id] || []).length && !excl[p.id]; }), function (p) { return passageSeen(p.id, prog); });
      var chosen = ps.slice(0, nP);
      // nudge the passage-question total toward the real one (about 44 in science, 53 in CARS) by swapping same-tier passages
      var target = o.half ? Math.round((sec === "cars" ? 53 : 44) * nP / S.passages) : (sec === "cars" ? 53 : 44);
      var rest = ps.slice(nP), total = function () { return chosen.reduce(function (n, p) { return n + PQ[p.id].length; }, 0); };
      for (var guard = 0; guard < 40 && rest.length; guard++) {
        var diff = total() - target; if (!diff) break;
        var best = null;
        chosen.forEach(function (c, ci) {
          rest.forEach(function (r, ri) {
            if (passageSeen(c.id, prog) !== passageSeen(r.id, prog)) return;
            var nd = Math.abs(diff - PQ[c.id].length + PQ[r.id].length);
            if (nd < Math.abs(diff) && (!best || nd < best.nd)) best = { ci: ci, ri: ri, nd: nd };
          });
        });
        if (!best) break;
        var t = chosen[best.ci]; chosen[best.ci] = rest[best.ri]; rest[best.ri] = t;
      }
      var units0 = shuffle(chosen).map(function (p) { return { pid: p.id, qids: PQ[p.id].slice() }; });
      // Full CARS: the real section is 53 questions in 90 minutes. Passages here have 6 questions, so 9 of them make 54;
      // drop the last question of randomly chosen passages (one each, keeping at least 5) down to 53.
      if (sec === "cars" && !o.half) {
        var extra = units0.reduce(function (n, u) { return n + u.qids.length; }, 0) - S.q;
        shuffle(units0.filter(function (u) { return u.qids.length > 5; })).slice(0, Math.max(0, extra)).forEach(function (u) { u.qids.pop(); });
      }
      var ds = [];
      if (nD) {
        // Discretes fill the section up to the real total (59; half length about 30), at most 15 (half: 8), at least 5
        // (half: 3). With the real exam's ~4.4-question passages that is 10 passages + 15 discretes; with longer
        // passages there are fewer discretes, so the question count and the time stay real.
        var targetTotal = o.half ? Math.round(S.q / 2) : S.q;
        var want = Math.max(o.half ? 3 : 5, Math.min(nD, targetTotal - total()));
        ds = preferUnseen(questions(function (q) { return q.step === sec && !q.passageId && !excl[q.id]; }), function (q) { return prog[q.id] && prog[q.id].a > 0; }).slice(0, want);
      }
      var units = interleave(units0, ds.map(function (q) { return { qid: q.id }; }));
      var qids = unitQids(units);
      var realCount = o.half ? null : S.q;
      var timeSec = (!o.half && qids.length === S.q) ? S.min * 60 : Math.round((qids.length * paceSec(sec)) / 60) * 60;
      var shortened = o.half ? qids.length < (sec === "cars" ? 25 : 26) : qids.length < S.q - 2;
      return { sec: sec, name: S.name, units: units, qids: qids, timeSec: timeSec, shortened: shortened, half: !!o.half, realCount: realCount };
    }
    function buildFullExam() { return ORDER.map(function (s) { return buildSection(s); }); }

    function poolMatch(pool, q, prog, due) {
      var r = prog[q.id];
      switch (pool) {
        case "unused": return !r || !r.a;
        case "incorrect": return !!r && r.a > 0 && r.last === 0;
        case "flagged": return !!r && r.f === 1;
        case "highyield": return isHighYield(q);
        case "due": return !!due[q.id];
        default: return true;
      }
    }
    // Custom practice. f: { secs[], subjects[], skills[], topics[], difficulty[], pool, size, sizeBy: "questions"|"passages" }
    function buildCustom(f) {
      f = f || {};
      var prog = qp(), due = {}; dueQids().forEach(function (id) { due[id] = 1; });
      var has = function (arr, v) { return !Array.isArray(arr) || !arr.length || arr.indexOf(v) > -1; };
      var match = questions(function (q) {
        return has(f.secs, q.step) && has(f.subjects, q.system) && has(f.skills, q.discipline) && has(f.topics, q.topic) &&
          has(f.difficulty, q.difficulty) && poolMatch(f.pool || "all", q, prog, due);
      });
      var units = shuffle(unitsFromQids(match.map(function (q) { return q.id; })));
      var size = Math.max(1, Math.round(Number(f.size) || 10)), out = [], n = 0;
      var byPassages = f.sizeBy === "passages";
      for (var i = 0; i < units.length; i++) {
        var u = units[i];
        if (byPassages) { if (!u.pid) continue; if (n >= size) break; out.push(u); n++; }
        else { if (n >= size) break; out.push(u); n += u.pid ? u.qids.length : 1; }
      }
      var qids = unitQids(out);
      var secs = {}; qids.forEach(function (id) { secs[Q[id].step] = 1; });
      var timeSec = Math.round(qids.reduce(function (t, id) { return t + (Q[id].step === "cars" ? 102 : 96); }, 0));
      return { units: out, qids: qids, available: match.length, secs: Object.keys(secs), timeSec: timeSec };
    }
    function wrongQids(f) {
      f = f || {}; var prog = qp();
      return Object.keys(prog).filter(function (id) {
        var q = Q[id], r = prog[id];
        return q && r.a > 0 && r.last === 0 && (!f.sec || q.step === f.sec) && (!f.subject || q.system === f.subject);
      });
    }
    function flaggedQids() { var prog = qp(); return Object.keys(prog).filter(function (id) { return Q[id] && prog[id].f === 1; }); }
    // Same questions; passages (and discretes) in a new random order.
    function buildRetest(qids) {
      var units = shuffle(unitsFromQids(qids));
      var q = unitQids(units), secs = {};
      q.forEach(function (id) { secs[Q[id].step] = 1; });
      return { units: units, qids: q, secs: Object.keys(secs), timeSec: Math.round(q.reduce(function (t, id) { return t + (Q[id].step === "cars" ? 102 : 96); }, 0)) };
    }

    /* ---------- sessions ---------- */
    function newId() { return "s" + now().toString(36) + Math.floor(random() * 1e6).toString(36); }
    function index() { var v = get("sessions", []); return Array.isArray(v) ? v.filter(function (x) { return isObj(x) && typeof x.id === "string"; }) : []; }
    function validSession(s) { return isObj(s) && typeof s.id === "string" && Array.isArray(s.sections) && s.sections.every(function (x) { return isObj(x) && Array.isArray(x.qids); }); }
    function summary(s) {
      return { id: s.id, mode: s.mode, title: s.title, created: s.created, finished: s.finished || null, status: s.status, timed: !!s.timed,
        tutor: !!s.tutor, total: s.results ? s.results.total : s.sections.reduce(function (n, x) { return n + x.qids.length; }, 0),
        correct: s.results ? s.results.correct : null, secs: s.sections.map(function (x) { return x.sec; }) };
    }
    function writeIndex(s) {
      var idx = index().filter(function (x) { return x.id !== s.id; });
      idx.unshift(summary(s));
      var finished = idx.filter(function (x) { return x.status === "finished"; });
      if (finished.length > MAX_SESSIONS) finished.slice(MAX_SESSIONS).forEach(function (x) { del("s:" + x.id); idx = idx.filter(function (y) { return y.id !== x.id; }); });
      set("sessions", idx);
    }
    // spec: { mode, title, timed, tutor, size, sections: [{ sec, name, units, qids, timeSec }], opts }
    function createSession(spec) {
      spec = spec || {};
      var secs = (spec.sections || []).filter(function (x) { return x && x.qids && x.qids.length; });
      if (!secs.length) return { ok: false, error: "No questions match. Change the filters and try again." };
      var needs = {};
      secs.forEach(function (x) { x.qids.forEach(function (id) { if (Q[id]) needs[Q[id].step] = 1; }); });
      var s = {
        v: 1, id: newId(), mode: spec.mode || "custom", title: spec.title || "Practice", created: now(), status: "active",
        timed: !!spec.timed, tutor: !!spec.tutor, size: spec.size || null, opts: spec.opts || {}, needs: Object.keys(needs),
        secIndex: 0, phase: spec.phase || "intro", pos: 0, review: null, breakMs: null,
        sections: secs.map(function (x) {
          return { sec: x.sec, name: x.name || (SECTIONS[x.sec] ? SECTIONS[x.sec].name : "Practice"), units: x.units, qids: x.qids.slice(),
            timeSec: x.timeSec || 0, remainingMs: (x.timeSec || 0) * 1000, elapsedMs: 0, status: "pending", endReason: null, shortened: !!x.shortened };
        }),
        answers: {}, marks: {}, trainer: spec.trainer || null
      };
      // Retests start with the saved flags so that un-flagging there clears them (finishSession, opts.syncFlags).
      if (s.opts.syncFlags) {
        var prog = qp();
        secs.forEach(function (x) { x.qids.forEach(function (id) { if (prog[id] && prog[id].f === 1) s.answers[id] = { flag: 1 }; }); });
      }
      set("s:" + s.id, s); writeIndex(s); set("active", s.id);
      return { ok: true, session: s };
    }
    function getSession(id) {
      if (!id) return null;
      var s = get("s:" + id, null);
      if (!validSession(s)) return null;
      if (!isObj(s.answers)) s.answers = {};
      if (!isObj(s.marks)) s.marks = {};
      return s;
    }
    function saveSession(s) { if (!s || !s.id) return false; var ok = set("s:" + s.id, s); if (ok) writeIndex(s); return ok; }
    function listSessions() { return index(); }
    function activeId() { var id = get("active", null); if (typeof id !== "string") return null; var s = id && getSession(id); return s && s.status === "active" ? id : null; }
    function deleteSession(id) { del("s:" + id); set("sessions", index().filter(function (x) { return x.id !== id; })); if (get("active", null) === id) del("active"); }
    function abandonSession(id) { var s = getSession(id); if (!s) return; deleteSession(id); }

    // Ends the current section. Returns what comes next: "break" | "intro" | "finished".
    function endSection(s, reason) {
      var cur = s.sections[s.secIndex]; if (!cur) return "finished";
      cur.status = "done"; cur.endReason = reason === "time" ? "time" : "user";
      if (s.secIndex >= s.sections.length - 1) { s.phase = "done"; return "finished"; }
      var brk = s.mode === "full" ? BREAKS[cur.sec] : null;
      s.secIndex++; s.pos = 0; s.review = null;
      if (brk) { s.phase = "break"; s.breakMs = brk * 60000; return "break"; }
      s.phase = "intro"; return "intro";
    }

    function scoreSession(s) {
      var res = { total: 0, answered: 0, correct: 0, bySection: {}, byStep: {}, bySubject: {}, bySkill: {}, byTopic: {}, byQtype: {}, byTrap: {}, items: [] };
      var bump = function (map, k, ok) { if (!k) return; var r = map[k] = map[k] || { n: 0, c: 0 }; r.n++; if (ok) r.c++; };
      s.sections.forEach(function (x) {
        var sr = res.bySection[x.sec] = res.bySection[x.sec] || { n: 0, c: 0, sec: x.sec, name: x.name, usedMs: 0, timeSec: 0 };
        sr.usedMs += x.elapsedMs || 0; sr.timeSec += x.timeSec || 0;
        x.qids.forEach(function (id) {
          var q = Q[id], a = s.answers[id] || {};
          if (!q) return;
          var sel = a.sel == null ? null : a.sel, ok = sel === q.answer;
          res.total++; if (sel) res.answered++; if (ok) res.correct++;
          sr.n++; if (ok) sr.c++;
          bump(res.byStep, q.step, ok);
          bump(res.bySubject, q.system, ok); bump(res.bySkill, q.discipline, ok); bump(res.byTopic, q.topic, ok);
          var ex = q.explanation || {};
          if (q.step === "cars") {
            bump(res.byQtype, ex.qtype, ok);
            if (!ok && sel && ex.traps && ex.traps[sel]) res.byTrap[ex.traps[sel]] = (res.byTrap[ex.traps[sel]] || 0) + 1;
          }
          res.items.push({ qid: id, sel: sel, correct: ok, ms: a.ms || 0, flag: !!a.flag, sec: x.sec });
        });
      });
      res.pct = res.total ? Math.round((res.correct / res.total) * 100) : 0;
      return res;
    }
    function finishSession(id) {
      var s = getSession(id); if (!s) return { ok: false };
      if (s.status === "finished") return { ok: true, already: true, session: s, results: s.results };
      s.sections.forEach(function (x) {
        x.qids.forEach(function (qid) {
          var a = s.answers[qid] = s.answers[qid] || {};
          if (!a.recorded) { recordAnswer(qid, a.sel == null ? null : a.sel, a.ms || 0); a.recorded = 1; }
          if (a.flag) setQuestionFlag(qid, true);
          else if (s.opts && s.opts.syncFlags) { var pr = qp()[qid]; if (pr && pr.f === 1) setQuestionFlag(qid, false); }
        });
        if (x.status !== "done") x.status = "done";
      });
      s.results = scoreSession(s);
      delete s.results.items;
      s.status = "finished"; s.finished = now(); s.phase = "done";
      if (s.trainer && s.trainer.readMs) addReading(s.trainer.readMs);
      saveSession(s);
      if (get("active", null) === id) del("active");
      return { ok: true, session: s, results: s.results };
    }

    /* ---------- statistics (all practice so far) ---------- */
    function stats() {
      var prog = qp(), out = { attempts: 0, correct: 0, unique: 0, blank: 0, bySection: {}, bySubject: {}, bySkill: {}, byTopic: {} };
      var bump = function (map, k, r) { if (!k) return; var x = map[k] = map[k] || { n: 0, c: 0 }; x.n += r.a; x.c += r.c; };
      Object.keys(prog).forEach(function (id) {
        var r = prog[id], q = Q[id]; if (!r || !r.a) return;
        out.attempts += r.a; out.correct += r.c; out.unique++; out.blank += r.b || 0;
        if (!q) return;
        bump(out.bySection, q.step, r); bump(out.bySubject, q.system, r); bump(out.bySkill, q.discipline, r); bump(out.byTopic, q.topic, r);
      });
      var a = aggObj();
      out.traps = a.traps; out.pace = a.pace; out.read = a.read || null;
      // saved as {a attempts, c correct}; tables read {n, c} (older saves may hold either)
      out.qtypes = {};
      Object.keys(a.qtypes).forEach(function (k) {
        var t = a.qtypes[k]; if (!isObj(t)) return;
        var n = Number(t.a != null ? t.a : t.n) || 0;
        if (n > 0) out.qtypes[k] = { n: n, c: Math.min(n, Number(t.c) || 0), a: n };
      });
      out.due = dueCount();
      var srs = srsAll(); out.learned = Object.keys(srs).filter(function (k) { return srs[k].learned; }).length;
      return out;
    }

    /* ---------- CARS daily passage + trainer options ---------- */
    function carsState() { var c = get("cars", {}); if (!isObj(c)) c = {}; if (!isObj(c.days)) delete c.days; return c; }
    function carsDailyPid(ts) {
      var ps = passages("cars").filter(function (p) { return (PQ[p.id] || []).length; }).map(function (p) { return p.id; }).sort();
      if (!ps.length) return null;
      return ps[hash("tbm-daily:" + dateStr(ts == null ? now() : ts)) % ps.length];
    }
    function carsStreak() {
      var c = carsState(), d = today();
      if (!c.lastDay || c.lastDay < d - 1) return 0;
      return c.streak || 0;
    }
    function carsBest() { return carsState().best || 0; }
    function carsDailyDone(ts) { var c = carsState(); return !!(c.days && c.days[dateStr(ts == null ? now() : ts)]); }
    // ds: the date ("YYYY-MM-DD") the daily passage was started on (session opts.dailyDate), so a passage started before
    // midnight and finished after it counts for the day it belongs to. Defaults to today.
    function markCarsDaily(sid, ds) {
      var c = carsState(), d;
      ds = typeof ds === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ds) ? ds : dateStr(now());
      d = dayOfStr(ds);
      c.days = c.days || {};
      if (c.days[ds]) return c.streak || 1;
      c.days[ds] = sid || 1;
      if (typeof c.lastDay === "number" && d < c.lastDay) {
        // a late finish of an earlier day: it can only join up a run that ends on lastDay
        var run = 0; for (var x = c.lastDay; c.days[dateStr(dayStart(x))]; x--) run++;
        c.streak = Math.max(c.streak || 0, run);
      } else {
        c.streak = c.lastDay === d - 1 ? (c.streak || 0) + 1 : (c.lastDay === d ? (c.streak || 1) : 1);
        c.lastDay = d;
      }
      c.best = Math.max(c.best || 0, c.streak);
      var keys = Object.keys(c.days).sort(); if (keys.length > 400) keys.slice(0, keys.length - 400).forEach(function (k) { delete c.days[k]; });
      set("cars", c);
      return c.streak;
    }
    function carsOpts() { var c = carsState(); var o = c.opts || {}; return { gate: o.gate !== false, predict: !!o.predict, budget: !!o.budget }; }
    function setCarsOpts(o) { var c = carsState(); c.opts = Object.assign(carsOpts(), o || {}); set("cars", c); return c.opts; }

    /* ---------- learn cards ---------- */
    function cardsFor(subject) {
      return qList.filter(function (q) { return (!subject || q.system === subject) && q.explanation && Array.isArray(q.explanation.highYield) && q.explanation.highYield.length; });
    }
    function cardGrade(qid, knew) { return srsGrade("c:" + qid, !!knew); }
    function cardState(qid) { return srsGet("c:" + qid); }

    /* ---------- settings, backup ---------- */
    function settings() { var v = get("settings", {}); return Object.assign({ theme: "auto" }, isObj(v) ? v : {}); }
    function saveSettings(o) { var s = Object.assign(settings(), o || {}); set("settings", s); return s; }
    function exportAll() {
      var data = {};
      allKeys().forEach(function (k) { try { data[k] = JSON.parse(storage.getItem(k)); } catch (e) {} });
      return { app: "tbm", v: 1, exported: new Date(now()).toISOString(), data: data };
    }
    function importAll(doc) {
      if (typeof doc === "string") { try { doc = JSON.parse(doc); } catch (e) { return { ok: false, error: "That file is not valid JSON." }; } }
      if (!isObj(doc) || doc.app !== "tbm" || !isObj(doc.data)) return { ok: false, error: "That file is not an MCAT practice backup." };
      var keys = Object.keys(doc.data).filter(function (k) { return /^tbm:[A-Za-z0-9:_-]{1,80}$/.test(k); });
      if (!keys.length) return { ok: false, error: "The backup is empty." };
      var bad = keys.filter(function (k) { return !validKey(k.slice(PREFIX.length), doc.data[k]); });
      if (bad.length) return { ok: false, error: "That backup file is damaged (" + bad.slice(0, 3).join(", ") + (bad.length > 3 ? "…" : "") + "). Nothing was changed." };
      allKeys().forEach(function (k) { try { storage.removeItem(k); } catch (e) {} });
      var n = 0;
      keys.forEach(function (k) { try { storage.setItem(k, JSON.stringify(doc.data[k])); n++; } catch (e) {} });
      return { ok: true, keys: n };
    }
    // Shapes of the known keys; a backup with any of them wrong is refused as a whole.
    function validKey(k, v) {
      if (k === "qp" || k === "srs") return isObj(v) && Object.keys(v).every(function (id) { return isObj(v[id]); });
      if (k === "agg") return isObj(v) && ["pace", "traps", "qtypes", "read"].every(function (x) { return v[x] == null || isObj(v[x]); });
      if (k === "sessions") return Array.isArray(v) && v.every(function (x) { return isObj(x) && typeof x.id === "string"; });
      if (k === "active") return v === null || typeof v === "string";
      if (k === "cars" || k === "settings") return isObj(v);
      if (k.indexOf("s:") === 0) return validSession(v);
      return true;
    }
    function resetAll() { allKeys().forEach(function (k) { try { storage.removeItem(k); } catch (e) {} }); }

    var api = {
      SECTIONS: SECTIONS, ORDER: ORDER, BREAKS: BREAKS, SUBJECTS: SUBJECTS, SKILLS: SKILLS, POOLS: POOLS, SRS_DAYS: SRS_DAYS,
      loadManifest: loadManifest, ensure: ensure, loadedFiles: loadedFiles, allFiles: allFiles, bankCounts: bankCounts,
      getQuestion: getQuestion, getPassage: getPassage, passageQids: passageQids, questions: questions, passages: passages, isHighYield: isHighYield,
      today: today, dateStr: function (ts) { return dateStr(ts == null ? now() : ts); }, now: now,
      recordAnswer: recordAnswer, setQuestionFlag: setQuestionFlag, progress: progress, agg: agg, passageSeen: passageSeen,
      srsGrade: srsGrade, srsGet: srsGet, dueCount: dueCount, dueQids: dueQids, dueKeys: dueKeys,
      unitsFromQids: unitsFromQids, unitQids: unitQids, buildSection: buildSection, buildFullExam: buildFullExam, buildCustom: buildCustom,
      wrongQids: wrongQids, flaggedQids: flaggedQids, buildRetest: buildRetest,
      createSession: createSession, getSession: getSession, saveSession: saveSession, listSessions: listSessions, activeId: activeId,
      deleteSession: deleteSession, abandonSession: abandonSession, endSection: endSection, scoreSession: scoreSession, finishSession: finishSession,
      stats: stats, carsDailyPid: carsDailyPid, carsStreak: carsStreak, carsBest: carsBest, carsDailyDone: carsDailyDone, markCarsDaily: markCarsDaily,
      carsOpts: carsOpts, setCarsOpts: setCarsOpts, cardsFor: cardsFor, cardGrade: cardGrade, cardState: cardState,
      settings: settings, saveSettings: saveSettings, exportAll: exportAll, importAll: importAll, resetAll: resetAll, paceSec: paceSec
    };
    return api;
  }

  var pure = { create: create, srsNext: srsNext, dayNum: dayNum, dateStr: dateStr, dayOfStr: dayOfStr, hash: hash, SECTIONS: SECTIONS, ORDER: ORDER, SRS_DAYS: SRS_DAYS, BREAKS: BREAKS };
  if (typeof module !== "undefined" && module && module.exports) module.exports = pure;
  if (root && root.document) {
    var T = (root.TBM = root.TBM || {});
    T.Store = pure;
    if (!T.store) T.store = create({});
  }
})(typeof window !== "undefined" ? window : null);
