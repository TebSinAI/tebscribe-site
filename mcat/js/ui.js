/* ui.js — small DOM helpers for /mcat/ (TBM.ui). Classic script, no dependencies. All text goes in through
 * textContent; nothing here uses innerHTML.
 *   h(tag, attrs, ...children)  tag may carry classes and an id: "div.card#x". attrs: class, text, dataset {}, style {}|"",
 *       on {event: fn}, onclick-style functions, anything else -> setAttribute (true -> "", false/null -> omitted).
 *   dialog({ title, body, actions: [{label, primary, danger, onClick(close) -> false keeps it open, value}], wide,
 *       draggable, onClose, className, closeLabel, modal = true }) -> { el, close(value), done: Promise<value> }
 *       Focus moves into the dialog and is kept there; Esc closes; focus returns to the opener.
 *   confirm(title, text, okLabel, opts) -> Promise<boolean>     toast(msg, {timeout, action:{label,onClick}})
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
    var box = h("div.tbm-dialog" + (o.wide ? ".tbm-dialog--wide" : ""), { role: o.alert ? "alertdialog" : "dialog", "aria-modal": "true", "aria-labelledby": titleId, tabindex: "-1", class: o.className || "" }, head, body, actions);
    var back = h("div.tbm-backdrop", null, box);
    var closed = false;
    function close(v) {
      if (closed) return; closed = true;
      doc.removeEventListener("keydown", onKey, true);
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
      if (e.key === "Tab") {
        var f = Array.prototype.filter.call(box.querySelectorAll(FOCUSABLE), function (x) { return x.offsetParent !== null || x === doc.activeElement; });
        if (!f.length) { e.preventDefault(); box.focus(); return; }
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (doc.activeElement === first || doc.activeElement === box)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
    doc.addEventListener("keydown", onKey, true);
    back.addEventListener("mousedown", function (e) { if (e.target === back && o.dismissible !== false) close(null); });
    if (o.draggable) {
      var sx, sy, ox = 0, oy = 0, dragging = false;
      head.classList.add("is-drag");
      head.addEventListener("pointerdown", function (e) {
        if (e.target.closest("button")) return;
        dragging = true; sx = e.clientX - ox; sy = e.clientY - oy;
        try { head.setPointerCapture(e.pointerId); } catch (x) {}
      });
      head.addEventListener("pointermove", function (e) {
        if (!dragging) return;
        ox = e.clientX - sx; oy = e.clientY - sy;
        box.style.transform = "translate(" + ox + "px," + oy + "px)";
      });
      head.addEventListener("pointerup", function () { dragging = false; });
    }
    (o.container || doc.body).appendChild(back);
    var api = { el: box, body: body, close: close, done: done };
    openDialogs.push(api);
    setTimeout(function () {
      var af = box.querySelector("[data-autofocus]") || box.querySelector("input,textarea,select") || (o.focusClose ? closeBtn : null);
      (af || box).focus();
    }, 0);
    return api;
  }
  function confirm(title, text, okLabel, opts) {
    opts = opts || {};
    var d = dialog({ title: title, body: h("p", null, text), alert: true, className: opts.className,
      actions: [{ label: opts.cancelLabel || "Cancel", value: false }, { label: okLabel || "OK", value: true, primary: !opts.danger, danger: !!opts.danger, autofocus: !!opts.okFocus }] });
    return d.done.then(function (v) { return v === true; });
  }
  function anyDialogOpen() { return openDialogs.length > 0; }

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
  root.TBM.ui = { h: h, add: add, clear: clear, announce: announce, toast: toast, dialog: dialog, confirm: confirm, anyDialogOpen: anyDialogOpen,
    fmtClock: fmtClock, fmtDur: fmtDur, pct: pct, download: download, isNarrow: isNarrow, fmtDate: fmtDate };
})(window);
