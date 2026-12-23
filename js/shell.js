"use strict";
/* Tabs inside each calculator, and the quick calculator on the home page */
window.StructuralTabs = (function(){
  function select(page, key){
    if(!page) return;
    page.dataset.tab = key;
    page.querySelectorAll(".tabs [role=tab]").forEach(tab => {
      const on = tab.dataset.tab === key;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      if(on){
        const bar = tab.parentElement;
        bar.scrollLeft = tab.offsetLeft - bar.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2;
      }
    });
    page.querySelectorAll("[data-panel]").forEach(panel => {
      panel.classList.toggle("tab-off", panel.dataset.panel !== key);
    });
  }

  // Open whichever tab holds an element, so links to a section always land on it
  function reveal(el){
    const panel = el && el.closest("[data-panel]");
    if(panel) select(panel.closest(".page-view"), panel.dataset.panel);
  }

  document.querySelectorAll(".page-view .tabs").forEach(bar => {
    const page = bar.closest(".page-view");
    const tabs = [...bar.querySelectorAll("[role=tab]")];
    bar.addEventListener("click", e => {
      const tab = e.target.closest("[role=tab]");
      if(tab) select(page, tab.dataset.tab);
    });
    bar.addEventListener("keydown", e => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if(!step) return;
      const shown = tabs.filter(t => !t.hidden);
      const next = shown[(shown.indexOf(document.activeElement) + step + shown.length) % shown.length];
      select(page, next.dataset.tab);
      next.focus();
      e.preventDefault();
    });
    select(page, tabs[0].dataset.tab);
  });

  // The footing schedule only applies to isolated footings; its tab follows the panel
  const sched = document.getElementById("fdnIsoSchedulePanel");
  if(sched){
    const page = sched.closest(".page-view");
    const tab = page.querySelector('[data-tab="schedule"]');
    const sync = () => {
      tab.hidden = sched.hidden;
      if(sched.hidden && page.dataset.tab === "schedule") select(page, "results");
    };
    new MutationObserver(sync).observe(sched, { attributes: true, attributeFilter: ["hidden"] });
    sync();
  }

  return { select, reveal };
})();

/* Home page quick calculator: drives the seismic calculator's own inputs, so there is one source of numbers */
document.addEventListener("DOMContentLoaded", () => {
  const $ = id => document.getElementById(id);
  if(!$("quick")) return;
  const pairs = [["qDistrict", "district"], ["qMuni", "muni"], ["qSoil", "soil"], ["qH", "H"]];

  function pull(){
    for(const [q, main] of pairs){
      if($(main).tagName === "SELECT" && $(q).innerHTML !== $(main).innerHTML) $(q).innerHTML = $(main).innerHTML;
      if(document.activeElement !== $(q)) $(q).value = $(main).value;
    }
    const ok = !/^Enter /.test($("warn").textContent);
    $("qU").textContent = ok ? $("cdU").textContent : "–";
    $("qS").textContent = ok ? $("cdS").textContent : "–";
    $("qNote").textContent = ok
      ? `Z = ${$("zShow").textContent}. ${$("sys").selectedOptions[0].textContent}.`
      : "Enter a height above zero.";
  }
  for(const [q, main] of pairs){
    const send = () => {
      $(main).value = $(q).value;
      $(main).dispatchEvent(new Event("input", { bubbles: true }));
      $(main).dispatchEvent(new Event("change", { bubbles: true }));
      pull();
    };
    $(q).addEventListener($(q).tagName === "SELECT" ? "change" : "input", send);
  }
  window.addEventListener("hashchange", pull);
  document.addEventListener("click", e => { if(e.target.closest('[data-route="home"]')) pull(); });
  pull();
});
