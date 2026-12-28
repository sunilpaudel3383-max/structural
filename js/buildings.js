/* Projects: a project is named first, then every check is done inside it.
   A project holds the inputs of all seven calculators. Earlier versions called it a building,
   and the storage keys and file format keep that name so that saved work still opens. */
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
  let wanted = null;     // page to go to once a project is open

  const BLOCKED = "Not saved. This browser is blocking storage or its storage is full.";

  // Report label of each calculator, which holds the project's name
  const LABELS = {
    seismic: "projectTitle", column: "colProjectTitle", beam: "beamProjectTitle", slab: "slabProjectTitle",
    footing: "footProjectTitle", foundation: "fdnProjectTitle", wind: "windProjectTitle"
  };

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

  function relabel(from, to){
    Object.values(LABELS).forEach(id => {
      if($(id).value !== from) return;
      $(id).value = to;
      $(id).dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  // Checks whose inputs differ from the examples, apart from the report label
  function filledIn(data){
    const bare = (key, st) => {
      const copy = JSON.parse(JSON.stringify(st));
      (copy.fields || copy)[LABELS[key]] = "";
      return copy;
    };
    return CHECKS.map(([key]) => key).filter(key => !same(bare(key, data[key]), bare(key, examples[key])));
  }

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

  /* ---------- Bar, front page and project page ---------- */
  function when(iso){
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  }

  function setStatus(msg, fail = false){
    $("bldStatus").textContent = msg;
    $("bldStatus").classList.toggle("fail", fail);
  }

  const savedText = () => current.savedAt ? `Saved ${when(current.savedAt)}` : BLOCKED;

  function refresh(){
    const count = listOrEmpty().length;
    $("bldBar").hidden = route === "home" || !current;
    $("bldList").textContent = count ? `Projects (${count})` : "Projects";
    $("startList").hidden = !count;
    $("startList").textContent = `Saved projects (${count})`;
    $("startContinue").hidden = !current;
    if(!current) return;
    $("startContinue").textContent = `Continue ${current.name}`;
    const dirty = isDirty();
    $("bldSave").disabled = !dirty && Boolean(current.savedAt);
    setStatus(dirty ? "Unsaved changes" : savedText(), !dirty && !current.savedAt);
    if(route === "project") renderProject();
  }

  // Main results of a calculator, as they stand on its own page
  function results(key){
    const pairs = key === "footing"
      ? [["Footings", String(document.querySelectorAll("#footTableBody tr[data-idx]").length), ""],
         ["Size check", document.querySelector('#footTableBody [data-tot="status"]')]]
      : [...document.querySelectorAll(`#page-${key} .resbox > div`)].map(part => [part.querySelector(".k").textContent, part.querySelector(".v")]);
    return pairs.map(([label, value]) => {
      const item = el("span", "", label);
      const isNode = value instanceof Element;
      const cls = isNode ? [["ok", "ok"], ["xl-ok", "ok"], ["fail", "fail"], ["xl-fail", "fail"]].find(([name]) => value.classList.contains(name)) : null;
      item.append(el("b", cls ? cls[1] : "", isNode ? value.textContent : value));
      return item;
    });
  }

  function renderProject(){
    const done = filledIn(collect());
    $("projTitle").textContent = current.name;
    $("projSummary").textContent = `${done.length} of ${CHECKS.length} checks filled in. Open a check to enter your own values.`;
    if(done.length === CHECKS.length) $("projSummary").textContent = "All checks are filled in.";
    CHECKS.forEach(([key]) => {
      const row = $("projChecks").querySelector(`[data-route="${key}"]`);
      const isDone = done.includes(key);
      row.querySelector(".check-res").replaceChildren(...(isDone ? results(key) : [el("span", "", "Not started")]));
      row.querySelector(".check-go").textContent = isDone ? "Open" : "Start";
    });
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
    if(!current || !isDirty()) return true;
    const answer = await ask(`"${current.name}" has unsaved changes. Save them first?`, [["save", "Save"], ["drop", "Don't save"], ["", "Cancel"]]);
    if(answer === "save") return save();
    return answer === "drop";
  }

  /* ---------- Save, open, new ---------- */
  async function save(asCopy = false){
    let name = nameNow();
    if(!name){
      if($("bldDialog").open) $("bldDialog").close();
      $("bldName").focus();
      setStatus("Enter a project name first.", true);
      return false;
    }
    if(asCopy && name === current.name) name = `${name} (copy)`;
    try{
      const list = readAll();
      const id = asCopy ? newId() : current.id;
      const at = list.findIndex(b => b.id === id);
      if(at >= 0 && list[at].savedAt !== current.savedAt){
        const answer = await ask(`"${list[at].name}" was changed in another tab. Replace that version with this one?`,
          [["replace", "Replace"], ["", "Cancel"]]);
        if(answer !== "replace") return false;
      }
      if(name !== current.name) relabel(current.name, name);
      const data = collect();
      const record = { id, name, savedAt: new Date().toISOString(), checked: filledIn(data), data };
      writeAll([record, ...readAll().filter(b => b.id !== id)]);
      current = record;
      clean = data;
      $("bldName").value = name;
      remember(id);
      refresh();
      return true;
    }catch{
      setStatus(BLOCKED, true);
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
    enter();
  }

  // Goes on to the page that was asked for before a project was open
  function enter(){
    const page = wanted || "project";
    if($("bldDialog").open) $("bldDialog").close();
    openPage(page);
  }

  async function start(input){
    const name = input.value.trim();
    if(!name){
      input.focus();
      return;
    }
    const twin = listOrEmpty().find(b => b.name.toLowerCase() === name.toLowerCase());
    if(twin){
      const answer = await ask(`You already have a project named "${twin.name}".`,
        [["open", "Open it"], ["new", "Start another"], ["", "Cancel"]]);
      if(answer === "open"){
        input.value = "";
        return open(twin.id);
      }
      if(answer !== "new") return;
    }
    if(!await mayLeave()) return;
    input.value = "";
    apply(null);
    relabel("", name);
    // Without storage the checks still work, and the bar says that the project is not saved
    show({ id: newId(), name, savedAt: "", checked: [], data: collect() });
    await save();
    enter();
  }

  async function remove(id){
    const record = listOrEmpty().find(b => b.id === id);
    if(!record) return renderList();
    const answer = await ask(`Delete "${record.name}"? This can't be undone.`, [["delete", "Delete"], ["", "Cancel"]]);
    if(answer !== "delete") return;
    try{
      writeAll(readAll().filter(b => b.id !== id));
    }catch{
      return setMsg("Could not delete the project.", true);
    }
    if(current && current.id === id){
      current = null;
      remember(null);
      openPage("home");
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
    a.download = `${record.name.replace(/[^\p{L}\p{N}._ -]+/gu, "_").trim() || "project"}.json`;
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
      return setMsg(`"${file.name}" is not a project file from this site.`, true);
    }
    const record = {
      id: newId(),
      name: String(b.name || "Project").slice(0, 100),
      savedAt: Number.isNaN(Date.parse(b.savedAt)) ? new Date().toISOString() : b.savedAt,
      checked: Array.isArray(b.checked) ? b.checked : [],
      data: b.data
    };
    try{
      writeAll([record, ...readAll()]);
    }catch{
      return setMsg(BLOCKED, true);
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
      setMsg("The saved projects can't be read in this browser.", true);
    }
    if(!list.length){
      $("bldRows").replaceChildren(el("p", "hint", "No saved projects yet."));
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

  function showList(){
    renderList();
    $("bldDialog").showModal();
  }

  // Asked by setActivePage before it leaves the front page
  function ready(page){
    if(current) return true;
    if(!$("bldDialog").open) showList();
    wanted = page;
    setMsg("Name a project or open a saved one. Every check is done inside a project.");
    $("bldNewName").focus();
    return false;
  }

  /* ---------- Start ---------- */
  $("bldSave").addEventListener("click", () => save());
  $("bldCopy").addEventListener("click", () => save(true));
  $("bldList").addEventListener("click", showList);
  $("startList").addEventListener("click", showList);
  $("startForm").addEventListener("submit", e => { e.preventDefault(); start($("startName")); });
  $("bldNewForm").addEventListener("submit", e => { e.preventDefault(); start($("bldNewName")); });
  $("bldDialog").addEventListener("close", () => { wanted = null; });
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

  // The project page shows the same calculators as the front page
  $("projChecks").replaceChildren(...[...document.querySelectorAll("#calculators .tool")].map(tile => {
    const row = el("a", "check-row");
    row.href = tile.getAttribute("href");
    row.dataset.route = tile.dataset.route;
    const text = el("div");
    text.append(el("h2", "", tile.querySelector("h3").textContent), el("p", "", tile.querySelector("span").textContent));
    const photo = tile.querySelector("img").cloneNode();
    photo.alt = "";
    row.append(photo, text, el("div", "check-res"), el("span", "check-go"));
    row.addEventListener("click", e => { e.preventDefault(); openPage(row.dataset.route); });
    return row;
  }));

  let last = null;
  try{ last = localStorage.getItem(CURRENT_KEY); }catch{ /* storage blocked */ }
  const record = last && listOrEmpty().find(b => b.id === last);
  if(record) show(record);
  else refresh();

  window.Projects = { ready };
  // A link straight to a calculator, before any project is open
  if(!current && route !== "home"){
    const page = route;
    setActivePage("home");
    ready(page);
  }
})();
