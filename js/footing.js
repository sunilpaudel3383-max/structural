(function(){
  const $ = id => document.getElementById(id);
  const f = (x, n=2) => Number(x).toFixed(n);
  const fComma = (x, n=0) => Number(x).toLocaleString("en-US", { minimumFractionDigits: n, maximumFractionDigits: n });
  const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  const STORAGE_KEY = "structural_tools_footing_projects_v3";
  const LEGACY_STORAGE_KEY = "structural_tools_us_footing_projects_v2";
  const ACTIVE_KEY = "structural_tools_footing_active_v3";
  const IDB_NAME = "structural_tools_footing_db";
  const IDB_STORE = "kv";
  const API_URL = "/api/footing-projects";

  const TYPE_DEFAULTS = {
    roof:    { label: "Roof",    dl: 15, ll: 20, sl: 35, area: 144, shape: "circular", size: 30 },
    deck:    { label: "Deck",    dl: 10, ll: 40, sl: 25, area: 80,  shape: "circular", size: 24 },
    pergola: { label: "Pergola", dl: 7,  ll: 20, sl: 25, area: 100, shape: "circular", size: 20 }
  };

  let rows = [];
  let savedProjects = [];
  let activeSavedId = null;
  let lastState = null;
  let localInitialized = false;
  let userDirty = false;

  function makeDemoRows(typeKey = "roof"){
    const d = TYPE_DEFAULTS[typeKey] || TYPE_DEFAULTS.roof;
    return [
      { id: 1, name: "F1", gridId: "A-1", tribAreaExpr: "120", tribArea: 120, dl: d.dl, ll: d.ll, sl: d.sl, extraP: 0, shape: "circular", sizeIn: 28 },
      { id: 2, name: "F2", gridId: "A-2", tribAreaExpr: "144", tribArea: 144, dl: d.dl, ll: d.ll, sl: d.sl, extraP: 0, shape: "circular", sizeIn: 30 },
      { id: 3, name: "F3", gridId: "B-1", tribAreaExpr: "96",  tribArea: 96,  dl: d.dl, ll: d.ll, sl: d.sl, extraP: 0, shape: "circular", sizeIn: 26 }
    ];
  }

  function seedDefaultSavedProjects(){
    return [
      {
        id: "demo-1",
        jobNo: "J-2026-01",
        projectTitle: "Oakridge Residence — Roof Framing",
        structureType: "roof",
        qAllow: 1500,
        frostIn: 36,
        fcPsi: 3000,
        savedAt: "2026-11-18",
        rows: [
          { id: 101, name: "F1", gridId: "A-1", tribAreaExpr: "120", tribArea: 120, dl: 15, ll: 20, sl: 35, extraP: 0, shape: "circular", sizeIn: 28 },
          { id: 102, name: "F2", gridId: "A-2", tribAreaExpr: "144", tribArea: 144, dl: 15, ll: 20, sl: 35, extraP: 0, shape: "circular", sizeIn: 30 },
          { id: 103, name: "F3", gridId: "B-1", tribAreaExpr: "96",  tribArea: 96,  dl: 15, ll: 20, sl: 35, extraP: 0, shape: "circular", sizeIn: 26 }
        ]
      },
      {
        id: "demo-2",
        jobNo: "J-2026-02",
        projectTitle: "Pineview Residence — Backyard Pergola",
        structureType: "pergola",
        qAllow: 2000,
        frostIn: 42,
        fcPsi: 3500,
        savedAt: "2026-11-24",
        rows: [
          { id: 201, name: "F1", gridId: "A-1", tribAreaExpr: "100", tribArea: 100, dl: 7, ll: 20, sl: 25, extraP: 0, shape: "circular", sizeIn: 18 },
          { id: 202, name: "F2", gridId: "A-2", tribAreaExpr: "120", tribArea: 120, dl: 7, ll: 20, sl: 25, extraP: 200, shape: "circular", sizeIn: 20 }
        ]
      }
    ];
  }

  function evalAreaExpr(raw){
    if(typeof raw === "number") return isFinite(raw) ? Math.max(0, raw) : 0;
    const s = String(raw || "").trim().replace(/[×xX]/g, "*").replace(/,/g, "");
    if(!s) return 0;
    if(!/^[0-9+\-*/().\s]+$/.test(s)){
      const n = parseFloat(s);
      return isFinite(n) ? Math.max(0, n) : 0;
    }
    let i = 0;
    function skip(){ while(i < s.length && /\s/.test(s[i])) i++; }
    function parseExpr(){
      let v = parseTerm();
      while(true){
        skip();
        if(s[i] === "+"){ i++; v += parseTerm(); }
        else if(s[i] === "-"){ i++; v -= parseTerm(); }
        else break;
      }
      return v;
    }
    function parseTerm(){
      let v = parseFactor();
      while(true){
        skip();
        if(s[i] === "*"){ i++; v *= parseFactor(); }
        else if(s[i] === "/"){ i++; const d = parseFactor(); v = d === 0 ? 0 : v / d; }
        else break;
      }
      return v;
    }
    function parseFactor(){
      skip();
      if(s[i] === "("){
        i++;
        const v = parseExpr();
        skip();
        if(s[i] === ")") i++;
        return v;
      }
      if(s[i] === "+"){ i++; return parseFactor(); }
      if(s[i] === "-"){ i++; return -parseFactor(); }
      const start = i;
      while(i < s.length && /[0-9.]/.test(s[i])) i++;
      if(start === i) return NaN;
      return parseFloat(s.slice(start, i));
    }
    try{
      const val = parseExpr();
      skip();
      if(i < s.length || !isFinite(val)) return 0;
      return Math.max(0, val);
    }catch{
      return 0;
    }
  }

  function formatCleanNum(val){
    const n = Number(val);
    if(!isFinite(n)) return "0";
    return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
  }

  function showFootToast(msg){
    const el = $("footToast");
    if(!el) return;
    el.textContent = msg;
    clearTimeout(showFootToast._t);
    showFootToast._t = setTimeout(()=>{ el.textContent = ""; }, 3000);
  }

  function roundStdInch(valIn){
    const std = [12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 36, 40, 42, 48, 54, 60, 66, 72];
    for(const s of std){
      if(s >= valIn - 1e-6) return s;
    }
    return Math.ceil(valIn / 6) * 6;
  }

  function readGlobal(){
    const structureType = $("footStructureType")?.value || "roof";
    const typeLabel = TYPE_DEFAULTS[structureType]?.label || "Roof";
    return {
      jobNo: ($("footJobNo")?.value || "").trim(),
      projectTitle: ($("footProjectTitle")?.value || "").trim(),
      structureType,
      typeLabel,
      qAllow: Math.max(100, +($("footQAllow")?.value || 1500)),
      frostIn: Math.max(0, +($("footFrostDepth")?.value || 36)),
      fcPsi: Math.max(2000, +($("footFckPsi")?.value || 3000))
    };
  }

  function calcRow(row, g){
    const tribArea = evalAreaExpr(row.tribAreaExpr !== undefined ? row.tribAreaExpr : row.tribArea);
    const dl = Math.max(0, +row.dl || 0);
    const ll = Math.max(0, +row.ll || 0);
    const sl = Math.max(0, +row.sl || 0);
    const extraP = Math.max(0, +row.extraP || 0);

    const loadLL = (dl + ll) * tribArea + extraP;
    const loadSL = (dl + sl) * tribArea + extraP;
    const P = Math.max(loadLL, loadSL);

    const reqAreaFt2 = P / g.qAllow;
    const reqAreaIn2 = reqAreaFt2 * 144;
    const isCirc = row.shape === "circular";
    const exactDimIn = isCirc ? Math.sqrt((4 * reqAreaIn2) / Math.PI) : Math.sqrt(reqAreaIn2);
    const recSizeIn = roundStdInch(Math.max(12, exactDimIn));

    const sizeIn = Math.max(1, +row.sizeIn || 12);
    const provAreaIn2 = isCirc ? (Math.PI * sizeIn * sizeIn) / 4 : (sizeIn * sizeIn);
    const provAreaFt2 = provAreaIn2 / 144;
    const bearingPass = (provAreaFt2 >= reqAreaFt2 - 1e-6) && sizeIn >= 12;
    const frostPass = g.frostIn >= 12;
    const pass = bearingPass && frostPass;

    const recLabel = isCirc ? `Ø${recSizeIn}" Circular` : `${recSizeIn}"×${recSizeIn}" Square`;
    const provLabel = isCirc ? `Ø${f(sizeIn,0)}" Circular` : `${f(sizeIn,0)}"×${f(sizeIn,0)}" Square`;
    const shapeLabel = isCirc ? "Circular" : "Square";

    return {
      ...row,
      name: (row.name || "F1").trim(),
      gridId: (row.gridId || "A-1").trim(),
      dl,
      ll,
      sl,
      extraP,
      sizeIn,
      shapeLabel,
      tribArea,
      loadLL,
      loadSL,
      P,
      reqAreaFt2,
      reqAreaIn2,
      exactDimIn,
      recSizeIn,
      recLabel,
      provAreaIn2,
      provAreaFt2,
      provLabel,
      bearingPass,
      frostPass,
      pass
    };
  }

  function formatAdoptedLoads(computed){
    if(!computed.length) return "—";
    const rangeStr = (arr, unit) => {
      const min = Math.min(...arr);
      const max = Math.max(...arr);
      return Math.abs(max - min) < 1e-6 ? `${formatCleanNum(min)} ${unit}` : `${formatCleanNum(min)}–${formatCleanNum(max)} ${unit}`;
    };
    const dlTxt = rangeStr(computed.map(c => c.dl), "psf");
    const llTxt = rangeStr(computed.map(c => c.ll), "psf");
    const slTxt = rangeStr(computed.map(c => c.sl), "psf");
    const hasExtra = computed.some(c => c.extraP > 0);
    const base = `Dead = ${dlTxt}, Live = ${llTxt}, Snow = ${slTxt}`;
    if(!hasExtra) return base;
    const ptTxt = rangeStr(computed.map(c => c.extraP), "lbs");
    return `${base}, Point = ${ptTxt}`;
  }

  function syncComputedCells(){
    const g = readGlobal();
    const computed = rows.map(r => calcRow(r, g));
    const totalLL = computed.reduce((s, x) => s + x.loadLL, 0);
    const totalSL = computed.reduce((s, x) => s + x.loadSL, 0);
    const totalP = computed.reduce((s, x) => s + x.P, 0);
    const allPass = computed.length > 0 && computed.every(x => x.pass);

    lastState = { g, computed, totalLL, totalSL, totalP, allPass };

    const tbody = $("footTableBody");
    if(tbody){
      computed.forEach((c, idx) => {
        const tr = tbody.querySelector(`tr[data-idx="${idx}"]`);
        if(!tr) return;
        const setTxt = (key, txt) => {
          const td = tr.querySelector(`td[data-key="${key}"]`);
          if(td) td.textContent = txt;
        };
        setTxt("loadLL", fComma(c.loadLL, 0));
        setTxt("loadSL", fComma(c.loadSL, 0));
        setTxt("loadP", fComma(c.P, 0));
        setTxt("reqArea", f(c.reqAreaFt2, 2));
        setTxt("recSize", c.recLabel);

        const tdStat = tr.querySelector(`td[data-key="status"]`);
        if(tdStat){
          const failReasons = [];
          if(!c.bearingPass) failReasons.push(c.sizeIn < 12 ? "Size < 12 inches" : "Provided Area < Required Area");
          if(!c.frostPass) failReasons.push("Frost Depth < 12 inches");
          tdStat.textContent = c.pass ? "OK" : "FAIL";
          tdStat.title = failReasons.length ? failReasons.join(", ") : "All checks pass";
          tdStat.className = `ctr ${c.pass ? "xl-ok" : "xl-fail"}`;
        }
      });

      const totRow = tbody.querySelector("tr.xl-total-row");
      if(totRow){
        const tLL = totRow.querySelector("[data-tot='LL']");
        const tSL = totRow.querySelector("[data-tot='SL']");
        const tP = totRow.querySelector("[data-tot='P']");
        const tStat = totRow.querySelector("[data-tot='status']");
        const tMeta = totRow.querySelector("[data-tot='meta']");
        if(tLL) tLL.textContent = fComma(totalLL, 0);
        if(tSL) tSL.textContent = fComma(totalSL, 0);
        if(tP) tP.textContent = fComma(totalP, 0);
        if(tStat){
          tStat.textContent = allPass ? "ALL OK" : "CHECK";
          tStat.className = `ctr ${allPass ? "xl-ok" : "xl-fail"}`;
        }
        if(tMeta){
          tMeta.textContent = `Structure: ${g.typeLabel} · Allowable Bearing: ${fComma(g.qAllow, 0)} psf`;
        }
      }
    }

    const warnings = [];
    computed.forEach(c => {
      const reasons = [];
      if(!c.bearingPass) reasons.push(c.sizeIn < 12 ? "minimum footing size is 12 inches" : `provided area ${f(c.provAreaFt2,2)} sq ft < required ${f(c.reqAreaFt2,2)} sq ft`);
      if(!c.frostPass) reasons.push(`frost depth ${f(g.frostIn,0)} inches < 12 inches`);
      if(reasons.length) warnings.push(`${c.name} (${c.gridId}): ${reasons.join("; ")}`);
    });
    if($("footWarn")) $("footWarn").textContent = warnings.join("  |  ");

    renderReport();
  }

  function renderTable(){
    const g = readGlobal();
    const computed = rows.map(r => calcRow(r, g));
    const totalLL = computed.reduce((s, x) => s + x.loadLL, 0);
    const totalSL = computed.reduce((s, x) => s + x.loadSL, 0);
    const totalP = computed.reduce((s, x) => s + x.P, 0);
    const allPass = computed.length > 0 && computed.every(x => x.pass);

    lastState = { g, computed, totalLL, totalSL, totalP, allPass };

    $("footTableBody").innerHTML = computed.map((c, idx) => {
      const areaDisplay = c.tribAreaExpr !== undefined ? c.tribAreaExpr : formatCleanNum(c.tribArea);
      return `<tr data-idx="${idx}">`
        + `<td class="xl-in" data-key="name"><input type="text" class="ctr" data-field="name" value="${esc(c.name)}" aria-label="Footing Name"></td>`
        + `<td class="xl-in" data-key="gridId"><input type="text" class="ctr" data-field="gridId" value="${esc(c.gridId)}" aria-label="Grid ID"></td>`
        + `<td class="xl-in" data-key="tribArea"><input type="text" class="num" data-field="tribArea" value="${esc(areaDisplay)}" placeholder="e.g. 50*10" aria-label="Tributary Area square feet"></td>`
        + `<td class="xl-in" data-key="dl"><input type="number" class="num" step="1" min="0" data-field="dl" value="${c.dl}" aria-label="Dead Load psf"></td>`
        + `<td class="xl-in" data-key="ll"><input type="number" class="num" step="5" min="0" data-field="ll" value="${c.ll}" aria-label="Live Load psf"></td>`
        + `<td class="xl-in" data-key="sl"><input type="number" class="num" step="5" min="0" data-field="sl" value="${c.sl}" aria-label="Snow Load psf"></td>`
        + `<td class="xl-in" data-key="extraP"><input type="number" class="num" step="50" min="0" data-field="extraP" value="${c.extraP}" aria-label="Point Load lbs"></td>`
        + `<td class="xl-calc num" data-key="loadLL">${fComma(c.loadLL, 0)}</td>`
        + `<td class="xl-calc num" data-key="loadSL">${fComma(c.loadSL, 0)}</td>`
        + `<td class="xl-key num" data-key="loadP">${fComma(c.P, 0)}</td>`
        + `<td class="xl-in" data-key="shape"><select data-field="shape" aria-label="Footing Shape">`
        +   `<option value="circular"${c.shape==="circular"?" selected":""}>Circular</option>`
        +   `<option value="square"${c.shape==="square"?" selected":""}>Square</option>`
        + `</select></td>`
        + `<td class="xl-calc num" data-key="reqArea">${f(c.reqAreaFt2, 2)}</td>`
        + `<td class="xl-key num" data-key="recSize">${esc(c.recLabel)}</td>`
        + `<td class="xl-in" data-key="sizeIn"><input type="number" class="num" step="2" min="8" data-field="sizeIn" value="${c.sizeIn}" aria-label="Provided Size inches"></td>`
        + `<td class="ctr ${c.pass?"xl-ok":"xl-fail"}" data-key="status">${c.pass?"OK":"FAIL"}</td>`
        + `<td class="xl-act-cell"><button type="button" class="ft-del-btn" data-del="${idx}" title="Delete row">×</button></td>`
        + `</tr>`;
    }).join("")
    + `<tr class="xl-total-row">`
    +   `<td colspan="7">Total (${computed.length} footing${computed.length===1?"":"s"})</td>`
    +   `<td class="num" data-tot="LL">${fComma(totalLL, 0)}</td>`
    +   `<td class="num" data-tot="SL">${fComma(totalSL, 0)}</td>`
    +   `<td class="num" data-tot="P">${fComma(totalP, 0)}</td>`
    +   `<td colspan="4" data-tot="meta">Structure: ${esc(g.typeLabel)} · Allowable Bearing: ${fComma(g.qAllow, 0)} psf</td>`
    +   `<td class="ctr ${allPass?"xl-ok":"xl-fail"}" data-tot="status">${allPass?"ALL OK":"CHECK"}</td>`
    +   `<td class="xl-act-cell"></td>`
    + `</tr>`;

    $("footTableBody").querySelectorAll("tr[data-idx]").forEach(tr => {
      const idx = +tr.getAttribute("data-idx");

      tr.querySelectorAll("input, select").forEach(el => {
        const field = el.getAttribute("data-field");
        const key = el.closest("td")?.getAttribute("data-key") || "name";

        el.addEventListener("keydown", e => {
          if(e.key === "Enter"){
            e.preventDefault();
            if(field === "tribArea"){
              const evaluated = evalAreaExpr(el.value);
              const clean = formatCleanNum(evaluated);
              el.value = clean;
              rows[idx].tribArea = evaluated;
              rows[idx].tribAreaExpr = clean;
              syncComputedCells();
            }
            const nextTr = $("footTableBody").querySelector(`tr[data-idx="${idx + 1}"]`);
            if(nextTr){
              const nextEl = nextTr.querySelector(`td[data-key="${key}"] input, td[data-key="${key}"] select`);
              if(nextEl) nextEl.focus();
            } else {
              el.blur();
            }
          }
        });

        const applyChange = (commitExpr) => {
          userDirty = true;
          const r = rows[idx];
          if(!r) return;
          if(field === "name"){
            r.name = el.value.trim() || `F${idx + 1}`;
          } else if(field === "gridId"){
            r.gridId = el.value.trim() || `A-${idx + 1}`;
          } else if(field === "shape"){
            r.shape = el.value;
          } else if(field === "tribArea"){
            const evaluated = evalAreaExpr(el.value);
            r.tribArea = evaluated;
            if(commitExpr){
              const clean = formatCleanNum(evaluated);
              el.value = clean;
              r.tribAreaExpr = clean;
            } else {
              r.tribAreaExpr = el.value;
            }
          } else {
            r[field] = +el.value || 0;
          }
          syncComputedCells();
        };

        if(el.tagName === "SELECT"){
          el.addEventListener("change", () => applyChange(true));
        } else {
          el.addEventListener("input", () => applyChange(false));
          el.addEventListener("change", () => applyChange(true));
        }
      });
    });

    $("footTableBody").querySelectorAll(".ft-del-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        if(rows.length <= 1){
          showFootToast("At least one footing row is required.");
          return;
        }
        const idx = +btn.getAttribute("data-del");
        rows.splice(idx, 1);
        renderTable();
      });
    });

    syncComputedCells();
  }

  function renderDocRows(docRows){
    return docRows.map(row => {
      const cls = ["doc-row", row.bold ? "bold" : "", row.under ? "under" : "", row.highlight ? "highlight" : ""].filter(Boolean).join(" ");
      return `<div class="${cls}"><span class="doc-lbl">${esc(row.lbl)}</span><span class="doc-eq">${esc(row.eq)}</span><span class="doc-val">${esc(row.val)}</span><span class="doc-note">${esc(row.note)}</span></div>`;
    }).join("");
  }

  function renderReport(){
    if(!lastState) return;
    const { g, computed, totalLL, totalSL, totalP, allPass } = lastState;

    const proj = $("footRepProject");
    if(g.projectTitle){
      proj.textContent = g.projectTitle;
      proj.hidden = false;
    } else {
      proj.textContent = "";
      proj.hidden = true;
    }

    const loadsTxt = formatAdoptedLoads(computed);
    const metaRows = [
      { lbl: "Job Number", eq: "=", val: g.jobNo || "—", note: "", bold: true },
      { lbl: "Structure Type", eq: "=", val: g.typeLabel, note: "", bold: true, under: true },
      { lbl: "Loads Adopted", eq: "=", val: loadsTxt, note: "" },
      { lbl: "Allowable Bearing Capacity", eq: "=", val: `${fComma(g.qAllow, 0)} psf`, note: `Frost Depth = ${f(g.frostIn, 0)} in`, bold: true },
      { lbl: "Concrete Strength", eq: "=", val: `${fComma(g.fcPsi, 0)} psi`, note: "" },
      { lbl: "Total Governing Load", eq: "=", val: `${fComma(totalP, 0)} lbs`, note: `${computed.length} footing${computed.length === 1 ? "" : "s"}`, bold: true, highlight: true }
    ];
    $("footRepMeta").innerHTML = renderDocRows(metaRows);

    $("footRepTableBody").innerHTML = computed.map(c =>
      `<tr>`
      + `<td><b>${esc(c.name)}</b></td>`
      + `<td>${esc(c.gridId)}</td>`
      + `<td class="num">${formatCleanNum(c.tribArea)}</td>`
      + `<td class="num">${fComma(c.loadLL, 0)}</td>`
      + `<td class="num">${fComma(c.loadSL, 0)}</td>`
      + `<td class="num"><b>${fComma(c.P, 0)}</b></td>`
      + `<td>${esc(c.shapeLabel)}</td>`
      + `<td class="num">${f(c.reqAreaFt2, 2)}</td>`
      + `<td>${esc(c.recLabel)}</td>`
      + `<td><b>${esc(c.provLabel)}</b></td>`
      + `<td class="ctr ${c.pass ? "ok" : "fail"}" style="font-weight:700">${c.pass ? "OK" : "FAIL"}</td>`
      + `</tr>`
    ).join("")
    + `<tr class="foot-rep-total">`
    +   `<td colspan="3">Total (${computed.length} footing${computed.length === 1 ? "" : "s"})</td>`
    +   `<td class="num">${fComma(totalLL, 0)}</td>`
    +   `<td class="num">${fComma(totalSL, 0)}</td>`
    +   `<td class="num">${fComma(totalP, 0)}</td>`
    +   `<td colspan="4">Allowable Bearing: ${fComma(g.qAllow, 0)} psf</td>`
    +   `<td class="ctr ${allPass ? "ok" : "fail"}" style="font-weight:700">${allPass ? "ALL OK" : "CHECK"}</td>`
    + `</tr>`;
  }

  function normalizeProject(proj, idx = 0){
    if(!proj || typeof proj !== "object") return null;
    const rawRows = Array.isArray(proj.rows) ? proj.rows : [];
    const firstLegacyType = rawRows[0]?.type;
    const sType = TYPE_DEFAULTS[proj.structureType]
      ? proj.structureType
      : (TYPE_DEFAULTS[firstLegacyType] ? firstLegacyType : "roof");
    const qAllow = Math.max(100, +(proj.qAllow ?? rawRows[0]?.qAllow ?? 1500));
    return {
      id: String(proj.id || `proj-${Date.now()}-${idx}`),
      jobNo: String(proj.jobNo || `J-${idx + 1}`).trim(),
      projectTitle: String(proj.projectTitle || "Untitled Project").trim(),
      structureType: sType,
      qAllow,
      frostIn: +(proj.frostIn ?? 36),
      fcPsi: +(proj.fcPsi ?? 3000),
      savedAt: String(proj.savedAt || new Date().toISOString().slice(0, 10)),
      updatedAt: +(proj.updatedAt || 0),
      rows: rawRows.map((r, i) => ({
        id: r.id || (Date.now() + i),
        name: r.name || `F${i + 1}`,
        gridId: r.gridId || `A-${i + 1}`,
        tribAreaExpr: String(r.tribAreaExpr !== undefined ? r.tribAreaExpr : (r.tribArea ?? 100)),
        tribArea: evalAreaExpr(r.tribAreaExpr !== undefined ? r.tribAreaExpr : (r.tribArea ?? 100)),
        dl: +r.dl || 0,
        ll: +r.ll || 0,
        sl: +r.sl || 0,
        extraP: +r.extraP || 0,
        shape: r.shape === "square" ? "square" : "circular",
        sizeIn: +r.sizeIn || 24
      }))
    };
  }

  function applyProjectToEditor(proj){
    if(!proj) return;
    const sType = TYPE_DEFAULTS[proj.structureType] ? proj.structureType : "roof";
    if($("footJobNo")) $("footJobNo").value = proj.jobNo || "";
    if($("footProjectTitle")) $("footProjectTitle").value = proj.projectTitle || "";
    if($("footStructureType")) $("footStructureType").value = sType;
    if($("footQAllow")) $("footQAllow").value = proj.qAllow ?? 1500;
    if($("footFrostDepth")) $("footFrostDepth").value = proj.frostIn ?? 36;
    if($("footFckPsi")) $("footFckPsi").value = proj.fcPsi ?? 3000;
    rows = (proj.rows || []).map((r, i) => ({
      id: Date.now() + i,
      name: r.name || `F${i + 1}`,
      gridId: r.gridId || `A-${i + 1}`,
      tribAreaExpr: String(r.tribAreaExpr !== undefined ? r.tribAreaExpr : (r.tribArea ?? 100)),
      tribArea: evalAreaExpr(r.tribAreaExpr !== undefined ? r.tribAreaExpr : (r.tribArea ?? 100)),
      dl: +r.dl || 0,
      ll: +r.ll || 0,
      sl: +r.sl || 0,
      extraP: +r.extraP || 0,
      shape: r.shape || "circular",
      sizeIn: +r.sizeIn || 24
    }));
    if(!rows.length) rows = makeDemoRows(sType);
  }

  function openFootingDB(){
    return new Promise((resolve, reject) => {
      if(typeof indexedDB === "undefined"){ reject(new Error("no-idb")); return; }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if(!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("idb-open-failed"));
    });
  }

  async function idbLoadState(){
    try{
      const db = await openFootingDB();
      return await new Promise(resolve => {
        const tx = db.transaction(IDB_STORE, "readonly");
        const store = tx.objectStore(IDB_STORE);
        const r = store.get("state");
        r.onsuccess = () => resolve(r.result || null);
        r.onerror = () => resolve(null);
      });
    }catch{
      return null;
    }
  }

  async function idbSaveState(payload){
    try{
      const db = await openFootingDB();
      await new Promise(resolve => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put(payload, "state");
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }catch{
      // ignore IndexedDB unavailability
    }
  }

  function writeLocalStorageOnly(){
    try{
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedProjects));
      if(activeSavedId) localStorage.setItem(ACTIVE_KEY, activeSavedId);
      else localStorage.removeItem(ACTIVE_KEY);
    }catch{
      // ignore storage quota errors
    }
  }

  async function pushToServer(){
    try{
      await fetch(API_URL, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projects: savedProjects, activeId: activeSavedId }),
        keepalive: true
      });
    }catch{
      // offline/static mode fallback already handled by localStorage + IndexedDB
    }
  }

  function persistSavedProjects(){
    writeLocalStorageOnly();
    idbSaveState({ projects: savedProjects, activeId: activeSavedId });
    pushToServer();
  }

  function mergeUserProjects(baseList, extraList){
    const map = new Map();
    baseList.forEach((p, i) => {
      const n = normalizeProject(p, i);
      if(n) map.set(n.id, n);
    });
    extraList.forEach((p, i) => {
      const n = normalizeProject(p, i);
      if(!n) return;
      const prev = map.get(n.id);
      if(!prev){
        if(!n.id.startsWith("demo-")) map.set(n.id, n);
      } else if(n.updatedAt > prev.updatedAt){
        map.set(n.id, n);
      }
    });
    const list = Array.from(map.values());
    // Keep non-demo user projects ahead of seeded demos while keeping user's newest first
    const userProjs = list.filter(p => !p.id.startsWith("demo-"));
    const demoProjs = list.filter(p => p.id.startsWith("demo-"));
    return [...userProjs, ...demoProjs];
  }

  function loadLocalSavedProjects(){
    let list = [];
    localInitialized = false;
    try{
      const raw = localStorage.getItem(STORAGE_KEY);
      if(raw !== null){
        localInitialized = true;
        const parsed = JSON.parse(raw);
        if(Array.isArray(parsed)) list = parsed.map((p, i) => normalizeProject(p, i)).filter(Boolean);
      }
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if(legacyRaw){
        const legacyParsed = JSON.parse(legacyRaw);
        if(Array.isArray(legacyParsed)){
          const legacyUser = legacyParsed
            .filter(p => p && p.id && !String(p.id).startsWith("demo-"))
            .map((p, i) => normalizeProject(p, i))
            .filter(Boolean);
          if(legacyUser.length){
            localInitialized = true;
            list = mergeUserProjects(list, legacyUser);
          }
        }
      }
      const savedActive = localStorage.getItem(ACTIVE_KEY);
      if(savedActive) activeSavedId = savedActive;
    }catch{
      // ignore storage errors
    }
    if(!localInitialized){
      list = seedDefaultSavedProjects();
      writeLocalStorageOnly();
    }
    return list;
  }

  async function hydrateFromDurableStores(){
    const [idbData, serverData] = await Promise.all([
      idbLoadState(),
      fetch(API_URL, { cache: "no-store" }).then(r => r.ok ? r.json() : null).catch(() => null)
    ]);

    const idbList = (idbData && Array.isArray(idbData.projects))
      ? idbData.projects.map((p, i) => normalizeProject(p, i)).filter(Boolean)
      : [];
    const srvInitialized = Boolean(serverData && serverData.initialized && Array.isArray(serverData.projects));
    const srvList = srvInitialized
      ? serverData.projects.map((p, i) => normalizeProject(p, i)).filter(Boolean)
      : [];

    let merged = savedProjects;
    let shouldPushServer = false;

    if(srvInitialized){
      merged = mergeUserProjects(srvList, [...idbList, ...(localInitialized ? savedProjects : [])]);
      if(merged.length !== srvList.length) shouldPushServer = true;
    } else if(idbList.length || localInitialized){
      merged = mergeUserProjects(idbList.length ? idbList : savedProjects, savedProjects);
      shouldPushServer = true;
    } else {
      merged = seedDefaultSavedProjects();
      shouldPushServer = true;
    }

    savedProjects = merged;

    const candidateActive = activeSavedId || (serverData && serverData.activeId) || (idbData && idbData.activeId) || null;
    if(candidateActive && !userDirty){
      const found = savedProjects.find(p => p.id === candidateActive);
      if(found){
        activeSavedId = found.id;
        applyProjectToEditor(found);
        renderTable();
        document.dispatchEvent(new Event("footingloaded"));
      }
    }

    writeLocalStorageOnly();
    idbSaveState({ projects: savedProjects, activeId: activeSavedId });
    if(shouldPushServer) pushToServer();
    renderSavedProjects();
  }

  function renderSavedProjects(){
    const tbody = $("footSavedList");
    if(!tbody) return;
    if(!savedProjects.length){
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--muted)">No saved projects yet. Enter project details above and click "Save Project".</td></tr>`;
      return;
    }

    tbody.innerHTML = savedProjects.map((proj, idx) => {
      const sType = TYPE_DEFAULTS[proj.structureType] ? proj.structureType : "roof";
      const g = {
        structureType: sType,
        typeLabel: TYPE_DEFAULTS[sType].label,
        qAllow: Math.max(100, +(proj.qAllow ?? 1500)),
        frostIn: proj.frostIn ?? 36,
        fcPsi: proj.fcPsi ?? 3000
      };
      const calcList = (proj.rows || []).map(r => calcRow(r, g));
      const totalP = calcList.reduce((s, x) => s + x.P, 0);
      const isAct = activeSavedId === proj.id;
      return `<tr class="saved-row${isAct ? " active" : ""}" data-saved-idx="${idx}" title="Click to load project into table and report">`
        + `<td><b>${esc(proj.jobNo || "—")}</b></td>`
        + `<td><b>${esc(proj.projectTitle || "Untitled Project")}</b></td>`
        + `<td>${esc(g.typeLabel)}</td>`
        + `<td class="num"><b>${fComma(totalP, 0)}</b></td>`
        + `<td class="num">${fComma(g.qAllow, 0)} psf / ${f(g.frostIn, 0)} in</td>`
        + `<td>${esc(proj.savedAt || "")}</td>`
        + `<td class="xl-act-cell"><button type="button" class="ft-del-btn" data-del-proj="${idx}" title="Delete saved project">×</button></td>`
        + `</tr>`;
    }).join("");

    tbody.querySelectorAll("tr.saved-row").forEach(tr => {
      tr.addEventListener("click", e => {
        if(e.target.closest(".ft-del-btn")) return;
        const idx = +tr.getAttribute("data-saved-idx");
        const proj = savedProjects[idx];
        if(!proj) return;
        userDirty = true;
        activeSavedId = proj.id;
        applyProjectToEditor(proj);
        persistSavedProjects();
        renderTable();
        renderSavedProjects();
        showFootToast(`Loaded "${proj.projectTitle || proj.jobNo}" into table & Report Summary.`);
        $("foot-calculator")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    tbody.querySelectorAll("[data-del-proj]").forEach(btn => {
      btn.addEventListener("click", e => {
        e.stopPropagation();
        userDirty = true;
        const idx = +btn.getAttribute("data-del-proj");
        const removed = savedProjects.splice(idx, 1)[0];
        if(removed && activeSavedId === removed.id) activeSavedId = null;
        persistSavedProjects();
        renderSavedProjects();
        showFootToast("Removed saved project.");
      });
    });
  }

  function saveCurrentProject(){
    userDirty = true;
    const g = readGlobal();
    let jobNo = g.jobNo;
    if(!jobNo){
      jobNo = `J-2026-0${savedProjects.length + 1}`;
      if($("footJobNo")) $("footJobNo").value = jobNo;
    }
    let title = g.projectTitle;
    if(!title){
      title = `${g.typeLabel} Footing Project (${jobNo})`;
      if($("footProjectTitle")) $("footProjectTitle").value = title;
    }
    const cleanRows = rows.map((r, i) => {
      const areaVal = evalAreaExpr(r.tribAreaExpr !== undefined ? r.tribAreaExpr : r.tribArea);
      return {
        id: r.id || (Date.now() + i),
        name: (r.name || `F${i + 1}`).trim(),
        gridId: (r.gridId || `A-${i + 1}`).trim(),
        tribAreaExpr: formatCleanNum(areaVal),
        tribArea: areaVal,
        dl: +r.dl || 0,
        ll: +r.ll || 0,
        sl: +r.sl || 0,
        extraP: +r.extraP || 0,
        shape: r.shape,
        sizeIn: +r.sizeIn || 12
      };
    });

    const today = new Date().toISOString().slice(0, 10);
    const nowTs = Date.now();
    const existingIdx = savedProjects.findIndex(p =>
      (p.jobNo || "").toLowerCase() === jobNo.toLowerCase() &&
      (p.projectTitle || "").toLowerCase() === title.toLowerCase()
    );
    if(existingIdx >= 0){
      savedProjects[existingIdx] = {
        ...savedProjects[existingIdx],
        jobNo,
        projectTitle: title,
        structureType: g.structureType,
        qAllow: g.qAllow,
        frostIn: g.frostIn,
        fcPsi: g.fcPsi,
        savedAt: today,
        updatedAt: nowTs,
        rows: cleanRows
      };
      activeSavedId = savedProjects[existingIdx].id;
    } else {
      const newId = `proj-${nowTs}`;
      savedProjects.unshift({
        id: newId,
        jobNo,
        projectTitle: title,
        structureType: g.structureType,
        qAllow: g.qAllow,
        frostIn: g.frostIn,
        fcPsi: g.fcPsi,
        savedAt: today,
        updatedAt: nowTs,
        rows: cleanRows
      });
      activeSavedId = newId;
    }
    persistSavedProjects();
    renderTable();
    renderSavedProjects();
    showFootToast(`Saved "${title}" to Saved Projects.`);
  }

  function fitText(ctx, text, maxWidth){
    if(ctx.measureText(text).width <= maxWidth) return text;
    let t = text;
    while(t.length > 4 && ctx.measureText(t + "...").width > maxWidth) t = t.slice(0, -1);
    return t + "...";
  }

  function buildFootReportCanvas(){
    if(!lastState) return null;
    const { g, computed, totalLL, totalSL, totalP, allPass } = lastState;
    const scale = 2;
    const W = 1140;
    const extraTop = g.projectTitle ? 22 : 0;
    const metaCount = 6;
    const metaLineH = 22;
    const rowH = 26;
    const headH = 30;
    const H = 88 + extraTop + metaCount * metaLineH + 18 + headH + computed.length * rowH + rowH + 54;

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

    const padL = 38;
    let y = 50;

    ctx.textAlign = "center";
    ctx.fillStyle = "#0f172a";
    ctx.font = `700 20px ${fontSans}`;
    ctx.fillText("Footing Size Calculation Sheet", W / 2, y);
    if(g.projectTitle){
      y += 22;
      ctx.fillStyle = "#0f5669";
      ctx.font = `600 13.5px ${fontSans}`;
      ctx.fillText(fitText(ctx, g.projectTitle, W - padL * 2), W / 2, y);
    }

    ctx.textAlign = "left";
    y += 26;

    const loadsTxt = formatAdoptedLoads(computed);
    const metaItems = [
      { lbl: "Job Number", val: g.jobNo || "—", note: "", bold: true, under: false },
      { lbl: "Structure Type", val: g.typeLabel, note: "", bold: true, under: true },
      { lbl: "Loads Adopted", val: loadsTxt, note: "", bold: false, under: false },
      { lbl: "Allowable Bearing Capacity", val: `${fComma(g.qAllow, 0)} psf`, note: `Frost Depth = ${f(g.frostIn, 0)} in`, bold: true, under: false },
      { lbl: "Concrete Strength", val: `${fComma(g.fcPsi, 0)} psi`, note: "", bold: false, under: false },
      { lbl: "Total Governing Load", val: `${fComma(totalP, 0)} lbs`, note: `${computed.length} footing${computed.length === 1 ? "" : "s"}`, bold: true, under: false }
    ];

    metaItems.forEach(item => {
      ctx.fillStyle = "#0f172a";
      ctx.font = `${item.bold ? 700 : 400} 12.5px ${fontSans}`;
      ctx.fillText(item.lbl, padL, y);
      ctx.fillText("=", padL + 230, y);
      ctx.fillText(item.val, padL + 252, y);
      if(item.under){
        const vw = ctx.measureText(item.val).width;
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL + 252, y + 2.5);
        ctx.lineTo(padL + 252 + vw, y + 2.5);
        ctx.stroke();
      }
      if(item.note){
        ctx.fillStyle = "#334155";
        ctx.font = `600 12px ${fontSans}`;
        ctx.fillText(item.note, padL + 580, y);
      }
      y += metaLineH;
    });

    y += 10;
    const cw = [64, 62, 92, 102, 102, 102, 76, 90, 152, 148, 74];
    const headers = [
      "Ftg", "Grid", "Area (sq ft)", "DL + LL (lbs)", "DL + SL (lbs)",
      "Pgov (lbs)", "Shape", "Areq (sq ft)", "Rec. Size", "Prov. Size", "Status"
    ];

    let cx = padL;
    headers.forEach((h, i) => {
      ctx.fillStyle = "#0f4452";
      ctx.fillRect(cx, y, cw[i], headH);
      ctx.strokeStyle = "#0f5669";
      ctx.lineWidth = 1;
      ctx.strokeRect(cx, y, cw[i], headH);
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 11px ${fontSans}`;
      ctx.fillText(h, cx + 6, y + 19);
      cx += cw[i];
    });
    y += headH;

    computed.forEach(c => {
      const cells = [
        c.name,
        c.gridId,
        `${formatCleanNum(c.tribArea)} sq ft`,
        fComma(c.loadLL, 0),
        fComma(c.loadSL, 0),
        fComma(c.P, 0),
        c.shapeLabel,
        `${f(c.reqAreaFt2, 2)} sq ft`,
        c.recLabel,
        c.provLabel,
        c.pass ? "OK" : "FAIL"
      ];
      cx = padL;
      cells.forEach((txt, i) => {
        ctx.strokeStyle = "#cbd5e1";
        ctx.strokeRect(cx, y, cw[i], rowH);
        if(i === 10){
          ctx.fillStyle = c.pass ? "#15803d" : "#b91c1c";
          ctx.font = `700 11.5px ${fontSans}`;
        } else {
          ctx.fillStyle = "#0f172a";
          ctx.font = `${(i === 0 || i === 5 || i === 9) ? 700 : 400} 11px ${fontSans}`;
        }
        ctx.fillText(fitText(ctx, txt, cw[i] - 10), cx + 6, y + 17);
        cx += cw[i];
      });
      y += rowH;
    });

    const totCells = [
      `Total (${computed.length})`, "", "", fComma(totalLL, 0), fComma(totalSL, 0),
      fComma(totalP, 0), "", "", `Bearing: ${fComma(g.qAllow, 0)} psf`, "", allPass ? "ALL OK" : "CHECK"
    ];
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(padL, y, W - padL * 2, rowH);
    ctx.strokeStyle = "#64748b";
    ctx.strokeRect(padL, y, W - padL * 2, rowH);
    cx = padL;
    totCells.forEach((txt, i) => {
      if(txt){
        ctx.fillStyle = i === 10 ? (allPass ? "#15803d" : "#b91c1c") : "#0f172a";
        ctx.font = `700 11px ${fontSans}`;
        ctx.fillText(fitText(ctx, txt, cw[i] - 6), cx + 6, y + 17);
      }
      cx += cw[i];
    });

    ctx.fillStyle = "#64748b";
    ctx.font = `400 11px ${fontSans}`;
    ctx.fillText(`Generated by Structural Tools  |  Date: ${new Date().toISOString().slice(0,10)}`, padL, H - 24);

    return canvas;
  }

  function downloadFootReport(){
    const canvas = buildFootReportCanvas();
    if(!canvas){ showFootToast("No footing rows available."); return; }
    canvas.toBlob(blob => {
      if(!blob){ showFootToast("Could not create PNG image."); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Footing_Calculation_Table.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(()=>URL.revokeObjectURL(url), 1000);
      showFootToast("Report image saved (Footing_Calculation_Table.png).");
    }, "image/png");
  }

  function copyFootReportImage(){
    const canvas = buildFootReportCanvas();
    if(!canvas){ showFootToast("No footing rows available."); return; }
    if(!navigator.clipboard || typeof ClipboardItem === "undefined"){
      showFootToast("Clipboard image copy not supported; use Save Report Image (PNG).");
      return;
    }
    canvas.toBlob(async blob => {
      if(!blob){ showFootToast("Could not create PNG image."); return; }
      try{
        await navigator.clipboard.write([new ClipboardItem({"image/png": blob})]);
        showFootToast("Footing calculation table image copied.");
      }catch{
        showFootToast("Image copy blocked; use Save Report Image (PNG).");
      }
    }, "image/png");
  }

  function copyFootText(){
    if(!lastState) return;
    const { g, computed, totalLL, totalSL, totalP } = lastState;
    const rowLines = computed.map(c =>
      `Footing=${c.name}, Grid=${c.gridId}, Tributary Area=${formatCleanNum(c.tribArea)} sq ft, Dead+Live=${fComma(c.loadLL,0)} lbs, Dead+Snow=${fComma(c.loadSL,0)} lbs, Total Governing=${fComma(c.P,0)} lbs, Shape=${c.shapeLabel}, Required Area=${f(c.reqAreaFt2,2)} sq ft, Recommended=${c.recLabel}, Provided=${c.provLabel} -> ${c.pass?"OK":"FAIL"}`
    );
    const lines = [
      "Structural Tools — Footing Size Calculation Sheet",
      `Job Number: ${g.jobNo || "—"}`,
      ...(g.projectTitle ? [`Project Name: ${g.projectTitle}`] : []),
      `Structure Type: ${g.typeLabel}`,
      `Loads Adopted: ${formatAdoptedLoads(computed)}`,
      `Allowable Bearing=${fComma(g.qAllow,0)} psf, Frost Depth=${f(g.frostIn,0)} in, Concrete Strength=${fComma(g.fcPsi,0)} psi`,
      ...rowLines,
      `Totals: Dead+Live=${fComma(totalLL,0)} lbs, Dead+Snow=${fComma(totalSL,0)} lbs, Total Governing=${fComma(totalP,0)} lbs`
    ].join("\n");
    try{
      navigator.clipboard.writeText(lines).then(
        () => showFootToast("Calculation table text copied."),
        () => showFootToast("Copy blocked. Select the report and copy manually.")
      );
    }catch{
      showFootToast("Copy blocked. Select the report and copy manually.");
    }
  }

  function initFooting(){
    if(!$("page-footing")) return;

    const initialType = $("footStructureType")?.value || "roof";
    rows = makeDemoRows(initialType);
    savedProjects = loadLocalSavedProjects();
    if(activeSavedId){
      const activeProj = savedProjects.find(p => p.id === activeSavedId);
      if(activeProj) applyProjectToEditor(activeProj);
      else activeSavedId = null;
    }

    ["footJobNo", "footProjectTitle", "footQAllow", "footFrostDepth", "footFckPsi"].forEach(id => {
      const el = $(id);
      if(el){
        el.addEventListener("input", () => { userDirty = true; syncComputedCells(); });
        el.addEventListener("change", () => { userDirty = true; syncComputedCells(); });
      }
    });

    if($("footStructureType")){
      $("footStructureType").addEventListener("change", e => {
        userDirty = true;
        const key = e.target.value;
        const d = TYPE_DEFAULTS[key] || TYPE_DEFAULTS.roof;
        rows.forEach(r => {
          r.dl = d.dl;
          r.ll = d.ll;
          r.sl = d.sl;
        });
        renderTable();
        showFootToast(`Applied ${d.label} default loads (Dead Load = ${d.dl} psf, Live Load = ${d.ll} psf, editable in table).`);
      });
    }

    $("footAddRowBtn").addEventListener("click", () => {
      userDirty = true;
      const nextIdx = rows.length + 1;
      const g = readGlobal();
      const d = TYPE_DEFAULTS[g.structureType] || TYPE_DEFAULTS.roof;
      rows.push({
        id: Date.now(),
        name: `F${nextIdx}`,
        gridId: `A-${nextIdx}`,
        tribAreaExpr: String(d.area),
        tribArea: d.area,
        dl: d.dl,
        ll: d.ll,
        sl: d.sl,
        extraP: 0,
        shape: d.shape,
        sizeIn: d.size
      });
      renderTable();
      showFootToast(`Added footing row F${nextIdx} (Grid A-${nextIdx}).`);
    });

    $("footApplyAllRecBtn").addEventListener("click", () => {
      userDirty = true;
      const g = readGlobal();
      rows = rows.map(r => {
        const c = calcRow(r, g);
        return { ...r, sizeIn: c.recSizeIn };
      });
      renderTable();
      showFootToast("Applied recommended footing sizes to all rows.");
    });

    $("footSaveProjectBtn").addEventListener("click", saveCurrentProject);

    $("footResetDemoBtn").addEventListener("click", () => {
      userDirty = true;
      activeSavedId = null;
      if($("footJobNo")) $("footJobNo").value = "J-2026-01";
      if($("footProjectTitle")) $("footProjectTitle").value = "";
      if($("footStructureType")) $("footStructureType").value = "roof";
      if($("footQAllow")) $("footQAllow").value = 1500;
      if($("footFrostDepth")) $("footFrostDepth").value = 36;
      if($("footFckPsi")) $("footFckPsi").value = 3000;
      rows = makeDemoRows("roof");
      persistSavedProjects();
      renderTable();
      renderSavedProjects();
      showFootToast("Reset to default Roof footing calculation rows.");
    });

    $("footSaveReportImg").addEventListener("click", downloadFootReport);
    $("footCopyReportImg").addEventListener("click", copyFootReportImage);
    $("footCopyText").addEventListener("click", copyFootText);

    renderTable();
    renderSavedProjects();
    hydrateFromDurableStores();
  }

  /* ---------- Saving and loading a building (js/buildings.js) ---------- */
  const FOOT_FIELDS = ["footJobNo", "footProjectTitle", "footStructureType", "footQAllow", "footFrostDepth", "footFckPsi"];

  function packState(fields, list){
    return { fields, rows: list.map(({ id, ...row }) => row) };
  }

  function getState(){
    const fields = {};
    FOOT_FIELDS.forEach(id => { fields[id] = $(id).value; });
    return packState(fields, rows);
  }

  function setState(st){
    if(!st || typeof st !== "object") return;
    userDirty = true;
    activeSavedId = null;
    applyProjectToEditor({ rows: normalizeProject({ rows: st.rows }).rows });
    FOOT_FIELDS.forEach(id => {
      const v = st.fields?.[id];
      if(v !== undefined && v !== null) $(id).value = String(v);
    });
    renderTable();
    renderSavedProjects();
  }

  function exampleState(){
    return packState({
      footJobNo: "J-2026-01", footProjectTitle: "", footStructureType: "roof",
      footQAllow: "1500", footFrostDepth: "36", footFckPsi: "3000"
    }, makeDemoRows("roof"));
  }

  window.FootingCalc = { getState, setState, exampleState, resetState: () => setState(exampleState()) };

  initFooting();
})();
