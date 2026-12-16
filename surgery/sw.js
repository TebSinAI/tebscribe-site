/* sw.js — offline support for /IMG/practice/ (scope: this directory).
 *
 * - Install: fetch index.html, read the script/stylesheet URLs it references and precache them
 *   (so the list never drifts from the page). Files that 404 are skipped, not fatal.
 *   The exam pages that index.html links to (step-1/, step-2-ck/, step-3/: any in-scope link to a
 *   sub-folder) are precached the same way, with the scripts and stylesheets they reference.
 * - Shell files and data/*.json: stale-while-revalidate (answer from cache at once, refresh in
 *   the background). First request for something not cached goes to the network.
 * - Navigations: network first (4 s limit), then the cached copy OF THAT PAGE. The app (this
 *   folder's index.html) falls back to the cached index.html; an exam page falls back to its own
 *   cached copy and to nothing else, so it is never answered with the app shell. A page that is
 *   not cached fails the normal way when offline.
 * - Only same-origin GET requests are touched, and only for paths inside this directory plus
 *   the three site scripts the page loads. Everything else goes straight to the network.
 *
 * Bump SHELL when shell files change in a way that should prompt open tabs with
 * "Update available". Bump DATA only if the question-file format changes incompatibly.
 */
"use strict";
var SHELL = "tbsg-shell-v1";
var DATA = "tbsg-data-v1";
var SCOPE = new URL("./", self.location.href);
var INDEX = SCOPE.href;
var SITE = { "/tb-nav.js": 1, "/tb-consent.js": 1, "/tb-beacon.js": 1 };

function inScope(u) { return u.origin === SCOPE.origin && u.pathname.indexOf(SCOPE.pathname) === 0; }
function allowed(u) { return u.origin === SCOPE.origin && (inScope(u) || SITE[u.pathname] === 1); }
// data/config.json (the review service address) is never cached here: report.js reads it network first and keeps
// its own copy for offline use, so a changed address takes effect on the next load.
function isConfig(u) { return inScope(u) && /\/data\/config\.json$/.test(u.pathname); }
function isData(u) { return inScope(u) && /\/data\/[^/]+\.json$/.test(u.pathname) && !isConfig(u); }
function good(r) { return r && r.ok && r.type === "basic"; }
function isApp(u) { return u.pathname === SCOPE.pathname || u.pathname === SCOPE.pathname + "index.html"; }
// A static page in a sub-folder of this directory ("step-3/" or "step-3/index.html"), i.e. an exam page.
function isSubPage(u) { return inScope(u) && !isApp(u) && /^(?:[a-z0-9-]+\/)+(?:index\.html)?$/.test(u.pathname.slice(SCOPE.pathname.length)); }
function pageKey(u) { return u.origin + u.pathname.replace(/index\.html$/, ""); }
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
        var urls = {}, pages = {}, m, link = /<a\b[^>]*?\bhref=["']([^"'#?]+)["']/gi;
        assetUrls(html, INDEX, urls);
        // Home-screen icons named only inside the manifest
        ["icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png"].forEach(function (f) { urls[new URL(f, INDEX).href] = 1; });
        while ((m = link.exec(html))) {
          try { var u = new URL(m[1], INDEX); if (isSubPage(u)) pages[pageKey(u)] = 1; } catch (err) {}
        }
        return caches.open(SHELL).then(function (c) {
          // exam pages first: their own scripts and stylesheets join the list
          return Promise.all(Object.keys(pages).slice(0, 12).map(function (href) {
            return fetch(href, { cache: "reload" }).then(function (r) {
              if (!good(r)) return;
              return r.clone().text().then(function (t) { assetUrls(t, href, urls); return c.put(href, r); });
            }).catch(function () {});
          })).then(function () {
            return Promise.all([c.put(INDEX, res)].concat(Object.keys(urls).map(function (href) {
              return fetch(href, { cache: "reload" }).then(function (r) { if (good(r)) return c.put(href, r); }).catch(function () {});
            })));
          });
        });
      });
    })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k.indexOf("tbsg-") === 0 && k !== SHELL && k !== DATA) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("message", function (e) {
  var d = e.data || {};
  if (d.type === "SKIP_WAITING") self.skipWaiting();
  // The first page load happens before this worker controls the page, so the page tells us
  // which question files it already fetched and we store them for offline use.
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
    else if (isSubPage(url)) event.respondWith(navigate(event, pageKey(url)));
    return;
  }
  if (url.pathname === SCOPE.pathname + "sw.js" || isConfig(url)) return;
  if (isData(url)) { event.respondWith(staleWhileRevalidate(event, DATA, url)); return; }
  if (/\.(?:js|css|webmanifest|png)$/.test(url.pathname)) event.respondWith(staleWhileRevalidate(event, SHELL, url));
});
