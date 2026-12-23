(function(){
  const $ = id => document.getElementById(id);
  const f = (x, n=2) => Number(x).toFixed(n);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  let lastSlab = null;
  let slabSchedule = [];
  let activeSlabRowId = null;
  let nextSlabUid = 1;

  // IS 875 (Part 2):1987 Residential Building Slab Presets
  const ROOM_PRESETS = {
    bedroom:  { label: "Bedroom / Living / Dining", ll: 2.0, ff: 1.0, part: 1.0, edge: "case1", mark: "S1 — Living / Bedroom" },
    kitchen:  { label: "Kitchen / Utility",         ll: 2.0, ff: 1.2, part: 0.5, edge: "case2", mark: "S2 — Kitchen" },
    corridor: { label: "Corridor / Passage / Landing", ll: 3.0, ff: 1.2, part: 0.0, edge: "case6", mark: "S3 — Corridor" },
    toilet:   { label: "Bathroom / Toilet",         ll: 2.0, ff: 2.0, part: 0.5, edge: "case4", mark: "S4 — Toilet" },
    balcony:  { label: "Balcony / Cantilever",      ll: 3.0, ff: 1.2, part: 0.0, edge: "cantilever", mark: "S5 — Balcony" },
    terrace:  { label: "Accessible Roof / Terrace", ll: 1.5, ff: 1.5, part: 0.0, edge: "case3", mark: "S6 — Roof Terrace" }
  };

  // IS 456:2000 Table 26 & 27 — Bending Moment Coefficients
  // Basic L/d per IS 456:2000 Cl. 24.1: Simply Supported = 35, Continuous = 40 (x 0.8 for deformed bars)
  const RATIO_GRID = [1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.75, 2.0];
  const TABLE26 = {
    case1: {
      label: "Case 1: Interior Panel (All 4 edges continuous)",
      cont: { top: true, bottom: true, left: true, right: true },
      supportClass: "Continuous",
      discCorners: 0,
      axNeg: [0.032, 0.037, 0.043, 0.047, 0.051, 0.053, 0.060, 0.065],
      axPos: [0.024, 0.028, 0.032, 0.036, 0.039, 0.041, 0.045, 0.049],
      ayNeg: 0.032, ayPos: 0.024, basicRatio: 40
    },
    case2: {
      label: "Case 2: One Short Edge Discontinuous",
      cont: { top: false, bottom: true, left: true, right: true },
      supportClass: "Continuous",
      discCorners: 0,
      axNeg: [0.037, 0.043, 0.048, 0.051, 0.055, 0.057, 0.064, 0.068],
      axPos: [0.028, 0.032, 0.036, 0.039, 0.041, 0.044, 0.048, 0.052],
      ayNeg: 0.037, ayPos: 0.028, basicRatio: 40
    },
    case3: {
      label: "Case 3: One Long Edge Discontinuous",
      cont: { top: true, bottom: true, left: true, right: false },
      supportClass: "Continuous",
      discCorners: 0,
      axNeg: [0.037, 0.044, 0.052, 0.057, 0.063, 0.067, 0.077, 0.085],
      axPos: [0.028, 0.033, 0.039, 0.044, 0.047, 0.051, 0.059, 0.065],
      ayNeg: 0.037, ayPos: 0.028, basicRatio: 40
    },
    case4: {
      label: "Case 4: Two Adjacent Edges Discontinuous (Corner Panel)",
      cont: { top: false, bottom: true, left: true, right: false },
      supportClass: "Continuous",
      discCorners: 1,
      axNeg: [0.047, 0.053, 0.060, 0.065, 0.071, 0.075, 0.084, 0.091],
      axPos: [0.035, 0.040, 0.045, 0.049, 0.053, 0.056, 0.063, 0.069],
      ayNeg: 0.047, ayPos: 0.035, basicRatio: 40
    },
    case5: {
      label: "Case 5: Two Short Edges Discontinuous",
      cont: { top: false, bottom: false, left: true, right: true },
      supportClass: "Continuous",
      discCorners: 0,
      axNeg: [0.045, 0.049, 0.052, 0.056, 0.059, 0.060, 0.065, 0.069],
      axPos: [0.035, 0.037, 0.040, 0.043, 0.044, 0.045, 0.049, 0.052],
      ayNeg: 0.000, ayPos: 0.035, basicRatio: 40
    },
    case6: {
      label: "Case 6: Two Long Edges Discontinuous",
      cont: { top: true, bottom: true, left: false, right: false },
      supportClass: "Continuous",
      discCorners: 0,
      axNeg: [0, 0, 0, 0, 0, 0, 0, 0],
      axPos: [0.035, 0.043, 0.051, 0.057, 0.063, 0.068, 0.080, 0.089],
      ayNeg: 0.045, ayPos: 0.035, basicRatio: 40
    },
    case7: {
      label: "Case 7: Three Edges Discontinuous (One Long Continuous)",
      cont: { top: false, bottom: false, left: true, right: false },
      supportClass: "Continuous",
      discCorners: 2,
      axNeg: [0.057, 0.064, 0.071, 0.076, 0.080, 0.084, 0.091, 0.097],
      axPos: [0.043, 0.048, 0.053, 0.057, 0.060, 0.064, 0.069, 0.073],
      ayNeg: 0.000, ayPos: 0.043, basicRatio: 40
    },
    case8: {
      label: "Case 8: Three Edges Discontinuous (One Short Continuous)",
      cont: { top: false, bottom: true, left: false, right: false },
      supportClass: "Continuous",
      discCorners: 2,
      axNeg: [0, 0, 0, 0, 0, 0, 0, 0],
      axPos: [0.043, 0.051, 0.059, 0.065, 0.071, 0.076, 0.087, 0.096],
      ayNeg: 0.057, ayPos: 0.043, basicRatio: 40
    },
    case9: {
      label: "Case 9: Four Edges Discontinuous (Simply Supported / Held)",
      cont: { top: false, bottom: false, left: false, right: false },
      supportClass: "Simply Supported",
      discCorners: 4,
      axNeg: [0, 0, 0, 0, 0, 0, 0, 0],
      axPos: [0.056, 0.064, 0.072, 0.079, 0.085, 0.089, 0.100, 0.107],
      ayNeg: 0.000, ayPos: 0.056, basicRatio: 35
    },
    ss_unrestrained: {
      label: "Simply Supported Two-Way (Table 27 — Corners Not Held)",
      cont: { top: false, bottom: false, left: false, right: false },
      supportClass: "Simply Supported",
      discCorners: 0,
      axNeg: [0, 0, 0, 0, 0, 0, 0, 0],
      axPos: [0.062, 0.074, 0.084, 0.093, 0.099, 0.104, 0.113, 0.118],
      ayNeg: 0.000,
      ayPosArr: [0.062, 0.061, 0.059, 0.055, 0.051, 0.046, 0.037, 0.029],
      basicRatio: 35
    },
    cantilever: {
      label: "Cantilever Slab (Balcony / Chajja Projection)",
      cont: { top: false, bottom: false, left: true, right: false },
      supportClass: "Cantilever",
      discCorners: 0,
      basicRatio: 7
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

  // IS 456:2000 Table 19 concrete shear strength
  function tauC(fck, ptPct){
    const pt = Math.max(0.15, Math.min(3.0, ptPct));
    const beta = Math.max(1.0, (0.8 * fck) / (6.89 * pt));
    return (0.85 * Math.sqrt(0.8 * fck) * (Math.sqrt(1 + 5 * beta) - 1)) / (6 * beta);
  }

  // IS 456 Cl. 40.2.1.1 depth factor ks for solid slabs
  function slabKs(Dmm){
    if(Dmm >= 300) return 1.00;
    if(Dmm <= 150) return 1.30;
    return 1.30 - ((Dmm - 150) / 150) * 0.30;
  }

  function tauBdDeformed(fck){
    let plain = 1.0;
    if(fck >= 40) plain = 1.9;
    else if(fck >= 35) plain = 1.7;
    else if(fck >= 30) plain = 1.5;
    else if(fck >= 25) plain = 1.4;
    else if(fck >= 20) plain = 1.2;
    return 1.6 * plain;
  }

  function devLengthLd(fy, phi, fck){
    return (0.87 * fy * phi) / (4 * tauBdDeformed(fck));
  }

  function solveSlabStrip(MuKnm, dMm, Dmm, fck, fy, barDia, isDist = false){
    const b = 1000;
    const d = Math.max(40, dMm);
    const xuR = 700 / (1100 + 0.87 * fy);
    const Qlim = 0.36 * xuR * (1 - 0.42 * xuR);
    const MuLimKnm = (Qlim * fck * b * d * d) / 1e6;
    const flexDepthOk = Math.abs(MuKnm) <= MuLimKnm + 1e-6;

    const minPct = fy >= 415 ? 0.0012 : 0.0015; // IS 456 Cl. 26.5.2.1
    const AstMin = minPct * b * Dmm;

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
    const maxSpc = isDist ? Math.min(5 * d, 450) : Math.min(3 * d, 300);

    let spc = Math.floor((barArea * 1000) / Math.max(1, AstReq) / 10) * 10;
    spc = Math.max(75, Math.min(maxSpc, spc));
    const AstProv = (barArea * 1000) / spc;
    const ptProv = (100 * AstProv) / (b * d);

    return {
      MuKnm, MuLimKnm, flexDepthOk,
      AstCalc, AstMin, AstReq,
      barDia, barArea, spc, maxSpc,
      AstProv, ptProv
    };
  }

  function showSlabToast(msg){
    const el = $("slabToast");
    const sideEl = $("slabSideToast");
    if(el) el.textContent = msg;
    if(sideEl) sideEl.textContent = msg;
    clearTimeout(showSlabToast._t);
    showSlabToast._t = setTimeout(() => {
      if(el) el.textContent = "";
      if(sideEl) sideEl.textContent = "";
    }, 3400);
  }

  function readBase(){
    return {
      projectTitle: ($("slabProjectTitle")?.value || "").trim(),
      fck: Math.max(15, +($("slabFck")?.value || 20)),
      fy: Math.max(250, +($("slabFy")?.value || 500)),
      cover: Math.max(15, +($("slabCover")?.value || 20)),
      barMain: Math.max(8, +($("slabBarMain")?.value || 10)),
      barDist: Math.max(8, +($("slabBarDist")?.value || 8))
    };
  }

  function readDomPanel(){
    return {
      mark: ($("slabMark")?.value || "S1 — Living / Bedroom").trim() || "S1",
      roomType: $("slabRoomType")?.value || "bedroom",
      lxCC: Math.max(0.8, +($("slabLxCC")?.value || 3.83)),
      lyCC: Math.max(0.8, +($("slabLyCC")?.value || 4.63)),
      bw: Math.max(115, +($("slabBeamW")?.value || 230)),
      edgeCase: $("slabEdgeCase")?.value || "case1",
      ff: Math.max(0, +($("slabFF")?.value || 1.0)),
      part: Math.max(0, +($("slabPart")?.value || 1.0)),
      ll: Math.max(0.5, +($("slabLL")?.value || 2.0)),
      gamma: Math.max(1.0, +($("slabGamma")?.value || 1.5)),
      D: Math.max(85, +($("slabDepth")?.value || 125))
    };
  }

  function computeSlabCore(base, inp){
    const lxRaw = Math.max(0.5, +inp.lxCC || 3.83);
    const lyRaw = Math.max(0.5, +inp.lyCC || 4.63);
    const isCant = inp.edgeCase === "cantilever";

    // Center-to-center spans (short vs long) & support width
    const lxCC = isCant ? lxRaw : Math.min(lxRaw, lyRaw);
    const lyCC = isCant ? lyRaw : Math.max(lxRaw, lyRaw);
    const bwMm = Math.max(115, +inp.bw || 230);
    const bwM = bwMm / 1000;

    // Clear spans: c/c distance - support width
    const lxClear = Math.max(0.3, isCant ? (lxCC - bwM / 2) : (lxCC - bwM));
    const lyClear = Math.max(0.3, lyCC - bwM);

    // Overall trial thickness D and effective depths
    const D = Math.max(85, Math.round(+inp.D || 125));
    const dx = Math.max(55, D - base.cover - base.barMain / 2);
    const dy = Math.max(45, dx - base.barMain / 2 - base.barDist / 2);

    // Effective Length (IS 456:2000 Cl. 22.2): min(c/c distance, clear span + effective depth)
    const lex = isCant
      ? Math.min(lxCC, lxClear + dx / 2000)
      : Math.min(lxCC, lxClear + dx / 1000);
    const ley = Math.min(lyCC, lyClear + dy / 1000);

    // Ratio ley / lex defines One-Way vs Two-Way slab
    const aspect = ley / lex;
    const slabAction = isCant
      ? "Cantilever Slab"
      : (aspect <= 2.0 ? "Two-Way Slab" : "One-Way Slab");

    // Span-to-depth check per IS 456:2000 Cl. 24.1:
    // Simply Supported = 35, Continuous = 40; multiplied by 0.8 for deformed bars (fy > 250 MPa)
    const cfg = TABLE26[inp.edgeCase] || TABLE26.case1;
    const basicRatio = cfg.basicRatio; // 35 (SS), 40 (Continuous), 7 (Cantilever)
    const isDeformed = base.fy > 250;
    const deformedFactor = (!isCant && isDeformed) ? 0.8 : 1.0;
    const allowLd = basicRatio * deformedFactor; // e.g., 35*0.8 = 28 (SS) or 40*0.8 = 32 (Cont.)
    const actualLd = (lex * 1000) / dx;
    const deflOk = actualLd <= allowLd + 1e-6;

    // Load calculation: Self-weight + Floor finish + Partition wall = Total Load -> x 1.5 = Factored Load
    const selfWt = (D / 1000) * 25.0;
    const ff = +inp.ff || 0;
    const part = +inp.part || 0;
    const ll = +inp.ll || 2.0;
    const wService = selfWt + ff + part + ll;
    const gamma = +inp.gamma || 1.5;
    const wu = gamma * wService;

    let axPos = 0, axNeg = 0, ayPos = 0, ayNeg = 0;
    let muxPos = 0, muxNeg = 0, muyPos = 0, muyNeg = 0;
    let vuMax = 0;

    if(isCant){
      muxNeg = (wu * lex * lex) / 2;
      vuMax = wu * lex;
    } else if(aspect <= 2.0){
      axPos = interp1D(RATIO_GRID, cfg.axPos, aspect);
      axNeg = cfg.axNeg ? interp1D(RATIO_GRID, cfg.axNeg, aspect) : 0;
      ayPos = cfg.ayPosArr ? interp1D(RATIO_GRID, cfg.ayPosArr, aspect) : (cfg.ayPos || 0);
      ayNeg = cfg.ayNeg || 0;

      muxPos = axPos * wu * lex * lex;
      muxNeg = axNeg * wu * lex * lex;
      muyPos = ayPos * wu * lex * lex;
      muyNeg = ayNeg * wu * lex * lex;
      vuMax = 0.5 * wu * lex;
    } else {
      const isContinuous = inp.edgeCase !== "case9" && inp.edgeCase !== "ss_unrestrained";
      if(isContinuous){
        muxPos = (wu * lex * lex) / 12;
        muxNeg = (wu * lex * lex) / 10;
        vuMax = 0.6 * wu * lex;
      } else {
        muxPos = (wu * lex * lex) / 8;
        muxNeg = 0;
        vuMax = 0.5 * wu * lex;
      }
    }

    // Minimum required effective depth d_min (from Cl. 24.1 L/d and Annex G flexure) and Min Adopted Depth D_min
    const dReqDefl = (lex * 1000) / allowLd;
    const muMaxAll = Math.max(muxPos, muxNeg, muyPos, muyNeg);
    const xuR = 700 / (1100 + 0.87 * base.fy);
    const Qlim = 0.36 * xuR * (1 - 0.42 * xuR);
    const dReqFlex = Math.sqrt((muMaxAll * 1e6) / (Qlim * base.fck * 1000));
    const dMinReq = Math.max(dReqDefl, dReqFlex, 65);
    const minDepthReqMm = Math.max(100, Math.ceil((dMinReq + base.cover + base.barMain / 2) / 5) * 5);

    // Solve rebar in each strip
    const xPos = solveSlabStrip(muxPos, dx, D, base.fck, base.fy, base.barMain, false);
    const xNeg = muxNeg > 0 ? solveSlabStrip(muxNeg, dx, D, base.fck, base.fy, base.barMain, false) : null;

    const isOneWayDist = !isCant && aspect > 2.0;
    const yPos = (isCant || isOneWayDist)
      ? solveSlabStrip(0, dy, D, base.fck, base.fy, base.barDist, true)
      : solveSlabStrip(muyPos, dy, D, base.fck, base.fy, base.barDist, false);
    const yNeg = (!isCant && aspect <= 2.0 && muyNeg > 0)
      ? solveSlabStrip(muyNeg, dy, D, base.fck, base.fy, base.barDist, false)
      : null;

    // Shear check (IS 456 Table 19 + Cl. 40.2.1.1)
    const ptShear = isCant ? xNeg.ptProv : (xNeg ? Math.max(xPos.ptProv, xNeg.ptProv) : xPos.ptProv);
    const ks = slabKs(D);
    const tc = tauC(base.fck, ptShear);
    const tauAllow = ks * tc;
    const tauV = (vuMax * 1000) / (1000 * dx);
    const shearOk = tauV <= tauAllow + 1e-6;

    // Bar diameter <= D / 8 (IS 456 Cl. 26.5.2.2)
    const maxBarDiaAllow = D / 8;
    const maxUsedBar = Math.max(base.barMain, base.barDist);
    const barDiaOk = maxUsedBar <= maxBarDiaAllow + 1e-6;

    // Corner torsion reinforcement (IS 456 Cl. D-1.8 to D-1.10)
    const discCorners = (!isCant && aspect <= 2.0) ? (cfg.discCorners || 0) : 0;
    const torsionZoneMm = Math.round((lex * 1000) / 5);
    const torsionAst = discCorners > 0 ? 0.75 * xPos.AstReq : 0;
    const torsionBarArea = (Math.PI * base.barDist * base.barDist) / 4;
    const torsionSpc = torsionAst > 0
      ? Math.max(75, Math.min(300, Math.floor((torsionBarArea * 1000) / torsionAst / 10) * 10))
      : 0;

    // Development length Ld
    const ldMain = devLengthLd(base.fy, base.barMain, base.fck);
    const flexAllOk = xPos.flexDepthOk && (!xNeg || xNeg.flexDepthOk) && yPos.flexDepthOk && (!yNeg || yNeg.flexDepthOk);
    const overallOk = deflOk && shearOk && flexAllOk && barDiaOk && D >= minDepthReqMm;

    return {
      base, inp,
      mark: inp.mark,
      lxCC, lyCC, bwMm, bwM,
      lxClear, lyClear, lex, ley, aspect,
      slabAction, isCant, isOneWayDist,
      edgeMeta: cfg,
      D, dx, dy,
      selfWt, ff, part, ll, wService, gamma, wu,
      axPos, axNeg, ayPos, ayNeg,
      muxPos, muxNeg, muyPos, muyNeg, vuMax,
      xPos, xNeg, yPos, yNeg,
      basicRatio, isDeformed, deformedFactor, allowLd, actualLd, deflOk,
      dReqDefl, dReqFlex, dMinReq, minDepthReqMm,
      ks, tc, tauAllow, tauV, shearOk,
      maxBarDiaAllow, maxUsedBar, barDiaOk,
      discCorners, torsionZoneMm, torsionAst, torsionSpc,
      ldMain, flexAllOk, overallOk
    };
  }

  function renderResults(r){
    // Locked calculated displays in left panel
    if($("slabClearShow")) $("slabClearShow").value = `${f(r.lxClear, 2)} × ${f(r.lyClear, 2)} m`;
    if($("slabEffShow")) $("slabEffShow").value = `${f(r.lex, 2)} × ${f(r.ley, 2)} m (r=${f(r.aspect, 2)})`;
    if($("slabMaxDiaShow")) $("slabMaxDiaShow").value = `≤ ${f(r.maxBarDiaAllow, 1)} mm (D/8)`;
    if($("slabSelfWtShow")) $("slabSelfWtShow").value = `${f(r.selfWt, 2)} kN/m²`;
    if($("slabTotalLoadShow")) $("slabTotalLoadShow").value = `${f(r.wService, 2)} kN/m²`;
    if($("slabFactoredLoadShow")) $("slabFactoredLoadShow").value = `${f(r.wu, 2)} kN/m²`;
    if($("slabMinEffDepth")) $("slabMinEffDepth").value = `${Math.ceil(r.dMinReq)} mm`;
    if($("slabMinDepth")) $("slabMinDepth").value = `${r.minDepthReqMm} mm`;

    // Top summary cards
    if($("slabMainV1")) $("slabMainV1").textContent = `${r.slabAction} · D = ${r.D} mm`;
    if($("slabMainF1")) $("slabMainF1").textContent = `lex = ${f(r.lex, 2)} m, ley = ${f(r.ley, 2)} m (ley/lex = ${f(r.aspect, 2)}) · wu = ${f(r.wu, 2)} kN/m²`;

    if($("slabMainV2")){
      $("slabMainV2").textContent = r.overallOk ? "SAFE (IS 456 OK)" : "REVISE THICKNESS";
      $("slabMainV2").className = `v ${r.overallOk ? "ok" : "fail"}`;
    }
    if($("slabMainF2")){
      $("slabMainF2").textContent = r.overallOk
        ? `Min Adopted Dmin = ${r.minDepthReqMm} mm · L/d = ${f(r.actualLd, 1)} ≤ ${f(r.allowLd, 1)}`
        : `Min Adopted Dmin Required: ${r.minDepthReqMm} mm (dmin = ${Math.ceil(r.dMinReq)} mm)`;
    }

    if($("slabSubV1")){
      const mainStr = r.isCant
        ? `Top Ø${r.xNeg.barDia} @ ${r.xNeg.spc} mm c/c`
        : `Ø${r.xPos.barDia} @ ${r.xPos.spc} mm c/c${r.xNeg ? ` (Top Ø${r.xNeg.barDia} @ ${r.xNeg.spc})` : ""}`;
      $("slabSubV1").textContent = mainStr;
    }
    if($("slabSubV2")){
      const secLabel = (r.isCant || r.isOneWayDist) ? "Dist." : "Long";
      $("slabSubV2").textContent = `${secLabel} Ø${r.yPos.barDia} @ ${r.yPos.spc} mm c/c${r.yNeg ? ` (Top Ø${r.yNeg.barDia} @ ${r.yNeg.spc})` : ""}`;
    }

    // Check Grid
    const checks = [
      {
        label: "Effective Span lex & ley (IS 456 Cl. 22.2)",
        val: `${f(r.lex, 2)} × ${f(r.ley, 2)} m`,
        sub: `min(c/c, clear + d) · ley/lex = ${f(r.aspect, 2)} → ${r.slabAction}`,
        ok: true
      },
      {
        label: `Span / Depth Ratio (IS 456 Cl. 24.1: ${r.edgeMeta.supportClass})`,
        val: `${f(r.actualLd, 1)} ≤ ${f(r.allowLd, 1)}`,
        sub: `Basic ${r.basicRatio} × ${f(r.deformedFactor, 1)} (deformed) = ${f(r.allowLd, 1)} · Min D = ${r.minDepthReqMm} mm`,
        ok: r.deflOk && r.D >= r.minDepthReqMm
      },
      {
        label: "Reinforcing Bar Diameter Limit (IS 456 Cl. 26.5.2.2)",
        val: r.barDiaOk ? `Ø${r.maxUsedBar} ≤ ${f(r.maxBarDiaAllow, 1)} mm` : `Ø${r.maxUsedBar} > ${f(r.maxBarDiaAllow, 1)} mm`,
        sub: `Bar diameter shall not exceed 1/8th of total slab thickness (D/8 = ${f(r.maxBarDiaAllow, 1)} mm)`,
        ok: r.barDiaOk
      },
      {
        label: "Load Calculation (w → 1.5 × w)",
        val: `wu = ${f(r.wu, 2)} kN/m²`,
        sub: `DL(${f(r.selfWt,2)}) + FF(${f(r.ff,1)}) + Part(${f(r.part,1)}) + LL(${f(r.ll,1)}) = ${f(r.wService,2)} × ${f(r.gamma,2)}`,
        ok: true
      },
      {
        label: "One-Way Shear Check (IS 456 Table 19)",
        val: `${f(r.tauV, 3)} ≤ ${f(r.tauAllow, 3)} N/mm²`,
        sub: `Vu = ${f(r.vuMax, 2)} kN/m · ks = ${f(r.ks, 2)}, τc = ${f(r.tc, 3)}`,
        ok: r.shearOk
      },
      {
        label: "Corner Torsion Mesh (IS 456 Cl. D-1.8)",
        val: r.discCorners > 0 ? `Ø${r.base.barDist} @ ${r.torsionSpc} mm` : "Not Required",
        sub: r.discCorners > 0 ? `${r.discCorners} corner(s) over ${r.torsionZoneMm} × ${r.torsionZoneMm} mm` : "Continuous edges / One-way slab",
        ok: true
      }
    ];

    const grid = $("slabCheckGrid");
    if(grid){
      grid.innerHTML = checks.map(c => `
        <div class="metric-cell">
          <div class="mc-label">${c.label}</div>
          <div class="mc-val ${c.ok ? "ok" : "fail"}">${esc(c.val)}</div>
          <div class="mc-sub">${esc(c.sub)}</div>
        </div>
      `).join("");
    }

    // Design Strips Table
    const rows = [];
    if(!r.isCant){
      rows.push({
        name: "Short Span (+ve Mid-Span)",
        mu: `${f(r.muxPos, 2)} kN·m/m`,
        astReq: `${Math.ceil(r.xPos.AstReq)} mm²/m`,
        astMin: `${Math.ceil(r.xPos.AstMin)} mm²/m`,
        prov: `Ø${r.xPos.barDia} @ ${r.xPos.spc} mm c/c (${Math.round(r.xPos.AstProv)} mm²/m)`,
        ok: r.xPos.flexDepthOk && r.barDiaOk
      });
    }
    if(r.xNeg){
      rows.push({
        name: r.isCant ? "Cantilever Top Support (-ve)" : "Short Span Support (-ve Top)",
        mu: `${f(r.muxNeg, 2)} kN·m/m`,
        astReq: `${Math.ceil(r.xNeg.AstReq)} mm²/m`,
        astMin: `${Math.ceil(r.xNeg.AstMin)} mm²/m`,
        prov: `Ø${r.xNeg.barDia} @ ${r.xNeg.spc} mm c/c (${Math.round(r.xNeg.AstProv)} mm²/m)`,
        ok: r.xNeg.flexDepthOk && r.barDiaOk
      });
    }
    rows.push({
      name: (r.isCant || r.isOneWayDist) ? "Distribution Steel (Along ly)" : "Long Span (+ve Mid-Span)",
      mu: `${f(r.muyPos, 2)} kN·m/m`,
      astReq: `${Math.ceil(r.yPos.AstReq)} mm²/m`,
      astMin: `${Math.ceil(r.yPos.AstMin)} mm²/m`,
      prov: `Ø${r.yPos.barDia} @ ${r.yPos.spc} mm c/c (${Math.round(r.yPos.AstProv)} mm²/m)`,
      ok: r.yPos.flexDepthOk && r.barDiaOk
    });
    if(r.yNeg){
      rows.push({
        name: "Long Span Support (-ve Top)",
        mu: `${f(r.muyNeg, 2)} kN·m/m`,
        astReq: `${Math.ceil(r.yNeg.AstReq)} mm²/m`,
        astMin: `${Math.ceil(r.yNeg.AstMin)} mm²/m`,
        prov: `Ø${r.yNeg.barDia} @ ${r.yNeg.spc} mm c/c (${Math.round(r.yNeg.AstProv)} mm²/m)`,
        ok: r.yNeg.flexDepthOk && r.barDiaOk
      });
    }
    if(r.discCorners > 0){
      rows.push({
        name: `Corner Torsion Mesh (${r.discCorners} corner${r.discCorners > 1 ? "s" : ""})`,
        mu: "0.75 × Ast,x",
        astReq: `${Math.ceil(r.torsionAst)} mm²/m`,
        astMin: `Zone ${r.torsionZoneMm} mm`,
        prov: `Ø${r.base.barDist} @ ${r.torsionSpc} mm (Top & Bot grid)`,
        ok: true
      });
    }

    if($("slabDetailBody")){
      $("slabDetailBody").innerHTML = rows.map(row => `
        <tr>
          <td><b>${esc(row.name)}</b></td>
          <td class="num">${esc(row.mu)}</td>
          <td class="num">${esc(row.astReq)}</td>
          <td class="num">${esc(row.astMin)}</td>
          <td>${esc(row.prov)}</td>
          <td><span class="fdn-status-pill ${row.ok ? "ok" : "fail"}">${row.ok ? "OK" : "CHECK"}</span></td>
        </tr>
      `).join("");
    }

    // Warnings
    const warns = [];
    if(r.D < r.minDepthReqMm) warns.push(`Adopted thickness ${r.D} mm is less than minimum adopted depth required ${r.minDepthReqMm} mm (dmin = ${Math.ceil(r.dMinReq)} mm for L/d ≤ ${f(r.allowLd, 1)}).`);
    if(!r.shearOk) warns.push(`Shear stress τv (${f(r.tauV, 3)} MPa) exceeds permissible ks·τc (${f(r.tauAllow, 3)} MPa). Increase slab thickness.`);
    if(!r.barDiaOk) warns.push(`Reinforcing bar diameter Ø${r.maxUsedBar} mm exceeds 1/8th of total slab thickness (${f(r.maxBarDiaAllow, 1)} mm) per IS 456 Cl. 26.5.2.2.`);
    if($("slabWarn")) $("slabWarn").textContent = warns.join(" ");

    renderDiagram(r);
    renderReport(r);
    renderFullSheet(r);
  }

  function renderDiagram(r){
    const svg = $("slabDiagram");
    if(!svg) return;

    const maxW = 235, maxH = 175;
    const scale = Math.min(maxW / Math.max(1, r.lyCC), maxH / Math.max(1, r.lxCC));
    const pw = Math.max(95, r.lyCC * scale);
    const ph = Math.max(75, r.lxCC * scale);
    const px = 46 + (maxW - pw) / 2;
    const py = 54 + (maxH - ph) / 2;

    const cont = r.edgeMeta?.cont || { top: true, bottom: true, left: true, right: true };
    const edgeLine = (x1, y1, x2, y2, isCont) => isCont
      ? `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#0b3540" stroke-width="4"/>`
      : `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#64748b" stroke-width="2" stroke-dasharray="6,4"/>`;

    const midX = px + pw / 2;
    const midY = py + ph / 2;
    const cornerSize = Math.min(pw, ph) * 0.22;

    const mainLabel = r.isCant
      ? `Main Top Ø${r.xNeg.barDia}@${r.xNeg.spc}`
      : `Short Span Ø${r.xPos.barDia}@${r.xPos.spc}`;
    const secLabel = `${(r.isCant || r.isOneWayDist) ? "Dist" : "Long"} Ø${r.yPos.barDia}@${r.yPos.spc}`;

    svg.innerHTML = `
      <rect x="0" y="0" width="740" height="300" fill="#ffffff"/>
      <text x="16" y="24" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="#0f172a">PLAN VIEW — ${esc(r.mark)} (${esc(r.slabAction)})</text>
      <text x="395" y="24" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="#0f172a">CROSS-SECTION (Short Span lex = ${f(r.lex, 2)} m)</text>
      <line x1="378" y1="16" x2="378" y2="286" stroke="#e2e8f0" stroke-width="1"/>

      <rect x="${px}" y="${py}" width="${pw}" height="${ph}" fill="#e9f3f5"/>
      ${r.discCorners > 0 ? `<rect x="${px}" y="${py}" width="${cornerSize}" height="${cornerSize}" fill="#fef3c7" stroke="#d97706" stroke-width="1" stroke-dasharray="3,2"/>` : ""}
      ${r.discCorners >= 2 ? `<rect x="${px + pw - cornerSize}" y="${py}" width="${cornerSize}" height="${cornerSize}" fill="#fef3c7" stroke="#d97706" stroke-width="1" stroke-dasharray="3,2"/>` : ""}

      ${edgeLine(px, py, px + pw, py, cont.top)}
      ${edgeLine(px, py + ph, px + pw, py + ph, cont.bottom)}
      ${edgeLine(px, py, px, py + ph, cont.left)}
      ${edgeLine(px + pw, py, px + pw, py + ph, cont.right)}

      <line x1="${midX}" y1="${py + 14}" x2="${midX}" y2="${py + ph - 14}" stroke="#0f5669" stroke-width="2"/>
      <polygon points="${midX - 4},${py + 20} ${midX + 4},${py + 20} ${midX},${py + 12}" fill="#0f5669"/>
      <polygon points="${midX - 4},${py + ph - 20} ${midX + 4},${py + ph - 20} ${midX},${py + ph - 12}" fill="#0f5669"/>

      <line x1="${px + 14}" y1="${midY}" x2="${px + pw - 14}" y2="${midY}" stroke="#c2410c" stroke-width="1.8" stroke-dasharray="5,3"/>
      <rect x="${midX - 74}" y="${midY - 11}" width="148" height="22" rx="3" fill="#ffffff" stroke="#cbd5e1"/>
      <text x="${midX}" y="${midY + 4}" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" font-weight="700" fill="#0f4452">${esc(mainLabel)}</text>

      <text x="${midX}" y="${py + ph + 18}" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" font-weight="700" fill="#334155">c/c ${f(r.lyCC, 2)} m · ley = ${f(r.ley, 2)} m</text>
      <text x="${px - 8}" y="${midY + 4}" text-anchor="end" font-family="Arial,sans-serif" font-size="11" font-weight="700" fill="#334155">lex=${f(r.lex, 2)}m</text>

      <line x1="20" y1="274" x2="44" y2="274" stroke="#0b3540" stroke-width="4"/>
      <text x="50" y="278" font-family="Arial,sans-serif" font-size="11" fill="#334155">Continuous edge</text>
      <line x1="154" y1="274" x2="178" y2="274" stroke="#64748b" stroke-width="2" stroke-dasharray="5,3"/>
      <text x="184" y="278" font-family="Arial,sans-serif" font-size="11" fill="#334155">Discontinuous</text>

      <rect x="415" y="120" width="290" height="58" fill="#f1f5f9" stroke="#334155" stroke-width="1.5"/>
      <rect x="415" y="178" width="28" height="52" fill="#cbd5e1" stroke="#334155" stroke-width="1.2"/>
      ${!r.isCant ? `<rect x="677" y="178" width="28" height="52" fill="#cbd5e1" stroke="#334155" stroke-width="1.2"/>` : ""}
      <line x1="422" y1="168" x2="698" y2="168" stroke="#0f5669" stroke-width="2.5"/>
      ${r.xNeg ? `<line x1="422" y1="130" x2="${r.isCant ? 698 : 498}" y2="130" stroke="#c2410c" stroke-width="2.5"/>` : ""}
      ${(r.xNeg && !r.isCant) ? `<line x1="622" y1="130" x2="698" y2="130" stroke="#c2410c" stroke-width="2.5"/>` : ""}
      ${[450, 485, 520, 555, 590, 625, 660].map(cx => `<circle cx="${cx}" cy="162" r="2.5" fill="#c2410c"/>`).join("")}

      <line x1="715" y1="120" x2="715" y2="178" stroke="#0f172a" stroke-width="1.2"/>
      <text x="720" y="153" font-family="Arial,sans-serif" font-size="11.5" font-weight="700" fill="#0f172a">D=${r.D}</text>

      <text x="560" y="96" text-anchor="middle" font-family="Arial,sans-serif" font-size="11.5" font-weight="700" fill="#c2410c">${r.xNeg ? `Top Negative: Ø${r.xNeg.barDia} @ ${r.xNeg.spc} mm c/c` : "Nominal Top Holding Bars at Supports"}</text>
      <text x="560" y="210" text-anchor="middle" font-family="Arial,sans-serif" font-size="11.5" font-weight="700" fill="#0f5669">Bottom Main: ${esc(mainLabel)}</text>
      <text x="560" y="232" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" fill="#475569">${esc(secLabel)} · bw=${r.bwMm} mm · Ø ≤ D/8 (${f(r.maxBarDiaAllow, 1)} mm)</text>
    `;
  }

  function renderReport(r){
    const proj = $("slabRepProject");
    if(proj){
      proj.textContent = r.base.projectTitle ? `Project: ${r.base.projectTitle}` : "";
      proj.hidden = !r.base.projectTitle;
    }

    const row = (lbl, val, note="", cls="") => `
      <div class="doc-row ${cls}">
        <div class="doc-lbl">${lbl}</div>
        <div class="doc-eq">=</div>
        <div class="doc-val">${val}</div>
        <div class="doc-note">${note}</div>
      </div>`;

    const rowsHtml = [
      row("Panel Mark & Action", esc(r.mark), `${esc(r.slabAction)} (ley/lex = ${f(r.aspect, 2)})`, "bold"),
      row("Materials & Max Bar Dia (≤ D/8)", `M${r.base.fck} / Fe${r.base.fy}`, `Ømax = ${f(r.maxBarDiaAllow, 1)} mm (Provided Ø${r.maxUsedBar})`, ""),
      row("Center-to-Center & Clear Span", `${f(r.lxCC, 2)} × ${f(r.lyCC, 2)} m`, `bw = ${r.bwMm} mm → Clear ${f(r.lxClear, 2)} × ${f(r.lyClear, 2)} m`, ""),
      row("Effective Length lex × ley", `${f(r.lex, 2)} × ${f(r.ley, 2)} m`, "min(c/c distance, clear + eff. depth)", "bold"),
      row("Adopted Slab Thickness (D)", `${r.D} mm`, `Min Adopted Dmin = ${r.minDepthReqMm} mm (dmin = ${Math.ceil(r.dMinReq)} mm)`, "bold highlight"),
      row("Service Load Breakdown", `${f(r.wService, 2)} kN/m²`, `Self ${f(r.selfWt,2)} + FF ${f(r.ff,1)} + Part ${f(r.part,1)} + LL ${f(r.ll,1)}`, ""),
      row("Factored Design Load (1.5 × w)", `${f(r.wu, 2)} kN/m²`, `Load factor = ${f(r.gamma, 2)}`, "bold"),
      row("Design Moment (Mux+ / Mux-)", `${f(r.muxPos, 2)} / ${f(r.muxNeg, 2)} kN·m/m`, r.isCant ? "Cantilever" : `αx+ = ${f(r.axPos, 3)}`, ""),
      row("Short Span Rebar (Bot / Top)", `Ø${r.xPos.barDia} @ ${r.xPos.spc} mm`, r.xNeg ? `Top Ø${r.xNeg.barDia} @ ${r.xNeg.spc} mm` : "Bottom mesh", "bold"),
      row((r.isCant || r.isOneWayDist) ? "Distribution Rebar" : "Long Span Rebar", `Ø${r.yPos.barDia} @ ${r.yPos.spc} mm`, r.yNeg ? `Top Ø${r.yNeg.barDia} @ ${r.yNeg.spc} mm` : "IS 456 Cl. 26.5.2.1", ""),
      row("Deflection (Cl. 24.1) & Shear", `L/d ${f(r.actualLd, 1)} ≤ ${f(r.allowLd, 1)}`, `${r.basicRatio}×${f(r.deformedFactor,1)} · τv ≤ τc (${r.overallOk ? "SAFE" : "REVISE"})`, r.overallOk ? "bold ok" : "bold fail")
    ].join("");

    if($("slabRepRows")) $("slabRepRows").innerHTML = rowsHtml;

    const wrap = $("slabRepSchedWrap");
    const tbody = $("slabRepSchedBody");
    if(wrap && tbody){
      if(slabSchedule.length === 0){
        wrap.hidden = true;
      } else {
        wrap.hidden = false;
        tbody.innerHTML = slabSchedule.map(item => {
          const res = computeSlabCore(r.base, item);
          return `
            <tr>
              <td><b>${esc(res.mark)}</b></td>
              <td>${f(res.lex, 2)} × ${f(res.ley, 2)}</td>
              <td>${esc(res.slabAction)}</td>
              <td class="num">${res.D} mm</td>
              <td>Ø${res.xPos.barDia} @ ${res.xPos.spc}${res.xNeg ? ` / Top @${res.xNeg.spc}` : ""}</td>
              <td>Ø${res.yPos.barDia} @ ${res.yPos.spc}</td>
              <td class="${res.overallOk ? "ok" : "fail"}">${res.overallOk ? "SAFE" : "REVISE"}</td>
            </tr>`;
        }).join("");
      }
    }
  }

  function renderFullSheet(r){
    const tr = (p, fml, v, cl, cls="") => `<tr class="${cls}"><td>${p}</td><td class="ex">${fml}</td><td class="val">${v}</td><td class="cl">${cl}</td></tr>`;
    const grp = title => `<tr class="grp"><td colspan="4">${title}</td></tr>`;

    const html = [
      grp("1. Center-to-Center Span, Effective Length & Slab Type (IS 456 Cl. 22.2)"),
      tr("Center-to-Center Span (Lx,c/c × Ly,c/c)", "User input between support centers", `${f(r.lxCC, 2)} m × ${f(r.lyCC, 2)} m`, "Input"),
      tr("Support Width bw", "Supporting beam / wall thickness", `${r.bwMm} mm (${f(r.bwM, 3)} m)`, "Input"),
      tr("Clear Span (Lx,clear × Ly,clear)", "c/c distance − support width bw", `${f(r.lxClear, 3)} m × ${f(r.lyClear, 3)} m`, "Geometry"),
      tr("Effective Length lex", `min(${f(r.lxCC,2)}, ${f(r.lxClear,2)} + ${f(r.dx/1000,3)})`, `${f(r.lex, 3)} m`, "Cl. 22.2"),
      tr("Effective Length ley", `min(${f(r.lyCC,2)}, ${f(r.lyClear,2)} + ${f(r.dy/1000,3)})`, `${f(r.ley, 3)} m`, "Cl. 22.2"),
      tr("Aspect Ratio ley / lex & Type", "≤ 2.0 Two-Way; > 2.0 One-Way", `${f(r.aspect, 2)} → ${r.slabAction}`, "Cl. 24.4", "key"),

      grp("2. Depth Check & Bar Diameter Rule (IS 456 Cl. 24.1 & 26.5.2.2)"),
      tr("Basic Span / Effective Depth Ratio", `${r.edgeMeta.supportClass} slab (SS=35, Cont=40)`, `${r.basicRatio}`, "Cl. 24.1"),
      tr("Deformed Bar Modification Factor", r.isDeformed ? "0.8 for Fe415 / Fe500 deformed bars" : "1.0 for Fe250 mild steel", `× ${f(r.deformedFactor, 1)} → Allow L/d = ${f(r.allowLd, 1)}`, "Cl. 24.1"),
      tr("Min Effective Depth Req. dmin", `max(lex/${f(r.allowLd,1)}, flexure dreq)`, `${Math.ceil(r.dMinReq)} mm`, "Cl. 24.1"),
      tr("Min Adopted Overall Depth Dmin", `dmin + cover (${r.base.cover}) + Øx/2`, `${r.minDepthReqMm} mm (Adopted ${r.D} mm)`, "Adopted", "key"),
      tr("Max Reinforcing Bar Dia (D / 8)", "Bar dia shall not exceed 1/8th of slab thickness", `Ø${r.maxUsedBar} mm ≤ ${f(r.maxBarDiaAllow, 1)} mm (${r.barDiaOk ? "OK" : "EXCEEDS"})`, "Cl. 26.5.2.2"),

      grp("3. Load Calculation Breakdown (IS 875 Part 1 & 2)"),
      tr("Self-Weight of Slab", `${r.D} mm × 25 kN/m³`, `${f(r.selfWt, 3)} kN/m²`, "IS 875-1"),
      tr("Floor Finish (FF)", "Screed & flooring load", `${f(r.ff, 2)} kN/m²`, "IS 875-1"),
      tr("Partition Wall Load (PW)", "Internal non-load-bearing wall allowance", `${f(r.part, 2)} kN/m²`, "IS 875-1"),
      tr("Live Load (LL)", "Residential room occupancy load", `${f(r.ll, 2)} kN/m²`, "IS 875-2"),
      tr("Total Service Load (w)", "Self-Wt + FF + Partition Wall + Live Load", `${f(r.wService, 2)} kN/m²`, "Service"),
      tr("Factored Design Load (wu)", `${f(r.gamma, 2)} × ${f(r.wService, 2)} kN/m²`, `${f(r.wu, 2)} kN/m²`, "Cl. 36.4", "key"),

      grp("4. Bending Moments, Rebar & Shear (IS 456 Annex D, G & Table 19)"),
      tr("Moment Coefficients (αx+ / αx-)", r.edgeMeta?.label || "IS 456", `${f(r.axPos, 3)} / ${f(r.axNeg, 3)}`, "Table 26/27"),
      tr("Short Span Moments (Mux+ / Mux-)", "αx · wu · lex²", `${f(r.muxPos, 2)} / ${f(r.muxNeg, 2)} kN·m/m`, "Annex D"),
      tr("Short Span Bottom Steel", `Req ${Math.ceil(r.xPos.AstReq)} mm²/m`, `Ø${r.xPos.barDia} @ ${r.xPos.spc} mm (${Math.round(r.xPos.AstProv)} mm²/m)`, "Annex G"),
      ...(r.xNeg ? [tr("Short Span Top / Support Steel", `Req ${Math.ceil(r.xNeg.AstReq)} mm²/m`, `Ø${r.xNeg.barDia} @ ${r.xNeg.spc} mm (${Math.round(r.xNeg.AstProv)} mm²/m)`, "Annex G")] : []),
      tr("Long / Distribution Steel", `Req ${Math.ceil(r.yPos.AstReq)} mm²/m`, `Ø${r.yPos.barDia} @ ${r.yPos.spc} mm (${Math.round(r.yPos.AstProv)} mm²/m)`, "Cl. 26.5.2.1"),
      ...(r.discCorners > 0 ? [tr("Corner Torsion Mesh", `0.75 × Ast,x over ${r.torsionZoneMm} mm`, `Ø${r.base.barDist} @ ${r.torsionSpc} mm (Top & Bot)`, "Cl. D-1.8")] : []),
      tr("Nominal Shear Stress τv", `Vu = ${f(r.vuMax, 2)} kN/m`, `${f(r.tauV, 3)} N/mm² ≤ ${f(r.tauAllow, 3)} N/mm²`, "Table 19")
    ].join("");

    if($("slabSheet")) $("slabSheet").innerHTML = html;
  }

  /* ---------- Slab Panel Schedule Management ---------- */
  function renderSchedule(){
    const base = readBase();
    const wrap = $("slabSchedWrap");
    const empty = $("slabEmptyMsg");
    const tbody = $("slabSchedBody");
    const strip = $("slabSummaryStrip");
    const badge = $("slabJumpCount");

    if(badge) badge.textContent = String(slabSchedule.length);
    if(!wrap || !empty || !tbody) return;

    if(slabSchedule.length === 0){
      wrap.hidden = true;
      empty.hidden = false;
      if(strip) strip.hidden = true;
      return;
    }

    wrap.hidden = false;
    empty.hidden = true;

    let failCount = 0;
    tbody.innerHTML = slabSchedule.map(row => {
      const res = computeSlabCore(base, row);
      if(!res.overallOk) failCount++;
      const isActive = row.uid === activeSlabRowId;
      return `
        <tr data-slab-uid="${row.uid}" class="${isActive ? "iso-row-active" : ""}">
          <td class="xl-in-user"><input type="text" data-sf="mark" value="${esc(row.mark)}"></td>
          <td class="xl-in-user"><input type="number" step="0.05" min="0.8" class="num" data-sf="lxCC" value="${f(row.lxCC, 2)}"></td>
          <td class="xl-in-user"><input type="number" step="0.05" min="0.8" class="num" data-sf="lyCC" value="${f(row.lyCC, 2)}"></td>
          <td class="xl-in-user"><input type="number" step="0.5" min="0.5" class="num" data-sf="ll" value="${f(row.ll, 1)}"></td>
          <td class="xl-locked">${f(res.lex, 2)} × ${f(res.ley, 2)} m</td>
          <td class="xl-locked">${esc(res.slabAction)}</td>
          <td class="xl-locked num">${res.minDepthReqMm} mm</td>
          <td class="xl-in-user"><input type="number" step="5" min="85" class="num" data-sf="D" value="${row.D}"></td>
          <td class="xl-locked">Ø${res.xPos.barDia} @ ${res.xPos.spc}${res.xNeg ? ` / Top @${res.xNeg.spc}` : ""}</td>
          <td class="xl-locked">Ø${res.yPos.barDia} @ ${res.yPos.spc}</td>
          <td class="xl-locked ctr ${res.overallOk ? "ok" : "fail"}">${res.overallOk ? "SAFE" : "REVISE"}</td>
          <td class="iso-row-btns">
            <button type="button" class="iso-row-btn" data-slab-load="${row.uid}">Load</button>
            <button type="button" class="iso-row-btn" data-slab-fix="${row.uid}" title="Adopt Min Depth">Auto-D</button>
            <button type="button" class="iso-row-btn del" data-slab-del="${row.uid}" title="Remove">✕</button>
          </td>
        </tr>`;
    }).join("");

    if(strip){
      strip.hidden = false;
      strip.innerHTML = `
        <span>Total Panels: <b>${slabSchedule.length}</b></span>
        <span>Passing IS 456: <b class="${failCount === 0 ? "ok" : "fail"}">${slabSchedule.length - failCount} / ${slabSchedule.length}</b></span>
      `;
    }

    tbody.querySelectorAll("input[data-sf]").forEach(inp => {
      inp.addEventListener("change", () => {
        const tr = inp.closest("tr");
        const uid = Number(tr?.getAttribute("data-slab-uid"));
        const field = inp.getAttribute("data-sf");
        const item = slabSchedule.find(s => s.uid === uid);
        if(!item || !field) return;
        if(field === "mark") item.mark = inp.value.trim() || item.mark;
        else item[field] = Math.max(field === "D" ? 85 : 0.5, +inp.value || item[field]);
        renderSchedule();
        update();
      });
    });

    tbody.querySelectorAll("[data-slab-load]").forEach(btn => {
      btn.addEventListener("click", () => {
        const uid = Number(btn.getAttribute("data-slab-load"));
        const item = slabSchedule.find(s => s.uid === uid);
        if(!item) return;
        activeSlabRowId = uid;
        applyPanelToDom(item);
        if($("slabUpdateBtn")) $("slabUpdateBtn").hidden = false;
        update();
        renderSchedule();
        showSlabToast(`Loaded "${item.mark}" for editing.`);
      });
    });

    tbody.querySelectorAll("[data-slab-fix]").forEach(btn => {
      btn.addEventListener("click", () => {
        const uid = Number(btn.getAttribute("data-slab-fix"));
        const item = slabSchedule.find(s => s.uid === uid);
        if(!item) return;
        const res = computeSlabCore(readBase(), item);
        item.D = res.minDepthReqMm;
        renderSchedule();
        update();
        showSlabToast(`Adopted D = ${item.D} mm for "${item.mark}".`);
      });
    });

    tbody.querySelectorAll("[data-slab-del]").forEach(btn => {
      btn.addEventListener("click", () => {
        const uid = Number(btn.getAttribute("data-slab-del"));
        slabSchedule = slabSchedule.filter(s => s.uid !== uid);
        if(activeSlabRowId === uid){
          activeSlabRowId = null;
          if($("slabUpdateBtn")) $("slabUpdateBtn").hidden = true;
        }
        renderSchedule();
        update();
      });
    });
  }

  function applyPanelToDom(p){
    if($("slabMark")) $("slabMark").value = p.mark || "S1";
    if($("slabRoomType") && p.roomType) $("slabRoomType").value = p.roomType;
    if($("slabLxCC")) $("slabLxCC").value = p.lxCC;
    if($("slabLyCC")) $("slabLyCC").value = p.lyCC;
    if($("slabBeamW")) $("slabBeamW").value = p.bw;
    if($("slabEdgeCase")) $("slabEdgeCase").value = p.edgeCase;
    if($("slabFF")) $("slabFF").value = p.ff;
    if($("slabPart")) $("slabPart").value = p.part;
    if($("slabLL")) $("slabLL").value = p.ll;
    if($("slabGamma")) $("slabGamma").value = p.gamma;
    if($("slabDepth")) $("slabDepth").value = p.D;
  }

  /* ---------- Report Export (PNG & Text) ---------- */
  function buildSlabCanvas(){
    if(!lastSlab) return null;
    const r = lastSlab;
    const lines = [
      ["Panel Mark & Type", `${r.mark}  (${r.slabAction}, ley/lex = ${f(r.aspect, 2)})`],
      ["Materials & Max Dia", `M${r.base.fck} · Fe${r.base.fy} · Max Bar Dia ≤ D/8 (${f(r.maxBarDiaAllow, 1)} mm)`],
      ["c/c Span & Support", `${f(r.lxCC, 2)} × ${f(r.lyCC, 2)} m · bw = ${r.bwMm} mm → Clear ${f(r.lxClear, 2)} × ${f(r.lyClear, 2)} m`],
      ["Effective Span lex×ley", `${f(r.lex, 2)} × ${f(r.ley, 2)} m  (min of c/c or clear + eff. depth)`],
      ["Adopted Thickness (D)", `${r.D} mm  (Min Adopted Dmin = ${r.minDepthReqMm} mm, dmin = ${Math.ceil(r.dMinReq)} mm)`],
      ["Load Calculation", `Self ${f(r.selfWt,2)} + FF ${f(r.ff,1)} + Part ${f(r.part,1)} + LL ${f(r.ll,1)} = ${f(r.wService,2)} → wu = ${f(r.wu, 2)} kN/m²`],
      ["Design Moments", `Mux+ = ${f(r.muxPos, 2)} kN·m/m   |   Mux- = ${f(r.muxNeg, 2)} kN·m/m`],
      ["Short Span Rebar", `Bottom: Ø${r.xPos.barDia} @ ${r.xPos.spc} mm c/c${r.xNeg ? `   |   Top: Ø${r.xNeg.barDia} @ ${r.xNeg.spc} mm c/c` : ""}`],
      [(r.isCant || r.isOneWayDist) ? "Distribution Steel" : "Long Span Rebar", `Ø${r.yPos.barDia} @ ${r.yPos.spc} mm c/c${r.yNeg ? `   |   Top: Ø${r.yNeg.barDia} @ ${r.yNeg.spc} mm c/c` : ""}`],
      ["Deflection & Shear", `L/d = ${f(r.actualLd, 1)} ≤ ${f(r.allowLd, 1)} (${r.basicRatio}×${f(r.deformedFactor,1)})  |  τv ≤ τc`],
      ["Overall Status", r.overallOk ? "SAFE — Complies with IS 456:2000" : "REVISE SLAB THICKNESS"]
    ];

    const W = 880;
    const H = 170 + lines.length * 32 + (slabSchedule.length ? (slabSchedule.length * 24 + 70) : 20);
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#0f5669";
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, W - 40, H - 40);

    ctx.fillStyle = "#0f172a";
    ctx.textAlign = "center";
    ctx.font = "700 20px Arial, sans-serif";
    ctx.fillText("Residential RC Slab Design Calculation Sheet (IS 456:2000)", W / 2, 54);
    if(r.base.projectTitle){
      ctx.fillStyle = "#0f5669";
      ctx.font = "600 13px Arial, sans-serif";
      ctx.fillText(`Project: ${r.base.projectTitle}`, W / 2, 76);
    }

    ctx.textAlign = "left";
    let y = 112;
    for(const [k, v] of lines){
      ctx.fillStyle = "#334155";
      ctx.font = "600 13px Arial, sans-serif";
      ctx.fillText(k, 42, y);
      ctx.fillStyle = "#0f172a";
      ctx.font = "700 13px Arial, sans-serif";
      ctx.fillText(`:  ${v}`, 240, y);
      y += 32;
    }

    if(slabSchedule.length > 0){
      y += 12;
      ctx.fillStyle = "#0f4452";
      ctx.font = "700 13px Arial, sans-serif";
      ctx.fillText("Building Slab Schedule Summary", 42, y);
      y += 22;
      for(const item of slabSchedule){
        const sr = computeSlabCore(r.base, item);
        ctx.fillStyle = "#0f172a";
        ctx.font = "500 12px Arial, sans-serif";
        ctx.fillText(`${sr.mark}  |  lex×ley=${f(sr.lex,2)}×${f(sr.ley,2)}m  |  D=${sr.D}mm  |  Short: Ø${sr.xPos.barDia}@${sr.xPos.spc}  |  Long: Ø${sr.yPos.barDia}@${sr.yPos.spc}  |  ${sr.overallOk ? "SAFE" : "REVISE"}`, 42, y);
        y += 22;
      }
    }

    ctx.fillStyle = "#64748b";
    ctx.font = "400 11px Arial, sans-serif";
    ctx.fillText(`Generated by Structural Tools  |  ${new Date().toISOString().slice(0, 10)}`, 42, H - 30);
    return canvas;
  }

  function downloadSlabPng(){
    const c = buildSlabCanvas();
    if(!c) return;
    c.toBlob(blob => {
      if(!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "IS456_Residential_Slab_Design.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showSlabToast("Slab report PNG saved.");
    }, "image/png");
  }

  function copySlabImg(){
    const c = buildSlabCanvas();
    if(!c || !navigator.clipboard || typeof ClipboardItem === "undefined"){
      showSlabToast("Image copy not supported; use Save Report Image (PNG).");
      return;
    }
    c.toBlob(async blob => {
      if(!blob) return;
      try{
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        showSlabToast("Slab report image copied.");
      }catch{
        showSlabToast("Image copy blocked; use Save Report Image (PNG).");
      }
    }, "image/png");
  }

  function copySlabText(){
    if(!lastSlab) return;
    const r = lastSlab;
    const txt = [
      `IS 456:2000 Residential Slab Design — ${r.mark}`,
      ...(r.base.projectTitle ? [`Project: ${r.base.projectTitle}`] : []),
      `c/c Span: ${f(r.lxCC,2)} × ${f(r.lyCC,2)} m, Support Width bw = ${r.bwMm} mm -> Clear ${f(r.lxClear,2)} × ${f(r.lyClear,2)} m`,
      `Effective Span: lex = ${f(r.lex,2)} m, ley = ${f(r.ley,2)} m, Ratio ley/lex = ${f(r.aspect,2)} -> ${r.slabAction}`,
      `Depth Check (Cl. 24.1): Basic L/d = ${r.basicRatio} × ${f(r.deformedFactor,1)} = ${f(r.allowLd,1)}, Min Adopted Dmin = ${r.minDepthReqMm} mm, Adopted D = ${r.D} mm`,
      `Max Bar Dia Rule (Cl. 26.5.2.2): Bar dia <= D/8 (${f(r.maxBarDiaAllow,1)} mm)`,
      `Load: Self ${f(r.selfWt,2)} + FF ${f(r.ff,1)} + Partition ${f(r.part,1)} + LL ${f(r.ll,1)} = ${f(r.wService,2)} kN/m² -> Factored wu = ${f(r.wu,2)} kN/m²`,
      `Short Span Rebar: Ø${r.xPos.barDia} @ ${r.xPos.spc} mm c/c${r.xNeg ? ` (Top Ø${r.xNeg.barDia} @ ${r.xNeg.spc} mm)` : ""}`,
      `Long/Dist Rebar: Ø${r.yPos.barDia} @ ${r.yPos.spc} mm c/c`,
      `Status: ${r.overallOk ? "SAFE" : "REVISE"}`
    ].join("\n");
    try{
      navigator.clipboard.writeText(txt).then(
        () => showSlabToast("Slab summary copied."),
        () => showSlabToast("Copy blocked.")
      );
    }catch{
      showSlabToast("Copy blocked.");
    }
  }

  function update(){
    const base = readBase();
    const inp = readDomPanel();
    lastSlab = computeSlabCore(base, inp);
    renderResults(lastSlab);
  }

  function init(){
    const ids = [
      "slabProjectTitle", "slabFck", "slabFy", "slabCover", "slabBarMain", "slabBarDist",
      "slabMark", "slabLxCC", "slabLyCC", "slabBeamW", "slabEdgeCase", "slabFF", "slabPart", "slabLL", "slabGamma", "slabDepth"
    ];
    for(const id of ids){
      const el = $(id);
      if(el){
        el.addEventListener("input", update);
        el.addEventListener("change", update);
      }
    }

    $("slabRoomType")?.addEventListener("change", () => {
      const key = $("slabRoomType").value;
      const pre = ROOM_PRESETS[key];
      if(pre){
        if($("slabLL")) $("slabLL").value = pre.ll;
        if($("slabFF")) $("slabFF").value = pre.ff;
        if($("slabPart")) $("slabPart").value = pre.part;
        if($("slabEdgeCase")) $("slabEdgeCase").value = pre.edge;
        if($("slabMark")) $("slabMark").value = pre.mark;
        update();
        showSlabToast(`Applied ${pre.label} loads (IS 875 Part 2).`);
      }
    });

    $("slabAutoDepthBtn")?.addEventListener("click", () => {
      update();
      if(!lastSlab) return;
      if($("slabDepth")) $("slabDepth").value = lastSlab.minDepthReqMm;
      update();
      showSlabToast(`Adopted minimum passing thickness D = ${lastSlab.minDepthReqMm} mm.`);
    });

    $("slabAddBtn")?.addEventListener("click", () => {
      const inp = readDomPanel();
      const row = { ...inp, uid: nextSlabUid++ };
      slabSchedule.push(row);
      activeSlabRowId = row.uid;
      if($("slabUpdateBtn")) $("slabUpdateBtn").hidden = false;
      renderSchedule();
      update();
      showSlabToast(`Added "${row.mark}" to slab schedule.`);
    });

    $("slabUpdateBtn")?.addEventListener("click", () => {
      if(!activeSlabRowId) return;
      const idx = slabSchedule.findIndex(s => s.uid === activeSlabRowId);
      if(idx === -1) return;
      slabSchedule[idx] = { ...readDomPanel(), uid: activeSlabRowId };
      renderSchedule();
      update();
      showSlabToast(`Updated "${slabSchedule[idx].mark}".`);
    });

    $("slabClearSchedBtn")?.addEventListener("click", () => {
      slabSchedule = [];
      activeSlabRowId = null;
      if($("slabUpdateBtn")) $("slabUpdateBtn").hidden = true;
      renderSchedule();
      update();
    });

    $("slabSaveReportImg")?.addEventListener("click", downloadSlabPng);
    $("slabCopyReportImg")?.addEventListener("click", copySlabImg);
    $("slabCopyText")?.addEventListener("click", copySlabText);

    slabSchedule = exampleSchedule();
    activeSlabRowId = slabSchedule[0].uid;
    if($("slabUpdateBtn")) $("slabUpdateBtn").hidden = false;
    renderSchedule();
    update();
  }

  function exampleSchedule(){
    return [
      { uid: nextSlabUid++, mark: "S1 — Living / Bedroom", roomType: "bedroom", lxCC: 3.83, lyCC: 4.63, bw: 230, edgeCase: "case1", ff: 1.0, part: 1.0, ll: 2.0, gamma: 1.5, D: 150 },
      { uid: nextSlabUid++, mark: "S2 — Kitchen", roomType: "kitchen", lxCC: 3.03, lyCC: 3.63, bw: 230, edgeCase: "case4", ff: 1.2, part: 0.5, ll: 2.0, gamma: 1.5, D: 125 }
    ];
  }

  /* ---------- Saving and loading a building (js/buildings.js) ---------- */
  const SLAB_EXAMPLE = {
    slabProjectTitle: "", slabFck: "20", slabFy: "500", slabCover: "20", slabBeamW: "230", slabBarMain: "10", slabBarDist: "8",
    slabRoomType: "bedroom", slabMark: "S1 — Living / Bedroom", slabLxCC: "3.83", slabLyCC: "4.63", slabEdgeCase: "case1",
    slabDepth: "150", slabFF: "1.0", slabPart: "1.0", slabLL: "2.0", slabGamma: "1.50"
  };

  // The open row is stored by position, because row ids are handed out again on loading
  function getState(){
    const fields = {};
    Object.keys(SLAB_EXAMPLE).forEach(id => { fields[id] = $(id).value; });
    return {
      fields,
      schedule: slabSchedule.map(({ uid, ...row }) => row),
      activeRow: slabSchedule.findIndex(s => s.uid === activeSlabRowId)
    };
  }

  function setState(st){
    if(!st || typeof st !== "object") return;
    Object.keys(SLAB_EXAMPLE).forEach(id => {
      const v = st.fields?.[id];
      if(v !== undefined && v !== null) $(id).value = String(v);
    });
    slabSchedule = (Array.isArray(st.schedule) ? st.schedule : []).map(r => ({
      mark: String(r.mark ?? "S1"), roomType: String(r.roomType ?? "bedroom"),
      lxCC: +r.lxCC || 3.83, lyCC: +r.lyCC || 4.63, bw: +r.bw || 230, edgeCase: String(r.edgeCase ?? "case1"),
      ff: +r.ff || 0, part: +r.part || 0, ll: +r.ll || 2, gamma: +r.gamma || 1.5, D: +r.D || 125,
      uid: nextSlabUid++
    }));
    activeSlabRowId = slabSchedule[st.activeRow]?.uid ?? null;
    if($("slabUpdateBtn")) $("slabUpdateBtn").hidden = activeSlabRowId === null;
    renderSchedule();
    update();
  }

  function resetState(){
    setState({ fields: SLAB_EXAMPLE, schedule: exampleSchedule(), activeRow: 0 });
  }

  window.SlabCalc = { getState, setState, resetState };

  init();
})();
