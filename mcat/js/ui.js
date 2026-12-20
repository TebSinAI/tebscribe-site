/* ui.js — small DOM helpers for /mcat/ (TBM.ui). Classic script, no dependencies. All text goes in through
 * textContent; nothing here uses innerHTML.
 *   h(tag, attrs, ...children)  tag may carry classes and an id: "div.card#x". attrs: class, text, dataset {}, style {}|"",
 *       on {event: fn}, onclick-style functions, anything else -> setAttribute (true -> "", false/null -> omitted).
 *   dialog({ title, body, actions: [{label, primary, danger, onClick(close) -> false keeps it open, value}], wide,
 *       draggable, onClose, className, closeLabel, modal = true, describedBy }) -> { el, close(value), done: Promise<value> }
 *       Focus moves into the dialog and is kept there; Esc closes; focus returns to the opener.
 *       modal: false -> a floating panel: no backdrop, no focus trap, the page stays usable; Esc still closes it, and
 *       dragging keeps it inside the window.
 *   confirm(title, text, okLabel, opts) -> Promise<boolean> (with .dialog = the dialog handle, to close it from code)     toast(msg, {timeout, action:{label,onClick}})
 *   announce(msg)  (polite live region)   fmtClock(ms) -> "1:34:59" / "9:59"   fmtDur(ms) -> "3 min 12 s"
 *   pct(c, n) -> "62%"   download(name, text)   isNarrow()
 */
