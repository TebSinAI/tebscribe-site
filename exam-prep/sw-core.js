/* sw-core.js: offline support shared by the exam pages (/pance/, /panre/, /aanp-fnp/, /ancc-fnp/, /im-ite/, /abim/).
 *
 * Each page has a small sw.js (scope: its own folder) that sets self.TB_SW_ID and imports this file, so every exam
 * keeps its own caches (tbx-<id>-shell-*, tbx-<id>-data-*). Works like /surgery/sw.js: the page's scripts and styles are
 * precached at install, question files are stale-while-revalidate, navigations are network first (4 s), and only
 * same-origin GET requests for this folder, /exam-prep/ and the three site scripts are touched.
 *
 * Bump VERSION when shell files change (and APP_VERSION in js/feedback.js, and ASSET_V in _tools/exam-prep/build.mjs).
 */
"use strict";
var VERSION = "v1";
var ID = self.TB_SW_ID;   // set by the page's own sw.js before importScripts
var SHELL = "tbx-" + ID + "-shell-" + VERSION;
var DATA = "tbx-" + ID + "-data-v1";
var LIB = "/exam-prep/";
var SCOPE = new URL("./", self.location.href);
var INDEX = SCOPE.href;
var SITE = { "/tb-nav.js": 1, "/tb-consent.js": 1, "/tb-beacon.js": 1 };

function inScope(u) { return u.origin === SCOPE.origin && (u.pathname.indexOf(SCOPE.pathname) === 0 || u.pathname.indexOf(LIB) === 0); }
function allowed(u) { return u.origin === SCOPE.origin && (inScope(u) || SITE[u.pathname] === 1); }
// data/config.json (the review service address; empty in this app, so reports go by email) is never cached here: report.js reads it network first and keeps
// its own copy for offline use, so a changed address takes effect on the next load.
function isConfig(u) { return inScope(u) && /\/data\/config\.json$/.test(u.pathname); }
function isData(u) { return inScope(u) && /\/exam-prep\/data\/.+\.json$/.test(u.pathname) && !isConfig(u); }
function good(r) { return r && r.ok && r.type === "basic"; }
function isApp(u) { return u.pathname === SCOPE.pathname || u.pathname === SCOPE.pathname + "index.html"; }
function assetUrls(html, base, into) {
  var m, re = /<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+\.(?:js|css|webmanifest|png)(?:\?[^"']*)?)["']/gi;
  while ((m = re.exec(html))) {
    try { var u = new URL(m[1], base); if (allowed(u)) into[u.href] = 1; } catch (err) {}
  }
}

function put(cacheName, key, res) {
  if (!good(res)) return Promise.resolve();
  return caches.open(cacheName).then(function (c) { return c.put(key, res); }).catch(function () {});
}

self.addEventListener("install", function (e) {
  e.waitUntil(
    fetch(INDEX, { cache: "reload" }).then(function (res) {
      if (!good(res)) throw new Error("index " + res.status);
      return res.clone().text().then(function (html) {
        var urls = {};
        assetUrls(html, INDEX, urls);
        // Home-screen icons named only inside the manifest
        ["/exam-prep/icons/icon-192.png", "/exam-prep/icons/icon-512.png", "/exam-prep/icons/maskable-512.png"].forEach(function (f) { urls[new URL(f, INDEX).href] = 1; });
        return caches.open(SHELL).then(function (c) {
          return Promise.all([c.put(INDEX, res)].concat(Object.keys(urls).map(function (href) {
            return fetch(href, { cache: "reload" }).then(function (r) { if (good(r)) return c.put(href, r); }).catch(function () {});
          })));
        });
      });
    })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k.indexOf("tbx-" + ID + "-") === 0 && k !== SHELL && k !== DATA) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("message", function (e) {
  var d = e.data || {};
  if (d.type === "SKIP_WAITING") self.skipWaiting();
  // The first page load happens before this worker controls the page, so the page tells us
  // which question files it already fetched (plus labs.json and guides.json) and we store them for offline use.
  if (d.type === "CACHE_DATA" && Array.isArray(d.urls)) {
    var port = e.ports && e.ports[0];
    var jobs = d.urls.slice(0, 200).map(function (href) {
      var u;
      try { u = new URL(href, INDEX); } catch (err) { return null; }
      if (!isData(u)) return null;
      return caches.open(DATA).then(function (c) {
        return c.match(u.href).then(function (hit) {
          return hit || fetch(u.href).then(function (r) { if (good(r)) return c.put(u.href, r); });
        });
      }).catch(function () {});
    });
    e.waitUntil(Promise.all(jobs).then(function () { if (port) port.postMessage({ type: "DATA_CACHED" }); }));
  }
});

function staleWhileRevalidate(event, cacheName, url) {
  return caches.open(cacheName).then(function (cache) {
    return cache.match(event.request).then(function (hit) {
      var net = fetch(event.request).then(function (res) {
        if (good(res)) cache.put(event.request, res.clone()).catch(function () {});
        return res;
      });
      if (hit) { event.waitUntil(net.catch(function () {})); return hit; }
      // Not cached under this exact URL: use the network, and if that fails fall back to the
      // same file cached under another ?v= query.
      return net.catch(function (err) {
        return cache.match(url.origin + url.pathname, { ignoreSearch: true }).then(function (alt) {
          if (alt) return alt;
          throw err;
        });
      });
    });
  });
}

// Network first; after 4 s or on failure, the cached copy stored under `key` (never another page).
function navigate(event, key) {
  var timer;
  var net = fetch(event.request).then(function (res) {
    if (good(res) && !res.redirected) event.waitUntil(put(SHELL, key, res.clone()));
    return res;
  });
  var slow = new Promise(function (resolve) { timer = setTimeout(resolve, 4000); });
  var cached = function () { return caches.match(key, { cacheName: SHELL }); };
  return Promise.race([net.catch(function () { return null; }), slow]).then(function (res) {
    clearTimeout(timer);
    if (res) return res;
    return cached().then(function (hit) { return hit || net; });
  });
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (!allowed(url)) return;
  if (req.mode === "navigate") {
    if (isApp(url)) event.respondWith(navigate(event, INDEX));
    return;
  }
  if (url.pathname === SCOPE.pathname + "sw.js" || isConfig(url)) return;
  if (isData(url)) { event.respondWith(staleWhileRevalidate(event, DATA, url)); return; }
  if (/\.(?:js|css|webmanifest|png)$/.test(url.pathname)) event.respondWith(staleWhileRevalidate(event, SHELL, url));
});
