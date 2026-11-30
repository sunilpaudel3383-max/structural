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

function init(){
  const districts=[...new Set(MUNIS.map(m=>m[0]))];
  $("district").innerHTML=districts.map(d=>`<option value="${d}">${dName(d)}</option>`).join("");
  $("district").value="Kathmandu";
  fillMunis();
  $("occ").innerHTML=OCC.map((g,gi)=>`<optgroup label="${g[0]}">`+g[2].map((n,i)=>`<option value="${gi}:${i}">${n}</option>`).join("")+`</optgroup>`).join("");
  $("sys").innerHTML=SYS.map((g,gi)=>`<optgroup label="${g[0]}">`+g[1].map((s,i)=>`<option value="${SYSFLAT.indexOf(s)}">${s[0]}</option>`).join("")+`</optgroup>`).join("");
  $("sys").value=String(SYSFLAT.findIndex(s=>s[0]==="Reinforced concrete moment resisting frame"));
  $("kt").value=SYSFLAT[+$("sys").value][4];
  for(const id of ["muni","occ","shelter","soil","H","Wt","Tray","kt","zManualOn","zManual"]){
    $(id).addEventListener("input",update);
    $(id).addEventListener("change",update);
  }
  $("district").addEventListener("change",()=>{fillMunis();update();});
  $("sys").addEventListener("change",()=>{$("kt").value=SYSFLAT[+$("sys").value][4];update();});
  $("zManualOn").addEventListener("change",()=>{$("zManualField").hidden=!$("zManualOn").checked;update();});
  $("copy").addEventListener("click",copySummary);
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
  return {Z,I,soil:$("soil").value,H:+$("H").value,kt:parseFloat($("kt").value),
    Ru:s[1],Ou:s[2],Os:s[3],sysName:s[0],Tray:+$("Tray").value,W:+$("Wt").value,
    place: man?"manual entry":`${MUNIS[+$("muni").value][1]}, ${dName(MUNIS[+$("muni").value][0])}`,
    occName:$("occ").selectedOptions[0].textContent, gi, shelterOn};
}
let last=null;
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
  renderSheet(p,r); renderChart(p,r);
}
function renderSheet(p,r){
  const rows=[
    ["g","Seismic hazard"],
    ["Z","Zone factor",p.place,f(p.Z,2),"4.1.4 / Annex C"],
    ["I","Importance factor",p.shelterOn&&p.gi===1?"Class II used as shelter":`Class ${["I","II","III"][p.gi]}`,f(p.I,2),"4.1.5, Table 4-4"],
    ["","Soil type","",p.soil,SOIL[p.soil].clause.replace(/^/,"")],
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
    ["g","Distribution, drift and displacement"],
    ["k","Height exponent","T ≤ 0.5 s: 1; T ≥ 2.5 s: 2; linear between",f(r.k,4),"6.3"],
    ["e","Accidental eccentricity","","±0.05 b","5.6"],
    ["δ/h","Allowable inter-story drift, ULS","0.025 / Rμ",f(r.driftU,5),"5.5.3"],
    ["δ/h","Allowable inter-story drift, SLS","",f(r.driftS,3),"5.5.3"],
    ["Δ","Allowable story displacement, ULS","0.025·H / Rμ",f(r.dispU,2)+" mm","5.5.1"],
    ["Δ","Allowable story displacement, SLS","0.006·H / Rs",f(r.dispS,2)+" mm","5.5.1"]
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
function copySummary(){
  if(!last) return;
  const {p,r}=last;
  const t=[
    "Base shear coefficient, NBC 105:2025 (Equivalent Static Method)",
    `Site: ${p.place}; Z = ${f(p.Z,2)}; soil ${p.soil}`,
    `Use: ${p.occName}; I = ${f(p.I,2)}`,
    `System: ${p.sysName}; Rμ = ${p.Ru}, Ωu = ${p.Ou}, Ωs = ${p.Os}`,
    `H = ${f(p.H,3)} m; kt = ${p.kt}; T = ${f(r.T,4)} s; k = ${f(r.k,4)}`,
    `Ch(T) = ${f(r.Ch,4)}; C(T) = ${f(r.C,4)}; Cs(T) = ${f(r.Cs,4)}`,
    `Cd(T1) ULS = ${f(r.CdU,5)}; Cd(T1) SLS = ${f(r.CdS,5)}`
  ].join("\n");
  const done=ok=>{$("toast").textContent=ok?"Copied.":"Copy was blocked. Select the table and copy it by hand.";setTimeout(()=>$("toast").textContent="",2500);};
  try{ navigator.clipboard.writeText(t).then(()=>done(true),()=>done(false)); }catch(e){ done(false); }
}
init();
