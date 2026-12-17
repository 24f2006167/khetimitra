// Landing page. The only model call here is the "Try it right here" box, which uses the
// same /api/analyse endpoint as the app (Param 2 Embedding). The hero demo shows results
// measured earlier with Param 2 Embedding; "Proof" and the threshold slider replay
// evaluation/results.json; the map draws stored vectors (no model call).
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(pointer: fine)").matches;

  // ---------- language ----------
  const sel = $("#ui-lang");
  sel.innerHTML = LANGS.map(([c, n]) => `<option value="${c}" lang="${c}">${n}</option>`).join("");
  sel.value = UI_LANG;
  sel.addEventListener("change", () => setLang(sel.value));
  const heroTitle = () => { $("#hero-title").innerHTML = t("hero.title", { word: $("#rotator").outerHTML }); };

  // ---------- header, progress bar ----------
  const top = $("#l-top"), bar = $("#progress");
  const onScroll = () => {
    top.classList.toggle("solid", scrollY > 40);
    const h = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${h > 0 ? scrollY / h : 0})`;
  };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  // ---------- hero: rotator, spotlight, tilt, magnetic buttons ----------
  const WORDS = [["किसान", "hi"], ["விவசாயி", "ta"], ["రైతు", "te"], ["ਕਿਸਾਨ", "pa"], ["ખેડૂત", "gu"], ["ರೈತ", "kn"], ["କୃଷକ", "or"], ["কৃষক", "bn"], ["शेतकरी", "mr"], ["കർഷകൻ", "ml"], ["farmer", "en"]];
  let wi = 0;
  if (!reduce) setInterval(() => {
    const el = $("#rotator"); el.classList.add("out");
    setTimeout(() => { wi = (wi + 1) % WORDS.length; el.textContent = WORDS[wi][0]; el.lang = WORDS[wi][1]; el.classList.remove("out"); }, 350);
  }, 2200);

  const hero = $("#hero");
  if (fine && !reduce) {
    hero.addEventListener("pointermove", (e) => {
      const r = hero.getBoundingClientRect();
      hero.style.setProperty("--mx", `${e.clientX - r.left}px`);
      hero.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
    document.querySelectorAll(".tilt").forEach((card) => {
      card.addEventListener("pointermove", (e) => {
        const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        card.style.transform = `perspective(900px) rotateY(${x * 6}deg) rotateX(${-y * 6}deg)`;
      });
      card.addEventListener("pointerleave", () => { card.style.transform = ""; });
    });
    document.querySelectorAll(".magnetic").forEach((b) => {
      b.addEventListener("pointermove", (e) => {
        const r = b.getBoundingClientRect();
        b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.18}px, ${(e.clientY - r.top - r.height / 2) * 0.25}px)`;
      });
      b.addEventListener("pointerleave", () => { b.style.transform = ""; });
    });
  }

  // demo: replay, and let people click a message to highlight its path
  const demo = $("#demo");
  const play = () => { demo.classList.remove("play"); void demo.offsetWidth; demo.classList.add("play"); };
  if (!reduce) { play(); setInterval(() => { if (!document.hidden && !demo.matches(":hover")) play(); }, 7000); }
  demo.querySelectorAll(".dmsg").forEach((m, i) => m.addEventListener("click", () => {
    demo.querySelectorAll(".dmsg").forEach((x) => x.classList.toggle("on", x === m));
    demo.querySelectorAll(".demo-funnel path").forEach((p, j) => p.classList.toggle("on", j === i));
    demo.classList.add("focus");
  }));

  // ---------- live try (real /api/analyse call) ----------
  const EXAMPLES = [
    ["mr", "माझ्या कापसाच्या बोंडात गुलाबी अळी दिसत आहे, काय करू?"],
    ["kn", "ಟೊಮೆಟೊ ಗಿಡದ ಎಲೆಗಳು ಸುರುಳಿಯಾಗಿ ಹಳದಿಯಾಗುತ್ತಿವೆ, ಏನು ಮಾಡಲಿ?"],
    ["te", "డీలర్ యూరియాను ఎమ్మార్పీ కంటే ఎక్కువ ధరకు అమ్ముతున్నాడు."],
    ["hi", "रामपुर में नहर का पानी तीन हफ़्ते से बंद है, धान सूख रहा है।"],
    ["en", "How do I check if my PM-KISAN money has come?"],
  ];
  const chips = $("#l-try-chips"), input = $("#l-try-text"), out = $("#l-try-out");
  const renderChips = () => {
    chips.innerHTML = EXAMPLES.map(([l, s], i) => `<button type="button" class="chip" data-i="${i}"><span class="chip-lang">${esc(t("ln." + l))}</span> <span lang="${l}">${esc(s.length > 46 ? s.slice(0, 44) + "…" : s)}</span></button>`).join("");
  };
  chips.addEventListener("click", (e) => { const b = e.target.closest(".chip"); if (!b) return; input.value = EXAMPLES[b.dataset.i][1]; ask(); });
  $("#l-try-form").addEventListener("submit", (e) => { e.preventDefault(); ask(); });
  let lastTry = null;
  async function ask() {
    const text = input.value.trim(); if (text.length < 2) { input.focus(); return; }
    const btn = $("#l-try-go"); btn.disabled = true; btn.firstElementChild.textContent = t("l.try.busy");
    out.innerHTML = `<div class="l-try-skel"><i></i><i></i><i></i></div>`;
    try {
      const r = await fetch("/api/analyse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.detail);
      lastTry = d; renderTry();
    } catch { out.innerHTML = `<p class="l-try-err">${esc(t("l.try.err"))}</p>`; }
    finally { btn.disabled = false; btn.firstElementChild.textContent = t("l.try.go"); }
  }
  function renderTry() {
    const d = lastTry; if (!d) return;
    const a = d.advisories[0], dep = d.departments[0], isQ = d.intent === "question";
    const deptName = I18N.en["dept." + dep.id] ? t("dept." + dep.id) : dep.name;
    out.innerHTML = `<div class="l-try-res">
      <div class="l-try-kind ${isQ ? "q" : "c"}">${esc(t(isQ ? "l.try.kind.q" : "l.try.kind.c"))} · ${Math.round(d.confidence * 100)}%</div>
      <article class="l-try-card ${isQ ? "lead" : ""}"><small>${esc(t("l.try.advice"))} · ${a.score.toFixed(2)}</small><h3 lang="${a.lang}">${esc(a.title)}</h3><p lang="${a.lang}">${esc(a.text)}</p>
        <span class="tag">${esc(t("adv.written", { lang: t("ln." + a.lang) }))}</span> <span class="tag">${esc(t("adv.source", { s: a.source }))}</span></article>
      <article class="l-try-card ${isQ ? "" : "lead"}"><small>${esc(t("l.try.dept"))}</small><h3>${esc(deptName)}</h3><p class="muted">“${esc(dep.evidence)}”</p></article>
      <a class="l-try-more" href="/app">${esc(t("l.try.full"))}</a></div>`;
  }

  // ---------- meaning map preview (stored vectors, no model call) ----------
  const svg = $("#l-map-svg"), tip = $("#l-map-tip");
  let mapPts = [];
  const NS = "http://www.w3.org/2000/svg";
  function drawMap() {
    if (!mapPts.length) return;
    svg.innerHTML = `<defs><radialGradient id="lg"><stop offset="0" stop-color="#f2a93b" stop-opacity=".5"/><stop offset="1" stop-color="#f2a93b" stop-opacity="0"/></radialGradient></defs>
      <line x1="300" y1="20" x2="300" y2="400" class="ax"/><line x1="20" y1="210" x2="580" y2="210" class="ax"/>`;
    mapPts.forEach((p, i) => {
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", `pt ${p.kind}`); g.setAttribute("tabindex", "0");
      g.style.setProperty("--d", `${(i % 7) * -0.9}s`);
      const x = 300 + p.x * 260, y = 210 - p.y * 180;
      g.innerHTML = p.kind === "advice"
        ? `<circle cx="${x}" cy="${y}" r="9"/><text x="${x}" y="${y + 3.5}">${p.lang === "hi" ? "हि" : "EN"}</text>`
        : `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" rx="2" transform="rotate(45 ${x} ${y})"/>`;
      const show = () => {
        svg.querySelectorAll(".pt.on").forEach((n) => n.classList.remove("on")); g.classList.add("on");
        tip.innerHTML = `<small>${esc(p.kind === "advice" ? t("map.tipAdv", { lang: t("ln." + p.lang) }) : t("map.tipC", { id: p.id }))}</small><strong>${esc(p.label)}</strong>`;
      };
      g.addEventListener("pointerenter", show); g.addEventListener("focus", show); g.addEventListener("click", show);
      svg.appendChild(g);
    });
  }
  fetch("/api/map").then((r) => r.json()).then((p) => { mapPts = p; drawMap(); }).catch(() => {});

  // ---------- evaluation: proof cards + threshold slider ----------
  let evaluation = null, threshold = 0.84;
  const parse = (s) => { const m = /(\d+)\/(\d+) \((\d+)%\)/.exec(s || ""); return m ? { ok: +m[1], n: +m[2], p: +m[3] } : null; };
  const PICK = [[3, "same, non-english questions only"], [4, "complaint sent to right department"], [5, "repeat complaint: right earlier complaint found"]];
  function proof() {
    if (!evaluation) return;
    $("#proof-sub").textContent = t("l.r.sub", { n: evaluation.n, l: evaluation.languages });
    const byTask = Object.fromEntries(evaluation.tasks.map((x) => [x.task.toLowerCase(), x]));
    $("#proof-grid").innerHTML = PICK.map(([i, key]) => {
      const x = byTask[key]; if (!x) return "";
      const a = parse(x.param2), b = parse(x.keyword);
      return `<article class="card l-card proof"><div class="proof-num" data-to="${a.p}">${countUp.seen ? a.p : 0}%</div><h3>${esc(t("task." + i))}</h3>
        <div class="proof-bars"><span class="pb p2" style="--w:${a.p}%"></span><span class="pb kw" style="--w:${b.p}%"></span></div>
        <p class="proof-vs">${esc(t("l.r.vs", { n: b.p + "%" }))}</p></article>`;
    }).join("");
    if (countUp.seen) $("#proof-grid").classList.add("go"); else countUp();
    const c = byTask["same, non-english questions only"], dp = byTask["complaint sent to right department"];
    if (c) $('[data-kpi="cross"]').textContent = parse(c.param2).p + "%";
    if (dp) $('[data-kpi="dept"]').textContent = parse(dp.param2).p + "%";
    slider();
  }
  function countUp() {
    const grid = $("#proof-grid");
    new IntersectionObserver((es, o) => {
      if (!es.some((e) => e.isIntersecting)) return;
      countUp.seen = true; o.disconnect(); grid.classList.add("go");
      grid.querySelectorAll("[data-to]").forEach((el) => {
        const to = +el.dataset.to, t0 = performance.now();
        const step = (now) => { const k = Math.min(1, (now - t0) / 1000); el.textContent = Math.round(to * (1 - (1 - k) ** 3)) + "%"; if (k < 1) requestAnimationFrame(step); };
        reduce ? (el.textContent = to + "%") : requestAnimationFrame(step);
      });
    }, { threshold: 0.3 }).observe(grid);
  }
  const range = $("#sl-range");
  function slider() {
    const sw = evaluation?.threshold_sweep; if (!sw) return;
    range.max = sw.length - 1;
    const ours = sw.findIndex((s) => Math.abs(s.threshold - threshold) < 1e-6);
    if (!slider.init) { range.value = ours; slider.init = true; }
    $("#sl-ticks").innerHTML = sw.map((s, i) => `<span class="${i === ours ? "ours" : ""}">${s.threshold.toFixed(2)}${i === ours ? `<em>${esc(t("l.sl.ours"))}</em>` : ""}</span>`).join("");
    const s = sw[+range.value];
    $("#sl-val").textContent = s.threshold.toFixed(2);
    $("#sl-caught").textContent = `${s.caught}/${s.repeats}`;
    $("#sl-fa").textContent = `${s.false_alarms}/${s.new}`;
    $("#sl-caught-bar").style.width = `${100 * s.caught / s.repeats}%`;
    $("#sl-fa-bar").style.width = `${Math.max(2, 100 * s.false_alarms / s.new)}%`;
    $("#l-slider").classList.toggle("best", +range.value === ours);
  }
  range.addEventListener("input", slider);
  fetch("/api/meta").then((r) => r.json()).then((m) => { evaluation = m.evaluation; threshold = m.threshold; proof(); }).catch(() => {});

  // ---------- reveal on scroll ----------
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.1 });
  document.querySelectorAll(".reveal").forEach((el) => io.observe(el));

  function localize() { applyI18n(); heroTitle(); renderChips(); proof(); renderTry(); if (mapPts.length) tip.innerHTML = ""; }
  window.addEventListener("km:lang", localize);
  localize();

  // Deep links (/#engineered): scroll again once the dynamic sections have their final height.
  if (location.hash.length > 1) setTimeout(() => {
    const target = document.getElementById(location.hash.slice(1));
    if (target) { target.classList.add("in"); target.scrollIntoView({ behavior: "instant", block: "start" }); }
  }, 600);
})();
