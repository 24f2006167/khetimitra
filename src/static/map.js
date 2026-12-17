// The meaning map: every advisory and complaint drawn where Param 2 Embedding puts it.
// Positions come from /api/map (a 2-D projection of stored vectors, computed on the
// server with plain linear algebra). Listens for "km:result" and "km:filed" events.

(() => {
  const NS = "http://www.w3.org/2000/svg";
  const root = document.getElementById("meaning-map");
  if (!root) return;
  const tip = document.getElementById("map-tip");
  const W = 1000, H = 560, PAD = 54;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sx = (x) => PAD + (x + 1) / 2 * (W - 2 * PAD);
  const sy = (y) => PAD + (1 - (y + 1) / 2) * (H - 2 * PAD); // advice (y > 0) at the top
  const LANG_MARK = { en: "EN", hi: "हि" };

  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Map of advisories and complaints placed by meaning");
  svg.innerHTML = `
    <defs>
      <radialGradient id="glow"><stop offset="0" stop-color="#d99a1e" stop-opacity=".55"/><stop offset="1" stop-color="#d99a1e" stop-opacity="0"/></radialGradient>
      <pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="#ece5d6" stroke-width="1"/></pattern>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#grid)" rx="14"/>
    <line x1="${W / 2}" y1="24" x2="${W / 2}" y2="${H - 24}" class="axis"/>
    <line x1="24" y1="${H / 2}" x2="${W - 24}" y2="${H / 2}" class="axis"/>
    <text x="30" y="${H / 2 - 10}" class="axis-label" data-i18n="map.left">← Schemes, money &amp; services</text>
    <text x="${W - 30}" y="${H / 2 - 10}" class="axis-label" text-anchor="end" data-i18n="map.right">Crops, pests &amp; diseases →</text>
    <text x="${W / 2 + 10}" y="34" class="axis-label" data-i18n="map.up">↑ Advice</text>
    <text x="${W / 2 + 10}" y="${H - 26}" class="axis-label" data-i18n="map.down">↓ Complaints</text>
    <g class="links"></g><g class="pts"></g><g class="query"></g>`;
  root.appendChild(svg);
  applyI18n(svg);
  const gPts = svg.querySelector(".pts"), gLinks = svg.querySelector(".links"), gQuery = svg.querySelector(".query");
  let points = [], byId = {}, nodeById = {}, lastQuery = null;

  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    parent?.appendChild(e);
    return e;
  }

  function showTip(evt, html) {
    tip.innerHTML = html; tip.hidden = false;
    const r = root.getBoundingClientRect();
    const x = Math.min(evt.clientX - r.left + 14, r.width - 270);
    tip.style.left = `${Math.max(8, x)}px`; tip.style.top = `${evt.clientY - r.top + 14}px`;
  }
  const hideTip = () => { tip.hidden = true; };

  function draw() {
    gPts.innerHTML = "";
    byId = {}; nodeById = {};
    points.forEach((p, i) => {
      byId[p.id] = p;
      const g = el("g", { class: `pt ${p.kind}`, transform: `translate(${sx(p.x)},${sy(p.y)})`, tabindex: 0, style: `--d:${i * 18}ms` }, gPts);
      nodeById[p.id] = g;
      if (p.kind === "advice") {
        el("circle", { r: 15 }, g);
        const t = el("text", { "text-anchor": "middle", dy: "4.5" }, g); t.textContent = LANG_MARK[p.lang] || p.lang;
      } else {
        el("rect", { x: -9, y: -9, width: 18, height: 18, rx: 4, transform: "rotate(45)" }, g);
      }
      const html = p.kind === "advice"
        ? `<small>${esc(t("map.tipAdv", { lang: langName(p.lang) }))}</small><strong>${esc(p.label)}</strong>`
        : `<small>${esc(t("map.tipC", { id: p.id }))}${p.village ? " · " + esc(p.village) : ""}</small><strong>${esc(p.label)}</strong>`;
      g.addEventListener("pointermove", (e) => showTip(e, html));
      g.addEventListener("pointerleave", hideTip);
      g.addEventListener("focus", () => { const b = g.getBoundingClientRect(); showTip({ clientX: b.x + b.width, clientY: b.y + b.height }, html); });
      g.addEventListener("blur", hideTip);
    });
    if (lastQuery) placeQuery(lastQuery, false);
  }

  function placeQuery(q, animate = true) {
    lastQuery = q;
    gQuery.innerHTML = ""; gLinks.innerHTML = "";
    const qx = sx(q.x), qy = sy(q.y);
    q.near.forEach((id, i) => {
      const p = byId[id]; if (!p) return;
      const line = el("line", { x1: qx, y1: qy, x2: sx(p.x), y2: sy(p.y), class: `link ${i === 0 ? "best" : ""} ${p.kind}` }, gLinks);
      if (animate) { const len = Math.hypot(sx(p.x) - qx, sy(p.y) - qy); line.style.strokeDasharray = len; line.style.strokeDashoffset = len; line.style.animationDelay = `${300 + i * 120}ms`; line.classList.add("draw"); }
    });
    el("circle", { cx: qx, cy: qy, r: 46, fill: "url(#glow)", class: "halo" }, gQuery);
    const g = el("g", { class: `you ${animate ? "drop" : ""}`, transform: `translate(${qx},${qy})` }, gQuery);
    el("circle", { r: 13 }, g);
    const star = el("text", { "text-anchor": "middle", dy: "5" }, g); star.textContent = "★";
    const lab = el("text", { x: 0, y: -22, "text-anchor": "middle", class: "you-label" }, g); lab.textContent = t("map.you");
    Object.values(nodeById).forEach((n) => n.classList.remove("hit"));
    q.near.forEach((id) => nodeById[id]?.classList.add("hit"));
    document.getElementById("map-caption").innerHTML =
      t("map.landed", { t: `<strong>${esc(byId[q.near[0]]?.label || "")}</strong>` });
  }

  async function load() {
    try { points = await (await fetch("/api/map")).json(); draw(); } catch { /* map is optional */ }
  }
  window.addEventListener("km:result", (e) => { if (e.detail?.map) placeQuery(e.detail.map); });
  window.addEventListener("km:filed", load);
  window.addEventListener("km:lang", () => { if (lastQuery) placeQuery(lastQuery, false); });
  load();
})();
