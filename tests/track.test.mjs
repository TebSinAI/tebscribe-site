// Unit tests for /tb-track.js (site-wide interaction events, sent to GA4 only with analytics consent).
// Run: node tests/track.test.mjs      No browser and no network: a fake window records what would reach window.gtag.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const T = require("../tb-track.js");

const GRANTED = JSON.stringify({ analytics: true, decidedAt: "2026-12-01T00:00:00Z", version: 1 });
const DECLINED = JSON.stringify({ analytics: false, decidedAt: "2026-12-01T00:00:00Z", version: 1 });

/* a small fake DOM: elements know their tag, attributes, text and parent; closest() understands the selectors tb-track uses */
function el(tag, attrs = {}, text = "", parent = null) {
  const e = { tagName: tag.toUpperCase(), attrs, textContent: text, parent, id: attrs.id || "",
    getAttribute: (k) => (k in attrs ? attrs[k] : null),
    closest(sel) {
      for (let n = e; n; n = n.parent) if (sel.split(",").some((s) => matches(n, s.trim()))) return n;
      return null;
    } };
  return e;
}
function matches(n, s) {
  if (s === "a[href]") return n.tagName === "A" && "href" in n.attrs;
  if (s === "[data-track-section]") return "data-track-section" in n.attrs;
  if (s === "[role=button]") return n.attrs.role === "button";
  if (s === "[role=navigation]") return n.attrs.role === "navigation";
  if (s === "[role=contentinfo]") return n.attrs.role === "contentinfo";
  if (s === "#tb-consent") return n.id === "tb-consent";
  if (s === "#tbn" || s === ".tbn") return n.id === "tbn";
  if (/^(section|article|aside)\[id\]$/.test(s)) return n.tagName === s.split("[")[0].toUpperCase() && !!n.id;
  if (s === "main [id]") return false;
  return n.tagName === s.toUpperCase();
}
function fakeWin({ consent = GRANTED, path = "/", nav = {}, gtag = true, height = 3000 } = {}) {
  const calls = [], L = {}, DL = {};
  const store = new Map(consent == null ? [] : [["tb_consent", consent]]);
  const w = {
    calls, navigator: nav, innerHeight: 1000, pageYOffset: 0,
    location: { origin: "https://tebscribe.com", hostname: "tebscribe.com", pathname: path, href: "https://tebscribe.com" + path + "?utm_source=x#frag" },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) },
    addEventListener: (n, f) => { L[n] = f; },
    setTimeout: (f) => f(),
    document: { visibilityState: "visible", documentElement: { scrollHeight: height, scrollTop: 0 }, body: { scrollHeight: height },
      addEventListener: (n, f) => { DL[n] = f; } },
    fire: (n, ev) => DL[n] && DL[n](ev), fireWin: (n, ev) => L[n] && L[n](ev), store
  };
  if (gtag) w.gtag = (...a) => calls.push(a);
  return w;
}
const events = (w, name) => w.calls.filter((c) => c[0] === "event" && (!name || c[1] === name)).map((c) => c[2]);
const names = (w) => w.calls.map((c) => c[1]);

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("group(): every part of the site has a content group", () => {
  const g = T.group;
  assert.equal(g("/"), "home"); assert.equal(g("/classic.html"), "home"); assert.equal(g("/3d/"), "home");
  assert.equal(g("/apps.html"), "apps"); assert.equal(g("/products.html"), "apps"); assert.equal(g("/apps/promotions.html"), "apps");
  assert.equal(g("/apps/tebiq.html"), "tebiq"); assert.equal(g("/apps/tebchart.html"), "tebchart");
  assert.equal(g("/apps/tebdictate.html"), "tebdictate"); assert.equal(g("/free-dictation/"), "tebdictate");
  assert.equal(g("/apps/tebcapture.html"), "tebcapture"); assert.equal(g("/tebcapture/"), "tebcapture");
  assert.equal(g("/apps/tebintake.html"), "tebintake"); assert.equal(g("/apps/tebrounds.html"), "tebrounds");
  assert.equal(g("/free-medical-tools/"), "tools"); assert.equal(g("/bellody/support/"), "bellody");
  assert.equal(g("/IMG/"), "img"); assert.equal(g("/IMG/canada/"), "img"); assert.equal(g("/IMG/interview/thanks/"), "img_interview");
  assert.equal(g("/IMG/practice/step-1/"), "usmle_practice"); assert.equal(g("/surgery/"), "absite_practice"); assert.equal(g("/surgery"), "absite_practice"); assert.equal(g("/products-by-dr-c/"), "dr_c");
  assert.equal(g("/404.html"), "other");
});

