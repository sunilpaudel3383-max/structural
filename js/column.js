(function(){
  const $ = id => document.getElementById(id);
  const f = (x, n=2) => Number(x).toFixed(n);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const REBAR_DIAS = [40, 36, 32, 28, 25, 20, 16, 12, 10, 8];
  const SUGGEST_DIAS = [40, 36, 32, 28, 25, 20, 16, 12];

  let codeMode = "both"; // "both" | "nbc" | "is"
  let lastCol = null;
  let lastSuggestions = [];

  const CODE_META = {
    both: {
      title: "NBC 105:2025 & IS 456:2000 / IS 13920:2016",
      desc: "Evaluates both NBC 105:2025 and IS 456:2000 / IS 13920:2016 side-by-side and enforces the stricter governing limit.",
      refShort: "NBC Cl. 4.2 & IS 13920 Cl. 7.1",
      ratioRule: "NBC > 0.45 & IS ≥ 0.40 (Governing > 0.45)"
    },
    nbc: {
      title: "NBC 105:2025 (Clauses 4.2 & 4.4.2)",
      desc: "Applies Nepal Building Code NBC 105:2025 dimensional limits (≥ 300 mm, ≥ 20·db, b/D > 0.45), joint anchorage, and confining stirrup spacing.",
      refShort: "NBC 105:2025 Cl. 4.2",
      ratioRule: "NBC 105:2025 Cl. 4.2.1(c): b/D > 0.45"
    },
    is: {
      title: "IS 456:2000 & IS 13920:2016",
      desc: "Applies Indian Standards IS 13920:2016 Cl. 7.1 & 7.4 (≥ 300 mm, ≥ 20·db anchorage, b/D ≥ 0.40) and IS 456:2000 Cl. 26.2.1 & 26.5.3.",
      refShort: "IS 13920 Cl. 7.1 & IS 456 Cl. 26",
      ratioRule: "IS 13920:2016 Cl. 7.1.2: b/D ≥ 0.40"
    }
  };

  // Floor-wise & Column-wise Reinforcement Schedule State
  const schedule = {
    cols: ["C1", "C2"],
    floors: ["Foundation – GF", "GF – 1F", "1F – 2F"],
    selectedCol: 0,
    selectedFloor: 0,
    cells: {}
  };

  function cellKey(fi, ci){ return `${fi}:${ci}`; }

  function rebarCountsToSummary(counts, bMm, DMm, shape){
    let as = 0;
    let totalBars = 0;
    const parts = [];
    REBAR_DIAS.forEach(d => {
      const q = Math.max(0, Math.floor(counts[d] || 0));
      if(q > 0){
        parts.push(`${q}-Ø${d}`);
        as += q * (Math.PI * d * d / 4);
        totalBars += q;
      }
    });
    const ag = shape === "circular" ? (Math.PI * DMm * DMm / 4) : (bMm * DMm);
    const pct = ag > 0 ? (as / ag) * 100 : 0;
    return {
      text: parts.length ? parts.join(" + ") : "No bars",
      as,
      pct,
      totalBars
    };
  }

  function makeCellSnapshot(shape, unit, wRaw, dRaw, counts, tieDia, stirrupConfig, stirrupEnd, stirrupMid){
    const bMm = unit === "in" ? wRaw * 25.4 : wRaw;
    const DMm = unit === "in" ? dRaw * 25.4 : dRaw;
    const sizeText = shape === "circular"
      ? (unit === "in" ? `Ø${dRaw}" (${Math.round(DMm)} mm Circ.)` : `Ø${f(DMm,0)} mm (Circ.)`)
      : (unit === "in" ? `${wRaw}"×${dRaw}" (${Math.round(bMm)}×${Math.round(DMm)} mm)` : `${f(bMm,0)} × ${f(DMm,0)} mm`);
    const sum = rebarCountsToSummary(counts, bMm, DMm, shape);
    const stirrupText = `${stirrupConfig}: Ø${tieDia} @ ${stirrupEnd}/${stirrupMid} mm c/c`;
    return {
      shape: shape || "rectangular",
      unit, wRaw, dRaw, bMm, DMm,
      rebarCounts: { ...counts },
      tieDia, stirrupConfig, stirrupEnd, stirrupMid,
      sizeText,
      rebarText: sum.text,
      asProv: sum.as,
      pPct: sum.pct,
      totalBars: sum.totalBars,
      stirrupText
    };
  }

  function seedDefaultSchedule(){
    schedule.cells[cellKey(0, 0)] = makeCellSnapshot("rectangular", "mm", 540, 540, {25:0,20:8,16:4,12:4,10:0,8:0}, 8, "2L + Ties", 100, 150);
    schedule.cells[cellKey(1, 0)] = makeCellSnapshot("rectangular", "mm", 540, 540, {25:0,20:4,16:8,12:0,10:0,8:0}, 8, "2L + Ties", 100, 150);
    schedule.cells[cellKey(2, 0)] = makeCellSnapshot("rectangular", "mm", 540, 540, {25:0,20:0,16:8,12:4,10:0,8:0}, 8, "2L + Ties", 100, 150);

    schedule.cells[cellKey(0, 1)] = makeCellSnapshot("rectangular", "mm", 450, 450, {25:0,20:4,16:4,12:4,10:0,8:0}, 8, "2L + Diamond", 100, 150);
    schedule.cells[cellKey(1, 1)] = makeCellSnapshot("rectangular", "mm", 450, 450, {25:0,20:0,16:8,12:0,10:0,8:0}, 8, "2L + Diamond", 100, 150);
    schedule.cells[cellKey(2, 1)] = makeCellSnapshot("rectangular", "mm", 450, 450, {25:0,20:0,16:4,12:4,10:0,8:0}, 8, "2L + Diamond", 100, 150);
  }

  function showColToast(msg){
    const el = $("colToast");
    if(!el) return;
    el.textContent = msg;
    clearTimeout(showColToast._t);
    showColToast._t = setTimeout(()=>{ el.textContent = ""; }, 3000);
  }

  function tauBd(fck){
    if(fck >= 40) return 1.9;
    if(fck >= 35) return 1.7;
    if(fck >= 30) return 1.5;
    if(fck >= 25) return 1.4;
    if(fck >= 20) return 1.2;
    return 1.0;
  }

  function readColParams(){
    const shape = $("colShape")?.value || "rectangular";
    const unit = $("colDimUnit").value;
    const dRaw = +$("colDepth").value;
    const wRaw = shape === "circular" ? dRaw : +$("colWidth").value;
    const DMm = unit === "in" ? dRaw * 25.4 : dRaw;
    const bMm = shape === "circular" ? DMm : (unit === "in" ? wRaw * 25.4 : wRaw);

    const rebar = REBAR_DIAS.map(dia => {
      const input = document.querySelector(`.rebar-qty[data-dia="${dia}"]`);
      const qty = Math.max(0, Math.floor(+(input?.value || 0)));
      const unitArea = (Math.PI * dia * dia) / 4;
      return { dia, qty, unitArea, totalArea: qty * unitArea };
    });

    const rebarCounts = {};
    rebar.forEach(r => { rebarCounts[r.dia] = r.qty; });

    const reqAsRaw = Math.max(0, +($("colReqAs")?.value || 0));
    const reqAsUnit = $("colReqAsUnit")?.value || "mm2";

    return {
      codeMode,
      shape,
      projectTitle: ($("colProjectTitle")?.value || "").trim(),
      db: +$("colDb").value,
      unit,
      wRaw,
      dRaw,
      bMm,
      DMm,
      cover: +($("colCover")?.value || 40),
      tieDia: +($("colTieDia")?.value || 8),
      jointType: $("colJointType")?.value || "exterior",
      fck: +$("colFck").value,
      fy: +$("colFy").value,
      reqAsRaw,
      reqAsUnit,
      rebar,
      rebarCounts,
      stirrupConfig: $("colStirrupConfig")?.value || "2L + Ties",
      stirrupEnd: +($("colStirrupEnd")?.value || 100),
      stirrupMid: +($("colStirrupMid")?.value || 150)
    };
  }

  function computeCol(p){
    const minFromDb = 20 * p.db;
    const minCodeDim = 300;
    const reqMinDim = Math.max(minFromDb, minCodeDim);

    const isCirc = p.shape === "circular";
    const minProv = isCirc ? p.DMm : Math.min(p.bMm, p.DMm);
    const maxProv = isCirc ? p.DMm : Math.max(p.bMm, p.DMm);
    const ratio = isCirc ? 1.0 : (maxProv > 0 ? minProv / maxProv : 0);

    const dimPass = minProv >= reqMinDim;
    const nbcRatioPass = isCirc ? true : ratio > 0.45;
    const isRatioPass = isCirc ? true : ratio >= 0.40;
    const ratioPass = isCirc ? true : (p.codeMode === "is" ? isRatioPass : nbcRatioPass);

    // Provided rebar & minimum bar count check (8 for Rectangular, 6 for Circular)
    const totalBars = p.rebar.reduce((acc, r) => acc + r.qty, 0);
    const minBarsReq = isCirc ? 6 : 8;
    const barCountPass = totalBars >= minBarsReq;

    const AsProv = p.rebar.reduce((acc, r) => acc + r.totalArea, 0);
    const AgProv = isCirc ? (Math.PI * p.DMm * p.DMm / 4) : (p.bMm * p.DMm);
    const pProv = AgProv > 0 ? (AsProv / AgProv) * 100 : 0;
    const AsMin = 0.008 * AgProv;
    const AsMax = 0.04 * AgProv;

    const hasEtabsReq = p.reqAsRaw > 0;
    const AsReqEtabs = hasEtabsReq
      ? (p.reqAsUnit === "%" ? (p.reqAsRaw / 100) * AgProv : p.reqAsRaw)
      : 0;
    const pReqEtabs = AgProv > 0 ? (AsReqEtabs / AgProv) * 100 : 0;
    const targetAs = Math.max(AsReqEtabs, AsMin);
    const etabsPass = !hasEtabsReq || (AsProv >= AsReqEtabs - 1e-6);

    const steelPass = pProv >= 0.8 && pProv <= 4.0 && etabsPass;
    const rebarText = p.rebar.filter(x => x.qty > 0).map(x => `${x.qty}-Ø${x.dia}`).join(" + ") || "None";

    // NBC 105:2025 & IS 456 Anchorage & Development Length Checks
    const tauPlain = tauBd(p.fck);
    const tauDeformed = 1.6 * tauPlain;
    const LdBeam = (0.87 * p.fy * p.db) / (4 * tauDeformed);
    const availHoriz = Math.max(0, p.DMm - p.cover - p.tieDia);
    const ancBeamReq = p.jointType === "exterior" ? (LdBeam + 10 * p.db - 8 * p.db) : LdBeam;
    const hookTailReq = p.jointType === "exterior" ? Math.max(12 * p.db, ancBeamReq - availHoriz) : 0;
    const horizEmbedMin = Math.max(20 * p.db, 300);
    const beamAncPass = (p.DMm >= horizEmbedMin) && (p.jointType === "interior" || availHoriz >= 12 * p.db);

    const activeBars = p.rebar.filter(x => x.qty > 0);
    const maxColBar = activeBars.length > 0 ? Math.max(...activeBars.map(x => x.dia)) : 12;
    const minColBar = activeBars.length > 0 ? Math.min(...activeBars.map(x => x.dia)) : 12;
    const LdColT = (0.87 * p.fy * maxColBar) / (4 * tauDeformed);
    const LdColC = 0.8 * LdColT;
    const lapCol50 = LdColT;
    const lapColAll = 1.3 * LdColT;

    // Confining Stirrup Spacing & Tie Diameter (NBC 105:2025 Cl. 4.2.2 / IS 13920 Cl. 7.4 / IS 456 Cl. 26.5.3.2)
    const minTieDia = maxColBar > 32 ? 10 : 8;
    const confZoneLen = Math.max(maxProv, 450);
    const maxConfSpacing = Math.max(50, Math.min(minProv / 4, 6 * minColBar, 100));
    const maxMidSpacing = Math.min(minProv, 16 * minColBar, 300);
    const stirrupPass = p.tieDia >= minTieDia && p.stirrupEnd <= maxConfSpacing && p.stirrupMid <= maxMidSpacing;

    const overallPass = dimPass && ratioPass && barCountPass && steelPass && beamAncPass && stirrupPass;

    return {
      minFromDb, minCodeDim, reqMinDim, minProv, maxProv, ratio,
      dimPass, nbcRatioPass, isRatioPass, ratioPass,
      totalBars, minBarsReq, barCountPass,
      AsProv, AgProv, pProv, AsMin, AsMax,
      hasEtabsReq, AsReqEtabs, pReqEtabs, targetAs, etabsPass,
      steelPass, rebarText,
      tauPlain, tauDeformed, LdBeam, availHoriz, ancBeamReq, hookTailReq, horizEmbedMin, beamAncPass,
      maxColBar, minColBar, minTieDia, LdColT, LdColC, lapCol50, lapColAll,
      confZoneLen, maxConfSpacing, maxMidSpacing, stirrupPass,
      overallPass
    };
  }

  function getColReportData(p, r){
    const meta = CODE_META[p.codeMode];
    const isCirc = p.shape === "circular";
    const ratioReqText = p.codeMode === "is" ? "≥ 0.40" : (p.codeMode === "nbc" ? "> 0.45" : "> 0.45 (NBC) / ≥ 0.40 (IS)");
    const ratioClause = p.codeMode === "is" ? "IS 13920 Cl. 7.1.2" : (p.codeMode === "nbc" ? "NBC 105:2025 Cl. 4.2.1(c)" : "NBC Cl. 4.2.1(c) / IS Cl. 7.1.2");
    const dimClause = p.codeMode === "is" ? "IS 13920 Cl. 7.1.1" : (p.codeMode === "nbc" ? "NBC 105:2025 Cl. 4.2.1(a,b)" : "NBC Cl. 4.2.1 / IS 13920 Cl. 7.1.1");

    const dimRows = [
      {lbl:"Design Code Standard", eq:"", val:meta.title, note:"", bold:true, under:true},
      {lbl:"Column Shape & Materials", eq:"=", val:`${isCirc?"Circular":"Rectangular"} · M${f(p.fck,0)} / Fe${f(p.fy,0)}`, note:`Cover ${p.cover} mm, Tie Ø${p.tieDia} mm`, spacer:true},
      {lbl:"Largest Beam Bar Diameter (db)", eq:"=", val:`${f(p.db,0)} mm`, note:"Joint anchorage"},
      {lbl:"Minimum Dimension from Rebar (20·db)", eq:"=", val:`${f(r.minFromDb,0)} mm`, note:p.codeMode==="is"?"IS 13920 Joint Rule":"NBC 105:2025 Cl. 4.2.1(a)"},
      {lbl:"Minimum Code Column Dimension", eq:"=", val:`${r.minCodeDim} mm`, note:dimClause},
      {lbl:"Governing Minimum Dimension", eq:"=", val:`${f(r.reqMinDim,0)} mm`, note:"max(300 mm, 20·db)", bold:true},
      ...(isCirc ? [
        {lbl:"Provided Circular Diameter (D)", eq:"=", val:p.unit==="in" ? `Ø${p.dRaw}" (${f(p.DMm,2)} mm)` : `Ø${f(p.DMm,1)} mm`, note:"", spacer:true}
      ] : [
        {lbl:"Provided Column Width (b)", eq:"=", val:p.unit==="in" ? `${p.wRaw}" (${f(p.bMm,2)} mm)` : `${f(p.bMm,1)} mm`, note:"", spacer:true},
        {lbl:"Provided Column Depth (D)", eq:"=", val:p.unit==="in" ? `${p.dRaw}" (${f(p.DMm,2)} mm)` : `${f(p.DMm,1)} mm`, note:""}
      ]),
      {lbl:"Dimensional Limit Check", eq:"=", val:r.dimPass ? "OK" : "FAIL (< min)", note:dimClause, bold:true, status:r.dimPass?"ok":"fail"},
      {lbl:"Width-to-Depth Ratio (b / D)", eq:"=", val:isCirc ? "1.000 (Circular)" : `${f(r.ratio,3)} (${ratioReqText})`, note:isCirc?"N/A for circular":ratioClause, bold:true, status:r.ratioPass?"ok":"fail"}
    ];

    const ancBeamText = p.jointType === "exterior"
      ? `Req ${f(r.ancBeamReq,0)} mm (Hook ≥ ${f(r.hookTailReq,0)} mm)`
      : `D=${f(p.DMm,0)} ≥ ${f(r.horizEmbedMin,0)} mm (Ld=${f(r.LdBeam,0)} mm)`;

    const designRows = [
      {lbl:`Minimum Number of Bars (${isCirc?"Circular":"Rectangular"})`, eq:"=", val:`${r.totalBars} bars (Min ${r.minBarsReq}) — ${r.barCountPass?"OK":"FAIL"}`, note:"NBC 105:2025 (8 Rect. / 6 Circ.)", bold:true, status:r.barCountPass?"ok":"fail"},
      ...(r.hasEtabsReq ? [
        {lbl:"ETABS Required Longitudinal Rebar (As,req)", eq:"=", val:`${f(r.AsReqEtabs,2)} mm² (${f(r.pReqEtabs,2)}%)`, note:r.etabsPass ? "Provided ≥ ETABS req (OK)" : "Provided < ETABS req (FAIL)", bold:true, status:r.etabsPass?"ok":"fail"}
      ] : []),
      {lbl:"Provided Steel Area (As,prov) & Ratio", eq:"=", val:`${f(r.AsProv,2)} mm² (${f(r.pProv,2)}%)`, note:"Min 0.8% / Max 4.0%", bold:true, status:r.steelPass?"ok":"fail"},
      {lbl:"Beam Bar Anchorage at Joint (NBC 105:2025)", eq:"=", val:`${ancBeamText} (${r.beamAncPass?"OK":"FAIL"})`, note:"NBC Cl. 4.4.2 & 4.2.1(a)", bold:true, status:r.beamAncPass?"ok":"fail", spacer:true},
      {lbl:`Column Bar Dev. Length (Ø${r.maxColBar} mm)`, eq:"=", val:`Ld,t = ${f(r.LdColT,0)} mm | Ld,c = ${f(r.LdColC,0)} mm`, note:`Lap ≥ ${f(r.lapCol50,0)} mm (1.3Ld=${f(r.lapColAll,0)})`},
      {lbl:"Confining Stirrups Provided", eq:"=", val:`${p.stirrupConfig}: Ø${p.tieDia} @ ${p.stirrupEnd}/${p.stirrupMid} mm c/c`, note:`Tie ≥ Ø${r.minTieDia}, End ≤ ${f(r.maxConfSpacing,0)} mm, Lo ≥ ${f(r.confZoneLen,0)} mm`, bold:true, status:r.stirrupPass?"ok":"fail"},
      {lbl:"Final Dimensional & Anchorage Check", eq:"=", val:r.overallPass ? "OK — PASS" : "CHECK / REVISE", note:meta.refShort, bold:true, status:r.overallPass?"ok":"fail"}
    ];

    return { dimRows, designRows };
  }

  function renderColDocRows(rows){
    return rows.map(row => {
      const cls = ["doc-row", row.bold?"bold":"", row.under?"under":"", row.highlight?"highlight":"", row.spacer?"spacer":""].filter(Boolean).join(" ");
      const valCls = ["doc-val", row.status || ""].filter(Boolean).join(" ");
      return `<div class="${cls}"><span class="doc-lbl">${esc(row.lbl)}</span><span class="doc-eq">${esc(row.eq)}</span><span class="${valCls}">${esc(row.val)}</span><span class="doc-note">${esc(row.note)}</span></div>`;
    }).join("");
  }

  function renderScheduleDropdowns(){
    const colSel = $("schedTargetCol");
    const flSel = $("schedTargetFloor");
    if(!colSel || !flSel) return;

    colSel.innerHTML = schedule.cols.map((c, i) => `<option value="${i}">${esc(c)}</option>`).join("");
    flSel.innerHTML = schedule.floors.map((fl, i) => `<option value="${i}">${esc(fl)}</option>`).join("");

    if(schedule.selectedCol >= schedule.cols.length) schedule.selectedCol = Math.max(0, schedule.cols.length - 1);
    if(schedule.selectedFloor >= schedule.floors.length) schedule.selectedFloor = Math.max(0, schedule.floors.length - 1);

    colSel.value = String(schedule.selectedCol);
    flSel.value = String(schedule.selectedFloor);
  }

  function renderScheduleTables(){
    const headHtml = `<tr><th>Floor Level</th>${schedule.cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr>`;
    const bodyHtml = schedule.floors.map((fl, fi) => {
      const tds = schedule.cols.map((c, ci) => {
        const cell = schedule.cells[cellKey(fi, ci)];
        const isSel = fi === schedule.selectedFloor && ci === schedule.selectedCol;
        if(!cell){
          return `<td class="sched-cell${isSel?" active":""}" data-fi="${fi}" data-ci="${ci}"><div class="sched-c-area">Click to select &amp; assign</div></td>`;
        }
        return `<td class="sched-cell${isSel?" active":""}" data-fi="${fi}" data-ci="${ci}">`
          + `<div class="sched-c-size">${esc(cell.sizeText)}</div>`
          + `<div class="sched-c-rebar">${esc(cell.rebarText)}</div>`
          + `<div class="sched-c-area">${f(cell.asProv,1)} mm² (${f(cell.pPct,2)}%)</div>`
          + `<div class="sched-c-stirrup">Stirrups: ${esc(cell.stirrupText)}</div>`
          + `</td>`;
      }).join("");
      return `<tr><td class="sched-floor">${esc(fl)}</td>${tds}</tr>`;
    }).join("");

    $("colSchedHead").innerHTML = headHtml;
    $("colSchedBody").innerHTML = bodyHtml;

    // Bind click on interactive schedule cells
    $("colSchedBody").querySelectorAll(".sched-cell").forEach(td => {
      td.addEventListener("click", () => {
        const fi = +td.getAttribute("data-fi");
        const ci = +td.getAttribute("data-ci");
        schedule.selectedFloor = fi;
        schedule.selectedCol = ci;
        renderScheduleDropdowns();
        const cell = schedule.cells[cellKey(fi, ci)];
        if(cell){
          loadCellIntoInputs(cell);
          showColToast(`Loaded ${schedule.cols[ci]} (${schedule.floors[fi]}) into editor.`);
        } else {
          renderScheduleTables();
          showColToast(`Selected ${schedule.cols[ci]} · ${schedule.floors[fi]}. Click "Assign Rebar & Stirrups to Slot" to populate.`);
        }
      });
    });

    // Report Summary schedule table (clean print format)
    $("colRepSchedHead").innerHTML = headHtml;
    $("colRepSchedBody").innerHTML = schedule.floors.map((fl, fi) => {
      const tds = schedule.cols.map((c, ci) => {
        const cell = schedule.cells[cellKey(fi, ci)];
        if(!cell) return `<td>–</td>`;
        return `<td>`
          + `<div class="sched-rep-line"><b>${esc(cell.sizeText)}</b></div>`
          + `<div class="sched-rep-line">${esc(cell.rebarText)} (${f(cell.pPct,2)}%)</div>`
          + `<div class="sched-rep-sub">${esc(cell.stirrupText)}</div>`
          + `</td>`;
      }).join("");
      return `<tr><td>${esc(fl)}</td>${tds}</tr>`;
    }).join("");
  }

  function loadCellIntoInputs(cell){
    $("colShape").value = cell.shape || "rectangular";
    $("colDimUnit").value = cell.unit;
    $("colWidth").value = cell.wRaw;
    $("colDepth").value = cell.dRaw;
    $("colTieDia").value = cell.tieDia;
    $("colStirrupConfig").value = cell.stirrupConfig;
    $("colStirrupEnd").value = cell.stirrupEnd;
    $("colStirrupMid").value = cell.stirrupMid;
    REBAR_DIAS.forEach(d => {
      const inp = document.querySelector(`.rebar-qty[data-dia="${d}"]`);
      if(inp) inp.value = String(cell.rebarCounts[d] || 0);
    });
    updateCol();
  }

  function assignCurrentToSelectedSlot(){
    const p = readColParams();
    const ci = schedule.selectedCol;
    const fi = schedule.selectedFloor;
    schedule.cells[cellKey(fi, ci)] = makeCellSnapshot(
      p.shape, p.unit, p.wRaw, p.dRaw, p.rebarCounts, p.tieDia, p.stirrupConfig, p.stirrupEnd, p.stirrupMid
    );
    renderScheduleTables();
    showColToast(`Assigned current section, rebar & stirrups to ${schedule.cols[ci]} (${schedule.floors[fi]}).`);
  }

  function renderColReport(p, r){
    const meta = CODE_META[p.codeMode];
    $("colRepSubtitle").textContent = meta.title;
    const proj = $("colRepProject");
    if(p.projectTitle){
      proj.textContent = p.projectTitle;
      proj.hidden = false;
    } else {
      proj.textContent = "";
      proj.hidden = true;
    }
    const { dimRows, designRows } = getColReportData(p, r);
    $("colRepDimRows").innerHTML = renderColDocRows(dimRows);
    $("colRepDesignRows").innerHTML = renderColDocRows(designRows);

    $("colRepRebarBody").innerHTML = p.rebar.map(rb =>
      `<tr><td>${rb.dia} mm</td><td>${rb.qty}</td><td>${f(rb.unitArea,2)}</td><td>${f(rb.totalArea,2)}</td></tr>`
    ).join("") + `<tr style="font-weight:700;background:#f8fafc"><td colspan="3">Total Provided Steel Area (As,prov)</td><td>${f(r.AsProv,2)} mm² (${f(r.pProv,2)}%)</td></tr>`;
  }

  function renderColSheet(p, r){
    const meta = CODE_META[p.codeMode];
    const isCirc = p.shape === "circular";
    const ratioFormula = isCirc
      ? "Circular section (axisymmetric)"
      : (p.codeMode === "is"
        ? `min(b,D) / max(b,D) = ${f(r.minProv,1)} / ${f(r.maxProv,1)} (requires ≥ 0.40)`
        : p.codeMode === "nbc"
          ? `min(b,D) / max(b,D) = ${f(r.minProv,1)} / ${f(r.maxProv,1)} (requires > 0.45)`
          : `min(b,D) / max(b,D) = ${f(r.minProv,1)} / ${f(r.maxProv,1)} (NBC > 0.45, IS ≥ 0.40)`);
    const agFormula = isCirc ? `π·D²/4 = ${f(r.AgProv,0)} mm²` : `b·D = ${f(r.AgProv,0)} mm²`;

    const rows = [
      ["g", `1. Dimensional Limits (${meta.title})`],
      ["Shape", "Column Cross-Section Shape", isCirc ? "Circular (min 6 longitudinal bars)" : "Rectangular / Square (min 8 longitudinal bars)", isCirc ? "Circular" : "Rectangular", "NBC 105:2025 Cl. 4.2"],
      ["db", "Largest Beam Longitudinal Bar", "Anchorage bar diameter at beam-column joint", `${f(p.db,0)} mm`, meta.refShort],
      ["20·db", "Minimum Dimension from Bar Diameter", `20 × db = 20 × ${f(p.db,0)} mm`, `${f(r.minFromDb,0)} mm`, p.codeMode==="is"?"IS 13920 Joint Rule":"NBC 105:2025 Cl. 4.2.1(a)"],
      ["b_min", "Minimum Code Column Dimension", "Absolute minimum width/depth/diameter allowed", "300 mm", p.codeMode==="is"?"IS 13920 Cl. 7.1.1":"NBC 105:2025 Cl. 4.2.1(b)"],
      [isCirc ? "ØD" : "b × D", "Provided Column Cross-Section", isCirc ? (p.unit==="in" ? `Ø${p.dRaw}" (× 25.4 mm/in)` : "Circular diameter in mm") : (p.unit==="in" ? `${p.wRaw}" × ${p.dRaw}" (× 25.4 mm/in)` : "Direct input in millimeters"), isCirc ? `Ø${f(p.DMm,1)} mm` : `${f(p.bMm,1)} × ${f(p.DMm,1)} mm`, r.dimPass ? "OK" : "FAIL"],
      ["b / D", "Width-to-Depth Ratio", ratioFormula, isCirc ? "1.000 (OK)" : `${f(r.ratio,3)} (${r.ratioPass?"OK":"FAIL"})`, isCirc ? "Circular" : (p.codeMode==="is"?"IS 13920 Cl. 7.1.2":"NBC 105:2025 Cl. 4.2.1(c)")],

      ["g", "2. Provided Longitudinal Reinforcement"],
      ["n_bars", "Minimum Number of Longitudinal Bars", `Rectangular ≥ 8 bars; Circular ≥ 6 bars (${isCirc?"Circular":"Rectangular"} provided = ${r.totalBars})`, `${r.totalBars} bars (${r.barCountPass?"OK":"FAIL < "+r.minBarsReq})`, "NBC 105:2025 Cl. 4.2", r.barCountPass ? "" : "key"],
      ...(r.hasEtabsReq ? [
        ["As,req", "ETABS Required Longitudinal Steel", `Input = ${p.reqAsUnit === "%" ? `${f(p.reqAsRaw,2)}% of Ag` : `${f(p.reqAsRaw,1)} mm²`} (Target ≥ max(As,req, As,min))`, `${f(r.AsReqEtabs,2)} mm² (${f(r.pReqEtabs,2)}%)`, r.etabsPass ? "ETABS OK" : "FAIL (< As,req)", r.etabsPass ? "" : "key"]
      ] : []),
      ["As,prov", "Total Provided Rebar Area", r.rebarText, `${f(r.AsProv,2)} mm²`, "Rebar schedule"],
      ["p%", "Provided Steel Percentage", `100 × As,prov / Ag where Ag = ${agFormula}`, `${f(r.pProv,2)}% (${r.steelPass?"OK":"Check"})`, "IS 456 Cl. 26.5.3.1"],
      ["As,min", "Minimum Longitudinal Steel (0.8%)", `0.008 × Ag = 0.008 × ${f(r.AgProv,0)}`, `${f(r.AsMin,1)} mm²`, "IS 456 Cl. 26.5.3.1"],
      ["As,max", "Maximum Longitudinal Steel (4.0%)", `0.040 × Ag = 0.040 × ${f(r.AgProv,0)}`, `${f(r.AsMax,1)} mm²`, "IS 456 Cl. 26.5.3.1"],

      ["g", "3. Anchorage & Development Length Check (NBC 105:2025)"],
      ["τbd", "Design Bond Stress (Deformed Bar)", `1.6 × τbd,plain = 1.6 × ${f(r.tauPlain,2)} (for M${f(p.fck,0)})`, `${f(r.tauDeformed,2)} N/mm²`, "IS 456 Cl. 26.2.1.1"],
      ["Ld,beam", "Beam Bar Development Length (Tension)", `(0.87·fy·db) / (4·τbd) = (0.87×${p.fy}×${p.db}) / (4×${f(r.tauDeformed,2)})`, `${f(r.LdBeam,1)} mm`, "IS 456 Cl. 26.2.1"],
      ["L_avail", "Available Horizontal Core Depth", `D − cover − d_tie = ${f(p.DMm,1)} − ${p.cover} − ${p.tieDia}`, `${f(r.availHoriz,1)} mm`, "Joint core"],
      ...(p.jointType === "exterior" ? [
        ["X_anc", "Required Exterior Joint Anchorage Length", `Ld + 10·db − 8·db (90° bend allowance) = ${f(r.LdBeam,1)} + ${2*p.db}`, `${f(r.ancBeamReq,1)} mm`, "NBC 105:2025 Cl. 4.4.2"],
        ["L_hook", "Required 90° Vertical Hook Extension", `max(12·db, X_anc − L_avail) = max(${12*p.db}, ${f(r.ancBeamReq - r.availHoriz,1)})`, `${f(r.hookTailReq,1)} mm`, "NBC 105:2025 Cl. 4.4.2", "key"]
      ] : [
        ["D_joint", "Interior Joint Depth Requirement", `D ≥ max(20·db, 300) = max(${20*p.db}, 300) (continuous bar ≥ Ld past face)`, `${f(p.DMm,1)} mm (${r.beamAncPass?"OK":"FAIL"})`, "NBC 105:2025 Cl. 4.2.1(a)", "key"]
      ]),
      ["Ld,col(t)", `Column Bar Tension Dev. Length (Ø${r.maxColBar})`, `(0.87·fy·d_col) / (4·τbd) = (0.87×${p.fy}×${r.maxColBar}) / (4×${f(r.tauDeformed,2)})`, `${f(r.LdColT,1)} mm`, "NBC 105:2025 Cl. 4.2"],
      ["Ld,col(c)", `Column Bar Compression Dev. (Ø${r.maxColBar})`, `0.80 × Ld,col(t) = 0.80 × ${f(r.LdColT,1)} (+25% bond in comp.)`, `${f(r.LdColC,1)} mm`, "IS 456 Cl. 26.2.1.1"],
      ["L_lap", "Seismic Lap Splice Length (Mid-Height)", `1.0·Ld (≤ 50% bars spliced) / 1.3·Ld (> 50% bars spliced)`, `${f(r.lapCol50,0)} / ${f(r.lapColAll,0)} mm`, "NBC 105:2025 Cl. 4.2"],

      ["g", "4. Confining Stirrup Detailing (NBC 105:2025 Cl. 4.2.2)"],
      ["Lo", "Special Confining Zone Length", `max(b, D, H_clear/6, 450 mm) = max(${f(r.maxProv,0)}, 450)`, `≥ ${f(r.confZoneLen,0)} mm`, "NBC 105:2025 Cl. 4.2.2"],
      ["s_conf", "Max Confining Hoop Spacing (End Zone)", `min(min(b,D)/4, 6·db_min, 100) = min(${f(r.minProv/4,1)}, ${6*r.minColBar}, 100)`, `Prov ${p.stirrupEnd} ≤ ${f(r.maxConfSpacing,0)} mm`, "NBC 105:2025 Cl. 4.2.2"],
      ["s_mid", "Max Tie Spacing (Mid-Height Zone)", `min(min(b,D), 16·db_min, 300) = min(${f(r.minProv,0)}, ${16*r.minColBar}, 300)`, `Prov ${p.stirrupMid} ≤ ${f(r.maxMidSpacing,0)} mm`, "IS 456 Cl. 26.5.3.2"],
      ["Check", "Overall Section, Anchorage & Detailing", `Dimensional + Ratio + Min Bars + Steel% + Anchorage + Stirrups`, r.overallPass ? "OK — PASS" : "REVISE", "Final verdict", "key"]
    ];

    $("colSheet").innerHTML = rows.map(x => x[0]==="g"
      ? `<tr class="grp"><td colspan="4">${esc(x[1])}</td></tr>`
      : `<tr class="${x[5]||""}"><td><span class="sym" style="color:var(--accent);margin-right:6px">${esc(x[0])}</span>${esc(x[1])}</td><td class="ex">${esc(x[2]||"")}</td><td class="val">${esc(x[3])}</td><td class="cl">${esc(x[4])}</td></tr>`
    ).join("");
  }

  function updateCol(){
    const p = readColParams();
    const meta = CODE_META[p.codeMode];
    const isCirc = p.shape === "circular";
    $("colCodeDesc").textContent = meta.desc;
    $("colChecksRef").textContent = meta.title;
    $("colWidthField").hidden = isCirc;
    $("colWidthLbl").textContent = p.unit === "in" ? "Column width b (in)" : "Column width b (mm)";
    $("colDepthLbl").textContent = isCirc
      ? (p.unit === "in" ? "Column diameter D (in)" : "Column diameter D (mm)")
      : (p.unit === "in" ? "Column depth D (in)" : "Column depth D (mm)");

    p.rebar.forEach(rb => {
      const el = $(`rbArea${rb.dia}`);
      if(el) el.textContent = f(rb.totalArea, 2);
    });

    if(!(p.bMm > 0) || !(p.DMm > 0) || !(p.fck > 0) || !(p.fy > 0)){
      $("colWarn").textContent = "Enter positive column dimensions and material grades.";
      return;
    }
    $("colWarn").textContent = "";

    const r = computeCol(p);
    lastCol = { p, r };

    const targetPct = r.AgProv > 0 ? (r.targetAs / r.AgProv) * 100 : 0;
    if($("colTargetAsMeta")){
      $("colTargetAsMeta").textContent = r.hasEtabsReq
        ? `Target A_s: ${f(r.targetAs, 0)} mm² (${f(targetPct, 2)}% · ETABS ${r.AsReqEtabs >= r.AsMin ? "governs" : "< 0.8% min"})`
        : `Target A_s: ${f(r.AsMin, 0)} mm² (0.80% min)`;
    }

    $("colAsProvShow").textContent = r.hasEtabsReq
      ? `${f(r.AsProv, 2)} mm² (${f(r.pProv, 2)}%) · ${r.etabsPass ? "≥ ETABS OK" : "< ETABS FAIL"}`
      : `${f(r.AsProv, 2)} mm² (${f(r.pProv, 2)}% · ${r.totalBars} bars)`;
    $("colSizeShow").textContent = isCirc
      ? (p.unit === "in" ? `Ø${p.dRaw}" Circ.` : `Ø${f(p.DMm, 0)} mm Circ.`)
      : (p.unit === "in" ? `${p.wRaw}" × ${p.dRaw}"` : `${f(p.bMm, 0)} × ${f(p.DMm, 0)} mm`);
    $("colRebarSummaryShow").textContent = `${r.rebarText} · Ø${p.tieDia} @ ${p.stirrupEnd}/${p.stirrupMid} mm c/c`;

    const provStatusEl = $("colProvStatus");
    provStatusEl.textContent = r.overallPass ? "OK — PASS" : "CHECK / REVISE";
    provStatusEl.className = `v ${r.overallPass ? "ok" : "fail"}`;
    $("colProvSub").textContent = `${meta.refShort} · ${r.totalBars} bars (min ${r.minBarsReq}) · As = ${f(r.AsProv,1)} mm²`;

    const minDimEl = $("chkMinDimVal");
    minDimEl.textContent = `${f(r.minProv, 1)} mm (${r.dimPass ? "OK" : "FAIL"})`;
    minDimEl.className = `mc-val ${r.dimPass ? "ok" : "fail"}`;
    $("chkMinDimSub").textContent = `Requires ≥ ${f(r.reqMinDim, 0)} mm · ${p.codeMode==="is"?"IS 13920 Cl. 7.1.1":"NBC 105:2025 Cl. 4.2.1"}`;

    const ratioEl = $("chkRatioVal");
    ratioEl.textContent = isCirc ? "1.000 (Circular)" : `${f(r.ratio, 3)} (${r.ratioPass ? "OK" : "FAIL"})`;
    ratioEl.className = `mc-val ${r.ratioPass ? "ok" : "fail"}`;
    $("chkRatioSub").textContent = isCirc ? "Not applicable for circular column" : meta.ratioRule;

    const minBarsEl = $("chkMinBarsVal");
    minBarsEl.textContent = `${r.totalBars} bars (${r.barCountPass ? "OK" : "FAIL"})`;
    minBarsEl.className = `mc-val ${r.barCountPass ? "ok" : "fail"}`;
    $("chkMinBarsSub").textContent = isCirc
      ? `Requires ≥ 6 bars for circular column · NBC 105:2025 Cl. 4.2`
      : `Requires ≥ 8 bars for rectangular column · NBC 105:2025 Cl. 4.2`;

    const steelEl = $("chkSteelVal");
    steelEl.textContent = `${f(r.pProv, 2)}% (${r.steelPass ? "OK" : "CHECK"})`;
    steelEl.className = `mc-val ${r.steelPass ? "ok" : "fail"}`;
    if(r.hasEtabsReq && !r.etabsPass){
      $("chkSteelSub").textContent = `Below ETABS req ${f(r.AsReqEtabs, 0)} mm² (${f(r.pReqEtabs, 2)}%)`;
    } else if(r.pProv < 0.8){
      $("chkSteelSub").textContent = "Below 0.8% min (IS 456 Cl. 26.5.3.1)";
    } else if(r.pProv > 4.0){
      $("chkSteelSub").textContent = "Above 4.0% practical lap limit";
    } else if(r.hasEtabsReq){
      $("chkSteelSub").textContent = `≥ ETABS ${f(r.AsReqEtabs, 0)} mm² (${f(r.pReqEtabs, 2)}%) · Within 0.8%–4.0%`;
    } else {
      $("chkSteelSub").textContent = "Within 0.8% – 4.0% (IS 456 Cl. 26.5.3.1)";
    }

    const ancBeamEl = $("chkAncBeamVal");
    ancBeamEl.textContent = p.jointType === "exterior"
      ? `Hook ${f(r.hookTailReq, 0)} mm (${r.beamAncPass ? "OK" : "FAIL"})`
      : `D=${f(p.DMm, 0)} mm (${r.beamAncPass ? "OK" : "FAIL"})`;
    ancBeamEl.className = `mc-val ${r.beamAncPass ? "ok" : "fail"}`;
    $("chkAncBeamSub").textContent = p.jointType === "exterior"
      ? `Core ${f(r.availHoriz, 0)} mm · Req X=${f(r.ancBeamReq, 0)} mm · NBC 105:2025 Cl. 4.4.2`
      : `Min D ≥ ${f(r.horizEmbedMin, 0)} mm · Ld=${f(r.LdBeam, 0)} mm · NBC 105:2025 Cl. 4.2.1(a)`;

    const ancColEl = $("chkAncColVal");
    ancColEl.textContent = `${f(r.LdColT, 0)} / ${f(r.LdColC, 0)} mm`;
    ancColEl.className = "mc-val ok";
    $("chkAncColSub").textContent = `Ø${r.maxColBar} mm: Tension / Comp. · Lap ≥ ${f(r.lapCol50, 0)} mm · NBC 105:2025 Cl. 4.2`;

    const stirEl = $("chkStirrupVal");
    stirEl.textContent = `Ø${p.tieDia} @ ${p.stirrupEnd}/${p.stirrupMid} (${r.stirrupPass ? "OK" : "FAIL"})`;
    stirEl.className = `mc-val ${r.stirrupPass ? "ok" : "fail"}`;
    $("chkStirrupSub").textContent = `Tie ≥ Ø${r.minTieDia} · End ≤ ${f(r.maxConfSpacing,0)} mm (Lo ≥ ${f(r.confZoneLen,0)} mm) · NBC 105:2025 Cl. 4.2.2`;

    const ovEl = $("chkOverallVal");
    ovEl.textContent = r.overallPass ? "OK — PASS" : "CHECK / REVISE";
    ovEl.className = `mc-val ${r.overallPass ? "ok" : "fail"}`;
    $("chkOverallSub").textContent = r.overallPass
      ? "All dimensional, bar count, anchorage & stirrup checks pass"
      : "One or more code limits require revision";

    renderRebarSuggestions(p, r);
    renderPossibleStirrups(p, r);
    renderScheduleTables();
    renderColReport(p, r);
    renderColSheet(p, r);
  }

  function applyRebarArrangement(opt){
    if(!opt || !opt.counts) return;
    REBAR_DIAS.forEach(d => {
      const inp = document.querySelector(`.rebar-qty[data-dia="${d}"]`);
      if(inp) inp.value = String(opt.counts[d] || 0);
    });
    updateCol();
    showColToast(`Applied ${opt.label} (${f(opt.as, 1)} mm², ${f(opt.pct, 2)}%).`);
  }

  function generateRebarArrangements(p, r){
    const isCirc = p.shape === "circular";
    const minBars = r.minBarsReq;
    const targetAs = r.targetAs;
    const asMax = r.AsMax;
    const ag = r.AgProv;
    if(!(targetAs > 0) || !(ag > 0) || targetAs > asMax + 1e-6) return [];

    const candidates = new Map();
    const areaOf = d => (Math.PI * d * d) / 4;

    const addCandidate = (counts, maxDia, minClear, layoutHint, isUniform, totalBars) => {
      if(totalBars < minBars || totalBars > 24) return;
      if(minClear < Math.max(40, maxDia)) return;
      let as = 0;
      const parts = [];
      REBAR_DIAS.forEach(d => {
        const q = counts[d] || 0;
        if(q > 0){
          as += q * areaOf(d);
          parts.push(`${q}-Ø${d}`);
        }
      });
      if(as < targetAs - 1e-6 || as > asMax + 1e-6) return;
      const key = REBAR_DIAS.map(d => counts[d] || 0).join(":");
      const pct = (as / ag) * 100;
      const excessPct = ((as - targetAs) / targetAs) * 100;
      const score = excessPct
        + (isUniform ? 0 : 1.8)
        + Math.max(0, totalBars - 12) * 0.18
        + (maxDia >= 36 ? 1.5 : 0);

      const prev = candidates.get(key);
      if(!prev || score < prev.score || (score === prev.score && minClear > prev.minClear)){
        candidates.set(key, {
          counts,
          label: parts.join(" + "),
          as,
          pct,
          totalBars,
          maxDia,
          minClear,
          layoutHint,
          isUniform,
          excessPct,
          score
        });
      }
    };

    if(isCirc){
      const circCounts = [6, 8, 10, 12, 14, 16, 18, 20, 24];
      const circClear = (n, d1, n2, d2) => {
        const maxD = Math.max(d1, d2 || 0);
        const dCore = p.DMm - 2 * p.cover - 2 * p.tieDia - maxD;
        if(dCore < 80) return -1;
        const avgD = n2 > 0 ? ((n - n2) * d1 + n2 * d2) / n : d1;
        return (Math.PI * dCore) / n - avgD;
      };

      // Uniform circular bars
      SUGGEST_DIAS.forEach(d => {
        circCounts.forEach(n => {
          const mc = circClear(n, d, 0, 0);
          addCandidate({ [d]: n }, d, mc, `${n} bars around ring · gap ${Math.round(mc)} mm`, true, n);
        });
      });

      // Symmetric alternating pairs
      for(let i = 0; i < SUGGEST_DIAS.length; i++){
        for(let j = i + 1; j < SUGGEST_DIAS.length; j++){
          const d1 = SUGGEST_DIAS[i];
          const d2 = SUGGEST_DIAS[j];
          if(d1 / d2 > 1.75) continue;
          const pairs = [
            [4, 4], [6, 6], [8, 8], [10, 10], [12, 12],
            [4, 8], [8, 4], [6, 12], [12, 6]
          ];
          pairs.forEach(([n1, n2]) => {
            const n = n1 + n2;
            const mc = circClear(n, d1, n2, d2);
            addCandidate({ [d1]: n1, [d2]: n2 }, d1, mc, `Symmetric ring (${n} bars) · gap ${Math.round(mc)} mm`, false, n);
          });
        }
      }
    } else {
      const isSquare = Math.abs(p.bMm - p.DMm) < 1;
      const bLeD = p.bMm <= p.DMm;

      const validFaceSplits = [];
      for(let nx = 0; nx <= 5; nx++){
        for(let ny = 0; ny <= 5; ny++){
          const n = 4 + 2 * nx + 2 * ny;
          if(n < minBars || n > 24) continue;
          if(isSquare && nx !== ny) continue;
          if(!isSquare){
            if(bLeD && nx > ny) continue;
            if(!bLeD && ny > nx) continue;
          }
          validFaceSplits.push({ nx, ny, n });
        }
      }

      const rectClear = (nx, ny, dCorner, dSideX, dSideY) => {
        const maxD = Math.max(dCorner, dSideX, dSideY);
        const bCore = p.bMm - 2 * p.cover - 2 * p.tieDia - maxD;
        const dCore = p.DMm - 2 * p.cover - 2 * p.tieDia - maxD;
        if(bCore < 80 || dCore < 80) return -1;
        const gapX = nx === 0 ? (bCore - dCorner) : (bCore / (nx + 1) - Math.max((dCorner + dSideX) / 2, dSideX));
        const gapY = ny === 0 ? (dCore - dCorner) : (dCore / (ny + 1) - Math.max((dCorner + dSideY) / 2, dSideY));
        return Math.min(gapX, gapY);
      };

      // Uniform rectangular bars (pick best nx/ny split per N)
      SUGGEST_DIAS.forEach(d => {
        const bestByN = new Map();
        validFaceSplits.forEach(({ nx, ny, n }) => {
          const mc = rectClear(nx, ny, d, d, d);
          const cur = bestByN.get(n);
          if(!cur || mc > cur.mc) bestByN.set(n, { nx, ny, mc });
        });
        bestByN.forEach(({ nx, ny, mc }, n) => {
          const hint = nx === ny
            ? `${nx + 2} bars/face · gap ${Math.round(mc)} mm`
            : `${nx + 2}×${ny + 2} face grid · gap ${Math.round(mc)} mm`;
          addCandidate({ [d]: n }, d, mc, hint, true, n);
        });
      });

      // Symmetric 2-size mixes
      for(let i = 0; i < SUGGEST_DIAS.length; i++){
        for(let j = i + 1; j < SUGGEST_DIAS.length; j++){
          const d1 = SUGGEST_DIAS[i];
          const d2 = SUGGEST_DIAS[j];
          if(d1 / d2 > 1.75) continue;

          // Pattern A: 4 corners d1 + remaining side bars d2
          const bestCornerByN = new Map();
          validFaceSplits.forEach(({ nx, ny, n }) => {
            const mc = rectClear(nx, ny, d1, nx > 0 ? d2 : d1, ny > 0 ? d2 : d1);
            const cur = bestCornerByN.get(n);
            if(!cur || mc > cur.mc) bestCornerByN.set(n, { nx, ny, mc });
          });
          bestCornerByN.forEach(({ nx, ny, mc }, n) => {
            addCandidate(
              { [d1]: 4, [d2]: n - 4 },
              d1,
              mc,
              `4 corners Ø${d1} + ${n - 4} side Ø${d2} · gap ${Math.round(mc)} mm`,
              false,
              n
            );
          });

          // Pattern B: Non-square faces (corners + long-face side bars d1, short-face side bars d2)
          if(!isSquare){
            validFaceSplits.forEach(({ nx, ny, n }) => {
              if(nx > 0 && ny > 0){
                const n1 = 4 + 2 * ny;
                const n2 = 2 * nx;
                const mc = rectClear(nx, ny, d1, d2, d1);
                addCandidate(
                  { [d1]: n1, [d2]: n2 },
                  d1,
                  mc,
                  `${ny + 2}/depth face Ø${d1} + ${n2} width-side Ø${d2}`,
                  false,
                  n
                );
              }
            });
          } else {
            // Pattern C (Square): 4 corners + 4 mid-face bars d1 (total 8-Ød1) + 8 symmetric side bars d2 (16 bars total)
            const mc16 = rectClear(3, 3, d1, d2, d2);
            addCandidate({ [d1]: 8, [d2]: 8 }, d1, mc16, `4 corners+4 mid Ø${d1} + 8 side Ø${d2}`, false, 16);
          }
        }
      }
    }

    return Array.from(candidates.values())
      .sort((a, b) => a.score - b.score || a.as - b.as || a.totalBars - b.totalBars)
      .slice(0, 6);
  }

  function renderRebarSuggestions(p, r){
    const metaEl = $("colRebarSuggestMeta");
    const listEl = $("colRebarSuggestList");
    const autoBtn = $("colAutoRebarBtn");
    if(!metaEl || !listEl) return;

    const targetPct = r.AgProv > 0 ? (r.targetAs / r.AgProv) * 100 : 0;
    if(r.targetAs > r.AsMax + 1e-6){
      lastSuggestions = [];
      if(autoBtn) autoBtn.disabled = true;
      metaEl.textContent = `Exceeds 4.0% max (${f(r.AsMax, 0)} mm²)`;
      listEl.innerHTML = `<div class="ps-warn-msg">Target A<sub>s</sub> (${f(r.targetAs, 0)} mm² = ${f(targetPct, 2)}%) exceeds the 4.0% maximum code limit (${f(r.AsMax, 0)} mm²). Increase column dimensions or concrete grade f<sub>ck</sub>.</div>`;
      return;
    }

    const opts = generateRebarArrangements(p, r);
    lastSuggestions = opts;
    if(autoBtn) autoBtn.disabled = opts.length === 0;

    if(opts.length === 0){
      metaEl.textContent = `Req ≥ ${f(r.targetAs, 0)} mm²`;
      listEl.innerHTML = `<div class="ps-warn-msg">No constructible bar layout fits within the core perimeter with ≥ 40 mm clear spacing and ≤ 4.0% steel. Increase column size or use a larger section.</div>`;
      return;
    }

    metaEl.textContent = `${r.hasEtabsReq ? "ETABS" : "Min 0.8%"} ≥ ${f(r.targetAs, 0)} mm² (${f(targetPct, 2)}%)`;

    listEl.innerHTML = opts.map((o, idx) => {
      const isAct = REBAR_DIAS.every(d => (p.rebarCounts[d] || 0) === (o.counts[d] || 0));
      const bestTag = idx === 0 ? "Best fit · " : "";
      return `<button type="button" class="ps-opt rb-opt${isAct ? " active" : ""}" data-rb-idx="${idx}">`
        + `<span class="ps-opt-stack">`
        + `<span class="ps-opt-main">${esc(o.label)}</span>`
        + `<span class="ps-opt-hint">${esc(bestTag + o.layoutHint)}</span>`
        + `</span>`
        + `<span class="ps-opt-sub">${f(o.as, 0)} mm² (${f(o.pct, 2)}%)</span>`
        + `</button>`;
    }).join("");

    listEl.querySelectorAll(".rb-opt").forEach(btn => {
      btn.addEventListener("click", () => {
        const o = opts[+btn.getAttribute("data-rb-idx")];
        if(o) applyRebarArrangement(o);
      });
    });
  }

  function renderPossibleStirrups(p, r){
    const metaEl = $("colPossibleStirrupsMeta");
    const listEl = $("colPossibleStirrups");
    if(!metaEl || !listEl) return;

    const isCirc = p.shape === "circular";
    const tieDia = r.minTieDia;
    const altDia = tieDia === 8 ? 10 : 12;
    const recEnd = Math.max(50, Math.min(100, Math.floor(r.maxConfSpacing / 25) * 25 || 75));
    const recMid = Math.max(recEnd, Math.min(300, Math.floor(r.maxMidSpacing / 25) * 25 || 150));

    metaEl.textContent = `${r.totalBars} bars · Min Ø${tieDia} · End ≤ ${f(r.maxConfSpacing, 0)} mm`;

    let opts = [];
    if(isCirc){
      opts = [
        { config: "Circular Hoops", title: "Circular Closed Hoops", tie: tieDia, end: recEnd, mid: recMid },
        { config: "Helical / Spiral", title: "Helical / Spiral Ties", tie: tieDia, end: Math.min(75, recEnd), mid: Math.min(75, recEnd) },
        { config: "Circular + Ties", title: "Circular + Cross Ties", tie: tieDia, end: recEnd, mid: recMid },
        { config: "Circular Hoops", title: `Circular Closed Hoops (Ø${altDia})`, tie: altDia, end: recEnd, mid: recMid }
      ];
    } else if(r.totalBars <= 4){
      opts = [
        { config: "2L", title: "2-Legged Closed Stirrups (4 bars)", tie: tieDia, end: recEnd, mid: recMid },
        { config: "2L", title: `2-Legged Closed (Ø${altDia})`, tie: altDia, end: recEnd, mid: recMid }
      ];
    } else if(r.totalBars <= 6){
      opts = [
        { config: "3L", title: "3-Legged (2L + 1 Cross Tie)", tie: tieDia, end: recEnd, mid: recMid },
        { config: "2L + Ties", title: "2-Legged + Internal Cross Ties", tie: tieDia, end: recEnd, mid: recMid },
        { config: "4L", title: "4-Legged Closed Stirrups", tie: tieDia, end: recEnd, mid: recMid }
      ];
    } else if(r.totalBars <= 8){
      opts = [
        { config: "2L + Diamond", title: "2-Legged + Diamond Tie (8 bars)", tie: tieDia, end: recEnd, mid: recMid },
        { config: "4L", title: "4-Legged Closed Stirrups", tie: tieDia, end: recEnd, mid: recMid },
        { config: "2L + Ties", title: "2-Legged + Internal Cross Ties", tie: tieDia, end: recEnd, mid: recMid },
        { config: "2L + Diamond", title: `2-Legged + Diamond (Ø${altDia})`, tie: altDia, end: recEnd, mid: recMid }
      ];
    } else if(r.totalBars <= 12){
      opts = [
        { config: "4L", title: "4-Legged Closed Stirrups (8–12 bars)", tie: tieDia, end: recEnd, mid: recMid },
        { config: "4L + Ties", title: "4-Legged + Cross Ties", tie: tieDia, end: recEnd, mid: recMid },
        { config: "2L + Ties", title: "2-Legged + Internal Cross Ties", tie: tieDia, end: recEnd, mid: recMid },
        { config: "2L + Octagonal", title: "2-Legged + Octagonal / Dual Ties", tie: tieDia, end: recEnd, mid: recMid }
      ];
    } else {
      opts = [
        { config: "6L", title: "6-Legged Overlapping Closed (16+ bars)", tie: tieDia, end: recEnd, mid: recMid },
        { config: "4L + Ties", title: "4-Legged + Internal Cross Ties", tie: tieDia, end: recEnd, mid: recMid },
        { config: "2L + Octagonal", title: "2-Legged + Octagonal / Dual Ties", tie: tieDia, end: recEnd, mid: recMid },
        { config: "2L + Ties", title: "2-Legged + Internal Cross Ties", tie: altDia, end: recEnd, mid: recMid }
      ];
    }

    listEl.innerHTML = opts.map((o, idx) => {
      const isAct = p.stirrupConfig === o.config && p.tieDia === o.tie && p.stirrupEnd === o.end && p.stirrupMid === o.mid;
      return `<button type="button" class="ps-opt${isAct ? " active" : ""}" data-ps-idx="${idx}">`
        + `<span class="ps-opt-main">${esc(o.title)}</span>`
        + `<span class="ps-opt-sub">Ø${o.tie} @ ${o.end}/${o.mid} mm</span>`
        + `</button>`;
    }).join("");

    listEl.querySelectorAll(".ps-opt").forEach(btn => {
      btn.addEventListener("click", () => {
        const o = opts[+btn.getAttribute("data-ps-idx")];
        if(!o) return;
        if($("colStirrupConfig")) $("colStirrupConfig").value = o.config;
        if($("colTieDia")) $("colTieDia").value = o.tie;
        if($("colStirrupEnd")) $("colStirrupEnd").value = o.end;
        if($("colStirrupMid")) $("colStirrupMid").value = o.mid;
        updateCol();
        showColToast(`Applied ${o.config}: Ø${o.tie} @ ${o.end}/${o.mid} mm c/c.`);
      });
    });
  }

  function fitText(ctx, text, maxWidth){
    if(ctx.measureText(text).width <= maxWidth) return text;
    let t = text;
    while(t.length > 4 && ctx.measureText(t + "...").width > maxWidth) t = t.slice(0, -1);
    return t + "...";
  }

  function buildColReportCanvas(){
    if(!lastCol) return null;
    const { p, r } = lastCol;
    const { dimRows, designRows } = getColReportData(p, r);
    const meta = CODE_META[p.codeMode];
    const scale = 2;
    const W = 940;
    const lineH = 24;
    const rowH = 22;
    const extraTop = p.projectTitle ? 22 : 0;
    const dimSpacerH = dimRows.filter(x => x.spacer).length * 6;
    const designSpacerH = designRows.filter(x => x.spacer).length * 6;
    const rebarTableRows = 2 + p.rebar.length;
    const rebarH = 12 + 10 + rebarTableRows * rowH + 22;

    const schedRowH = 54;
    const schedHeadH = 26;
    const schedBlockH = 16 + 22 + schedHeadH + schedule.floors.length * schedRowH + 14;

    const H = 102 + extraTop + dimRows.length * lineH + dimSpacerH + rebarH + designRows.length * lineH + designSpacerH + schedBlockH + 46;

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
    ctx.fillText("Column Dimensional Limit, Anchorage & Rebar Schedule", W / 2, y);
    y += 24;
    ctx.font = `700 16px ${fontSans}`;
    ctx.fillText(meta.title, W / 2, y);
    if(p.projectTitle){
      y += 20;
      ctx.fillStyle = "#0f5669";
      ctx.font = `600 13.5px ${fontSans}`;
      ctx.fillText(fitText(ctx, p.projectTitle, W - padL * 2), W / 2, y);
    }
    ctx.textAlign = "left";
    y += 26;

    const drawRowList = rows => {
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

        ctx.fillStyle = row.status === "ok" ? "#15803d" : (row.status === "fail" ? "#b91c1c" : "#0f172a");
        ctx.font = `${(row.bold || row.status) ? 700 : 500} 13px ${fontSans}`;
        ctx.fillText(fitText(ctx, row.val, colNoteX - colValX - 10), colValX, y);

        if(row.note){
          ctx.fillStyle = "#111827";
          ctx.font = `600 12.5px ${fontSans}`;
          ctx.fillText(fitText(ctx, row.note, W - padL - colNoteX), colNoteX, y);
        }
        y += lineH;
      });
    };

    drawRowList(dimRows);

    // Active rebar schedule table
    y += 12;
    ctx.fillStyle = "#0f172a";
    ctx.font = `700 13.5px ${fontSans}`;
    ctx.fillText("Active Column Longitudinal Reinforcement Summary", padL, y);
    y += 10;

    const tx = padL;
    const cw = [120, 100, 160, 180];
    const tRows = [
      ["Bar Dia.", "Numbers", "Unit Area (mm²)", "Total Area (mm²)"],
      ...p.rebar.map(rb => [`${rb.dia} mm`, String(rb.qty), f(rb.unitArea,2), f(rb.totalArea,2)]),
      ["Total As,prov", `${p.rebar.reduce((a,b)=>a+b.qty,0)} bars`, `${f(r.pProv,2)}% of Ag`, `${f(r.AsProv,2)} mm²`]
    ];
    tRows.forEach((tr, ri) => {
      let cx = tx;
      tr.forEach((cell, ci) => {
        if(ri === 0 || ri === tRows.length - 1){
          ctx.fillStyle = "#f8fafc";
          ctx.fillRect(cx, y, cw[ci], rowH);
        }
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 1;
        ctx.strokeRect(cx, y, cw[ci], rowH);
        ctx.fillStyle = "#0f172a";
        ctx.font = `${(ri === 0 || ri === tRows.length - 1) ? 700 : 400} 11.5px ${fontSans}`;
        ctx.fillText(cell, cx + 8, y + 15);
        cx += cw[ci];
      });
      y += rowH;
    });

    y += 22;
    drawRowList(designRows);

    // Floor-wise & Column-wise Reinforcement Schedule table
    y += 16;
    ctx.fillStyle = "#0f172a";
    ctx.font = `700 13.5px ${fontSans}`;
    ctx.fillText("Floor-wise & Column-wise Reinforcement Schedule (with Stirrups)", padL, y);
    y += 10;

    const totalW = W - padL * 2;
    const floorColW = 135;
    const colW = (totalW - floorColW) / Math.max(1, schedule.cols.length);

    // Header row
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(padL, y, totalW, schedHeadH);
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, y, floorColW, schedHeadH);
    ctx.fillStyle = "#0f172a";
    ctx.font = `700 11.5px ${fontSans}`;
    ctx.fillText("Floor Level", padL + 8, y + 17);

    schedule.cols.forEach((cName, ci) => {
      const cx = padL + floorColW + ci * colW;
      ctx.strokeRect(cx, y, colW, schedHeadH);
      ctx.fillText(fitText(ctx, cName, colW - 14), cx + 8, y + 17);
    });
    y += schedHeadH;

    // Body rows
    schedule.floors.forEach((fName, fi) => {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(padL, y, floorColW, schedRowH);
      ctx.strokeStyle = "#475569";
      ctx.strokeRect(padL, y, floorColW, schedRowH);
      ctx.fillStyle = "#0f172a";
      ctx.font = `700 11.5px ${fontSans}`;
      ctx.fillText(fitText(ctx, fName, floorColW - 14), padL + 8, y + 22);

      schedule.cols.forEach((cName, ci) => {
        const cx = padL + floorColW + ci * colW;
        ctx.strokeStyle = "#475569";
        ctx.strokeRect(cx, y, colW, schedRowH);
        const cell = schedule.cells[cellKey(fi, ci)];
        if(!cell){
          ctx.fillStyle = "#64748b";
          ctx.font = `400 11px ${fontSans}`;
          ctx.fillText("–", cx + 8, y + 22);
        } else {
          ctx.fillStyle = "#0f172a";
          ctx.font = `700 11.5px ${fontSans}`;
          ctx.fillText(fitText(ctx, cell.sizeText, colW - 14), cx + 8, y + 16);
          ctx.fillStyle = "#0f5669";
          ctx.font = `600 11px ${fontSans}`;
          ctx.fillText(fitText(ctx, `${cell.rebarText} (${f(cell.pPct,2)}%)`, colW - 14), cx + 8, y + 32);
          ctx.fillStyle = "#334155";
          ctx.font = `400 10.5px ${fontSans}`;
          ctx.fillText(fitText(ctx, cell.stirrupText, colW - 14), cx + 8, y + 47);
        }
      });
      y += schedRowH;
    });

    ctx.fillStyle = "#64748b";
    ctx.font = `400 11px ${fontSans}`;
    ctx.fillText(`Generated by Structural Tools  |  Date: ${new Date().toISOString().slice(0,10)}`, padL, H - 26);

    return canvas;
  }

  function downloadColReport(){
    const canvas = buildColReportCanvas();
    if(!canvas){ showColToast("Enter valid column inputs first."); return; }
    canvas.toBlob(blob => {
      if(!blob){ showColToast("Could not create PNG image."); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Column_Design_Report.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(()=>URL.revokeObjectURL(url), 1000);
      showColToast("Report image saved (Column_Design_Report.png).");
    }, "image/png");
  }

  function copyColReportImage(){
    const canvas = buildColReportCanvas();
    if(!canvas){ showColToast("Enter valid column inputs first."); return; }
    if(!navigator.clipboard || typeof ClipboardItem === "undefined"){
      showColToast("Clipboard image copy not supported; use Save Report Image (PNG).");
      return;
    }
    canvas.toBlob(async blob => {
      if(!blob){ showColToast("Could not create PNG image."); return; }
      try{
        await navigator.clipboard.write([new ClipboardItem({"image/png": blob})]);
        showColToast("Column report image copied to clipboard.");
      }catch{
        showColToast("Image copy blocked; use Save Report Image (PNG).");
      }
    }, "image/png");
  }

  function copyColText(){
    if(!lastCol) return;
    const { p, r } = lastCol;
    const meta = CODE_META[p.codeMode];
    const beamAncLine = p.jointType === "exterior"
      ? `Beam Bar Anchorage (NBC 105:2025 Cl. 4.4.2): Ld=${f(r.LdBeam,0)} mm, Req X=${f(r.ancBeamReq,0)} mm, Core=${f(r.availHoriz,0)} mm, 90° Hook=${f(r.hookTailReq,0)} mm (${r.beamAncPass ? "OK" : "FAIL"})`
      : `Beam Bar Anchorage (Interior Joint, NBC 105:2025 Cl. 4.2.1(a)): D=${f(p.DMm,0)} mm vs min ${f(r.horizEmbedMin,0)} mm, Ld=${f(r.LdBeam,0)} mm (${r.beamAncPass ? "OK" : "FAIL"})`;

    const schedLines = schedule.floors.map((fl, fi) => {
      const rowStr = schedule.cols.map((c, ci) => {
        const cell = schedule.cells[cellKey(fi, ci)];
        return cell ? `${c}: ${cell.sizeText} | ${cell.rebarText} (${f(cell.pPct,2)}%) | ${cell.stirrupText}` : `${c}: –`;
      }).join(" ; ");
      return `  ${fl} -> ${rowStr}`;
    });

    const isCirc = p.shape === "circular";
    const lines = [
      `Structural Tools — Column Dimensional Limit, Anchorage & Rebar Schedule (${meta.title})`,
      ...(p.projectTitle ? [`Project/Structure: ${p.projectTitle}`] : []),
      `Column shape = ${isCirc ? "Circular" : "Rectangular"}; Largest beam bar db = ${p.db} mm; Min dim required = ${f(r.reqMinDim,0)} mm`,
      `Provided size = ${isCirc ? `Ø${f(p.DMm,1)} mm` : `${f(p.bMm,1)} x ${f(p.DMm,1)} mm`}; b/D = ${f(r.ratio,3)} (${r.dimPass && r.ratioPass ? "OK" : "FAIL"})`,
      `Min. Longitudinal Bars = ${r.totalBars} bars (min ${r.minBarsReq}) — ${r.barCountPass ? "OK" : "FAIL"}`,
      ...(r.hasEtabsReq ? [`ETABS Required As,req = ${f(r.AsReqEtabs,2)} mm² (${f(r.pReqEtabs,2)}%) — ${r.etabsPass ? "OK" : "FAIL"}`] : []),
      `Provided Steel As,prov = ${f(r.AsProv,2)} mm² (${f(r.pProv,2)}%) [${r.rebarText}]`,
      beamAncLine,
      `Column Bar Dev. Length (Ø${r.maxColBar} mm): Ld,t=${f(r.LdColT,0)} mm, Ld,c=${f(r.LdColC,0)} mm, Lap=${f(r.lapCol50,0)}/${f(r.lapColAll,0)} mm`,
      `Confining Stirrups: ${p.stirrupConfig} Ø${p.tieDia} @ ${p.stirrupEnd}/${p.stirrupMid} mm c/c (Max end ${f(r.maxConfSpacing,0)} mm, Lo ≥ ${f(r.confZoneLen,0)} mm)`,
      `Overall Check: ${r.overallPass ? "OK — PASS" : "CHECK / REVISE"}`,
      "",
      "Floor-wise & Column-wise Reinforcement Schedule:",
      ...schedLines
    ].join("\n");
    try{
      navigator.clipboard.writeText(lines).then(
        () => showColToast("Summary text copied."),
        () => showColToast("Copy blocked. Select the report and copy manually.")
      );
    }catch{
      showColToast("Copy blocked. Select the report and copy manually.");
    }
  }

  function initColumn(){
    if(!$("page-column")) return;

    seedDefaultSchedule();
    renderScheduleDropdowns();

    // Code mode segmented buttons
    document.querySelectorAll(".seg-btn[data-code]").forEach(btn => {
      btn.addEventListener("click", () => {
        codeMode = btn.getAttribute("data-code") || "both";
        document.querySelectorAll(".seg-btn[data-code]").forEach(b => b.classList.toggle("active", b === btn));
        updateCol();
      });
    });

    // Unit toggle converts current values cleanly
    $("colDimUnit").addEventListener("change", () => {
      const unit = $("colDimUnit").value;
      const w = +$("colWidth").value;
      const d = +$("colDepth").value;
      if(unit === "in"){
        $("colWidth").value = (w / 25.4).toFixed(2);
        $("colDepth").value = (d / 25.4).toFixed(2);
      } else {
        $("colWidth").value = Math.round(w * 25.4);
        $("colDepth").value = Math.round(d * 25.4);
      }
      updateCol();
    });

    $("colShape")?.addEventListener("change", () => {
      const sh = $("colShape").value;
      const cfg = $("colStirrupConfig")?.value || "";
      const isCircCfg = cfg.startsWith("Circular") || cfg.startsWith("Helical");
      if(sh === "circular" && !isCircCfg && $("colStirrupConfig")){
        $("colStirrupConfig").value = "Circular Hoops";
      } else if(sh === "rectangular" && isCircCfg && $("colStirrupConfig")){
        $("colStirrupConfig").value = "2L + Ties";
      }
      updateCol();
    });

    const inputIds = [
      "colProjectTitle", "colDb", "colWidth", "colDepth", "colCover", "colTieDia", "colJointType",
      "colFck", "colFy", "colReqAs", "colReqAsUnit", "colStirrupConfig", "colStirrupEnd", "colStirrupMid"
    ];
    inputIds.forEach(id => {
      const el = $(id);
      if(el){
        el.addEventListener("input", updateCol);
        el.addEventListener("change", updateCol);
      }
    });
    document.querySelectorAll(".rebar-qty").forEach(inp => {
      inp.addEventListener("input", updateCol);
      inp.addEventListener("change", updateCol);
    });
    $("colAutoRebarBtn")?.addEventListener("click", () => {
      if(lastSuggestions.length > 0){
        applyRebarArrangement(lastSuggestions[0]);
      } else {
        showColToast("No valid rebar arrangement fits the current target As and section dimensions.");
      }
    });

    // Schedule controls
    $("schedTargetCol").addEventListener("change", () => {
      schedule.selectedCol = +$("schedTargetCol").value;
      renderScheduleTables();
    });
    $("schedTargetFloor").addEventListener("change", () => {
      schedule.selectedFloor = +$("schedTargetFloor").value;
      renderScheduleTables();
    });
    $("schedAssignBtn").addEventListener("click", assignCurrentToSelectedSlot);

    $("schedAddColBtn").addEventListener("click", () => {
      const raw = ($("schedNewColName").value || "").trim();
      const name = raw || `C${schedule.cols.length + 1}`;
      schedule.cols.push(name);
      schedule.selectedCol = schedule.cols.length - 1;
      $("schedNewColName").value = "";
      renderScheduleDropdowns();
      renderScheduleTables();
      showColToast(`Added column ${name} to schedule.`);
    });

    $("schedAddFloorBtn").addEventListener("click", () => {
      const raw = ($("schedNewFloorName").value || "").trim();
      const idx = schedule.floors.length;
      const name = raw || `${idx}F – ${idx + 1}F`;
      schedule.floors.push(name);
      schedule.selectedFloor = schedule.floors.length - 1;
      $("schedNewFloorName").value = "";
      renderScheduleDropdowns();
      renderScheduleTables();
      showColToast(`Added floor "${name}" to schedule.`);
    });

    $("schedDelColBtn").addEventListener("click", () => {
      if(schedule.cols.length <= 1){
        showColToast("At least one column is required in the schedule.");
        return;
      }
      const delCi = schedule.selectedCol;
      const delName = schedule.cols[delCi];
      const nextCells = {};
      schedule.floors.forEach((_, fi) => {
        let newCi = 0;
        schedule.cols.forEach((__, ci) => {
          if(ci === delCi) return;
          if(schedule.cells[cellKey(fi, ci)]) nextCells[cellKey(fi, newCi)] = schedule.cells[cellKey(fi, ci)];
          newCi++;
        });
      });
      schedule.cols.splice(delCi, 1);
      schedule.cells = nextCells;
      schedule.selectedCol = Math.min(delCi, schedule.cols.length - 1);
      renderScheduleDropdowns();
      renderScheduleTables();
      showColToast(`Removed column ${delName}.`);
    });

    $("schedDelFloorBtn").addEventListener("click", () => {
      if(schedule.floors.length <= 1){
        showColToast("At least one floor level is required in the schedule.");
        return;
      }
      const delFi = schedule.selectedFloor;
      const delName = schedule.floors[delFi];
      const nextCells = {};
      let newFi = 0;
      schedule.floors.forEach((_, fi) => {
        if(fi === delFi) return;
        schedule.cols.forEach((__, ci) => {
          if(schedule.cells[cellKey(fi, ci)]) nextCells[cellKey(newFi, ci)] = schedule.cells[cellKey(fi, ci)];
        });
        newFi++;
      });
      schedule.floors.splice(delFi, 1);
      schedule.cells = nextCells;
      schedule.selectedFloor = Math.min(delFi, schedule.floors.length - 1);
      renderScheduleDropdowns();
      renderScheduleTables();
      showColToast(`Removed floor "${delName}".`);
    });

    $("colSaveReportImg").addEventListener("click", downloadColReport);
    $("colCopyReportImg").addEventListener("click", copyColReportImage);
    $("colCopyText").addEventListener("click", copyColText);

    updateCol();
  }

  function getState(){
    const rebarCounts = {};
    REBAR_DIAS.forEach(d => {
      const inp = document.querySelector(`.rebar-qty[data-dia="${d}"]`);
      rebarCounts[d] = Math.max(0, Math.floor(+(inp?.value || 0)));
    });
    return {
      codeMode,
      colProjectTitle: $("colProjectTitle")?.value || "",
      colShape: $("colShape")?.value || "rectangular",
      colDimUnit: $("colDimUnit")?.value || "mm",
      colWidth: $("colWidth")?.value || "450",
      colDepth: $("colDepth")?.value || "450",
      colCover: $("colCover")?.value || "40",
      colDb: $("colDb")?.value || "16",
      colTieDia: $("colTieDia")?.value || "8",
      colJointType: $("colJointType")?.value || "exterior",
      colFck: $("colFck")?.value || "20",
      colFy: $("colFy")?.value || "500",
      colReqAs: $("colReqAs")?.value || "",
      colReqAsUnit: $("colReqAsUnit")?.value || "mm2",
      colStirrupConfig: $("colStirrupConfig")?.value || "2L + Ties",
      colStirrupEnd: $("colStirrupEnd")?.value || "100",
      colStirrupMid: $("colStirrupMid")?.value || "150",
      rebarCounts,
      schedule: JSON.parse(JSON.stringify(schedule))
    };
  }

  function setState(st){
    if(!st || typeof st !== "object") return;
    if(st.codeMode){
      codeMode = st.codeMode;
      document.querySelectorAll(".seg-btn[data-code]").forEach(b => b.classList.toggle("active", b.getAttribute("data-code") === codeMode));
    }
    const mapIds = [
      "colProjectTitle", "colShape", "colDimUnit", "colWidth", "colDepth", "colCover",
      "colDb", "colTieDia", "colJointType", "colFck", "colFy", "colReqAs",
      "colReqAsUnit", "colStirrupConfig", "colStirrupEnd", "colStirrupMid"
    ];
    mapIds.forEach(id => {
      if($(id) && st[id] !== undefined && st[id] !== null) $(id).value = String(st[id]);
    });
    if(st.rebarCounts && typeof st.rebarCounts === "object"){
      REBAR_DIAS.forEach(d => {
        const inp = document.querySelector(`.rebar-qty[data-dia="${d}"]`);
        if(inp) inp.value = String(Math.max(0, Math.floor(+(st.rebarCounts[d] || 0))));
      });
    }
    if(st.schedule && Array.isArray(st.schedule.cols) && Array.isArray(st.schedule.floors)){
      schedule.cols = st.schedule.cols.slice(0, 20);
      schedule.floors = st.schedule.floors.slice(0, 30);
      schedule.selectedCol = Math.min(Number(st.schedule.selectedCol) || 0, Math.max(0, schedule.cols.length - 1));
      schedule.selectedFloor = Math.min(Number(st.schedule.selectedFloor) || 0, Math.max(0, schedule.floors.length - 1));
      schedule.cells = (st.schedule.cells && typeof st.schedule.cells === "object") ? { ...st.schedule.cells } : {};
      renderScheduleDropdowns();
    }
    updateCol();
  }

  function resetState(){
    schedule.cols = ["C1", "C2"];
    schedule.floors = ["Foundation – GF", "GF – 1F", "1F – 2F"];
    schedule.selectedCol = 0;
    schedule.selectedFloor = 0;
    schedule.cells = {};
    seedDefaultSchedule();
    renderScheduleDropdowns();
    setState({
      codeMode: "both",
      colProjectTitle: "",
      colShape: "rectangular",
      colDimUnit: "mm",
      colWidth: "450",
      colDepth: "450",
      colCover: "40",
      colDb: "16",
      colTieDia: "8",
      colJointType: "exterior",
      colFck: "20",
      colFy: "500",
      colReqAs: "",
      colReqAsUnit: "mm2",
      colStirrupConfig: "2L + Ties",
      colStirrupEnd: "100",
      colStirrupMid: "150",
      rebarCounts: { 40:0, 36:0, 32:0, 28:0, 25:0, 20:4, 16:4, 12:0, 10:0, 8:0 }
    });
  }

  window.ColumnCalc = { getState, setState, resetState };

  initColumn();
})();
