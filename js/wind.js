/* Wind load page: reads the inputs, runs js/wind-code.js and draws the results, figures and report */
(function(){
  const $ = id => document.getElementById(id);
  const f = (x, n=2) => { const s = Number(x).toFixed(n); return /^-0\.?0*$/.test(s) ? s.slice(1) : s; };
  const sg = (x, n=2) => { const s = f(x, n); return +s === 0 ? s : s.startsWith("-") ? `−${s.slice(1)}` : `+${s}`; };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const Code = window.WindCode;

  let lastWind = null;
  let figCase = 0;                                           // wind case shown in the figures

  const LIFE_LABELS = {
    "50":  "All general buildings & structures (50 yrs)",
    "100": "Important buildings: hospitals, towers, power plants (100 yrs)",
    "25":  "Structures presenting low degree of hazard (25 yrs)",
    "5":   "Temporary sheds / construction structures (5 yrs)"
  };
  const TERRAIN_LABELS = {
    "1": "Category 1: Exposed open terrain (obstructions < 1.5 m)",
    "2": "Category 2: Open terrain with well-scattered obstructions (1.5–10 m)",
    "3": "Category 3: Closely spaced obstructions up to 10 m (towns/industrial)",
    "4": "Category 4: Numerous large high closely spaced obstructions (> 25 m)"
  };

  // Every input on the page with its starting value
  const DEFAULTS = {
    windProjectTitle: "", windLocation: "Nepal", windVb: "47", windLife: "50", windTerrain: "2", windK3: "1.00", windK4: "1.00",
    windL: "20", windW: "15", windH: "15", windStoryH: "3.0", windRoofType: "flat", windRidge: "L", windRoofSlope: "0", windRise: "3",
    windSpans: "3", windSteep: "60", windOverhang: "0", windBlockage: "0", windFascia: "0",
    windPermeability: "0.2", windKd: "0.9", windKc: "1.0", windKaMode: "auto", windTrib: "10", windMethod: "table5", windCfDrag: "0.02", windLowRise: "no"
  };
  // Inputs that only some roofs need
  const CLAD = ["flat", "gable", "hip", "mono", "curved", "multi", "saw"];
  const SHOW = {
    windRidge: ["gable", "hip", "mono", "curved", "curvedGround", "multi", "saw", "canopyMono", "canopyDuo", "canopyTrough"],
    windRoofSlope: ["gable", "hip", "mono", "multi", "saw", "canopyMono", "canopyDuo", "canopyTrough"],
    windRise: ["curved", "curvedGround"], windSpans: ["multi", "saw"], windSteep: ["saw"],
    windBlockage: ["canopyMono", "canopyDuo", "canopyTrough"], windFascia: ["canopyMono", "canopyDuo", "canopyTrough"],
    windOverhang: CLAD, windPermeability: [...CLAD, "curvedGround"], windStoryH: CLAD, windMethod: CLAD,
    windH: [...CLAD, "canopyMono", "canopyDuo", "canopyTrough"]
  };
  const RIDGE_WORD = { mono: "Eaves run along", canopyMono: "Eaves run along", canopyTrough: "Valley runs along", curved: "Axis runs along", curvedGround: "Axis runs along", multi: "Ridges run along", saw: "Ridges run along" };
  const HEIGHT_WORD = { flat: "Roof height h", mono: "Low eave height h", canopyMono: "Low eave height h", curved: "Springing height h" };

  function showWindToast(msg){
    const el = $("windToast");
    if(!el) return;
    el.textContent = msg;
    clearTimeout(showWindToast._t);
    showWindToast._t = setTimeout(() => { el.textContent = ""; }, 3000);
  }

  function renderWindDocRows(rows){
    return rows.map(row => {
      const cls = ["doc-row", row.bold?"bold":"", row.under?"under":"", row.highlight?"highlight":"", row.spacer?"spacer":""].filter(Boolean).join(" ");
      return `<div class="${cls}"><span class="doc-lbl">${esc(row.lbl)}</span><span class="doc-eq">${esc(row.eq)}</span><span class="doc-val">${esc(row.val)}</span><span class="doc-note">${esc(row.note)}</span></div>`;
    }).join("");
  }

  /* ---------- Inputs ---------- */
  function readWindParams(){
    const num = (id, lo, hi) => {
      const v = parseFloat($(id).value);
      return Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : +DEFAULTS[id]));
    };
    return {
      projectTitle: $("windProjectTitle").value.trim(),
      location: $("windLocation").value.trim() || "Nepal",
      vb: num("windVb", 10, 100), lifeKey: $("windLife").value, terrainKey: $("windTerrain").value,
      k3: num("windK3", 1, 2), k4: num("windK4", 1, 2),
      L: num("windL", 1, 1000), W: num("windW", 1, 1000), H: num("windH", 1, 500), storyH: num("windStoryH", 1.5, 100),
      roofType: $("windRoofType").value, ridge: $("windRidge").value, slope: num("windRoofSlope", 0, 60), rise: num("windRise", 0.1, 200),
      spans: Math.round(num("windSpans", 2, 12)), steep: num("windSteep", 30, 90), overhang: num("windOverhang", 0, 10),
      blockage: num("windBlockage", 0, 1), fascia: num("windFascia", 0, 5),
      opening: $("windPermeability").value, trib: num("windTrib", 0.1, 100000),
      kd: num("windKd", 0.8, 1), kc: num("windKc", 0.8, 1), kaMode: $("windKaMode").value,
      method: $("windMethod").value, cfDrag: num("windCfDrag", 0, 0.1), lowRise: $("windLowRise").value === "yes"
    };
  }

  function showFields(p){
    Object.entries(SHOW).forEach(([id, types]) => { $(id).closest(".field").hidden = !types.includes(p.roofType); });
    $("windRidgeLbl").textContent = RIDGE_WORD[p.roofType] || "Ridge runs along";
    $("windHLbl").textContent = HEIGHT_WORD[p.roofType] || "Eaves height h";
    const lim = Code.ANGLES[p.roofType];
    $("windSlopeRange").textContent = lim ? `Code table: ${lim[0]}° to ${lim[1]}°` : "";
    $("windLowRise").closest(".field").hidden = p.H >= 10;
  }

  /* ---------- Rows shared by the page, the report, the picture and the copied text ---------- */
  const angle = c => c.free ? "Any wind" : `θ = ${c.theta}°`;
  const cpiText = list => list.map(c => sg(c.value)).join(" / ");
  const each = (nets, key, n) => nets.map(x => sg(x[key], n)).join(" / ");

  function roofRows(r){
    return r.roof.cases.flatMap(c => c.zones.map((z, i) => ({
      first: i === 0, span: c.zones.length, wind: angle(c), title: c.title, name: z.name, cpe: z.cpe, cpi: c.free ? null : c.cpi, net: z.net })));
  }

  function getWindReportData(p, r){
    const roof = r.roof, along = p.ridge === "L" ? "L" : "W";
    const shape = [roof.label];
    if(roof.type.startsWith("curved")) shape.push(`rise ${f(p.rise)} m`); else if(roof.type !== "flat") shape.push(`${f(p.slope, 1)}°`);
    if(roof.type === "multi" || roof.type === "saw") shape.push(`${p.spans} spans`);
    const rows = [
      { lbl: "Design code", eq: "", val: "IS 875 (Part 3):2015", note: "Wind loads", bold: true, under: true },
      { lbl: "Location and size (L × W × h)", eq: "=", val: `${f(p.L)} × ${f(p.W)} × ${f(roof.eave)} m`, note: p.location, spacer: true },
      { lbl: "Roof", eq: "=", val: shape.join(", "), note: roof.type === "flat" ? roof.table : `${roof.table}, ridge along ${along}` },
      { lbl: "Basic wind speed Vb", eq: "=", val: `${f(p.vb, 1)} m/s`, note: "Cl. 6.2" },
      { lbl: "Risk coefficient k1", eq: "=", val: f(r.k1, 3), note: `Table 1 (${p.lifeKey} yrs)` },
      { lbl: `Terrain and height factor k2 at ${f(r.top.z)} m`, eq: "=", val: f(r.top.k2, 3), note: `Table 2 (Cat. ${p.terrainKey})` },
      { lbl: "Topography k3, cyclonic k4", eq: "=", val: `${f(r.k3)}, ${f(r.k4)}`, note: "Cl. 6.3.3, 6.3.4" },
      { lbl: "Design wind speed at the top of the roof Vz", eq: "=", val: `${f(r.top.Vz)} m/s`, note: "Cl. 6.3", bold: true, highlight: true },
      { lbl: "Wind pressure there pz = 0.6·Vz²", eq: "=", val: `${f(r.top.pz, 3)} kN/m²`, note: "Cl. 7.2", bold: true },
      { lbl: "Kd · Ka · Kc for roof and walls", eq: "=", val: `${f(p.kd)} · ${f(r.kaPart, 3)} · ${f(p.kc)}`, note: `Ka for ${f(p.trib, 1)} m²`, spacer: true },
      { lbl: "Design pressure pd, roof / walls", eq: "=", val: `${f(r.pdRoof, 3)} / ${r.hasWalls ? f(r.pdWall, 3) : "–"} kN/m²`, note: "≥ 0.70 pz (Cl. 7.2)", bold: true, highlight: true }
    ];
    if(!roof.canopy) rows.push({ lbl: "Internal pressure Cpi", eq: "=", val: String(p.opening).startsWith("open") ? "One side open" : `±${f(p.opening)}`, note: "Cl. 7.3.2" });
    rows.push(
      { lbl: "Largest pressure in / suction out", eq: "=", val: `${sg(r.maxP, 3)} / ${sg(r.minP, 3)} kN/m²`, note: "Net, walls and roof" },
      { lbl: "Largest uplift on the whole roof", eq: "=", val: `${f(Math.max(0, r.uplift.value), 1)} kN`, note: r.uplift.theta === null ? r.uplift.title : `θ = ${r.uplift.theta}°, Cpi ${sg(r.uplift.cpi)}` },
      { lbl: "Horizontal wind force FX / FY", eq: "=", val: `${f(r.totalFx, 1)} / ${f(r.totalFy, 1)} kN`, note: "Walls, roof and drag", bold: true, spacer: true },
      { lbl: "Moment at the base MX / MY", eq: "=", val: `${f(r.momentX, 1)} / ${f(r.momentY, 1)} kN·m`, note: "From FX / FY", bold: true });
    return rows;
  }

  // One list of rows for the level table: storeys, then what the roof and friction add
  function levelRows(r){
    const rows = r.levels.map(l => ({ name: `${l.name} (${f(l.elev)} m)`, trib: f(l.hTrib), k2: f(l.k2, 3), Vz: f(l.Vz), pz: f(l.pz, 3), pdX: f(l.pdX, 3), pdY: f(l.pdY, 3), Fx: l.Fx, Fy: l.Fy }));
    const t = r.top, e = r.extra;
    const more = (name, key) => rows.push({ name, trib: "–", k2: f(t.k2, 3), Vz: f(t.Vz), pz: f(t.pz, 3), pdX: f(e.X.pd, 3), pdY: f(e.Y.pd, 3), Fx: e.X[key], Fy: e.Y[key] });
    if(e.X.slope + e.Y.slope > 0.005) more(r.roof.type === "curvedGround" ? "Curved roof" : (r.roof.canopy ? "Roof slopes" : "Roof and gables above eaves"), "slope");
    if(e.X.other + e.Y.other > 0.005) more(r.roof.canopy ? "Fascia or friction" : "Frictional drag", "other");
    return rows;
  }

  /* ---------- Tables ---------- */
  const cells = (list, first = 1) => list.map((c, i) => `<td${i < first ? "" : ' class="num"'}>${c}</td>`).join("");

  function renderWindTables(p, r){
    const lv = levelRows(r);
    const total = ["<b>Total at base</b>", "–", "–", "–", "–", "–", "–", `<b>${f(r.totalFx)}</b>`, `<b>${f(r.totalFy)}</b>`];
    $("windLevelBody").innerHTML = lv.map(l => `<tr>${cells([esc(l.name), l.trib, l.k2, l.Vz, l.pz, l.pdX, l.pdY, `<b>${f(l.Fx)}</b>`, `<b>${f(l.Fy)}</b>`])}</tr>`).join("") + `<tr class="key">${cells(total)}</tr>`;
    $("windRepLevelBody").innerHTML = lv.map(l => `<tr>${[esc(l.name), l.trib, l.k2, l.Vz, l.pz, `${l.pdX} / ${l.pdY}`, f(l.Fx), f(l.Fy)].map(c => `<td>${c}</td>`).join("")}</tr>`).join("")
      + `<tr style="font-weight:700;background:#f8fafc"><td colspan="6">Total at base</td><td>${f(r.totalFx)}</td><td>${f(r.totalFy)}</td></tr>`;

    // Cpe outside, Cpi inside, then the net value, one line for each internal pressure
    const block = (nets, cpe, free) => {
      const line = fn => nets.map(fn).join("<br>");
      return `<td class="num"><span class="cpe">${sg(cpe)}</span></td>
        <td class="num">${free ? "–" : line(x => `<span class="cpi">${sg(x.cpi)}</span>`)}</td>
        <td class="num">${line(x => sg(x.cp))}</td><td class="num"><b>${line(x => sg(x.p, 3))}</b></td>`;
    };
    const wall = r.wallRows.map((w, i) => `${i % 3 ? "" : `<tr class="grp"><td colspan="5">Wind along ${w.dir}, on the ${w.dir === "X" ? "W" : "L"} face</td></tr>`}
      <tr><td>${w.name} <span class="dim">(${f(w.len, 1)} m)</span></td>${block(w.net, w.cpe)}</tr>`).join("");
    $("windPressureBody").innerHTML = wall;
    $("windWallPart").hidden = !r.hasWalls;
    $("windRoofCaseBody").innerHTML = roofRows(r).map((x, i) => `${x.first ? `<tr class="grp"><td colspan="5">${x.wind} · ${esc(x.title)}</td></tr>` : ""}
      <tr><td>${esc(x.name)}</td>${block(x.net, x.cpe, !x.cpi)}</tr>`).join("");
    $("windLocalBody").innerHTML = localLines(r).map(l => `<tr>${cells(l.map(esc), 1)}</tr>`).join("");

    // Report
    const rep = (nets, cpe, free) => `<td>${sg(cpe)}</td><td>${free ? "–" : nets.map(x => sg(x.cpi)).join(" / ")}</td><td>${each(nets, "cp")}</td><td><b>${each(nets, "p", 3)}</b></td>`;
    $("windRepRoofCaseBody").innerHTML = roofRows(r).map(x => `<tr><td>${x.wind}</td><td>${esc(x.name)}</td>${rep(x.net, x.cpe, !x.cpi)}</tr>`).join("");
    $("windRepWallBody").innerHTML = r.wallRows.map(w => `<tr><td>Along ${w.dir}</td><td>${w.name}</td>${rep(w.net, w.cpe)}</tr>`).join("");
    $("windRepWalls").hidden = !r.hasWalls;
    $("windRepLocalBody").innerHTML = localLines(r).map(l => `<tr>${l.map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("");
  }

  function localLines(r){
    return r.localRows.map(l => {
      const name = `${l.place}: ${l.name}`, width = l.width === null || l.width === undefined ? "–" : f(l.width);
      if(l.cp === null) return [name, width, "Overall value applies", "–", "–", "–"];
      const two = l.pPos !== null && l.pPos !== undefined;
      return [name, width, two ? `${sg(l.cpPos)} / ${sg(l.cp)}` : sg(l.cp), r.roof.canopy ? "–" : sg(l.cpi), two ? `${sg(l.cpPos)} / ${sg(l.cp)}` : sg(l.cpNet), two ? `${sg(l.pPos, 3)} / ${sg(l.p, 3)}` : sg(l.p, 3)];
    });
  }

  /* ---------- Figures ---------- */
  const OUT = "#0f5669", IN = "#b4461b", INK = "#0f172a", GREY = "#64748b";
  const n1 = v => Math.round(v * 10) / 10;

  function arrow(x1, y1, x2, y2, color, w = 1.8){
    const a = Math.atan2(y2 - y1, x2 - x1), k = 7;
    const pt = d => `${n1(x2 - k * Math.cos(a + d))},${n1(y2 - k * Math.sin(a + d))}`;
    return `<line x1="${n1(x1)}" y1="${n1(y1)}" x2="${n1(x2 - 4 * Math.cos(a))}" y2="${n1(y2 - 4 * Math.sin(a))}" stroke="${color}" stroke-width="${w}"/><polygon points="${n1(x2)},${n1(y2)} ${pt(0.42)} ${pt(-0.42)}" fill="${color}"/>`;
  }
  const text = (x, y, s, o = {}) => `<text x="${n1(x)}" y="${n1(y)}" font-size="${o.size || 12}" font-weight="${o.weight || 600}" fill="${o.fill || INK}" text-anchor="${o.anchor || "middle"}"${o.halo ? ' paint-order="stroke" stroke="#fff" stroke-width="4" stroke-linejoin="round"' : ""}>${esc(s)}</text>`;
  const windArrow = (x, y) => arrow(x, y, x + 46, y, GREY, 2.6) + text(x + 21, y - 9, "WIND", { size: 10.5, fill: GREY, weight: 700 });

  /* Section for one internal pressure: Cpe outside the surface, Cpi inside it, net value under Cpe */
  function sectionSvg(r, c, cpi){
    const roof = r.roof, across = c.view === "cross" ? roof.B : roof.D;
    const pieces = [];
    c.zones.forEach(z => (z.lines || (z.line ? [z.line] : [])).forEach(pts => pieces.push({ z, pts })));
    pieces.sort((a, b) => a.pts[0][0] - b.pts[0][0]);
    const many = pieces.length > 4, W = many ? 640 : 440, base = 262, cx = W / 2;
    let head = base;                                         // top of the highest label, where the picture is cut
    const zs = pieces.flatMap(q => q.pts.map(v => v[1])), zTop = Math.max(...zs, roof.eave), zLow = Math.min(...zs, roof.eave);
    const s = Math.min((many ? 420 : 190) / across, (many ? 90 : 104) / Math.max(zTop - zLow, 1e-6));
    const half = across * s / 2;
    const wallPx = roof.type === "curvedGround" ? 0 : Math.max(62, Math.min(92, roof.eave * s));
    const yE = base - wallPx;                                // eaves line on the picture; the roof is to scale, the wall is not
    const X = u => cx - half + u * s, Y = z => yE - (z - roof.eave) * s;
    const out = [];
    out.push(`<line x1="${n1(cx - half - 60)}" y1="${base}" x2="${n1(cx + half + 60)}" y2="${base}" stroke="${GREY}" stroke-width="1.5"/>`);
    const clad = !roof.canopy;
    const roofPts = pieces.map(q => q.pts.map(([u, z]) => `${n1(X(u))},${n1(Y(z))}`).join(" ")).join(" ");
    const longEave = c.view === "long" && roof.rise > 0;
    if(clad){
      out.push(`<polygon points="${n1(cx - half)},${base} ${n1(cx - half)},${n1(Y(pieces[0].pts[0][1]))} ${roofPts} ${n1(cx + half)},${base}" fill="#f4f6f7" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`);
      if(longEave && wallPx) out.push(`<line x1="${n1(cx - half)}" y1="${n1(yE)}" x2="${n1(cx + half)}" y2="${n1(yE)}" stroke="#94a3b8" stroke-dasharray="4 3"/>`);
    } else {
      const posts = roof.type === "canopyTrough" ? [[roof.B / 2, roof.eave - roof.rise]] : [[roof.B * 0.08, null], [roof.B * 0.92, null]];
      posts.forEach(([u, z]) => {
        const q = pieces.find(k => u >= k.pts[0][0] - 1e-9 && u <= k.pts[1][0] + 1e-9).pts;
        const zz = z ?? q[0][1] + (u - q[0][0]) / (q[1][0] - q[0][0]) * (q[1][1] - q[0][1]);
        out.push(`<line x1="${n1(X(u))}" y1="${base}" x2="${n1(X(u))}" y2="${n1(Y(zz))}" stroke="${GREY}" stroke-width="3"/>`);
      });
      pieces.forEach(q => out.push(`<polyline points="${q.pts.map(([u, z]) => `${n1(X(u))},${n1(Y(z))}`).join(" ")}" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>`));
    }

    // Arrows on the roof. A positive value pushes on the surface, a negative one pulls away from it
    const seen = new Set(), boxes = [];
    pieces.forEach((q, i) => {
      const k = q.pts.length > 2 ? Math.floor(q.pts.length / 2) : 0;
      const P = q.pts.map(([u, z]) => [X(u), Y(z)]);
      const [a, b] = q.pts.length > 2 ? [P[k - 1], P[k + 1]] : P;
      const mx = q.pts.length > 2 ? P[k][0] : (a[0] + b[0]) / 2, my = q.pts.length > 2 ? P[k][1] : (a[1] + b[1]) / 2;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, span = Math.hypot(P[P.length - 1][0] - P[0][0], P[P.length - 1][1] - P[0][1]);
      let nx = (b[1] - a[1]) / len, ny = -(b[0] - a[0]) / len;
      if(ny > 0){ nx = -nx; ny = -ny; }
      if(i) out.push(`<circle cx="${n1(P[0][0])}" cy="${n1(P[0][1])}" r="2.6" fill="${INK}"/>`);
      const at = d => [mx + nx * d, my + ny * d];
      const ar = (d1, d2, col) => { const [x1, y1] = at(d1), [x2, y2] = at(d2); out.push(arrow(x1, y1, x2, y2, col)); };
      const size = many ? 20 : 30;
      if(Math.abs(q.z.cpe) > 0.004) q.z.cpe > 0 ? ar(size, 3, OUT) : ar(3, size, OUT);
      if(clad && span > 26 && (roof.type !== "curvedGround" || c.view === "long") && !(roof.type === "saw" && many && ny > -0.75)) cpi > 0 ? ar(-22, -3, IN) : ar(-3, -22, IN);
      if(many){
        if(seen.has(q.z.id)) return;
        seen.add(q.z.id);
        const steep = roof.type === "saw" && ny > -0.75, lx = mx + nx * 12;
        const ty = Y(zTop) - (i % 2 ? 30 : 50);
        head = Math.min(head, ty - 14);
        out.push(`<line x1="${n1(at(size)[0])}" y1="${n1(at(size)[1] - 2)}" x2="${n1(lx)}" y2="${n1(ty + 4)}" stroke="#94a3b8" stroke-width=".8"/>`);
        out.push(text(lx, ty, `${q.z.id} ${sg(q.z.cpe)}`, { size: 11.5, fill: OUT, weight: 700, halo: true }));
        return;
      }
      let [tx, ty] = at(size + 10);
      const anchor = roof.type === "canopyTrough" ? "middle" : nx < -0.25 ? "end" : (nx > 0.25 ? "start" : "middle");
      const dy = roof.canopy ? 2 : Math.min(0, ny * 14) - 2;
      const left = anchor === "start" ? tx : anchor === "end" ? tx - 72 : tx - 36;
      const clash = boxes.find(q2 => left < q2.left + 78 && left > q2.left - 78 && Math.abs(q2.ty - ty) < 30);
      if(clash) ty = clash.ty - 32;
      boxes.push({ left, ty });
      if(clash) out.push(`<line x1="${n1(at(size + 2)[0])}" y1="${n1(at(size + 2)[1])}" x2="${n1(tx)}" y2="${n1(ty + dy + 17)}" stroke="#94a3b8" stroke-width=".8"/>`);
      head = Math.min(head, ty + dy - 16);
      out.push(text(tx, ty + dy - 1, `${roof.canopy ? "Cp" : "Cpe"} ${sg(q.z.cpe)}`, { size: 13, fill: OUT, weight: 700, anchor, halo: true }));
      if(clad) out.push(text(tx, ty + dy + 13, `net ${sg(q.z.cpe - cpi)}`, { size: 11.5, anchor, halo: true }));
      const wide = len > 74;
      if(!wide && roof.canopy) return;
      const [ix, iy] = at(-1);
      if(wide) out.push(text(ix, iy + 38, q.z.lab, { size: 11, fill: GREY }));
    });

    // Walls
    if(clad && wallPx && c.wallCp){
      const yw = base - wallPx * 0.5;
      [[-1, c.wallCp.ww, "Windward"], [1, c.wallCp.lw, "Leeward"]].forEach(([side, v]) => {
        const x = cx + side * half;
        v > 0 ? out.push(arrow(x + side * 30, yw, x + side * 3, yw, OUT)) : out.push(arrow(x + side * 3, yw, x + side * 30, yw, OUT));
        cpi > 0 ? out.push(arrow(x - side * 22, yw, x - side * 3, yw, IN)) : out.push(arrow(x - side * 3, yw, x - side * 22, yw, IN));
        const o = { anchor: side < 0 ? "end" : "start", halo: true };
        out.push(text(x + side * 34, yw - 1, `Cpe ${sg(v)}`, { ...o, size: 13, fill: OUT, weight: 700 }), text(x + side * 34, yw + 13, `net ${sg(v - cpi)}`, { ...o, size: 11.5 }));
      });
    }
    if(clad){
      const y0 = wallPx ? base - 17 : base - Math.min(24, (zTop - zLow) * s * 0.3);
      out.push(`<rect x="${cx - 44}" y="${n1(y0 - 15)}" width="88" height="21" rx="3" fill="#fff" stroke="${IN}" stroke-width="1.2"/>`, text(cx, y0, `Cpi ${sg(cpi)}`, { size: 13, fill: IN, weight: 700 }));
    }
    const y1 = head - 8;
    out.push(windArrow(10, y1 + 26));
    if(c.skew) out.push(text(10, y1 + 44, `at ${c.theta}°`, { size: 11, fill: GREY, anchor: "start" }));
    out.push(text(cx, base + 18, `${f(across, across < 100 ? 2 : 1)} m`, { size: 11, fill: GREY }));
    return { box: `0 ${n1(y1)} ${W} ${n1(base + 26 - y1)}`, svg: out.join("") };
  }

  /* Plan with the zones, the wind always from the left. Hatched strips are the edges with local coefficients */
  function planSvg(r, c){
    const roof = r.roof, cross = c.view === "cross";
    const lenX = cross ? roof.B : roof.D, lenY = cross ? roof.D : roof.B;
    const s = Math.min(380 / lenX, 200 / lenY), x0 = 300 - lenX * s / 2, y0 = 138 - lenY * s / 2;
    const map = ([u, v]) => { const x = cross ? (c.flip ? roof.B - u : u) : v, y = cross ? v : u; return [x0 + x * s, y0 + y * s]; };
    const pts = poly => poly.map(q => map(q).map(n1).join(",")).join(" ");
    const out = [`<defs>
      <pattern id="wh1" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V6" stroke="${OUT}" stroke-width="1.3" opacity=".5"/></pattern>
      <pattern id="wh2" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><path d="M0 0V6" stroke="${IN}" stroke-width="1.3" opacity=".5"/></pattern>
      <pattern id="wh3" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 2.5H5" stroke="${OUT}" stroke-width="1" opacity=".55"/></pattern>
      <pattern id="wh4" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V6M0 0H6" stroke="${GREY}" stroke-width="1" opacity=".6"/></pattern></defs>`];
    const tint = v => v > 0 ? "#fbe3d8" : `rgba(15,86,105,${n1(Math.min(0.34, 0.04 + Math.abs(v) * 0.24) * 100) / 100})`;
    c.zones.forEach(z => z.plan.forEach(q => out.push(`<polygon points="${pts(q)}" fill="${tint(z.cpe)}" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>`)));
    const hatch = { "1": 1, "2": 2, "3": 3, "4": 4, H1: 1, L1: 1, H2: 3, L2: 3, He: 2, Le: 2 };
    const used = new Set(r.localRows.filter(l => l.cp !== null).map(l => l.id));
    roof.strips.filter(t => used.has(t.id)).forEach(t => t.polys.forEach(q => out.push(`<polygon points="${pts(q)}" fill="url(#wh${hatch[t.id]})"/>`)));
    const seen = new Set();
    c.zones.forEach(z => z.plan.forEach((q, i) => {
      const m = q.map(map), xs = m.map(v => v[0]), ys = m.map(v => v[1]);
      const w = Math.max(...xs) - Math.min(...xs), many = z.plan.length > 2 && c.zones.length > 4;
      if(many && seen.has(z.id)) return;
      seen.add(z.id);
      const cxp = xs.reduce((a, b) => a + b, 0) / xs.length, cyp = ys.reduce((a, b) => a + b, 0) / ys.length;
      const parts = z.lab.split(" "), lab = z.plan.length > 1 && parts.length === z.plan.length ? parts[i] : z.lab;
      if(w < Math.max(46, lab.length * 8.6)){ out.push(`<text transform="translate(${n1(cxp + 4)} ${n1(cyp)}) rotate(-90)" font-size="11.5" font-weight="700" fill="${INK}" text-anchor="middle" paint-order="stroke" stroke="#fff" stroke-width="4">${esc(lab)} ${sg(z.cpe)}</text>`); return; }
      out.push(text(cxp, cyp - 1, lab, { size: 13, weight: 700, halo: true }), text(cxp, cyp + 14, sg(z.cpe), { size: 12.5, fill: OUT, weight: 700, halo: true }));
    }));
    out.push(windArrow(14, 138));
    const right = x0 + lenX * s, bottom = y0 + lenY * s;
    out.push(text((x0 + right) / 2, bottom + 18, `${f(lenX)} m`, { size: 11.5, fill: GREY }), text(right + 8, 142, `${f(lenY)} m`, { size: 11.5, fill: GREY, anchor: "start" }));
    return { box: `0 ${n1(Math.min(y0, 118) - 6)} 560 ${n1(Math.max(bottom, 145) + 26 - Math.min(y0, 118) + 6)}`, svg: out.join("") };
  }

  function renderWindDiagrams(p, r){
    const list = r.roof.cases;
    if(figCase >= list.length) figCase = 0;
    const tabs = $("windFigTabs");
    const labels = list.map(c => c.free ? c.title.replace("Both slopes at the largest", "Largest").replace(" value", "") : `θ = ${c.theta}°`);
    if(tabs.dataset.key !== labels.join("|")){
      tabs.dataset.key = labels.join("|");
      tabs.replaceChildren(...labels.map((t, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = t;
        b.addEventListener("click", () => { figCase = i; renderWindDiagrams(lastWind.p, lastWind.r); });
        return b;
      }));
    }
    [...tabs.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === figCase)));
    const c = list[figCase];
    $("windFigTitle").textContent = c.free ? c.title : `${c.title} (along ${c.axis}, θ = ${c.theta}°)`;
    const cpis = c.free ? [{ value: 0, note: "" }] : c.cpi;
    const wide = c.free || c.zones.flatMap(z => z.lines || (z.line ? [z.line] : [])).length > 4;
    $("windFigs").classList.toggle("one", wide);
    $("windPlanCap").textContent = `Roof plan and zones, ${c.free ? "net" : "external"} coefficients`;
    $("windFigs").innerHTML = cpis.map(i => { const fig = sectionSvg(r, c, i.value); return `<div class="wind-fig-card"><div class="wind-fig-cap"><span>${c.free ? "Net pressure coefficient Cp" : `With ${esc(i.note)}, Cpi = ${sg(i.value)}`}</span></div>
      <svg viewBox="${fig.box}" role="img" aria-label="Section with external${c.free ? "" : " and internal"} pressure coefficients. ${esc(c.zones.map(z => `${z.name} ${sg(z.cpe)}`).join(". "))}">${fig.svg}</svg></div>`; }).join("");
    const plan = planSvg(r, c);
    $("windPlan").setAttribute("viewBox", plan.box);
    $("windPlan").innerHTML = plan.svg;
    $("windPlan").setAttribute("aria-label", `Roof plan with ${c.zones.map(z => `${z.name} ${sg(z.cpe)}`).join(", ")}`);
    const hatched = r.localRows.filter(l => l.place === "Roof" && l.cp !== null && r.roof.strips.some(s => s.id === l.id));
    $("windPlanNote").textContent = `${r.roof.table}. ${hatched.length ? "Hatched strips have the higher local coefficients listed below." : ""}`;
  }

  /* ---------- Report ---------- */
  function renderWindReport(p, r){
    const proj = $("windRepProject");
    proj.textContent = p.projectTitle;
    proj.hidden = !p.projectTitle;
    $("windRepRows").innerHTML = renderWindDocRows(getWindReportData(p, r));
  }

  function renderWindSheet(p, r){
    const roof = r.roof, e = r.extra, t = r.top;
    const coef = d => r.useFig4[d] ? ["Cf from the building shape", `a/b = ${f(r.depth[d] / r.face[d])}, h/b = ${f(p.H / r.face[d])}`, "Fig. 4"] : ["Windward − leeward", `Wall Cpe for wind along ${d}`, roof.type === "curved" && roof.across === d ? "Table 18" : "Table 5"];
    const rows = [
      ["g", "1. Design wind speed"],
      ["Vb", "Basic wind speed", `Site: ${p.location}`, `${f(p.vb, 1)} m/s`, "Cl. 6.2"],
      ["k1", "Risk coefficient", LIFE_LABELS[p.lifeKey], f(r.k1, 3), "Cl. 6.3.1, Table 1"],
      ["k2", `Terrain and height factor at the top of the roof (${f(t.z)} m)`, TERRAIN_LABELS[p.terrainKey], f(t.k2, 3), "Cl. 6.3.2.2, Table 2"],
      ["k3", "Topography factor", "1.00 for upwind slopes up to 3°, up to 1.36 on hills", f(r.k3, 3), "Cl. 6.3.3"],
      ["k4", "Importance factor for the cyclonic region", "1.00 general, 1.15 industrial, 1.30 post-cyclone", f(r.k4), "Cl. 6.3.4"],
      ["Vz", "Design wind speed", `${f(p.vb, 1)} × ${f(r.k1, 3)} × ${f(t.k2, 3)} × ${f(r.k3, 3)} × ${f(r.k4)}`, `${f(t.Vz)} m/s`, "Cl. 6.3", "key"],
      ["g", "2. Design pressure"],
      ["pz", "Wind pressure at the top of the roof", `0.6 × ${f(t.Vz)}² / 1000`, `${f(t.pz, 3)} kN/m²`, "Cl. 7.2"],
      ...(r.hasWalls ? [["pz", `Wind pressure at the eaves (${f(p.H)} m)`, `0.6 × ${f(r.eave.Vz)}² / 1000`, `${f(r.eave.pz, 3)} kN/m²`, "Cl. 7.2"]] : []),
      ["Kd", "Directionality factor", "0.90 for buildings, 1.00 for circular shapes and cyclonic regions", f(p.kd), "Cl. 7.2.1"],
      ["Ka", "Area factor for the member designed", `Tributary area ${f(p.trib, 1)} m²`, f(r.kaPart, 3), "Cl. 7.2.2, Table 4"],
      ["Ka", "Area factor for the building faces, X / Y", p.kaMode === "auto" ? `Faces ${f(r.face.X * (r.hasWalls ? p.H : roof.canopy ? p.H : roof.rise), 1)} and ${f(r.face.Y * (r.hasWalls ? p.H : roof.canopy ? p.H : roof.rise), 1)} m²` : "Chosen", `${f(r.ka.X, 3)} / ${f(r.ka.Y, 3)}`, "Cl. 7.2.2, Table 4"],
      ["Kc", "Combination factor", "0.90 for a frame loaded by roof and walls together", f(p.kc), "Cl. 7.3.3.13"],
      ["pd", "Design pressure on the roof", "Kd · Ka · Kc · pz, not less than 0.70 pz", `${f(r.pdRoof, 3)} kN/m²`, "Cl. 7.2", "key"],
      ...(r.hasWalls ? [["pd", "Design pressure on the walls", "Kd · Ka · Kc · pz at the eaves, not less than 0.70 pz", `${f(r.pdWall, 3)} kN/m²`, "Cl. 7.2", "key"]] : []),
      ["g", "3. Pressure coefficients"],
      ...(r.hasWalls ? [["h/w, l/w", "Building proportions", r.walls.label, `${f(r.walls.hw)}, ${f(r.walls.lw)}`, "Table 5"]] : []),
      ...(roof.canopy ? [["φ", "Blockage under the canopy", "0 is clear, 1 is fully blocked", f(p.blockage), "Cl. 7.3.3.3"]]
        : [["Cpi", "Internal pressure", String(p.opening).startsWith("open") ? "Fig. 3, one side open" : "±0.2 below 5% openings, ±0.5 to 20%, ±0.7 above", ["X", "Y"].map(d => `${d}: ${cpiText(Code.getCpi(p, d))}`).join(", "), "Cl. 7.3.2"]]),
      ["Cpe", `${roof.label}, lowest / highest`, `Read at ${roof.type.startsWith("curved") ? `rise/span ${f(roof.rise / roof.B)}` : `${f(roof.tableAngle, 1)}°`}`, `${sg(Math.min(...roof.cases.flatMap(c => c.zones.map(z => z.cpe))))} / ${sg(Math.max(...roof.cases.flatMap(c => c.zones.map(z => z.cpe))))}`, roof.table],
      ["g", "4. Horizontal force on the building"],
      ...(r.hasWalls ? ["X", "Y"].map(d => [`Cf,${d}`, coef(d)[0], coef(d)[1], f(r.cf[d]), coef(d)[2]]) : []),
      ["ΔF", "Roof slopes and gables, X / Y", "From external pressure; relief is not counted", `${f(e.X.slope)} / ${f(e.Y.slope)} kN`, "Cl. 7.3.1"],
      ["F′", roof.canopy ? "Fascia or friction, the larger, X / Y" : "Frictional drag, X / Y", roof.canopy ? "1.3 × fascia area × pd, or Cf′ × roof area × pd" : "Only where d/h or d/b is above 4", `${f(e.X.other)} / ${f(e.Y.other)} kN`, roof.canopy ? "Cl. 7.3.3.3" : "Cl. 7.4.1"],
      ...(r.reduce < 1 ? [["0.8", "Reduction for a building below 10 m", "Frame and stability loads only, already in the forces", "0.80", "Cl. 6.3 Note"]] : []),
      ["FX", "Total along X, on the W face", "Storeys, roof and friction", `${f(r.totalFx)} kN`, "", "key"],
      ["FY", "Total along Y, on the L face", "Storeys, roof and friction", `${f(r.totalFy)} kN`, "", "key"],
      ["MX / MY", "Moment at the base", "Σ force × height", `${f(r.momentX, 1)} / ${f(r.momentY, 1)} kN·m`, "Statics"]
    ];
    $("windSheet").innerHTML = rows.map(x => x[0] === "g"
      ? `<tr class="grp"><td colspan="4">${esc(x[1])}</td></tr>`
      : `<tr class="${x[5] || ""}"><td><span class="sym" style="color:var(--accent);margin-right:6px">${esc(x[0])}</span>${esc(x[1])}</td><td class="ex">${esc(x[2] || "")}</td><td class="val">${esc(x[3])}</td><td class="cl">${esc(x[4])}</td></tr>`).join("");
  }

  function updateWind(){
    const p = readWindParams();
    showFields(p);
    const bad = ["windVb", "windL", "windW", "windH"].some(id => !(parseFloat($(id).value) > 0));
    if(bad){
      $("windWarn").textContent = "Enter positive basic wind speed and building dimensions.";
      return;
    }
    const r = Code.compute(p), roof = r.roof;
    lastWind = { p, r };
    $("windWarn").textContent = "";
    $("windNotes").replaceChildren(...r.warn.map(t => Object.assign(document.createElement("p"), { className: "note", textContent: t })));

    const set = (id, t) => { $(id).textContent = t; };
    set("windK1Box", f(r.k1, 3));
    set("windK2Box", `${f(r.top.k2, 3)} (at ${f(r.top.z, 1)} m)`);
    set("windVzShow", `${f(r.top.Vz)} m/s`);
    set("windVzSub", `Top of roof, ${f(r.top.z)} m. ${f(p.vb, 1)} × ${f(r.k1)} × ${f(r.top.k2, 3)} × ${f(r.k3)} × ${f(r.k4)}`);
    set("windPdShow", `${f(r.pdRoof, 3)} kN/m²`);
    set("windPdSub", `Roof, ${f(p.trib, 1)} m² tributary area. Kd·Ka·Kc = ${f(p.kd * r.kaPart * p.kc, 3)}, pz = ${f(r.top.pz, 3)}`);
    set("windFxShow", `${f(r.totalFx, 1)} kN (${f(r.momentX, 1)} kN·m)`);
    set("windFyShow", `${f(r.totalFy, 1)} kN (${f(r.momentY, 1)} kN·m)`);

    set("windKShow", `${f(r.k1)} / ${f(r.top.k2, 3)} / ${f(r.k3)} / ${f(r.k4)}`);
    set("windKSub", `Terrain category ${p.terrainKey}, Tables 1 and 2`);
    set("windPzShow", `${f(r.top.pz, 3)} kN/m²`);
    set("windPzSub", r.hasWalls ? `${f(r.eave.pz, 3)} kN/m² at the eaves` : "Cl. 7.2");
    ["X", "Y"].forEach(d => {
      const c = roof.cases.find(k => k.axis === d && k.wall), w = r.hasWalls && { ...r.walls[d], ...(c ? c.wall : {}) };
      set(`windCpe${d}Show`, w ? `${sg(w.ww)} / ${sg(w.lw)}` : "No walls");
      set(`windCpe${d}Sub`, w ? `Side walls ${sg(w.side)}. ${r.useFig4[d] ? `Overall Cf ${f(r.cf[d])}, Fig. 4` : r.walls.label}` : roof.label);
    });
    const cpes = roof.cases.flatMap(c => c.zones.map(z => z.cpe));
    set("windRoofCpeShow", `${sg(Math.min(...cpes))} / ${sg(Math.max(...cpes))}`);
    set("windRoofCpeSub", `${roof.label}, ${roof.table}`);
    set("windCpiShow", roof.canopy ? "Included in Cp" : [...new Set(["X", "Y"].flatMap(d => Code.getCpi(p, d).map(c => sg(c.value))))].join(" / "));
    set("windCpiSub", roof.canopy ? "Tables 8 and 9 give top and underside together" : (String(p.opening).startsWith("open") ? "One side open, Fig. 3" : "Cl. 7.3.2"));
    set("windNetPShow", `${sg(r.maxP, 3)} / ${sg(r.minP, 3)} kN/m²`);
    set("windNetPSub", "(Cpe − Cpi) × pd, away from the edges");
    set("windUpliftShow", `${f(Math.max(0, r.uplift.value), 1)} kN`);
    set("windUpliftSub", r.uplift.theta === null ? r.uplift.title : `θ = ${r.uplift.theta}°, Cpi ${sg(r.uplift.cpi)}, before self weight`);

    renderWindTables(p, r);
    renderWindDiagrams(p, r);
    renderWindReport(p, r);
    renderWindSheet(p, r);
  }

  function fitText(ctx, text, maxWidth){
    if(ctx.measureText(text).width <= maxWidth) return text;
    let t = text;
    while(t.length > 4 && ctx.measureText(t + "...").width > maxWidth) t = t.slice(0, -1);
    return t + "...";
  }

  function buildWindReportCanvas(){
    if(!lastWind) return null;
    const { p, r } = lastWind;
    const rows = getWindReportData(p, r);
    const scale = 2, W = 940, lineH = 24, rowH = 22;
    const net = (nets, cpe, free) => [sg(cpe), free ? "–" : nets.map(x => sg(x.cpi)).join(" / "), each(nets, "cp"), each(nets, "p", 3)];
    const tables = [
      { title: "Storey forces", cols: [190, 58, 58, 76, 90, 142, 119, 119], total: true,
        rows: [["Level", "h (m)", "k2", "Vz (m/s)", "pz (kN/m²)", "pd X / Y (kN/m²)", "FX (kN)", "FY (kN)"],
          ...levelRows(r).map(l => [l.name, l.trib, l.k2, l.Vz, l.pz, `${l.pdX} / ${l.pdY}`, f(l.Fx), f(l.Fy)]), ["Total at base", "–", "–", "–", "–", "–", f(r.totalFx), f(r.totalFy)]] },
      ...(r.hasWalls ? [{ title: "Walls: external and internal pressure", cols: [90, 262, 70, 110, 140, 180],
        rows: [["Wind", "Surface", "Cpe", "Cpi", "Net Cp", "Pressure (kN/m²)"], ...r.wallRows.map(w => [`Along ${w.dir}`, w.name, ...net(w.net, w.cpe)])] }] : []),
      { title: `${r.roof.label}: external and internal pressure`, cols: [90, 262, 70, 110, 140, 180],
        rows: [["Wind", "Zone", r.roof.canopy ? "Cp" : "Cpe", "Cpi", "Net Cp", "Pressure (kN/m²)"], ...roofRows(r).map(x => [x.wind, x.name, ...net(x.net, x.cpe, !x.cpi)])] },
      { title: "Edges: local pressure for cladding and fixings", cols: [380, 80, 130, 60, 92, 110],
        rows: [["Place", "Width (m)", "Local Cpe", "Cpi", "Net Cp", "kN/m²"], ...localLines(r)] }
    ];
    const H = 104 + (p.projectTitle ? 22 : 0) + rows.length * lineH + rows.filter(x => x.spacer).length * 6 + tables.reduce((s, t) => s + 40 + t.rows.length * rowH, 0) + 56;

    const canvas = document.createElement("canvas");
    canvas.width = W * scale;
    canvas.height = H * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    const fontSans = 'Arial, Helvetica, "Segoe UI", sans-serif';
    const put = (t, x, y, font, color = "#0f172a", max = 999) => { ctx.font = `${font} ${fontSans}`; ctx.fillStyle = color; ctx.fillText(fitText(ctx, t, max), x, y); };
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#0f5669";
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, W - 40, H - 40);

    const padL = 44, colEqX = 385, colValX = 405, colNoteX = 680;
    let y = 52;
    ctx.textAlign = "center";
    put("Wind Load Calculation Sheet", W / 2, y, "700 20px");
    y += 24;
    put("IS 875 (Part 3):2015", W / 2, y, "700 16px");
    if(p.projectTitle){ y += 20; put(p.projectTitle, W / 2, y, "600 13.5px", "#0f5669", W - padL * 2); }
    ctx.textAlign = "left";
    y += 26;
    rows.forEach(row => {
      if(row.spacer) y += 6;
      if(row.highlight){ ctx.fillStyle = "#e9f3f5"; ctx.fillRect(padL - 6, y - 15, W - padL * 2 + 12, 22); }
      put(row.lbl, padL, y, `${row.bold ? 700 : 400} 13.5px`, "#111827", colEqX - padL - 8);
      put(row.eq, colEqX, y, "500 13.5px");
      put(row.val, colValX, y, `${row.bold ? 700 : 500} 13px`, "#0f172a", colNoteX - colValX - 10);
      put(row.note, colNoteX, y, "600 12px", "#111827", W - padL - colNoteX);
      y += lineH;
    });
    tables.forEach(t => {
      y += 18;
      put(t.title, padL, y, "700 13.5px");
      y += 10;
      t.rows.forEach((tr, ri) => {
        const strong = ri === 0 || (t.total && ri === t.rows.length - 1);
        let x = padL;
        tr.forEach((cell, ci) => {
          if(strong){ ctx.fillStyle = "#f8fafc"; ctx.fillRect(x, y, t.cols[ci], rowH); }
          ctx.strokeStyle = "#475569";
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, t.cols[ci], rowH);
          put(cell, x + 6, y + 15, `${strong ? 700 : 400} 11px`, "#0f172a", t.cols[ci] - 10);
          x += t.cols[ci];
        });
        y += rowH;
      });
      y += 12;
    });
    put(`Generated by Structural Tools  |  Date: ${new Date().toISOString().slice(0, 10)}`, padL, H - 28, "400 11px", "#64748b");
    return canvas;
  }

  function downloadWindReport(){
    const canvas = buildWindReportCanvas();
    if(!canvas){ showWindToast("Enter valid wind parameters first."); return; }
    canvas.toBlob(blob => {
      if(!blob){ showWindToast("Could not create PNG image."); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Wind_Load_Calculation_Report.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showWindToast("Report image saved (Wind_Load_Calculation_Report.png).");
    }, "image/png");
  }

  function copyWindReportImage(){
    const canvas = buildWindReportCanvas();
    if(!canvas){ showWindToast("Enter valid wind parameters first."); return; }
    if(!navigator.clipboard || typeof ClipboardItem === "undefined"){
      showWindToast("Clipboard image copy not supported; use Save Report Image (PNG).");
      return;
    }
    canvas.toBlob(async blob => {
      if(!blob){ showWindToast("Could not create PNG image."); return; }
      try{
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        showWindToast("Wind report image copied to clipboard.");
      }catch{
        showWindToast("Image copy blocked; use Save Report Image (PNG).");
      }
    }, "image/png");
  }

  function copyWindText(){
    if(!lastWind) return;
    const { p, r } = lastWind;
    const net = (nets, cpe, free) => `Cpe ${sg(cpe)}${free ? "" : `, Cpi ${nets.map(x => sg(x.cpi)).join(" / ")}`}, net ${each(nets, "cp")}, p = ${each(nets, "p", 3)} kN/m²`;
    const lines = [
      "Structural Tools: Wind Load Calculation Sheet (IS 875 Part 3:2015)",
      ...(p.projectTitle ? [`Project: ${p.projectTitle}`] : []),
      ...getWindReportData(p, r).slice(1).map(x => `${x.lbl}: ${x.val} (${x.note})`),
      "", "Storey forces:",
      ...levelRows(r).map(l => `  ${l.name}: k2 ${l.k2}, Vz ${l.Vz} m/s, pz ${l.pz}, pd ${l.pdX} / ${l.pdY} kN/m², FX ${f(l.Fx)} kN, FY ${f(l.Fy)} kN`),
      ...(r.hasWalls ? ["", "Walls:", ...r.wallRows.map(w => `  Wind along ${w.dir}, ${w.name}: ${net(w.net, w.cpe)}`)] : []),
      "", `${r.roof.label}:`,
      ...roofRows(r).map(x => `  ${x.wind}, ${x.name}: ${net(x.net, x.cpe, !x.cpi)}`),
      "", "Edges (local pressure):",
      ...localLines(r).map(l => `  ${l[0]}, ${l[1]} m wide: Cpe ${l[2]}, net ${l[4]}, p = ${l[5]} kN/m²`)
    ].join("\n");
    const failed = () => showWindToast("Copy blocked. Select the report and copy manually.");
    try{ navigator.clipboard.writeText(lines).then(() => showWindToast("Summary text copied."), failed); }catch{ failed(); }
  }

  function getState(){
    return Object.fromEntries(Object.keys(DEFAULTS).map(id => [id, $(id).value]));
  }

  function setState(st){
    if(!st || typeof st !== "object") return;
    const next = { ...st };
    // Projects saved before the roof type could be chosen only had a slope
    if(next.windRoofType === undefined && next.windRoofSlope !== undefined) next.windRoofType = +next.windRoofSlope > 0 ? "gable" : "flat";
    Object.keys(DEFAULTS).forEach(id => { if(next[id] !== undefined && next[id] !== null) $(id).value = String(next[id]); });
    figCase = 0;
    updateWind();
  }

  function resetState(){ setState(DEFAULTS); }

  function initWind(){
    if(!$("page-wind")) return;
    Object.keys(DEFAULTS).forEach(id => {
      $(id).addEventListener("input", updateWind);
      $(id).addEventListener("change", updateWind);
    });
    // A new roof type starts at an angle that its code table covers
    $("windRoofType").addEventListener("change", () => {
      const lim = Code.ANGLES[$("windRoofType").value], v = +$("windRoofSlope").value;
      if(lim && (v < Math.max(1, lim[0]) || v > lim[1])) $("windRoofSlope").value = "15";
      figCase = 0;
      updateWind();
    });
    $("windSaveReportImg").addEventListener("click", downloadWindReport);
    $("windCopyReportImg").addEventListener("click", copyWindReportImage);
    $("windCopyText").addEventListener("click", copyWindText);
    updateWind();
  }

  window.WindCalc = { getState, setState, resetState };

  initWind();
})();
