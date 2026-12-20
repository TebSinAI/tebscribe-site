/* ptable.js — periodic table of the elements for the science sections of /mcat/ (TBM.ptable).
 * Original HTML grid built from the data below (no image). Atomic masses are IUPAC standard (conventional, abridged)
 * atomic weights rounded to 2 decimals; values in brackets are the mass number of a long-lived isotope of an element
 * with no stable isotope.
 *   TBM.ptable.ELEMENTS  [[Z, symbol, name, mass], ...] (118)
 *   TBM.ptable.position(Z) -> { row (1-7, 9 = lanthanides, 10 = actinides), col (1-18) }
 *   TBM.ptable.open()      shows it in a floating, non-modal panel (Esc or Close to close; drag the title bar to move it,
 *                          kept inside the window)   TBM.ptable.close()
 */
(function (root) {
  "use strict";
  var E = [
    [1, "H", "Hydrogen", "1.01"], [2, "He", "Helium", "4.00"], [3, "Li", "Lithium", "6.94"], [4, "Be", "Beryllium", "9.01"],
    [5, "B", "Boron", "10.81"], [6, "C", "Carbon", "12.01"], [7, "N", "Nitrogen", "14.01"], [8, "O", "Oxygen", "16.00"],
    [9, "F", "Fluorine", "19.00"], [10, "Ne", "Neon", "20.18"], [11, "Na", "Sodium", "22.99"], [12, "Mg", "Magnesium", "24.31"],
    [13, "Al", "Aluminum", "26.98"], [14, "Si", "Silicon", "28.09"], [15, "P", "Phosphorus", "30.97"], [16, "S", "Sulfur", "32.06"],
    [17, "Cl", "Chlorine", "35.45"], [18, "Ar", "Argon", "39.95"], [19, "K", "Potassium", "39.10"], [20, "Ca", "Calcium", "40.08"],
    [21, "Sc", "Scandium", "44.96"], [22, "Ti", "Titanium", "47.87"], [23, "V", "Vanadium", "50.94"], [24, "Cr", "Chromium", "52.00"],
    [25, "Mn", "Manganese", "54.94"], [26, "Fe", "Iron", "55.85"], [27, "Co", "Cobalt", "58.93"], [28, "Ni", "Nickel", "58.69"],
    [29, "Cu", "Copper", "63.55"], [30, "Zn", "Zinc", "65.38"], [31, "Ga", "Gallium", "69.72"], [32, "Ge", "Germanium", "72.63"],
    [33, "As", "Arsenic", "74.92"], [34, "Se", "Selenium", "78.97"], [35, "Br", "Bromine", "79.90"], [36, "Kr", "Krypton", "83.80"],
    [37, "Rb", "Rubidium", "85.47"], [38, "Sr", "Strontium", "87.62"], [39, "Y", "Yttrium", "88.91"], [40, "Zr", "Zirconium", "91.22"],
    [41, "Nb", "Niobium", "92.91"], [42, "Mo", "Molybdenum", "95.95"], [43, "Tc", "Technetium", "[98]"], [44, "Ru", "Ruthenium", "101.07"],
    [45, "Rh", "Rhodium", "102.91"], [46, "Pd", "Palladium", "106.42"], [47, "Ag", "Silver", "107.87"], [48, "Cd", "Cadmium", "112.41"],
    [49, "In", "Indium", "114.82"], [50, "Sn", "Tin", "118.71"], [51, "Sb", "Antimony", "121.76"], [52, "Te", "Tellurium", "127.60"],
    [53, "I", "Iodine", "126.90"], [54, "Xe", "Xenon", "131.29"], [55, "Cs", "Cesium", "132.91"], [56, "Ba", "Barium", "137.33"],
    [57, "La", "Lanthanum", "138.91"], [58, "Ce", "Cerium", "140.12"], [59, "Pr", "Praseodymium", "140.91"], [60, "Nd", "Neodymium", "144.24"],
    [61, "Pm", "Promethium", "[145]"], [62, "Sm", "Samarium", "150.36"], [63, "Eu", "Europium", "151.96"], [64, "Gd", "Gadolinium", "157.25"],
    [65, "Tb", "Terbium", "158.93"], [66, "Dy", "Dysprosium", "162.50"], [67, "Ho", "Holmium", "164.93"], [68, "Er", "Erbium", "167.26"],
    [69, "Tm", "Thulium", "168.93"], [70, "Yb", "Ytterbium", "173.05"], [71, "Lu", "Lutetium", "174.97"], [72, "Hf", "Hafnium", "178.49"],
    [73, "Ta", "Tantalum", "180.95"], [74, "W", "Tungsten", "183.84"], [75, "Re", "Rhenium", "186.21"], [76, "Os", "Osmium", "190.23"],
    [77, "Ir", "Iridium", "192.22"], [78, "Pt", "Platinum", "195.08"], [79, "Au", "Gold", "196.97"], [80, "Hg", "Mercury", "200.59"],
    [81, "Tl", "Thallium", "204.38"], [82, "Pb", "Lead", "207.2"], [83, "Bi", "Bismuth", "208.98"], [84, "Po", "Polonium", "[209]"],
    [85, "At", "Astatine", "[210]"], [86, "Rn", "Radon", "[222]"], [87, "Fr", "Francium", "[223]"], [88, "Ra", "Radium", "[226]"],
    [89, "Ac", "Actinium", "[227]"], [90, "Th", "Thorium", "232.04"], [91, "Pa", "Protactinium", "231.04"], [92, "U", "Uranium", "238.03"],
    [93, "Np", "Neptunium", "[237]"], [94, "Pu", "Plutonium", "[244]"], [95, "Am", "Americium", "[243]"], [96, "Cm", "Curium", "[247]"],
    [97, "Bk", "Berkelium", "[247]"], [98, "Cf", "Californium", "[251]"], [99, "Es", "Einsteinium", "[252]"], [100, "Fm", "Fermium", "[257]"],
    [101, "Md", "Mendelevium", "[258]"], [102, "No", "Nobelium", "[259]"], [103, "Lr", "Lawrencium", "[266]"], [104, "Rf", "Rutherfordium", "[267]"],
    [105, "Db", "Dubnium", "[268]"], [106, "Sg", "Seaborgium", "[269]"], [107, "Bh", "Bohrium", "[270]"], [108, "Hs", "Hassium", "[269]"],
    [109, "Mt", "Meitnerium", "[278]"], [110, "Ds", "Darmstadtium", "[281]"], [111, "Rg", "Roentgenium", "[282]"], [112, "Cn", "Copernicium", "[285]"],
    [113, "Nh", "Nihonium", "[286]"], [114, "Fl", "Flerovium", "[289]"], [115, "Mc", "Moscovium", "[290]"], [116, "Lv", "Livermorium", "[293]"],
    [117, "Ts", "Tennessine", "[294]"], [118, "Og", "Oganesson", "[294]"]
  ];

  // Grid position: rows 1-7 are periods; lanthanides (57-71) sit in row 9 and actinides (89-103) in row 10, columns 3-17.
  function position(z) {
    if (z === 1) return { row: 1, col: 1 };
    if (z === 2) return { row: 1, col: 18 };
    if (z <= 10) return { row: 2, col: z <= 4 ? z - 2 : z + 8 };
    if (z <= 18) return { row: 3, col: z <= 12 ? z - 10 : z };
    if (z <= 36) return { row: 4, col: z - 18 };
    if (z <= 54) return { row: 5, col: z - 36 };
    if (z <= 56) return { row: 6, col: z - 54 };
    if (z <= 71) return { row: 9, col: z - 54 };
    if (z <= 86) return { row: 6, col: z - 68 };
    if (z <= 88) return { row: 7, col: z - 86 };
    if (z <= 103) return { row: 10, col: z - 86 };
    return { row: 7, col: z - 100 };
  }

  function build(doc) {
    doc = doc || document;
    var wrap = doc.createElement("div");
    wrap.className = "tbm-pt";
    var grid = doc.createElement("div");
    grid.className = "tbm-pt__grid";
    grid.setAttribute("role", "list");
    grid.setAttribute("aria-label", "Periodic table, 118 elements");
    E.forEach(function (e) {
      var p = position(e[0]);
      var c = doc.createElement("div");
      c.className = "tbm-pt__el" + (p.row >= 9 ? " is-f" : "");
      c.setAttribute("role", "listitem");
      c.style.gridRow = String(p.row);
      c.style.gridColumn = String(p.col);
      c.setAttribute("aria-label", e[2] + ", " + e[1] + ", atomic number " + e[0] + ", atomic mass " + e[3]);
      c.title = e[2];
      var z = doc.createElement("span"); z.className = "tbm-pt__z"; z.textContent = String(e[0]);
      var s = doc.createElement("span"); s.className = "tbm-pt__sym"; s.textContent = e[1];
      var m = doc.createElement("span"); m.className = "tbm-pt__m"; m.textContent = e[3];
      c.appendChild(z); c.appendChild(s); c.appendChild(m);
      grid.appendChild(c);
    });
    [[6, "57–71"], [7, "89–103"]].forEach(function (x) {
      var c = doc.createElement("div");
      c.className = "tbm-pt__gap";
      c.style.gridRow = String(x[0]); c.style.gridColumn = "3";
      c.setAttribute("aria-hidden", "true");
      c.textContent = x[1];
      grid.appendChild(c);
    });
    wrap.appendChild(grid);
    var key = doc.createElement("p");
    key.className = "tbm-pt__key";
    key.textContent = "Each box: atomic number, symbol, atomic mass. Masses in brackets are the mass number of a long-lived isotope.";
    wrap.appendChild(key);
    return wrap;
  }

  // A floating, non-modal panel (as on the real test the question stays usable while it is open). Opening it again
  // while it is open moves focus back to it.
  var current = null;
  function open() {
    var ui = root.TBM && root.TBM.ui;
    if (!ui) return null;
    if (current && current.el.isConnected) { try { current.el.focus(); } catch (e) {} return current; }
    current = ui.dialog({ title: "Periodic Table", body: build(), wide: true, draggable: true, modal: false, className: "tbx-dialog tbx-dialog--pt", closeLabel: "Close",
      onClose: function () { current = null; } });
    return current;
  }
  function close() { if (current) current.close(null); }

  var api = { ELEMENTS: E, position: position, build: build, open: open, close: close };
  if (typeof module !== "undefined" && module && module.exports) module.exports = api;
  if (root && root.document) { root.TBM = root.TBM || {}; root.TBM.ptable = api; }
})(typeof window !== "undefined" ? window : null);
