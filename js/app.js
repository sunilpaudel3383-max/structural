const SOIL = {
  A:{Tc:0.5,alpha:2.5, K:1.8,clause:"4.1.3.1"},
  B:{Tc:0.7,alpha:2.5, K:1.8,clause:"4.1.3.2"},
  C:{Tc:1.0,alpha:2.5, K:1.8,clause:"4.1.3.3"},
  D:{Tc:2.0,alpha:2.25,K:0.8,clause:"4.1.3.4"}
};
const OCC = [
  ["Class I: ordinary structures (I = 1.0)",1.0,[
    "Residence / apartment","Office","Bank or financial institution","Commercial building","Hospitality building","Factory building (occupancy under 500 persons)"]],
  ["Class II (I = 1.25)",1.25,[
    "School","College","Cinema","Assembly building / shopping mall","Convention hall","Temple","Monumental structure","Police station",
    "Emergency vehicle shelter / garage","Stadium","Airport terminal","Food storage structure","Emergency relief store","Water works / water tower",
    "Radio and television facility","Telephone exchange / transmission facility",
    "Offices and quarters for rescue and relief personnel","Any building for more than 500 persons"]],
  ["Class III (I = 1.5)",1.5,[
    "Hospital","Fire station","Police headquarters","Air traffic control","Power station (incl. standby generation for essential facilities)",
    "Gas or petroleum distribution facility","Structure containing dangerous substances"]]
];
const SYS = [
  ["Moment resisting frame systems",[
    ["Steel moment resisting frame",4,1.5,1.25,"0.085"],
    ["Reinforced concrete moment resisting frame",4,1.5,1.25,"0.075"],
    ["Steel + RC composite moment resisting frame",4,1.5,1.25,"0.075"]]],
  ["Braced frame systems",[
    ["Steel eccentrically braced frame",4,1.5,1.25,"0.075b"],
    ["Steel + RC composite eccentrically braced frame",4,1.5,1.25,"0.075b"],
    ["Steel concentric braced frame",3,1.3,1.15,"0.05"],
    ["Steel + RC composite concentric braced frame",3,1.3,1.15,"0.05"],
    ["Steel buckling restraint braces",4,1.5,1.25,"0.05"]]],
  ["Structural wall systems",[
    ["RC shear wall",3,1.3,1.15,"0.05"],
    ["Steel + RC composite shear wall",3,1.3,1.15,"0.05"],
    ["Reinforced masonry shear wall",2.5,1.2,1.1,"0.05"],
    ["Confined masonry wall",2.5,1.2,1.1,"0.05"],
    ["Unreinforced masonry with horizontal bands and vertical bars at critical locations",2,1.2,1.1,"0.05"]]],
  ["Dual systems",[
    ["Dual: steel eccentrically braced frame",4,1.5,1.25,"0.075b"],
    ["Dual: steel + RC composite eccentrically braced frame",4,1.5,1.25,"0.075b"],
    ["Dual: steel concentric braced frame",3.5,1.4,1.2,"0.05"],
    ["Dual: steel + RC composite concentric braced frame",3.5,1.4,1.2,"0.05"],
    ["Dual: steel buckling restraint braces",4,1.5,1.25,"0.05"],
    ["Dual: RC shear wall",3.5,1.4,1.2,"0.05"],
    ["Dual: steel + RC composite shear wall",3.5,1.4,1.2,"0.05"],
    ["Dual: reinforced masonry shear wall",2.5,1.2,1.1,"0.05"]]]
];
const SYSFLAT = SYS.flatMap(g=>g[1]);

/* ---------- calculation (mirrors the spreadsheet formulas) ---------- */
function chT(T, soil){               // Equivalent Static Method, Ta = 0 (Cl. 4.1.2, Table 4-1)
  const {Tc,alpha,K}=SOIL[soil];
  if(T<=Tc) return alpha;
  const r=(Tc/T)**2;
  return alpha*(K+(1-K)*r)*r;
}
function heightExp(T){               // Cl. 6.3
  if(T<=0.5) return 1;
  if(T>=2.5) return 2;
  return 1+((2-1)/(2.5-0.5))*(T-0.5);
}
function compute(p){
  const s=SOIL[p.soil];
  const Tapprox=1.25*p.kt*Math.pow(p.H,0.75);
  const useRay = p.Tray>0 && p.Tray<Tapprox;
  const T = useRay ? p.Tray : Tapprox;
  const Ch=chT(T,p.soil);
  const C=Ch*p.Z*p.I;
  const Cs=0.2*C;
  const CdU=C/(p.Ru*p.Ou);
  const CdS=Cs/p.Os;
  return {Tapprox,T,useRay,Ch,C,Cs,CdU,CdS,k:heightExp(T),
    driftU:0.025/p.Ru, driftS:0.006,
    dispU:0.025*1000*p.H/p.Ru, dispS:0.006*1000*p.H/1, Tc:s.Tc,alpha:s.alpha,K:s.K};
}

