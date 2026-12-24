/* Preliminary beam size: dimensional limits and hoop spacing limits of NBC 105:2020 */
(function(){
  const $ = id => document.getElementById(id);
  const f = (x, n = 1) => Number(x).toFixed(n);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const IN = 25.4;
  const MIN_RATIO = 0.3;
  const MIN_WIDTH = 200;
  const EPS = 1e-9;

  const EXAMPLE = {
    beamProjectTitle: "", beamUnit: "in", beamWidth: "9", beamDepth: "14",
    beamSpanFt: "11", beamSpanIn: "9", beamSpanMm: "3581.4", beamSupport: "14",
    beamCover: "25", beamBar: "16", beamHoop: "8"
  };
  const FIELDS = Object.keys(EXAMPLE);

  let last = null;

  function readBeam(){
    const unit = $("beamUnit").value;
    const mm = id => +$(id).value * (unit === "in" ? IN : 1);
    return {
      projectTitle: $("beamProjectTitle").value.trim(),
      unit,
      b: mm("beamWidth"),
      D: mm("beamDepth"),
      L: unit === "in" ? (+$("beamSpanFt").value * 12 + +$("beamSpanIn").value) * IN : +$("beamSpanMm").value,
      support: mm("beamSupport"),   // 0 when left blank
      cover: +$("beamCover").value,
      bar: +$("beamBar").value,
      hoop: +$("beamHoop").value
    };
  }

  function computeBeam(p){
    const ratio = p.b / p.D;
    const maxDepth = p.L / 4;
    const ratioPass = ratio > MIN_RATIO + EPS;
    const widthPass = p.b >= MIN_WIDTH - EPS;
    const depthPass = p.D <= maxDepth + EPS;
    const supportGiven = p.support > 0;
    const supportPass = !supportGiven || p.b <= p.support + EPS;
    const d = p.D - p.cover - p.hoop - p.bar / 2;
    return {
      ratio, maxDepth, ratioPass, widthPass, depthPass, supportGiven, supportPass,
      effSpan: p.L + p.b,
      pass: ratioPass && widthPass && depthPass && supportPass,
      d, endZone: 2 * d, endSpacing: Math.min(d / 4, 8 * p.bar, 100), midSpacing: d / 2
    };
  }

  const num = x => String(+Number(x).toFixed(2));
  const word = ok => ok ? "OK" : "FAIL";
  const mmText = x => `${f(x)} mm`;

  function sizeText(p){
    return p.unit === "in" ? `${num(p.b / IN)}" × ${num(p.D / IN)}"` : `${num(p.b)} × ${num(p.D)} mm`;
  }

  function spanText(p){
    if(p.unit !== "in") return mmText(p.L);
    const inches = +(p.L / IN).toFixed(2);
    const ft = Math.floor(inches / 12);
    return `${ft}' ${num(inches - ft * 12)}" (${mmText(p.L)})`;
  }

  const lengthText = (p, x) => p.unit === "in" ? `${num(x / IN)}" (${mmText(x)})` : mmText(x);

  function fixes(r){
    return [
      !r.ratioPass && "make the beam wider or shallower",
      !r.widthPass && "use a width of at least 200 mm",
      !r.depthPass && "reduce the depth to a quarter of the clear span",
      !r.supportPass && "keep the beam no wider than its support"
    ].filter(Boolean);
  }

  function reportRows(p, r){
    const status = ok => ok ? "ok" : "fail";
    return [
      {lbl:"Beam width (b)", eq:"=", val:lengthText(p, p.b), note:""},
      {lbl:"Beam depth (D)", eq:"=", val:lengthText(p, p.D), note:""},
      {lbl:"Clear span (L)", eq:"=", val:spanText(p), note:""},
      {lbl:"Effective span", eq:"=", val:mmText(r.effSpan), note:"L + b/2 + b/2"},
      {lbl:"Width-to-depth ratio (b / D)", eq:"=", val:`${f(r.ratio, 3)} > 0.3 (${word(r.ratioPass)})`, note:"Cl. 4.1.1 (a)", bold:true, status:status(r.ratioPass), spacer:true},
      {lbl:"Minimum width of beam", eq:"=", val:`${f(p.b)} ≥ 200 mm (${word(r.widthPass)})`, note:"Cl. 4.1.1 (b)", bold:true, status:status(r.widthPass)},
      {lbl:"Depth within 1/4 of clear span", eq:"=", val:`${f(p.D)} ≤ ${f(r.maxDepth)} mm (${word(r.depthPass)})`, note:"Cl. 4.1.1 (c)", bold:true, status:status(r.depthPass)},
      r.supportGiven
        ? {lbl:"Width within supporting member", eq:"=", val:`${f(p.b)} ≤ ${f(p.support)} mm (${word(r.supportPass)})`, note:"Cl. 4.1.1 (d)", bold:true, status:status(r.supportPass)}
        : {lbl:"Width within supporting member", eq:"=", val:"Not checked", note:"Cl. 4.1.1 (d)"},
      {lbl:"Effective depth (d)", eq:"=", val:mmText(r.d), note:`Cover ${num(p.cover)}, hoop Ø${num(p.hoop)}, bar Ø${num(p.bar)}`, spacer:true},
      {lbl:"End zone from column face (2d)", eq:"=", val:mmText(r.endZone), note:"Figure 4-3"},
      {lbl:"Hoop spacing in end zones", eq:"≤", val:mmText(r.endSpacing), note:"min(d/4, 8db, 100 mm)"},
      {lbl:"Hoop spacing elsewhere", eq:"≤", val:mmText(r.midSpacing), note:"d/2"},
      {lbl:"First hoop from column face", eq:"≤", val:"50 mm", note:"Figure 4-3"},
      {lbl:"Bars for full length", eq:"≥", val:"2 top and 2 bottom", note:"Figure 4-3"},
      {lbl:r.pass ? "Provide beam size" : "Beam size to revise", eq:"=", val:sizeText(p), note:r.pass ? "Dimensional limits OK" : "Dimensional limits not met", bold:true, status:status(r.pass), spacer:true}
    ];
  }

  function sheetRows(p, r){
    return [
      ["g", "Dimensional limits, NBC 105:2020 Clause 4.1.1"],
      ["b/D", "Width-to-depth ratio", `${f(p.b)} / ${f(p.D)} > 0.3`, `${f(r.ratio, 3)} (${word(r.ratioPass)})`, "Cl. 4.1.1 (a)"],
      ["b", "Beam width", "≥ 200 mm", `${mmText(p.b)} (${word(r.widthPass)})`, "Cl. 4.1.1 (b)"],
      ["D", "Beam depth", `≤ L / 4 = ${f(p.L)} / 4 = ${mmText(r.maxDepth)}`, `${mmText(p.D)} (${word(r.depthPass)})`, "Cl. 4.1.1 (c)"],
      ["b", "Beam width against its support", r.supportGiven ? `≤ ${mmText(p.support)}` : "No support width entered", r.supportGiven ? `${mmText(p.b)} (${word(r.supportPass)})` : "Not checked", "Cl. 4.1.1 (d)"],
      ["g", "Span"],
      ["L", "Clear span", "Between faces of supports", mmText(p.L), "Input"],
      ["Leff", "Effective span", `L + b/2 + b/2 = ${f(p.L)} + ${f(p.b)}`, mmText(r.effSpan), "Beam design sheet"],
      ["g", "Hoop limits, NBC 105:2020 Figure 4-3"],
      ["d", "Effective depth", `D − cover − hoop − db/2 = ${f(p.D)} − ${num(p.cover)} − ${num(p.hoop)} − ${num(p.bar / 2)}`, mmText(r.d), "Geometry"],
      ["2d", "End zone from column face", `2 × ${f(r.d)}`, mmText(r.endZone), "Figure 4-3"],
      ["s", "Largest hoop spacing in end zones", `min(d/4, 8db, 100) = min(${f(r.d / 4)}, ${num(8 * p.bar)}, 100)`, mmText(r.endSpacing), "Figure 4-3"],
      ["s", "Largest hoop spacing elsewhere", `d/2 = ${f(r.d)} / 2`, mmText(r.midSpacing), "Figure 4-3"]
    ];
  }

  function inputProblem(p){
    if(!(p.b > 0) || !(p.D > 0)) return "Enter a beam width and depth greater than zero.";
    if(!(p.L > 0)) return "Enter a clear span greater than zero.";
    if(p.support < 0) return "Enter a positive support width, or leave it blank.";
    if(!(p.cover > 0) || !(p.bar > 0) || !(p.hoop > 0)) return "Enter a cover, bar diameter and hoop diameter greater than zero.";
    if(!(p.D - p.cover - p.hoop - p.bar / 2 > 0)) return "Enter a beam depth larger than the cover and bars.";
    return "";
  }

  function check(id, ok, text, sub){
    const el = $(id);
    el.textContent = text;
    el.className = `mc-val ${ok === null ? "" : ok ? "ok" : "fail"}`;
    $(`${id}Sub`).textContent = sub;
  }

  function showUnits(){
    const inches = $("beamUnit").value === "in";
    const u = inches ? "in" : "mm";
    $("beamWidthLbl").textContent = `Beam width b (${u})`;
    $("beamDepthLbl").textContent = `Beam depth D (${u})`;
    $("beamSupportLbl").textContent = `Width of supporting member (${u})`;
    $("beamSpanInRow").hidden = !inches;
    $("beamSpanMmField").hidden = inches;
  }

  function updateBeam(){
    showUnits();
    const p = readBeam();
    const problem = inputProblem(p);
    $("beamWarn").textContent = problem;
    if(problem){
      last = null;
      $("beamStatus").textContent = "–";
      $("beamStatus").className = "v s";
      $("beamStatusSub").textContent = problem;
      return;
    }
    const r = computeBeam(p);
    last = { p, r };

    $("beamSizeShow").textContent = sizeText(p);
    $("beamSizeSub").textContent = `${p.unit === "in" ? `${f(p.b)} × ${f(p.D)} mm, ` : ""}clear span ${spanText(p)}`;
    $("beamStatus").textContent = r.pass ? "OK" : "REVISE";
    $("beamStatus").className = `v ${r.pass ? "ok" : "fail"}`;
    const todo = fixes(r).join("; ");
    $("beamStatusSub").textContent = !r.pass
      ? todo[0].toUpperCase() + todo.slice(1)
      : r.supportGiven ? "Meets Clause 4.1.1 (a) to (d)" : "Meets Clause 4.1.1 (a) to (c). Support width not checked";

    check("beamChkRatio", r.ratioPass, `${f(r.ratio, 3)} (${word(r.ratioPass)})`, "Requires more than 0.3, Cl. 4.1.1 (a)");
    check("beamChkWidth", r.widthPass, `${mmText(p.b)} (${word(r.widthPass)})`, "Requires at least 200 mm, Cl. 4.1.1 (b)");
    check("beamChkDepth", r.depthPass, `${mmText(p.D)} (${word(r.depthPass)})`, `Requires at most ${mmText(r.maxDepth)}, Cl. 4.1.1 (c)`);
    check("beamChkSupport", r.supportGiven ? r.supportPass : null,
      r.supportGiven ? `${mmText(p.b)} (${word(r.supportPass)})` : "Not checked",
      r.supportGiven ? `Requires at most ${mmText(p.support)}, Cl. 4.1.1 (d)` : "Enter the support width to check Cl. 4.1.1 (d)");

    $("beamEffSpan").textContent = mmText(r.effSpan);
    $("beamEffDepth").textContent = mmText(r.d);
    $("beamEndZone").textContent = mmText(r.endZone);
    $("beamEndSpacing").textContent = `≤ ${mmText(r.endSpacing)}`;
    $("beamEndSpacingSub").textContent = `Smallest of d/4 = ${f(r.d / 4)}, 8db = ${num(8 * p.bar)} and 100 mm`;
    $("beamMidSpacing").textContent = `≤ ${mmText(r.midSpacing)}`;

    $("beamRepProject").textContent = p.projectTitle;
    $("beamRepProject").hidden = !p.projectTitle;
    $("beamRepRows").innerHTML = reportRows(p, r).map(row => {
      const cls = ["doc-row", row.bold ? "bold" : "", row.spacer ? "spacer" : ""].filter(Boolean).join(" ");
      return `<div class="${cls}"><span class="doc-lbl">${esc(row.lbl)}</span><span class="doc-eq">${esc(row.eq)}</span><span class="doc-val ${row.status || ""}">${esc(row.val)}</span><span class="doc-note">${esc(row.note)}</span></div>`;
    }).join("");
    $("beamSheet").innerHTML = sheetRows(p, r).map(x => x[0] === "g"
      ? `<tr class="grp"><td colspan="4">${esc(x[1])}</td></tr>`
      : `<tr><td><span class="sym" style="color:var(--accent);margin-right:6px">${esc(x[0])}</span>${esc(x[1])}</td><td class="ex">${esc(x[2])}</td><td class="val">${esc(x[3])}</td><td class="cl">${esc(x[4])}</td></tr>`
    ).join("");
  }

  /* ---------- Report ---------- */
  function toast(msg){
    $("beamToast").textContent = msg;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { $("beamToast").textContent = ""; }, 3000);
  }

  function fitText(ctx, text, maxWidth){
    if(ctx.measureText(text).width <= maxWidth) return text;
    let t = text;
    while(t.length > 4 && ctx.measureText(`${t}...`).width > maxWidth) t = t.slice(0, -1);
    return `${t}...`;
  }

  function reportCanvas(){
    const { p, r } = last;
    const rows = reportRows(p, r);
    const scale = 2, W = 940, lineH = 24, pad = 44;
    const colEq = 360, colVal = 382, colNote = 650;
    const H = 150 + (p.projectTitle ? 20 : 0) + rows.length * lineH + rows.filter(x => x.spacer).length * 6;
    const font = 'Arial, Helvetica, "Segoe UI", sans-serif';
    const canvas = document.createElement("canvas");
    canvas.width = W * scale;
    canvas.height = H * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#0f5669";
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, W - 40, H - 40);

    let y = 52;
    const put = (text, x, style, color, width) => {
      ctx.font = `${style} ${font}`;
      ctx.fillStyle = color;
      ctx.fillText(fitText(ctx, text, width), x, y);
    };
    ctx.textAlign = "center";
    put("Preliminary Design of Beam", W / 2, "700 20px", "#0f172a", W - pad * 2);
    y += 24;
    put("NBC 105:2020", W / 2, "700 16px", "#0f172a", W - pad * 2);
    if(p.projectTitle){
      y += 20;
      put(p.projectTitle, W / 2, "600 13.5px", "#0f5669", W - pad * 2);
    }
    ctx.textAlign = "left";
    y += 26;
    rows.forEach(row => {
      if(row.spacer) y += 6;
      const weight = row.bold ? 700 : 400;
      put(row.lbl, pad, `${weight} 13.5px`, "#111827", colEq - pad - 8);
      put(row.eq, colEq, "500 13.5px", "#111827", 20);
      put(row.val, colVal, `${row.bold ? 700 : 500} 13px`, row.status === "ok" ? "#15803d" : row.status === "fail" ? "#b91c1c" : "#0f172a", colNote - colVal - 10);
      put(row.note, colNote, "600 12.5px", "#111827", W - pad - colNote);
      y += lineH;
    });
    y = H - 28;
    put(`Generated by Structural Tools  |  Date: ${new Date().toISOString().slice(0, 10)}`, pad, "400 11px", "#64748b", W - pad * 2);
    return canvas;
  }

  // Runs an export only while the inputs give a result
  const whenValid = run => () => {
    if(last) run();
    else toast("Correct the beam inputs first.");
  };

  function saveImage(){
    reportCanvas().toBlob(blob => {
      if(!blob) return toast("Could not create PNG image.");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "Beam_Design_Report.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast("Report image saved (Beam_Design_Report.png).");
    }, "image/png");
  }

  function copyImage(){
    if(!navigator.clipboard || typeof ClipboardItem === "undefined"){
      return toast("Image copy is not supported here; use Save Report Image (PNG).");
    }
    reportCanvas().toBlob(async blob => {
      try{
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast("Beam report image copied to clipboard.");
      }catch{
        toast("Image copy blocked; use Save Report Image (PNG).");
      }
    }, "image/png");
  }

  async function copyText(){
    const { p, r } = last;
    const lines = [
      "Preliminary Design of Beam (NBC 105:2020)",
      ...(p.projectTitle ? [p.projectTitle] : []),
      ...reportRows(p, r).map(x => `${x.lbl} ${x.eq} ${x.val}${x.note ? ` [${x.note}]` : ""}`)
    ];
    try{
      await navigator.clipboard.writeText(lines.join("\n"));
      toast("Summary text copied.");
    }catch{
      toast("Copy blocked. Select the report and copy manually.");
    }
  }

  /* ---------- Units and state ---------- */
  function convertUnits(){
    const toIn = $("beamUnit").value === "in";
    ["beamWidth", "beamDepth", "beamSupport"].forEach(id => {
      const v = $(id).value;
      if(v !== "") $(id).value = toIn ? num(v / IN) : String(+(v * IN).toFixed(1));
    });
    if(toIn){
      const inches = +($("beamSpanMm").value / IN).toFixed(2);
      const ft = Math.floor(inches / 12);
      $("beamSpanFt").value = String(ft);
      $("beamSpanIn").value = num(inches - ft * 12);
    } else {
      $("beamSpanMm").value = String(+((+$("beamSpanFt").value * 12 + +$("beamSpanIn").value) * IN).toFixed(1));
    }
    updateBeam();
  }

  const getState = () => Object.fromEntries(FIELDS.map(id => [id, $(id).value]));

  function setState(st){
    if(!st || typeof st !== "object") return;
    FIELDS.forEach(id => {
      if(st[id] !== undefined && st[id] !== null) $(id).value = String(st[id]);
    });
    updateBeam();
  }

  const resetState = () => setState(EXAMPLE);

  window.BeamCalc = { getState, setState, resetState };

  FIELDS.filter(id => id !== "beamUnit").forEach(id => $(id).addEventListener("input", updateBeam));
  $("beamUnit").addEventListener("change", convertUnits);
  $("beamSaveReportImg").addEventListener("click", whenValid(saveImage));
  $("beamCopyReportImg").addEventListener("click", whenValid(copyImage));
  $("beamCopyText").addEventListener("click", whenValid(copyText));
  updateBeam();
})();
