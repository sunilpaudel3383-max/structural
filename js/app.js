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

// Returns false when no project is open yet: js/buildings.js then asks for one and goes on to the page
function setActivePage(route, targetHash){
  const activeRoute = (route === "column" || route === "beam" || route === "slab" || route === "footing" || route === "wind" || route === "foundation" || route === "seismic" || route === "project") ? route : "home";
  if(activeRoute !== "home" && window.Projects && !window.Projects.ready(activeRoute, targetHash)) return false;
  const homePage = $("page-home");
  const projectPage = $("page-project");
  const seismicPage = $("page-seismic");
  const columnPage = $("page-column");
  const beamPage = $("page-beam");
  const slabPage = $("page-slab");
  const footingPage = $("page-footing");
  const windPage = $("page-wind");
  const foundationPage = $("page-foundation");
  if(homePage) homePage.hidden = activeRoute !== "home";
  if(projectPage) projectPage.hidden = activeRoute !== "project";
  if(seismicPage) seismicPage.hidden = activeRoute !== "seismic";
  if(columnPage) columnPage.hidden = activeRoute !== "column";
  if(beamPage) beamPage.hidden = activeRoute !== "beam";
  if(slabPage) slabPage.hidden = activeRoute !== "slab";
  if(footingPage) footingPage.hidden = activeRoute !== "footing";
  if(windPage) windPage.hidden = activeRoute !== "wind";
  if(foundationPage) foundationPage.hidden = activeRoute !== "foundation";

  const seismicBtn = $("seismicMenuBtn");
  const columnBtn = $("columnMenuBtn");
  const beamBtn = $("beamMenuBtn");
  const slabBtn = $("slabMenuBtn");
  const footingBtn = $("footingMenuBtn");
  const windBtn = $("windMenuBtn");
  const foundationBtn = $("foundationMenuBtn");
  const homeBtn = $("navHome");
  if(seismicBtn) seismicBtn.classList.toggle("active", activeRoute === "seismic");
  if(columnBtn) columnBtn.classList.toggle("active", activeRoute === "column");
  if(beamBtn) beamBtn.classList.toggle("active", activeRoute === "beam");
  if(slabBtn) slabBtn.classList.toggle("active", activeRoute === "slab");
  if(footingBtn) footingBtn.classList.toggle("active", activeRoute === "footing");
  if(windBtn) windBtn.classList.toggle("active", activeRoute === "wind");
  if(foundationBtn) foundationBtn.classList.toggle("active", activeRoute === "foundation");
  if(homeBtn) homeBtn.classList.toggle("active", activeRoute === "home");
  document.dispatchEvent(new CustomEvent("pagechange", {detail: activeRoute}));
  const bar = document.querySelector("#topNav nav");
  const current = bar && bar.querySelector("a.active");
  if(current) bar.scrollLeft = current.offsetLeft - bar.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2;

  if(targetHash && targetHash.startsWith("#")){
    const el = document.querySelector(targetHash);
    if(el){
      requestAnimationFrame(()=>el.scrollIntoView({behavior:"smooth", block:"start"}));
    } else {
      window.scrollTo({top:0, behavior:"smooth"});
    }
  }
  return true;
}

function openPage(route){
  if(!setActivePage(route, "#"+route)) return;
  history.replaceState(null, "", "#"+route);
  window.scrollTo({top:0, behavior:"instant"});
}