/* ---------- UI ---------- */
const $=id=>document.getElementById(id);
const f=(x,n=4)=>Number(x).toFixed(n);
const dName=d=>d.replace("_E"," East").replace("_W"," West");
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function setupMenu(){
  const btn=$("seismicMenuBtn"), panel=$("seismicDropdown"), wrap=$("seismicMenu");
  if(!btn||!panel) return;
  const setOpen=open=>{
    btn.setAttribute("aria-expanded", String(open));
    panel.hidden=!open;
  };
  btn.addEventListener("click",e=>{
    e.stopPropagation();
    setOpen(panel.hidden);
  });
  panel.querySelectorAll("a").forEach(a=>{
    a.addEventListener("click",()=>setOpen(false));
  });
  document.addEventListener("click",e=>{
    if(!wrap.contains(e.target)) setOpen(false);
  });
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape") setOpen(false);
  });
}

function init(){
  setupMenu();
  const districts=[...new Set(MUNIS.map(m=>m[0]))];
  $("district").innerHTML=districts.map(d=>`<option value="${d}">${dName(d)}</option>`).join("");
  $("district").value="Kathmandu";
  fillMunis();
  $("occ").innerHTML=OCC.map((g,gi)=>`<optgroup label="${g[0]}">`+g[2].map((n,i)=>`<option value="${gi}:${i}">${n}</option>`).join("")+`</optgroup>`).join("");
  $("sys").innerHTML=SYS.map(g=>`<optgroup label="${g[0]}">`+g[1].map(s=>`<option value="${SYSFLAT.indexOf(s)}">${s[0]}</option>`).join("")+`</optgroup>`).join("");
  $("sys").value=String(SYSFLAT.findIndex(s=>s[0]==="Reinforced concrete moment resisting frame"));
  $("kt").value=SYSFLAT[+$("sys").value][4];
  for(const id of ["projectTitle","muni","occ","shelter","soil","H","Wt","Tray","kt","zManualOn","zManual"]){
    $(id).addEventListener("input",update);
    $(id).addEventListener("change",update);
  }
  $("district").addEventListener("change",()=>{fillMunis();update();});
  $("sys").addEventListener("change",()=>{$("kt").value=SYSFLAT[+$("sys").value][4];update();});
  $("zManualOn").addEventListener("change",()=>{$("zManualField").hidden=!$("zManualOn").checked;update();});
  $("copy").addEventListener("click",copySummary);
  $("saveReportImg").addEventListener("click",downloadReportImage);
  $("copyReportImg").addEventListener("click",copyReportImage);
  $("navSaveReport").addEventListener("click",()=>{
    const el=$("report-summary");
    if(el) el.scrollIntoView({behavior:"smooth",block:"start"});
    downloadReportImage();
  });
  update();
}
function fillMunis(){
  const d=$("district").value;
  const list=MUNIS.map((m,i)=>[m,i]).filter(([m])=>m[0]===d);
  $("muni").innerHTML=list.map(([m,i])=>`<option value="${i}">${m[1]}  (Z = ${m[2]})</option>`).join("");
  const pref=list.find(([m])=>/^(Kathmandu) /.test(m[1])&&d==="Kathmandu");
  if(pref) $("muni").value=pref[1];
}
function readParams(){
  const [gi]=$("occ").value.split(":").map(Number);
  let I=OCC[gi][1];
  const shelterOn=$("shelter").checked;
  if(shelterOn && gi===1) I=1.5;
  const s=SYSFLAT[+$("sys").value];
  const man=$("zManualOn").checked;
  const Z = man ? +$("zManual").value : MUNIS[+$("muni").value][2];
  const projectTitle = ($("projectTitle")?.value || "").trim();
  return {Z,I,soil:$("soil").value,H:+$("H").value,kt:parseFloat($("kt").value),
    Ru:s[1],Ou:s[2],Os:s[3],sysName:s[0],Tray:+$("Tray").value,W:+$("Wt").value,
    place: man?"Manual entry":`${MUNIS[+$("muni").value][1]}, ${dName(MUNIS[+$("muni").value][0])}`,
    occName:$("occ").selectedOptions[0].textContent, gi, shelterOn, projectTitle};
}
let last=null;
function showToast(msg){
  $("toast").textContent=msg;
  clearTimeout(showToast._t);
  showToast._t=setTimeout(()=>{$("toast").textContent="";},3000);
}
function update(){
  const p=readParams();
  $("zShow").textContent=isFinite(p.Z)?f(p.Z,2):"–";
  $("occHint").textContent = p.gi===1 && !p.shelterOn ? "Tick the shelter box if this facility will serve as a disaster shelter." : "";
  $("shelter").disabled = p.gi!==1;
  if(p.gi!==1) $("shelter").checked=false;
  const d=$("district").value;
  $("soilNote").textContent = (["Kathmandu","Lalitpur","Bhaktapur"].includes(d))
    ? "Cl. 4.1.3.3: in the wards listed in Table 4-3 of the code, sites in Kathmandu Valley are Soil Type D unless test results to 30 m depth show otherwise." : "";
  const bad = !(p.H>0) || !(p.Z>0);
  if(bad){ $("warn").textContent="Enter a height and a zone factor above zero."; return; }
  const r=compute(p); last={p,r};
  $("cdU").textContent=f(r.CdU,4);
  $("cdS").textContent=f(r.CdS,4);
  $("cdUf").textContent=`C(T) / (Rμ·Ωu) = ${f(r.C,4)} / (${p.Ru}×${p.Ou})`;
  $("cdSf").textContent=`Cs(T) / Ωs = ${f(r.Cs,4)} / ${p.Os}`;
  $("warn").textContent = r.T>6 ? "T is above 6 s. The spectrum equation is only applied to 6 s, so use a modal analysis." : "";
  $("vbox").hidden=!(p.W>0);
  if(p.W>0){ $("vU").textContent=f(r.CdU*p.W,1)+" kN"; $("vS").textContent=f(r.CdS*p.W,1)+" kN"; }

  // Update Maximum Storey Drift & Displacement Display (NBC 105:2025 Cl. 5.5.1 & 5.5.3)
  $("driftUShow").textContent = `${f(r.driftU,5)} (${f(r.driftU*100,3)}%)`;
  $("driftSShow").textContent = `${f(r.driftS,5)} (${f(r.driftS*100,3)}%)`;
  $("driftUSub").textContent = `0.025 / Rμ = 0.025 / ${p.Ru} · Cl. 5.5.3`;
  $("driftSSub").textContent = `0.006 limit · Cl. 5.5.3`;
  $("dispUShow").textContent = `${f(r.dispU,2)} mm`;
  $("dispSShow").textContent = `${f(r.dispS,2)} mm`;
  $("dispUSub").textContent = `0.025·H / Rμ (H = ${f(p.H,2)} m) · Cl. 5.5.1`;
  $("dispSSub").textContent = `0.006·H / Rs (Rs = 1.0) · Cl. 5.5.1`;

  renderReport(p,r);
  renderSheet(p,r);
  renderChart(p,r);
}