(function (root) {
  "use strict";
  var doc = root.document;

  function h(tag, attrs) {
    var m = String(tag).match(/^([a-z0-9-]+)?((?:[.#][\w-]+)*)$/i) || [];
    var el = doc.createElement(m[1] || "div");
    (m[2] || "").replace(/([.#])([\w-]+)/g, function (_, t, v) { if (t === ".") el.classList.add(v); else el.id = v; return ""; });
    if (attrs && (typeof attrs !== "object" || attrs.nodeType || Array.isArray(attrs))) { add(el, attrs); attrs = null; }
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === "class") String(v).split(/\s+/).forEach(function (c) { if (c) el.classList.add(c); });
      else if (k === "text") el.textContent = String(v);
      else if (k === "dataset") Object.keys(v).forEach(function (d) { if (v[d] != null) el.dataset[d] = v[d]; });
      else if (k === "style") { if (typeof v === "string") el.setAttribute("style", v); else Object.keys(v).forEach(function (s) { if (s.indexOf("--") === 0) el.style.setProperty(s, v[s]); else el.style[s] = v[s]; }); }
      else if (k === "on") Object.keys(v).forEach(function (ev) { el.addEventListener(ev, v[ev]); });
      else if (/^on[a-z]+$/.test(k) && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (k === "value" && "value" in el) el.value = v;
      else if (k === "checked" || k === "disabled" || k === "hidden" || k === "selected") el[k] = !!v;
      else el.setAttribute(k, v === true ? "" : String(v));
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { add(el, x); }); return; }
    if (c.nodeType) { el.appendChild(c); return; }
    el.appendChild(doc.createTextNode(String(c)));
  }
  function clear(el) { while (el && el.firstChild) el.removeChild(el.firstChild); return el; }

  // Science text is stored as plain ASCII ("2.0 x 10^-4 M^-1 s^-1", "e^(-t/tau)").
  // rich() shows exponents as superscripts and " x 10" as " × 10" while keeping the
  // text length identical: the "^" (and any brackets) stay in the page, visually hidden,
  // so highlight/strikethrough offsets saved against the raw text still line up.
  var EXP = /\^(\([^()]*\)|\d+(?:\.\d+)?(?:[-+](?=$|[\s,.;:)\]"'\/]))?|[-+]?\d+(?:\.\d+)?|[-+](?=$|[\s,.;:)\]"'])|[-+]?[A-Za-z]\w*)/g;
  function rich(text) {
    var s = String(text == null ? "" : text).replace(/(\d) x (10\^)/g, "$1 × $2");
    var frag = doc.createDocumentFragment(), last = 0, m;
    if (s.indexOf("^") < 0) { frag.appendChild(doc.createTextNode(s)); return frag; }
    EXP.lastIndex = 0;
    while ((m = EXP.exec(s))) {
      if (m.index > last) frag.appendChild(doc.createTextNode(s.slice(last, m.index)));
      var body = m[1], sup = doc.createElement("sup");
      sup.className = "tbm-sup";
      frag.appendChild(h("span.tbm-vh", null, "^"));
      if (body.charAt(0) === "(") {
        sup.appendChild(h("span.tbm-vh", null, "("));
        sup.appendChild(doc.createTextNode(body.slice(1, -1).replace(/(^|[\s(\/])-/g, "$1\u2212")));
        sup.appendChild(h("span.tbm-vh", null, ")"));
      } else sup.appendChild(doc.createTextNode(body.replace(/-/g, "\u2212")));
      frag.appendChild(sup);
      last = m.index + m[0].length;
    }
    if (last < s.length) frag.appendChild(doc.createTextNode(s.slice(last)));
    return frag;
  }

  function announce(msg) {
    var s = doc.getElementById("tbm-status"); if (!s) return;
    s.textContent = ""; setTimeout(function () { s.textContent = msg; }, 30);
  }

  var toastBox = null;
  function toast(msg, o) {
    o = o || {};
    if (!toastBox || !toastBox.isConnected) { toastBox = h("div.tbm-toasts", { role: "status", "aria-live": "polite" }); doc.body.appendChild(toastBox); }
    var t = h("div.tbm-toast" + (o.kind ? ".tbm-toast--" + o.kind : ""), null, h("span", null, msg));
    var close = function () { if (t.parentNode) t.parentNode.removeChild(t); };
    if (o.action) t.appendChild(h("button.tbm-toast__btn", { type: "button", onclick: function () { close(); o.action.onClick(); } }, o.action.label));
    t.appendChild(h("button.tbm-toast__x", { type: "button", "aria-label": "Dismiss", onclick: close }, "×"));
    toastBox.appendChild(t);
    if (o.timeout !== 0) setTimeout(close, o.timeout || 5000);
    return { close: close };
  }

  var FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  var openDialogs = [];
  function dialog(o) {
    o = o || {};
    var opener = doc.activeElement, resolve, done = new Promise(function (r) { resolve = r; });
    var titleId = "tbm-dlg-" + Math.random().toString(36).slice(2, 8);
    var titleEl = h("h2.tbm-dialog__title", { id: titleId }, o.title || "");
    var closeBtn = h("button.tbm-dialog__x", { type: "button", "aria-label": o.closeLabel || "Close" }, o.closeLabel || "×");
    var head = h("div.tbm-dialog__head", null, titleEl, closeBtn);
    var body = h("div.tbm-dialog__body", null, o.body);
    var actions = h("div.tbm-dialog__actions");
    var modal = o.modal !== false;
    var box = h("div.tbm-dialog" + (o.wide ? ".tbm-dialog--wide" : "") + (modal ? "" : ".tbm-dialog--float"), { role: o.alert ? "alertdialog" : "dialog", "aria-modal": modal ? "true" : "false", "aria-labelledby": titleId, "aria-describedby": o.describedBy || null, tabindex: "-1", class: o.className || "" }, head, body, actions);
    var back = modal ? h("div.tbm-backdrop", null, box) : box;
    var closed = false;
    function close(v) {
      if (closed) return; closed = true;
      doc.removeEventListener("keydown", onKey, true);
      root.removeEventListener("resize", clampNow);
      if (back.parentNode) back.parentNode.removeChild(back);
      openDialogs = openDialogs.filter(function (d) { return d !== api; });
      if (o.onClose) try { o.onClose(v); } catch (e) {}
      try { if (opener && opener.focus && opener.isConnected) opener.focus(); } catch (e) {}
      resolve(v === undefined ? null : v);
    }
    closeBtn.addEventListener("click", function () { close(null); });
    (o.actions || []).forEach(function (a) {
      var b = h("button.tbm-btn" + (a.primary ? ".tbm-btn--primary" : a.danger ? ".tbm-btn--danger" : ".tbm-btn--secondary"), { type: "button" }, a.label);
      b.addEventListener("click", function () { var r = a.onClick ? a.onClick(close) : undefined; if (r !== false) close(a.value !== undefined ? a.value : a.label); });
      if (a.autofocus) b.dataset.autofocus = "1";
      actions.appendChild(b);
    });
    if (!actions.childNodes.length) actions.hidden = true;
    function onKey(e) {
      if (openDialogs[openDialogs.length - 1] !== api) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(null); return; }
      if (e.key === "Tab" && modal) {
        var f = Array.prototype.filter.call(box.querySelectorAll(FOCUSABLE), function (x) { return x.offsetParent !== null || x === doc.activeElement; });
        if (!f.length) { e.preventDefault(); box.focus(); return; }
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (doc.activeElement === first || doc.activeElement === box)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
    doc.addEventListener("keydown", onKey, true);
    if (modal) back.addEventListener("mousedown", function (e) { if (e.target === back && o.dismissible !== false) close(null); });
    // position (floating panels and dragged dialogs): left/top in px, always clamped so the whole title bar stays
    // inside the window (and the whole panel when it fits)
    var ox = 0, oy = 0;
    function clampTo(x, y) {
      var vw = doc.documentElement.clientWidth || root.innerWidth, vh = root.innerHeight - bottomGap;
      var w = box.offsetWidth, hh = box.offsetHeight;
      var loX = Math.min(0, vw - w), hiX = Math.max(0, vw - w), hiY = Math.max(0, vh - hh);
      return { x: Math.max(loX, Math.min(hiX, x)), y: Math.max(0, Math.min(hiY, y)) };
    }
    function place(x, y) {
      var p = clampTo(x, y);
      if (modal) { var r = box.getBoundingClientRect(); ox += p.x - r.left; oy += p.y - r.top; box.style.transform = "translate(" + ox + "px," + oy + "px)"; }
      else { box.style.left = p.x + "px"; box.style.top = p.y + "px"; }
    }
    function clampNow() { var r = box.getBoundingClientRect(); place(r.left, r.top); }
    root.addEventListener("resize", clampNow);
    if (o.draggable) {
      var sx, sy, bx, by, dragging = false;
      head.classList.add("is-drag");
      head.addEventListener("pointerdown", function (e) {
        if (e.target.closest("button")) return;
        var r = box.getBoundingClientRect();
        dragging = true; sx = e.clientX; sy = e.clientY; bx = r.left; by = r.top;
        try { head.setPointerCapture(e.pointerId); } catch (x) {}
      });
      head.addEventListener("pointermove", function (e) {
        if (!dragging) return;
        place(bx + e.clientX - sx, by + e.clientY - sy);
      });
      head.addEventListener("pointerup", function () { dragging = false; });
      head.addEventListener("pointercancel", function () { dragging = false; });
    }
    (o.container || doc.body).appendChild(back);
    if (!modal) {
      var vw0 = doc.documentElement.clientWidth || root.innerWidth;
      place((vw0 - box.offsetWidth) / 2, Math.max(8, Math.min(80, (root.innerHeight - box.offsetHeight) / 2)));
    }
    var api = { el: box, body: body, close: close, done: done, modal: modal };
    openDialogs.push(api);
    setTimeout(function () {
      var af = box.querySelector("[data-autofocus]") || box.querySelector("input,textarea,select") || (o.focusClose ? closeBtn : null);
      (af || box).focus();
    }, 0);
    return api;
  }
  function confirm(title, text, okLabel, opts) {
    opts = opts || {};
    var descId = "tbm-dlgd-" + Math.random().toString(36).slice(2, 8);
    var d = dialog({ title: title, body: h("p", { id: descId }, text), alert: true, className: opts.className, describedBy: descId,
      actions: [{ label: opts.cancelLabel || "Cancel", value: false }, { label: okLabel || "OK", value: true, primary: !opts.danger, danger: !!opts.danger, autofocus: !!opts.okFocus }] });
    var p = d.done.then(function (v) { return v === true; });
    p.dialog = d;
    return p;
  }
  // Modal dialogs only: a floating panel (the periodic table) leaves the page and its shortcuts usable.
  // Space at the bottom of the window taken by something on top (the site's cookie banner during a test): dialogs and
  // toasts stay above it (CSS var --tbm-bottom-gap).
  var bottomGap = 0;
  function setBottomGap(px) {
    px = Math.max(0, Math.round(px || 0));
    if (px === bottomGap) return;
    bottomGap = px;
    if (px) doc.documentElement.style.setProperty("--tbm-bottom-gap", px + "px"); else doc.documentElement.style.removeProperty("--tbm-bottom-gap");
    root.dispatchEvent(new Event("resize"));
  }
  function anyDialogOpen() { return openDialogs.some(function (d) { return d.modal; }); }

  function pad(n) { return String(n).padStart(2, "0"); }
  function fmtClock(ms) {
    var s = Math.max(0, Math.ceil((ms || 0) / 1000)), hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
    return hh ? hh + ":" + pad(mm) + ":" + pad(ss) : mm + ":" + pad(ss);
  }
  function fmtDur(ms) {
    var s = Math.max(0, Math.round((ms || 0) / 1000)), m = Math.floor(s / 60);
    if (m >= 60) return Math.floor(m / 60) + " h " + (m % 60) + " min";
    return m ? m + " min " + (s % 60) + " s" : s + " s";
  }
  function pct(c, n) { return n ? Math.round((c / n) * 100) + "%" : "–"; }
  function download(name, text) {
    var blob = new Blob([text], { type: "application/json" }), url = URL.createObjectURL(blob);
    var a = h("a", { href: url, download: name }); doc.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }
  function isNarrow() { return root.matchMedia ? root.matchMedia("(max-width: 800px)").matches : false; }
  function fmtDate(ts) { try { return new Date(ts).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }); } catch (e) { return ""; } }

  root.TBM = root.TBM || {};
  root.TBM.ui = { h: h, add: add, clear: clear, rich: rich, announce: announce, toast: toast, dialog: dialog, confirm: confirm, anyDialogOpen: anyDialogOpen, setBottomGap: setBottomGap,
    fmtClock: fmtClock, fmtDur: fmtDur, pct: pct, download: download, isNarrow: isNarrow, fmtDate: fmtDate };
})(window);
