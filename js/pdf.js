"use strict";
/* Save any report sheet as an A4 PDF with real, selectable text.
   The sheet is laid out off screen at page width, then every text run, line and fill is drawn at its measured place. */
(function(){
  const PX = 0.2534;            // mm per CSS pixel, so 13.5px text prints at about 9.7pt
  const MARGIN = 12;            // mm
  const FOOT = 9;               // mm kept for the footer
  const PAD = 5;                // mm between the page frame and its content
  const PORTRAIT_W = (210 - 2 * (MARGIN + PAD)) / PX;
  const LANDSCAPE_W = (297 - 2 * (MARGIN + PAD)) / PX;
  const FRAME = [15, 86, 105];

  const names = {
    reportCard: "NBC105_Seismic_Report",
    colReportCard: "Column_Design_Report",
    beamReportCard: "Beam_Design_Report",
    slabReportCard: "Slab_Design_Report",
    footReportCard: "Footing_Size_Report",
    fdnReportCard: "Foundation_Design_Report",
    windReportCard: "Wind_Load_Report"
  };

  let loading = null;
  function addScript(src){
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = () => { s.remove(); reject(new Error(`Could not load ${src}`)); };
      document.head.appendChild(s);
    });
  }
  function load(){
    loading = loading || Promise.all([addScript("assets/pdf/jspdf.umd.min.js"), addScript("assets/pdf/report-fonts.js")])
      .then(() => Promise.all(Object.entries(window.REPORT_FONTS).map(([style, data]) => {
        const face = new FontFace("Report Sans", `url(data:font/ttf;base64,${data})`, {
          weight: style.startsWith("bold") ? "700" : "400",
          style: style.endsWith("italic") ? "italic" : "normal"
        });
        document.fonts.add(face);
        return face.load();
      })))
      .catch(err => { loading = null; throw err; });
    return loading;
  }

  function rgb(css){
    const m = css.match(/[\d.]+/g);
    if(!m || (m.length > 3 && +m[3] === 0)) return null;
    return m.slice(0, 3).map(Number);
  }

  /* Read the laid-out sheet into plain drawing instructions, in pixels from its top left corner */
  function measure(frame){
    const o = frame.getBoundingClientRect();
    const box = r => ({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height });
    const items = [];

    for(const el of frame.querySelectorAll("*")){
      const r = el.getBoundingClientRect();
      if(!r.width || !r.height) continue;
      const cs = getComputedStyle(el);
      const b = box(r);
      if(el.classList.contains("eq-brace")){ items.push({ type: "brace", ...b }); continue; }
      const fill = rgb(cs.backgroundColor);
      if(fill && fill.some(v => v < 255)) items.push({ type: "fill", ...b, color: fill });
      for(const [side, x1, y1, x2, y2] of [["Top", 0, 0, 1, 0], ["Bottom", 0, 1, 1, 1], ["Left", 0, 0, 0, 1], ["Right", 1, 0, 1, 1]]){
        const width = parseFloat(cs[`border${side}Width`]);
        const color = rgb(cs[`border${side}Color`]);
        if(!width || cs[`border${side}Style`] === "none" || !color) continue;
        items.push({ type: "line", y: b.y, h: b.h, x1: b.x + x1 * b.w, y1: b.y + y1 * b.h, x2: b.x + x2 * b.w, y2: b.y + y2 * b.h, width, color });
      }
    }

    const walker = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for(let node = walker.nextNode(); node; node = walker.nextNode()){
      const parent = node.parentElement;
      if(!node.data.trim() || parent.closest(".eq-brace")) continue;
      const cs = getComputedStyle(parent);
      const under = parent.closest(".doc-val,.doc-note");
      const style = {
        type: "text", size: parseFloat(cs.fontSize), color: rgb(cs.color) || [0, 0, 0],
        bold: +cs.fontWeight >= 600, italic: cs.fontStyle === "italic",
        underline: !!under && getComputedStyle(under).textDecorationLine.includes("underline")
      };
      let run = null;
      for(const word of node.data.matchAll(/\S+\s*/g)){
        // A long word can itself wrap, so fall back to single characters when it spans lines
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].trimEnd().length);
        const pieces = range.getClientRects().length > 1
          ? [...word[0]].reduce((list, ch) => { const at = list.length ? list[list.length - 1][1] + list[list.length - 1][0].length : word.index; list.push([ch, at]); return list; }, [])
          : [[word[0], word.index]];
        for(const [text, at] of pieces){
          if(!text.trim()){ if(run) run.text += " "; continue; }
          range.setStart(node, at);
          range.setEnd(node, at + text.trimEnd().length);
          const r = range.getBoundingClientRect();
          if(!r.width) continue;
          const b = box(r);
          if(run && Math.abs(run.y - b.y) < 1){ run.text += text; run.w = b.x + b.w - run.x; }
          else { run = { ...style, ...b, text }; items.push(run); }
        }
      }
    }
    return items;
  }

  /* Choose page breaks that never cut a row, and never leave a heading or table head at the foot of a page */
  function paginate(frame, pageH){
    const top = frame.getBoundingClientRect().top;
    const atoms = [...frame.querySelectorAll(".doc-header,.doc-row,.doc-sec-heading,.formula-box,.table41-wrap,tr")]
      .filter(el => el.getBoundingClientRect().height && !(el.matches("tr") && el.closest(".table41-wrap")))
      .map(el => {
        const r = el.getBoundingClientRect();
        return { el, y: r.top - top, end: r.bottom - top, keep: el.matches(".doc-sec-heading") || !!el.closest("thead") };
      });
    const total = frame.getBoundingClientRect().height;
    const pages = [{ start: 0, headH: 0 }];
    for(let i = 0; i < atoms.length; i++){
      const page = pages[pages.length - 1];
      if(atoms[i].end - page.start + page.headH <= pageH) continue;
      let k = i;
      while(k > 0 && atoms[k - 1].keep && atoms[k - 1].y > page.start) k--;
      if(atoms[k].y <= page.start) continue;
      page.end = atoms[k].y;
      const head = atoms[k].el.closest("tbody") && atoms[k].el.closest("table").tHead;
      const hr = head && head.getBoundingClientRect();
      pages.push(hr
        ? { start: atoms[k].y, headY: hr.top - top, headH: hr.height }
        : { start: atoms[k].y, headH: 0 });
      i = k - 1;
    }
    pages[pages.length - 1].end = total + 1;
    return pages;
  }

  function drawText(doc, it, x, y, scale){
    doc.setFont("ReportSans", it.bold ? (it.italic ? "bolditalic" : "bold") : (it.italic ? "italic" : "normal"));
    const text = it.text.replace(/\s+/g, " ").trimEnd();
    const glyphs = doc.getFont().metadata;
    const known = [...text].every(ch => ch === " " || glyphs.characterToGlyph(ch.codePointAt(0)) > 0);
    const baseline = y + it.h * scale * 0.81;
    if(known){
      doc.setFontSize(it.size * scale / 25.4 * 72);
      doc.setTextColor(...it.color);
      doc.text(text, x, baseline);
    } else {
      // Scripts the PDF font lacks, such as Devanagari, are drawn by the browser and placed as a picture
      const k = 4;
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil((it.w + 4) * k);
      canvas.height = Math.ceil(it.h * 1.5 * k);
      const ctx = canvas.getContext("2d");
      ctx.scale(k, k);
      ctx.font = `${it.italic ? "italic " : ""}${it.bold ? 700 : 400} ${it.size}px "Report Sans", "Noto Sans Devanagari", "Nirmala UI", sans-serif`;
      ctx.fillStyle = `rgb(${it.color.join(",")})`;
      ctx.fillText(text, 0, it.h * 1.06);
      doc.addImage(canvas.toDataURL("image/png"), "PNG", x, y - it.h * 0.25 * scale, canvas.width / k * scale, canvas.height / k * scale);
    }
    if(it.underline){
      doc.setDrawColor(...it.color);
      doc.setLineWidth(0.18);
      doc.line(x, baseline + 0.6, x + it.w * scale, baseline + 0.6);
    }
  }

  function draw(doc, it, ox, oy, scale){
    const X = v => ox + v * scale, Y = v => oy + v * scale;
    if(it.type === "fill"){
      doc.setFillColor(...it.color);
      doc.rect(X(it.x), Y(it.y), it.w * scale, it.h * scale, "F");
    } else if(it.type === "line"){
      doc.setDrawColor(...it.color);
      doc.setLineWidth(Math.max(0.12, it.width * scale * 0.7));
      doc.line(X(it.x1), Y(it.y1), X(it.x2), Y(it.y2));
    } else if(it.type === "brace"){
      const w = Math.min(it.w, 9) * scale, h = it.h * scale * 0.42;
      const x = X(it.x + it.w / 2) - w / 2, m = Y(it.y + it.h / 2);
      doc.setDrawColor(17, 24, 39);
      doc.setLineWidth(0.3);
      for(const s of [-1, 1]) doc.lines([[w * 0.9, 0, w * 0.1, s * h, w, s * h]], x, m);
    } else drawText(doc, it, X(it.x), Y(it.y), scale);
  }

  async function build(cardId){
    await load();
    const source = document.querySelector(`#${cardId} .doc-frame`);
    const frame = source.cloneNode(true);
    frame.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));
    frame.classList.add("pdf-frame");
    const host = document.createElement("div");
    host.className = "pdf-host";
    host.appendChild(frame);
    document.body.appendChild(host);

    // The sheet is always printed in its light colours. This runs in one go, so the page never repaints.
    const root = document.documentElement;
    const theme = root.getAttribute("data-theme");
    root.setAttribute("data-theme", "light");
    try {
      const over = () => Math.max(0, ...[...frame.querySelectorAll("table")].map(t => t.getBoundingClientRect().width - t.parentElement.clientWidth));
      frame.style.width = `${PORTRAIT_W}px`;
      let landscape = false, width = PORTRAIT_W;
      if(over() > 1){
        landscape = true;
        width = LANDSCAPE_W;
        frame.style.width = `${width}px`;
        const extra = over();
        if(extra > 1){ width += extra; frame.style.width = `${width}px`; }
      }
      const pageW = landscape ? 297 : 210, pageH = landscape ? 210 : 297;
      const scale = (pageW - 2 * (MARGIN + PAD)) / width;
      const bodyH = pageH - 2 * (MARGIN + PAD) - FOOT + 3;
      const items = measure(frame);
      const pages = paginate(frame, bodyH / scale);

      const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4", orientation: landscape ? "landscape" : "portrait", compress: true });
      for(const [style, data] of Object.entries(window.REPORT_FONTS)){
        doc.addFileToVFS(`${style}.ttf`, data);
        doc.addFont(`${style}.ttf`, "ReportSans", style);
      }
      const title = (source.querySelector(".doc-title")?.textContent || "Report").trim();
      doc.setProperties({ title, creator: "Structural Tools" });

      const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
      const order = { fill: 0, line: 1, brace: 2, text: 3 };
      items.sort((a, b) => order[a.type] - order[b.type]);
      pages.forEach((page, n) => {
        if(n) doc.addPage();
        const ox = MARGIN + PAD, oy = MARGIN + PAD;
        const inside = (it, from, to) => { const mid = it.y + it.h / 2; return mid >= from && mid < to; };
        for(const it of items){
          if(page.headH && inside(it, page.headY, page.headY + page.headH)) draw(doc, it, ox, oy - page.headY * scale, scale);
          if(inside(it, page.start, page.end)) draw(doc, it, ox, oy + (page.headH - page.start) * scale, scale);
        }
        doc.setDrawColor(...FRAME);
        doc.setLineWidth(0.5);
        doc.rect(MARGIN, MARGIN, pageW - 2 * MARGIN, pageH - 2 * MARGIN - FOOT + 3);
        doc.setFont("ReportSans", "normal");
        doc.setFontSize(8);
        doc.setTextColor(80, 90, 96);
        const fy = pageH - MARGIN + 0.5;
        doc.text("Structural Tools. Design aid only: verify before use.", MARGIN, fy);
        doc.text(`${date}    Page ${n + 1} of ${pages.length}`, pageW - MARGIN, fy, { align: "right" });
      });
      return doc;
    } finally {
      if(theme === null) root.removeAttribute("data-theme"); else root.setAttribute("data-theme", theme);
      host.remove();
    }
  }

  async function save(button){
    const cardId = button.dataset.pdf;
    const page = button.closest(".page-view");
    const say = msg => {
      page.querySelectorAll(".pdf-status").forEach(el => { el.textContent = msg; });
      clearTimeout(say.timer);
      say.timer = setTimeout(() => page.querySelectorAll(".pdf-status").forEach(el => { el.textContent = ""; }), 5000);
    };
    // While inputs are invalid the sheet still holds the last valid result, so do not print it
    const warning = [...page.querySelectorAll(".warn")].map(el => el.textContent.trim()).find(t => /^Enter /.test(t));
    if(warning){ say(warning); return; }
    button.disabled = true;
    say("Making the PDF…");
    try {
      const doc = await build(cardId);
      const project = document.querySelector(`#${cardId} .doc-project:not([hidden])`)?.textContent || "";
      const suffix = project.replace(/^project[^:]*:\s*/i, "").replace(/[\\/:*?"<>|\s]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60);
      const file = `${names[cardId]}${suffix ? `_${suffix}` : ""}.pdf`;
      doc.save(file);
      say(`Saved ${file}`);
    } catch(err) {
      console.error(err);
      say("The PDF could not be made. Reload the page and try again.");
    } finally {
      button.disabled = false;
    }
  }

  document.addEventListener("click", e => {
    const button = e.target.closest("[data-pdf]");
    if(button) save(button);
  });
})();
