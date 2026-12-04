/* /IMG/start/: "Where are you now?" chooser.
   Every path is in the HTML (works without JavaScript and for search engines). This script only
   moves the chosen path to the top, highlights it, collapses the other three behind a
   "Show this path" button, and remembers the choice in localStorage ("tb_img_stage").
   No network calls. */
(function () {
  "use strict";
  var KEY = "tb_img_stage";
  var NAMES = { premed: "High school or college", student: "Medical student", graduate: "Graduated (IMG)", doctor: "Practicing doctor abroad" };
  var ORDER = ["premed", "student", "graduate", "doctor"];
  var box = document.getElementById("paths");
  var status = document.getElementById("status");
  if (!box || !status) return;
  document.documentElement.classList.add("js");

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var choices = Array.prototype.slice.call(document.querySelectorAll(".choice[data-path]"));
  var paths = {};
  ORDER.forEach(function (k) { paths[k] = document.getElementById("path-" + k); });

  function store(k) {
    try { if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); } catch (e) {}
  }
  function saved() {
    try { var v = localStorage.getItem(KEY); return NAMES[v] ? v : ""; } catch (e) { return ""; }
  }

  function setOpen(k, open) {
    var sec = paths[k];
    var body = sec.querySelector(".path-body");
    var btn = sec.querySelector(".path-toggle");
    body.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.textContent = open ? "Hide this path" : "Show this path";
  }

  function render(current) {
    choices.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-path") === current ? "true" : "false"); });
    // Chosen path first, the others keep their natural order.
    var order = current ? [current].concat(ORDER.filter(function (k) { return k !== current; })) : ORDER;
    order.forEach(function (k) { box.appendChild(paths[k]); });
    ORDER.forEach(function (k) {
      var sec = paths[k], btn = sec.querySelector(".path-toggle");
      sec.classList.toggle("is-current", k === current);
      if (current) { btn.hidden = k === current; setOpen(k, k === current); }
      else { btn.hidden = true; setOpen(k, true); }
    });
    status.innerHTML = "";
    if (current) {
      status.appendChild(document.createTextNode("Showing your path first: " + NAMES[current] + ". The other three are below, folded. "));
      var all = document.createElement("button");
      all.type = "button"; all.textContent = "Show every path";
      all.addEventListener("click", function () { store(""); render(""); status.textContent = "Showing every path."; });
      status.appendChild(all);
    }
  }

  function choose(k, move) {
    if (!NAMES[k]) return;
    store(k);
    render(k);
    try { history.replaceState(null, "", "#path-" + k); } catch (e) {}
    if (move) {
      var h = paths[k].querySelector("h2");
      paths[k].scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      if (h) h.focus({ preventScroll: true });
    }
  }

  choices.forEach(function (b) {
    b.addEventListener("click", function () { choose(b.getAttribute("data-path"), true); });
  });

  ORDER.forEach(function (k) {
    var btn = paths[k].querySelector(".path-toggle");
    btn.addEventListener("click", function () { setOpen(k, btn.getAttribute("aria-expanded") !== "true"); });
  });

  // "Next: Path N" links inside a path open that path and keep the visitor's choice.
  Array.prototype.forEach.call(document.querySelectorAll("a[data-go]"), function (a) {
    a.addEventListener("click", function (ev) {
      var k = a.getAttribute("data-go");
      if (!paths[k]) return;
      ev.preventDefault();
      setOpen(k, true);
      var h = paths[k].querySelector("h2");
      paths[k].scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      if (h) h.focus({ preventScroll: true });
    });
  });

  // Start: a #path-... link wins, then the remembered choice, else every path open.
  var m = /^#path-(premed|student|graduate|doctor)$/.exec(location.hash || "");
  var start = m ? m[1] : saved();
  if (start) { store(start); render(start); } else render("");
  if (m) {
    // Re-anchor after reordering so a shared link lands on its path.
    paths[start].scrollIntoView({ block: "start" });
  }
})();
