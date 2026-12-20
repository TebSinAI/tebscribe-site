/* install.js — the mobile app side of /mcat/ (TBM.app): install on a phone or computer, save every question for offline
 * use, and quick study sessions sized for a phone. Classic script, no dependencies. Load after views.js.
 *
 *   #/app     Get the app: one-tap install where the browser offers it (Chrome, Edge, Samsung Internet), step-by-step
 *             instructions for iPhone/iPad (Safari: Share, Add to Home Screen), Android and computers, a QR code to open
 *             this page on a phone, and "Save all questions on this device" with progress (offline use).
 *   #/quick   Quick study: 5, 10 or 20 stand-alone questions in tutor mode (explanation after each), untimed, chosen in
 *             this order: due for spaced review, answered wrong last time, never seen, then the rest. CARS has no
 *             stand-alone questions, so a CARS quick session is one passage.
 *   TBM.app.installCard()  the "Put the MCAT in your pocket" card on the home screen (hidden once installed, or for 30
 *             days after "Not now").
 * It is the same web app, not a separate download: installing adds it to the home screen, opens it full screen and
 * keeps it working offline. Progress stays on the device (the store's localStorage), as everywhere else in the app.
 */
(function (root) {
  "use strict";
  var T = root.TBM, ui = T.ui, h = ui.h, V = T.views, doc = root.document;
  var DATA_CACHE = "tbm-data-v1"; // keep in step with DATA in ../sw.js
  var PREF = "tbm:app";
  var deferred = null;

  function S() { return T.store; }
  function track(name, p) { try { if (T.track) T.track(name, p || {}); } catch (e) {} }
  function prefs() { try { var v = JSON.parse(root.localStorage.getItem(PREF) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
  function savePref(k, v) { try { var p = prefs(); p[k] = v; root.localStorage.setItem(PREF, JSON.stringify(p)); } catch (e) {} }

  root.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); deferred = e;
    try { root.dispatchEvent(new CustomEvent("tbm:installable")); } catch (x) {}
  });
  root.addEventListener("appinstalled", function () {
    deferred = null; savePref("installedAt", Date.now());
    ui.announce("MCAT Practice is installed."); track("mcat_app", { action: "installed" });
  });

  function installed() {
    try { if (root.matchMedia && (root.matchMedia("(display-mode: standalone)").matches || root.matchMedia("(display-mode: window-controls-overlay)").matches)) return true; } catch (e) {}
    return root.navigator && root.navigator.standalone === true;
  }
  function platform() {
    var nav = root.navigator || {}, ua = nav.userAgent || "";
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1)) return "ios";
    if (/Android/.test(ua)) return "android";
    return "desktop";
  }
  function iosNotSafari() { var ua = (root.navigator && root.navigator.userAgent) || ""; return platform() === "ios" && /CriOS|FxiOS|EdgiOS|GSA\//.test(ua); }
  function canPrompt() { return !!deferred; }
  function promptInstall() {
    if (!deferred) { if (!/^#\/app/.test(location.hash)) location.hash = "#/app"; return Promise.resolve(false); }
    var ev = deferred; deferred = null;
    track("mcat_app", { action: "prompt" });
    try {
      ev.prompt();
      return ev.userChoice.then(function (r) {
        var ok = !!(r && r.outcome === "accepted");
        if (ok) { ui.announce("Installing MCAT Practice."); track("mcat_app", { action: "accepted" }); }
        return ok;
      }, function () { return false; });
    } catch (e) { return Promise.resolve(false); }
  }

  /* ---------- offline: save every question file in the worker's data cache ---------- */
  function hasCache() { return "caches" in root && "serviceWorker" in (root.navigator || {}); }
  function fileUrls() {
    return S().loadManifest().then(function () {
      var urls = S().allFiles().map(function (u) { return new URL(u, location.href).href; });
      urls.push(new URL("data/manifest.json", location.href).href);
      return urls;
    });
  }
  function offlineStatus() {
    if (!hasCache()) return Promise.resolve(null);
    return fileUrls().then(function (urls) {
      return root.caches.open(DATA_CACHE).then(function (c) {
        return Promise.all(urls.map(function (u) { return c.match(u).then(function (r) { return r ? 1 : 0; }); }));
      }).then(function (hits) { return { have: hits.reduce(function (a, b) { return a + b; }, 0), total: urls.length }; });
    }).catch(function () { return null; });
  }
  function saveOffline(onProgress) {
    return fileUrls().then(function (urls) {
      return root.caches.open(DATA_CACHE).then(function (c) {
        var done = 0, bytes = 0, failed = 0, i = 0;
        function next() {
          if (i >= urls.length) return Promise.resolve();
          var u = urls[i++];
          return root.fetch(u, { cache: "no-cache" }).then(function (r) {
            if (!r.ok) throw new Error(String(r.status));
            return r.clone().blob().then(function (b) { bytes += b.size; return c.put(u, r); });
          }).catch(function () { failed++; }).then(function () { done++; onProgress(done, urls.length, bytes); return next(); });
        }
        // three downloads at a time
        return Promise.all([next(), next(), next()]).then(function () { return { total: urls.length, failed: failed, bytes: bytes }; });
      });
    }).then(function (r) {
      try { if (root.navigator.storage && root.navigator.storage.persist) root.navigator.storage.persist(); } catch (e) {}
      if (!r.failed) track("mcat_app", { action: "offline_saved" });
      return r;
    });
  }
  function mb(n) { return (n / 1048576).toFixed(n < 1048576 ? 2 : 1) + " MB"; }

  /* ---------- home screen card ---------- */
  function installCard() {
    if (installed()) return null;
    var later = prefs().later;
    if (typeof later === "number" && Date.now() - later < 30 * 864e5) return null;
    var c, go = h("button.tbm-btn.tbm-btn--primary", { type: "button" }, canPrompt() ? "Install the app" : "Get the app");
    go.addEventListener("click", function () { if (canPrompt()) promptInstall(); else location.hash = "#/app"; });
    function onAvail() { if (go.isConnected) go.textContent = "Install the app"; else root.removeEventListener("tbm:installable", onAvail); }
    root.addEventListener("tbm:installable", onAvail);
    var no = h("button.tbm-btn.tbm-btn--quiet", { type: "button" }, "Not now");
    no.addEventListener("click", function () {
      savePref("later", Date.now()); root.removeEventListener("tbm:installable", onAvail);
      var next = c.nextElementSibling; c.remove(); ui.announce("Hidden. Get the app any time from the Get the app link.");
      if (next) { next.setAttribute("tabindex", "-1"); try { next.focus(); } catch (e) {} }
    });
    c = h("section.tbm-card.tbm-appcard", { "aria-labelledby": "tbm-appcard-h" },
      h("img.tbm-appcard__icon", { src: "icons/icon-192.png", alt: "", width: "56", height: "56" }),
      h("div.tbm-appcard__body", null,
        h("h2.tbm-appcard__title#tbm-appcard-h", null, "Put the MCAT in your pocket"),
        h("p", null, "Install MCAT Practice on your phone: one tap to open, full screen, works without internet. Free, no app store, no login."),
        h("div.tbm-row", null, go, h("a.tbm-btn.tbm-btn--secondary", { href: "#/quick" }, "Quick 10 questions"), no)));
    return c;
  }

  /* ---------- #/app ---------- */
  function step(list) { return h("ol.tbm-steps", null, list.map(function (x) { return h("li", null, x); })); }
  function b(t) { return h("strong", null, t); }

  V.app = {
    title: "Get the app",
    render: function (r, p, ctx) {
      var plat = platform(), inApp = installed();
      r.appendChild(T.vx.pageHead("Get the MCAT Practice app",
        "Study on the go: the full question bank, tutor mode, flashcards and the CARS trainer on your phone or tablet. Install it free from this page, no app store and no login. Once installed it opens in one tap, runs full screen and works offline."));

      r.appendChild(h("p.tbm-small.tbm-devices", null, "Works on iPhone, iPad (including Split View and Slide Over), Android phones and tablets, foldables such as Galaxy Z Flip (including the cover screen) and Galaxy Z Fold, dual-screen Surface Duo (the passage on one screen, the question on the other), and Windows, Mac and Chromebook computers."));
      var top = h("section.tbm-card.tbm-appget", { "aria-labelledby": "tbm-get-h" });
      r.appendChild(top);
      function drawTop() {
        ui.clear(top);
        top.appendChild(h("img.tbm-appget__icon", { src: "icons/icon-192.png", alt: "", width: "72", height: "72" }));
        var body = h("div.tbm-appget__body");
        top.appendChild(body);
        body.appendChild(h("h2.tbm-h2#tbm-get-h", null, inApp ? "You are using the installed app" : "Install in one step"));
        if (inApp) { body.appendChild(h("p", null, "You are all set. Save the questions below so every section works without a connection.")); return; }
        if (canPrompt()) {
          var go = h("button.tbm-btn.tbm-btn--primary.tbm-btn--big", { type: "button" }, "Install MCAT Practice");
          go.addEventListener("click", function () { promptInstall().then(function (ok) { if (ok) { body.appendChild(h("p.tbm-ok", null, "Installing. Look for MCAT Practice on your home screen or in your apps.")); } drawTop(); }); });
          body.appendChild(h("p", null, "Your browser can install it directly."));
          body.appendChild(h("div.tbm-row", null, go));
        } else if (plat === "ios") {
          body.appendChild(h("p", null, iosNotSafari() ? "On iPhone and iPad, apps like this install from Safari. Open this page in Safari, then follow the steps below." : "On iPhone and iPad, add it from Safari's Share menu (steps below). It takes about ten seconds."));
        } else {
          body.appendChild(h("p", null, "Use your browser's install option (steps below). If you do not see it, open this page in Chrome or Edge."));
        }
      }
      drawTop();
      function onAvail() { if (top.isConnected) drawTop(); }
      root.addEventListener("tbm:installable", onAvail);

      if (!inApp) {
        var ios = h("section.tbm-card", { "aria-labelledby": "tbm-ios-h" },
          h("h2.tbm-h2#tbm-ios-h", null, "iPhone or iPad"),
          step([h("span", null, "Open ", b("tebscribe.com/mcat"), " in ", b("Safari"), "."),
            h("span", null, "Tap the ", b("Share"), " button (a square with an arrow pointing up). On iPhone it is at the bottom of the screen."),
            h("span", null, "Scroll down and tap ", b("Add to Home Screen"), "."),
            h("span", null, "Tap ", b("Add"), ". MCAT Practice appears on your home screen.")]));
        var andr = h("section.tbm-card", { "aria-labelledby": "tbm-and-h" },
          h("h2.tbm-h2#tbm-and-h", null, "Android"),
          step([h("span", null, "Open ", b("tebscribe.com/mcat"), " in ", b("Chrome"), " or Samsung Internet."),
            h("span", null, "Tap ", b("Install"), " if a banner appears, or tap the menu (three dots)."),
            h("span", null, "Choose ", b("Install app"), " or ", b("Add to Home screen"), ", then ", b("Install"), ".")]));
        var desk = h("section.tbm-card", { "aria-labelledby": "tbm-desk-h" },
          h("h2.tbm-h2#tbm-desk-h", null, "Computer"),
          step([h("span", null, "In ", b("Chrome"), " or ", b("Edge"), ", click the install icon at the right end of the address bar, or open the browser menu and choose ", b("Install MCAT Practice"), "."),
            h("span", null, "On a Mac with Safari, choose ", b("File, Add to Dock"), ".")]));
        var qr = h("section.tbm-card.tbm-qr", { "aria-labelledby": "tbm-qr-h" },
          h("h2.tbm-h2#tbm-qr-h", null, "Open it on your phone"),
          h("img.tbm-qr__img", { src: "icons/qr-app.png", width: "180", height: "180", alt: "QR code that opens tebscribe.com/mcat on your phone" }),
          h("p.tbm-small", null, "Point your phone's camera at the code, open the link, then follow the steps for your phone. Or type ", b("tebscribe.com/mcat"), "."));
        var order = plat === "ios" ? [ios, andr, qr, desk] : plat === "android" ? [andr, ios, qr, desk] : [qr, desk, ios, andr];
        r.appendChild(h("div.tbm-appsteps", null, order));
      }

      // offline
      var off = h("section.tbm-card", { "aria-labelledby": "tbm-off-h" }, h("h2.tbm-h2#tbm-off-h", null, "Save all questions for offline use"));
      r.appendChild(off);
      if (!hasCache()) {
        off.appendChild(h("p", null, "This browser cannot store the questions for offline use. Sections you open still load while you are online."));
      } else {
        var status = h("p", { role: "status" }, "Checking what is saved on this device…");
        var bar = h("progress.tbm-progress", { max: "1", value: "0", hidden: true, "aria-label": "Download progress" });
        var dl = h("button.tbm-btn.tbm-btn--primary", { type: "button" }, "Save all questions on this device");
        off.appendChild(h("p", null, "Stores every passage and question (about 3.5 MB) so full-length tests, quick study and flashcards work on a plane, in the subway or anywhere without signal. Your answers and progress are always saved on the device."));
        off.appendChild(status); off.appendChild(bar); off.appendChild(h("div.tbm-row", null, dl));
        var show = function (st) {
          if (!st) { status.textContent = "Could not check offline storage. You can still save the questions."; return; }
          status.textContent = st.have >= st.total ? "All " + (st.total - 1) + " question files are saved on this device. The app works offline." : st.have ? st.have + " of " + st.total + " files saved. Save the rest to use every section offline." : "Nothing saved yet.";
          dl.textContent = st.have >= st.total ? "Update saved questions" : "Save all questions on this device";
        };
        offlineStatus().then(show);
        dl.addEventListener("click", function () {
          dl.disabled = true; bar.hidden = false; status.textContent = "Saving…";
          saveOffline(function (d, t, bytes) { bar.max = t; bar.value = d; status.textContent = "Saving: " + d + " of " + t + " files (" + mb(bytes) + ")"; })
            .then(function (res) {
              dl.disabled = false;
              if (res.failed) { status.textContent = res.failed + " file" + (res.failed === 1 ? "" : "s") + " could not be saved. Check your connection and try again."; return; }
              status.textContent = "Done: " + res.total + " files (" + mb(res.bytes) + ") saved. The app now works offline.";
              ui.toast("Questions saved for offline use.");
              dl.textContent = "Update saved questions";
            }, function () { dl.disabled = false; status.textContent = "Saving failed. Check your connection and try again."; });
        });
      }

      // on the go
      r.appendChild(h("section.tbm-card", { "aria-labelledby": "tbm-go-h" },
        h("h2.tbm-h2#tbm-go-h", null, "Made for studying on the go"),
        h("ul.tbm-golist", null,
          h("li", null, h("a", { href: "#/quick" }, b("Quick study")), ": 5, 10 or 20 short questions with an explanation after each. Due and missed questions come first."),
          h("li", null, h("a", { href: "#/learn" }, b("Flashcards")), ": high-yield facts and memory aids with spaced review, a few minutes at a time."),
          h("li", null, h("a", { href: "#/cars" }, b("CARS daily passage")), ": one passage a day with a streak, sized for a commute."),
          h("li", null, h("a", { href: "#/retest" }, b("Retest your misses")), ": wrong answers by section or subject."),
          h("li", null, h("a", { href: "#/exam" }, b("Full-length exam")), " when you are back at a desk: it is saved as you go, so you can pause and resume."))));
      r.appendChild(h("p.tbm-small.tbm-muted", null, "Your progress stays on the device and browser where you use it. Installing does not move it: to carry it to another device, use Export and Import on the ",
        h("a", { href: "#/progress" }, "Progress"), " screen. Installing adds no tracking: the app uses the same privacy choices as the website."));
      return function () { root.removeEventListener("tbm:installable", onAvail); };
    }
  };

  /* ---------- #/quick ---------- */
  var QSECS = [["any", "Any science"], ["cp", "Chem/Phys"], ["bb", "Bio/Biochem"], ["ps", "Psych/Soc"], ["cars", "CARS (1 passage)"]];
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function pickQuick(sec, n) {
    var st = S(), prog = st.progress(), due = {};
    st.dueQids().forEach(function (id) { due[id] = 1; });
    var pool = st.questions(function (q) { return !q.passageId && q.step !== "cars" && (sec === "any" || q.step === sec); });
    function rank(q) { var x = prog[q.id]; if (due[q.id]) return 0; if (x && x.a > 0 && x.last === 0) return 1; if (!x || !x.a) return 2; return 3; }
    var buckets = [[], [], [], []];
    pool.forEach(function (q) { buckets[rank(q)].push(q.id); });
    var out = [];
    buckets.forEach(function (bk) { shuffle(bk).forEach(function (id) { if (out.length < n) out.push(id); }); });
    return out;
  }
  V.quick = {
    title: "Quick study",
    render: function (r, p, ctx) {
      var st = S();
      r.appendChild(T.vx.pageHead("Quick study", "A few questions when you have a few minutes: tutor mode, untimed, with the full explanation after each answer. Questions due for review come first, then ones you missed, then new ones."));
      ctx.loading(r.appendChild(h("div")), "Loading questions…");
      return st.ensure().then(function () {
        if (!ctx.isCurrent()) return;
        Array.prototype.forEach.call(r.querySelectorAll(".tbm-loading"), function (x) { x.parentNode.remove(); });
        var o = { sec: (p.query && p.query.s) || "any", n: Number(p.query && p.query.n) || 10 };
        if (!QSECS.some(function (x) { return x[0] === o.sec; })) o.sec = "any";
        if ([5, 10, 20].indexOf(o.n) < 0) o.n = 10;
        var box = h("div.tbm-card.tbm-quick");
        var note = h("p.tbm-small", { role: "status" });
        var go = h("button.tbm-btn.tbm-btn--primary.tbm-btn--big", { type: "button" }, "Start");
        function upd() {
          if (o.sec === "cars") { note.textContent = "One CARS passage with its questions, about 10 minutes."; go.textContent = "Start CARS passage"; return; }
          var ids = pickQuick(o.sec, o.n);
          note.textContent = ids.length ? ids.length + " questions, about " + Math.max(1, Math.round(ids.length * 1.6)) + " minutes." : "No questions here yet.";
          go.textContent = "Start " + ids.length + " questions";
          go.disabled = !ids.length;
        }
        box.appendChild(T.vx.seg("tbm-q-sec", QSECS, o.sec, function (v) { o.sec = v; upd(); }, "Section"));
        box.appendChild(T.vx.seg("tbm-q-n", [["5", "5"], ["10", "10"], ["20", "20"]], String(o.n), function (v) { o.n = Number(v); upd(); }, "Questions"));
        box.appendChild(note); box.appendChild(h("div.tbm-row", null, go));
        r.appendChild(box);
        r.appendChild(h("p.tbm-small.tbm-muted", null, "Want something longer? ", h("a", { href: "#/custom" }, "Custom practice"), " lets you pick topics, passages and timing. ", h("a", { href: "#/app" }, "Install the app"), " to open quick study in one tap."));
        upd();
        go.addEventListener("click", function () {
          T.vx.confirmReplaceActive().then(function (ok) {
            if (!ok) return;
            if (o.sec === "cars") {
              var b = st.buildCustom({ secs: ["cars"], size: 1, sizeBy: "passages" });
              T.vx.start({ mode: "custom", title: "Quick study: CARS", tutor: true, timed: false, phase: "questions", size: b.qids.length,
                sections: [{ sec: "cars", name: st.SECTIONS.cars.name, units: b.units, qids: b.qids, timeSec: b.timeSec }] }, ctx);
              return;
            }
            var ids = pickQuick(o.sec, o.n);
            var units = st.unitsFromQids(ids), qids = st.unitQids(units), one = o.sec === "any" ? "mix" : o.sec;
            T.vx.start({ mode: "custom", title: "Quick study", tutor: true, timed: false, phase: "questions", size: qids.length,
              sections: [{ sec: one, name: one === "mix" ? "Quick study" : st.SECTIONS[one].name, units: units, qids: qids, timeSec: qids.length * 96 }] }, ctx);
          });
        });
      });
    }
  };

  if (installed()) doc.documentElement.classList.add("tbm-standalone");
  T.app = { installed: installed, platform: platform, canPrompt: canPrompt, prompt: promptInstall, installCard: installCard, offlineStatus: offlineStatus };
})(window);