function dlRows(items){
  return items.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
}

function renderReport(p,r){
  const title = p.projectTitle || "NBC 105:2025 Equivalent Static Analysis";
  $("repTitle").textContent = title;
  $("repDate").textContent = new Date().toISOString().slice(0,10);
  $("repCdU").textContent = f(r.CdU,5);
  $("repCdS").textContent = f(r.CdS,5);
  $("repVU").textContent = p.W>0 ? `V_ULS = ${f(r.CdU*p.W,1)} kN` : "Cl. 6.1.1";
  $("repVS").textContent = p.W>0 ? `V_SLS = ${f(r.CdS*p.W,1)} kN` : "Cl. 6.1.2";
  $("repDrift").textContent = `${f(r.driftU,5)} / ${f(r.driftS,3)}`;
  $("repDriftSub").textContent = `ULS (${f(r.driftU*100,2)}%) / SLS (${f(r.driftS*100,2)}%) · Cl. 5.5.3`;
  $("repDisp").textContent = `${f(r.dispU,1)} / ${f(r.dispS,1)} mm`;
  $("repDispSub").textContent = `ULS / SLS Top Disp. · Cl. 5.5.1`;
  $("repK").textContent = f(r.k,4);

  $("repSiteList").innerHTML = dlRows([
    ["Location", p.place],
    ["Zone Factor Z (Cl. 4.1.4)", f(p.Z,2)],
    ["Soil Type (Cl. 4.1.3)", `Type ${p.soil} (Tc = ${f(r.Tc,2)} s)`],
    ["Importance I (Table 4-4)", `${f(p.I,2)} (${p.occName})`]
  ]);
  $("repSysList").innerHTML = dlRows([
    ["System (Table 5-2)", p.sysName],
    ["Building Height H", `${f(p.H,3)} m`],
    ["Seismic Weight W", p.W>0 ? `${f(p.W,1)} kN` : "Not specified"],
    ["Rμ / Ωu / Ωs", `${p.Ru} / ${p.Ou} / ${p.Os}`],
    ["Adopted Period T (Cl. 5.1)", `${f(r.T,4)} s (${r.useRay?"Rayleigh":"Empirical"})`]
  ]);
  $("repSpecList").innerHTML = dlRows([
    ["Spectral Shape Ch(T)", f(r.Ch,4)],
    ["Elastic C(T) / Cs(T)", `${f(r.C,4)} / ${f(r.Cs,4)}`],
    ["Design Cd(T1) ULS", f(r.CdU,5)],
    ["Design Cd(T1) SLS", f(r.CdS,5)],
    ...(p.W>0 ? [["Base Shear V_ULS / V_SLS", `${f(r.CdU*p.W,1)} / ${f(r.CdS*p.W,1)} kN`]] : [])
  ]);
  $("repDriftList").innerHTML = dlRows([
    ["Max Drift ULS (Cl. 5.5.3)", `${f(r.driftU,5)} (${f(r.driftU*100,3)}%)`],
    ["Max Drift SLS (Cl. 5.5.3)", `${f(r.driftS,5)} (${f(r.driftS*100,3)}%)`],
    ["Max Disp. ULS (Cl. 5.5.1)", `${f(r.dispU,2)} mm`],
    ["Max Disp. SLS (Cl. 5.5.1)", `${f(r.dispS,2)} mm`]
  ]);
}

