/* grow.js — install to home screen, "Save your progress" (free sign-up) and "More from Dr. C" for /IMG/practice/.
 * Classic deferred script, loaded after app.js and signup.js (it uses TBQ.ui and TBQ.signup.form). No dependencies.
 * Styles: views.css (tbqg-*). All text through textContent (ui.el). No innerHTML.
 *
 * Routes (declared in app.js ROUTES): #/save, #/install, #/more (Apps by Dr. C).
 * Home cards (views.js calls them when present):
 *   TBQ.grow.installCard()  -> Element | null   null when already installed (standalone) or "Not now" in the last 30 days
 *   TBQ.grow.saveCard(o)    -> Element | null   null once signed up from this device or "Not now" in the last 14 days
 *                                              (o.compact: one line and a button, for a first visit)
 *   TBQ.grow.installed()    -> boolean          running as an installed app
 *
 * syncLive() asks js/sync.js whether the sign-in and sync service is open (it is closed until the flag on tebiq.com is
 * turned on). While closed, the copy never claims that results already sync: it says sign-up is free now, that we email
 * when sync opens, and how to move results today with a backup file. While open, #/save shows TBQ.sync.panel().
 *
 * Device-only memory (localStorage "tbsg.v1.ui", shared with views.js and signup.js):
 *   installLater: ms timestamp of "Not now" on the install card
 *   saveLater:    ms timestamp of "Not now" on the save card
 *   signupDone:   true after a successful sign-up from this device (set by signup.js)
 */