test("product(): product sites, product pages and stores", () => {
  const p = T.product;
  assert.equal(p("tebiq.com", "/get-started", "home"), "tebiq"); assert.equal(p("www.tebchart.com", "/", "home"), "tebchart");
  assert.equal(p("tebdictate.com", "/", "apps"), "tebdictate"); assert.equal(p("tebscribe.com", "/apps/tebiq.html", "home"), "tebiq");
  assert.equal(p("tebscribe.com", "/free-dictation/", "home"), "tebdictate"); assert.equal(p("tebscribe.com", "/IMG/practice/", "img"), "usmle_practice");
  assert.equal(p("tebscribe.com", "/apps/tebiq.html", "tebiq"), "", "a link inside the same product is not a product click");
  assert.equal(p("tebscribe.com", "/IMG/", "home"), ""); assert.equal(p("www.usmle.org", "/step-1", "img"), "");
  assert.equal(p("apps.apple.com", "/us/app/bellody/id123", "home"), "bellody"); assert.equal(p("apps.apple.com", "/us/app/x/id1", "tebdictate"), "tebdictate");
  assert.equal(p("apps.apple.com", "/us/app/x/id1", "home"), "app");
});

test("linkInfo(): no query strings, no email addresses, no odd fragments", () => {
  const loc = { href: "https://tebscribe.com/IMG/", hostname: "tebscribe.com" };
  const a = T.linkInfo("https://tebiq.com/get-started?utm_source=tebscribe&email=a@b.co#x1", loc);
  assert.deepEqual([a.url, a.domain, a.outbound], ["https://tebiq.com/get-started", "tebiq.com", true]);
  const b = T.linkInfo("/IMG/practice/?utm_source=img#/install", loc);
  assert.deepEqual([b.url, b.outbound, b.hash], ["https://tebscribe.com/IMG/practice/#/install", false, "#/install"]);
  assert.equal(T.linkInfo("/IMG/practice/#/exam/s-abc123", loc).url, "https://tebscribe.com/IMG/practice/", "ids in a fragment are dropped");
  assert.deepEqual([T.linkInfo("mailto:someone@example.com?subject=Hi", loc).url, T.linkInfo("tel:+15551234567", loc).url], ["mailto", "tel"]);
  assert.equal(T.linkInfo("javascript:void(0)", loc), null);
  assert.equal(T.clean("  Write   to doc@example.com \n now ", 60), "Write to [email] now");
  assert.equal(T.clean("x".repeat(200), 60).length, 60);
});

test("nothing is sent without consent, with GPC or DNT, or before gtag exists", () => {
  const link = el("a", { href: "https://tebiq.com/" }, "Try tebIQ");
  for (const o of [{ consent: null }, { consent: DECLINED }, { consent: "{bad" }, { nav: { globalPrivacyControl: true } }, { nav: { doNotTrack: "1" } }, { gtag: false }]) {
    const w = fakeWin(o); T.start(w);
    w.fire("click", { target: link }); w.fireWin("pagehide");
    assert.equal(w.calls.length, 0, JSON.stringify(o));
  }
  // consent given later on the same page: events start then, and nothing from before is replayed
  const w = fakeWin({ consent: null }); T.start(w);
  w.fire("click", { target: link });
  w.store.set("tb_consent", GRANTED);
  w.fire("click", { target: link });
  assert.equal(events(w, "link_click").length, 1);
});