function renderSheet(p,r){
  const rows=[
    ["g","Seismic hazard"],
    ["Z","Zone factor",p.place,f(p.Z,2),"4.1.4 / Annex C"],
    ["I","Importance factor",p.shelterOn&&p.gi===1?"Class II used as shelter":`Class ${["I","II","III"][p.gi]}`,f(p.I,2),"4.1.5, Table 4-4"],
    ["","Soil type","",p.soil,SOIL[p.soil].clause],
    ["g","Period of vibration"],
    ["kt","Period coefficient","",f(p.kt,3),"5.1.2"],
    ["Tₐₚₚ","Empirical period","1.25 · kt · H^0.75 = 1.25×"+f(p.kt,3)+"×"+f(p.H,3)+"^0.75",f(r.Tapprox,4)+" s","5.1.2, 5.1.3"],
    ...(p.Tray>0?[["","Adopted period",r.useRay?"Rayleigh value is lower":"Empirical value is lower",f(r.T,4)+" s","5.1"]]:[["","Adopted period","",f(r.T,4)+" s","5.1"]]),
    ["g","Spectral shape factor"],
    ["Ta","Lower plateau limit","taken as 0 for the Equivalent Static Method","0","Table 4-1"],
    ["Tc","Upper plateau limit","",f(r.Tc,2)+" s","Table 4-1"],
    ["α","Peak spectral acceleration / PGA","",f(r.alpha,2),"Table 4-1"],
    ["K","Descending branch parameter","",f(r.K,1),"Table 4-1"],
    ["Ch(T)","Spectral shape factor", r.T<=r.Tc?"T ≤ Tc, so Ch = α":"α·[K+(1−K)(Tc/T)²]·(Tc/T)²",f(r.Ch,4),"4.1.2"],
    ["C(T)","Elastic site spectrum","Ch(T)·Z·I = "+f(r.Ch,4)+"×"+f(p.Z,2)+"×"+f(p.I,2),f(r.C,4),"4.1.1"],
    ["Cs(T)","Elastic spectrum, SLS","0.2·C(T)",f(r.Cs,4),"4.2"],
    ["g","Ductility and overstrength"],
    ["Rμ","Ductility factor (ULS)",p.sysName,f(p.Ru,1),"Table 5-2"],
    ["Ωu","Overstrength factor (ULS)","",f(p.Ou,2),"Table 5-2"],
    ["Ωs","Overstrength factor (SLS)","Rs = 1",f(p.Os,2),"Table 5-2"],
    ["g","Horizontal base shear coefficient"],
    ["k","Cd(T1), ULS","C(T) / (Rμ·Ωu)",f(r.CdU,5),"6.1.1","key"],
    ["k","Cd(T1), SLS","Cs(T) / Ωs",f(r.CdS,5),"6.1.2","key"],
    ["g","Distribution, maximum storey drift and displacement (NBC 105:2025)"],
    ["k","Height exponent","T ≤ 0.5 s: 1; T ≥ 2.5 s: 2; linear between",f(r.k,4),"6.3"],
    ["e","Accidental eccentricity","","±0.05 b","5.6"],
    ["δ/h","Maximum inter-storey drift, ULS","0.025 / Rμ",`${f(r.driftU,5)} (${f(r.driftU*100,3)}%)`,"5.5.3"],
    ["δ/h","Maximum inter-storey drift, SLS","0.006",`${f(r.driftS,5)} (${f(r.driftS*100,3)}%)`,"5.5.3"],
    ["Δ","Maximum story displacement, ULS","0.025·H / Rμ",f(r.dispU,2)+" mm","5.5.1"],
    ["Δ","Maximum story displacement, SLS","0.006·H / Rs",f(r.dispS,2)+" mm","5.5.1"]
  ];
  $("sheet").innerHTML=rows.map(x=>x[0]==="g"
    ?`<tr class="grp"><td colspan="4">${x[1]}</td></tr>`
    :`<tr class="${x[5]||""}"><td><span class="sym" style="color:var(--accent);margin-right:6px">${(x[0]==="k"&&x[1].startsWith("Cd"))?"":x[0]}</span>${x[1]}</td><td class="ex">${x[2]||""}</td><td class="val">${x[3]}</td><td class="cl">${x[4]}</td></tr>`).join("");
}