function setupMenu(){
  document.querySelectorAll("[data-route]").forEach(link=>{
    link.addEventListener("click",e=>{
      const route = link.getAttribute("data-route");
      const href = link.getAttribute("href") || "";
      if(route && href === "#"+route){
        e.preventDefault();
        openPage(route);
      } else if(route) setActivePage(route, href);
      if(!document.querySelector("dialog[open]") && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
  });

  const applyFromHash = ()=>{
    const h = window.location.hash || "";
    const target = /^#[\w-]+$/.test(h) ? document.getElementById(h.slice(1)) : null;
    const owner = target && target.closest(".page-view");
    const route = owner ? owner.id.replace("page-", "") : h === "#project" ? "project" : (h === "#column" || h.startsWith("#col-"))
      ? "column"
      : h === "#beam" ? "beam" : ((h === "#slab" || h.startsWith("#slab-"))
        ? "slab"
        : ((h === "#footing" || h.startsWith("#foot-"))
          ? "footing"
          : ((h === "#wind" || h.startsWith("#wind-"))
            ? "wind"
            : ((h === "#foundation" || h.startsWith("#fdn-")) ? "foundation"
              : (["", "#home", "#calculators"].includes(h) ? "home" : "seismic")))));
    setActivePage(route, h);
  };
  window.addEventListener("hashchange", applyFromHash);
  applyFromHash();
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
  const muniRow = MUNIS[+$("muni").value];
  const Z = man ? +$("zManual").value : muniRow[2];
  const projectTitle = ($("projectTitle")?.value || "").trim();
  const districtName = man ? "Manual entry" : dName(muniRow[0]);
  const muniName = man ? "Manual entry" : muniRow[1];
  return {Z,I,soil:$("soil").value,H:+$("H").value,kt:parseFloat($("kt").value),
    Ru:s[1],Ou:s[2],Os:s[3],sysName:s[0],Tray:+$("Tray").value,W:+$("Wt").value,
    districtName, muniName,
    place: man?"Manual entry":`${muniName}, ${districtName}`,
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
  $("cdUf").textContent="Clause 6.1.1";
  $("cdSf").textContent="Clause 6.1.2";
  $("warn").textContent = r.T>6 ? "T is above 6 s. The spectrum equation is only applied to 6 s, so use a modal analysis." : "";
  $("vbox").hidden=!(p.W>0);
  if(p.W>0){ $("vU").textContent=f(r.CdU*p.W,1)+" kN"; $("vS").textContent=f(r.CdS*p.W,1)+" kN"; }

  // Update Maximum Storey Drift & Displacement Display (NBC 105:2025 Cl. 5.5.1 & 5.5.3)
  $("driftUShow").textContent = `${f(r.driftU,5)} (${f(r.driftU*100,3)}%)`;
  $("driftSShow").textContent = `${f(r.driftS,5)} (${f(r.driftS*100,3)}%)`;
  $("driftUSub").textContent = "Clause 5.5.3";
  $("driftSSub").textContent = "Clause 5.5.3";
  $("dispUShow").textContent = `${f(r.dispU,2)} mm`;
  $("dispSShow").textContent = `${f(r.dispS,2)} mm`;
  $("dispUSub").textContent = "Clause 5.5.1";
  $("dispSSub").textContent = "Clause 5.5.1";

  renderReport(p,r);
  renderSheet(p,r);
  renderChart(p,r);
}

function getReportData(p,r){
  const tRaw = p.kt * Math.pow(p.H, 0.75);
  const top = [
    {lbl:"Type of Seismic Analysis Performed", eq:"", val:"Equivalent Static Method", note:"Ultimate Limit State (ULS) & SLS", bold:true, under:true},
    {lbl:"Height of Building (H)", eq:"=", val:`${f(p.H,2)} m`, note:"", spacer:true},
    {lbl:"District", eq:"=", val:p.districtName, note:"", bold:true},
    {lbl:"Rural/Municipality", eq:"=", val:p.muniName, note:"", bold:true},
    {lbl:"Seismic Zoning Factor (Z)", eq:"=", val:f(p.Z,2), note:""},
    {lbl:"Type of Building", eq:"=", val:p.occName, note:"", bold:true},
    {lbl:"Importance Factor (I)", eq:"=", val:f(p.I,2), note:""},
    {lbl:"Approx. Fundamental Period (T)", eq:"=", val:`${f(tRaw,3)} s`, note:"kt · H^0.75"},
    {lbl:"Kt", eq:"=", val:f(p.kt,3), note:p.sysName, under:true},
    {lbl:"Amplification Factor", eq:"=", val:"1.25", note:"Clause 5.1.3", spacer:true},
    {lbl:"Fundamental Period of Vibration (T1)", eq:"=", val:`${f(r.T,3)} s`, note:r.useRay?"Rayleigh period adopted (Cl. 5.1)":"1.25 × T (Cl. 5.1)"},
    {lbl:"Soil Type", eq:"=", val:p.soil, note:"", bold:true}
  ];
  const bottom = [
    {lbl:"For above soil type", eq:"=", val:p.soil, note:"", bold:true},
    {lbl:"Ta", eq:"=", val:"0", note:""},
    {lbl:"Tc", eq:"=", val:String(r.Tc), note:""},
    {lbl:"Alpha (α)", eq:"=", val:String(r.alpha), note:""},
    {lbl:"K", eq:"=", val:String(r.K), note:""},
    {lbl:"Hence, Spectral Shape Factor Ch(T)", eq:"=", val:f(r.Ch,4), note:"", bold:true},
    {lbl:"Elastic Site Spectra C(T)", eq:"=", val:f(r.C,4), note:"Clause 4.1.1", bold:true},
    {lbl:"Elastic Site Spectra (SLS) Cs(T)", eq:"=", val:f(r.Cs,4), note:"Clause 4.2"},
    {lbl:"Ductility Factor Rμ", eq:"=", val:String(p.Ru), note:"Clause 5.3"},
    {lbl:"Overstrength Factor Ωu (ULS) / Ωs (SLS)", eq:"=", val:`${p.Ou} / ${p.Os}`, note:"Clause 5.4"},
    {lbl:"Horizontal Base Shear Coefficient Cd(T1) ULS", eq:"=", val:f(r.CdU,4), note:"Clause 6.1.1", bold:true, highlight:true},
    {lbl:"Horizontal Base Shear Coefficient Cd(T1) SLS", eq:"=", val:f(r.CdS,4), note:"Clause 6.1.2", bold:true, highlight:true},
    ...(p.W>0 ? [{lbl:"Design Base Shear V_ULS / V_SLS", eq:"=", val:`${f(r.CdU*p.W,1)} / ${f(r.CdS*p.W,1)} kN`, note:"V = Cd · W", bold:true}] : []),
    {lbl:"Exponent Related to the Structural Period, k", eq:"=", val:f(r.k,4), note:"Clause 6.3", bold:true},
    {lbl:"Max. Inter-Storey Drift Ratio (ULS)", eq:"=", val:`${f(r.driftU,5)} (${f(r.driftU*100,3)}%)`, note:"Clause 5.5.3", bold:true, spacer:true},
    {lbl:"Max. Inter-Storey Drift Ratio (SLS)", eq:"=", val:`${f(r.driftS,5)} (${f(r.driftS*100,3)}%)`, note:"Clause 5.5.3", bold:true},
    {lbl:"Max. Storey / Top Displacement (ULS)", eq:"=", val:`${f(r.dispU,2)} mm`, note:"Clause 5.5.1", bold:true},
    {lbl:"Max. Storey / Top Displacement (SLS)", eq:"=", val:`${f(r.dispS,2)} mm`, note:"Clause 5.5.1", bold:true},
    {lbl:"Accidental Eccentricity", eq:"=", val:"±0.05 b", note:"Clause 5.6"}
  ];
  return {top, bottom};
}

function renderDocRows(rows){
  return rows.map(row=>{
    const cls = ["doc-row", row.bold?"bold":"", row.under?"under":"", row.highlight?"highlight":"", row.spacer?"spacer":""].filter(Boolean).join(" ");
    return `<div class="${cls}"><span class="doc-lbl">${esc(row.lbl)}</span><span class="doc-eq">${esc(row.eq)}</span><span class="doc-val">${esc(row.val)}</span><span class="doc-note">${esc(row.note)}</span></div>`;
  }).join("");
}

function renderReport(p,r){
  const proj = $("repProject");
  if(p.projectTitle){
    proj.textContent = p.projectTitle;
    proj.hidden = false;
  } else {
    proj.textContent = "";
    proj.hidden = true;
  }
  const {top, bottom} = getReportData(p, r);
  $("repTopRows").innerHTML = renderDocRows(top);
  $("repBottomRows").innerHTML = renderDocRows(bottom);
}

function renderSheet(p,r){
  const rows=[
    ["g","1. Site Seismic Hazard & Importance"],
    ["Z","Seismic Zone Factor",`Selected location: ${p.place}`,f(p.Z,2),"Cl. 4.1.4 / Annex C"],
    ["I","Importance Factor",p.shelterOn&&p.gi===1?"Class II facility used as shelter":`Occupancy Class ${["I","II","III"][p.gi]} (${p.occName})`,f(p.I,2),"Cl. 4.1.5, Table 4-4"],
    ["","Subsoil Classification","Site soil category (A to D)",`Soil Type ${p.soil}`,`Cl. ${SOIL[p.soil].clause}`],
    ["g","2. Fundamental Period of Vibration"],
    ["H","Building Height","Total height above base",`${f(p.H,3)} m`,"Cl. 5.1.2"],
    ["kt","Period Coefficient","Depends on structural framing system",f(p.kt,3),"Cl. 5.1.2"],
    ["Tₐₚₚ","Empirical Period (with 1.25 factor)",`Tₐₚₚ = 1.25 · kt · H^0.75 = 1.25 × ${f(p.kt,3)} × ${f(p.H,3)}^0.75`,`${f(r.Tapprox,4)} s`,"Cl. 5.1.2, 5.1.3"],
    ...(p.Tray>0?[["T₁","Adopted Fundamental Period",r.useRay?`min(Tₐₚₚ, T_Rayleigh) = ${f(p.Tray,4)} s (Rayleigh governs)`:`min(Tₐₚₚ, T_Rayleigh) = ${f(r.Tapprox,4)} s (Empirical governs)`,`${f(r.T,4)} s`,"Cl. 5.1"]]:[["T₁","Adopted Fundamental Period","T₁ = Tₐₚₚ (no Rayleigh period entered)",`${f(r.T,4)} s`,"Cl. 5.1"]]),
    ["g","3. Spectral Shape Factor & Elastic Site Spectra"],
    ["Ta","Lower Plateau Period","Taken as 0 for Equivalent Static Method","0 s","Table 4-1"],
    ["Tc","Upper Plateau Period",`From Table 4-1 for Soil Type ${p.soil}`,`${f(r.Tc,2)} s`,"Table 4-1"],
    ["α","Peak Spectral Acceleration / PGA",`From Table 4-1 for Soil Type ${p.soil}`,f(r.alpha,2),"Table 4-1"],
    ["K","Descending Branch Coefficient",`From Table 4-1 for Soil Type ${p.soil}`,f(r.K,1),"Table 4-1"],
    ["Ch(T)","Spectral Shape Factor", r.T<=r.Tc?"Since T₁ ≤ Tc, Ch(T) = α":`α · [K + (1 − K)(Tc / T₁)²] · (Tc / T₁)²`,f(r.Ch,4),"Cl. 4.1.2"],
    ["C(T)","Elastic Site Spectrum (ULS)",`C(T) = Ch(T) · Z · I = ${f(r.Ch,4)} × ${f(p.Z,2)} × ${f(p.I,2)}`,f(r.C,4),"Cl. 4.1.1"],
    ["Cs(T)","Elastic Site Spectrum (SLS)",`Cs(T) = 0.2 · C(T) = 0.2 × ${f(r.C,4)}`,f(r.Cs,4),"Cl. 4.2"],
    ["g","4. Structural Ductility & Overstrength Factors"],
    ["Rμ","Ductility Factor (ULS)",p.sysName,f(p.Ru,1),"Table 5-2"],
    ["Ωu","Overstrength Factor (ULS)","Ultimate limit state overstrength",f(p.Ou,2),"Table 5-2"],
    ["Ωs","Overstrength Factor (SLS)","Serviceability limit state (Rs = 1.0)",f(p.Os,2),"Table 5-2"],
    ["g","5. Horizontal Base Shear Coefficient & Design Base Shear"],
    ["Cd(T₁)","Design Base Shear Coefficient (ULS)",`Cd,ULS = C(T) / (Rμ · Ωu) = ${f(r.C,4)} / (${p.Ru} × ${p.Ou})`,f(r.CdU,5),"Cl. 6.1.1","key"],
    ["Cd(T₁)","Design Base Shear Coefficient (SLS)",`Cd,SLS = Cs(T) / Ωs = ${f(r.Cs,4)} / ${p.Os}`,f(r.CdS,5),"Cl. 6.1.2","key"],
    ...(p.W>0 ? [
      ["V_ULS","Design Base Shear Force (ULS)",`V_ULS = Cd,ULS · W = ${f(r.CdU,5)} × ${f(p.W,1)} kN`,`${f(r.CdU*p.W,1)} kN`,"Cl. 6.1","key"],
      ["V_SLS","Design Base Shear Force (SLS)",`V_SLS = Cd,SLS · W = ${f(r.CdS,5)} × ${f(p.W,1)} kN`,`${f(r.CdS*p.W,1)} kN`,"Cl. 6.1","key"]
    ] : []),
    ["g","6. Vertical Distribution, Storey Drift & Displacement Limits (NBC 105:2025)"],
    ["k","Vertical Force Distribution Exponent","k = 1.0 (T ≤ 0.5 s), 2.0 (T ≥ 2.5 s), linear interpolation between",f(r.k,4),"Cl. 6.3"],
    ["e","Accidental Eccentricity","Applied perpendicular to loading direction","±0.05 b","Cl. 5.6"],
    ["δ/h","Maximum Inter-Storey Drift Ratio (ULS)",`δ/h = 0.025 / Rμ = 0.025 / ${p.Ru}`,`${f(r.driftU,5)} (${f(r.driftU*100,3)}%)`,"Cl. 5.5.3"],
    ["δ/h","Maximum Inter-Storey Drift Ratio (SLS)","Fixed serviceability limit = 0.006",`${f(r.driftS,5)} (${f(r.driftS*100,3)}%)`,"Cl. 5.5.3"],
    ["Δ_ULS","Maximum Storey / Top Displacement (ULS)",`Δ_ULS = 0.025 · H / Rμ = 0.025 × ${f(p.H,3)} m / ${p.Ru}`,`${f(r.dispU,2)} mm`,"Cl. 5.5.1"],
    ["Δ_SLS","Maximum Storey / Top Displacement (SLS)",`Δ_SLS = 0.006 · H / Rs = 0.006 × ${f(p.H,3)} m / 1.0`,`${f(r.dispS,2)} mm`,"Cl. 5.5.1"]
  ];
  $("sheet").innerHTML=rows.map(x=>x[0]==="g"
    ?`<tr class="grp"><td colspan="4">${x[1]}</td></tr>`
    :`<tr class="${x[5]||""}"><td><span class="sym" style="color:var(--accent);margin-right:6px">${x[0]}</span>${x[1]}</td><td class="ex">${x[2]||""}</td><td class="val">${x[3]}</td><td class="cl">${x[4]}</td></tr>`).join("");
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
  const {top, bottom} = getReportData(p, r);
  const scale = 2;
  const W = 900;
  const lineH = 24;
  const extraTop = p.projectTitle ? 22 : 0;
  const H = 68 + extraTop + top.length * lineH + 345 + bottom.length * lineH + 54;

  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  const fontSans = 'Arial, Helvetica, "Segoe UI", sans-serif';
  const fontMono = 'Arial, Helvetica, "Segoe UI", sans-serif';

  // White paper background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // Outer blue engineering frame (matching reference report)
  const margin = 20;
  ctx.strokeStyle = "#0f5669";
  ctx.lineWidth = 2;
  ctx.strokeRect(margin, margin, W - margin * 2, H - margin * 2);

  const padL = 44;
  const colEqX = 395;
  const colValX = 415;
  const colNoteX = 635;
  let y = 52;

  // Centered Header
  ctx.textAlign = "center";
  ctx.fillStyle = "#0f172a";
  ctx.font = `700 20px ${fontSans}`;
  ctx.fillText("Base Shear Calculation", W / 2, y);
  y += 24;
  ctx.font = `700 18px ${fontSans}`;
  ctx.fillText("Seismic Design: NBC 105:2025", W / 2, y);
  if(p.projectTitle){
    y += 20;
    ctx.fillStyle = "#0f5669";
    ctx.font = `600 13.5px ${fontSans}`;
    ctx.fillText(fitText(ctx, p.projectTitle, W - padL * 2), W / 2, y);
  }
  ctx.textAlign = "left";
  y += 26;

  const drawRowList = rows=>{
    rows.forEach(row=>{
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

      ctx.font = `${row.bold ? 700 : 500} 13px ${row.eq === "=" ? fontMono : fontSans}`;
      ctx.fillText(fitText(ctx, row.val, colNoteX - colValX - 10), colValX, y);
      if(row.under){
        const vw = Math.min(ctx.measureText(row.val).width, colNoteX - colValX - 10);
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(colValX, y + 3); ctx.lineTo(colValX + vw, y + 3); ctx.stroke();
      }

      if(row.note){
        ctx.font = `600 12.5px ${fontSans}`;
        ctx.fillText(fitText(ctx, row.note, W - padL - colNoteX), colNoteX, y);
        if(row.under){
          const nw = Math.min(ctx.measureText(row.note).width, W - padL - colNoteX);
          ctx.strokeStyle = "#111827";
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(colNoteX, y + 3); ctx.lineTo(colNoteX + nw, y + 3); ctx.stroke();
        }
      }
      y += lineH;
    });
  };

  drawRowList(top);

  // Spectral Shape Factor Ch(T) Formula & Table 4-1
  y += 12;
  ctx.fillStyle = "#0f172a";
  ctx.font = `700 13.5px ${fontSans}`;
  ctx.fillText("Spectral Shape Factor Ch(T)", padL, y);

  y += 28;
  ctx.font = `italic 600 13.5px Georgia, serif`;
  ctx.fillText("Ch(T) =", 185, y + 20);
  ctx.font = `300 54px Georgia, serif`;
  ctx.fillText("{", 242, y + 34);

  ctx.font = `italic 12.5px Georgia, serif`;
  ctx.fillText("1 + (α − 1) × (T / Ta)   if T < Ta", 268, y + 2);
  ctx.fillText("α   if Ta ≤ T ≤ Tc", 268, y + 22);
  ctx.fillText("α [ K + (1 − K)(Tc / T)² ] (Tc / T)²   if Tc ≤ T ≤ 6", 268, y + 42);
  ctx.font = `400 12px ${fontMono}`;
  ctx.fillText("...4.1(2)", 635, y + 22);

  y += 66;
  ctx.fillStyle = "#1e293b";
  ctx.font = `400 11.5px ${fontSans}`;
  ctx.fillText("Where,", 205, y);
  ctx.fillText("α – peak spectral acceleration normalized by PGA", 205, y + 16);
  ctx.fillText("Ta and Tc – the lower and upper periods of the flat part of the spectrum", 205, y + 32);
  ctx.fillText("K – coefficient that controls the descending branch of the spectrum", 205, y + 48);

  // Table 4-1
  y += 72;
  ctx.fillStyle = "#0f172a";
  ctx.textAlign = "center";
  ctx.font = `italic 600 12.5px ${fontSans}`;
  ctx.fillText("Table 4-1   Ta, Tc, α & K", W / 2, y);
  ctx.textAlign = "left";

  y += 8;
  const tx = 140, tw = 620;
  const colWidths = [180, 110, 110, 110, 110];
  const tRows = [
    ["Parameters \\ Soil Type", "Soil Type A", "Soil Type B", "Soil Type C", "Soil Type D"],
    ["Ta", "0.1¹", "0.1¹", "0.1¹", "0.5¹"],
    ["Tc", "0.5", "0.7", "1.0", "2.0"],
    ["α", "2.5", "2.5", "2.5", "2.25"],
    ["K", "1.8", "1.8", "1.8", "0.8"]
  ];
  const rowH = 22;
  tRows.forEach((tr, ri)=>{
    let cx = tx;
    tr.forEach((cell, ci)=>{
      if(ri === 0){
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(cx, y, colWidths[ci], rowH);
      }
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 1;
      ctx.strokeRect(cx, y, colWidths[ci], rowH);
      ctx.fillStyle = "#0f172a";
      ctx.font = `${(ri === 0 || ci === 0) ? 600 : 400} 11.5px ${fontSans}`;
      ctx.fillText(cell, cx + 8, y + 15);
      cx += colWidths[ci];
    });
    y += rowH;
  });

  y += 14;
  ctx.fillStyle = "#334155";
  ctx.font = `400 11px ${fontSans}`;
  ctx.fillText("¹ The value of Ta shall correspond to zero for Equivalent Static Method.", tx, y);

  y += 28;
  drawRowList(bottom);

  // Subtle bottom credit inside frame
  ctx.fillStyle = "#64748b";
  ctx.font = `400 11px ${fontMono}`;
  ctx.fillText(`Generated by Structural Tools  |  Date: ${new Date().toISOString().slice(0,10)}`, padL, H - 30);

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

/* ---------- Saving and loading a building (js/buildings.js) ---------- */
const SEISMIC_FIELDS=["projectTitle","occ","soil","sys","H","Wt","kt","Tray","zManual"];
const SEISMIC_EXAMPLE={projectTitle:"",district:"Kathmandu",muni:"",zManualOn:false,zManual:"0.35",occ:"0:0",shelter:false,
  soil:"D",sys:"Reinforced concrete moment resisting frame",H:"11.379",Wt:"",kt:"0.075",Tray:""};
window.SeismicCalc={
  getState(){
    const st={district:$("district").value, muni:MUNIS[+$("muni").value][1],
      zManualOn:$("zManualOn").checked, shelter:$("shelter").checked};
    for(const id of SEISMIC_FIELDS) st[id]=$(id).value;
    st.sys=SYSFLAT[+st.sys][0];
    return st;
  },
  setState(st){
    if(!st || typeof st!=="object") return;
    $("district").value=st.district;
    if(!$("district").value) $("district").value="Kathmandu";
    fillMunis();
    const mi=MUNIS.findIndex(m=>m[0]===$("district").value && m[1]===st.muni);
    if(mi>=0) $("muni").value=String(mi);
    for(const id of SEISMIC_FIELDS){
      if(id!=="sys" && st[id]!==undefined && st[id]!==null) $(id).value=String(st[id]);
    }
    const si=SYSFLAT.findIndex(s=>s[0]===st.sys);
    if(si>=0) $("sys").value=String(si);
    $("zManualOn").checked=Boolean(st.zManualOn);
    $("zManualField").hidden=!st.zManualOn;
    $("shelter").checked=Boolean(st.shelter);
    update();
  },
  resetState(){ this.setState(SEISMIC_EXAMPLE); }
};
init();