test("link clicks: click + product_click, with section, content group and a clean page_location", () => {
  const w = fakeWin({ path: "/apps.html" }); T.start(w);
  const hero = el("div", { "data-track-section": "hero" });
  w.fire("click", { target: el("span", {}, "", el("a", { href: "https://tebiq.com/get-started?utm_source=tebscribe" }, "  Try tebIQ\n free ", hero)) });
  assert.deepEqual(names(w), ["link_click", "signup_click", "product_click"]);
  const c = events(w, "link_click")[0];
  assert.deepEqual(c, { content_group: "apps", page_location: "https://tebscribe.com/apps.html", link_text: "Try tebIQ free",
    link_url: "https://tebiq.com/get-started", link_domain: "tebiq.com", outbound: true, link_section: "hero", transport_type: "beacon" });
  assert.deepEqual(events(w, "product_click")[0], { content_group: "apps", page_location: "https://tebscribe.com/apps.html", product: "tebiq", link_section: "hero", outbound: true, transport_type: "beacon" });
  assert.deepEqual(events(w, "signup_click")[0], { content_group: "apps", page_location: "https://tebscribe.com/apps.html", cta_location: "hero", link_url: "https://tebiq.com/get-started", transport_type: "beacon" });
  assert.ok(!JSON.stringify(w.calls).includes("utm_source"), "no query strings leave");
});

test("sections: nav, footer, nearest section id, else content", () => {
  const w = fakeWin({ path: "/IMG/" }); T.start(w);
  const go = (parent) => { w.fire("click", { target: el("a", { href: "/IMG/start/" }, "Start", parent) }); return events(w, "link_click").pop().link_section; };
  assert.equal(go(el("nav")), "nav"); assert.equal(go(el("div", {}, "", el("footer"))), "footer");
  assert.equal(go(el("section", { id: "part-3" })), "part-3"); assert.equal(go(el("div")), "content");
  assert.equal(go(el("section", { id: "9 bad id" })), "content");
});

test("store, install, contact and in-product links", () => {
  const w = fakeWin({ path: "/bellody/" }); T.start(w);
  w.fire("click", { target: el("a", { href: "https://apps.apple.com/us/app/bellody/id6700000000" }, "Download on the App Store") });
  assert.deepEqual(names(w), ["link_click", "app_store_click", "product_click"]);
  assert.deepEqual([events(w, "app_store_click")[0].product, events(w, "app_store_click")[0].store], ["bellody", "apple"]);

  const w2 = fakeWin({ path: "/IMG/" }); T.start(w2);
  w2.fire("click", { target: el("a", { href: "/IMG/practice/?utm_source=img&utm_medium=button#/install" }, "Get the free USMLE app") });
  assert.deepEqual(names(w2), ["link_click", "app_install_click", "product_click"]);
  assert.equal(events(w2, "product_click")[0].product, "usmle_practice");

  const w3 = fakeWin({ path: "/" }); T.start(w3);
  w3.fire("click", { target: el("a", { href: "mailto:someone@example.com" }, "someone@example.com") });
  assert.deepEqual(names(w3), ["link_click", "contact_click"]);
  assert.deepEqual([events(w3, "link_click")[0].link_text, events(w3, "link_click")[0].link_url, events(w3, "contact_click")[0].method], ["[email]", "mailto", "email"]);
  assert.ok(!JSON.stringify(w3.calls).includes("example.com"));
});

test("buttons: text and section only; the consent banner's own buttons are not counted", () => {
  const w = fakeWin({ path: "/free-medical-tools/" }); T.start(w);
  w.fire("click", { target: el("button", {}, "Copy result", el("section", { id: "calc" })) });
  w.fire("click", { target: el("button", {}, "Accept", el("div", { id: "tb-consent" })) });
  assert.deepEqual(events(w), [{ content_group: "tools", page_location: "https://tebscribe.com/free-medical-tools/", button_text: "Copy result", link_section: "calc" }]);
});