function renderChart(p,r){
  const W=640,Hh=300,m={l:52,r:16,t:14,b:38};
  const Tmax=Math.max(4,Math.ceil(r.T*1.3));
  const yTop=r.alpha*p.Z*p.I;
  const step=[0.05,0.1,0.2,0.25,0.5,1].find(s=>yTop/s<=6)||1;
  const ymax=Math.ceil(yTop/step)*step;
  const X=t=>m.l+(t/Tmax)*(W-m.l-m.r), Y=v=>Hh-m.b-(v/ymax)*(Hh-m.t-m.b);
  const pts=[]; for(let i=0;i<=240;i++){pts.push(i/240*Math.min(Tmax,6));}
  const path=fn=>pts.map((t,i)=>(i?"L":"M")+X(t).toFixed(1)+" "+Y(fn(t)).toFixed(1)).join("");
  const Cf=t=>chT(Math.max(t,1e-6),p.soil)*p.Z*p.I;
  let g="";
  for(let v=0;v<=ymax+1e-9;v+=step){g+=`<line x1="${m.l}" x2="${W-m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${m.l-8}" y="${Y(v)+4}" text-anchor="end">${v.toFixed(2)}</text>`;}
  for(let t=0;t<=Tmax;t++){g+=`<line x1="${X(t)}" x2="${X(t)}" y1="${m.t}" y2="${Hh-m.b}" stroke="var(--line)" stroke-dasharray="2 4"/><text x="${X(t)}" y="${Hh-m.b+16}" text-anchor="middle">${t}</text>`;}
  const tx=X(Math.min(r.T,Tmax));
  g+=`<line x1="${tx}" x2="${tx}" y1="${m.t}" y2="${Hh-m.b}" stroke="var(--fg)" stroke-dasharray="4 3"/>`;
  g+=`<path d="${path(Cf)}" fill="none" stroke="var(--elastic)" stroke-width="2"/>`;
  g+=`<path d="${path(t=>Cf(t)/(p.Ru*p.Ou))}" fill="none" stroke="var(--uls)" stroke-width="2.5"/>`;
  g+=`<path d="${path(t=>0.2*Cf(t)/p.Os)}" fill="none" stroke="var(--sls)" stroke-width="2.5"/>`;
  g+=`<circle cx="${tx}" cy="${Y(r.CdU)}" r="4.5" fill="var(--uls)"/><circle cx="${tx}" cy="${Y(r.CdS)}" r="4.5" fill="var(--sls)"/><circle cx="${tx}" cy="${Y(r.C)}" r="4.5" fill="var(--elastic)"/>`;
  const anchor = tx>W*0.7?"end":"start", dx = anchor==="end"?-8:8;
  g+=`<text x="${tx+dx}" y="${m.t+34}" text-anchor="${anchor}" style="fill:var(--fg)">T = ${f(r.T,3)} s</text>`;
  g+=`<text x="${(m.l+W-m.r)/2}" y="${Hh-4}" text-anchor="middle">Period T (s)</text>`;
  g+=`<text transform="translate(12 ${(m.t+Hh-m.b)/2}) rotate(-90)" text-anchor="middle">Coefficient</text>`;
  $("chart").innerHTML=`<svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Elastic and design spectra against period, with the building period marked">${g}</svg>`;
}

