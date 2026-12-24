/* Saves the inputs of all seven calculators as one named building, and loads them again. */
(function(){
  const $ = id => document.getElementById(id);
  const STORE_KEY = "structural_tools_buildings_v1";
  const CURRENT_KEY = "structural_tools_current_building_v1";
  const FILE_KIND = "structural-tools-building";

  const CHECKS = [
    ["seismic", "Seismic", window.SeismicCalc],
    ["column", "Column", window.ColumnCalc],
    ["beam", "Beam", window.BeamCalc],
    ["slab", "Slab", window.SlabCalc],
    ["footing", "Footing", window.FootingCalc],
    ["foundation", "Foundation", window.FoundationCalc],
    ["wind", "Wind load", window.WindCalc]
  ];

  let current = null;    // saved record that is open, or null
  let clean = {};        // inputs as last saved, loaded or started
  let examples = {};     // inputs every calculator opens with
  let route = "home";

  /* ---------- Calculators ---------- */
  const collect = () => Object.fromEntries(CHECKS.map(([key, , calc]) => [key, calc.getState()]));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function apply(data){
    // Start from the examples, so nothing is left over from the building that was open before
    CHECKS.forEach(([key, , calc]) => {
      calc.resetState();
      if(data && data[key]) calc.setState(data[key]);
    });
  }

  const nameNow = () => $("bldName").value.trim();
  const isDirty = () => !same(collect(), clean) || (current !== null && nameNow() !== current.name);

  /* ---------- Storage ---------- */
  // Throws if the stored list can't be read, so that a save never replaces it
  function readAll(){
    const raw = localStorage.getItem(STORE_KEY);
    if(!raw) return [];
    const list = JSON.parse(raw);
    if(!Array.isArray(list)) throw new Error("Unreadable list");
    return list;
  }

  function writeAll(list){
    localStorage.setItem(STORE_KEY, JSON.stringify(list));
  }

  function remember(id){
    try{
      if(id) localStorage.setItem(CURRENT_KEY, id);
      else localStorage.removeItem(CURRENT_KEY);
    }catch{
      // only decides which building opens on the next visit
    }
  }

  function listOrEmpty(){
    try{ return readAll(); }catch{ return []; }
  }

  const newId = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

  /* ---------- Bar ---------- */
  function when(iso){
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  }

  function setStatus(msg, fail = false){
    $("bldStatus").textContent = msg;
    $("bldStatus").classList.toggle("fail", fail);
  }

  function refresh(){
    const count = listOrEmpty().length;
    $("bldBar").hidden = route === "home" && count === 0;
    $("bldList").textContent = count ? `Saved buildings (${count})` : "Saved buildings";
    $("bldSave").textContent = current ? "Save changes" : "Save building";
    $("bldCopy").hidden = !current;
    $("bldNew").hidden = !current;
    if(current) setStatus(isDirty() ? "Unsaved changes" : `Saved ${when(current.savedAt)}`);
    else setStatus("");
  }

  /* ---------- Questions ---------- */
  function ask(text, options){
    const dlg = $("bldAsk");
    $("bldAskText").textContent = text;
    $("bldAskBtns").replaceChildren(...options.map(([value, label], i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = i ? "btn ghost" : "btn";
      btn.textContent = label;
      btn.addEventListener("click", () => dlg.close(value));
      return btn;
    }));
    dlg.returnValue = "";
    dlg.showModal();
    return new Promise(resolve => dlg.addEventListener("close", () => resolve(dlg.returnValue), { once: true }));
  }

  // True when it is fine to replace what is on screen
  async function mayLeave(){
    if(!isDirty()) return true;
    const what = current ? `"${current.name}" has unsaved changes.` : "The inputs on screen are not saved as a building.";
    const answer = await ask(`${what} Save them first?`, [["save", "Save"], ["drop", "Don't save"], ["", "Cancel"]]);
    if(answer === "save") return save();
    return answer === "drop";
  }

  /* ---------- Save, open, new ---------- */
  async function save(asCopy = false){
    let name = nameNow();
    if(!name){
      if($("bldDialog").open) $("bldDialog").close();
      $("bldName").focus();
      setStatus("Enter a building name first.", true);
      return false;
    }
    if(asCopy && name === current.name) name = `${name} (copy)`;
    try{
      const list = readAll();
      const id = current && !asCopy ? current.id : newId();
      const at = list.findIndex(b => b.id === id);
      if(at >= 0 && list[at].savedAt !== current.savedAt){
        const answer = await ask(`"${list[at].name}" was changed in another tab. Replace that version with this one?`,
          [["replace", "Replace"], ["", "Cancel"]]);
        if(answer !== "replace") return false;
      }
      const data = collect();
      const record = {
        id, name, savedAt: new Date().toISOString(),
        page: route === "home" ? (current?.page || "seismic") : route,
        checked: CHECKS.filter(([key]) => !same(data[key], examples[key])).map(([key]) => key),
        data
      };
      writeAll([record, ...readAll().filter(b => b.id !== id)]);
      current = record;
      clean = data;
      $("bldName").value = name;
      remember(id);
      refresh();
      return true;
    }catch{
      setStatus("Not saved. This browser is blocking storage or its storage is full.", true);
      return false;
    }
  }

  function show(record){
    apply(record.data);
    current = record;
    clean = collect();
    $("bldName").value = record.name;
    remember(record.id);
    refresh();
  }

  async function open(id){
    if(!await mayLeave()) return;
    const record = listOrEmpty().find(b => b.id === id);
    if(!record) return renderList();
    show(record);
    $("bldDialog").close();
    if(route === "home"){
      const page = CHECKS.some(([key]) => key === record.page) ? record.page : "seismic";
      document.querySelector(`#topNav a[data-route="${page}"]`).click();
    }
  }

  async function startNew(){
    if(!await mayLeave()) return;
    apply(null);
    current = null;
    clean = collect();
    $("bldName").value = "";
    remember(null);
    refresh();
    $("bldName").focus();
  }

  async function remove(id){
    const record = listOrEmpty().find(b => b.id === id);
    if(!record) return renderList();
    const answer = await ask(`Delete "${record.name}"? This can't be undone.`, [["delete", "Delete"], ["", "Cancel"]]);
    if(answer !== "delete") return;
    try{
      writeAll(readAll().filter(b => b.id !== id));
    }catch{
      return setMsg("Could not delete the building.", true);
    }
    if(current && current.id === id){
      // The inputs stay on screen, as a building that is not saved
      current = null;
      remember(null);
    }
    refresh();
    renderList();
  }

  /* ---------- Files ---------- */
  function download(id){
    const record = listOrEmpty().find(b => b.id === id);
    if(!record) return renderList();
    const { id: _id, ...rest } = record;
    const blob = new Blob([JSON.stringify({ kind: FILE_KIND, version: 1, ...rest }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${record.name.replace(/[^\p{L}\p{N}._ -]+/gu, "_").trim() || "building"}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function addFile(file){
    let b;
    try{
      b = JSON.parse(await file.text());
    }catch{
      b = null;
    }
    const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
    if(!isObject(b) || b.kind !== FILE_KIND || !isObject(b.data)){
      return setMsg(`"${file.name}" is not a building file from this site.`, true);
    }
    const record = {
      id: newId(),
      name: String(b.name || "Building").slice(0, 100),
      savedAt: Number.isNaN(Date.parse(b.savedAt)) ? new Date().toISOString() : b.savedAt,
      page: String(b.page || "seismic"),
      checked: Array.isArray(b.checked) ? b.checked : [],
      data: b.data
    };
    try{
      writeAll([record, ...readAll()]);
    }catch{
      return setMsg("Not added. This browser is blocking storage or its storage is full.", true);
    }
    refresh();
    renderList();
    setMsg(`Added "${record.name}".`);
  }

  /* ---------- List ---------- */
  function setMsg(msg, fail = false){
    $("bldMsg").textContent = msg;
    $("bldMsg").classList.toggle("fail", fail);
  }

  function el(tag, cls, text){
    const node = document.createElement(tag);
    if(cls) node.className = cls;
    if(text) node.textContent = text;
    return node;
  }

  function renderList(){
    setMsg("");
    let list = [];
    try{
      list = readAll();
    }catch{
      setMsg("The saved buildings can't be read in this browser.", true);
    }
    if(!list.length){
      $("bldRows").replaceChildren(el("p", "hint", "No saved buildings yet. Enter a name in the Building box, then select Save building."));
      return;
    }
    $("bldRows").replaceChildren(...list.map(b => {
      const row = el("div", "bld-row");
      const info = el("div");
      const names = CHECKS.filter(([key]) => (b.checked || []).includes(key)).map(([, label]) => label);
      info.append(
        el("b", "", b.name),
        el("p", "hint", `Saved ${when(b.savedAt)}${current && current.id === b.id ? ", open now" : ""}`),
        el("p", "hint", names.length ? `Filled in: ${names.join(", ")}` : "Example values only")
      );
      const actions = el("div", "bld-actions");
      [["Open", open, "btn"], ["Download", download, "btn ghost"], ["Delete", remove, "btn ghost"]].forEach(([label, run, cls]) => {
        const btn = el("button", cls, label);
        btn.type = "button";
        btn.setAttribute("aria-label", `${label} ${b.name}`);
        btn.addEventListener("click", () => run(b.id));
        actions.append(btn);
      });
      row.append(info, actions);
      return row;
    }));
  }

  /* ---------- Start ---------- */
  $("bldSave").addEventListener("click", () => save());
  $("bldCopy").addEventListener("click", () => save(true));
  $("bldNew").addEventListener("click", startNew);
  $("bldList").addEventListener("click", () => { renderList(); $("bldDialog").showModal(); });
  $("bldClose").addEventListener("click", () => $("bldDialog").close());
  $("bldImport").addEventListener("click", () => $("bldFile").click());
  $("bldFile").addEventListener("change", async e => {
    const [file] = e.target.files;
    if(file) await addFile(file);
    e.target.value = "";
  });
  $("bldName").addEventListener("keydown", e => { if(e.key === "Enter") save(); });

  // Buttons inside the calculators change inputs too, so look again after any click or edit
  const recheck = e => {
    if(e.target.closest(".page-view") || e.target === $("bldName")) setTimeout(refresh);
  };
  ["input", "change", "click"].forEach(type => document.addEventListener(type, recheck));
  document.addEventListener("pagechange", e => { route = e.detail; refresh(); });
  document.addEventListener("footingloaded", () => { clean.footing = window.FootingCalc.getState(); refresh(); });
  window.addEventListener("storage", e => { if(e.key === STORE_KEY) refresh(); });
  window.addEventListener("beforeunload", e => { if(current && isDirty()) e.preventDefault(); });

  const page = document.querySelector(".page-view:not([hidden])");
  if(page) route = page.id.replace("page-", "");

  const onScreen = collect();
  CHECKS.forEach(([key, , calc]) => {
    if(key === "footing"){ examples[key] = calc.exampleState(); return; }
    calc.resetState();
    examples[key] = calc.getState();
    calc.setState(onScreen[key]);
  });
  clean = collect();

  let last = null;
  try{ last = localStorage.getItem(CURRENT_KEY); }catch{ /* storage blocked */ }
  const record = last && listOrEmpty().find(b => b.id === last);
  if(record) show(record);
  else refresh();
})();