test("signup_click: v2.tebiq.com/?signup=1 and tebiq.com/get-started, with cta_location; nothing else", () => {
  const loc = { href: "https://tebscribe.com/", hostname: "tebscribe.com" };
  const yes = ["https://v2.tebiq.com/?signup=1", "https://v2.tebiq.com/?utm_source=tebscribe&signup=1", "https://tebiq.com/get-started?utm_source=x", "https://www.tebiq.com/get-started/"];
  const no = ["https://v2.tebiq.com/", "https://v2.tebiq.com/?signup=0", "https://tebiq.com/", "https://tebiq.com/pricing", "https://example.com/?signup=1", "/IMG/"];
  for (const h of yes) assert.equal(T.linkInfo(h, loc).signup, true, h);
  for (const h of no) assert.equal(T.linkInfo(h, loc).signup, false, h);
  const w = fakeWin({ path: "/" }); T.start(w);
  w.fire("click", { target: el("a", { href: "https://v2.tebiq.com/?signup=1&utm_source=tebscribe" }, "Start free", el("div", {}, "", el("footer"))) });
  assert.deepEqual(events(w, "signup_click"), [{ content_group: "home", page_location: "https://tebscribe.com/", cta_location: "footer", link_url: "https://v2.tebiq.com/", transport_type: "beacon" }]);
  // also on the 3D pages, where the bundle sends link_click itself
  const d = fakeWin({ path: "/" }); d.tqTrack = () => {}; T.start(d);
  d.fire("click", { target: el("a", { href: "https://v2.tebiq.com/?signup=1" }, "Start free", el("div", { "data-track-section": "hero" })) });
  assert.deepEqual(names(d), ["signup_click", "product_click"]);
});

test("scroll_depth: 25/50/75/90 once each; page_exit once with the deepest scroll", () => {
  const w = fakeWin({ path: "/IMG/", height: 3000 }); T.start(w);   // 2000px of scroll room
  const to = (y) => { w.pageYOffset = y; w.fireWin("scroll"); };
  to(100); assert.deepEqual(events(w, "scroll_depth"), []);
  to(1100); to(1100); to(600);
  assert.deepEqual(events(w, "scroll_depth").map((p) => p.percent), [25, 50]);
  to(2000);
  assert.deepEqual(events(w, "scroll_depth").map((p) => p.percent), [25, 50, 75, 90]);
  w.fireWin("pagehide"); w.fireWin("pagehide");
  const x = events(w, "page_exit");
  assert.equal(x.length, 1);
  assert.deepEqual([x[0].max_scroll, x[0].transport_type, typeof x[0].engaged_seconds], [100, "beacon", "number"]);
  // a page that fits in the window never reports a scroll depth
  const s = fakeWin({ height: 800 }); T.start(s); s.fireWin("scroll");
  assert.deepEqual(events(s, "scroll_depth"), []);
});

test("3D pages (window.tqTrack): the bundle's own link_click / scroll_depth / page_exit are not doubled", () => {
  const w = fakeWin({ path: "/" }); w.tqTrack = () => {}; T.start(w);
  w.fire("click", { target: el("a", { href: "https://tebiq.com/" }, "Explore tebIQ") });
  w.pageYOffset = 2000; w.fireWin("scroll"); w.fireWin("pagehide");
  assert.deepEqual(names(w), ["product_click"]);
});

test("start() is safe to call twice and never throws on a broken page", () => {
  const w = fakeWin(); T.start(w); assert.equal(T.start(w), null);
  assert.equal(T.start({}), null); assert.equal(T.start(null), null);
  w.fire("click", { target: null }); w.fire("click", {});
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); } catch (e) { failed++; console.error(`FAIL track: ${name}\n  ${String((e && e.stack) || e).split("\n").slice(0, 6).join("\n  ")}`); }
}
console.log(`track tests: ${tests.length - failed}/${tests.length} passed, ${failed} failing`);
process.exit(failed ? 1 : 0);