/* ---------- High-resolution Canvas PNG Report Export ---------- */
function fitText(ctx, text, maxWidth){
  if(ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while(t.length > 4 && ctx.measureText(t + "...").width > maxWidth){
    t = t.slice(0, -1);
  }
  return t + "...";
}

function buildReportCanvas(){
  if(!last) return null;
  const {p, r} = last;
  const scale = 2;
  const W = 1280, H = 980;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  const fontSans = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const fontMono = '"JetBrains Mono", ui-monospace, monospace';

  // Background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // Outer border
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  const pad = 52;
  let y = 62;

  // Header
  ctx.fillStyle = "#1d4ed8";
  ctx.font = `600 13px ${fontMono}`;
  ctx.fillText("STRUCTURAL TOOLS · SEISMIC DESIGN SUMMARY REPORT", pad, y);

  ctx.fillStyle = "#475569";
  ctx.textAlign = "right";
  ctx.fillText(`Ref: NBC 105:2025  |  Date: ${new Date().toISOString().slice(0,10)}`, W - pad, y);
  ctx.textAlign = "left";

  y += 28;
  ctx.fillStyle = "#0f172a";
  ctx.font = `700 24px ${fontSans}`;
  const heading = p.projectTitle ? p.projectTitle : "NBC 105:2025 Equivalent Static Method Summary";
  ctx.fillText(fitText(ctx, heading, W - pad * 2), pad, y);

  y += 16;
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(W - pad, y);
  ctx.stroke();

  // 4 Highlight KPI Boxes
  y += 22;
  const kpis = [
    {lbl:"DESIGN Cd(T1) ULS", val:f(r.CdU,5), sub:p.W>0?`V_ULS = ${f(r.CdU*p.W,1)} kN`:"Cl. 6.1.1", col:"#1d4ed8"},
    {lbl:"DESIGN Cd(T1) SLS", val:f(r.CdS,5), sub:p.W>0?`V_SLS = ${f(r.CdS*p.W,1)} kN`:"Cl. 6.1.2", col:"#c2410c"},
    {lbl:"MAX STOREY DRIFT (ULS / SLS)", val:`${f(r.driftU,5)} / ${f(r.driftS,3)}`, sub:`${f(r.driftU*100,2)}% / ${f(r.driftS*100,2)}% (Cl. 5.5.3)`, col:"#0f172a"},
    {lbl:"MAX DISPLACEMENT (ULS / SLS)", val:`${f(r.dispU,1)} / ${f(r.dispS,1)} mm`, sub:`H = ${f(p.H,2)} m (Cl. 5.5.1)`, col:"#0f172a"}
  ];
  const gap = 14;
  const boxW = (W - pad * 2 - gap * 3) / 4;
  kpis.forEach((k, i)=>{
    const bx = pad + i * (boxW + gap);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(bx, y, boxW, 88);
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, y, boxW, 88);

    ctx.fillStyle = "#475569";
    ctx.font = `600 11px ${fontMono}`;
    ctx.fillText(k.lbl, bx + 14, y + 22);

    ctx.fillStyle = k.col;
    ctx.font = `700 20px ${fontMono}`;
    ctx.fillText(k.val, bx + 14, y + 52);

    ctx.fillStyle = "#64748b";
    ctx.font = `400 11.5px ${fontMono}`;
    ctx.fillText(k.sub, bx + 14, y + 73);
  });

  // 2x2 Summary Blocks
  y += 108;
  const colW = (W - pad * 2 - 20) / 2;
  const drawBlock = (bx, by, bw, bh, title, rows)=>{
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, bw, bh);

    ctx.fillStyle = "#0f172a";
    ctx.font = `700 14px ${fontSans}`;
    ctx.fillText(title, bx + 16, by + 26);

    ctx.strokeStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.moveTo(bx + 16, by + 36);
    ctx.lineTo(bx + bw - 16, by + 36);
    ctx.stroke();

    let ry = by + 58;
    rows.forEach(([k, v])=>{
      ctx.fillStyle = "#475569";
      ctx.font = `500 12.5px ${fontSans}`;
      ctx.textAlign = "left";
      ctx.fillText(k, bx + 16, ry);

      ctx.fillStyle = "#0f172a";
      ctx.font = `600 12.5px ${fontMono}`;
      ctx.textAlign = "right";
      ctx.fillText(fitText(ctx, v, bw * 0.56), bx + bw - 16, ry);
      ctx.textAlign = "left";
      ry += 25;
    });
  };

  drawBlock(pad, y, colW, 168, "1. Site Hazard & Occupancy", [
    ["Location", p.place],
    ["Zone Factor Z (Cl. 4.1.4)", f(p.Z,2)],
    ["Soil Type (Cl. 4.1.3)", `Type ${p.soil} (Tc = ${f(r.Tc,2)} s)`],
    ["Importance Factor I (Table 4-4)", `${f(p.I,2)} (${p.occName})`]
  ]);
  drawBlock(pad + colW + 20, y, colW, 168, "2. Structural System & Period", [
    ["Structural System (Table 5-2)", p.sysName],
    ["Height H / Weight W", `${f(p.H,3)} m / ${p.W>0?f(p.W,1)+" kN":"N/A"}`],
    ["Ductility & Overstrength", `Rμ=${p.Ru}, Ωu=${p.Ou}, Ωs=${p.Os}`],
    ["Adopted Period T (Cl. 5.1)", `${f(r.T,4)} s (${r.useRay?"Rayleigh":"Empirical"})`]
  ]);

  y += 184;
  drawBlock(pad, y, colW, 168, "3. Spectral & Base Shear Results", [
    ["Spectral Shape Ch(T) (Cl. 4.1.2)", f(r.Ch,4)],
    ["Elastic Spectrum C(T) / Cs(T)", `${f(r.C,4)} / ${f(r.Cs,4)}`],
    ["Base Shear Coeff. Cd(T1) ULS", f(r.CdU,5)],
    ["Base Shear Coeff. Cd(T1) SLS", f(r.CdS,5)]
  ]);
  drawBlock(pad + colW + 20, y, colW, 168, "4. Max Storey Drift & Displacement (NBC 105:2025)", [
    ["Max Inter-Storey Drift ULS (Cl. 5.5.3)", `${f(r.driftU,5)} (${f(r.driftU*100,3)}%)`],
    ["Max Inter-Storey Drift SLS (Cl. 5.5.3)", `${f(r.driftS,5)} (${f(r.driftS*100,3)}%)`],
    ["Max Top Displacement ULS (Cl. 5.5.1)", `${f(r.dispU,2)} mm`],
    ["Max Top Displacement SLS (Cl. 5.5.1)", `${f(r.dispS,2)} mm`]
  ]);

  // Embedded Design Spectrum Graph
  y += 186;
  const chX = pad, chY = y, chW = W - pad * 2, chH = 220;
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(chX, chY, chW, chH);
  ctx.strokeStyle = "#cbd5e1";
  ctx.strokeRect(chX, chY, chW, chH);

  ctx.fillStyle = "#0f172a";
  ctx.font = `700 13px ${fontSans}`;
  ctx.fillText("Design Response Spectrum — Selected Site (NBC 105:2025)", chX + 16, chY + 24);

  // Legend
  const legs = [
    {lbl:"Elastic C(T)", col:"#64748b", x:chX + chW - 360},
    {lbl:"Cd(T) ULS", col:"#1d4ed8", x:chX + chW - 220},
    {lbl:"Cd(T) SLS", col:"#c2410c", x:chX + chW - 105}
  ];
  legs.forEach(lg=>{
    ctx.strokeStyle = lg.col;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(lg.x, chY + 20);
    ctx.lineTo(lg.x + 18, chY + 20);
    ctx.stroke();
    ctx.fillStyle = "#334155";
    ctx.font = `500 11.5px ${fontMono}`;
    ctx.fillText(lg.lbl, lg.x + 24, chY + 24);
  });

  const m = {l:68, r:28, t:42, b:36};
  const pw = chW - m.l - m.r, ph = chH - m.t - m.b;
  const Tmax = Math.max(4, Math.ceil(r.T * 1.3));
  const yTop = r.alpha * p.Z * p.I;
  const step = [0.05,0.1,0.2,0.25,0.5,1].find(s=>yTop/s<=5) || 1;
  const ymax = Math.ceil(yTop / step) * step;
  const X = t => chX + m.l + (t / Tmax) * pw;
  const Y = v => chY + m.t + ph - (v / ymax) * ph;
  const Cf = t => chT(Math.max(t, 1e-6), p.soil) * p.Z * p.I;

  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.font = `400 10.5px ${fontMono}`;
  for(let v=0; v<=ymax+1e-9; v+=step){
    const py = Y(v);
    ctx.beginPath(); ctx.moveTo(chX+m.l, py); ctx.lineTo(chX+chW-m.r, py); ctx.stroke();
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "right";
    ctx.fillText(v.toFixed(2), chX + m.l - 8, py + 3);
  }
  for(let t=0; t<=Tmax; t++){
    const px = X(t);
    ctx.beginPath(); ctx.moveTo(px, chY+m.t); ctx.lineTo(px, chY+m.t+ph); ctx.stroke();
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "center";
    ctx.fillText(String(t), px, chY + m.t + ph + 16);
  }
  ctx.textAlign = "left";

  const drawCurve = (fn, col, lw)=>{
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.beginPath();
    const limit = Math.min(Tmax, 6);
    for(let i=0; i<=200; i++){
      const t = (i / 200) * limit;
      const px = X(t), py = Y(fn(t));
      if(i===0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  };
  drawCurve(Cf, "#64748b", 2);
  drawCurve(t=>Cf(t)/(p.Ru*p.Ou), "#1d4ed8", 2.5);
  drawCurve(t=>0.2*Cf(t)/p.Os, "#c2410c", 2.5);

  const tx = X(Math.min(r.T, Tmax));
  ctx.save();
  ctx.setLineDash([4,4]);
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(tx, chY+m.t); ctx.lineTo(tx, chY+m.t+ph); ctx.stroke();
  ctx.restore();

  [[r.C,"#64748b"],[r.CdU,"#1d4ed8"],[r.CdS,"#c2410c"]].forEach(([val,col])=>{
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(tx, Y(val), 4.5, 0, Math.PI*2); ctx.fill();
  });
  ctx.fillStyle = "#0f172a";
  ctx.font = `600 11px ${fontMono}`;
  ctx.fillText(`T = ${f(r.T,3)} s`, tx + 8, chY + m.t + 16);

  // Footer
  ctx.fillStyle = "#475569";
  ctx.font = `500 12px ${fontMono}`;
  ctx.fillText(`Accidental Eccentricity: ±0.05b (Cl. 5.6)   |   Height Exponent k = ${f(r.k,4)} (Cl. 6.3)`, pad, H - 46);
  ctx.textAlign = "right";
  ctx.fillText("Generated by Structural Tools", W - pad, H - 46);
  ctx.textAlign = "left";

  return canvas;
}

function downloadReportImage(){
  const canvas = buildReportCanvas();
  if(!canvas){ showToast("Enter valid height and zone factor first."); return; }
  canvas.toBlob(blob=>{
    if(!blob){ showToast("Could not create PNG image."); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "NBC105_Seismic_Report.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url), 1000);
    showToast("Report image saved (NBC105_Seismic_Report.png).");
  }, "image/png");
}

function copyReportImage(){
  const canvas = buildReportCanvas();
  if(!canvas){ showToast("Enter valid height and zone factor first."); return; }
  if(!navigator.clipboard || typeof ClipboardItem === "undefined"){
    showToast("Clipboard image copy not supported in this browser; use Save Report Image (PNG).");
    return;
  }
  canvas.toBlob(async blob=>{
    if(!blob){ showToast("Could not create PNG image."); return; }
    try{
      await navigator.clipboard.write([new ClipboardItem({"image/png": blob})]);
      showToast("Report image copied to clipboard.");
    }catch{
      showToast("Image copy blocked by browser; use Save Report Image (PNG).");
    }
  }, "image/png");
}

function copySummary(){
  if(!last) return;
  const {p,r}=last;
  const t=[
    `Structural Tools — Seismic Design Summary (NBC 105:2025, Equivalent Static Method)`,
    ...(p.projectTitle ? [`Project: ${p.projectTitle}`] : []),
    `Site: ${p.place}; Z = ${f(p.Z,2)}; Soil Type ${p.soil}`,
    `Occupancy: ${p.occName}; I = ${f(p.I,2)}`,
    `System: ${p.sysName}; Rμ = ${p.Ru}, Ωu = ${p.Ou}, Ωs = ${p.Os}`,
    `H = ${f(p.H,3)} m; kt = ${p.kt}; T = ${f(r.T,4)} s; k = ${f(r.k,4)}`,
    `Ch(T) = ${f(r.Ch,4)}; C(T) = ${f(r.C,4)}; Cs(T) = ${f(r.Cs,4)}`,
    `Cd(T1) ULS = ${f(r.CdU,5)}; Cd(T1) SLS = ${f(r.CdS,5)}`,
    ...(p.W>0 ? [`Base Shear V_ULS = ${f(r.CdU*p.W,1)} kN; V_SLS = ${f(r.CdS*p.W,1)} kN`] : []),
    `Max Inter-Storey Drift (NBC 105:2025 Cl. 5.5.3): ULS = ${f(r.driftU,5)} (${f(r.driftU*100,3)}%); SLS = ${f(r.driftS,5)} (${f(r.driftS*100,3)}%)`,
    `Max Story Displacement (NBC 105:2025 Cl. 5.5.1): ULS = ${f(r.dispU,2)} mm; SLS = ${f(r.dispS,2)} mm`,
    `Accidental Eccentricity (Cl. 5.6): ±0.05b`
  ].join("\n");
  try{
    navigator.clipboard.writeText(t).then(
      ()=>showToast("Summary text copied."),
      ()=>showToast("Copy blocked. Select the report and copy manually.")
    );
  }catch{
    showToast("Copy blocked. Select the report and copy manually.");
  }
}
init();
