/* Helps while filling in a calculator: names the checks that fail right under the main result,
   and on a phone keeps the main result on screen while the inputs are being changed. */
(function(){
  const $ = id => document.getElementById(id);
  const pages = [...document.querySelectorAll(".page-view")].filter(page => page.querySelector(".resbox"));
  const visible = () => pages.find(page => !page.hidden);

  // Label without its clause or limit, such as "Confining Stirrup Spacing (NBC 105:2025)"
  const plain = text => text.replace(/\s*\([^()]*\)\s*$/, "").trim();

  function showFailing(page){
    const cells = [...page.querySelectorAll(".metric-cell")]
      .filter(cell => cell.querySelector(".mc-val.fail:not(#chkOverallVal)"));
    page.querySelector(".failing").hidden = !cells.length;
    page.querySelector(".failing-list").replaceChildren(...cells.map(cell => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = plain(cell.querySelector(".mc-label").textContent);
      btn.addEventListener("click", () => cell.scrollIntoView({ behavior: "smooth", block: "center" }));
      return btn;
    }));
  }

  function showLive(){
    const page = visible();
    const box = page && page.querySelector(".resbox");
    // Only while the result is still further down the page than the inputs on screen
    const below = box && box.getBoundingClientRect().top > window.innerHeight - 60;
    $("live").hidden = !below;
    if(!below) return;
    $("liveValues").replaceChildren(...[...box.children].map(part => {
      const item = document.createElement("div");
      item.append(part.querySelector(".k").cloneNode(true), part.querySelector(".v").cloneNode(true));
      item.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));
      return item;
    }));
  }

  pages.forEach(page => {
    const box = page.querySelector(".resbox");
    const failing = document.createElement("div");
    failing.className = "failing";
    failing.hidden = true;
    const list = document.createElement("div");
    list.className = "failing-list";
    failing.append("Needs a change:", list);
    box.after(failing);

    const watch = new MutationObserver(() => { showFailing(page); showLive(); });
    const what = { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["class"] };
    watch.observe(box, what);
    page.querySelectorAll(".drift-grid").forEach(grid => watch.observe(grid, what));
    showFailing(page);
  });

  $("liveGo").addEventListener("click", () => {
    visible().querySelector(".resbox").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  window.addEventListener("scroll", showLive, { passive: true });
  window.addEventListener("resize", showLive);
  document.addEventListener("pagechange", () => setTimeout(showLive));
  showLive();

  // Clicking into a number selects it, so typing replaces the old value
  document.addEventListener("focusin", e => {
    if(e.target.matches("aside input[type=number]")) setTimeout(() => e.target.select());
  });
  // Scrolling over a selected number must scroll the page, not change the number
  document.addEventListener("wheel", e => {
    if(e.target === document.activeElement && e.target.matches("input[type=number]")) e.target.blur();
  }, { passive: true });
})();
