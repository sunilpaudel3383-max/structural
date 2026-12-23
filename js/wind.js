(function(){
  const $ = id => document.getElementById(id);
  const f = (x, n=2) => Number(x).toFixed(n);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  let lastWind = null;

  // IS 875 (Part 3):2015 Table 1 — Risk Coefficient k1 (from attached Table 1)
  const VB_GRID = [33, 39, 44, 47, 50, 55];
  const K1_TABLE = {
    "50":  [1.00, 1.00, 1.00, 1.00, 1.00, 1.00],
    "100": [1.05, 1.06, 1.07, 1.07, 1.08, 1.08],
    "25":  [0.94, 0.92, 0.91, 0.90, 0.90, 0.89],
    "5":   [0.82, 0.76, 0.73, 0.71, 0.70, 0.67]
  };
  const LIFE_LABELS = {
    "50":  "All general buildings & structures (50 yrs)",
    "100": "Important buildings: hospitals, towers, power plants (100 yrs)",
    "25":  "Structures presenting low degree of hazard (25 yrs)",
    "5":   "Temporary sheds / construction structures (5 yrs)"
  };

  // IS 875 (Part 3):2015 Table 2 — Terrain & Height Multiplier k2 (from attached Table 2)
  const Z_GRID = [10, 15, 20, 30, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500];
  const K2_TABLE = {
    "1": [1.05, 1.09, 1.12, 1.15, 1.20, 1.26, 1.30, 1.32, 1.34, 1.35, 1.35, 1.35, 1.35, 1.35],
    "2": [1.00, 1.05, 1.07, 1.12, 1.17, 1.24, 1.28, 1.30, 1.32, 1.34, 1.35, 1.35, 1.35, 1.35],
    "3": [0.91, 0.97, 1.01, 1.06, 1.12, 1.20, 1.24, 1.27, 1.29, 1.31, 1.32, 1.34, 1.35, 1.35],
    "4": [0.80, 0.80, 0.80, 0.97, 1.10, 1.20, 1.24, 1.27, 1.28, 1.30, 1.31, 1.32, 1.33, 1.34]
  };
  const TERRAIN_LABELS = {
    "1": "Category 1: Exposed open terrain (obstructions < 1.5 m)",
    "2": "Category 2: Open terrain with well-scattered obstructions (1.5–10 m)",
    "3": "Category 3: Closely spaced obstructions up to 10 m (towns/industrial)",
    "4": "Category 4: Numerous large high closely spaced obstructions (> 25 m)"
  };

  // IS 875 (Part 3):2015 Table 6 — Pitched Roof Cpe (Windward [min, max], Leeward)
  const ROOF_SLOPES = [0, 5, 10, 20, 30, 45, 60];
  const ROOF_CPE = {
    low: { // h/w <= 0.5
      wwMin: [-0.8, -0.9, -1.2, -0.4,  0.0,  0.3,  0.7],
      wwMax: [-0.4, -0.4, -0.4,  0.0,  0.2,  0.3,  0.7],
      lw:    [-0.4, -0.4, -0.4, -0.4, -0.4, -0.5, -0.6]
    },
    mid: { // 0.5 < h/w <= 1.5
      wwMin: [-0.8, -0.9, -1.1, -0.7, -0.2,  0.2,  0.6],
      wwMax: [-0.6, -0.6, -0.6,  0.0,  0.2,  0.2,  0.6],
      lw:    [-0.6, -0.6, -0.6, -0.5, -0.5, -0.5, -0.5]
    },
    high: { // 1.5 < h/w < 6
      wwMin: [-0.7, -0.8, -1.0, -0.8, -0.5,  0.0,  0.5],
      wwMax: [-0.6, -0.6, -0.6, -0.6,  0.1,  0.2,  0.5],
      lw:    [-0.6, -0.6, -0.6, -0.6, -0.5, -0.5, -0.5]
    }
  };

  function interp1D(xs, ys, x){
    if(x <= xs[0]) return ys[0];
    if(x >= xs[xs.length - 1]) return ys[ys.length - 1];
    for(let i = 0; i < xs.length - 1; i++){
      if(x >= xs[i] && x <= xs[i + 1]){
        const t = (x - xs[i]) / (xs[i + 1] - xs[i]);
        return ys[i] + t * (ys[i + 1] - ys[i]);
      }
    }
    return ys[ys.length - 1];
  }

  function getK1(lifeKey, vb){
    const arr = K1_TABLE[lifeKey] || K1_TABLE["50"];
    return interp1D(VB_GRID, arr, vb);
  }

  function getK2(terrainKey, z){
    const arr = K2_TABLE[terrainKey] || K2_TABLE["2"];
    return interp1D(Z_GRID, arr, Math.max(0, z));
  }

  function getKa(area){
    if(area <= 10) return 1.00;
    if(area <= 25) return 1.00 - ((area - 10) / 15) * 0.10;
    if(area <= 100) return 0.90 - ((area - 25) / 75) * 0.10;
    return 0.80;
  }

  // IS 875 (Part 3):2015 Table 5 — Rectangular Clad Building Walls
  function getWallCpe(H, L, W){
    const wSmall = Math.max(0.1, Math.min(L, W));
    const lLarge = Math.max(L, W);
    const hOverW = H / wSmall;
    const lOverW = lLarge / wSmall;

    const longRatio = lOverW > 1.5;
    let bandLabel = "";
    let theta0, theta90; // theta0 = wind perp to lLarge, theta90 = wind perp to wSmall

    if(hOverW <= 0.5){
      bandLabel = "h/w ≤ 1/2";
      if(!longRatio){
        theta0  = { ww: 0.7, lw: -0.20, side: -0.5 };
        theta90 = { ww: 0.7, lw: -0.20, side: -0.5 };
      } else {
        theta0  = { ww: 0.7, lw: -0.25, side: -0.6 };
        theta90 = { ww: 0.7, lw: -0.10, side: -0.5 };
      }
    } else if(hOverW <= 1.5){
      bandLabel = "1/2 < h/w ≤ 3/2";
      if(!longRatio){
        theta0  = { ww: 0.7, lw: -0.25, side: -0.6 };
        theta90 = { ww: 0.7, lw: -0.25, side: -0.6 };
      } else {
        theta0  = { ww: 0.7, lw: -0.30, side: -0.7 };
        theta90 = { ww: 0.7, lw: -0.10, side: -0.5 };
      }
    } else {
      bandLabel = hOverW < 6 ? "3/2 < h/w < 6" : "h/w ≥ 6 (Fig. 4 Cf applicable)";
      if(!longRatio){
        theta0  = { ww: 0.8, lw: -0.25, side: -0.8 };
        theta90 = { ww: 0.8, lw: -0.25, side: -0.8 };
      } else {
        theta0  = { ww: 0.7, lw: -0.40, side: -0.7 };
        theta90 = { ww: 0.8, lw: -0.10, side: -0.8 };
      }
    }

    // Wind along X acts perpendicular to Width W (travel depth L); Wind along Y acts perpendicular to L (travel depth W)
    const dirX = L >= W ? theta90 : theta0;
    const dirY = L >= W ? theta0  : theta90;

    // Cl. 7.4.2 Fig. 4 drag coefficient approximation when h/w >= 6 or l/w >= 4
    const useCfOverall = hOverW >= 6 || lOverW >= 4;
    const cfX = useCfOverall ? Math.min(1.45, Math.max(1.05, 1.15 + 0.04 * Math.min(6, hOverW - 2))) : (dirX.ww - dirX.lw);
    const cfY = useCfOverall ? Math.min(1.45, Math.max(1.05, 1.15 + 0.04 * Math.min(6, hOverW - 2))) : (dirY.ww - dirY.lw);

    return {
      hOverW, lOverW, bandLabel, useCfOverall,
      dirX, dirY, cfX, cfY
    };
  }

  function getRoofCpe(hOverW, slopeDeg){
    const band = hOverW <= 0.5 ? ROOF_CPE.low : (hOverW <= 1.5 ? ROOF_CPE.mid : ROOF_CPE.high);
    const a = Math.max(0, Math.min(60, slopeDeg));
    const paraEG = hOverW <= 1.5 ? -0.8 : -0.7;
    const paraFH = (hOverW <= 0.5 && a < 5) ? -0.4 : -0.6;
    return {
      wwMin: interp1D(ROOF_SLOPES, band.wwMin, a),
      wwMax: interp1D(ROOF_SLOPES, band.wwMax, a),
      lw:    interp1D(ROOF_SLOPES, band.lw, a),
      paraEG,
      paraFH
    };
  }

  function showWindToast(msg){
    const el = $("windToast");
    if(!el) return;
    el.textContent = msg;
    clearTimeout(showWindToast._t);
    showWindToast._t = setTimeout(() => { el.textContent = ""; }, 3000);
  }

  function readWindParams(){
    return {
      projectTitle: ($("windProjectTitle")?.value || "").trim(),
      location: ($("windLocation")?.value || "Nepal").trim() || "Nepal",
      vb: Math.max(10, +($("windVb")?.value || 47)),
      lifeKey: $("windLife")?.value || "50",
      terrainKey: $("windTerrain")?.value || "2",
      k3: Math.max(1.0, Math.min(2.0, +($("windK3")?.value || 1.0))),
      k4: Math.max(1.0, +($("windK4")?.value || 1.0)),
      L: Math.max(1, +($("windL")?.value || 20)),
      W: Math.max(1, +($("windW")?.value || 15)),
      H: Math.max(1, +($("windH")?.value || 15)),
      storyH: Math.max(1.5, +($("windStoryH")?.value || 3.0)),
      roofSlope: Math.max(0, Math.min(60, +($("windRoofSlope")?.value || 0))),
      cpiAbs: Math.max(0, Math.min(0.7, +($("windPermeability")?.value || 0.2))),
      kd: Math.max(0.8, Math.min(1.0, +($("windKd")?.value || 0.9))),
      kc: Math.max(0.8, Math.min(1.0, +($("windKc")?.value || 1.0))),
      kaMode: $("windKaMode")?.value || "auto"
    };
  }

  function computeWind(p){
    const k1 = getK1(p.lifeKey, p.vb);
    const k2Top = getK2(p.terrainKey, p.H);
    const k3 = p.k3;
    const k4 = p.k4;

    const areaX = p.W * p.H;
    const areaY = p.L * p.H;
    const kaX = p.kaMode === "auto" ? getKa(areaX) : +p.kaMode;
    const kaY = p.kaMode === "auto" ? getKa(areaY) : +p.kaMode;
    const kaRep = Math.max(kaX, kaY);

    const wall = getWallCpe(p.H, p.L, p.W);
    const roof = getRoofCpe(wall.hOverW, p.roofSlope);

    // Build elevation levels from 0 to H
    const heights = [0];
    let z = p.storyH;
    while(z < p.H - 0.05){
      heights.push(Number(z.toFixed(3)));
      z += p.storyH;
    }
    heights.push(p.H);

    const levels = heights.map((elev, idx) => {
      const zLow = idx === 0 ? 0 : (heights[idx - 1] + elev) / 2;
      const zHigh = idx === heights.length - 1 ? p.H : (elev + heights[idx + 1]) / 2;
      const hTrib = Math.max(0, zHigh - zLow);

      const k2 = getK2(p.terrainKey, elev);
      const Vz = p.vb * k1 * k2 * k3 * k4;
      const pz = (0.6 * Vz * Vz) / 1000; // kN/m^2

      const pdRawX = p.kd * kaX * p.kc * pz;
      const pdRawY = p.kd * kaY * p.kc * pz;
      const pdX = Math.max(0.7 * pz, pdRawX);
      const pdY = Math.max(0.7 * pz, pdRawY);

      const Fx = pdX * wall.cfX * p.W * hTrib;
      const Fy = pdY * wall.cfY * p.L * hTrib;

      return {
        name: idx === 0 ? "Base (0.0 m)" : (idx === heights.length - 1 ? `Roof (${f(elev, 2)} m)` : `Floor ${idx} (${f(elev, 2)} m)`),
        elev,
        hTrib,
        k2,
        Vz,
        pz,
        pdX,
        pdY,
        Fx,
        Fy
      };
    });

    const topLvl = levels[levels.length - 1];
    const totalFx = levels.reduce((s, r) => s + r.Fx, 0);
    const totalFy = levels.reduce((s, r) => s + r.Fy, 0);
    const momentX = levels.reduce((s, r) => s + r.Fx * r.elev, 0);
    const momentY = levels.reduce((s, r) => s + r.Fy * r.elev, 0);

    // Wall & Roof Net Pressure Table rows at roof level design pressure
    const pdPanel = Math.max(topLvl.pdX, topLvl.pdY);
    const cpiPos = +p.cpiAbs;
    const cpiNeg = -p.cpiAbs;

    const makeSurfaceRow = (name, cpePos, cpeNeg, ref) => {
      // Governing positive (inward) = cpePos - cpiNeg; Governing negative (suction) = cpeNeg - cpiPos
      const cpMaxInward = cpePos - cpiNeg;
      const cpMaxSuction = cpeNeg - cpiPos;
      const pMaxInward = cpMaxInward * pdPanel;
      const pMaxSuction = cpMaxSuction * pdPanel;
      return { name, cpePos, cpeNeg, cpMaxInward, cpMaxSuction, pMaxInward, pMaxSuction, ref };
    };

    const pressures = [
      makeSurfaceRow(`Windward Wall (X-Wind, on W=${f(p.W,1)} m)`, wall.dirX.ww, wall.dirX.ww, "Table 5"),
      makeSurfaceRow(`Leeward Wall (X-Wind, on W=${f(p.W,1)} m)`, wall.dirX.lw, wall.dirX.lw, "Table 5"),
      makeSurfaceRow(`Windward Wall (Y-Wind, on L=${f(p.L,1)} m)`, wall.dirY.ww, wall.dirY.ww, "Table 5"),
      makeSurfaceRow(`Leeward Wall (Y-Wind, on L=${f(p.L,1)} m)`, wall.dirY.lw, wall.dirY.lw, "Table 5"),
      makeSurfaceRow("Side Walls (X-Wind / Y-Wind)", Math.min(wall.dirX.side, wall.dirY.side), Math.min(wall.dirX.side, wall.dirY.side), "Table 5"),
      makeSurfaceRow(`Windward Roof Slope (α=${f(p.roofSlope,0)}°)`, roof.wwMax, roof.wwMin, "Table 6"),
      makeSurfaceRow(`Leeward Roof Slope (α=${f(p.roofSlope,0)}°)`, roof.lw, roof.lw, "Table 6")
    ];

    const maxPositiveP = Math.max(...pressures.map(x => x.pMaxInward));
    const maxSuctionP = Math.min(...pressures.map(x => x.pMaxSuction));

    // IS 875 Part 3 Table 6 Key Plan edge width y = min(h, 0.15*w) & Roof Load Cases RX+, RX-, RY+, RY-
    const wPlan = Math.min(p.L, p.W);
    const lPlan = Math.max(p.L, p.W);
    const yZone = Math.min(p.H, 0.15 * wPlan);

    const makeRoofCase = (caseId, dirLabel, sideLabel, cpeVal, cpiSigned, pdVal) => {
      const netCp = cpeVal - cpiSigned;
      const pKn = netCp * pdVal;
      const pNm2 = pKn * 1000;
      return { caseId, dirLabel, sideLabel, cpeVal, cpiSigned, netCp, pKn, pNm2, pdVal };
    };

    const pdNormal = topLvl.pdX;
    const pdParallel = topLvl.pdY;
    const roofCases = [
      makeRoofCase("RX+", "θ = 0° (Normal to Ridge)", "Windward (EF)", roof.wwMin, -p.cpiAbs, pdNormal),
      makeRoofCase("RX−", "θ = 0° (Normal to Ridge)", "Windward (EF)", roof.wwMin, +p.cpiAbs, pdNormal),
      makeRoofCase("RX+", "θ = 0° (Normal to Ridge)", "Leeward (GH)", roof.lw, -p.cpiAbs, pdNormal),
      makeRoofCase("RX−", "θ = 0° (Normal to Ridge)", "Leeward (GH)", roof.lw, +p.cpiAbs, pdNormal),
      makeRoofCase("RY+", "θ = 90° (Parallel to Ridge)", "Windward Half (E, G)", roof.paraEG, -p.cpiAbs, pdParallel),
      makeRoofCase("RY−", "θ = 90° (Parallel to Ridge)", "Windward Half (E, G)", roof.paraEG, +p.cpiAbs, pdParallel),
      makeRoofCase("RY+", "θ = 90° (Parallel to Ridge)", "Leeward Half (F, H)", roof.paraFH, -p.cpiAbs, pdParallel),
      makeRoofCase("RY−", "θ = 90° (Parallel to Ridge)", "Leeward Half (F, H)", roof.paraFH, +p.cpiAbs, pdParallel)
    ];

    return {
      k1, k2Top, k3, k4,
      areaX, areaY, kaX, kaY, kaRep,
      wall, roof, levels, topLvl,
      totalFx, totalFy, momentX, momentY,
      pdPanel, cpiPos, cpiNeg, pressures,
      maxPositiveP, maxSuctionP,
      wPlan, lPlan, yZone, roofCases
    };
  }

  function getWindReportData(p, r){
    const pdMinFloor = 0.70 * r.topLvl.pz;
    const rows = [
      { lbl: "Design Code Standard", eq: "", val: "IS 875 (Part 3):2015", note: "Wind Loads on Buildings & Structures", bold: true, under: true },
      { lbl: "Location & Building Dimensions", eq: "=", val: `${p.location} · ${f(p.L,2)} × ${f(p.W,2)} × ${f(p.H,2)} m`, note: `Slope ${f(p.roofSlope,0)}° · Storey ${f(p.storyH,2)} m`, spacer: true },
      { lbl: "Basic Wind Speed (Vb)", eq: "=", val: `${f(p.vb,1)} m/s`, note: `${p.location} (Cl. 6.2)` },
      { lbl: "Risk Coefficient (k1)", eq: "=", val: f(r.k1, 3), note: `Cl. 6.3.1, Table 1 (${p.lifeKey} yrs)` },
      { lbl: `Terrain & Height Factor (k2 at H=${f(p.H,1)} m)`, eq: "=", val: f(r.k2Top, 3), note: `Cl. 6.3.2.2, Table 2 (Cat. ${p.terrainKey})` },
      { lbl: "Topography Factor (k3)", eq: "=", val: f(r.k3, 3), note: "Cl. 6.3.3" },
      { lbl: "Cyclonic Region Importance Factor (k4)", eq: "=", val: f(r.k4, 2), note: "Cl. 6.3.4" },
      { lbl: "Design Wind Speed at Roof (Vz = Vb·k1·k2·k3·k4)", eq: "=", val: `${f(r.topLvl.Vz, 2)} m/s`, note: "Cl. 6.3", bold: true, highlight: true },
      { lbl: "Wind Pressure at Roof (pz = 0.6·Vz²)", eq: "=", val: `${f(r.topLvl.pz, 3)} kN/m²`, note: `${f(r.topLvl.pz * 1000, 1)} N/m² (Cl. 7.2)`, bold: true },
      { lbl: "Pressure Factors (Kd · Ka · Kc)", eq: "=", val: `${f(p.kd,2)} · ${f(r.kaRep,2)} · ${f(p.kc,2)}`, note: `Min pd ≥ 0.70·pz = ${f(pdMinFloor,3)} kN/m²`, spacer: true },
      { lbl: "Design Wind Pressure at Roof (pd,X / pd,Y)", eq: "=", val: `${f(r.topLvl.pdX, 3)} / ${f(r.topLvl.pdY, 3)} kN/m²`, note: "Cl. 7.2 (≥ 0.70·pz)", bold: true, highlight: true },
      { lbl: "Wall Cpe (Windward / Leeward · X-Dir)", eq: "=", val: `+${f(r.wall.dirX.ww,2)} / ${f(r.wall.dirX.lw,2)} (Net ${f(r.wall.cfX,2)})`, note: `Table 5 (${r.wall.bandLabel})` },
      { lbl: "Wall Cpe (Windward / Leeward · Y-Dir)", eq: "=", val: `+${f(r.wall.dirY.ww,2)} / ${f(r.wall.dirY.lw,2)} (Net ${f(r.wall.cfY,2)})`, note: `Internal Cpi = ±${f(p.cpiAbs,2)}` },
      { lbl: "Total Base Wind Force (FX / FY)", eq: "=", val: `${f(r.totalFx, 2)} / ${f(r.totalFy, 2)} kN`, note: "Sum of height-wise forces", bold: true, spacer: true },
      { lbl: "Base Overturning Moment (MX / MY)", eq: "=", val: `${f(r.momentX, 1)} / ${f(r.momentY, 1)} kN·m`, note: "About building base", bold: true }
    ];
    return rows;
  }

  function renderWindDocRows(rows){
    return rows.map(row => {
      const cls = ["doc-row", row.bold?"bold":"", row.under?"under":"", row.highlight?"highlight":"", row.spacer?"spacer":""].filter(Boolean).join(" ");
      return `<div class="${cls}"><span class="doc-lbl">${esc(row.lbl)}</span><span class="doc-eq">${esc(row.eq)}</span><span class="doc-val">${esc(row.val)}</span><span class="doc-note">${esc(row.note)}</span></div>`;
    }).join("");
  }

  function renderWindTables(p, r){
    const lvlBody = $("windLevelBody");
    if(lvlBody){
      lvlBody.innerHTML = r.levels.map(lv => `
        <tr>
          <td>${esc(lv.name)}</td>
          <td class="num">${f(lv.hTrib, 2)}</td>
          <td class="num">${f(lv.k2, 3)}</td>
          <td class="num">${f(lv.Vz, 2)}</td>
          <td class="num">${f(lv.pz, 3)}</td>
          <td class="num">${f(lv.pdX, 3)}</td>
          <td class="num">${f(lv.pdY, 3)}</td>
          <td class="num"><b>${f(lv.Fx, 2)}</b></td>
          <td class="num"><b>${f(lv.Fy, 2)}</b></td>
        </tr>
      `).join("") + `
        <tr class="key">
          <td><b>Total at Base</b></td>
          <td class="num"><b>${f(p.H, 2)}</b></td>
          <td class="num">–</td>
          <td class="num">–</td>
          <td class="num">–</td>
          <td class="num">–</td>
          <td class="num">–</td>
          <td class="num"><b>${f(r.totalFx, 2)} kN</b></td>
          <td class="num"><b>${f(r.totalFy, 2)} kN</b></td>
        </tr>`;
    }

    const prsBody = $("windPressureBody");
    if(prsBody){
      prsBody.innerHTML = r.pressures.map(pr => `
        <tr>
          <td>${esc(pr.name)}</td>
          <td class="num">${pr.cpePos >= 0 ? "+" : ""}${f(pr.cpePos, 2)} / ${pr.cpeNeg >= 0 ? "+" : ""}${f(pr.cpeNeg, 2)}</td>
          <td class="num">±${f(p.cpiAbs, 2)}</td>
          <td class="num">${pr.cpMaxInward >= 0 ? "+" : ""}${f(pr.cpMaxInward, 2)}</td>
          <td class="num">${pr.cpMaxSuction >= 0 ? "+" : ""}${f(pr.cpMaxSuction, 2)}</td>
          <td class="num"><b>${pr.pMaxInward >= 0 ? "+" : ""}${f(pr.pMaxInward, 3)}</b></td>
          <td class="num"><b>${pr.pMaxSuction >= 0 ? "+" : ""}${f(pr.pMaxSuction, 3)}</b></td>
        </tr>
      `).join("");
    }
    const roofBody = $("windRoofCaseBody");
    if(roofBody){
      roofBody.innerHTML = r.roofCases.map(rc => `
        <tr>
          <td><b>${esc(rc.caseId)}</b> · ${esc(rc.dirLabel)}</td>
          <td>${esc(rc.sideLabel)}</td>
          <td class="num">${rc.cpeVal >= 0 ? "+" : ""}${f(rc.cpeVal, 3)}</td>
          <td class="num">${rc.cpiSigned >= 0 ? "+" : ""}${f(rc.cpiSigned, 2)}</td>
          <td class="num">${rc.netCp >= 0 ? "+" : ""}${f(rc.netCp, 3)}</td>
          <td class="num"><b>${rc.pNm2 >= 0 ? "+" : ""}${f(rc.pNm2, 2)}</b></td>
          <td class="num">${rc.pKn >= 0 ? "+" : ""}${f(rc.pKn, 3)}</td>
        </tr>
      `).join("");
    }
  }

  function renderWindDiagrams(p, r){
    const svg0 = $("windDiagTheta0");
    const svg90 = $("windDiagTheta90");
    if(!svg0 || !svg90) return;

    const sFmt = v => `${v >= 0 ? "+" : ""}${f(v, 2)}`;
    const yStr = f(r.yZone, 2);

    if($("windFigMeta0")){
      $("windFigMeta0").textContent = `h/w=${f(r.wall.hOverW,2)}, α=${f(p.roofSlope,0)}°, y=${yStr} m`;
    }
    if($("windFigMeta90")){
      $("windFigMeta90").textContent = `h/w=${f(r.wall.hOverW,2)}, Cpi=±${f(p.cpiAbs,2)}, y=${yStr} m`;
    }

    const rc = r.roofCases;
    const rxPosWW = rc[0], rxNegWW = rc[1], rxPosLW = rc[2], rxNegLW = rc[3];
    const ryPosEG = rc[4], ryNegEG = rc[5], ryPosFH = rc[6], ryNegFH = rc[7];

    // Slope geometry for elevation view
    const slopeRise = Math.min(58, Math.max(0, Math.tan((Math.min(45, p.roofSlope) * Math.PI) / 180) * 105));
    const eaveY = 170;
    const baseY = 218;
    const xL = 175, xM = 280, xR = 385;
    const apexY = eaveY - slopeRise;

    const arrowSvg = (x1, y1, x2, y2, color) => {
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const ax1 = x2 - 7 * Math.cos(ang - 0.45);
      const ay1 = y2 - 7 * Math.sin(ang - 0.45);
      const ax2 = x2 - 7 * Math.cos(ang + 0.45);
      const ay2 = y2 - 7 * Math.sin(ang + 0.45);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1.8"/>`
        + `<polygon points="${x2},${y2} ${ax1},${ay1} ${ax2},${ay2}" fill="${color}"/>`;
    };

    // Normal pressure arrows on roof slope (inward if p > 0, outward suction if p <= 0)
    const slopeArrows = (ax, ay, bx, by, isPositive, color) => {
      const dx = bx - ax, dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      // Outward unit normal pointing UP from roof (since drawing goes left->right)
      const nx = dy / len;
      const ny = -dx / len;
      return [0.3, 0.7].map(t => {
        const px = ax + t * dx;
        const py = ay + t * dy;
        const ox = px + nx * 24;
        const oy = py + ny * 24;
        return isPositive ? arrowSvg(ox, oy, px + nx * 3, py + ny * 3, color) : arrowSvg(px + nx * 3, py + ny * 3, ox, oy, color);
      }).join("");
    };

    svg0.innerHTML = `
      <defs>
        <pattern id="hatchY0" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="#0f5669" stroke-width="1.4" opacity="0.45"/>
        </pattern>
      </defs>
      <!-- Ground & Building Elevation -->
      <text x="14" y="18" font-size="11.5" font-weight="700" fill="#0f172a">Elevation — Wind Normal to Ridge (θ = 0°)</text>
      <line x1="120" y1="${baseY}" x2="440" y2="${baseY}" stroke="#475569" stroke-width="1.4"/>
      <polygon points="${xL},${baseY} ${xL},${eaveY} ${xM},${apexY} ${xR},${eaveY} ${xR},${baseY}" fill="#f8fafc" stroke="#0f172a" stroke-width="1.8"/>
      <line x1="${xL}" y1="${eaveY}" x2="${xR}" y2="${eaveY}" stroke="#94a3b8" stroke-dasharray="4 3" stroke-width="1"/>
      <line x1="${xM}" y1="${apexY}" x2="${xM}" y2="${eaveY}" stroke="#94a3b8" stroke-dasharray="3 3" stroke-width="1"/>

      <!-- Wind Arrows -->
      ${arrowSvg(36, 152, 110, 152, "#0f5669")}
      ${arrowSvg(36, 184, 110, 184, "#0f5669")}
      <text x="36" y="140" font-size="11" font-weight="700" fill="#0f5669">WIND θ = 0°</text>

      <!-- Wall Pressures -->
      <text x="122" y="198" font-size="10.5" font-weight="600" fill="#0f5669">WW (+${f(r.wall.dirX.ww,2)})</text>
      <text x="392" y="198" font-size="10.5" font-weight="600" fill="#c2410c">LW (${f(r.wall.dirX.lw,2)})</text>

      <!-- Roof Slope Arrows -->
      ${slopeArrows(xL, eaveY, xM, apexY, rxNegWW.netCp > 0, "#0f5669")}
      ${slopeArrows(xM, apexY, xR, eaveY, rxNegLW.netCp > 0, "#c2410c")}

      <!-- Callout Boxes for RX+ & RX- -->
      <rect x="14" y="34" width="246" height="68" rx="5" fill="#e9f3f5" stroke="#0f5669" stroke-width="1.2"/>
      <text x="22" y="50" font-size="11" font-weight="700" fill="#0f4452">WINDWARD SIDE (EF) · Cpe = ${f(r.roof.wwMin, 3)}</text>
      <text x="22" y="68" font-size="11" font-weight="600" fill="#0f172a">RX+: ${sFmt(rxPosWW.pNm2)} N/m² (${sFmt(rxPosWW.pKn)} kN/m²)</text>
      <text x="22" y="86" font-size="11" font-weight="600" fill="#0f172a">RX−: ${sFmt(rxNegWW.pNm2)} N/m² (${sFmt(rxNegWW.pKn)} kN/m²)</text>

      <rect x="296" y="34" width="250" height="68" rx="5" fill="#fff7ed" stroke="#c2410c" stroke-width="1.2"/>
      <text x="304" y="50" font-size="11" font-weight="700" fill="#9a3412">LEEWARD SIDE (GH) · Cpe = ${f(r.roof.lw, 3)}</text>
      <text x="304" y="68" font-size="11" font-weight="600" fill="#0f172a">RX+: ${sFmt(rxPosLW.pNm2)} N/m² (${sFmt(rxPosLW.pKn)} kN/m²)</text>
      <text x="304" y="86" font-size="11" font-weight="600" fill="#0f172a">RX−: ${sFmt(rxNegLW.pNm2)} N/m² (${sFmt(rxNegLW.pKn)} kN/m²)</text>

      <!-- Bottom Key Plan -->
      <line x1="14" y1="236" x2="546" y2="236" stroke="#cbd5e1" stroke-width="1"/>
      <text x="14" y="254" font-size="11.5" font-weight="700" fill="#0f172a">Key Plan (Table 6) — Edge Width y = min(h, 0.15w) = ${yStr} m</text>
      <rect x="170" y="268" width="240" height="106" fill="#ffffff" stroke="#0f172a" stroke-width="1.6"/>
      <!-- Ridge line -->
      <line x1="290" y1="268" x2="290" y2="374" stroke="#0f172a" stroke-width="1.4"/>
      <!-- Shaded edge zone y along left (windward) & top (gable edge) -->
      <rect x="170" y="268" width="24" height="106" fill="url(#hatchY0)"/>
      <rect x="170" y="268" width="240" height="20" fill="url(#hatchY0)"/>
      <line x1="170" y1="308" x2="410" y2="308" stroke="#475569" stroke-dasharray="4 3" stroke-width="1"/>
      <text x="230" y="294" font-size="12" font-weight="700" fill="#0f5669">E</text>
      <text x="230" y="346" font-size="12" font-weight="700" fill="#0f5669">F</text>
      <text x="346" y="294" font-size="12" font-weight="700" fill="#c2410c">G</text>
      <text x="346" y="346" font-size="12" font-weight="700" fill="#c2410c">H</text>
      ${arrowSvg(95, 321, 162, 321, "#0f5669")}
      <text x="95" y="311" font-size="10.5" font-weight="700" fill="#0f5669">WIND θ = 0°</text>
      <text x="170" y="390" font-size="10.5" fill="#475569">w = ${f(r.wPlan,1)} m (Windward EF | Leeward GH)</text>
      <text x="422" y="325" font-size="10.5" fill="#475569">l = ${f(r.lPlan,1)} m</text>
    `;

    svg90.innerHTML = `
      <defs>
        <pattern id="hatchY90" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="#0f5669" stroke-width="1.4" opacity="0.45"/>
        </pattern>
      </defs>
      <!-- Longitudinal Elevation -->
      <text x="14" y="18" font-size="11.5" font-weight="700" fill="#0f172a">Elevation — Wind Parallel to Ridge (θ = 90°)</text>
      <line x1="120" y1="${baseY}" x2="440" y2="${baseY}" stroke="#475569" stroke-width="1.4"/>
      <rect x="${xL}" y="${apexY}" width="${xR - xL}" height="${baseY - apexY}" fill="#f8fafc" stroke="#0f172a" stroke-width="1.8"/>
      <line x1="${xL}" y1="${eaveY}" x2="${xR}" y2="${eaveY}" stroke="#94a3b8" stroke-dasharray="4 3" stroke-width="1"/>
      <line x1="${xM}" y1="${apexY}" x2="${xM}" y2="${baseY}" stroke="#cbd5e1" stroke-dasharray="3 3" stroke-width="1"/>

      <!-- Wind Arrows -->
      ${arrowSvg(36, 152, 110, 152, "#0f5669")}
      ${arrowSvg(36, 184, 110, 184, "#0f5669")}
      <text x="36" y="140" font-size="11" font-weight="700" fill="#0f5669">WIND θ = 90°</text>

      <!-- Wall Pressures -->
      <text x="122" y="198" font-size="10.5" font-weight="600" fill="#0f5669">WW (+${f(r.wall.dirY.ww,2)})</text>
      <text x="392" y="198" font-size="10.5" font-weight="600" fill="#c2410c">LW (${f(r.wall.dirY.lw,2)})</text>

      <!-- Roof Suction Arrows -->
      ${slopeArrows(xL, apexY, xM, apexY, ryNegEG.netCp > 0, "#0f5669")}
      ${slopeArrows(xM, apexY, xR, apexY, ryNegFH.netCp > 0, "#c2410c")}

      <!-- Callout Boxes for RY+ & RY- -->
      <rect x="14" y="34" width="246" height="68" rx="5" fill="#e9f3f5" stroke="#0f5669" stroke-width="1.2"/>
      <text x="22" y="50" font-size="11" font-weight="700" fill="#0f4452">WINDWARD HALF (E, G) · Cpe = ${f(r.roof.paraEG, 3)}</text>
      <text x="22" y="68" font-size="11" font-weight="600" fill="#0f172a">RY+: ${sFmt(ryPosEG.pNm2)} N/m² (${sFmt(ryPosEG.pKn)} kN/m²)</text>
      <text x="22" y="86" font-size="11" font-weight="600" fill="#0f172a">RY−: ${sFmt(ryNegEG.pNm2)} N/m² (${sFmt(ryNegEG.pKn)} kN/m²)</text>

      <rect x="296" y="34" width="250" height="68" rx="5" fill="#fff7ed" stroke="#c2410c" stroke-width="1.2"/>
      <text x="304" y="50" font-size="11" font-weight="700" fill="#9a3412">LEEWARD HALF (F, H) · Cpe = ${f(r.roof.paraFH, 3)}</text>
      <text x="304" y="68" font-size="11" font-weight="600" fill="#0f172a">RY+: ${sFmt(ryPosFH.pNm2)} N/m² (${sFmt(ryPosFH.pKn)} kN/m²)</text>
      <text x="304" y="86" font-size="11" font-weight="600" fill="#0f172a">RY−: ${sFmt(ryNegFH.pNm2)} N/m² (${sFmt(ryNegFH.pKn)} kN/m²)</text>

      <!-- Bottom Key Plan for Parallel Wind -->
      <line x1="14" y1="236" x2="546" y2="236" stroke="#cbd5e1" stroke-width="1"/>
      <text x="14" y="254" font-size="11.5" font-weight="700" fill="#0f172a">Key Plan (Parallel to Ridge) — Edge Width y = ${yStr} m</text>
      <rect x="170" y="268" width="240" height="106" fill="#ffffff" stroke="#0f172a" stroke-width="1.6"/>
      <line x1="170" y1="321" x2="410" y2="321" stroke="#0f172a" stroke-width="1.4"/>
      <!-- Shaded windward gable strip y + side strip y -->
      <rect x="170" y="268" width="24" height="106" fill="url(#hatchY90)"/>
      <rect x="170" y="268" width="240" height="18" fill="url(#hatchY90)"/>
      <line x1="270" y1="268" x2="270" y2="374" stroke="#475569" stroke-dasharray="4 3" stroke-width="1"/>
      <text x="218" y="302" font-size="12" font-weight="700" fill="#0f5669">E</text>
      <text x="218" y="352" font-size="12" font-weight="700" fill="#0f5669">G</text>
      <text x="336" y="302" font-size="12" font-weight="700" fill="#c2410c">F</text>
      <text x="336" y="352" font-size="12" font-weight="700" fill="#c2410c">H</text>
      ${arrowSvg(95, 321, 162, 321, "#0f5669")}
      <text x="95" y="311" font-size="10.5" font-weight="700" fill="#0f5669">WIND θ = 90°</text>
      <text x="170" y="390" font-size="10.5" fill="#475569">l = ${f(r.lPlan,1)} m (Windward E,G | Leeward F,H)</text>
      <text x="422" y="325" font-size="10.5" fill="#475569">w = ${f(r.wPlan,1)} m</text>
    `;
  }

  function renderWindReport(p, r){
    const proj = $("windRepProject");
    if(proj){
      if(p.projectTitle){
        proj.textContent = p.projectTitle;
        proj.hidden = false;
      } else {
        proj.textContent = "";
        proj.hidden = true;
      }
    }
    const rows = getWindReportData(p, r);
    if($("windRepRows")) $("windRepRows").innerHTML = renderWindDocRows(rows);

    const repLvlBody = $("windRepLevelBody");
    if(repLvlBody){
      repLvlBody.innerHTML = r.levels.map(lv => `
        <tr>
          <td>${esc(lv.name)}</td>
          <td>${f(lv.hTrib, 2)}</td>
          <td>${f(lv.k2, 3)}</td>
          <td>${f(lv.Vz, 2)}</td>
          <td>${f(lv.pz, 3)}</td>
          <td>${f(lv.pdX, 3)} / ${f(lv.pdY, 3)}</td>
          <td><b>${f(lv.Fx, 2)}</b></td>
          <td><b>${f(lv.Fy, 2)}</b></td>
        </tr>
      `).join("") + `
        <tr style="font-weight:700;background:#f8fafc">
          <td colspan="6">Total Lateral Wind Load (Base Shear) &amp; Overturning Moment</td>
          <td>${f(r.totalFx, 2)} kN (${f(r.momentX,0)} kN·m)</td>
          <td>${f(r.totalFy, 2)} kN (${f(r.momentY,0)} kN·m)</td>
        </tr>`;
    }

    const repRoofBody = $("windRepRoofCaseBody");
    if(repRoofBody){
      repRoofBody.innerHTML = r.roofCases.map(rc => `
        <tr>
          <td><b>${esc(rc.caseId)}</b> (${esc(rc.dirLabel)})</td>
          <td>${esc(rc.sideLabel)}</td>
          <td>${rc.cpeVal >= 0 ? "+" : ""}${f(rc.cpeVal, 3)}</td>
          <td>${rc.cpiSigned >= 0 ? "+" : ""}${f(rc.cpiSigned, 2)}</td>
          <td>${rc.netCp >= 0 ? "+" : ""}${f(rc.netCp, 3)}</td>
          <td><b>${rc.pNm2 >= 0 ? "+" : ""}${f(rc.pNm2, 2)}</b></td>
          <td>${rc.pKn >= 0 ? "+" : ""}${f(rc.pKn, 3)}</td>
        </tr>
      `).join("");
    }
  }

  function renderWindSheet(p, r){
    const rows = [
      ["g", "1. Wind Hazard & Modifying Factors (IS 875 Part 3:2015)"],
      ["Vb", "Basic Wind Speed", `Site Location: ${p.location}`, `${f(p.vb,1)} m/s`, "Cl. 6.2"],
      ["k1", "Probability / Risk Coefficient", LIFE_LABELS[p.lifeKey] || "Design life lookup", f(r.k1, 3), "Cl. 6.3.1, Table 1"],
      ["k2", `Terrain & Height Factor (z = ${f(p.H,2)} m)`, TERRAIN_LABELS[p.terrainKey] || "Terrain category lookup", f(r.k2Top, 3), "Cl. 6.3.2.2, Table 2"],
      ["k3", "Topography Factor", "k3 = 1.00 for flat terrain (upwind slope θ ≤ 3°); up to 1.36 on hills", f(r.k3, 3), "Cl. 6.3.3"],
      ["k4", "Cyclonic Region Importance Factor", "1.00 general, 1.15 industrial, 1.30 post-cyclone essential structures", f(r.k4, 2), "Cl. 6.3.4"],
      ["Vz", "Design Wind Speed at Roof Height", `Vb × k1 × k2 × k3 × k4 = ${f(p.vb,1)} × ${f(r.k1,3)} × ${f(r.k2Top,3)} × ${f(r.k3,3)} × ${f(r.k4,2)}`, `${f(r.topLvl.Vz, 2)} m/s`, "Cl. 6.3", "key"],

      ["g", "2. Wind Pressure & Design Wind Pressure"],
      ["pz", "Wind Pressure at Roof Height", `0.6 × Vz² / 1000 = 0.6 × ${f(r.topLvl.Vz,2)}² / 1000`, `${f(r.topLvl.pz, 3)} kN/m²`, "Cl. 7.2"],
      ["Kd", "Wind Directionality Factor", "0.90 for rectangular buildings / structures; 1.00 for circular or cyclones", f(p.kd, 2), "Cl. 7.2.1"],
      ["Ka", "Area Averaging Factor (X / Y Facades)", `Facade areas AX = ${f(r.areaX,1)} m², AY = ${f(r.areaY,1)} m² (Table 4)`, `${f(r.kaX, 2)} / ${f(r.kaY, 2)}`, "Cl. 7.2.2, Table 4"],
      ["Kc", "Combination Factor", "0.90 for combined roof + walls frame loading; 1.00 otherwise", f(p.kc, 2), "Cl. 7.3.3.13"],
      ["pd,min", "Minimum Design Wind Pressure Limit", `0.70 × pz = 0.70 × ${f(r.topLvl.pz, 3)}`, `${f(0.7 * r.topLvl.pz, 3)} kN/m²`, "Cl. 7.2"],
      ["pd", "Design Wind Pressure at Roof (X / Y)", `max(0.70·pz, Kd · Ka · Kc · pz)`, `${f(r.topLvl.pdX, 3)} / ${f(r.topLvl.pdY, 3)} kN/m²`, "Cl. 7.2", "key"],

      ["g", "3. Pressure Coefficients & Overall Lateral Wind Forces"],
      ["h/w, l/w", "Building Aspect Ratios", `h/w = ${f(p.H,2)} / ${f(Math.min(p.L,p.W),2)} = ${f(r.wall.hOverW,2)}; l/w = ${f(r.wall.lOverW,2)}`, r.wall.bandLabel, "Table 5"],
      ["Cpe,X", "Wall External Pressure Coeff. (X-Wind)", `Windward = +${f(r.wall.dirX.ww,2)}, Leeward = ${f(r.wall.dirX.lw,2)}, Net Cf,X = ${f(r.wall.cfX,2)}`, f(r.wall.cfX, 2), r.wall.useCfOverall ? "Fig. 4" : "Table 5"],
      ["Cpe,Y", "Wall External Pressure Coeff. (Y-Wind)", `Windward = +${f(r.wall.dirY.ww,2)}, Leeward = ${f(r.wall.dirY.lw,2)}, Net Cf,Y = ${f(r.wall.cfY,2)}`, f(r.wall.cfY, 2), r.wall.useCfOverall ? "Fig. 4" : "Table 5"],
      ["Cpi", "Internal Pressure Coefficient", "±0.2 (<5% openings), ±0.5 (5–20%), ±0.7 (>20%)", `±${f(p.cpiAbs, 2)}`, "Cl. 7.3.2.2"],
      ["FX", "Total Base Wind Force along X (on W-face)", `Σ [pd,X(z) × Cf,X × W × h_trib] across all ${r.levels.length} elevation bands`, `${f(r.totalFx, 2)} kN`, "Cl. 7.3 / 7.4", "key"],
      ["FY", "Total Base Wind Force along Y (on L-face)", `Σ [pd,Y(z) × Cf,Y × L × h_trib] across all ${r.levels.length} elevation bands`, `${f(r.totalFy, 2)} kN`, "Cl. 7.3 / 7.4", "key"],
      ["MX / MY", "Base Overturning Moments", "Σ (F_i × z_i) about base level", `${f(r.momentX, 1)} / ${f(r.momentY, 1)} kN·m`, "Static equilibrium"]
    ];

    if($("windSheet")){
      $("windSheet").innerHTML = rows.map(x => x[0] === "g"
        ? `<tr class="grp"><td colspan="4">${esc(x[1])}</td></tr>`
        : `<tr class="${x[5]||""}"><td><span class="sym" style="color:var(--accent);margin-right:6px">${esc(x[0])}</span>${esc(x[1])}</td><td class="ex">${esc(x[2]||"")}</td><td class="val">${esc(x[3])}</td><td class="cl">${esc(x[4])}</td></tr>`
      ).join("");
    }
  }

  function updateWind(){
    const p = readWindParams();
    if(!(p.vb > 0) || !(p.L > 0) || !(p.W > 0) || !(p.H > 0)){
      if($("windWarn")) $("windWarn").textContent = "Enter positive basic wind speed and building dimensions.";
      return;
    }
    if($("windWarn")) $("windWarn").textContent = "";

    const r = computeWind(p);
    lastWind = { p, r };

    if($("windK1Box")) $("windK1Box").textContent = f(r.k1, 3);
    if($("windK2Box")) $("windK2Box").textContent = `${f(r.k2Top, 4)} (at H=${f(p.H,1)} m)`;

    if($("windVzShow")) $("windVzShow").textContent = `${f(r.topLvl.Vz, 2)} m/s`;
    if($("windVzSub")) $("windVzSub").textContent = `Vb=${f(p.vb,1)} · k1=${f(r.k1,2)} · k2(H)=${f(r.k2Top,3)} · k3=${f(r.k3,2)} · k4=${f(r.k4,2)}`;

    if($("windPdShow")) $("windPdShow").textContent = `${f(r.pdPanel, 3)} kN/m²`;
    if($("windPdSub")) $("windPdSub").textContent = `pz=${f(r.topLvl.pz,3)} kN/m² · Kd·Ka·Kc=${f(p.kd*r.kaRep*p.kc,3)} (min 0.70·pz=${f(0.7*r.topLvl.pz,3)})`;

    if($("windFxShow")) $("windFxShow").textContent = `${f(r.totalFx, 2)} kN (MX = ${f(r.momentX, 1)} kN·m)`;
    if($("windFyShow")) $("windFyShow").textContent = `${f(r.totalFy, 2)} kN (MY = ${f(r.momentY, 1)} kN·m)`;

    if($("windKShow")) $("windKShow").textContent = `${f(r.k1,2)} / ${f(r.k2Top,3)} / ${f(r.k3,2)} / ${f(r.k4,2)}`;
    if($("windKSub")) $("windKSub").textContent = `Cat. ${p.terrainKey} at z = ${f(p.H, 1)} m · Table 1 & 2`;

    if($("windPzShow")) $("windPzShow").textContent = `${f(r.topLvl.pz, 3)} kN/m² (${f(r.topLvl.pz*1000, 0)} Pa)`;
    if($("windPzSub")) $("windPzSub").textContent = `Ka = ${f(r.kaX,2)} (X) / ${f(r.kaY,2)} (Y) · Kd=${f(p.kd,2)} · Kc=${f(p.kc,2)}`;

    if($("windCpeXShow")) $("windCpeXShow").textContent = `+${f(r.wall.dirX.ww,2)} / ${f(r.wall.dirX.lw,2)} (Net ${f(r.wall.cfX,2)})`;
    if($("windCpeXSub")) $("windCpeXSub").textContent = `Side ${f(r.wall.dirX.side,2)} · h/w=${f(r.wall.hOverW,2)}, l/w=${f(r.wall.lOverW,2)}`;

    if($("windCpeYShow")) $("windCpeYShow").textContent = `+${f(r.wall.dirY.ww,2)} / ${f(r.wall.dirY.lw,2)} (Net ${f(r.wall.cfY,2)})`;
    if($("windCpeYSub")) $("windCpeYSub").textContent = `Side ${f(r.wall.dirY.side,2)} · Cpi = ±${f(p.cpiAbs,2)}`;

    if($("windRoofCpeShow")) $("windRoofCpeShow").textContent = `${f(r.roof.wwMin,2)}..+${f(Math.max(0,r.roof.wwMax),2)} / ${f(r.roof.lw,2)}`;
    if($("windRoofCpeSub")) $("windRoofCpeSub").textContent = `Slope α = ${f(p.roofSlope,0)}° (${r.wall.bandLabel}, Table 6)`;

    if($("windNetPShow")) $("windNetPShow").textContent = `+${f(r.maxPositiveP, 3)} / ${f(r.maxSuctionP, 3)} kN/m²`;
    if($("windNetPSub")) $("windNetPSub").textContent = `Max inward / max suction across walls & roof`;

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
    const scale = 2;
    const W = 940;
    const lineH = 24;
    const rowH = 22;
    const extraTop = p.projectTitle ? 22 : 0;
    const spacerH = rows.filter(x => x.spacer).length * 6;
    const lvlTableH = 14 + 22 + (r.levels.length + 2) * rowH + 14;
    const roofTableH = 14 + 22 + (r.roofCases.length + 1) * rowH + 14;
    const H = 104 + extraTop + rows.length * lineH + spacerH + lvlTableH + roofTableH + 46;

    const canvas = document.createElement("canvas");
    canvas.width = W * scale;
    canvas.height = H * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);

    const fontSans = 'Arial, Helvetica, "Segoe UI", sans-serif';
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    const margin = 20;
    ctx.strokeStyle = "#0f5669";
    ctx.lineWidth = 2;
    ctx.strokeRect(margin, margin, W - margin * 2, H - margin * 2);

    const padL = 44;
    const colEqX = 395;
    const colValX = 415;
    const colNoteX = 670;
    let y = 52;

    ctx.textAlign = "center";
    ctx.fillStyle = "#0f172a";
    ctx.font = `700 20px ${fontSans}`;
    ctx.fillText("Wind Load Calculation Sheet", W / 2, y);
    y += 24;
    ctx.font = `700 16px ${fontSans}`;
    ctx.fillText("IS 875 (Part 3):2015 — Design Wind Speed, Pressure & Lateral Force", W / 2, y);
    if(p.projectTitle){
      y += 20;
      ctx.fillStyle = "#0f5669";
      ctx.font = `600 13.5px ${fontSans}`;
      ctx.fillText(fitText(ctx, p.projectTitle, W - padL * 2), W / 2, y);
    }
    ctx.textAlign = "left";
    y += 26;

    rows.forEach(row => {
      if(row.spacer) y += 6;
      if(row.highlight){
        ctx.fillStyle = "#e9f3f5";
        ctx.fillRect(padL - 6, y - 15, W - padL * 2 + 12, 22);
      }
      ctx.fillStyle = "#111827";
      ctx.font = `${row.bold ? 700 : 400} 13.5px ${fontSans}`;
      ctx.fillText(fitText(ctx, row.lbl, colEqX - padL - 8), padL, y);

      if(row.eq){
        ctx.font = `500 13.5px ${fontSans}`;
        ctx.fillText(row.eq, colEqX, y);
      }

      ctx.fillStyle = "#0f172a";
      ctx.font = `${row.bold ? 700 : 500} 13px ${fontSans}`;
      ctx.fillText(fitText(ctx, row.val, colNoteX - colValX - 10), colValX, y);

      if(row.note){
        ctx.fillStyle = "#111827";
        ctx.font = `600 12px ${fontSans}`;
        ctx.fillText(fitText(ctx, row.note, W - padL - colNoteX), colNoteX, y);
      }
      y += lineH;
    });

    y += 14;
    ctx.fillStyle = "#0f172a";
    ctx.font = `700 13.5px ${fontSans}`;
    ctx.fillText("Height-wise Design Wind Pressure & Lateral Storey Force", padL, y);
    y += 10;

    const cw = [148, 70, 62, 86, 86, 138, 128, 128];
    const tRows = [
      ["Level", "h_trib (m)", "k2", "Vz (m/s)", "pz (kN/m²)", "pd X/Y (kN/m²)", "FX (kN)", "FY (kN)"],
      ...r.levels.map(lv => [
        lv.name, f(lv.hTrib,2), f(lv.k2,3), f(lv.Vz,2), f(lv.pz,3),
        `${f(lv.pdX,3)}/${f(lv.pdY,3)}`, f(lv.Fx,2), f(lv.Fy,2)
      ]),
      ["Total at Base", f(p.H,2), "–", "–", "–", "Base Shear", `${f(r.totalFx,2)} kN`, `${f(r.totalFy,2)} kN`]
    ];

    tRows.forEach((tr, ri) => {
      let cx = padL;
      tr.forEach((cell, ci) => {
        if(ri === 0 || ri === tRows.length - 1){
          ctx.fillStyle = "#f8fafc";
          ctx.fillRect(cx, y, cw[ci], rowH);
        }
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 1;
        ctx.strokeRect(cx, y, cw[ci], rowH);
        ctx.fillStyle = "#0f172a";
        ctx.font = `${(ri === 0 || ri === tRows.length - 1) ? 700 : 400} 11px ${fontSans}`;
        ctx.fillText(fitText(ctx, cell, cw[ci] - 10), cx + 6, y + 15);
        cx += cw[ci];
      });
      y += rowH;
    });

    // Roof Wind Load Cases RX+, RX-, RY+, RY-
    y += 14;
    ctx.fillStyle = "#0f172a";
    ctx.font = `700 13.5px ${fontSans}`;
    ctx.fillText("Roof Wind Load Cases — Windward & Leeward (RX+, RX−, RY+, RY−)", padL, y);
    y += 10;

    const rcw = [190, 175, 75, 75, 85, 130, 122];
    const rcRows = [
      ["Load Case", "Roof Side / Zone", "Cpe", "Cpi", "Net Cp", "Pressure (N/m²)", "Pressure (kN/m²)"],
      ...r.roofCases.map(rc => [
        `${rc.caseId} (${rc.dirLabel})`,
        rc.sideLabel,
        `${rc.cpeVal >= 0 ? "+" : ""}${f(rc.cpeVal, 3)}`,
        `${rc.cpiSigned >= 0 ? "+" : ""}${f(rc.cpiSigned, 2)}`,
        `${rc.netCp >= 0 ? "+" : ""}${f(rc.netCp, 3)}`,
        `${rc.pNm2 >= 0 ? "+" : ""}${f(rc.pNm2, 2)}`,
        `${rc.pKn >= 0 ? "+" : ""}${f(rc.pKn, 3)}`
      ])
    ];

    rcRows.forEach((tr, ri) => {
      let cx = padL;
      tr.forEach((cell, ci) => {
        if(ri === 0){
          ctx.fillStyle = "#f8fafc";
          ctx.fillRect(cx, y, rcw[ci], rowH);
        }
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 1;
        ctx.strokeRect(cx, y, rcw[ci], rowH);
        ctx.fillStyle = "#0f172a";
        ctx.font = `${ri === 0 ? 700 : 400} 11px ${fontSans}`;
        ctx.fillText(fitText(ctx, cell, rcw[ci] - 10), cx + 6, y + 15);
        cx += rcw[ci];
      });
      y += rowH;
    });

    ctx.fillStyle = "#64748b";
    ctx.font = `400 11px ${fontSans}`;
    ctx.fillText(`Generated by Structural Tools  |  Date: ${new Date().toISOString().slice(0,10)}`, padL, H - 26);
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
    const lvlLines = r.levels.map(lv =>
      `  ${lv.name}: k2=${f(lv.k2,3)}, Vz=${f(lv.Vz,2)} m/s, pz=${f(lv.pz,3)} kN/m², pd=${f(lv.pdX,3)}/${f(lv.pdY,3)} kN/m², FX=${f(lv.Fx,2)} kN, FY=${f(lv.Fy,2)} kN`
    );
    const roofLines = r.roofCases.map(rc =>
      `  ${rc.caseId} [${rc.dirLabel}] ${rc.sideLabel}: Cpe=${f(rc.cpeVal,3)}, Cpi=${rc.cpiSigned>=0?"+":""}${f(rc.cpiSigned,2)}, Cp=${f(rc.netCp,3)}, P=${f(rc.pNm2,2)} N/m² (${f(rc.pKn,3)} kN/m²)`
    );
    const lines = [
      "Structural Tools — Wind Load Calculation Sheet (IS 875 Part 3:2015)",
      ...(p.projectTitle ? [`Project: ${p.projectTitle}`] : []),
      `Location: ${p.location} | Dimensions: L=${f(p.L,2)} m × W=${f(p.W,2)} m × H=${f(p.H,2)} m, Roof Slope=${f(p.roofSlope,0)}°`,
      `Basic Wind Speed Vb = ${f(p.vb,1)} m/s | k1=${f(r.k1,3)}, k2(H)=${f(r.k2Top,3)}, k3=${f(r.k3,3)}, k4=${f(r.k4,2)}`,
      `Design Wind Speed at Roof Vz = ${f(r.topLvl.Vz,2)} m/s`,
      `Wind Pressure pz = ${f(r.topLvl.pz,3)} kN/m² | Design Wind Pressure pd = ${f(r.topLvl.pdX,3)} / ${f(r.topLvl.pdY,3)} kN/m²`,
      `Wall Net Force Coefficients: Cf,X=${f(r.wall.cfX,2)} (ww +${f(r.wall.dirX.ww,2)}, lw ${f(r.wall.dirX.lw,2)}), Cf,Y=${f(r.wall.cfY,2)} (ww +${f(r.wall.dirY.ww,2)}, lw ${f(r.wall.dirY.lw,2)}), Cpi=±${f(p.cpiAbs,2)}`,
      `Total Base Wind Shear: FX=${f(r.totalFx,2)} kN (MX=${f(r.momentX,1)} kN·m), FY=${f(r.totalFy,2)} kN (MY=${f(r.momentY,1)} kN·m)`,
      "",
      "Roof Wind Load Cases (RX+, RX−, RY+, RY−):",
      ...roofLines,
      "",
      "Height-wise Breakdown:",
      ...lvlLines
    ].join("\n");

    try{
      navigator.clipboard.writeText(lines).then(
        () => showWindToast("Summary text copied."),
        () => showWindToast("Copy blocked. Select the report and copy manually.")
      );
    }catch{
      showWindToast("Copy blocked. Select the report and copy manually.");
    }
  }

  function initWind(){
    if(!$("page-wind")) return;

    const ids = [
      "windProjectTitle", "windLocation", "windVb", "windLife", "windTerrain", "windK3", "windK4",
      "windL", "windW", "windH", "windStoryH", "windRoofSlope", "windPermeability",
      "windKd", "windKc", "windKaMode"
    ];
    ids.forEach(id => {
      const el = $(id);
      if(el){
        el.addEventListener("input", updateWind);
        el.addEventListener("change", updateWind);
      }
    });

    $("windSaveReportImg")?.addEventListener("click", downloadWindReport);
    $("windCopyReportImg")?.addEventListener("click", copyWindReportImage);
    $("windCopyText")?.addEventListener("click", copyWindText);

    updateWind();
  }

  function getState(){
    return {
      windProjectTitle: $("windProjectTitle")?.value || "",
      windLocation: $("windLocation")?.value || "Nepal",
      windVb: $("windVb")?.value || "47",
      windLife: $("windLife")?.value || "50",
      windTerrain: $("windTerrain")?.value || "2",
      windK3: $("windK3")?.value || "1.00",
      windK4: $("windK4")?.value || "1.00",
      windL: $("windL")?.value || "20",
      windW: $("windW")?.value || "15",
      windH: $("windH")?.value || "15",
      windStoryH: $("windStoryH")?.value || "3.0",
      windRoofSlope: $("windRoofSlope")?.value || "0",
      windPermeability: $("windPermeability")?.value || "0.2",
      windKd: $("windKd")?.value || "0.9",
      windKc: $("windKc")?.value || "1.0",
      windKaMode: $("windKaMode")?.value || "auto"
    };
  }

  function setState(st){
    if(!st || typeof st !== "object") return;
    Object.keys(st).forEach(id => {
      if($(id) && st[id] !== undefined && st[id] !== null) $(id).value = String(st[id]);
    });
    updateWind();
  }

  function resetState(){
    setState({
      windProjectTitle: "",
      windLocation: "Nepal",
      windVb: "47",
      windLife: "50",
      windTerrain: "2",
      windK3: "1.00",
      windK4: "1.00",
      windL: "20",
      windW: "15",
      windH: "15",
      windStoryH: "3.0",
      windRoofSlope: "0",
      windPermeability: "0.2",
      windKd: "0.9",
      windKc: "1.0",
      windKaMode: "auto"
    });
  }

  window.WindCalc = { getState, setState, resetState };

  initWind();
})();
