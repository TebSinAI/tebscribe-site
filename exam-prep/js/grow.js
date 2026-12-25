/* grow.js — install to home screen and "Apps by Dr. C" for the exam pages (/pance/, /abim/, ...).
 * Classic deferred script, loaded after app.js (it uses TBQ.ui). No dependencies.
 * Styles: views.css (tbqg-*). All text through textContent (ui.el). No innerHTML.
 *
 * Routes (declared in app.js ROUTES): #/install, #/more (Apps by Dr. C).
 * Home card (views.js calls it when present):
 *   TBQ.grow.installCard()  -> Element | null   null when already installed (standalone) or "Not now" in the last 30 days
 *   TBQ.grow.installed()    -> boolean          running as an installed app
 *
 * This app has no email sign-up and no sync across devices, so there is no "Save your progress" card or page here and
 * nothing in this file talks to a server. Progress moves between devices with a backup file (Settings, Your data).
 *
 * Device-only memory (localStorage E.prefix + "ui", shared with views.js):
 *   installLater: ms timestamp of "Not now" on the install card
 */
(function (root) {
  "use strict";
  var E = (typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : {}).TB_EXAM;   // this page's exam settings (<page>/exam.js, written by _tools/exam-prep/build.mjs)
  var T = (root.TBQ = root.TBQ || {}), ui = T.ui;
  if (!ui || T.grow) return;
  var h = ui.el, doc = root.document, UI_KEY = E.prefix + "ui", DAY = 864e5;

  function prefs() { try { var v = JSON.parse(root.localStorage.getItem(UI_KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
  function savePrefs(patch) { try { var p = prefs(); Object.keys(patch).forEach(function (k) { p[k] = patch[k]; }); root.localStorage.setItem(UI_KEY, JSON.stringify(p)); } catch (e) {} }
  function announce(text) { var st = doc.getElementById("tbq-status"); if (!st) return; st.textContent = ""; setTimeout(function () { st.textContent = text; }, 60); }
  function recent(ts, days) { return typeof ts === "number" && Date.now() - ts < days * DAY; }
  function btn(label, kind, onclick) { return h("button.tbq-btn.tbq-btn--" + kind, { type: "button", onclick: onclick }, label); }
  function link(label, href, kind, ext) { return h("a.tbq-btn.tbq-btn--" + kind, ext ? { href: href, target: "_blank", rel: "noopener" } : { href: href }, label); }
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
  root.addEventListener("appinstalled", function () { deferred = null; announce(E.app + " is on your home screen."); });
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
      ev.userChoice.then(function (r) { if (r && r.outcome === "accepted") announce("Installing " + E.app + "."); }, function () {});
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
      h("div.tbqg-card__icon", { "aria-hidden": "true" }, h("img", { src: "/exam-prep/icons/icon-192.png", alt: "", width: "48", height: "48" })),
      h("div.tbq-stack--sm", null,
        h("h2.tbq-card__title#" + id, null, "Put your question bank in your pocket"),
        h("p", null, "Add " + E.app + " to your home screen. One tap to open, works without internet, no app store."),
        h("div.tbq-row", null, go, later)));
    return c;
  }
  function renderInstall(root2, params, ctx) {
    var pg = page(root2), plat = platform();
    pg.appendChild(h("header.tbq-stack--sm", null,
      h("h1.tbq-h1", null, "Add " + E.app + " to your home screen"),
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
      h("p", null, "In Chrome or Edge, click the install icon at the right end of the address bar, or open the browser menu and choose ", h("strong", null, "Install " + E.app), ". On a Mac with Safari, choose ", h("strong", null, "File, Add to Dock"), "."));
    var order = plat === "ios" ? [ios, andr, desk] : plat === "android" ? [andr, ios, desk] : [desk, andr, ios];
    order.forEach(function (x) { pg.appendChild(x); });
    pg.appendChild(h("p.tbq-small.tbq-muted", null, "Your practice data stays on the device where you use it. To move it to another device, export a backup file in Settings and import it there: ", h("a", { href: "#/help?s=devices" }, "how to move your progress"), "."));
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
      h("h2.tbq-h2#tbqg-m2", null, "More free practice"),
      h("ul.tbqg-apps", null,
        appRow({ href: "/exams/", badge: "Free", tone: "ok", name: "All exam practice", desc: "NCLEX, CEN, CMSRN, PANCE, PANRE, AANP and ANCC FNP, IM-ITE, ABIM, ABSITE, USMLE and MCAT: free questions and study guides." }),
        appRow({ href: "/IMG/practice/", badge: "Free", tone: "ok", name: "USMLE practice questions", desc: "TebScribe's practice app for USMLE Step 1, Step 2 CK and Step 3, made for international medical graduates." }))));
    pg.appendChild(h("section.tbq-stack", { "aria-labelledby": "tbqg-m3" },
      h("h2.tbq-h2#tbqg-m3", null, "Coming soon"),
      h("ul.tbqg-apps", null,
        appRow({ href: "/apps/tebchart.html", badge: "Soon", tone: "info", name: "tebChart", desc: "Your health records, organized from your discharge papers and kept on your own iPhone." }),
        appRow({ href: "/apps/tebintake.html", badge: "Soon", tone: "info", name: "tebIntake", desc: "Multilingual front-desk intake that works offline, with a summary for staff to review." }),
        appRow({ href: "/apps/tebcapture.html", badge: "Soon", tone: "info", name: "tebCapture", desc: "Your phone is an encrypted camera: video straight to one paired computer." })),
      h("p.tbq-small", null, h("a", { href: "/apps.html" }, "See every app on one page"))));
    pg.appendChild(h("section.tbq-stack--sm", { "aria-labelledby": "tbqg-m5" },
      h("h2.tbq-h3#tbqg-m5", null, "About Dr. C"),
      h("p.tbq-small.tbq-muted", null, "Dr. Mohammad Chelehmalzadeh earned a bachelor's degree at the University of Toronto and a medical degree at Central America Health Sciences University, passed the Canadian evaluating exam and the U.S. medical licensing exams, did a family medicine residency in Philadelphia and now practices emergency medicine in the United States.")));
  }

  T.grow = { installCard: installCard, installed: installed, promptInstall: promptInstall };
  var views = { install: { title: "Add to home screen", nav: "settings", render: renderInstall },
    more: { title: "Apps by Dr. C", nav: "more", render: renderMore } };
  Object.keys(views).forEach(function (k) {
    if (typeof T.register === "function") T.register(k, views[k]);
    else { T.views = T.views || {}; T.views[k] = views[k]; }
  });
})(typeof window !== "undefined" ? window : null);