(function (root) {
  "use strict";
  var T = (root.TBQ = root.TBQ || {}), ui = T.ui;
  if (!ui || T.grow) return;
  var h = ui.el, doc = root.document, UI_KEY = "tbsg.v1.ui", DAY = 864e5;
  function syncLive() { try { return !!(T.sync && T.sync.live()); } catch (e) { return false; } }
  function syncOn() { try { return !!(T.sync && T.sync.signedIn()); } catch (e) { return false; } }
  // The sentence recorded as consent for this list (js/signup.js DISCLOSURE), after "Free."
  var PROMISE = "Free. " + ((T.signup && T.signup.DISCLOSURE) || "No ads. We never sell your data. We use your email to sign you in on your devices and to tell you about new tebScribe products and features. Unsubscribe anytime.");
  var UTM = "utm_source=tebscribe&utm_medium=practice_app&utm_campaign=more_from_dr_c&utm_content=";

  function prefs() { try { var v = JSON.parse(root.localStorage.getItem(UI_KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
  function savePrefs(patch) { try { var p = prefs(); Object.keys(patch).forEach(function (k) { p[k] = patch[k]; }); root.localStorage.setItem(UI_KEY, JSON.stringify(p)); } catch (e) {} }
  function announce(text) { var st = doc.getElementById("tbq-status"); if (!st) return; st.textContent = ""; setTimeout(function () { st.textContent = text; }, 60); }
  function recent(ts, days) { return typeof ts === "number" && Date.now() - ts < days * DAY; }
  function btn(label, kind, onclick) { return h("button.tbq-btn.tbq-btn--" + kind, { type: "button", onclick: onclick }, label); }
  function link(label, href, kind, ext) { return h("a.tbq-btn.tbq-btn--" + kind, ext ? { href: href, target: "_blank", rel: "noopener" } : { href: href }, label); }
  function check(text) { return h("li.tbqg-check", null, ui.icon("check", { size: 20 }), h("span", null, text)); }
  function page(root2) { var p = h("div.tbq-page.tbq-page--narrow.tbq-stack--lg"); root2.appendChild(p); return p; }
  // remove a card and put focus somewhere sensible
  function dismiss(c, msg) {
    var next = c.nextElementSibling || c.previousElementSibling || c.parentNode;
    c.remove(); announce(msg);
    try { if (next) { if (!next.hasAttribute("tabindex") && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(next.tagName)) next.setAttribute("tabindex", "-1"); next.focus(); } } catch (e) {}
  }

  /* ───────────── install ───────────── */
  var deferred = null;
  root.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferred = e; root.dispatchEvent(new CustomEvent("tbq:installable")); });
  root.addEventListener("appinstalled", function () { deferred = null; announce("USMLE Practice is on your home screen."); });
  function installed() {
    try { if (root.matchMedia && (root.matchMedia("(display-mode: standalone)").matches || root.matchMedia("(display-mode: window-controls-overlay)").matches)) return true; } catch (e) {}
    return root.navigator && root.navigator.standalone === true;
  }
  function platform() {
    var ua = (root.navigator && root.navigator.userAgent) || "";
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && root.navigator.maxTouchPoints > 1)) return "ios";
    if (/Android/.test(ua)) return "android";
    return "desktop";
  }
  function promptInstall() {
    if (!deferred) { T.go ? T.go("/install") : (location.hash = "#/install"); return; }
    var ev = deferred; deferred = null;
    try {
      ev.prompt();
      ev.userChoice.then(function (r) { if (r && r.outcome === "accepted") announce("Installing USMLE Practice."); }, function () {});
    } catch (e) { location.hash = "#/install"; }
  }
  function installCard() {
    if (installed() || recent(prefs().installLater, 30)) return null;
    var id = "tbqg-i", c;
    var go = btn(deferred ? "Install the app" : "Show me how", "primary", promptInstall);
    var onAvail = function () { go.textContent = "Install the app"; };
    root.addEventListener("tbq:installable", onAvail);
    var later = btn("Not now", "quiet", function () { savePrefs({ installLater: Date.now() }); root.removeEventListener("tbq:installable", onAvail); dismiss(c, "Hidden. You can add the app any time from Settings."); });
    later.classList.add("tbq-btn--sm");
    c = h("section.tbq-card.tbq-card--flat.tbqg-card.tbqg-install", { "aria-labelledby": id, "data-tbqg": "install" },
      h("div.tbqg-card__icon", { "aria-hidden": "true" }, h("img", { src: "icons/icon-192.png", alt: "", width: "48", height: "48" })),
      h("div.tbq-stack--sm", null,
        h("h2.tbq-card__title#" + id, null, "Put your question bank in your pocket"),
        h("p", null, "Add USMLE Practice to your home screen. One tap to open, works without internet, no app store."),
        h("div.tbq-row", null, go, later)));
    return c;
  }
  function renderInstall(root2, params, ctx) {
    var pg = page(root2), plat = platform();
    pg.appendChild(h("header.tbq-stack--sm", null,
      h("h1.tbq-h1", null, "Add USMLE Practice to your home screen"),
      h("p.tbq-lede", null, "It opens in one tap like an app, keeps working without internet once you have used it, and uses very little data. Nothing to download from an app store, and it stays free.")));
    if (installed()) {
      pg.appendChild(ui.banner("success", "You are using the installed app. You are all set."));
      return;
    }
    var ios = h("section.tbq-card.tbq-card--flat.tbq-stack", { "aria-labelledby": "tbqg-ios" },
      h("h2.tbq-card__title#tbqg-ios", null, "iPhone or iPad"),
      h("ol.tbqg-steps", null,
        h("li", null, "Open this page in ", h("strong", null, "Safari"), "."),
        h("li", null, "Tap the ", h("strong", null, "Share"), " button (a square with an arrow pointing up)."),
        h("li", null, "Scroll down and choose ", h("strong", null, "Add to Home Screen"), "."),
        h("li", null, "Tap ", h("strong", null, "Add"), ".")));
    var andr = h("section.tbq-card.tbq-card--flat.tbq-stack", { "aria-labelledby": "tbqg-and" },
      h("h2.tbq-card__title#tbqg-and", null, "Android"),
      deferred ? h("div.tbq-row", null, btn("Install the app", "primary", promptInstall)) : null,
      h("ol.tbqg-steps", null,
        h("li", null, "Open this page in ", h("strong", null, "Chrome"), " (or Samsung Internet)."),
        h("li", null, "Tap the menu (three dots)."),
        h("li", null, "Choose ", h("strong", null, "Install app"), " or ", h("strong", null, "Add to Home screen"), ".")));
    var desk = h("section.tbq-card.tbq-card--flat.tbq-stack", { "aria-labelledby": "tbqg-desk" },
      h("h2.tbq-card__title#tbqg-desk", null, "Computer"),
      deferred && plat === "desktop" ? h("div.tbq-row", null, btn("Install the app", "primary", promptInstall)) : null,
      h("p", null, "In Chrome or Edge, click the install icon at the right end of the address bar, or open the browser menu and choose ", h("strong", null, "Install USMLE Practice"), ". On a Mac with Safari, choose ", h("strong", null, "File, Add to Dock"), "."));
    var order = plat === "ios" ? [ios, andr, desk] : plat === "android" ? [andr, ios, desk] : [desk, andr, ios];
    order.forEach(function (x) { pg.appendChild(x); });
    pg.appendChild(h("p.tbq-small.tbq-muted", null, "Your practice data stays on the device where you use it. To keep it on all your devices, ", h("a", { href: "#/save" }, "save your progress free"), "."));
  }

  /* ───────────── save your progress ───────────── */
  function saveCard(o) {
    o = o || {};
    var pr = prefs();
    if (syncOn() || (pr.signupDone && !syncLive()) || recent(pr.saveLater, 14)) return null;
    var id = "tbqg-s" + (o.compact ? "c" : ""), c, SYNC_LIVE = syncLive();
    var later = btn("Not now", "quiet", function () { savePrefs({ saveLater: Date.now() }); dismiss(c, "Hidden. You can sign up any time in Settings."); });
    later.classList.add("tbq-btn--sm");
    var lead = SYNC_LIVE ? "Your scores live only on this device right now. Sign up free to keep them on every phone and computer."
      : "Your scores live only on this device right now. Sign up free and be first to sync them to every phone and computer.";
    c = h("section.tbq-card.tbqg-card.tbqg-save" + (o.compact ? ".tbqg-save--compact" : ""), { "aria-labelledby": id, "data-tbqg": "save" },
      h("div.tbq-stack--sm", null,
        h("h2.tbq-card__title#" + id, null, "Don't lose your progress"),
        h("p", null, lead),
        h("div.tbq-row", null, link("Save my progress free", "#/save", "primary"), later),
        h("p.tbq-small", null, "No ads. We never sell your data.")));
    return c;
  }
  function renderSave(root2, params, ctx) {
    var pg = page(root2), done = !!prefs().signupDone, SYNC_LIVE = syncLive();
    var sync = SYNC_LIVE && T.sync && typeof T.sync.panel === "function" ? T.sync.panel() : null;
    pg.appendChild(h("header.tbq-stack--sm", null,
      h("h1.tbq-h1", null, "Your progress, on every device. Free."),
      h("p.tbq-lede", null, syncOn() ? "Sync is on. Your scores, marked questions and notes are kept in step on every device you sign in on." : "Right now your scores, marked questions and notes are saved only in this browser. Clear it or change phones, and they are gone.")));
    var form = T.signup && typeof T.signup.form === "function" ? T.signup.form("save", { submitLabel: "Save my progress free", note: "Your email address goes to TebScribe's mailing list. Your practice data stays on this device." }) : null;
    var how = SYNC_LIVE ? [
      check("Scores, marked questions and notes saved safely"),
      check("Phone, tablet and computer, all in step"),
      check("First to hear about new TebScribe tools for IMGs")
    ] : [
      check("Free sign-up now. We email you the day sign-in and sync across devices open, so you are first to switch it on."),
      check("First to hear about new TebScribe tools and features for IMGs."),
      check("Nothing changes in the app: it stays free, and you keep practicing with no account.")
    ];
    if (sync) {
      pg.appendChild(h("ul.tbqg-checks", null, how));
      pg.appendChild(sync);
    } else {
      pg.appendChild(h("section.tbq-card.tbq-stack", { "aria-labelledby": "tbqg-sf" },
        h("h2.tbq-card__title#tbqg-sf", null, done ? "You are signed up from this device" : "Sign up free"),
        h("ul.tbqg-checks", null, how),
        done ? h("p", null, "Thank you. You can sign up another email address below.") : null,
        form));
    }
    pg.appendChild(h("section.tbq-card.tbq-card--flat.tbq-stack.tbqg-promise", { "aria-labelledby": "tbqg-pr" },
      h("h2.tbq-card__title#tbqg-pr", null, "Our promise"),
      h("p", null, PROMISE)));
    if (!sync) {
      pg.appendChild(h("section.tbq-card.tbq-card--flat.tbq-stack", { "aria-labelledby": "tbqg-mv" },
        h("h2.tbq-card__title#tbqg-mv", null, "Move your progress to another device today"),
        h("ol.tbqg-steps", null,
          h("li", null, "On this device, open ", h("a", { href: "#/settings" }, "Settings"), ", go to Your data and choose ", h("strong", null, "Export"), ". A backup file downloads."),
          h("li", null, "Send the file to your other device (email it to yourself or use a cloud drive)."),
          h("li", null, "On the other device, open USMLE Practice, go to Settings, Your data and choose ", h("strong", null, "Import"), ".")),
        h("p.tbq-small.tbq-muted", null, "The backup file holds your answers, scores, notes and settings. It never leaves your hands unless you send it.")));
    }
  }

  /* ───────────── more from Dr. C ───────────── */
  function appRow(o) {
    var a = h("a.tbqg-app", o.ext ? { href: o.href, target: "_blank", rel: "noopener" } : { href: o.href },
      h("span.tbqg-app__badge.tbqg-app__badge--" + o.tone, { "aria-hidden": "true" }, o.badge),
      h("span.tbqg-app__text", null, h("span.tbqg-app__name", null, o.name), h("span.tbqg-app__desc", null, o.desc)),
      o.ext ? h("span.tbq-vh", null, " (opens in a new tab)") : null,
      h("span.tbqg-app__go", { "aria-hidden": "true" }, ui.icon("chevron-right", { size: 18 })));
    return h("li", null, a);
  }
  function renderMore(root2, params, ctx) {
    var pg = page(root2);
    pg.appendChild(h("header.tbq-stack--sm", null,
      h("h1.tbq-h1", null, "Apps by Dr. C"),
      h("p.tbq-lede", null, "Every app from TebScribe, built by an emergency physician who still works clinical shifts.")));
    pg.appendChild(h("section.tbq-stack", { "aria-labelledby": "tbqg-m1" },
      h("h2.tbq-h2#tbqg-m1", null, "Available now"),
      h("ul.tbqg-apps", null,
        appRow({ href: "/apps/tebiq.html", badge: "IQ", tone: "ink", name: "tebIQ", desc: "AI medical scribe that turns the patient visit into a structured clinical note. iPhone, Apple Watch, Android and web." }),
        appRow({ href: "/apps/tebdictate.html", badge: "Mic", tone: "ok", name: "tebDictate", desc: "Your phone is the microphone; the words appear on any computer. Free, end-to-end encrypted." }),
        appRow({ href: "/bellody/", badge: "Fam", tone: "ok", name: "Bellody", desc: "Private family organizer for iPhone: schedules, school, chores and caregiver info. No account, no ads." }))));
    pg.appendChild(h("section.tbq-stack", { "aria-labelledby": "tbqg-m2" },
      h("h2.tbq-h2#tbqg-m2", null, "For international medical graduates"),
      h("ul.tbqg-apps", null,
        appRow({ href: "/IMG/interview/", badge: "$149", tone: "warm", name: "Mock residency interview", desc: "A live video interview with Dr. C. Tough and surprise questions, recorded, scored and analyzed." }),
        appRow({ href: "/IMG/", badge: "Free", tone: "ok", name: "IMG roadmap", desc: "Every step from medical school abroad to a U.S. residency, with official links." }),
        appRow({ href: "/IMG/start/", badge: "Free", tone: "ok", name: "Your plan by stage", desc: "Answer a few questions and get the next steps for where you are now." }),
        appRow({ href: "/IMG/canada/", badge: "Free", tone: "ok", name: "Canada residency guide", desc: "CaRMS requirements for IMGs, province by province." }),
        appRow({ href: "/IMG/spots/", badge: "Soon", tone: "info", name: "tebIQ Academy", desc: "U.S. clinical note practice for IMGs. In development. Join the early list." }))));
    pg.appendChild(h("section.tbq-stack", { "aria-labelledby": "tbqg-m3" },
      h("h2.tbq-h2#tbqg-m3", null, "Coming soon"),
      h("ul.tbqg-apps", null,
        appRow({ href: "/apps/tebchart.html", badge: "Soon", tone: "info", name: "tebChart", desc: "Your health records, organized from your discharge papers and kept on your own iPhone." }),
        appRow({ href: "/apps/tebintake.html", badge: "Soon", tone: "info", name: "tebIntake", desc: "Multilingual front-desk intake that works offline, with a summary for staff to review." }),
        appRow({ href: "/apps/tebcapture.html", badge: "Soon", tone: "info", name: "tebCapture", desc: "Your phone is an encrypted camera: video straight to one paired computer." })),
      h("p.tbq-small", null, h("a", { href: "/apps.html" }, "See every app on one page"))));
    if (!prefs().signupDone) {
      pg.appendChild(h("section.tbq-card.tbqg-card.tbqg-save", { "aria-labelledby": "tbqg-m4" },
        h("div.tbq-stack--sm", null,
          h("h2.tbq-card__title#tbqg-m4", null, "Be first when the next app launches"),
          h("p", null, "One email when something new is ready. " + PROMISE),
          h("div.tbq-row", null, link("Sign up free", "#/save", "primary")))));
    }
    pg.appendChild(h("section.tbq-stack--sm", { "aria-labelledby": "tbqg-m5" },
      h("h2.tbq-h3#tbqg-m5", null, "About Dr. C"),
      h("p.tbq-small.tbq-muted", null, "Dr. Mohammad Chelehmalzadeh earned a bachelor's degree at the University of Toronto and a medical degree at Central America Health Sciences University, passed the Canadian evaluating exam and the U.S. medical licensing exams, did a family medicine residency in Philadelphia and now practices emergency medicine in the United States.")));
  }

  T.grow = { installCard: installCard, saveCard: saveCard, installed: installed, promptInstall: promptInstall, PROMISE: PROMISE, syncLive: syncLive };
  var views = { save: { title: "Save your progress", nav: "settings", render: renderSave },
    install: { title: "Add to home screen", nav: "settings", render: renderInstall },
    more: { title: "Apps by Dr. C", nav: "more", render: renderMore } };
  Object.keys(views).forEach(function (k) {
    if (typeof T.register === "function") T.register(k, views[k]);
    else { T.views = T.views || {}; T.views[k] = views[k]; }
  });
})(typeof window !== "undefined" ? window : null);
