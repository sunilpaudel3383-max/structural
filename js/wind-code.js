/* IS 875 (Part 3):2015 wind loads: code tables and the calculation, without any page code.
   Lengths in m, speeds in m/s, pressures in kN/m², forces in kN. Pressure towards a surface is positive.
   Roof coordinates: u runs across the ridge (0 to B), v runs along the ridge (0 to D). */
(function(){
  "use strict";

  /* ---------- Tables ---------- */
  const VB_GRID = [33, 39, 44, 47, 50, 55];
  const K1_TABLE = {                                         // Table 1
    "50":  [1.00, 1.00, 1.00, 1.00, 1.00, 1.00],
    "100": [1.05, 1.06, 1.07, 1.07, 1.08, 1.08],
    "25":  [0.94, 0.92, 0.91, 0.90, 0.90, 0.89],
    "5":   [0.82, 0.76, 0.73, 0.71, 0.70, 0.67]
  };
  const Z_GRID = [10, 15, 20, 30, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500];
  const K2_TABLE = {                                         // Table 2
    "1": [1.05, 1.09, 1.12, 1.15, 1.20, 1.26, 1.30, 1.32, 1.34, 1.35, 1.35, 1.35, 1.35, 1.35],
    "2": [1.00, 1.05, 1.07, 1.12, 1.17, 1.24, 1.28, 1.30, 1.32, 1.34, 1.35, 1.35, 1.35, 1.35],
    "3": [0.91, 0.97, 1.01, 1.06, 1.12, 1.20, 1.24, 1.27, 1.29, 1.31, 1.32, 1.34, 1.35, 1.35],
    "4": [0.80, 0.80, 0.80, 0.97, 1.10, 1.20, 1.24, 1.27, 1.28, 1.30, 1.31, 1.32, 1.33, 1.34]
  };

  // Table 5, walls: [windward, leeward, side] for wind on the long face (0°) and on the short face (90°)
  const WALLS = [
    { max: 0.5, label: "h/w ≤ 1/2",
      square: { t0: [0.7, -0.20, -0.5], t90: [0.7, -0.20, -0.5], local: -0.8 },
      long:   { t0: [0.7, -0.25, -0.6], t90: [0.7, -0.10, -0.5], local: -1.0 } },
    { max: 1.5, label: "1/2 < h/w ≤ 3/2",
      square: { t0: [0.7, -0.25, -0.6], t90: [0.7, -0.25, -0.6], local: -1.1 },
      long:   { t0: [0.7, -0.30, -0.7], t90: [0.7, -0.10, -0.5], local: -1.1 } },
    { max: 6, label: "3/2 < h/w < 6",
      square: { t0: [0.8, -0.25, -0.8], t90: [0.8, -0.25, -0.8], local: -1.2 },
      long:   { t0: [0.7, -0.40, -0.7], t90: [0.8, -0.10, -0.5], local: -1.2 } }
  ];
  const WALLS_TALL = {                                       // Table 5, h/w ≥ 6, against l/w
    lw: [1, 1.5, 2],
    t0:  [[0.95, -1.25, -0.70], [0.95, -1.85, -0.90], [0.85, -0.75, -0.75]],
    t90: [[0.95, -1.25, -0.70], [0.90, -0.85, -0.80], [0.85, -0.75, -0.75]],
    local: -1.25
  };

  // Table 6, pitched roofs: EF and GH for 0°, EG and FH for 90°, then local values
  const PITCHED = [
    { max: 0.5, a: [0, 5, 10, 20, 30, 45, 60],
      EF: [-0.8, -0.9, -1.2, -0.4, 0, 0.3, 0.7], GH: [-0.4, -0.4, -0.4, -0.4, -0.4, -0.5, -0.6],
      EG: [-0.8, -0.8, -0.8, -0.7, -0.7, -0.7, -0.7], FH: [-0.4, -0.4, -0.6, -0.6, -0.6, -0.6, -0.6],
      gable:   [-2.0, -1.4, -1.4, -1.0, -0.8, null, null],
      eaveEnd: [-2.0, -1.2, -1.4, null, null, null, null],
      eaveMid: [-2.0, -1.2, null, null, null, null, null],
      ridge:   [null, -1.0, -1.2, -1.2, -1.1, -1.1, -1.1] },
    { max: 1.5, a: [0, 5, 10, 20, 30, 45, 60],
      EF: [-0.8, -0.9, -1.1, -0.7, -0.2, 0.2, 0.6], GH: [-0.6, -0.6, -0.6, -0.5, -0.5, -0.5, -0.5],
      EG: [-1.0, -0.9, -0.8, -0.8, -0.8, -0.8, -0.8], FH: [-0.6, -0.6, -0.6, -0.6, -0.8, -0.8, -0.8],
      gable:   [-2.0, -2.0, -2.0, -1.5, -1.0, null, null],
      eaveEnd: [-2.0, -2.0, -2.0, -1.5, null, null, null],
      eaveMid: [-2.0, -1.5, -1.5, -1.5, null, null, null],
      ridge:   [null, -1.0, -1.2, -1.0, -1.0, null, null] },
    { max: Infinity, a: [0, 5, 10, 20, 30, 40, 50, 60],
      EF: [-0.7, -0.7, -0.7, -0.8, -1.0, -0.2, 0.2, 0.5], GH: [-0.6, -0.6, -0.6, -0.6, -0.5, -0.5, -0.5, -0.5],
      EG: [-0.9, -0.8, -0.8, -0.8, -0.8, -0.8, -0.8, -0.8], FH: [-0.7, -0.8, -0.8, -0.8, -0.7, -0.7, -0.7, -0.7],
      gable:   [-2.0, -2.0, -2.0, -1.5, -1.5, -1.0, null, null],
      eaveEnd: [-2.0, -2.0, -2.0, -1.5, null, null, null, null],
      eaveMid: [-2.0, -1.5, -1.5, -1.5, null, null, null, null],
      ridge:   [null, -1.0, -1.2, -1.2, null, null, null, null] }
  ];

  // Table 7, monoslope roofs, h/w < 2. H is the half next to the high eave, L the half next to the low eave
  const MONO = {
    a: [5, 10, 15, 20, 25, 30],
    H0:   [-1.0, -1.0, -0.9, -0.8, -0.7, -0.5], L0:   [-0.5, -0.5, -0.5, -0.5, -0.5, -0.5],
    H45:  [-1.0, -1.0, -1.0, -1.0, -1.0, -1.0], L45:  [-0.9, -0.8, -0.7, -0.6, -0.6, -0.6],
    N90:  [-1.0, -1.0, -1.0, -0.9, -0.8, -0.8], R90:  [-0.5, -0.5, -0.5, -0.5, -0.5, -0.5],
    H135: [-0.9, -0.8, -0.6, -0.5, -0.3, -0.1], L135: [-1.0, -1.0, -1.0, -1.0, -0.9, -0.6],
    H180: [-0.5, -0.4, -0.3, -0.2, -0.1, 0],    L180: [-1.0, -1.0, -1.0, -1.0, -0.9, -0.6],
    H1: [-2.0, -2.0, -1.8, -1.8, -1.8, -1.8], H2: [-1.5, -1.5, -0.9, -0.8, -0.7, -0.5],
    L1: [-2.0, -2.0, -1.8, -1.8, -0.9, -0.5], L2: [-1.5, -1.5, -1.4, -1.4, -0.9, -0.5],
    He: [-2.0, -2.0, -2.0, -2.0, -2.0, -2.0], Le: [-2.0, -2.0, -2.0, -2.0, -2.0, -2.0]
  };

  // Table 8, free monoslope roofs: overall and local, largest +, then largest − for φ = 0 and φ = 1
  const FREE_MONO = {
    a: [0, 5, 10, 15, 20, 25, 30],
    overall: [[0.2, 0.4, 0.5, 0.7, 0.8, 1.0, 1.2], [-0.5, -0.7, -0.9, -1.1, -1.3, -1.6, -1.8], [-1.0, -1.1, -1.3, -1.4, -1.5, -1.7, -1.8]],
    mid:     [[0.5, 0.8, 1.2, 1.4, 1.7, 2.0, 2.2], [-0.6, -1.1, -1.5, -1.8, -2.2, -2.6, -3.0], [-1.2, -1.6, -2.1, -2.3, -2.6, -2.8, -3.0]],
    end:     [[1.8, 2.1, 2.4, 2.7, 2.9, 3.1, 3.2], [-1.3, -1.7, -2.0, -2.4, -2.8, -3.2, -3.8], [-1.8, -2.2, -2.6, -2.9, -3.1, -3.5, -3.8]],
    eave:    [[1.1, 1.3, 1.6, 1.8, 2.1, 2.3, 2.4], [-1.4, -1.8, -2.1, -2.5, -2.9, -3.2, -3.6], [-1.9, -2.3, -2.7, -3.0, -3.2, -3.5, -3.6]]
  };
  // Table 9, free double-sloped roofs. A negative angle is a troughed (V) roof
  const FREE_DUO = {
    a: [-20, -15, -10, -5, 5, 10, 15, 20, 25, 30],
    overall: [[0.7, 0.5, 0.4, 0.3, 0.3, 0.4, 0.4, 0.6, 0.7, 0.9], [-0.7, -0.6, -0.6, -0.5, -0.6, -0.7, -0.8, -0.9, -1.0, -1.0], [-0.9, -0.8, -0.8, -0.8, -0.9, -1.1, -1.2, -1.3, -1.4, -1.4]],
    mid:     [[0.8, 0.6, 0.6, 0.5, 0.6, 0.7, 0.9, 1.1, 1.2, 1.3], [-0.9, -0.8, -0.8, -0.7, -0.6, -0.7, -0.9, -1.2, -1.4, -1.4], [-1.2, -1.1, -1.1, -1.5, -1.3, -1.4, -1.5, -1.7, -1.9, -2.1]],
    end:     [[1.6, 1.5, 1.4, 1.5, 1.8, 1.8, 1.9, 1.9, 1.9, 1.9], [-1.3, -1.3, -1.3, -1.3, -1.4, -1.5, -1.7, -1.8, -1.9, -1.9], [-1.7, -1.7, -1.7, -1.7, -1.8, -2.0, -2.2, -2.3, -2.4, -2.6]],
    eave:    [[0.6, 0.7, 0.8, 0.8, 1.3, 1.4, 1.4, 1.5, 1.6, 1.6], [-1.6, -1.6, -1.5, -1.6, -1.4, -1.4, -1.4, -1.4, -1.4, -1.4], [-1.9, -1.9, -1.9, -1.9, -1.8, -1.8, -1.9, -1.9, -2.1, -2.2]],
    ridge:   [[1.7, 1.4, 1.1, 0.8, 0.4, 0.4, 0.4, 0.4, 0.5, 0.7], [-0.6, -0.6, -0.6, -0.6, -1.1, -1.4, -1.8, -2.0, -2.0, -2.0], [-1.2, -1.2, -1.3, -1.4, -2.1, -2.4, -2.8, -3.0, -3.0, -3.0]]
  };

  // Table 16, multi-span pitched roofs, 0°
  const MULTI = {
    a: [5, 10, 20, 30, 45],
    a1: [-0.9, -1.1, -0.7, -0.2, 0.3], b: [-0.6, -0.6, -0.6, -0.6, -0.6], c: [-0.4, -0.4, -0.4, -0.4, -0.6], d: [-0.3, -0.3, -0.3, -0.3, -0.4],
    m: [-0.3, -0.3, -0.3, -0.2, -0.2], n: [-0.3, -0.3, -0.3, -0.3, -0.4], x: [-0.3, -0.3, -0.3, -0.2, -0.2], z: [-0.3, -0.4, -0.5, -0.5, -0.5]
  };
  // Table 17, saw-tooth roofs. a, c, m, x are the steep faces
  const SAW = {
    "0":   { a: 0.6, b: -0.7, c: -0.7, d: -0.4, m: -0.3, n: -0.2, x: -0.1, z: -0.3 },
    "180": { a: -0.5, b: -0.3, c: -0.3, d: -0.3, m: -0.4, n: -0.6, x: -0.6, z: -0.1 }
  };
  // Table 18, curved roofs, against rise / span
  const CURVED = { r: [0.1, 0.2, 0.3, 0.4, 0.5], C: [-0.8, -0.9, -1.0, -1.1, -1.2], C1: [0.1, 0.3, 0.4, 0.6, 0.7], C2: [-0.8, -0.7, -0.3, 0.4, 0.7] };

  // Fig. 4, overall force coefficient Cf, read off the curves (about ±0.03). a is the depth along the wind, b the width facing it
  const FIG4 = {
    ab: [0, 0.25, 0.5, 0.67, 0.8, 1, 1.5, 2, 2.5, 3],
    hb: [0.25, 0.5, 1, 3, 5, 10, 20],
    cf: [
      [1.20, 1.20, 1.20, 1.20, 1.20, 1.20, 1.18, 1.10, 1.04, 1.00],
      [1.15, 1.17, 1.19, 1.20, 1.20, 1.16, 1.05, 0.97, 0.93, 0.91],
      [1.13, 1.17, 1.22, 1.24, 1.25, 1.22, 1.10, 1.01, 0.97, 0.95],
      [1.23, 1.28, 1.34, 1.35, 1.34, 1.30, 1.17, 1.08, 1.02, 1.00],
      [1.32, 1.37, 1.45, 1.48, 1.46, 1.39, 1.24, 1.16, 1.11, 1.09],
      [1.49, 1.63, 1.82, 1.92, 1.87, 1.72, 1.47, 1.31, 1.21, 1.14],
      [1.74, 1.92, 2.25, 2.52, 2.35, 2.00, 1.63, 1.43, 1.29, 1.21]
    ],
    inf: [1.86, 2.10, 2.47, 2.78, 2.50, 2.18, 1.77, 1.53, 1.38, 1.28]
  };

  const ROOFS = {
    flat:         { label: "Flat roof", table: "Table 6" },
    gable:        { label: "Pitched (gable) roof", table: "Table 6" },
    hip:          { label: "Hipped roof", table: "Table 6, Cl. 7.3.3.2 Note 3" },
    mono:         { label: "Monoslope (lean-to) roof", table: "Table 7" },
    curved:       { label: "Curved (arched) roof on walls", table: "Table 18" },
    curvedGround: { label: "Curved roof from ground level", table: "Table 18" },
    multi:        { label: "Multi-span pitched roof", table: "Table 16" },
    saw:          { label: "Saw-tooth roof", table: "Table 17" },
    canopyMono:   { label: "Open canopy, single slope", table: "Table 8", canopy: true },
    canopyDuo:    { label: "Open canopy, double slope", table: "Table 9", canopy: true },
    canopyTrough: { label: "Open canopy, troughed (V) roof", table: "Table 9", canopy: true }
  };
  // Largest and smallest roof angle that the table of each roof covers
  const ANGLES = { gable: [0, 60], hip: [0, 60], mono: [5, 30], multi: [5, 45], saw: [1, 60], canopyMono: [0, 30], canopyDuo: [5, 30], canopyTrough: [5, 20] };

  /* ---------- Small helpers ---------- */
  const rad = d => d * Math.PI / 180;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  function interp(xs, ys, x){
    if(x <= xs[0]) return ys[0];
    const n = xs.length - 1;
    if(x >= xs[n]) return ys[n];
    const i = xs.findIndex((v, k) => x >= v && x <= xs[k + 1]);
    if(x === xs[i]) return ys[i];
    if(x === xs[i + 1]) return ys[i + 1];
    if(ys[i] === null || ys[i + 1] === null) return null;    // no local value given: the overall one applies
    return ys[i] + (x - xs[i]) / (xs[i + 1] - xs[i]) * (ys[i + 1] - ys[i]);
  }

  const getK1 = (life, vb) => interp(VB_GRID, K1_TABLE[life] || K1_TABLE["50"], vb);
  const getK2 = (terrain, z) => interp(Z_GRID, K2_TABLE[terrain] || K2_TABLE["2"], z);
  const getKa = area => interp([10, 25, 100], [1, 0.9, 0.8], area);

  /* Table 5. The plan is L along X by W along Y, so wind along X strikes the face of width W */
  function getWalls(h, L, W){
    const w = Math.min(L, W), l = Math.max(L, W);
    const hw = h / w, lw = l / w;
    let row, label;
    if(hw >= 6){
      const at = key => [0, 1, 2].map(i => interp(WALLS_TALL.lw, WALLS_TALL[key].map(v => v[i]), lw));
      row = { t0: at("t0"), t90: at("t90"), local: WALLS_TALL.local };
      label = "h/w ≥ 6";
    } else {
      const band = WALLS.find(b => hw <= b.max);
      row = lw <= 1.5 ? band.square : band.long;
      label = `${band.label}, ${lw <= 1.5 ? "l/w ≤ 3/2" : "l/w > 3/2"}`;
    }
    const pack = v => ({ ww: v[0], lw: v[1], side: v[2] });
    const wide = pack(row.t0), narrow = pack(row.t90);
    return { hw, lw, label, X: L >= W ? narrow : wide, Y: L >= W ? wide : narrow, local: row.local, localWidth: 0.25 * w };
  }

  function getCf(a, b, h){
    const ab = a / b, hb = h / b;
    const at = row => interp(FIG4.ab, row, ab);
    const top = at(FIG4.cf[6]);
    if(hb > 20) return top + (at(FIG4.inf) - top) * (1 - 20 / hb);
    return interp(FIG4.hb, FIG4.cf.map(at), hb);
  }

  /* Internal pressure to combine with wind along one plan axis (Cl. 7.3.2 and Fig. 3) */
  function getCpi(p, axis){
    if(!String(p.opening).startsWith("open")){
      const c = +p.opening;
      return [{ value: c, note: "internal pressure" }, { value: -c, note: "internal suction" }];
    }
    // The open wall is an L-face (normal to Y) or a W-face (normal to X)
    const normal = p.opening === "openL" ? "Y" : "X";
    const depth = normal === "Y" ? p.W : p.L, along = normal === "Y" ? p.L : p.W;
    const r = depth / along;
    const pick = (small, large) => Math.abs(r - 1) < 1e-9 ? (small + large) / 2 : (r < 1 ? small : large);
    return axis === normal
      ? [{ value: 0.8, note: "wind into the open side" }, { value: pick(-0.4, -0.3), note: "wind from behind" }]
      : [{ value: pick(-0.5, -0.7), note: "wind along the open side" }];
  }

  /* Cl. 7.4.1: d along the wind, b across it */
  function frictionalDrag(d, b, h, cf, pd){
    if(!(d / h > 4 || d / b > 4)) return 0;
    const free = Math.max(0, d - 4 * Math.min(h, b));
    return cf * free * (b + 2 * h) * pd;
  }

  /* ---------- Roof geometry and coefficients ----------
     Each case: zones with Cpe, plan area A, and V, the area seen along the wind (+ faces the wind, − faces away).
     plan: rectangles or polygons in (u, v). line: the roof line in the section, wind from the left. */
  function buildRoof(p){
    const type = p.roofType, warn = [];
    const long = p.L >= p.W ? "L" : "W";
    const ridge = type === "flat" ? long : p.ridge;          // plan side the ridge runs along
    const D = ridge === "L" ? p.L : p.W, B = ridge === "L" ? p.W : p.L;
    const across = ridge === "L" ? "Y" : "X", along = ridge === "L" ? "X" : "Y";
    const w = Math.min(p.L, p.W);
    const h = type === "curvedGround" ? 0 : p.H;
    const canopy = Boolean(ROOFS[type].canopy);
    const hw = p.H / w;
    const lim = ANGLES[type];
    let al = type === "flat" ? 0 : p.slope;
    if(lim && (al < lim[0] || al > lim[1])){
      warn.push(`${ROOFS[type].table} covers roof angles from ${lim[0]}° to ${lim[1]}°. The ${al < lim[0] ? lim[0] : lim[1]}° coefficients are used.`);
    }
    const tab = lim ? clamp(al, lim[0], lim[1]) : al;        // angle used to read the table
    const t = Math.tan(rad(al));
    const cases = [], locals = [], strips = [];
    let rise = 0, y = 0;
    const rect = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    const zone = (id, name, cpe, A, V, plan, line, lab) => ({ id, name, cpe, A, V, plan, line, lab: lab || id });
    const addCase = c => cases.push({ gable: 0, extraWW: 0, extraLW: 0, load: "", ...c });
    const strip = (id, ...polys) => strips.push({ id, polys });

    if(type === "flat" || type === "gable" || type === "hip"){
      const hip = type === "hip", flat = type === "flat";
      const row = PITCHED.find(b => hw <= b.max);
      if(hw >= 6) warn.push("Table 6 stops at h/w = 6. The values for 3/2 < h/w < 6 are used for the roof.");
      const c = key => interp(row.a, row[key], tab);
      rise = B / 2 * t;
      y = Math.min(p.H, 0.15 * w);
      if(hip && D < B) warn.push("For a hipped roof the ridge should run along the longer side. Change the ridge direction.");
      const cut = hip ? Math.min(B / 2, D / 2) : 0;          // hip length in plan along the ridge
      const mainA = (D - cut) * B / 2, hipA = cut * B / 2;
      const slopeU = [[[0, 0], [B / 2, cut], [B / 2, D - cut], [0, D]], [[B, 0], [B / 2, cut], [B / 2, D - cut], [B, D]]];
      const names = flat ? ["windward half", "leeward half"] : ["windward slope", "leeward slope"];
      const zones0 = [
        zone("EF", `E, F: ${names[0]}`, c("EF"), mainA, rise * (D - cut), [slopeU[0]], [[0, h], [B / 2, h + rise]], "E F"),
        zone("GH", `G, H: ${names[1]}`, c("GH"), mainA, -rise * (D - cut), [slopeU[1]], [[B / 2, h + rise], [B, h]], "G H")
      ];
      if(hip) zones0.push(zone("MN", "M, N: hipped ends, both 0.8 × EG", 0.8 * c("EG"), 2 * hipA, 0, [[[0, 0], [B, 0], [B / 2, cut]], [[0, D], [B, D], [B / 2, D - cut]]], null, "M N"));
      addCase({ theta: 0, axis: across, view: "cross", title: flat ? "Wind on the long side" : "Wind normal to the ridge", zones: zones0 });

      const q = D / 4;                                       // end zone, first quarter of the length in the key plan
      const endA = hip ? (q <= cut ? q * q * B / (2 * cut) * 1 : cut * B / 2 + (q - cut) * B) : q * B;
      const zones90 = [
        zone("EG", "E, G: end zone, to l/4 from the windward end", c("EG"), endA, 0,
          hip ? [[[0, 0], [Math.min(q, cut) / cut * B / 2, Math.min(q, cut)], ...(q > cut ? [[B / 2, q]] : []), [0, q]], [[B, 0], [B - Math.min(q, cut) / cut * B / 2, Math.min(q, cut)], ...(q > cut ? [[B / 2, q]] : []), [B, q]]] : [rect(0, B, 0, q)],
          !hip ? [[0, h + rise], [q, h + rise]] : (q > cut ? [[cut, h + rise], [q, h + rise]] : null), "E G"),
        zone("FH", "F, H: rest of the length", c("FH"), 2 * mainA - endA, 0,
          hip ? [[[0, q], ...(q > cut ? [[B / 2, q]] : [[q / cut * B / 2, q], [B / 2, cut]]), [B / 2, D - cut], [0, D]], [[B, q], ...(q > cut ? [[B / 2, q]] : [[B - q / cut * B / 2, q], [B / 2, cut]]), [B / 2, D - cut], [B, D]]] : [rect(0, B, q, D)],
          !hip ? [[q, h + rise], [D, h + rise]] : (D - 2 * cut > 1e-6 ? [[Math.max(q, cut), h + rise], [D - cut, h + rise]] : null), "F H")
      ];
      if(hip){
        zones90.unshift(zone("M", "M: windward hip, 0.8 × EF", 0.8 * c("EF"), hipA, rise * B / 2, [[[0, 0], [B, 0], [B / 2, cut]]], [[0, h], [cut, h + rise]]));
        zones90.push(zone("N", "N: leeward hip, 0.8 × GH", 0.8 * c("GH"), hipA, -rise * B / 2, [[[0, D], [B, D], [B / 2, D - cut]]], [[D - cut, h + rise], [D, h]]));
      }
      const gable = hip ? 0 : rise * B / 2;
      addCase({ theta: 90, axis: along, view: "long", title: flat ? "Wind on the short side" : "Wind parallel to the ridge", zones: zones90, extraWW: gable, extraLW: gable });

      const f = hip ? 0.8 : 1;
      locals.push(
        { id: "1", name: hip ? "Hipped end edge (0.8 × gable edge)" : (flat ? "Edge along the short side" : "Gable edge"), width: y, cp: c("gable") === null ? null : f * c("gable") },
        { id: "2", name: flat ? "Edge along the long side, end zone" : "Eaves, end zone (E)", width: y, cp: c("eaveEnd") },
        { id: "3", name: flat ? "Edge along the long side, mid zone" : "Eaves, mid zone (F)", width: y, cp: c("eaveMid") });
      if(!flat) locals.push({ id: "4", name: hip ? "Ridge and hip lines" : "Ridge", width: y, cp: c("ridge") });
      const y1 = Math.min(y, B / 4);
      strip("1", rect(y1, B - y1, 0, y1), rect(y1, B - y1, D - y1, D));
      strip("2", rect(0, y1, 0, q), rect(B - y1, B, 0, q), rect(0, y1, D - q, D), rect(B - y1, B, D - q, D));
      strip("3", rect(0, y1, q, D - q), rect(B - y1, B, q, D - q));
      if(!flat) strip("4", rect(B / 2 - y1, B / 2 + y1, hip ? cut : y1, D - (hip ? cut : y1)));
    }

    if(type === "mono"){
      const c = key => interp(MONO.a, MONO[key], tab);
      if(hw >= 2) warn.push("Table 7 is for h/w below 2.");
      rise = B * t;
      y = Math.min(p.H, 0.15 * w);
      const half = B * D / 2, V = rise * D / 2, mid = h + rise / 2;
      const H = (cpe, line, v) => zone("H", "H: half next to the high eave", cpe, half, v, [rect(0, B / 2, 0, D)], line);
      const L = (cpe, line, v) => zone("L", "L: half next to the low eave", cpe, half, v, [rect(B / 2, B, 0, D)], line);
      const down = [[[0, h + rise], [B / 2, mid]], [[B / 2, mid], [B, h]]], up = [[[0, h], [B / 2, mid]], [[B / 2, mid], [B, h + rise]]];
      addCase({ theta: 0, axis: across, view: "cross", title: "Wind on the high side", zones: [H(c("H0"), down[0], -V), L(c("L0"), down[1], -V)], extraWW: rise * D });
      addCase({ theta: 45, axis: across, view: "cross", skew: true, title: "Wind at 45° to the high side", zones: [H(c("H45"), down[0], -V), L(c("L45"), down[1], -V)] });
      const q = Math.min(w / 2, D);
      addCase({ theta: 90, axis: along, view: "long", title: "Wind parallel to the eaves", extraWW: rise * B / 2, extraLW: rise * B / 2, zones: [
        zone("w/2", "H and L: to w/2 from the windward end", c("N90"), q * B, 0, [rect(0, B, 0, q)], [[0, h + rise], [q, h + rise]], "to w/2"),
        ...(D - q > 1e-6 ? [zone("rest", "H and L: remainder", c("R90"), (D - q) * B, 0, [rect(0, B, q, D)], [[q, h + rise], [D, h + rise]], "Remainder")] : [])] });
      addCase({ theta: 135, axis: across, view: "cross", flip: true, skew: true, title: "Wind at 45° to the low side", zones: [L(c("L135"), up[0], V), H(c("H135"), up[1], V)] });
      addCase({ theta: 180, axis: across, view: "cross", flip: true, title: "Wind on the low side", zones: [L(c("L180"), up[0], V), H(c("H180"), up[1], V)], extraLW: rise * D });
      const e = Math.min(w, D / 2), y1 = Math.min(y, B / 4);
      locals.push({ id: "H1", name: "High eave, to w from each end", width: y, cp: c("H1") }, { id: "H2", name: "High eave, remainder", width: y, cp: c("H2") },
        { id: "L1", name: "Low eave, to w from each end", width: y, cp: c("L1") }, { id: "L2", name: "Low eave, remainder", width: y, cp: c("L2") },
        { id: "He", name: "End edge, high half", width: y, cp: c("He") }, { id: "Le", name: "End edge, low half", width: y, cp: c("Le") });
      strip("H1", rect(0, y1, y1, e), rect(0, y1, D - e, D - y1)); strip("L1", rect(B - y1, B, y1, e), rect(B - y1, B, D - e, D - y1));
      if(D - 2 * e > 1e-6){ strip("H2", rect(0, y1, e, D - e)); strip("L2", rect(B - y1, B, e, D - e)); }
      strip("He", rect(0, B / 2, 0, y1), rect(0, B / 2, D - y1, D)); strip("Le", rect(B / 2, B, 0, y1), rect(B / 2, B, D - y1, D));
    }

    if(type === "curved" || type === "curvedGround"){
      const ground = type === "curvedGround";
      rise = p.rise;
      const r = rise / B;
      if(r < 0.1 || r > 0.5) warn.push(`Table 18 covers a rise of 0.1 to 0.5 of the span. Yours is ${r.toFixed(2)}, so the nearest value is used.`);
      const R = (B * B / 4 + rise * rise) / (2 * rise);      // circular arc
      const zAt = u => Math.sqrt(Math.max(0, R * R - (u - B / 2) ** 2)) - (R - rise);
      const u1 = B / 2 - Math.sqrt(Math.max(0, R * R - (0.7 * rise + R - rise) ** 2)); // where the arc reaches 0.7 of the rise
      const arc = (a, b) => Array.from({ length: 13 }, (_, i) => { const u = a + (b - a) * i / 12; return [u, h + Math.max(0, zAt(u))]; });
      const cw = interp(CURVED.r, ground ? CURVED.C1 : CURVED.C2, r);
      addCase({ theta: 0, axis: across, view: "cross", title: "Wind normal to the axis", wall: ground ? null : { ww: 0.8, lw: -0.6 }, zones: [
        zone(ground ? "C1" : "C2", `${ground ? "C1" : "C2"}: windward part, up to 0.7 of the rise`, cw, u1 * D, 0.7 * rise * D, [rect(0, u1, 0, D)], arc(0, u1)),
        zone("C", "C: crown, above 0.7 of the rise", interp(CURVED.r, CURVED.C, r), (B - 2 * u1) * D, 0, [rect(u1, B - u1, 0, D)], arc(u1, B - u1)),
        zone("lee", "Leeward part, below 0.7 of the rise", -0.4, u1 * D, -0.7 * rise * D, [rect(B - u1, B, 0, D)], arc(B - u1, B), "Lee")] });
      const q = Math.min(B / 2, D);
      const seg = R * R * Math.acos((R - rise) / R) - (R - rise) * B / 2; // area of the end wall above the springing
      addCase({ theta: 90, axis: along, view: "long", title: "Wind on the gable end", extraWW: seg, extraLW: seg, zones: [
        zone("end", "To l/2 from the gable end", -0.7, q * B, 0, [rect(0, B, 0, q)], [[0, h + rise], [q, h + rise]], "to l/2"),
        ...(D - q > 1e-6 ? [zone("rest", "Remainder", -0.5, (D - q) * B, 0, [rect(0, B, q, D)], [[q, h + rise], [D, h + rise]], "Remainder")] : [])] });
      const chord = Math.atan(2 * r) / rad(1);
      const row = PITCHED.find(b => (ground ? rise : p.H) / w <= b.max), c = key => interp(row.a, row[key], Math.min(60, chord));
      y = Math.min(ground ? rise : p.H, 0.15 * w);
      const src = `Table 6 at the chord slope of ${chord.toFixed(0)}°`;
      locals.push({ id: "1", name: `Gable edge (${src})`, width: y, cp: c("gable") }, { id: "2", name: `Springing edge (${src})`, width: y, cp: c("eaveEnd") }, { id: "3", name: `Crown (${src})`, width: y, cp: c("ridge") });
      const y1 = Math.min(y, B / 4);
      strip("1", rect(y1, B - y1, 0, y1), rect(y1, B - y1, D - y1, D)); strip("2", rect(0, y1, 0, D), rect(B - y1, B, 0, D)); strip("3", rect(B / 2 - y1, B / 2 + y1, y1, D - y1));
    }

    if(type === "multi" || type === "saw"){
      const n = p.spans, s = B / n, saw = type === "saw";
      const table = ROOFS[type].table;
      if(p.H > s) warn.push(`${table} is for an eaves height not more than one span (${s.toFixed(2)} m).`);
      const run = saw ? Math.min(0.9, t / (t + Math.tan(rad(p.steep)))) * s : s / 2; // plan length of the first face
      rise = saw ? (s - run) * t : s / 2 * t;
      const pairs = i => i === 0 ? ["a", "b"] : (i === n - 1 ? ["x", "z"] : (i === 1 ? ["c", "d"] : ["m", "n"]));
      const part = { a: "first span", b: "first span", c: "second span", d: "second span", m: "other inner spans", n: "other inner spans", x: "end span", z: "end span" };
      const build = (values, flip) => {
        const map = new Map();
        for(let i = 0; i < n; i++){
          pairs(i).forEach((id, k) => {
            const u0 = i * s + (k ? run : 0), u1 = i * s + (k ? s : run);
            const z = map.get(id) || zone(id, `${id}: ${part[id]}, ${saw ? (k ? "sloping face" : "steep face") : (k ? "leeward slope" : "windward slope")}`, values[id], 0, 0, [], null);
            const up = k ? -1 : 1;
            z.A += (u1 - u0) * D;
            z.V += up * (flip ? -1 : 1) * rise * D;
            z.plan.push(rect(u0, u1, 0, D));
            const zs = k ? [h + rise, h] : [h, h + rise];
            (z.lines = z.lines || []).push(flip ? [[B - u1, zs[1]], [B - u0, zs[0]]] : [[u0, zs[0]], [u1, zs[1]]]);
            map.set(id, z);
          });
        }
        return [...map.values()];
      };
      if(saw){
        addCase({ theta: 0, axis: across, view: "cross", title: "Wind on the steep faces", noDrag: true, zones: build(SAW["0"], false) });
        addCase({ theta: 180, axis: across, view: "cross", flip: true, title: "Wind on the sloping faces", noDrag: true, zones: build(SAW["180"], true) });
      } else {
        const v = {};
        ["b", "c", "d", "m", "n", "x", "z"].forEach(k => { v[k] = interp(MULTI.a, MULTI[k], tab); });
        v.a = interp(MULTI.a, MULTI.a1, tab);
        addCase({ theta: 0, axis: across, view: "cross", title: "Wind normal to the ridges", noDrag: true, zones: build(v, false) });
      }
      const cuts = [["h1", "h1: to h from the windward end", -0.8, 0, p.H], ["h2", "h2: from h to 2h", -0.6, p.H, 2 * p.H], ["h3", "h3: beyond 2h", -0.2, 2 * p.H, D]];
      const tri = n * s * rise / 2;
      const zones = cuts.filter(k => k[3] < D - 1e-9).map(([id, name, cpe, v0, v1]) => {
        const e = Math.min(v1, D);
        return zone(id, name, cpe, (e - v0) * B, 0, [rect(0, B, v0, e)], [[v0, h + rise], [e, h + rise]]);
      });
      addCase({ theta: 90, axis: along, view: "long", title: "Wind parallel to the ridges", zones, extraWW: tri, extraLW: tri });
      y = Math.min(p.H, 0.1 * D);
      const rw = 0.1 * s, y1 = Math.min(y, s / 4, D / 4), ridges = Array.from({ length: n }, (_, i) => i * s + run);
      locals.push({ id: "1", name: "Outer edges of the end spans, and ridge ends", width: y, cp: -2.0 }, { id: "2", name: `Inner span edges, and ridges (${rw.toFixed(2)} m each side)`, width: y, cp: -1.5 });
      strip("1", rect(0, y1, 0, D), rect(B - y1, B, 0, D), rect(y1, s, 0, y1), rect(y1, s, D - y1, D), rect(B - s, B - y1, 0, y1), rect(B - s, B - y1, D - y1, D));
      strip("2", ...(n > 2 ? [rect(s, B - s, 0, y1), rect(s, B - s, D - y1, D)] : []), ...ridges.map(u => rect(Math.max(0, u - rw), u + rw, y1, D - y1)));
    }

    if(canopy){
      const duo = type !== "canopyMono", trough = type === "canopyTrough";
      const T = duo ? FREE_DUO : FREE_MONO, at = trough ? -tab : tab;
      if(hw < 0.25 || hw > 1 || Math.max(p.L, p.W) / w > 3) warn.push(`${ROOFS[type].table} is for 1/4 ≤ h/w ≤ 1 and 1 ≤ L/w ≤ 3. Yours is h/w = ${hw.toFixed(2)}, L/w = ${(Math.max(p.L, p.W) / w).toFixed(2)}.`);
      const read = key => { const g = T[key].map(v => interp(T.a, v, at)); return { max: g[0], min: g[1] + p.blockage * (g[2] - g[1]) }; };
      const o = read("overall");
      rise = duo ? B / 2 * t : B * t;
      const line = duo
        ? (trough ? [[[0, h], [B / 2, h - rise]], [[B / 2, h - rise], [B, h]]] : [[[0, h], [B / 2, h + rise]], [[B / 2, h + rise], [B, h]]])
        : [[[0, h], [B, h + rise]]];
      if(trough && rise >= h) warn.push("The valley of the roof is below the ground. Reduce the angle or raise the eaves.");
      const add = (load, title, values) => addCase({ theta: null, load, axis: across, view: "cross", title, free: true, zones: duo
        ? values.map((v, i) => zone(i ? "lee" : "wind", i ? "Leeward slope" : "Windward slope", v, B * D / 2, (i ? -1 : 1) * (trough ? -1 : 1) * rise * D, [i ? rect(B / 2, B, 0, D) : rect(0, B / 2, 0, D)], line[i], i ? "Leeward" : "Windward"))
        : [zone("roof", "Whole roof", values[0], B * D, rise * D, [rect(0, B, 0, D)], line[0], "Whole roof")] });
      add("max", duo ? "Both slopes at the largest downward value" : "Largest downward value", [o.max, o.max]);
      add("min", duo ? "Both slopes at the largest upward value" : "Largest upward value", [o.min, o.min]);
      if(duo){ add("mix1", "Windward slope down, leeward slope up", [o.max, o.min]); add("mix2", "Windward slope up, leeward slope down", [o.min, o.max]); }
      const loc = (id, name, key, width) => { const g = read(key); locals.push({ id, name, width, cp: g.min, cpPos: g.max }); };
      loc("0", "Middle of the roof", "mid", null); loc("1", "End edges, L/10 wide", "end", D / 10); loc("2", "Eaves edges, w/10 wide", "eave", B / 10);
      strip("1", rect(0, B, 0, D / 10), rect(0, B, D * 0.9, D)); strip("2", rect(0, B / 10, D / 10, D * 0.9), rect(B * 0.9, B, D / 10, D * 0.9));
      if(duo){ loc("3", trough ? "Valley, w/10 each side" : "Ridge, w/10 each side", "ridge", B / 10); strip("3", rect(B * 0.4, B * 0.6, D / 10, D * 0.9)); }
    }

    // Underside of the windward overhang (Cl. 7.3.3.5)
    let overhang = null;
    if(!canopy && type !== "curvedGround" && p.overhang > 0){
      const under = type === "flat" ? [["Flat overhang", 1.0]] : type === "mono" ? [["High side overhang, slopes up", 0.75], ["Low side overhang, slopes down", 1.25]] : [["Eaves overhang, slopes down", 1.25]];
      if(!["flat", "hip"].includes(type)) under.push(["Gable end overhang, level", 1.0]);
      const worst = Math.min(...locals.map(l => l.cp ?? 0), ...cases.flatMap(c => c.zones.map(z => z.cpe)));
      overhang = under.map(([name, cu]) => ({ name, under: cu, top: worst }));
    }
    cases.sort((a, b) => a.theta - b.theta);
    const top = trough(type) ? h : h + rise;
    return { type, ...ROOFS[type], canopy, B, D, across, along, w, hw, rise, y, eave: h, top: Math.max(top, 0.1), tableAngle: tab, cases, locals, strips, overhang, warn };
  }
  const trough = type => type === "canopyTrough";

  /* ---------- Whole calculation ---------- */
  function compute(p){
    const k1 = getK1(p.lifeKey, p.vb), { k3, k4 } = p;
    const at = z => {
      const k2 = getK2(p.terrainKey, z), Vz = p.vb * k1 * k2 * k3 * k4;
      return { z, k2, Vz, pz: 0.6 * Vz * Vz / 1000 };
    };
    // Cl. 7.2: pd = Kd · Ka · Kc · pz, not less than 0.70 pz
    const design = (pz, ka, kc = p.kc) => Math.max(0.7, p.kd * ka * kc) * pz;

    const roof = buildRoof(p);
    const warn = [...roof.warn];
    const ground = roof.type === "curvedGround";
    const hasWalls = !roof.canopy && !ground;
    const top = at(roof.top), eave = at(ground ? roof.top : p.H);
    const walls = hasWalls ? getWalls(p.H, p.L, p.W) : null;

    const face = { X: p.W, Y: p.L }, depth = { X: p.L, Y: p.W };
    const areaH = ground ? roof.rise : p.H;
    const ka = {}, reduce = p.lowRise && roof.top < 10 ? 0.8 : 1;
    ["X", "Y"].forEach(d => { ka[d] = p.kaMode === "auto" ? getKa(face[d] * areaH) : +p.kaMode; });
    const kaPart = getKa(p.trib);
    const pdRoof = design(top.pz, kaPart), pdWall = design(eave.pz, kaPart);

    // Coefficients for the horizontal force on the walls
    const cf = {}, useFig4 = {};
    if(hasWalls) ["X", "Y"].forEach(d => {
      useFig4[d] = p.method === "fig4" || walls.hw >= 6;
      const special = roof.cases.find(c => c.axis === d && c.wall);
      const pair = special ? special.wall : walls[d];
      cf[d] = useFig4[d] ? getCf(depth[d], face[d], p.H) : pair.ww - pair.lw;
    });
    if(hasWalls && walls.hw < 6 && walls.lw > 4) warn.push("Table 5 stops at l/w = 4. The handbook uses the l/w = 4 values for longer buildings, and so does this sheet.");

    // Storey levels
    const levels = [];
    if(hasWalls){
      const heights = [0];
      for(let i = 1; i * p.storyH < p.H - 0.05; i++) heights.push(Number((i * p.storyH).toFixed(3)));
      heights.push(p.H);
      heights.forEach((z, i) => {
        const lo = i ? (heights[i - 1] + z) / 2 : 0, hi = i < heights.length - 1 ? (z + heights[i + 1]) / 2 : p.H;
        const s = at(z), pdX = design(s.pz, ka.X) * reduce, pdY = design(s.pz, ka.Y) * reduce;
        levels.push({ name: i === 0 ? "Base" : (i === heights.length - 1 ? "Eaves" : `Floor ${i}`), elev: z, hTrib: hi - lo, ...s, pdX, pdY,
          Fx: pdX * cf.X * p.W * (hi - lo), Fy: pdY * cf.Y * p.L * (hi - lo) });
      });
    }

    // What the roof adds to the horizontal force: its own slope, the wall above the eaves and any fascia or friction
    const extra = {};
    ["X", "Y"].forEach(d => {
      const pd = design(top.pz, ka[d]) * reduce;
      let slope = 0;
      roof.cases.filter(c => c.axis === d && !c.skew).forEach(c => {
        const w = c.wall || (walls ? walls[d] : { ww: 0.7, lw: -0.25 });
        const force = (c.zones.reduce((s, z) => s + z.cpe * z.V, 0) + w.ww * c.extraWW - w.lw * c.extraLW) * pd;
        slope = Math.max(slope, force);                      // relief from the roof is not counted
      });
      const drag = roof.cases.some(c => c.axis === d && c.noDrag) ? 0 : (roof.canopy
        ? p.cfDrag * depth[d] * face[d] * pd
        : frictionalDrag(depth[d], face[d], areaH, p.cfDrag, pd));
      const fascia = roof.canopy ? 1.3 * p.fascia * face[d] * pd : 0;
      const other = roof.canopy ? Math.max(drag, fascia) : drag;
      const arm = roof.canopy ? p.H : areaH + (ground ? -roof.rise / 2 : roof.rise / 2);
      extra[d] = { pd, slope, drag, fascia, other, arm, otherArm: roof.canopy ? p.H : areaH / 2, total: slope + other };
    });

    const sum = (key, arm) => levels.reduce((s, l) => s + l[key] * (arm ? l.elev : 1), 0);
    const totalFx = sum("Fx") + extra.X.total, totalFy = sum("Fy") + extra.Y.total;
    const momentX = sum("Fx", true) + extra.X.slope * extra.X.arm + extra.X.other * extra.X.otherArm;
    const momentY = sum("Fy", true) + extra.Y.slope * extra.Y.arm + extra.Y.other * extra.Y.otherArm;

    // Net coefficient and pressure on a surface for each internal pressure
    const net = (cpe, cpis, pd) => cpis.map(c => ({ cpi: c.value, note: c.note, cp: cpe - c.value, p: (cpe - c.value) * pd }));
    const none = [{ value: 0, note: "top and underside together" }];
    const kaWhole = getKa(p.L * p.W), pdWhole = design(top.pz, kaWhole) * reduce;
    roof.cases.forEach(c => {
      c.cpi = c.free ? none : getCpi(p, c.axis);
      c.zones.forEach(z => { z.net = net(z.cpe, c.cpi, pdRoof); });
      c.uplift = c.cpi.map(i => -c.zones.reduce((s, z) => s + (z.cpe - i.value) * z.A, 0) * pdWhole);
      c.wallCp = c.free || !walls ? null : (c.wall || walls[c.axis]);
    });

    const wallRows = [];
    if(hasWalls) ["X", "Y"].forEach(d => {
      const cpis = getCpi(p, d);
      const special = roof.cases.find(c => c.axis === d && c.wall);
      const set = { ...walls[d], ...(special ? special.wall : {}) };
      const other = d === "X" ? "Y" : "X";
      [["Windward wall", set.ww, face[d]], ["Leeward wall", set.lw, face[d]], ["Side walls", set.side, face[other]]].forEach(([name, cpe, len]) => {
        wallRows.push({ dir: d, name, len, cpe, cpi: cpis, net: net(cpe, cpis, pdWall) });
      });
    });

    // Local (edge) values use Kd = Ka = 1.0, so the pressure is pz itself (Cl. 7.2 Note 2)
    const cpiAll = roof.canopy ? [0] : [...getCpi(p, "X"), ...getCpi(p, "Y")].map(c => c.value);
    const inner = Math.max(...cpiAll, 0);
    const localRows = roof.locals.map(l => l.cp === null ? { ...l, place: "Roof" } : { ...l, place: "Roof", cpi: inner, cpNet: l.cp - inner, p: (l.cp - inner) * top.pz, pPos: l.cpPos === undefined ? null : l.cpPos * top.pz });
    if(hasWalls) localRows.push({ id: "W", place: "Wall", name: "Corners, 0.25w wide", width: walls.localWidth, cp: walls.local, cpi: inner, cpNet: walls.local - inner, p: (walls.local - inner) * eave.pz, pPos: null });
    (roof.overhang || []).forEach(o => localRows.push({ id: "O", place: "Overhang", name: `${o.name}: underside +${o.under.toFixed(2)}`, width: p.overhang, cp: o.top, cpi: o.under, cpNet: o.top - o.under, p: (o.top - o.under) * top.pz, pPos: null }));

    const all = [...roof.cases.flatMap(c => c.zones.flatMap(z => z.net.map(n => n.p))), ...wallRows.flatMap(w => w.net.map(n => n.p))];
    let uplift = { value: -Infinity };
    roof.cases.forEach(c => c.uplift.forEach((v, i) => { if(v > uplift.value) uplift = { value: v, theta: c.theta, title: c.title, cpi: c.cpi[i].value }; }));

    return { k1, k3, k4, top, eave, walls, hasWalls, roof, warn, face, depth, ka, kaPart, kaWhole, pdRoof, pdWall, cf, useFig4, reduce, levels, extra,
      totalFx, totalFy, momentX, momentY, wallRows, localRows, maxP: Math.max(...all), minP: Math.min(...all), uplift };
  }

  globalThis.WindCode = { compute, getK1, getK2, getKa, getWalls, getCf, getCpi, frictionalDrag, ROOFS, ANGLES };
})();
