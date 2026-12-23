(function(){
  const $ = id => document.getElementById(id);
  const f = (x, n=2) => Number(x).toFixed(n);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  let activeFdnType = "isolated"; // "isolated" | "combined" | "mat" | "pile"
  let lastFdn = null;

  const ISO_STORAGE_KEY = "structural_tools_iso_footings_v1";
  let isoSchedule = [];
  let activeIsoRowId = null;
  let nextIsoUid = 1;

  const FDN_META = {
    isolated: {
      title: "Isolated Footing Design (IS 456:2000)",
      desc: "Single-column pad footing checked for soil bearing (10% self-weight), Annex G flexure, one-way shear (Table 19), two-way punching shear (Cl. 31.6), central band steel, and development length Ld."
    },
    combined: {
      title: "Combined Two-Column Footing Design (IS 456:2000)",
      desc: "Rectangular two-column footing analyzed for centroidal alignment, longitudinal sagging/hogging moments, transverse column strips, one-way shear (Table 19), and two-way punching shear at both columns."
    },
    mat: {
      title: "Mat / Raft Foundation Design (IS 456:2000 & IS 2950)",
      desc: "Continuous raft foundation analyzed for bearing pressure with biaxial moments, rigidity factor λ (IS 2950), X/Y continuous strip moments (top & bottom mesh), and critical column punching shear (Cl. 31.6)."
    },
    pile: {
      title: "Pile & Pile Cap Foundation Design (IS 456:2000 & IS 2911)",
      desc: "Symmetric pile group (2, 3, 4, 6 or 9 piles) checked for axial + biaxial moment pile reactions, IS 456 structural pile capacity, pile cap flexure, one-way shear (av/d), and column/pile punching shear."
    }
  };

  /* ---------- Common IS 456:2000 Design Helpers ---------- */
  function tauBdDeformed(fck){
    let plain = 1.0;
    if(fck >= 40) plain = 1.9;
    else if(fck >= 35) plain = 1.7;
    else if(fck >= 30) plain = 1.5;
    else if(fck >= 25) plain = 1.4;
    else if(fck >= 20) plain = 1.2;
    return 1.6 * plain; // Cl. 26.2.1.1 deformed bars (+60%)
  }

  function devLengthLd(fy, phi, fck){
    return (0.87 * fy * phi) / (4 * tauBdDeformed(fck)); // Cl. 26.2.1
  }

  // IS 456:2000 Table 19 continuous formula (SP-16)
  function tauC(fck, ptPct){
    const pt = Math.max(0.15, Math.min(3.0, ptPct));
    const beta = Math.max(1.0, (0.8 * fck) / (6.89 * pt));
    return (0.85 * Math.sqrt(0.8 * fck) * (Math.sqrt(1 + 5 * beta) - 1)) / (6 * beta);
  }

  // IS 456 Cl. 40.2.1.1 depth factor ks for solid slabs/footings
  function shearKs(Dmm){
    if(Dmm >= 300) return 1.00;
    if(Dmm <= 150) return 1.30;
    return 1.30 - ((Dmm - 150) / 150) * 0.30;
  }

  // IS 456 Cl. 31.6.3.1 punching shear limit: ks * 0.25 * sqrt(fck)
  function punchingTauAllow(fck, betaC){
    const ks = Math.min(1.0, 0.5 + betaC);
    const tauP = 0.25 * Math.sqrt(fck);
    return { ks, tauP, allow: ks * tauP };
  }

  function xuMaxRatio(fy){
    return 700 / (1100 + 0.87 * fy);
  }

  function solveFlexSection(MuKnm, widthMm, effDepthMm, overallDepthMm, fck, fy, barDia){
    const d = Math.max(50, effDepthMm);
    const b = Math.max(100, widthMm);
    const xuR = xuMaxRatio(fy);
    const Qlim = 0.36 * xuR * (1 - 0.42 * xuR); // Ru/fck
    const MuLimKnm = (Qlim * fck * b * d * d) / 1e6;
    const dReqFlex = Math.sqrt((Math.abs(MuKnm) * 1e6) / (Qlim * fck * b));
    const flexDepthOk = Math.abs(MuKnm) <= MuLimKnm + 1e-6;

    const minPct = fy >= 415 ? 0.0012 : 0.0015; // Cl. 26.5.2.1
    const AstMin = minPct * b * overallDepthMm;

    let AstCalc = 0;
    if(Math.abs(MuKnm) > 1e-6){
      const term = 1 - (4.6 * Math.abs(MuKnm) * 1e6) / (fck * b * d * d);
      if(term >= 0){
        AstCalc = 0.5 * (fck / fy) * (1 - Math.sqrt(term)) * b * d;
      } else {
        AstCalc = (Math.abs(MuKnm) * 1e6) / (0.87 * fy * 0.78 * d);
      }
    }

    const AstReq = Math.max(AstCalc, AstMin);
    const barArea = (Math.PI * barDia * barDia) / 4;
    const maxSpacing = Math.min(3 * d, 300); // Cl. 26.3.3(b)

    let spc = Math.floor((barArea * b) / Math.max(1, AstReq) / 10) * 10;
    spc = Math.max(75, Math.min(maxSpacing, spc));
    const nBars = Math.max(2, Math.ceil(b / spc));
    const AstProv = nBars * barArea;
    const ptProv = (100 * AstProv) / (b * d);

    return {
      MuKnm, MuLimKnm, dReqFlex, flexDepthOk,
      AstCalc, AstMin, AstReq, barArea,
      spc, maxSpacing, nBars, AstProv, ptProv
    };
  }

  function showFdnToast(msg){
    const el = $("fdnToast");
    const sideEl = $("fdnSideToast");
    if(el) el.textContent = msg;
    if(sideEl) sideEl.textContent = msg;
    clearTimeout(showFdnToast._t);
    showFdnToast._t = setTimeout(() => {
      if(el) el.textContent = "";
      if(sideEl) sideEl.textContent = "";
    }, 3400);
  }

  function readBaseParams(){
    return {
      type: activeFdnType,
      projectTitle: ($("fdnProjectTitle")?.value || "").trim(),
      fck: Math.max(15, +($("fdnFck")?.value || 25)),
      fy: Math.max(250, +($("fdnFy")?.value || 500)),
      qa: Math.max(20, +($("fdnSbc")?.value || 150)),
      gamma: Math.max(1.0, +($("fdnGamma")?.value || 1.5)),
      cover: Math.max(40, +($("fdnCover")?.value || 50)),
      barDia: Math.max(10, +($("fdnBarDia")?.value || 12))
    };
  }

  /* ---------- 1. ISOLATED FOOTING (IS 456:2000) ---------- */
  function readIsolatedDom(){
    return {
      label: ($("isoColLabel")?.value || "C1 / F1").trim() || "C1 / F1",
      colB: Math.max(150, +($("isoColB")?.value || 400)),
      colD: Math.max(150, +($("isoColD")?.value || 400)),
      P: Math.max(1, +($("isoP")?.value || 900)),
      Mx: +($("isoMx")?.value || 0),
      My: +($("isoMy")?.value || 0),
      L: Math.max(0.5, +($("isoL")?.value || 2.8)),
      B: Math.max(0.5, +($("isoB")?.value || 2.8)),
      Df: Math.max(150, +($("isoDepth")?.value || 550))
    };
  }

  function computeIsolatedCore(base, inp){
    const colLabel = (inp.label || "C1 / F1").trim() || "C1 / F1";
    const colB = Math.max(150, +inp.colB || 400);
    const colD = Math.max(150, +inp.colD || 400);
    const P = Math.max(1, +inp.P || 900);
    const Mx = +inp.Mx || 0;
    const My = +inp.My || 0;
    const L = Math.max(0.5, +inp.L || 2.8);
    const B = Math.max(0.5, +inp.B || 2.8);
    const Df = Math.max(150, +inp.Df || 550);

    const area = B * L;
    const Ptotal = 1.10 * P; // +10% self-weight of footing & backfill soil
    const qAvg = Ptotal / area;
    const qMx = (6 * Math.abs(Mx)) / (B * L * L);
    const qMy = (6 * Math.abs(My)) / (L * B * B);
    const qMax = qAvg + qMx + qMy;
    const qMin = qAvg - qMx - qMy;
    const bearingOk = qMax <= base.qa + 1e-6 && qMin >= -1e-6;

    const quNet = (base.gamma * P) / area; // factored net upward pressure (kN/m^2)
    const dEff = Math.max(40, Df - base.cover - base.barDia);

    // Cantilever projections from column face (Cl. 34.2.3.1)
    const cD = colD / 1000, cB = colB / 1000;
    const aL = Math.max(0, (L - cD) / 2);
    const aB = Math.max(0, (B - cB) / 2);

    // Factored upward pressure with eccentricity factor for design moment
    const quDesignL = quNet * (1 + (6 * Math.abs(Mx)) / (Math.max(1, P) * L) * 0.5);
    const quDesignB = quNet * (1 + (6 * Math.abs(My)) / (Math.max(1, P) * B) * 0.5);

    const MuL = quDesignL * B * (aL * aL) / 2; // kN·m across width B
    const MuB = quDesignB * L * (aB * aB) / 2; // kN·m across length L

    const flexL = solveFlexSection(MuL, B * 1000, dEff, Df, base.fck, base.fy, base.barDia);
    const flexB = solveFlexSection(MuB, L * 1000, Math.max(40, dEff - base.barDia), Df, base.fck, base.fy, base.barDia);

    // Central band steel for rectangular footing (Cl. 34.3.1(c))
    const betaRect = Math.max(L, B) / Math.min(L, B);
    const bandFrac = 2 / (betaRect + 1);

    // One-way shear at d from column face (Cl. 34.2.4.1(a))
    const dM = dEff / 1000;
    const crit1L = Math.max(0, aL - dM);
    const crit1B = Math.max(0, aB - dM);
    const Vu1L = quNet * B * crit1L; // kN
    const Vu1B = quNet * L * crit1B;
    const tauV1L = (Vu1L * 1000) / (B * 1000 * dEff);
    const tauV1B = (Vu1B * 1000) / (L * 1000 * Math.max(40, dEff - base.barDia));
    const tauC1L = shearKs(Df) * tauC(base.fck, flexL.ptProv);
    const tauC1B = shearKs(Df) * tauC(base.fck, flexB.ptProv);
    const oneWayOk = tauV1L <= tauC1L + 1e-6 && tauV1B <= tauC1B + 1e-6;

    // Two-way / punching shear at d/2 around column perimeter (Cl. 31.6 & 34.2.4.1(b))
    const pB = Math.min(L * 1000, colB + dEff);
    const pD = Math.min(B * 1000, colD + dEff);
    const b0 = 2 * (pB + pD); // mm
    const punchAreaM2 = (pB / 1000) * (pD / 1000);
    const Vu2 = Math.max(0, base.gamma * P - quNet * punchAreaM2);
    const tauV2 = (Vu2 * 1000) / (b0 * dEff);
    const betaC = Math.min(colB, colD) / Math.max(colB, colD);
    const punch = punchingTauAllow(base.fck, betaC);
    const twoWayOk = tauV2 <= punch.allow + 1e-6;

    // Development length Cl. 34.2.2
    const Ld = devLengthLd(base.fy, base.barDia, base.fck);
    const availEmbed = Math.min(aL, aB) * 1000 - base.cover;
    const ldOk = availEmbed >= Ld;

    const flexOk = flexL.flexDepthOk && flexB.flexDepthOk;

    return {
      colLabel, colB, colD, P, Mx, My, L, B, Df, area, Ptotal,
      qMax, qMin, bearingOk, quNet, dEff, aL, aB,
      MuL, MuB, flexL, flexB, bandFrac,
      Vu1L, Vu1B, tauV1L, tauV1B, tauC1L, tauC1B, oneWayOk,
      b0, Vu2, tauV2, punch, twoWayOk, Ld, availEmbed, ldOk, flexOk
    };
  }

  function solveMinIsoDepth(base, inp){
    for(let dTest = 150; dTest <= 2500; dTest += 5){
      const c = computeIsolatedCore(base, { ...inp, Df: dTest });
      if(c.flexOk && c.oneWayOk && c.twoWayOk) return dTest;
    }
    return 2500;
  }

  function computeIsolated(base, customInp = null){
    const inp = customInp || readIsolatedDom();
    const core = computeIsolatedCore(base, inp);
    const minDepthReq = solveMinIsoDepth(base, inp);
    const {
      colLabel, colB, colD, P, Mx, My, L, B, Df, area, Ptotal,
      qMax, qMin, bearingOk, quNet, dEff, aL, aB,
      MuL, MuB, flexL, flexB, bandFrac,
      Vu1L, Vu1B, tauV1L, tauV1B, tauC1L, tauC1B, oneWayOk,
      b0, Vu2, tauV2, punch, twoWayOk, Ld, availEmbed, ldOk, flexOk
    } = core;

    const depthOk = Df >= minDepthReq && flexOk && oneWayOk && twoWayOk;
    const overallOk = bearingOk && depthOk;

    const checks = [
      { lbl: "Soil Bearing Pressure (≤ qa)", val: `${f(qMax,1)} / ${f(base.qa,0)} kN/m²`, sub: `q_min = ${f(qMin,1)} kN/m² · Includes 10% self-weight`, ok: bearingOk, util: qMax / base.qa },
      { lbl: "Min Req. vs Adopted Depth (Df ≥ Dmin)", val: `${Df} mm vs ${minDepthReq} mm`, sub: depthOk ? `Adopted Df clears min IS 456 depth by ${Df - minDepthReq} mm` : `Increase Adopted Df to at least ${minDepthReq} mm`, ok: depthOk, util: minDepthReq / Math.max(1, Df) },
      { lbl: "Flexural Effective Depth (d vs d_req)", val: `d = ${f(dEff,0)} mm (req ${f(Math.max(flexL.dReqFlex, flexB.dReqFlex),0)})`, sub: `IS 456 Annex G · Margin ${f(dEff - Math.max(flexL.dReqFlex, flexB.dReqFlex),0)} mm`, ok: flexOk, util: Math.max(flexL.dReqFlex, flexB.dReqFlex) / dEff },
      { lbl: "One-Way Shear at d (Table 19)", val: `${f(Math.max(tauV1L, tauV1B),3)} / ${f(Math.min(tauC1L, tauC1B),3)} MPa`, sub: `Permissible τc (ks = ${f(shearKs(Df),2)})`, ok: oneWayOk, util: Math.max(tauV1L, tauV1B) / Math.max(0.01, Math.min(tauC1L, tauC1B)) },
      { lbl: "Two-Way Punching Shear at d/2 (Cl. 31.6)", val: `${f(tauV2,3)} / ${f(punch.allow,3)} MPa`, sub: `Critical perimeter b0 = ${f(b0,0)} mm`, ok: twoWayOk, util: tauV2 / Math.max(0.01, punch.allow) },
      { lbl: "Bar Development Length Ld (Cl. 26.2.1)", val: `${f(Ld,0)} / ${f(Math.max(0,availEmbed),0)} mm`, sub: ldOk ? "Straight anchorage sufficient" : "Provide 90° standard bend", ok: ldOk, util: Ld / Math.max(1, availEmbed) }
    ];

    const detailRows = [
      ["Long Dir. Flexure (along L)", `${f(MuL,2)} kN·m`, `${f(flexL.AstReq,0)} mm²`, `${f(flexL.AstMin,0)} mm²`, `Ø${base.barDia} @ ${flexL.spc} mm c/c (${flexL.nBars} bars, ${f(flexL.ptProv,2)}%)`, flexL.flexDepthOk],
      ["Short Dir. Flexure (along B)", `${f(MuB,2)} kN·m`, `${f(flexB.AstReq,0)} mm²`, `${f(flexB.AstMin,0)} mm²`, `Ø${base.barDia} @ ${flexB.spc} mm c/c (${flexB.nBars} bars, ${f(flexB.ptProv,2)}%)`, flexB.flexDepthOk],
      ["One-Way Shear (Critical at d)", `${f(Math.max(Vu1L,Vu1B),1)} kN`, `${f(Math.max(tauV1L,tauV1B),3)} MPa`, `${f(Math.min(tauC1L,tauC1B),3)} MPa`, `At d = ${f(dEff,0)} mm from col face`, oneWayOk],
      ["Two-Way Punching (at d/2)", `${f(Vu2,1)} kN`, `${f(tauV2,3)} MPa`, `${f(punch.allow,3)} MPa`, `Perimeter b0 = ${f(b0,0)} mm (ks = ${f(punch.ks,2)})`, twoWayOk]
    ];

    const reportRows = [
      { lbl: "Design Code & Type", eq: "", val: `IS 456:2000 — Isolated Footing (${colLabel})`, note: `M${f(base.fck,0)} / Fe${f(base.fy,0)}`, bold: true, under: true },
      { lbl: "Column Size & Service Loads", eq: "=", val: `${colB}×${colD} mm | P=${f(P,0)} kN`, note: `Mx=${f(Mx,1)}, My=${f(My,1)} kN·m`, spacer: true },
      { lbl: "Plan Size & Depth (Min Req. / Adopted)", eq: "=", val: `${f(L,2)} × ${f(B,2)} m × ${Df} mm`, note: `D_min = ${minDepthReq} mm (${Df >= minDepthReq ? "OK" : "LOW"})`, bold: true },
      { lbl: "Soil Bearing Pressure (1.1·P / BL ± M/Z)", eq: "=", val: `${f(qMax,2)} / ${f(qMin,2)} kN/m²`, note: `Safe qa = ${f(base.qa,0)} kN/m² — ${bearingOk?"OK":"FAIL"}`, bold: true, highlight: true },
      { lbl: "Factored Net Upward Pressure (qu)", eq: "=", val: `${f(quNet,2)} kN/m²`, note: `γf = ${f(base.gamma,2)} (Cl. 34.1)` },
      { lbl: "Design Moments (Mu,L / Mu,B)", eq: "=", val: `${f(MuL,2)} / ${f(MuB,2)} kN·m`, note: `d_eff = ${f(dEff,0)} mm (req ${f(Math.max(flexL.dReqFlex,flexB.dReqFlex),0)})` },
      { lbl: "Bottom Rebar along L (Long Span)", eq: "=", val: `Ø${base.barDia} @ ${flexL.spc} mm c/c`, note: `Ast = ${f(flexL.AstProv,0)} ≥ ${f(flexL.AstReq,0)} mm²`, bold: true, spacer: true },
      { lbl: "Bottom Rebar along B (Short Span)", eq: "=", val: `Ø${base.barDia} @ ${flexB.spc} mm c/c`, note: `Central band ${f(bandFrac*100,1)}% (Cl. 34.3.1)`, bold: true },
      { lbl: "One-Way Shear Stress (τv1 vs τc)", eq: "=", val: `${f(Math.max(tauV1L,tauV1B),3)} vs ${f(Math.min(tauC1L,tauC1B),3)} MPa`, note: oneWayOk?"OK (Table 19)":"FAIL — Increase Df", bold: true },
      { lbl: "Two-Way Punching Shear (τv2 vs ks·τc)", eq: "=", val: `${f(tauV2,3)} vs ${f(punch.allow,3)} MPa`, note: twoWayOk?"OK (Cl. 31.6)":"FAIL — Increase Df", bold: true },
      { lbl: "Final IS 456:2000 Design Status", eq: "=", val: overallOk ? "OK — PASS" : "CHECK / REVISE", note: `Ld = ${f(Ld,0)} mm`, bold: true, highlight: true }
    ];

    const sheetRows = [
      ["g", "1. Footing Sizing, Depth & Bearing Pressure (IS 456 Cl. 34.1)"],
      ["P_tot", "Total Load incl. 10% Footing Self-Weight", `1.10 × ${f(P,1)} kN`, `${f(Ptotal,1)} kN`, "Cl. 34.1"],
      ["q_max", "Max Net + Moment Bearing Pressure", `(P_tot/A) + 6·Mx/(B·L²) + 6·My/(L·B²)`, `${f(qMax,2)} kN/m² (${bearingOk?"OK":"FAIL"})`, `≤ ${f(base.qa,0)} kN/m²`],
      ["D_min", "Min. Depth Required (Flexure + 1-Way + Punching)", `Cover ${base.cover} + Ø${base.barDia}`, `${minDepthReq} mm (Adopted ${Df} mm)`, depthOk ? "OK" : "FAIL", "key"],
      ["qu", "Factored Net Upward Soil Pressure", `${f(base.gamma,2)} × ${f(P,1)} / (${f(L,2)}×${f(B,2)})`, `${f(quNet,2)} kN/m²`, "Cl. 34.1"],
      ["g", "2. Bending Moment & Reinforcement (IS 456 Annex G & Cl. 34.2.3)"],
      ["aL, aB", "Cantilever Projections past Column Face", `(L−D)/2 = ${f(aL,3)} m, (B−b)/2 = ${f(aB,3)} m`, `${f(aL,2)} / ${f(aB,2)} m`, "Cl. 34.2.3.1"],
      ["Mu,L", "Factored Moment across Width B", `qu × B × aL² / 2`, `${f(MuL,2)} kN·m`, "Cl. 34.2.3.1"],
      ["Mu,B", "Factored Moment across Length L", `qu × L × aB² / 2`, `${f(MuB,2)} kN·m`, "Cl. 34.2.3.1"],
      ["Ast,L", "Steel along L (min 0.12% Cl. 26.5.2.1)", `Req ${f(flexL.AstReq,0)} mm² (pt = ${f(flexL.ptProv,2)}%)`, `Ø${base.barDia} @ ${flexL.spc} mm`, "Annex G", "key"],
      ["Ast,B", "Steel along B (Central band Cl. 34.3.1)", `Req ${f(flexB.AstReq,0)} mm² (${f(bandFrac*100,1)}% in band B)`, `Ø${base.barDia} @ ${flexB.spc} mm`, "Cl. 34.3.1", "key"],
      ["g", "3. Shear & Anchorage Checks (IS 456 Cl. 34.2.4 & Cl. 31.6)"],
      ["τv1", "One-Way Shear Stress at d from Col", `max(τv1,L, τv1,B) vs τc (Table 19)`, `${f(Math.max(tauV1L,tauV1B),3)} vs ${f(Math.min(tauC1L,tauC1B),3)} MPa`, oneWayOk?"OK":"FAIL"],
      ["τv2", "Two-Way Punching Shear at d/2", `Vu2 / (b0 · d) vs ks · 0.25√fck`, `${f(tauV2,3)} vs ${f(punch.allow,3)} MPa`, twoWayOk?"OK":"FAIL", "key"],
      ["Ld", "Development Length of Tension Bar", `(0.87·fy·φ) / (4·τbd,def)`, `${f(Ld,0)} mm`, "Cl. 26.2.1"]
    ];

    return {
      mode: "isolated",
      colLabel,
      L, B, Df, minDepthReq, depthOk, dEff, colB, colD, P, Mx, My, qMax, qMin, quNet, b0,
      flexL, flexB, tauV1L, tauV1B, tauC1L, tauC1B, tauV2, punch, Ld,
      bearingOk, oneWayOk, twoWayOk,
      overallOk,
      main1K: `Provided Footing (${colLabel})`,
      main1V: `${f(L,2)} × ${f(B,2)} m × ${Df} mm`,
      main1F: `Min Req. Dmin = ${minDepthReq} mm · d_eff = ${f(dEff,0)} mm · A = ${f(area,2)} m²`,
      main2K: "IS 456:2000 Design Status",
      main2V: overallOk ? "OK — PASS" : "CHECK / REVISE",
      main2F: `Bearing ${bearingOk?"OK":"FAIL"} · Depth ${depthOk?"OK":"FAIL"} · Flexure ${flexOk?"OK":"FAIL"} · Shear ${oneWayOk&&twoWayOk?"OK":"FAIL"}`,
      sub1K: "Max Soil Bearing Pressure",
      sub1V: `${f(qMax,2)} kN/m² (Safe ${f(base.qa,0)})`,
      sub2K: "Bottom Mesh Reinforcement",
      sub2V: `Ø${base.barDia} @ ${flexL.spc} / ${flexB.spc} mm c/c`,
      checks, detailRows, reportRows, sheetRows
    };
  }

  /* ---------- 2. COMBINED FOOTING (TWO-COLUMN RECTANGULAR, IS 456) ---------- */
  function computeCombined(base){
    const P1 = Math.max(10, +($("combP1")?.value || 750));
    const c1 = Math.max(150, +($("combC1")?.value || 400));
    const P2 = Math.max(10, +($("combP2")?.value || 1050));
    const c2 = Math.max(150, +($("combC2")?.value || 450));
    const S  = Math.max(0.8, +($("combSpacing")?.value || 3.6));
    const a1 = Math.max(0.15, +($("combA1")?.value || 0.9));
    const L  = Math.max(S + a1 + 0.15, +($("combL")?.value || 6.0));
    const B  = Math.max(0.6, +($("combB")?.value || 2.3));
    const Df = Math.max(200, +($("combDepth")?.value || 600));

    const R = P1 + P2;
    const xBar = (P2 * S) / R; // from Col 1
    const xResultant = a1 + xBar; // from left edge
    const ecc = xResultant - L / 2;
    const a2 = Math.max(0.15, L - a1 - S);

    const area = B * L;
    const qAvg = (1.10 * R) / area;
    const qLeft = qAvg * (1 - (6 * ecc) / L);
    const qRight = qAvg * (1 + (6 * ecc) / L);
    const qMax = Math.max(qLeft, qRight);
    const qMin = Math.min(qLeft, qRight);
    const bearingOk = qMax <= base.qa + 1e-6 && qMin >= -1e-6;

    // Linear upward factored soil line load w(x) (kN/m) in static equilibrium with gamma*P1 and gamma*P2
    const Pu1 = base.gamma * P1, Pu2 = base.gamma * P2, Ru = Pu1 + Pu2;
    const wAvg = Ru / L;
    const wLeft = wAvg * (1 - (6 * ecc) / L);
    const wRight = wAvg * (1 + (6 * ecc) / L);
    const wSlope = (wRight - wLeft) / L;

    const upwardForce = x => wLeft * x + 0.5 * wSlope * x * x;
    const upwardMoment = x => 0.5 * wLeft * x * x + (1 / 6) * wSlope * x * x * x;

    // Bending moment & shear force along x in [0, L]
    const x1 = a1, x2 = a1 + S;
    const shearAt = (x, include1, include2) => upwardForce(x) - (include1 ? Pu1 : 0) - (include2 ? Pu2 : 0);
    const momentAt = x => {
      let m = upwardMoment(x);
      if(x > x1) m -= Pu1 * (x - x1);
      if(x > x2) m -= Pu2 * (x - x2);
      return m;
    };

    // Cantilever sagging moments at Col 1 left & Col 2 right faces (IS 456 beam sign: upward = sagging+)
    const mCant1 = momentAt(x1);
    const mCant2 = upwardMoment(L) - Pu1 * (L - x1) - Pu2 * (L - x2); // actually integrate from right end:
    // Calculate from right end at x2:
    const mCantRight = 0.5 * wRight * a2 * a2 - (1 / 6) * wSlope * a2 * a2 * a2;
    const MuSag = Math.max(Math.abs(mCant1), Math.abs(mCantRight));

    // Find max hogging (negative) moment between x1 and x2 via fine scan (200 steps)
    let MuHog = 0;
    let xHog = (x1 + x2) / 2;
    for(let i = 0; i <= 200; i++){
      const x = x1 + (S * i) / 200;
      const m = momentAt(x);
      if(m < MuHog){ MuHog = m; xHog = x; }
    }
    const MuHogAbs = Math.abs(MuHog);

    const dEff = Math.max(100, Df - base.cover - base.barDia);
    const flexTop = solveFlexSection(MuHogAbs, B * 1000, dEff, Df, base.fck, base.fy, base.barDia);
    const flexBot = solveFlexSection(MuSag, B * 1000, dEff, Df, base.fck, base.fy, base.barDia);

    // Transverse bending under heavier column strip (effective width = c + 2d or L/2)
    const cMaxM = Math.max(c1, c2) / 1000;
    const stripWidth = Math.min(L, cMaxM + 2 * (dEff / 1000));
    const PuMax = Math.max(Pu1, Pu2);
    const cantTrans = Math.max(0, (B - cMaxM) / 2);
    const wuTrans = PuMax / B; // kN/m across B
    const MuTrans = wuTrans * (cantTrans * cantTrans) / 2;
    const flexTrans = solveFlexSection(MuTrans, stripWidth * 1000, dEff - base.barDia, Df, base.fck, base.fy, base.barDia);

    // One-way shear at d from column faces (inner spans usually govern)
    const dM = dEff / 1000;
    const vCol1Right = Math.abs(shearAt(Math.min(x2, x1 + c1 / 2000 + dM), true, false));
    const vCol2Left  = Math.abs(shearAt(Math.max(x1, x2 - c2 / 2000 - dM), true, false));
    const vCol1Left  = Math.abs(shearAt(Math.max(0, x1 - c1 / 2000 - dM), false, false));
    const vCol2Right = Math.abs(shearAt(Math.min(L, x2 + c2 / 2000 + dM), true, true));
    const Vu1Max = Math.max(vCol1Right, vCol2Left, vCol1Left, vCol2Right);
    const tauV1 = (Vu1Max * 1000) / (B * 1000 * dEff);
    const tauC1 = shearKs(Df) * tauC(base.fck, Math.max(flexTop.ptProv, flexBot.ptProv));
    const oneWayOk = tauV1 <= tauC1 + 1e-6;

    // Two-way punching shear at Col 1 & Col 2
    const quAvg = wAvg / B;
    const p1Size = c1 + dEff, p2Size = c2 + dEff;
    const b01 = 4 * p1Size, b02 = 4 * p2Size;
    const Vu2_1 = Math.max(0, Pu1 - quAvg * (p1Size / 1000) ** 2);
    const Vu2_2 = Math.max(0, Pu2 - quAvg * (p2Size / 1000) ** 2);
    const tauV2 = Math.max((Vu2_1 * 1000) / (b01 * dEff), (Vu2_2 * 1000) / (b02 * dEff));
    const punch = punchingTauAllow(base.fck, 1.0);
    const twoWayOk = tauV2 <= punch.allow + 1e-6;

    const flexOk = flexTop.flexDepthOk && flexBot.flexDepthOk && flexTrans.flexDepthOk;
    const overallOk = bearingOk && flexOk && oneWayOk && twoWayOk;

    const checks = [
      { lbl: "Trapezoidal Bearing Pressure (≤ qa)", val: `${f(qMax,1)} kN/m² (${bearingOk?"OK":"FAIL"})`, sub: `q_min=${f(qMin,1)} kN/m² · Eccentricity e=${f(ecc,3)} m`, ok: bearingOk },
      { lbl: "Flexural Effective Depth (d vs d_req)", val: `d=${f(dEff,0)} mm (${flexOk?"OK":"FAIL"})`, sub: `d_req = ${f(Math.max(flexTop.dReqFlex, flexBot.dReqFlex),0)} mm (Hog & Sag)`, ok: flexOk },
      { lbl: "Longitudinal One-Way Shear (Table 19)", val: `${f(tauV1,3)} MPa (${oneWayOk?"OK":"FAIL"})`, sub: `Max Vu1=${f(Vu1Max,1)} kN · τc=${f(tauC1,3)} MPa`, ok: oneWayOk },
      { lbl: "Two-Way Punching Shear at Cols (Cl. 31.6)", val: `${f(tauV2,3)} MPa (${twoWayOk?"OK":"FAIL"})`, sub: `Allowable ks·τc = ${f(punch.allow,3)} MPa`, ok: twoWayOk },
      { lbl: "Resultant Alignment Offset", val: `e = ${f(Math.abs(ecc)*1000,0)} mm`, sub: `x_R=${f(xResultant,2)} m vs L/2=${f(L/2,2)} m`, ok: qMin >= 0 },
      { lbl: "Overall IS 456:2000 Check", val: overallOk ? "OK — PASS" : "REVISE SIZE / DEPTH", sub: `Hogging Mu = ${f(MuHogAbs,1)} kN·m at x=${f(xHog,2)} m`, ok: overallOk }
    ];

    const detailRows = [
      ["Long. Top Steel (Hogging)", `${f(MuHogAbs,2)} kN·m`, `${f(flexTop.AstReq,0)} mm²`, `${f(flexTop.AstMin,0)} mm²`, `Ø${base.barDia} @ ${flexTop.spc} mm c/c (${flexTop.nBars} bars, ${f(flexTop.ptProv,2)}%)`, flexTop.flexDepthOk],
      ["Long. Bottom Steel (Cantilever)", `${f(MuSag,2)} kN·m`, `${f(flexBot.AstReq,0)} mm²`, `${f(flexBot.AstMin,0)} mm²`, `Ø${base.barDia} @ ${flexBot.spc} mm c/c (${flexBot.nBars} bars, ${f(flexBot.ptProv,2)}%)`, flexBot.flexDepthOk],
      ["Transverse Col Strip Steel", `${f(MuTrans,2)} kN·m`, `${f(flexTrans.AstReq,0)} mm²`, `${f(flexTrans.AstMin,0)} mm²`, `Ø${base.barDia} @ ${flexTrans.spc} mm in ${f(stripWidth,2)} m band`, flexTrans.flexDepthOk],
      ["One-Way & Punching Shear", `${f(Vu1Max,1)} / ${f(Math.max(Vu2_1,Vu2_2),1)} kN`, `${f(tauV1,3)} / ${f(tauV2,3)} MPa`, `${f(tauC1,3)} / ${f(punch.allow,3)} MPa`, `Max τv vs Allowable (Cl. 34 & 31.6)`, oneWayOk && twoWayOk]
    ];

    const reportRows = [
      { lbl: "Design Code & Type", eq: "", val: "IS 456:2000 — Combined Footing", note: `M${f(base.fck,0)} / Fe${f(base.fy,0)}`, bold: true, under: true },
      { lbl: "Column Loads & Spacing", eq: "=", val: `P1=${f(P1,0)}, P2=${f(P2,0)} kN | S=${f(S,2)} m`, note: `c1=${c1}, c2=${c2} mm`, spacer: true },
      { lbl: "Provided Combined Footing Size", eq: "=", val: `${f(L,2)} × ${f(B,2)} m × ${Df} mm`, note: `a1=${f(a1,2)} m, a2=${f(a2,2)} m`, bold: true },
      { lbl: "Bearing Pressure (q_max / q_min)", eq: "=", val: `${f(qMax,2)} / ${f(qMin,2)} kN/m²`, note: `e=${f(ecc,3)} m · Safe qa=${f(base.qa,0)}`, bold: true, highlight: true },
      { lbl: "Max Hogging Moment (Between Cols)", eq: "=", val: `${f(MuHogAbs,2)} kN·m (at x=${f(xHog,2)} m)`, note: `Sagging cant. = ${f(MuSag,2)} kN·m` },
      { lbl: "Longitudinal Top Steel (Hogging)", eq: "=", val: `Ø${base.barDia} @ ${flexTop.spc} mm c/c`, note: `Ast=${f(flexTop.AstProv,0)} mm² (${flexTop.nBars} bars)`, bold: true, spacer: true },
      { lbl: "Longitudinal Bottom & Transverse Steel", eq: "=", val: `Ø${base.barDia} @ ${flexBot.spc} / ${flexTrans.spc} mm`, note: `Bot along L / Trans. band`, bold: true },
      { lbl: "Shear Checks (One-Way / Punching)", eq: "=", val: `${f(tauV1,3)} (${f(tauC1,3)}) / ${f(tauV2,3)} (${f(punch.allow,3)}) MPa`, note: (oneWayOk&&twoWayOk)?"Both OK":"FAIL — Increase Df", bold: true },
      { lbl: "Final IS 456:2000 Design Status", eq: "=", val: overallOk ? "OK — PASS" : "CHECK / REVISE", note: `d_eff = ${f(dEff,0)} mm`, bold: true, highlight: true }
    ];

    const sheetRows = [
      ["g", "1. Static Equilibrium & Soil Bearing (IS 456 Cl. 34.1)"],
      ["R, x̄", "Resultant Load & Centroid from Col 1", `R = ${f(P1,0)}+${f(P2,0)} = ${f(R,0)} kN; x̄ = P2·S/R`, `${f(R,0)} kN at ${f(xBar,3)} m`, "Statics"],
      ["e", "Resultant Eccentricity from L/2", `(a1 + x̄) − L/2 = ${f(xResultant,3)} − ${f(L/2,3)}`, `${f(ecc,3)} m`, "Geometry"],
      ["q_max", "Maximum Bearing Pressure (1.1·R)", `(1.1·R/BL)·(1 + 6|e|/L)`, `${f(qMax,2)} kN/m² (${bearingOk?"OK":"FAIL"})`, `≤ ${f(base.qa,0)} kN/m²`, "key"],
      ["g", "2. Longitudinal & Transverse Flexure (IS 456 Annex G)"],
      ["Mu,hog", "Max Hogging Moment Between Columns", `Upward factored net w = ${f(wAvg,1)} kN/m`, `${f(MuHogAbs,2)} kN·m`, "Beam action"],
      ["Mu,sag", "Max Cantilever Sagging Moment", `End projection a1=${f(a1,2)} m, a2=${f(a2,2)} m`, `${f(MuSag,2)} kN·m`, "Cl. 34.2.3"],
      ["Ast,top", "Top Longitudinal Rebar (Tension)", `Req ${f(flexTop.AstReq,0)} mm² across B=${f(B,2)} m`, `Ø${base.barDia} @ ${flexTop.spc} mm`, "Annex G", "key"],
      ["Ast,tr", "Transverse Steel under Col Strip", `Mu,tr = ${f(MuTrans,2)} kN·m in ${f(stripWidth,2)} m`, `Ø${base.barDia} @ ${flexTrans.spc} mm`, "Cl. 34.3.1"],
      ["g", "3. Shear Checks (IS 456 Table 19 & Cl. 31.6)"],
      ["τv1", "Max One-Way Shear at d from Faces", `Vu1 = ${f(Vu1Max,1)} kN vs τc = ${f(tauC1,3)} MPa`, `${f(tauV1,3)} MPa (${oneWayOk?"OK":"FAIL"})`, "Table 19"],
      ["τv2", "Max Two-Way Punching Shear at d/2", `Vu2 = ${f(Math.max(Vu2_1,Vu2_2),1)} kN vs ${f(punch.allow,3)} MPa`, `${f(tauV2,3)} MPa (${twoWayOk?"OK":"FAIL"})`, "Cl. 31.6", "key"]
    ];

    return {
      mode: "combined",
      L, B, Df, dEff, P1, P2, c1, c2, S, a1, a2, R, ecc, qMax, qMin,
      MuHogAbs, MuSag, flexTop, flexBot, flexTrans,
      tauV1, tauC1, tauV2, punch,
      overallOk,
      main1K: "Combined Footing Size",
      main1V: `${f(L,2)} × ${f(B,2)} m × ${Df} mm`,
      main1F: `Resultant offset e = ${f(ecc*1000,0)} mm · d = ${f(dEff,0)} mm`,
      main2K: "IS 456:2000 Design Status",
      main2V: overallOk ? "OK — PASS" : "CHECK / REVISE",
      main2F: `Bearing ${bearingOk?"OK":"FAIL"} · Hog/Sag ${flexOk?"OK":"FAIL"} · Shear ${oneWayOk&&twoWayOk?"OK":"FAIL"}`,
      sub1K: "Soil Pressure (Max / Min)",
      sub1V: `${f(qMax,1)} / ${f(qMin,1)} kN/m²`,
      sub2K: "Top / Bottom Rebar",
      sub2V: `Ø${base.barDia} @ ${flexTop.spc} / ${flexBot.spc} mm c/c`,
      checks, detailRows, reportRows, sheetRows
    };
  }

  /* ---------- 3. MAT / RAFT FOUNDATION (IS 456 & IS 2950) ---------- */
  function computeMat(base){
    const Lx = Math.max(3, +($("matLx")?.value || 18.0));
    const Ly = Math.max(3, +($("matLy")?.value || 14.0));
    const Sx = Math.max(1.5, +($("matSx")?.value || 5.5));
    const Sy = Math.max(1.5, +($("matSy")?.value || 4.5));
    const totalP = Math.max(50, +($("matTotalP")?.value || 18500));
    const maxColP = Math.max(20, +($("matMaxColP")?.value || 1950));
    const Mx = +($("matMx")?.value || 450);
    const My = +($("matMy")?.value || 600);
    const colC = Math.max(200, +($("matColSize")?.value || 500));
    const Df = Math.max(250, +($("matDepth")?.value || 650));
    const ksSoil = Math.max(2000, +($("matKs")?.value || 18000));

    const area = Lx * Ly;
    const Ptot = 1.10 * totalP; // incl. mat self-weight
    const qAvg = Ptot / area;
    const qMx = (6 * Math.abs(Mx)) / (Lx * Ly * Ly);
    const qMy = (6 * Math.abs(My)) / (Ly * Lx * Lx);
    const qMax = qAvg + qMx + qMy;
    const qMin = qAvg - qMx - qMy;
    const bearingOk = qMax <= base.qa + 1e-6 && qMin >= -1e-6;

    const quNet = (base.gamma * totalP) / area; // kN/m^2
    const dEff = Math.max(150, Df - base.cover - base.barDia);

    // IS 2950 Part 1 Rigid vs Flexible check (λ = [ks * B / (4 * Ec * I)]^(1/4))
    const Ec = 5000 * Math.sqrt(base.fck) * 1000; // kN/m^2 (IS 456 Cl. 6.2.3.1)
    const hM = Df / 1000;
    const Iunit = (1.0 * hM ** 3) / 12; // m^4 per m width
    const lambda = Math.pow(ksSoil / (4 * Ec * Iunit), 0.25);
    const spacingLim = 1.75 / lambda;
    const rigidOk = Math.max(Sx, Sy) <= spacingLim;

    // Continuous strip design moments per m width (IS 456 Cl. 31 / Flat Slab Strip analog)
    const quStrip = quNet * 1.0; // kN/m^2 on 1 m wide strip
    const MuNegX = (quStrip * Sx * Sx) / 10;
    const MuPosX = (quStrip * Sx * Sx) / 14;
    const MuNegY = (quStrip * Sy * Sy) / 10;
    const MuPosY = (quStrip * Sy * Sy) / 14;

    const flexXNeg = solveFlexSection(MuNegX, 1000, dEff, Df, base.fck, base.fy, base.barDia);
    const flexXPos = solveFlexSection(MuPosX, 1000, dEff, Df, base.fck, base.fy, base.barDia);
    const flexYNeg = solveFlexSection(MuNegY, 1000, dEff - base.barDia, Df, base.fck, base.fy, base.barDia);
    const flexYPos = solveFlexSection(MuPosY, 1000, dEff - base.barDia, Df, base.fck, base.fy, base.barDia);

    // One-way shear at d from critical column strip
    const Vu1 = quNet * Math.max(0, Math.max(Sx, Sy) / 2 - colC / 2000 - dEff / 1000);
    const tauV1 = (Vu1 * 1000) / (1000 * dEff);
    const tauC1 = shearKs(Df) * tauC(base.fck, Math.max(flexXNeg.ptProv, flexYNeg.ptProv));
    const oneWayOk = tauV1 <= tauC1 + 1e-6;

    // Two-way punching shear around heaviest interior column (IS 456 Cl. 31.6)
    const perimSide = colC + dEff;
    const b0 = 4 * perimSide;
    const Vu2 = Math.max(0, base.gamma * maxColP - quNet * (perimSide / 1000) ** 2);
    const tauV2 = (Vu2 * 1000) / (b0 * dEff);
    const punch = punchingTauAllow(base.fck, 1.0);
    const twoWayOk = tauV2 <= punch.allow + 1e-6;

    const flexOk = flexXNeg.flexDepthOk && flexYNeg.flexDepthOk;
    const overallOk = bearingOk && flexOk && oneWayOk && twoWayOk;

    const checks = [
      { lbl: "Mat Bearing Pressure (≤ qa)", val: `${f(qMax,1)} kN/m² (${bearingOk?"OK":"FAIL"})`, sub: `q_min=${f(qMin,1)} kN/m² · Safe qa=${f(base.qa,0)} kN/m²`, ok: bearingOk },
      { lbl: "Mat Rigid Strip Check (IS 2950 λ)", val: `${f(Math.max(Sx,Sy),2)} vs ${f(spacingLim,2)} m`, sub: rigidOk ? "Rigid mat assumption satisfied (≤ 1.75/λ)" : "Flexible mat — consider thicker Df", ok: rigidOk },
      { lbl: "Strip Flexural Depth (d vs d_req)", val: `d=${f(dEff,0)} mm (${flexOk?"OK":"FAIL"})`, sub: `d_req = ${f(Math.max(flexXNeg.dReqFlex, flexYNeg.dReqFlex),0)} mm`, ok: flexOk },
      { lbl: "One-Way Strip Shear (Table 19)", val: `${f(tauV1,3)} MPa (${oneWayOk?"OK":"FAIL"})`, sub: `Allowable τc = ${f(tauC1,3)} MPa`, ok: oneWayOk },
      { lbl: "Two-Way Column Punching Shear (Cl. 31.6)", val: `${f(tauV2,3)} MPa (${twoWayOk?"OK":"FAIL"})`, sub: `At P_max=${f(maxColP,0)} kN · Allow ${f(punch.allow,3)} MPa`, ok: twoWayOk },
      { lbl: "Overall IS 456:2000 Mat Check", val: overallOk ? "OK — PASS" : "REVISE THICKNESS", sub: `qu,net = ${f(quNet,1)} kN/m² · Mesh Ø${base.barDia}`, ok: overallOk }
    ];

    const detailRows = [
      ["X-Dir Top Mesh (Over Cols)", `${f(MuNegX,2)} kN·m/m`, `${f(flexXNeg.AstReq,0)} mm²/m`, `${f(flexXNeg.AstMin,0)} mm²/m`, `Ø${base.barDia} @ ${flexXNeg.spc} mm c/c (${f(flexXNeg.ptProv,2)}%)`, flexXNeg.flexDepthOk],
      ["X-Dir Bottom Mesh (Mid-Span)", `${f(MuPosX,2)} kN·m/m`, `${f(flexXPos.AstReq,0)} mm²/m`, `${f(flexXPos.AstMin,0)} mm²/m`, `Ø${base.barDia} @ ${flexXPos.spc} mm c/c (${f(flexXPos.ptProv,2)}%)`, flexXPos.flexDepthOk],
      ["Y-Dir Top & Bottom Mesh", `${f(MuNegY,2)} / ${f(MuPosY,2)}`, `${f(flexYNeg.AstReq,0)} / ${f(flexYPos.AstReq,0)}`, `${f(flexYNeg.AstMin,0)} mm²/m`, `Ø${base.barDia} @ ${flexYNeg.spc} / ${flexYPos.spc} mm c/c`, flexYNeg.flexDepthOk],
      ["Critical Column Punching (Cl. 31.6)", `${f(Vu2,1)} kN`, `${f(tauV2,3)} MPa`, `${f(punch.allow,3)} MPa`, `Col ${colC}×${colC} mm, b0=${f(b0,0)} mm`, twoWayOk]
    ];

    const reportRows = [
      { lbl: "Design Code & Type", eq: "", val: "IS 456:2000 & IS 2950 — Mat / Raft", note: `M${f(base.fck,0)} / Fe${f(base.fy,0)}`, bold: true, under: true },
      { lbl: "Mat Plan & Thickness", eq: "=", val: `${f(Lx,1)} × ${f(Ly,1)} m × ${Df} mm`, note: `Max spans ${f(Sx,1)}×${f(Sy,1)} m`, spacer: true },
      { lbl: "Total Service Load & Max Col Load", eq: "=", val: `ΣP=${f(totalP,0)} kN | Pmax=${f(maxColP,0)} kN`, note: `Mx=${f(Mx,0)}, My=${f(My,0)} kN·m` },
      { lbl: "Bearing Pressure (q_max / q_min)", eq: "=", val: `${f(qMax,2)} / ${f(qMin,2)} kN/m²`, note: `Safe qa = ${f(base.qa,0)} — ${bearingOk?"OK":"FAIL"}`, bold: true, highlight: true },
      { lbl: "Rigidity Characteristic (1.75 / λ)", eq: "=", val: `${f(spacingLim,2)} m (max span ${f(Math.max(Sx,Sy),2)} m)`, note: rigidOk?"Rigid Mat OK":"Flexible Check", spacer: true },
      { lbl: "X-Dir Top / Bottom Mesh (per m)", eq: "=", val: `Ø${base.barDia} @ ${flexXNeg.spc} / ${flexXPos.spc} mm`, note: `Mu = ${f(MuNegX,1)} / ${f(MuPosX,1)} kN·m/m`, bold: true },
      { lbl: "Y-Dir Top / Bottom Mesh (per m)", eq: "=", val: `Ø${base.barDia} @ ${flexYNeg.spc} / ${flexYPos.spc} mm`, note: `Mu = ${f(MuNegY,1)} / ${f(MuPosY,1)} kN·m/m`, bold: true },
      { lbl: "Punching Shear at Pmax (Cl. 31.6)", eq: "=", val: `${f(tauV2,3)} vs ${f(punch.allow,3)} MPa`, note: twoWayOk?"OK":"FAIL — Increase Df", bold: true },
      { lbl: "Final IS 456:2000 Design Status", eq: "=", val: overallOk ? "OK — PASS" : "CHECK / REVISE", note: `d_eff = ${f(dEff,0)} mm`, bold: true, highlight: true }
    ];

    const sheetRows = [
      ["g", "1. Bearing Pressure & Rigidity (IS 456 Cl. 34 & IS 2950)"],
      ["A_mat", "Total Mat Area & Factored qu", `Lx×Ly = ${f(area,1)} m²`, `qu = ${f(quNet,2)} kN/m²`, "Cl. 34.1"],
      ["q_max", "Max Soil Pressure incl. 10% SW & Moments", `(1.1·ΣP/A) + 6Mx/(Lx·Ly²) + 6My/(Ly·Lx²)`, `${f(qMax,2)} kN/m² (${bearingOk?"OK":"FAIL"})`, `≤ ${f(base.qa,0)} kN/m²`, "key"],
      ["λ", "Soil-Mat Characteristic Stiffness", `(ks / 4·Ec·I)^(1/4) where ks=${ksSoil} kN/m³`, `1.75/λ = ${f(spacingLim,2)} m`, "IS 2950 Pt.1"],
      ["g", "2. Continuous Strip Flexural Design (per m width)"],
      ["Mu,X", "X-Strip Moments (Top -qu·Sx²/10, Bot +/14)", `Sx = ${f(Sx,2)} m, d = ${f(dEff,0)} mm`, `${f(MuNegX,1)} / ${f(MuPosX,1)} kN·m/m`, "IS 456 Annex G"],
      ["Ast,X", "X-Direction Top & Bottom Rebar Mesh", `Min 0.12% = ${f(flexXNeg.AstMin,0)} mm²/m`, `Ø${base.barDia} @ ${flexXNeg.spc}/${flexXPos.spc} mm`, "Cl. 26.5.2.1", "key"],
      ["Ast,Y", "Y-Direction Top & Bottom Rebar Mesh", `Sy = ${f(Sy,2)} m, Mu = ${f(MuNegY,1)}/${f(MuPosY,1)}`, `Ø${base.barDia} @ ${flexYNeg.spc}/${flexYPos.spc} mm`, "Annex G", "key"],
      ["g", "3. Shear Checks at Critical Column (IS 456 Cl. 31.6)"],
      ["τv1", "One-Way Shear across Critical Strip", `Vu1 = ${f(Vu1,1)} kN vs τc = ${f(tauC1,3)} MPa`, `${f(tauV1,3)} MPa (${oneWayOk?"OK":"FAIL"})`, "Table 19"],
      ["τv2", "Two-Way Punching around Col (Pmax)", `Vu2 = ${f(Vu2,1)} kN on b0 = ${f(b0,0)} mm`, `${f(tauV2,3)} vs ${f(punch.allow,3)} MPa`, twoWayOk?"OK":"FAIL", "key"]
    ];

    return {
      mode: "mat",
      Lx, Ly, Sx, Sy, Df, dEff, colC, maxColP, totalP, qMax, qMin, quNet,
      spacingLim, rigidOk, flexXNeg, flexXPos, flexYNeg, flexYPos, tauV1, tauC1, tauV2, punch,
      overallOk,
      main1K: "Provided Mat Dimensions",
      main1V: `${f(Lx,1)} × ${f(Ly,1)} m × ${Df} mm`,
      main1F: `d_eff = ${f(dEff,0)} mm · Spans ${f(Sx,1)} × ${f(Sy,1)} m`,
      main2K: "IS 456:2000 Design Status",
      main2V: overallOk ? "OK — PASS" : "CHECK / REVISE",
      main2F: `Bearing ${bearingOk?"OK":"FAIL"} · Strip Flexure ${flexOk?"OK":"FAIL"} · Punching ${twoWayOk?"OK":"FAIL"}`,
      sub1K: "Mat Pressure (Max / Min)",
      sub1V: `${f(qMax,1)} / ${f(qMin,1)} kN/m²`,
      sub2K: "Top / Bottom Grid Mesh",
      sub2V: `X: Ø${base.barDia}@${flexXNeg.spc}/${flexXPos.spc} · Y: @${flexYNeg.spc}/${flexYPos.spc} mm`,
      checks, detailRows, reportRows, sheetRows
    };
  }

  /* ---------- 4. PILE & PILE CAP FOUNDATION (IS 456 & IS 2911) ---------- */
  function getPileCoords(n, S){
    const s = S / 1000; // meters
    if(n === 2) return [[-s/2, 0], [s/2, 0]];
    if(n === 3){
      const r = s / Math.sqrt(3);
      return [
        [0, r],
        [-s/2, -r/2],
        [s/2, -r/2]
      ];
    }
    if(n === 4) return [[-s/2, -s/2], [s/2, -s/2], [-s/2, s/2], [s/2, s/2]];
    if(n === 6) return [
      [-s, -s/2], [0, -s/2], [s, -s/2],
      [-s,  s/2], [0,  s/2], [s,  s/2]
    ];
    // 9 piles (3x3)
    const pts = [];
    for(let iy = -1; iy <= 1; iy++){
      for(let ix = -1; ix <= 1; ix++) pts.push([ix * s, iy * s]);
    }
    return pts;
  }

  function computePile(base){
    const np = +($("pileCount")?.value || 4);
    const Dp = Math.max(300, +($("pileDia")?.value || 500));
    const Sp = Math.max(2 * Dp, +($("pileSpacing")?.value || 1500));
    const Qsafe = Math.max(50, +($("pileQsafe")?.value || 750));
    const P = Math.max(20, +($("pileP")?.value || 2100));
    const Mx = +($("pileMx")?.value || 120);
    const My = +($("pileMy")?.value || 120);
    const colB = Math.max(200, +($("pileColB")?.value || 450));
    const colD = Math.max(200, +($("pileColD")?.value || 450));
    const Dcap = Math.max(350, +($("pileCapDepth")?.value || 750));
    const pileBarNum = Math.max(6, +($("pileBarNum")?.value || 8));
    const pileBarDia = Math.max(12, +($("pileBarDia")?.value || 16));

    const coords = getPileCoords(np, Sp);
    const xs = coords.map(c => c[0]), ys = coords.map(c => c[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);

    // Overhang past outermost pile edge = max(150 mm, Dp/2 + 150) -> total center-to-edge = Dp/2 + 150
    const overhang = (Dp / 2 + 150) / 1000;
    const Lcap = Number(((maxX - minX) + 2 * overhang).toFixed(2));
    const Bcap = Number(((maxY - minY) + 2 * overhang).toFixed(2));

    const capWt = Lcap * Bcap * (Dcap / 1000) * 25; // kN (25 kN/m^3 RC)
    const sumX2 = xs.reduce((a, v) => a + v * v, 0) || 1;
    const sumY2 = ys.reduce((a, v) => a + v * v, 0) || 1;

    const reactions = coords.map(([xi, yi]) => {
      const rxTerm = (Math.abs(My) > 0 && sumX2 > 1e-6) ? (My * xi) / sumX2 : 0;
      const ryTerm = (Math.abs(Mx) > 0 && sumY2 > 1e-6) ? (Mx * yi) / sumY2 : 0;
      return (P + capWt) / np + rxTerm + ryTerm;
    });
    const Rmax = Math.max(...reactions);
    const Rmin = Math.min(...reactions);
    const pileLoadOk = Rmax <= Qsafe + 1e-6 && Rmin >= -1e-6;
    const spacingOk = Sp >= 2.5 * Dp;

    // Pile structural short-column axial design per IS 456 Cl. 39.3 & IS 2911 (min 0.4% steel)
    const AgPile = (Math.PI * Dp * Dp) / 4;
    const AstPile = pileBarNum * (Math.PI * pileBarDia * pileBarDia) / 4;
    const ptPile = (100 * AstPile) / AgPile;
    const AcPile = AgPile - AstPile;
    const PuPileCap = (0.4 * base.fck * AcPile + 0.67 * base.fy * AstPile) / 1000; // kN
    const RuMax = base.gamma * Rmax;
    const pileStructOk = PuPileCap >= RuMax && ptPile >= 0.4 && pileBarNum >= 6;

    // Pile Cap Bending about X & Y faces of column (factored pile reactions)
    const dCap = Math.max(200, Dcap - Math.max(60, base.cover) - base.barDia);
    const cD = colD / 1000, cB = colB / 1000;
    let MuX = 0, MuY = 0;
    coords.forEach(([xi, yi], idx) => {
      const Ru = base.gamma * Math.max(0, reactions[idx]);
      if(xi > cD / 2) MuX += Ru * (xi - cD / 2);
      if(yi > cB / 2) MuY += Ru * (yi - cB / 2);
    });
    // Symmetry fallback if col center sits slightly shifted
    const MuXAlt = coords.reduce((a, [xi], idx) => a + (xi < -cD / 2 ? base.gamma * Math.max(0, reactions[idx]) * (-cD / 2 - xi) : 0), 0);
    const MuYAlt = coords.reduce((a, [, yi], idx) => a + (yi < -cB / 2 ? base.gamma * Math.max(0, reactions[idx]) * (-cB / 2 - yi) : 0), 0);
    MuX = Math.max(MuX, MuXAlt, RuMax * 0.15);
    MuY = np === 2 ? Math.max(MuY, 0) : Math.max(MuY, MuYAlt, RuMax * 0.15);

    const flexCapX = solveFlexSection(MuX, Bcap * 1000, dCap, Dcap, base.fck, base.fy, base.barDia);
    const flexCapY = solveFlexSection(MuY, Lcap * 1000, dCap - base.barDia, Dcap, base.fck, base.fy, base.barDia);

    // One-way shear in cap (IS 456 Cl. 34.2.4.1 & 34.2.4.2 enhancement when av < 2d)
    const xCrit1 = cD / 2 + dCap / 1000;
    const yCrit1 = cB / 2 + dCap / 1000;
    const pileRadiusM = Dp / 2000;
    let vuPosX = 0, vuNegX = 0, vuPosY = 0, vuNegY = 0;
    let minAv = 9999;
    const contribFrac = (distFromCenter, critDist) => {
      if(distFromCenter - pileRadiusM >= critDist) return 1.0;
      if(distFromCenter + pileRadiusM <= critDist) return 0.0;
      return (distFromCenter + pileRadiusM - critDist) / (2 * pileRadiusM);
    };
    coords.forEach(([xi, yi], idx) => {
      const Ru = base.gamma * Math.max(0, reactions[idx]);
      if(xi > cD / 2){
        minAv = Math.min(minAv, (xi - cD / 2) * 1000);
        vuPosX += Ru * contribFrac(xi, xCrit1);
      } else if(xi < -cD / 2){
        minAv = Math.min(minAv, (-cD / 2 - xi) * 1000);
        vuNegX += Ru * contribFrac(-xi, xCrit1);
      }
      if(yi > cB / 2){
        vuPosY += Ru * contribFrac(yi, yCrit1);
      } else if(yi < -cB / 2){
        vuNegY += Ru * contribFrac(-yi, yCrit1);
      }
    });
    const Vu1 = Math.max(vuPosX, vuNegX, vuPosY, vuNegY);
    const critWidthMm = (Math.max(vuPosY, vuNegY) > Math.max(vuPosX, vuNegX)) ? Lcap * 1000 : Bcap * 1000;
    const tauV1 = (Vu1 * 1000) / (critWidthMm * dCap);
    const baseTauC = tauC(base.fck, flexCapX.ptProv);
    const avFactor = (minAv < 2 * dCap && minAv > 100) ? Math.min(2.0, (2 * dCap) / minAv) : 1.0;
    const tauC1 = Math.min(0.62 * Math.sqrt(base.fck), baseTauC * avFactor);
    const oneWayOk = tauV1 <= tauC1 + 1e-6;

    // Two-way punching shear around column & around corner pile (Cl. 31.6)
    const b0Col = 2 * ((colB + dCap) + (colD + dCap));
    const tauV2Col = (base.gamma * P * 1000) / (b0Col * dCap);
    const punchCol = punchingTauAllow(base.fck, Math.min(colB, colD) / Math.max(colB, colD));

    const b0Pile = Math.PI * (Dp + dCap);
    const tauV2Pile = (RuMax * 1000) / (b0Pile * dCap);
    const punchPile = punchingTauAllow(base.fck, 1.0);
    const twoWayOk = tauV2Col <= punchCol.allow + 1e-6 && tauV2Pile <= punchPile.allow + 1e-6;

    const flexOk = flexCapX.flexDepthOk && flexCapY.flexDepthOk;
    const overallOk = pileLoadOk && spacingOk && pileStructOk && flexOk && oneWayOk && twoWayOk;

    const checks = [
      { lbl: "Max Pile Reaction (≤ Q_safe)", val: `${f(Rmax,1)} kN (${pileLoadOk?"OK":"FAIL"})`, sub: `R_min=${f(Rmin,1)} kN · Safe Q=${f(Qsafe,0)} kN · Sp=${Sp} mm (${spacingOk?"≥2.5Dp":"<2.5Dp"})`, ok: pileLoadOk && spacingOk },
      { lbl: "Pile Structural Capacity (Cl. 39.3)", val: `${f(PuPileCap,0)} vs ${f(RuMax,0)} kN (${pileStructOk?"OK":"FAIL"})`, sub: `Ø${Dp} mm: ${pileBarNum}-Ø${pileBarDia} (${f(ptPile,2)}% ≥ 0.40%)`, ok: pileStructOk },
      { lbl: "Pile Cap Flexure Depth (d vs d_req)", val: `d=${f(dCap,0)} mm (${flexOk?"OK":"FAIL"})`, sub: `d_req = ${f(Math.max(flexCapX.dReqFlex, flexCapY.dReqFlex),0)} mm`, ok: flexOk },
      { lbl: "Cap One-Way Shear (Cl. 34.2.4)", val: `${f(tauV1,3)} MPa (${oneWayOk?"OK":"FAIL"})`, sub: `Allowable τc = ${f(tauC1,3)} MPa (av factor ${f(avFactor,2)})`, ok: oneWayOk },
      { lbl: "Cap Punching Shear (Col / Pile)", val: `${f(Math.max(tauV2Col,tauV2Pile),3)} MPa (${twoWayOk?"OK":"FAIL"})`, sub: `Col ${f(tauV2Col,2)} / Pile ${f(tauV2Pile,2)} vs ${f(punchCol.allow,2)} MPa`, ok: twoWayOk },
      { lbl: "Overall IS 456 & IS 2911 Check", val: overallOk ? "OK — PASS" : "REVISE GROUP / CAP", sub: `Cap ${f(Lcap,2)}×${f(Bcap,2)} m × ${Dcap} mm`, ok: overallOk }
    ];

    const detailRows = [
      ["Pile Section (IS 456 Cl. 39.3)", `Ru = ${f(RuMax,1)} kN`, `Pu = ${f(PuPileCap,0)} kN`, `0.40% min`, `Ø${Dp} mm · ${pileBarNum}-Ø${pileBarDia} (${f(ptPile,2)}%) + Ø8 spiral`, pileStructOk],
      ["Cap Bottom Steel (X-Dir)", `${f(MuX,2)} kN·m`, `${f(flexCapX.AstReq,0)} mm²`, `${f(flexCapX.AstMin,0)} mm²`, `Ø${base.barDia} @ ${flexCapX.spc} mm c/c (${flexCapX.nBars} bars)`, flexCapX.flexDepthOk],
      ["Cap Bottom Steel (Y-Dir)", `${f(MuY,2)} kN·m`, `${f(flexCapY.AstReq,0)} mm²`, `${f(flexCapY.AstMin,0)} mm²`, `Ø${base.barDia} @ ${flexCapY.spc} mm c/c (${flexCapY.nBars} bars)`, flexCapY.flexDepthOk],
      ["Cap Punching (Col / Pile)", `${f(base.gamma*P,0)} / ${f(RuMax,0)} kN`, `${f(tauV2Col,3)} / ${f(tauV2Pile,3)} MPa`, `${f(punchCol.allow,3)} / ${f(punchPile.allow,3)} MPa`, `b0,col=${f(b0Col,0)}, b0,pile=${f(b0Pile,0)} mm`, twoWayOk]
    ];

    const reportRows = [
      { lbl: "Design Code & Type", eq: "", val: "IS 456:2000 & IS 2911 — Pile Foundation", note: `M${f(base.fck,0)} / Fe${f(base.fy,0)}`, bold: true, under: true },
      { lbl: "Pile Group & Spacing", eq: "=", val: `${np} Piles · Ø${Dp} mm @ ${Sp} mm c/c`, note: `${f(Sp/Dp,2)}·Dp (≥ 2.5·Dp)`, spacer: true },
      { lbl: "Provided Pile Cap Dimensions", eq: "=", val: `${f(Lcap,2)} × ${f(Bcap,2)} m × ${Dcap} mm`, note: `Cap wt = ${f(capWt,1)} kN`, bold: true },
      { lbl: "Pile Reactions (R_max / R_min)", eq: "=", val: `${f(Rmax,1)} / ${f(Rmin,1)} kN`, note: `Safe Q = ${f(Qsafe,0)} kN — ${pileLoadOk?"OK":"FAIL"}`, bold: true, highlight: true },
      { lbl: "Pile Structural Capacity (Cl. 39.3)", eq: "=", val: `${f(PuPileCap,0)} kN ≥ Ru=${f(RuMax,0)} kN`, note: `${pileBarNum}-Ø${pileBarDia} (${f(ptPile,2)}%)`, spacer: true },
      { lbl: "Cap Reinforcement (X / Y)", eq: "=", val: `Ø${base.barDia} @ ${flexCapX.spc} / ${flexCapY.spc} mm c/c`, note: `Mu = ${f(MuX,1)} / ${f(MuY,1)} kN·m`, bold: true },
      { lbl: "Cap Shear (1-Way / Punching)", eq: "=", val: `${f(tauV1,3)} (${f(tauC1,3)}) / ${f(Math.max(tauV2Col,tauV2Pile),3)} MPa`, note: (oneWayOk&&twoWayOk)?"OK":"FAIL — Increase Dcap", bold: true },
      { lbl: "Final IS 456:2000 Design Status", eq: "=", val: overallOk ? "OK — PASS" : "CHECK / REVISE", note: `d_cap = ${f(dCap,0)} mm`, bold: true, highlight: true }
    ];

    const sheetRows = [
      ["g", "1. Pile Group Reaction & Layout (IS 2911 & IS 456)"],
      ["Lcap×Bcap", "Pile Cap Dimensions", `Outermost pile + overhang (${f(overhang*1000,0)} mm)`, `${f(Lcap,2)} × ${f(Bcap,2)} × ${Dcap} mm`, "IS 2911 Pt.1"],
      ["R_max", "Maximum Pile Axial Reaction", `(P+Wcap)/n ± My·x/Σx² ± Mx·y/Σy²`, `${f(Rmax,2)} kN (${pileLoadOk?"OK":"FAIL"})`, `≤ ${f(Qsafe,0)} kN`, "key"],
      ["g", "2. Structural Design of Concrete Pile (IS 456 Cl. 39.3)"],
      ["Pu,pile", "Short Column Axial Capacity of Pile", `0.4·fck·Ac + 0.67·fy·Asc (${pileBarNum}-Ø${pileBarDia})`, `${f(PuPileCap,1)} kN ≥ ${f(RuMax,1)} kN`, pileStructOk?"OK":"FAIL", "key"],
      ["g", "3. Pile Cap Flexure & Shear (IS 456 Cl. 34 & Cl. 31.6)"],
      ["Mu,X/Y", "Factored Bending Moments at Col Face", `Σ (Ru,i × lever arm beyond col face)`, `${f(MuX,1)} / ${f(MuY,1)} kN·m`, "Cl. 34.2.3"],
      ["Ast,X/Y", "Cap Bottom Mesh (Min 0.12% Cl. 26.5.2.1)", `Req ${f(flexCapX.AstReq,0)} / ${f(flexCapY.AstReq,0)} mm²`, `Ø${base.barDia} @ ${flexCapX.spc}/${flexCapY.spc} mm`, "Annex G", "key"],
      ["τv1", "Cap One-Way Shear (Cl. 34.2.4.2 av/d)", `Enhanced τc = ${f(avFactor,2)}·τc = ${f(tauC1,3)} MPa`, `${f(tauV1,3)} MPa (${oneWayOk?"OK":"FAIL"})`, "Cl. 34.2.4"],
      ["τv2", "Cap Punching Shear (Col & Corner Pile)", `Col ${f(tauV2Col,3)}, Pile ${f(tauV2Pile,3)} vs ${f(punchCol.allow,3)} MPa`, `${f(Math.max(tauV2Col,tauV2Pile),3)} MPa`, twoWayOk?"OK":"FAIL", "key"]
    ];

    return {
      mode: "pile",
      np, Dp, Sp, Lcap, Bcap, Dcap, dCap, colB, colD, coords, reactions, P, Rmax, Rmin, Qsafe,
      PuPileCap, RuMax, pileBarNum, pileBarDia, ptPile, flexCapX, flexCapY, tauV1, tauC1, tauV2Col, tauV2Pile, punchCol,
      overallOk,
      main1K: `${np}-Pile Cap & Pile Size`,
      main1V: `${f(Lcap,2)} × ${f(Bcap,2)} m × ${Dcap} mm`,
      main1F: `${np} × Ø${Dp} mm @ ${Sp} mm c/c · d = ${f(dCap,0)} mm`,
      main2K: "IS 456 & IS 2911 Status",
      main2V: overallOk ? "OK — PASS" : "CHECK / REVISE",
      main2F: `Pile Load ${pileLoadOk?"OK":"FAIL"} · Pile Sec ${pileStructOk?"OK":"FAIL"} · Cap ${flexOk&&oneWayOk&&twoWayOk?"OK":"FAIL"}`,
      sub1K: "Max / Min Pile Reaction",
      sub1V: `${f(Rmax,1)} / ${f(Rmin,1)} kN (Safe ${f(Qsafe,0)})`,
      sub2K: "Cap Mesh & Pile Steel",
      sub2V: `Cap Ø${base.barDia}@${flexCapX.spc} mm | Pile ${pileBarNum}-Ø${pileBarDia}`,
      checks, detailRows, reportRows, sheetRows
    };
  }

  /* ---------- Interactive SVG Plan & Section Schematic ---------- */
  function renderFdnDiagram(base, r){
    const svg = $("fdnDiagram");
    if(!svg) return;

    const arrow = (x1, y1, x2, y2, col="#0f5669") => {
      const a = Math.atan2(y2 - y1, x2 - x1);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="1.6"/>`
        + `<polygon points="${x2},${y2} ${x2-6*Math.cos(a-0.45)},${y2-6*Math.sin(a-0.45)} ${x2-6*Math.cos(a+0.45)},${y2-6*Math.sin(a+0.45)}" fill="${col}"/>`;
    };

    let planSvg = "";
    let secSvg = "";

    if(r.mode === "isolated"){
      const pX = 35, pY = 36, pW = 290, pH = 220;
      const sc = Math.min(pW / r.L, pH / r.B) * 0.85;
      const rw = r.L * sc, rh = r.B * sc;
      const cx = pX + pW / 2, cy = pY + pH / 2;
      const cw = (r.colD / 1000) * sc, ch = (r.colB / 1000) * sc;
      const pd = (r.dEff / 1000) * sc;
      planSvg = `
        <text x="20" y="20" font-size="12" font-weight="700" fill="#0f172a">Plan — Isolated Footing (${f(r.L,2)} × ${f(r.B,2)} m)</text>
        <rect x="${cx-rw/2}" y="${cy-rh/2}" width="${rw}" height="${rh}" fill="#f8fafc" stroke="#0f172a" stroke-width="1.8"/>
        <!-- Two-way punching perimeter d/2 -->
        <rect x="${cx-(cw+pd)/2}" y="${cy-(ch+pd)/2}" width="${cw+pd}" height="${ch+pd}" fill="none" stroke="#c2410c" stroke-dasharray="5 3" stroke-width="1.4"/>
        <!-- One-way shear line at d -->
        <line x1="${cx+cw/2+pd}" y1="${cy-rh/2}" x2="${cx+cw/2+pd}" y2="${cy+rh/2}" stroke="#0f5669" stroke-dasharray="4 3" stroke-width="1.4"/>
        <!-- Column -->
        <rect x="${cx-cw/2}" y="${cy-ch/2}" width="${cw}" height="${ch}" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.5"/>
        <text x="${cx}" y="${rh/2+cy+16}" text-anchor="middle" font-size="11" font-weight="600" fill="#0f172a">L = ${f(r.L,2)} m (Ø${base.barDia} @ ${r.flexL.spc} mm)</text>
        <text x="${cx+rw/2+8}" y="${cy}" font-size="11" font-weight="600" fill="#0f172a">B = ${f(r.B,2)} m</text>
        <text x="20" y="294" font-size="10.5" fill="#c2410c">- - - d/2 Punching perimeter (b0=${f(r.b0,0)} mm)</text>
        <text x="20" y="278" font-size="10.5" fill="#0f5669">- - - One-way shear plane at d = ${f(r.dEff,0)} mm</text>
      `;
      secSvg = `
        <text x="395" y="20" font-size="12" font-weight="700" fill="#0f172a">Section Elevation &amp; Bearing (IS 456 Cl. 34)</text>
        ${arrow(555, 42, 555, 86, "#0f5669")}
        <text x="564" y="64" font-size="11" font-weight="700" fill="#0f5669">P = ${f(r.P,0)} kN</text>
        <rect x="535" y="88" width="40" height="72" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.6"/>
        <rect x="415" y="160" width="280" height="62" fill="#f8fafc" stroke="#0f172a" stroke-width="1.8"/>
        <!-- Bottom main steel -->
        <line x1="422" y1="210" x2="688" y2="210" stroke="#0f5669" stroke-width="2.4"/>
        <!-- Upward soil pressure -->
        ${arrow(435, 258, 435, 224, "#15803d")}
        ${arrow(495, 258, 495, 224, "#15803d")}
        ${arrow(555, 258, 555, 224, "#15803d")}
        ${arrow(615, 258, 615, 224, "#15803d")}
        ${arrow(675, 258, 675, 224, "#15803d")}
        <line x1="415" y1="258" x2="695" y2="258" stroke="#15803d" stroke-width="1.4"/>
        <text x="555" y="275" text-anchor="middle" font-size="11" font-weight="600" fill="#15803d">q_max = ${f(r.qMax,1)} kN/m² (Safe ${f(base.qa,0)})</text>
        <text x="555" y="294" text-anchor="middle" font-size="11" font-weight="600" fill="#0f172a">Df = ${r.Df} mm · d = ${f(r.dEff,0)} mm · Bot Ø${base.barDia}@${r.flexL.spc}/${r.flexB.spc} mm</text>
      `;
    } else if(r.mode === "combined"){
      const ox = 30, oy = 46, bw = 310;
      const sc = bw / r.L;
      const bh = Math.min(180, Math.max(70, r.B * sc));
      const x1Px = ox + r.a1 * sc;
      const x2Px = ox + (r.a1 + r.S) * sc;
      const c1Px = Math.max(14, (r.c1 / 1000) * sc);
      const c2Px = Math.max(14, (r.c2 / 1000) * sc);
      const cy = 148;
      planSvg = `
        <text x="20" y="20" font-size="12" font-weight="700" fill="#0f172a">Plan — Combined Footing (${f(r.L,2)} × ${f(r.B,2)} m)</text>
        <rect x="${ox}" y="${cy-bh/2}" width="${bw}" height="${bh}" fill="#f8fafc" stroke="#0f172a" stroke-width="1.8"/>
        <rect x="${x1Px-c1Px/2}" y="${cy-c1Px/2}" width="${c1Px}" height="${c1Px}" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.5"/>
        <rect x="${x2Px-c2Px/2}" y="${cy-c2Px/2}" width="${c2Px}" height="${c2Px}" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.5"/>
        <text x="${x1Px}" y="${cy-c1Px/2-6}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0f5669">C1 (${f(r.P1,0)} kN)</text>
        <text x="${x2Px}" y="${cy-c2Px/2-6}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0f5669">C2 (${f(r.P2,0)} kN)</text>
        <text x="${ox+bw/2}" y="${cy+bh/2+18}" text-anchor="middle" font-size="11" font-weight="600" fill="#0f172a">a1=${f(r.a1,2)} | S=${f(r.S,2)} m | a2=${f(r.a2,2)} m (L=${f(r.L,2)} m)</text>
        <text x="20" y="294" font-size="10.5" fill="#475569">Resultant offset e = ${f(r.ecc,3)} m · Width B = ${f(r.B,2)} m</text>
      `;
      secSvg = `
        <text x="395" y="20" font-size="12" font-weight="700" fill="#0f172a">Longitudinal Section — Hogging &amp; Sagging Rebar</text>
        ${arrow(465, 44, 465, 86, "#0f5669")}
        ${arrow(635, 44, 635, 86, "#0f5669")}
        <rect x="450" y="88" width="30" height="72" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.5"/>
        <rect x="618" y="88" width="34" height="72" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.5"/>
        <rect x="405" y="160" width="300" height="58" fill="#f8fafc" stroke="#0f172a" stroke-width="1.8"/>
        <!-- Top Hogging Steel -->
        <line x1="415" y1="170" x2="695" y2="170" stroke="#c2410c" stroke-width="2.4"/>
        <!-- Bottom Cantilever Steel -->
        <line x1="415" y1="208" x2="695" y2="208" stroke="#0f5669" stroke-width="2.4"/>
        <text x="555" y="242" text-anchor="middle" font-size="10.5" font-weight="600" fill="#c2410c">Top (Hogging ${f(r.MuHogAbs,1)} kN·m): Ø${base.barDia}@${r.flexTop.spc} mm</text>
        <text x="555" y="260" text-anchor="middle" font-size="10.5" font-weight="600" fill="#0f5669">Bottom (Sagging ${f(r.MuSag,1)} kN·m): Ø${base.barDia}@${r.flexBot.spc} mm</text>
        <text x="555" y="278" text-anchor="middle" font-size="10.5" font-weight="600" fill="#15803d">q_max/q_min = ${f(r.qMax,1)}/${f(r.qMin,1)} kN/m² · Df = ${r.Df} mm</text>
      `;
    } else if(r.mode === "mat"){
      const ox = 36, oy = 46, maxW = 290, maxH = 200;
      const sc = Math.min(maxW / r.Lx, maxH / r.Ly);
      const rw = r.Lx * sc, rh = r.Ly * sc;
      const cx = ox + maxW / 2, cy = oy + maxH / 2;
      const colsX = Math.max(2, Math.min(5, Math.round(r.Lx / r.Sx) + 1));
      const colsY = Math.max(2, Math.min(5, Math.round(r.Ly / r.Sy) + 1));
      let colRects = "";
      for(let ix = 0; ix < colsX; ix++){
        for(let iy = 0; iy < colsY; iy++){
          const px = (cx - rw / 2 + 18) + (rw - 36) * (ix / (colsX - 1));
          const py = (cy - rh / 2 + 18) + (rh - 36) * (iy / (colsY - 1));
          colRects += `<rect x="${px-5}" y="${py-5}" width="10" height="10" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.2"/>`;
        }
      }
      planSvg = `
        <text x="20" y="20" font-size="12" font-weight="700" fill="#0f172a">Mat / Raft Plan (${f(r.Lx,1)} × ${f(r.Ly,1)} m)</text>
        <rect x="${cx-rw/2}" y="${cy-rh/2}" width="${rw}" height="${rh}" fill="#f8fafc" stroke="#0f172a" stroke-width="1.8"/>
        ${colRects}
        <text x="${cx}" y="${cy+rh/2+18}" text-anchor="middle" font-size="11" font-weight="600" fill="#0f172a">Lx = ${f(r.Lx,1)} m (Bay Sx = ${f(r.Sx,1)} m)</text>
        <text x="20" y="294" font-size="10.5" fill="#0f5669">Pmax col punch check: ${f(r.tauV2,3)} vs ${f(r.punch.allow,3)} MPa</text>
      `;
      secSvg = `
        <text x="395" y="20" font-size="12" font-weight="700" fill="#0f172a">Mat Strip Section (Top &amp; Bottom Mesh)</text>
        <rect x="442" y="84" width="28" height="72" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.5"/>
        <rect x="625" y="84" width="28" height="72" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.5"/>
        <rect x="405" y="156" width="295" height="60" fill="#f8fafc" stroke="#0f172a" stroke-width="1.8"/>
        <line x1="414" y1="166" x2="692" y2="166" stroke="#c2410c" stroke-width="2.2"/>
        <line x1="414" y1="206" x2="692" y2="206" stroke="#0f5669" stroke-width="2.2"/>
        ${arrow(440, 250, 440, 218, "#15803d")}
        ${arrow(552, 250, 552, 218, "#15803d")}
        ${arrow(665, 250, 665, 218, "#15803d")}
        <text x="552" y="266" text-anchor="middle" font-size="10.5" font-weight="600" fill="#0f172a">X Mesh: Ø${base.barDia}@${r.flexXNeg.spc} (Top) / @${r.flexXPos.spc} (Bot)</text>
        <text x="552" y="284" text-anchor="middle" font-size="10.5" font-weight="600" fill="#15803d">Y Mesh: Ø${base.barDia}@${r.flexYNeg.spc}/${r.flexYPos.spc} mm · Df=${r.Df} mm</text>
      `;
    } else {
      // Pile Cap Plan & Elevation
      const cx = 180, cy = 148, maxBox = 205;
      const sc = Math.min(maxBox / r.Lcap, maxBox / r.Bcap);
      const cw = r.Lcap * sc, ch = r.Bcap * sc;
      const pr = Math.max(8, (r.Dp / 2000) * sc);
      const colW = Math.max(12, (r.colD / 1000) * sc);
      const colH = Math.max(12, (r.colB / 1000) * sc);
      const pilesSvg = r.coords.map(([xi, yi], idx) => {
        const px = cx + xi * sc;
        const py = cy - yi * sc;
        return `<circle cx="${px}" cy="${py}" r="${pr}" fill="#e2e8f0" stroke="#0f5669" stroke-width="1.6"/>`
          + `<text x="${px}" y="${py+3.5}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0f172a">P${idx+1}</text>`;
      }).join("");
      planSvg = `
        <text x="20" y="20" font-size="12" font-weight="700" fill="#0f172a">Pile Cap Plan — ${r.np} Piles (${f(r.Lcap,2)} × ${f(r.Bcap,2)} m)</text>
        <rect x="${cx-cw/2}" y="${cy-ch/2}" width="${cw}" height="${ch}" fill="#f8fafc" stroke="#0f172a" stroke-width="1.8"/>
        ${pilesSvg}
        <rect x="${cx-colW/2}" y="${cy-colH/2}" width="${colW}" height="${colH}" fill="#94a3b8" fill-opacity="0.7" stroke="#0f172a" stroke-width="1.5"/>
        <text x="${cx}" y="${cy+ch/2+18}" text-anchor="middle" font-size="11" font-weight="600" fill="#0f172a">Lcap=${f(r.Lcap,2)} m · Spacing=${r.Sp} mm · Ø${r.Dp} mm</text>
        <text x="20" y="294" font-size="10.5" fill="#0f5669">R_max = ${f(r.Rmax,1)} kN (Safe Q = ${f(r.Qsafe,0)} kN)</text>
      `;
      secSvg = `
        <text x="395" y="20" font-size="12" font-weight="700" fill="#0f172a">Pile Cap &amp; Pile Elevation (IS 456 / IS 2911)</text>
        ${arrow(555, 42, 555, 76, "#0f5669")}
        <rect x="536" y="78" width="38" height="44" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.5"/>
        <rect x="425" y="122" width="260" height="58" fill="#f8fafc" stroke="#0f172a" stroke-width="1.8"/>
        <line x1="433" y1="170" x2="677" y2="170" stroke="#0f5669" stroke-width="2.4"/>
        <!-- Two representative piles -->
        <rect x="462" y="180" width="32" height="72" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.5"/>
        <rect x="616" y="180" width="32" height="72" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.5"/>
        <line x1="468" y1="164" x2="468" y2="246" stroke="#c2410c" stroke-width="1.5"/>
        <line x1="488" y1="164" x2="488" y2="246" stroke="#c2410c" stroke-width="1.5"/>
        <line x1="622" y1="164" x2="622" y2="246" stroke="#c2410c" stroke-width="1.5"/>
        <line x1="642" y1="164" x2="642" y2="246" stroke="#c2410c" stroke-width="1.5"/>
        <text x="555" y="274" text-anchor="middle" font-size="10.5" font-weight="600" fill="#0f172a">Cap Depth Dcap=${r.Dcap} mm (d=${f(r.dCap,0)} mm) · Bot Ø${base.barDia}@${r.flexCapX.spc} mm</text>
        <text x="555" y="292" text-anchor="middle" font-size="10.5" font-weight="600" fill="#c2410c">Pile Ø${r.Dp} mm · ${r.pileBarNum}-Ø${r.pileBarDia} (${f(r.ptPile,2)}%) · Pu=${f(r.PuPileCap,0)} kN</text>
      `;
    }

    const badgeBg = r.overallOk ? "#dcfce7" : "#fee2e2";
    const badgeFg = r.overallOk ? "#15803d" : "#b91c1c";
    const badgeTxt = r.overallOk ? "IS 456: PASS" : "REVISE";
    const badgeSvg = `<rect x="646" y="7" width="84" height="20" rx="10" fill="${badgeBg}"/><text x="688" y="21" text-anchor="middle" font-size="10.5" font-weight="700" fill="${badgeFg}">${badgeTxt}</text>`;
    svg.innerHTML = `<line x1="372" y1="12" x2="372" y2="298" stroke="#cbd5e1" stroke-width="1"/>` + planSvg + secSvg + badgeSvg;
  }

  function renderFdnDocRows(rows){
    return rows.map(row => {
      const cls = ["doc-row", row.bold?"bold":"", row.under?"under":"", row.highlight?"highlight":"", row.spacer?"spacer":""].filter(Boolean).join(" ");
      return `<div class="${cls}"><span class="doc-lbl">${esc(row.lbl)}</span><span class="doc-eq">${esc(row.eq)}</span><span class="doc-val">${esc(row.val)}</span><span class="doc-note">${esc(row.note)}</span></div>`;
    }).join("");
  }

  /* ---------- Isolated Footing Column Schedule (Scoped to Active Building) ---------- */
  function saveIsoSchedule(){
    // Persisted inside the active authenticated user's Building Vault on the server
  }

  function loadIsoSchedule(){
    // Hydrated cleanly from the active user's selected building via FoundationCalc.setState
  }

  function normalizeIsoItems(rawItems){
    if(!Array.isArray(rawItems)) return [];
    return rawItems.slice(0, 100).map((it, idx) => ({
      id: Number(it.id) || (idx + 1),
      label: String(it.label || `C${idx+1} / F${idx+1}`).slice(0, 40),
      colB: Math.max(150, +it.colB || 400),
      colD: Math.max(150, +it.colD || 400),
      P: Math.max(1, +it.P || 900),
      Mx: +it.Mx || 0,
      My: +it.My || 0,
      L: Math.max(0.5, +it.L || 2.8),
      B: Math.max(0.5, +it.B || 2.8),
      Df: Math.max(150, +it.Df || 550)
    }));
  }

  function suggestNextIsoLabel(){
    let maxN = isoSchedule.length;
    isoSchedule.forEach(item => {
      const m = String(item.label || "").match(/(\d+)/g);
      if(m) m.forEach(num => { const v = +num; if(v > maxN && v < 1000) maxN = v; });
    });
    const nextN = maxN + 1;
    return `C${nextN} / F${nextN}`;
  }

  function solveIsoAutoSize(base, inp){
    const P = Math.max(10, +inp.P || 900);
    const reqArea = (1.10 * P) / base.qa;
    let side = Math.max(1.0, Math.ceil(Math.sqrt(reqArea) * 10) / 10);
    while(side <= 12.0){
      const resBear = computeIsolatedCore(base, { ...inp, L: side, B: side });
      if(resBear.bearingOk) break;
      side = Number((side + 0.1).toFixed(2));
    }
    const minD = solveMinIsoDepth(base, { ...inp, L: side, B: side });
    let depth = Math.max(300, Math.ceil(minD / 25) * 25);
    while(depth <= 2500){
      const chk = computeIsolatedCore(base, { ...inp, L: side, B: side, Df: depth });
      if(chk.flexOk && chk.oneWayOk && chk.twoWayOk) break;
      depth += 25;
    }
    return { L: side, B: side, Df: depth, minDepthReq: minD };
  }

  function loadIsoRowIntoEditor(row){
    if(!row) return;
    if($("isoColLabel")) $("isoColLabel").value = row.label;
    if($("isoColB")) $("isoColB").value = String(row.colB);
    if($("isoColD")) $("isoColD").value = String(row.colD);
    if($("isoP")) $("isoP").value = String(row.P);
    if($("isoMx")) $("isoMx").value = String(row.Mx);
    if($("isoMy")) $("isoMy").value = String(row.My);
    if($("isoL")) $("isoL").value = Number(row.L).toFixed(2);
    if($("isoB")) $("isoB").value = Number(row.B).toFixed(2);
    if($("isoDepth")) $("isoDepth").value = String(row.Df);
    activeIsoRowId = row.id;
    saveIsoSchedule();
    updateFdn();
  }

  function renderIsoSummaryStrip(base){
    const strip = $("fdnIsoSummaryStrip");
    if(!strip) return;
    if(activeFdnType !== "isolated" || !isoSchedule.length){
      strip.hidden = true;
      strip.innerHTML = "";
      return;
    }
    let passCount = 0;
    let maxP = 0;
    let maxQ = 0;
    isoSchedule.forEach(item => {
      const res = computeIsolated(base, item);
      if(res.overallOk) passCount++;
      if(item.P > maxP) maxP = item.P;
      if(res.qMax > maxQ) maxQ = res.qMax;
    });
    const failCount = isoSchedule.length - passCount;
    strip.hidden = false;
    strip.innerHTML = `<span>Stored Columns: <b>${isoSchedule.length}</b></span>`
      + `<span>Passing: <b class="ok">${passCount}</b></span>`
      + `<span>Revise: <b class="${failCount ? "fail" : ""}">${failCount}</b></span>`
      + `<span>Peak Load P: <b>${f(maxP,0)} kN</b></span>`
      + `<span>Peak Bearing q<sub>max</sub>: <b class="${maxQ <= base.qa ? "ok" : "fail"}">${f(maxQ,1)} / ${f(base.qa,0)} kN/m²</b></span>`;
  }

  function renderIsoReportSched(base){
    const repWrap = $("fdnRepSchedWrap");
    const repBody = $("fdnRepSchedBody");
    if(repWrap) repWrap.hidden = !(activeFdnType === "isolated" && isoSchedule.length > 0);
    if(repBody && activeFdnType === "isolated" && isoSchedule.length > 0){
      repBody.innerHTML = isoSchedule.map(item => {
        const res = computeIsolated(base, item);
        return `<tr>
          <td>${esc(item.label)}</td>
          <td>${f(item.colB,0)}×${f(item.colD,0)}</td>
          <td>${f(item.P,0)}</td>
          <td>${f(res.L,2)}×${f(res.B,2)} m × ${res.Df} mm (min ${res.minDepthReq})</td>
          <td>${f(res.qMax,1)}</td>
          <td>Ø${base.barDia}@${res.flexL.spc}/${res.flexB.spc} mm</td>
          <td class="${res.overallOk ? "ok" : "fail"}">${res.overallOk ? "OK" : "REVISE"}</td>
        </tr>`;
      }).join("");
    }
  }

  function syncIsoRowComputedCells(base, idx, item){
    const tbody = $("fdnIsoSchedBody");
    if(!tbody) return;
    const tr = tbody.querySelector(`tr[data-iso-idx="${idx}"]`);
    if(!tr) return;
    const res = computeIsolated(base, item);
    const minDCell = tr.querySelector('[data-cell="mindepth"]');
    const qCell = tr.querySelector('[data-cell="qmax"]');
    const rebLCell = tr.querySelector('[data-cell="rebL"]');
    const rebBCell = tr.querySelector('[data-cell="rebB"]');
    const stCell = tr.querySelector('[data-cell="status"]');
    if(minDCell) minDCell.textContent = String(res.minDepthReq);
    if(qCell){
      qCell.textContent = f(res.qMax, 1);
      qCell.className = `xl-locked num ${res.bearingOk ? "ok" : "fail"}`;
    }
    if(rebLCell) rebLCell.textContent = `Ø${base.barDia} @ ${res.flexL.spc}`;
    if(rebBCell) rebBCell.textContent = `Ø${base.barDia} @ ${res.flexB.spc}`;
    if(stCell){
      stCell.textContent = res.overallOk ? "PASS" : "REVISE";
      stCell.className = `xl-locked ctr ${res.overallOk ? "ok" : "fail"}`;
    }
    renderIsoSummaryStrip(base);
    renderIsoReportSched(base);
  }

  function renderIsoSchedule(base){
    const panel = $("fdnIsoSchedulePanel");
    if(panel) panel.hidden = activeFdnType !== "isolated";
    const jumpCnt = $("fdnIsoJumpCount");
    if(jumpCnt) jumpCnt.textContent = String(isoSchedule.length);
    const updBtn = $("fdnIsoUpdateBtn");
    if(updBtn){
      updBtn.hidden = !(activeFdnType === "isolated" && activeIsoRowId && isoSchedule.some(x => x.id === activeIsoRowId));
    }

    renderIsoReportSched(base);
    renderIsoSummaryStrip(base);

    if(activeFdnType !== "isolated") return;

    const emptyMsg = $("fdnIsoEmptyMsg");
    const tableWrap = $("fdnIsoSchedWrap");
    const tbody = $("fdnIsoSchedBody");
    if(!tbody) return;

    if(!isoSchedule.length){
      if(emptyMsg) emptyMsg.hidden = false;
      if(tableWrap) tableWrap.hidden = true;
      tbody.innerHTML = "";
      return;
    }

    if(emptyMsg) emptyMsg.hidden = true;
    if(tableWrap) tableWrap.hidden = false;

    tbody.innerHTML = isoSchedule.map((item, idx) => {
      const res = computeIsolated(base, item);
      const isAct = item.id === activeIsoRowId;
      return `
        <tr data-iso-idx="${idx}" class="${isAct ? "iso-row-active" : ""}">
          <td class="xl-in-user"><input type="text" data-k="label" data-idx="${idx}" value="${esc(item.label)}" aria-label="Column or footing mark"></td>
          <td class="xl-in-user"><input class="num" type="number" step="25" min="150" data-k="colB" data-idx="${idx}" value="${item.colB}" aria-label="Column width b"></td>
          <td class="xl-in-user"><input class="num" type="number" step="25" min="150" data-k="colD" data-idx="${idx}" value="${item.colD}" aria-label="Column depth D"></td>
          <td class="xl-in-user"><input class="num" type="number" step="10" min="1" data-k="P" data-idx="${idx}" value="${item.P}" aria-label="Axial load P"></td>
          <td class="xl-in-user"><input class="num" type="number" step="5" data-k="Mx" data-idx="${idx}" value="${item.Mx}" aria-label="Moment Mx"></td>
          <td class="xl-in-user"><input class="num" type="number" step="5" data-k="My" data-idx="${idx}" value="${item.My}" aria-label="Moment My"></td>
          <td class="xl-in-user"><input class="num" type="number" step="0.1" min="0.5" data-k="L" data-idx="${idx}" value="${Number(item.L).toFixed(2)}" aria-label="Footing length L"></td>
          <td class="xl-in-user"><input class="num" type="number" step="0.1" min="0.5" data-k="B" data-idx="${idx}" value="${Number(item.B).toFixed(2)}" aria-label="Footing width B"></td>
          <td class="xl-locked num" data-cell="mindepth" title="Calculated IS 456:2000 minimum depth required (locked)">${res.minDepthReq}</td>
          <td class="xl-in-user"><input class="num" type="number" step="25" min="150" data-k="Df" data-idx="${idx}" value="${item.Df}" aria-label="Adopted footing depth Df"></td>
          <td class="xl-locked num ${res.bearingOk ? "ok" : "fail"}" data-cell="qmax">${f(res.qMax,1)}</td>
          <td class="xl-locked" data-cell="rebL">Ø${base.barDia} @ ${res.flexL.spc}</td>
          <td class="xl-locked" data-cell="rebB">Ø${base.barDia} @ ${res.flexB.spc}</td>
          <td class="xl-locked ctr ${res.overallOk ? "ok" : "fail"}" data-cell="status">${res.overallOk ? "PASS" : "REVISE"}</td>
          <td class="iso-row-btns">
            <button type="button" class="iso-row-btn" data-act="view" data-idx="${idx}" title="Inspect calculation & schematic">Inspect</button>
            <button type="button" class="iso-row-btn" data-act="auto" data-idx="${idx}" title="Adopt min size & depth per IS 456">Auto</button>
            <button type="button" class="iso-row-btn del" data-act="del" data-idx="${idx}" title="Delete row">×</button>
          </td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll("input[data-k]").forEach(inp => {
      inp.addEventListener("input", () => {
        const idx = +inp.getAttribute("data-idx");
        const k = inp.getAttribute("data-k");
        const item = isoSchedule[idx];
        if(!item) return;
        if(k === "label"){
          item.label = inp.value;
        } else {
          const val = parseFloat(inp.value);
          if(!Number.isFinite(val)) return;
          item[k] = val;
        }
        saveIsoSchedule();
        const curBase = readBaseParams();
        syncIsoRowComputedCells(curBase, idx, item);
        if(item.id === activeIsoRowId){
          if($("isoColLabel")) $("isoColLabel").value = item.label;
          if($("isoColB")) $("isoColB").value = String(item.colB);
          if($("isoColD")) $("isoColD").value = String(item.colD);
          if($("isoP")) $("isoP").value = String(item.P);
          if($("isoMx")) $("isoMx").value = String(item.Mx);
          if($("isoMy")) $("isoMy").value = String(item.My);
          if($("isoL")) $("isoL").value = Number(item.L).toFixed(2);
          if($("isoB")) $("isoB").value = Number(item.B).toFixed(2);
          if($("isoDepth")) $("isoDepth").value = String(item.Df);
          updateFdn(true);
        }
      });
    });

    tbody.querySelectorAll("button[data-act]").forEach(btn => {
      btn.addEventListener("click", () => {
        const idx = +btn.getAttribute("data-idx");
        const act = btn.getAttribute("data-act");
        const item = isoSchedule[idx];
        if(!item) return;
        if(act === "view"){
          loadIsoRowIntoEditor(item);
          showFdnToast(`Loaded ${item.label} into design calculator.`);
        } else if(act === "auto"){
          const curBase = readBaseParams();
          const sized = solveIsoAutoSize(curBase, item);
          item.L = sized.L;
          item.B = sized.B;
          item.Df = sized.Df;
          saveIsoSchedule();
          if(item.id === activeIsoRowId) loadIsoRowIntoEditor(item);
          else updateFdn();
          showFdnToast(`Adopted ${sized.L.toFixed(2)}×${sized.B.toFixed(2)} m × ${sized.Df} mm (min ${sized.minDepthReq} mm) for ${item.label}.`);
        } else if(act === "del"){
          const removed = item.label;
          isoSchedule.splice(idx, 1);
          if(activeIsoRowId === item.id) activeIsoRowId = null;
          saveIsoSchedule();
          updateFdn();
          showFdnToast(`Removed ${removed} from Isolated Footing table.`);
        }
      });
    });
  }

  function addCurrentIsoColumn(){
    const dom = readIsolatedDom();
    const row = {
      id: nextIsoUid++,
      label: dom.label || suggestNextIsoLabel(),
      colB: dom.colB,
      colD: dom.colD,
      P: dom.P,
      Mx: dom.Mx,
      My: dom.My,
      L: dom.L,
      B: dom.B,
      Df: dom.Df
    };
    isoSchedule.push(row);
    activeIsoRowId = null;
    saveIsoSchedule();
    if($("isoColLabel")) $("isoColLabel").value = suggestNextIsoLabel();
    updateFdn();
    showFdnToast(`Stored ${row.label} (${Number(row.L).toFixed(2)}×${Number(row.B).toFixed(2)} m) in table below.`);
  }

  function updateSelectedIsoColumn(){
    if(!activeIsoRowId) return;
    const item = isoSchedule.find(x => x.id === activeIsoRowId);
    if(!item) return;
    const dom = readIsolatedDom();
    Object.assign(item, dom);
    saveIsoSchedule();
    updateFdn();
    showFdnToast(`Updated ${item.label} in Isolated Footing table.`);
  }

  function defineNewIsoFootingInTable(){
    const base = readBaseParams();
    const dom = readIsolatedDom();
    const nextLbl = suggestNextIsoLabel();
    const sized = solveIsoAutoSize(base, dom);
    const row = {
      id: nextIsoUid++,
      label: nextLbl,
      colB: dom.colB,
      colD: dom.colD,
      P: dom.P,
      Mx: dom.Mx,
      My: dom.My,
      L: sized.L,
      B: sized.B,
      Df: sized.Df
    };
    isoSchedule.push(row);
    loadIsoRowIntoEditor(row);
    showFdnToast(`Defined new footing ${row.label} (${sized.L.toFixed(2)}×${sized.B.toFixed(2)} m × ${sized.Df} mm) in table.`);
  }

  function autoSizeAllIsoRows(){
    if(!isoSchedule.length){
      showFdnToast("No columns in table to auto-size.");
      return;
    }
    const base = readBaseParams();
    isoSchedule.forEach(item => {
      const sized = solveIsoAutoSize(base, item);
      item.L = sized.L;
      item.B = sized.B;
      item.Df = sized.Df;
    });
    saveIsoSchedule();
    const act = isoSchedule.find(x => x.id === activeIsoRowId);
    if(act) loadIsoRowIntoEditor(act);
    else updateFdn();
    showFdnToast(`Auto-sized all ${isoSchedule.length} isolated footings per IS 456:2000.`);
  }

  function clearIsoSchedule(){
    isoSchedule = [];
    activeIsoRowId = null;
    saveIsoSchedule();
    if($("isoColLabel")) $("isoColLabel").value = "C1 / F1";
    updateFdn();
    showFdnToast("Cleared stored Isolated Footing table.");
  }

  function updateFdn(skipScheduleRebuild = false){
    const base = readBaseParams();
    const meta = FDN_META[activeFdnType];
    if($("fdnTypeDesc")) $("fdnTypeDesc").textContent = meta.desc;

    ["isolated", "combined", "mat", "pile"].forEach(t => {
      const panel = $(`fdnPanel-${t}`);
      if(panel) panel.hidden = t !== activeFdnType;
    });

    let r;
    if(activeFdnType === "isolated"){
      r = computeIsolated(base);
      if($("isoMinDepth")) $("isoMinDepth").value = String(r.minDepthReq);
    }
    else if(activeFdnType === "combined") r = computeCombined(base);
    else if(activeFdnType === "mat") r = computeMat(base);
    else r = computePile(base);

    lastFdn = { base, r };

    if($("fdnMainK1")) $("fdnMainK1").textContent = r.main1K;
    if($("fdnMainV1")) $("fdnMainV1").textContent = r.main1V;
    if($("fdnMainF1")) $("fdnMainF1").textContent = r.main1F;

    if($("fdnMainK2")) $("fdnMainK2").textContent = r.main2K;
    if($("fdnMainV2")){
      $("fdnMainV2").textContent = r.main2V;
      $("fdnMainV2").className = `v ${r.overallOk ? "ok" : "fail"}`;
    }
    if($("fdnMainF2")) $("fdnMainF2").textContent = r.main2F;

    if($("fdnSubK1")) $("fdnSubK1").textContent = r.sub1K;
    if($("fdnSubV1")) $("fdnSubV1").textContent = r.sub1V;
    if($("fdnSubK2")) $("fdnSubK2").textContent = r.sub2K;
    if($("fdnSubV2")) $("fdnSubV2").textContent = r.sub2V;

    if($("fdnCheckGrid")){
      $("fdnCheckGrid").innerHTML = r.checks.map(c => {
        const hasUtil = Number.isFinite(c.util);
        const pct = hasUtil ? Math.min(100, Math.max(4, Math.round(c.util * 100))) : (c.ok ? 100 : 100);
        const barCls = !c.ok ? "fail" : (hasUtil && c.util > 0.85 ? "warn" : "");
        const barHtml = hasUtil
          ? `<div class="fdn-util-track" aria-hidden="true"><div class="fdn-util-fill ${barCls}" style="width:${pct}%"></div></div>`
          : "";
        return `
        <div class="metric-cell">
          <div class="mc-label">${esc(c.lbl)}</div>
          <div class="mc-val ${c.ok ? "ok" : "fail"}">${esc(c.val)}</div>
          ${barHtml}
          <div class="mc-sub">${esc(c.sub)}</div>
        </div>
      `;
      }).join("");
    }

    renderFdnDiagram(base, r);

    if($("fdnDetailBody")){
      $("fdnDetailBody").innerHTML = r.detailRows.map(d => `
        <tr>
          <td><b>${esc(d[0])}</b></td>
          <td class="num">${esc(d[1])}</td>
          <td class="num">${esc(d[2])}</td>
          <td class="num">${esc(d[3])}</td>
          <td>${esc(d[4])}</td>
          <td><span class="fdn-status-pill ${d[5] ? "ok" : "fail"}">${d[5] ? "PASS" : "REVISE"}</span></td>
        </tr>
      `).join("");
    }

    if(!skipScheduleRebuild) renderIsoSchedule(base);

    if($("fdnRepTitle")) $("fdnRepTitle").textContent = meta.title;
    if($("fdnRepSubtitle")) $("fdnRepSubtitle").textContent = `IS 456:2000 Limit State Design · M${f(base.fck,0)} / Fe${f(base.fy,0)}`;
    if($("fdnRepProject")){
      if(base.projectTitle){
        $("fdnRepProject").textContent = base.projectTitle;
        $("fdnRepProject").hidden = false;
      } else {
        $("fdnRepProject").textContent = "";
        $("fdnRepProject").hidden = true;
      }
    }
    if($("fdnRepRows")) $("fdnRepRows").innerHTML = renderFdnDocRows(r.reportRows);

    if($("fdnSheet")){
      $("fdnSheet").innerHTML = r.sheetRows.map(x => x[0] === "g"
        ? `<tr class="grp"><td colspan="4">${esc(x[1])}</td></tr>`
        : `<tr class="${x[5]||""}"><td><span class="sym" style="color:var(--accent);margin-right:6px">${esc(x[0])}</span>${esc(x[1])}</td><td class="ex">${esc(x[2]||"")}</td><td class="val">${esc(x[3])}</td><td class="cl">${esc(x[4])}</td></tr>`
      ).join("");
    }
  }

  /* ---------- Auto-Size Helpers ---------- */
  function autoSizeIsolated(){
    const base = readBaseParams();
    const dom = readIsolatedDom();
    const sized = solveIsoAutoSize(base, dom);
    $("isoL").value = sized.L.toFixed(2);
    $("isoB").value = sized.B.toFixed(2);
    $("isoDepth").value = String(sized.Df);
    updateFdn();
    showFdnToast(`Auto-sized Isolated Footing to ${sized.L.toFixed(2)}×${sized.B.toFixed(2)} m × ${sized.Df} mm.`);
  }

  function autoSizeCombined(){
    const base = readBaseParams();
    const P1 = Math.max(10, +($("combP1")?.value || 750));
    const P2 = Math.max(10, +($("combP2")?.value || 1050));
    const S = Math.max(1.0, +($("combSpacing")?.value || 3.6));
    const a1 = Math.max(0.3, +($("combA1")?.value || 0.9));
    const R = P1 + P2;
    const xBar = (P2 * S) / R;
    const L = Math.max(S + a1 + 0.3, Math.ceil(2 * (a1 + xBar) * 10) / 10);
    let B = Math.max(1.0, Math.ceil(((1.10 * R) / (base.qa * L)) * 10) / 10);
    $("combL").value = L.toFixed(2);
    while(B <= 8.0){
      $("combB").value = B.toFixed(2);
      const resBear = computeCombined(base);
      if(resBear.checks[0].ok) break;
      B = Number((B + 0.1).toFixed(2));
    }
    let depth = 450;
    while(depth <= 1500){
      $("combDepth").value = String(depth);
      const res = computeCombined(base);
      if(res.overallOk) break;
      depth += 50;
    }
    updateFdn();
    showFdnToast(`Auto-sized Combined Footing to ${L.toFixed(2)}×${B.toFixed(2)} m × ${$("combDepth").value} mm (centered resultant).`);
  }

  function autoSizeMat(){
    const base = readBaseParams();
    let depth = 350;
    while(depth <= 1600){
      $("matDepth").value = String(depth);
      const res = computeMat(base);
      if(res.checks[2].ok && res.checks[3].ok && res.checks[4].ok) break;
      depth += 50;
    }
    updateFdn();
    showFdnToast(`Set Mat thickness to ${$("matDepth").value} mm to satisfy flexure and punching shear.`);
  }

  function autoSizePile(){
    const base = readBaseParams();
    const P = Math.max(20, +($("pileP")?.value || 2100));
    const Qsafe = Math.max(50, +($("pileQsafe")?.value || 750));
    const counts = [2, 3, 4, 6, 9];
    const picked = counts.find(c => c * Qsafe >= 1.15 * P) || 9;
    $("pileCount").value = String(picked);
    const Dp = +($("pileDia")?.value || 500);
    $("pileSpacing").value = String(Math.round(3 * Dp));
    let capD = 500;
    while(capD <= 1800){
      $("pileCapDepth").value = String(capD);
      const res = computePile(base);
      if(res.checks[2].ok && res.checks[3].ok && res.checks[4].ok) break;
      capD += 50;
    }
    updateFdn();
    showFdnToast(`Selected ${picked} piles (3·Dp = ${3*Dp} mm) with ${$("pileCapDepth").value} mm pile cap.`);
  }

  /* ---------- Report Canvas & Text Export ---------- */
  function fitText(ctx, text, maxWidth){
    if(ctx.measureText(text).width <= maxWidth) return text;
    let t = text;
    while(t.length > 4 && ctx.measureText(t + "...").width > maxWidth) t = t.slice(0, -1);
    return t + "...";
  }

  function buildFdnReportCanvas(){
    if(!lastFdn) return null;
    const { base, r } = lastFdn;
    const rows = r.reportRows;
    const hasIsoSched = activeFdnType === "isolated" && isoSchedule.length > 0;
    const scale = 2;
    const W = 940;
    const lineH = 25;
    const extraTop = base.projectTitle ? 22 : 0;
    const spacerH = rows.filter(x => x.spacer).length * 6;
    const schedBlockH = hasIsoSched ? (36 + 24 + isoSchedule.length * 22 + 10) : 0;
    const H = 120 + extraTop + rows.length * lineH + spacerH + schedBlockH + 46;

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
    ctx.fillText(FDN_META[activeFdnType].title, W / 2, y);
    y += 24;
    ctx.font = `700 15.5px ${fontSans}`;
    ctx.fillText(`IS 456:2000 Limit State Design  ·  M${f(base.fck,0)} / Fe${f(base.fy,0)}`, W / 2, y);
    if(base.projectTitle){
      y += 20;
      ctx.fillStyle = "#0f5669";
      ctx.font = `600 13.5px ${fontSans}`;
      ctx.fillText(fitText(ctx, base.projectTitle, W - padL * 2), W / 2, y);
    }
    ctx.textAlign = "left";
    y += 28;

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

    if(hasIsoSched){
      y += 14;
      ctx.fillStyle = "#0f172a";
      ctx.font = `700 13.5px ${fontSans}`;
      ctx.fillText("Isolated Footing Schedule (IS 456:2000)", padL, y);
      y += 12;
      const colsX = [padL, padL+115, padL+215, padL+305, padL+495, padL+585, padL+775];
      const colsW = [115, 100, 90, 190, 90, 190, 77];
      const heads = ["Col / Ftg", "Col (mm)", "P (kN)", "Footing Size", "qmax", "Bot Rebar (L/B)", "Status"];
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 1;
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(padL, y, W - padL * 2, 22);
      ctx.strokeRect(padL, y, W - padL * 2, 22);
      ctx.fillStyle = "#0f172a";
      ctx.font = `700 11.5px ${fontSans}`;
      heads.forEach((h, i) => ctx.fillText(h, colsX[i] + 5, y + 15));
      y += 22;
      isoSchedule.forEach(item => {
        const ir = computeIsolated(base, item);
        ctx.strokeRect(padL, y, W - padL * 2, 22);
        const vals = [
          item.label,
          `${f(item.colB,0)}×${f(item.colD,0)}`,
          `${f(item.P,0)}`,
          `${f(ir.L,2)}×${f(ir.B,2)}×${ir.Df} (${ir.minDepthReq})`,
          `${f(ir.qMax,1)}`,
          `Ø${base.barDia}@${ir.flexL.spc}/${ir.flexB.spc}`,
          ir.overallOk ? "OK" : "REVISE"
        ];
        vals.forEach((v, i) => {
          ctx.fillStyle = i === 6 ? (ir.overallOk ? "#15803d" : "#b91c1c") : "#0f172a";
          ctx.font = `${i === 0 || i === 6 ? 700 : 400} 11.5px ${fontSans}`;
          ctx.fillText(fitText(ctx, v, colsW[i] - 8), colsX[i] + 5, y + 15);
        });
        y += 22;
      });
    }

    ctx.fillStyle = "#64748b";
    ctx.font = `400 11px ${fontSans}`;
    ctx.fillText(`Generated by Structural Tools  |  Date: ${new Date().toISOString().slice(0,10)}`, padL, H - 26);
    return canvas;
  }

  function downloadFdnReport(){
    const canvas = buildFdnReportCanvas();
    if(!canvas) return;
    canvas.toBlob(blob => {
      if(!blob){ showFdnToast("Could not create PNG image."); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Foundation_${activeFdnType}_IS456_Report.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showFdnToast(`Saved Foundation_${activeFdnType}_IS456_Report.png.`);
    }, "image/png");
  }

  function copyFdnReportImage(){
    const canvas = buildFdnReportCanvas();
    if(!canvas) return;
    if(!navigator.clipboard || typeof ClipboardItem === "undefined"){
      showFdnToast("Clipboard image copy not supported; use Save Report Image (PNG).");
      return;
    }
    canvas.toBlob(async blob => {
      if(!blob) return;
      try{
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        showFdnToast("Foundation report image copied to clipboard.");
      }catch{
        showFdnToast("Image copy blocked; use Save Report Image (PNG).");
      }
    }, "image/png");
  }

  function copyFdnText(){
    if(!lastFdn) return;
    const { base, r } = lastFdn;
    const schedLines = (activeFdnType === "isolated" && isoSchedule.length > 0)
      ? ["", "Isolated Footing Schedule:", ...isoSchedule.map(item => {
          const ir = computeIsolated(base, item);
          return `${item.label}: Col ${f(item.colB,0)}×${f(item.colD,0)} mm | P=${f(item.P,0)} kN | Footing ${f(ir.L,2)}×${f(ir.B,2)} m × ${ir.Df} mm (Min Req ${ir.minDepthReq} mm) | qmax=${f(ir.qMax,1)} kN/m² | Ø${base.barDia}@${ir.flexL.spc}/${ir.flexB.spc} mm | ${ir.overallOk ? "OK" : "REVISE"}`;
        })]
      : [];
    const lines = [
      `Structural Tools — ${FDN_META[activeFdnType].title}`,
      ...(base.projectTitle ? [`Project: ${base.projectTitle}`] : []),
      ...r.reportRows.map(row => `${row.lbl}: ${row.val}${row.note ? ` (${row.note})` : ""}`),
      ...schedLines
    ].join("\n");
    try{
      navigator.clipboard.writeText(lines).then(
        () => showFdnToast("Summary text copied."),
        () => showFdnToast("Copy blocked. Select the report and copy manually.")
      );
    }catch{
      showFdnToast("Copy blocked. Select the report and copy manually.");
    }
  }

  function initFoundation(){
    if(!$("page-foundation")) return;

    loadIsoSchedule();

    document.querySelectorAll(".seg-btn[data-fdn-type]").forEach(btn => {
      btn.addEventListener("click", () => {
        activeFdnType = btn.getAttribute("data-fdn-type") || "isolated";
        document.querySelectorAll(".seg-btn[data-fdn-type]").forEach(b => b.classList.toggle("active", b === btn));
        updateFdn();
      });
    });

    const inputIds = [
      "fdnProjectTitle", "fdnFck", "fdnFy", "fdnSbc", "fdnGamma", "fdnCover", "fdnBarDia",
      "isoColLabel", "isoColB", "isoColD", "isoP", "isoDepth", "isoMx", "isoMy", "isoL", "isoB",
      "combP1", "combC1", "combP2", "combC2", "combSpacing", "combA1", "combL", "combB", "combDepth",
      "matLx", "matLy", "matSx", "matSy", "matTotalP", "matMaxColP", "matMx", "matMy", "matColSize", "matDepth", "matKs",
      "pileCount", "pileDia", "pileSpacing", "pileQsafe", "pileP", "pileCapDepth", "pileMx", "pileMy", "pileColB", "pileColD", "pileBarNum", "pileBarDia"
    ];
    inputIds.forEach(id => {
      const el = $(id);
      if(el){
        el.addEventListener("input", () => updateFdn());
        el.addEventListener("change", () => updateFdn());
      }
    });

    $("fdnAutoIsoBtn")?.addEventListener("click", autoSizeIsolated);
    $("fdnIsoAddBtn")?.addEventListener("click", addCurrentIsoColumn);
    $("fdnIsoUpdateBtn")?.addEventListener("click", updateSelectedIsoColumn);
    $("fdnIsoResetBtn")?.addEventListener("click", () => {
      activeIsoRowId = null;
      if($("isoColLabel")) $("isoColLabel").value = suggestNextIsoLabel();
      saveIsoSchedule();
      updateFdn();
      showFdnToast("Prepared blank entry for next column.");
    });
    $("fdnIsoNewBtn")?.addEventListener("click", defineNewIsoFootingInTable);
    $("fdnIsoAutoAllBtn")?.addEventListener("click", autoSizeAllIsoRows);
    $("fdnIsoClearBtn")?.addEventListener("click", clearIsoSchedule);

    $("fdnAutoCombBtn")?.addEventListener("click", autoSizeCombined);
    $("fdnAutoMatBtn")?.addEventListener("click", autoSizeMat);
    $("fdnAutoPileBtn")?.addEventListener("click", autoSizePile);

    $("fdnSaveReportImg")?.addEventListener("click", downloadFdnReport);
    $("fdnCopyReportImg")?.addEventListener("click", copyFdnReportImage);
    $("fdnCopyText")?.addEventListener("click", copyFdnText);

    if(isoSchedule.length > 0 && $("isoColLabel")){
      const act = isoSchedule.find(x => x.id === activeIsoRowId);
      if(act) loadIsoRowIntoEditor(act);
      else $("isoColLabel").value = suggestNextIsoLabel();
    }

    updateFdn();
  }

  const FDN_FIELD_IDS = [
    "fdnProjectTitle", "fdnFck", "fdnFy", "fdnSbc", "fdnGamma", "fdnCover", "fdnBarDia",
    "isoColLabel", "isoColB", "isoColD", "isoP", "isoDepth", "isoMx", "isoMy", "isoL", "isoB",
    "combP1", "combC1", "combP2", "combC2", "combSpacing", "combA1", "combL", "combB", "combDepth",
    "matLx", "matLy", "matSx", "matSy", "matTotalP", "matMaxColP", "matMx", "matMy", "matColSize", "matDepth", "matKs",
    "pileCount", "pileDia", "pileSpacing", "pileQsafe", "pileP", "pileCapDepth", "pileMx", "pileMy", "pileColB", "pileColD", "pileBarNum", "pileBarDia"
  ];

  const FDN_DEFAULTS = {
    fdnProjectTitle: "", fdnFck: "25", fdnFy: "500", fdnSbc: "150", fdnGamma: "1.5", fdnCover: "50", fdnBarDia: "12",
    isoColLabel: "C1 / F1", isoColB: "400", isoColD: "400", isoP: "900", isoDepth: "550", isoMx: "25", isoMy: "25", isoL: "2.80", isoB: "2.80",
    combP1: "750", combC1: "400", combP2: "1050", combC2: "450", combSpacing: "3.60", combA1: "0.90", combL: "6.00", combB: "2.30", combDepth: "800",
    matLx: "18.0", matLy: "14.0", matSx: "5.5", matSy: "4.5", matTotalP: "18500", matMaxColP: "1950", matMx: "450", matMy: "600", matColSize: "500", matDepth: "650", matKs: "18000",
    pileCount: "4", pileDia: "500", pileSpacing: "1500", pileQsafe: "750", pileP: "2100", pileCapDepth: "750", pileMx: "120", pileMy: "120", pileColB: "450", pileColD: "450", pileBarNum: "8", pileBarDia: "16"
  };

  function getState(){
    const fields = {};
    FDN_FIELD_IDS.forEach(id => {
      if($(id)) fields[id] = $(id).value;
    });
    return {
      activeFdnType,
      fields,
      isoSchedule: JSON.parse(JSON.stringify(isoSchedule)),
      activeIsoRowId
    };
  }

  function setState(st){
    if(!st || typeof st !== "object") return;
    if(st.activeFdnType && ["isolated", "combined", "mat", "pile"].includes(st.activeFdnType)){
      activeFdnType = st.activeFdnType;
      document.querySelectorAll(".seg-btn[data-fdn-type]").forEach(b => b.classList.toggle("active", b.getAttribute("data-fdn-type") === activeFdnType));
    }
    if(st.fields && typeof st.fields === "object"){
      FDN_FIELD_IDS.forEach(id => {
        if($(id) && st.fields[id] !== undefined && st.fields[id] !== null){
          $(id).value = String(st.fields[id]);
        }
      });
    }
    isoSchedule = normalizeIsoItems(st.isoSchedule);
    nextIsoUid = isoSchedule.reduce((m, x) => Math.max(m, x.id), 0) + 1;
    activeIsoRowId = isoSchedule.some(x => x.id === st.activeIsoRowId) ? st.activeIsoRowId : null;
    updateFdn();
  }

  function resetState(){
    setState({
      activeFdnType: "isolated",
      fields: { ...FDN_DEFAULTS },
      isoSchedule: [],
      activeIsoRowId: null
    });
  }

  window.FoundationCalc = { getState, setState, resetState };

  initFoundation();
})();
