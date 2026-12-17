// KhetiMitra front end. No AI runs in the browser: script detection below is a
// Unicode-range lookup, and all matching happens on the server via Param 2 Embedding.

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const EXAMPLES = [
  { kind: "q", lang: "Marathi", topic: "pink bollworm in cotton", text: "माझ्या कापसाच्या बोंडात गुलाबी अळी दिसत आहे, काय करू?" },
  { kind: "q", lang: "Tamil", topic: "PM-KISAN payment status", text: "பிஎம் கிசான் பணம் வந்ததா என்று எப்படி பார்ப்பது?" },
  { kind: "q", lang: "Punjabi", topic: "sowing without burning straw", text: "ਝੋਨੇ ਦੀ ਪਰਾਲੀ ਨੂੰ ਸਾੜੇ ਬਿਨਾਂ ਖੇਤ ਕਿਵੇਂ ਤਿਆਰ ਕਰੀਏ?" },
  { kind: "c", lang: "Hindi", topic: "canal water stopped", text: "रामपुर में नहर का पानी तीन हफ़्ते से बंद है, धान सूख रहा है।" },
  { kind: "c", lang: "Telugu", topic: "urea sold above MRP", text: "డీలర్ యూరియాను ఎమ్మార్పీ కంటే ఎక్కువ ధరకు అమ్ముతున్నాడు." },
  { kind: "c", lang: "English", topic: "insurance survey not done", text: "The insurance company never surveyed my hail-damaged soybean field in Sehore." },
];

const SCRIPTS = [
  [/[ऀ-ॿ]/, "Devanagari", "Hindi, Marathi, Nepali, Sanskrit…"],
  [/[ঀ-৿]/, "Bengali–Assamese", "Bengali, Assamese, Manipuri"],
  [/[਀-੿]/, "Gurmukhi", "Punjabi"],
  [/[઀-૿]/, "Gujarati", "Gujarati"],
  [/[଀-୿]/, "Odia", "Odia"],
  [/[஀-௿]/, "Tamil", "Tamil"],
  [/[ఀ-౿]/, "Telugu", "Telugu"],
  [/[ಀ-೿]/, "Kannada", "Kannada"],
  [/[ഀ-ൿ]/, "Malayalam", "Malayalam"],
  [/[؀-ۿ]/, "Perso-Arabic", "Urdu, Kashmiri, Sindhi"],
  [/[᱐-᱿]/, "Ol Chiki", "Santali"],
  [/[A-Za-z]/, "Latin", "English or romanised text"],
];
const LANG_CODE = { Marathi: "mr", Tamil: "ta", Punjabi: "pa", Hindi: "hi", Telugu: "te", English: "en" };
const langName = (code) => (I18N.en["ln." + code] ? t("ln." + code) : code);
const deptName = (id, fallback) => (I18N.en["dept." + id] ? t("dept." + id) : fallback);
const ADV_SCRIPT = { en: "Latin", hi: "Devanagari" };

function detectScript(text) {
  for (const [re, name, langs] of SCRIPTS) if (re.test(text)) return { name, langs };
  return null;
}

// ---------- language switcher ----------
const langSel = $("#ui-lang");
langSel.innerHTML = LANGS.map(([c, n]) => `<option value="${c}" lang="${c}">${n}</option>`).join("");
langSel.value = UI_LANG;
langSel.addEventListener("change", () => setLang(langSel.value));
function renderHeroTitle() {
  const r = $("#rotator");
  const word = r ? r.outerHTML : `<span class="rotator" id="rotator" lang="hi">किसान</span>`;
  $("#hero-title").innerHTML = t("hero.title", { word });
}
function renderChips() {
  chips.innerHTML = `<span class="chips-label">${esc(t("try.examples"))}</span>` + EXAMPLES.map((e, i) => {
    const lang = langName(LANG_CODE[e.lang]);
    return `<button class="chip" data-i="${i}" title="${esc(lang)}">
     <span class="kind ${e.kind}">${esc(t(e.kind === "q" ? "try.q" : "try.c"))}</span>${esc(t("ex." + i))} <span class="chip-lang">${esc(lang)}</span></button>`;
  }).join("");
}
function relocalize() {
  applyI18n(); renderHeroTitle(); renderChips(); updateBadge();
  if (meta) { renderBoard(); if (meta.evaluation) renderEval(meta.evaluation); }
  if (last) render(last, { quiet: true });
}
window.addEventListener("km:lang", relocalize);

// ---------- hero word rotator ----------
const WORDS = [["किसान", "hi"], ["শেতকরী", "as"], ["விவசாயி", "ta"], ["రైతు", "te"], ["ਕਿਸਾਨ", "pa"], ["ખેડૂત", "gu"], ["ರೈತ", "kn"], ["କୃଷକ", "or"], ["কৃষক", "bn"], ["शेतकरी", "mr"], ["കർഷകൻ", "ml"], ["farmer", "en"]];
let wi = 0;
setInterval(() => {
  const el = $("#rotator");
  el.classList.add("out");
  setTimeout(() => {
    wi = (wi + 1) % WORDS.length; el.textContent = WORDS[wi][0]; el.lang = WORDS[wi][1]; el.classList.remove("out");
    const tileLang = { as: "bn", mr: "hi" }[WORDS[wi][1]] || WORDS[wi][1];
    document.querySelectorAll(".tile").forEach((t) => t.classList.toggle("lit", t.lang === tileLang));
  }, 350);
}, 2200);

// ---------- composer ----------
const msg = $("#msg");
const chips = $("#chips");
chips.addEventListener("click", (ev) => {
  const b = ev.target.closest(".chip"); if (!b) return;
  const ex = EXAMPLES[b.dataset.i];
  msg.value = ex.text; updateBadge();
  msg.classList.remove("filled"); void msg.offsetWidth; msg.classList.add("filled");
  lastExample = { ...ex, i: +b.dataset.i }; run();
});
function updateBadge() {
  const s = detectScript(msg.value), badge = $("#script-badge");
  badge.hidden = !s;
  if (s) { badge.textContent = t("try.script", { name: s.name }); badge.title = s.langs; }
}
msg.addEventListener("input", updateBadge);
msg.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) run(); });
$("#go").addEventListener("click", run);

let last = null, meta = null, lastExample = null;
msg.addEventListener("input", () => { lastExample = null; });

async function run() {
  const text = msg.value.trim();
  if (text.length < 2) { msg.focus(); return; }
  const btn = $("#go");
  btn.disabled = true; $(".spinner", btn).hidden = false; $(".btn-label", btn).textContent = t("try.busy");
  $("#error").hidden = true;
  try {
    const r = await fetch("/api/analyse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || `Server error ${r.status}`);
    last = { text, ...data };
    render(last);
  } catch (e) {
    $("#error").hidden = false;
    $("#error").textContent = t("err.api", { e: e.message });
  } finally {
    btn.disabled = false; $(".spinner", btn).hidden = true; $(".btn-label", btn).textContent = t("try.go");
  }
}

// ---------- results ----------
const pct = (x) => Math.max(0, Math.min(100, x * 100));
const bar = (score) => `<div class="match"><div class="match-track"><div class="match-fill" data-w="${pct(score)}"></div></div><span class="match-num">${score.toFixed(2)}</span></div>`;
function animateBars(root) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    root.querySelectorAll("[data-w]").forEach((el) => { el.style.width = el.dataset.w + "%"; });
  }));
}

function render(d, { quiet = false } = {}) {
  const area = $("#results-area");
  area.hidden = false;
  const isQ = d.intent === "question";
  const conf = Math.round(d.confidence * 100);
  $("#verdict").innerHTML = `
    ${lastExample && lastExample.text === d.text ? `<div class="example-note">${esc(t("res.example", { kind: t(lastExample.kind === "q" ? "kind.q" : "kind.c"), lang: langName(LANG_CODE[lastExample.lang]), topic: t("ex." + lastExample.i) }))}</div>` : ""}
    <div class="verdict-kind ${d.intent}">${esc(t(isQ ? "res.question" : "res.complaint"))}</div>
    <div class="gauge"><div class="gauge-label"><span>${esc(t("res.sure"))}</span><span>${conf}%</span></div>
      <div class="gauge-track"><div class="gauge-fill" data-w="${conf}"></div></div></div>
    <div class="verdict-meta">${d.model_requests ? t("res.calls", { n: `<strong>${d.model_requests}</strong>` }) : esc(t("res.cached"))} · <strong>${d.timing_ms} ms</strong><br><a href="#map">${esc(t("res.maplink"))}</a></div>`;

  renderAdvice(d); renderRoute(d); renderCompare(d);
  if (!quiet) window.dispatchEvent(new CustomEvent("km:result", { detail: d }));
  document.querySelectorAll(".tab").forEach((tb) => {
    const likely = (tb.dataset.tab === "advice" && isQ) || (tb.dataset.tab === "route" && !isQ);
    tb.querySelector(".likely")?.remove();
    if (likely) tb.insertAdjacentHTML("beforeend", `<span class="likely">${esc(t("tab.likely"))}</span>`);
  });
  if (quiet) { animateBars(area); return; }
  showTab(isQ ? "advice" : "route");
  animateBars(area);
  area.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderAdvice(d) {
  const inScript = detectScript(d.text)?.name;
  $("#panel-advice").innerHTML = `<div class="adv-list">${d.advisories.map((a, i) => {
    const cross = inScript && ADV_SCRIPT[a.lang] && ADV_SCRIPT[a.lang] !== inScript;
    return `<article class="card adv ${i === 0 ? "top" : ""}">
      ${i === 0 ? `<span class="rank">${esc(t("adv.best"))}</span>` : ""}
      <div class="adv-head" style="${i === 0 ? "margin-top:10px" : ""}"><h3 lang="${a.lang}">${esc(a.title)}</h3>${bar(a.score)}</div>
      <p lang="${a.lang}">${esc(a.text)}</p>
      <div class="tag-row"><span class="tag">${esc(a.topic)}</span><span class="tag">${esc(t("adv.written", { lang: langName(a.lang) }))}</span>
        ${cross ? `<span class="tag cross">${esc(t("adv.cross", { script: inScript }))}</span>` : ""}
        <span class="tag">${esc(t("adv.source", { s: a.source }))}</span></div>
    </article>`;
  }).join("")}</div>
  <p class="compare-note">${t("adv.kcc")}</p>`;
}

function renderRoute(d) {
  const top = d.departments[0];
  const max = Math.max(...d.departments.map((x) => x.score));
  const min = Math.min(...d.departments.map((x) => x.score));
  const rel = (s) => 15 + 85 * (s - min) / Math.max(max - min, 1e-6);
  const dup = d.duplicates[0];
  const repeat = dup
    ? `<div class="card repeat found"><h3>${esc(t("route.repeat"))}${d.duplicates.length > 1 ? ` (${d.duplicates.length})` : ""}</h3>
        <div class="pair">
          <div class="bubble"><small>${esc(t("route.yours"))}</small>${esc(d.text)}</div>
          <div class="ring" style="--p:${Math.round(dup.score * 100)}"><span>${dup.score.toFixed(2)}</span></div>
          <div class="bubble"><small>${esc(dup.id)} · ${esc(dup.village || "—")} · ${esc(deptName(dup.dept, dup.dept_name))}</small>${esc(dup.text)}</div>
        </div>
        <p class="compare-note">${esc(t("route.repeatNote", { t: d.threshold.toFixed(2) }))}</p></div>`
    : d.nearest && d.nearest.score >= 0.78
    ? `<div class="card repeat found" style="background:var(--turmeric-soft);border-color:#f0d79b"><h3>${esc(t("route.similar"))}</h3>
        <div class="pair">
          <div class="bubble"><small>${esc(t("route.yours"))}</small>${esc(d.text)}</div>
          <div class="ring" style="--p:${Math.round(d.nearest.score * 100)}"><span>${d.nearest.score.toFixed(2)}</span></div>
          <div class="bubble"><small>${esc(d.nearest.id)} · ${esc(d.nearest.village || "—")} · ${esc(deptName(d.nearest.dept, d.nearest.dept_name))}</small>${esc(d.nearest.text)}</div>
        </div>
        <p class="compare-note">${esc(t("route.similarNote", { t: d.threshold.toFixed(2) }))}</p></div>`
    : `<div class="card repeat fresh"><h3>${esc(t("route.fresh"))}</h3>
        <p class="compare-note">${esc(t("route.freshNote", { t: d.threshold.toFixed(2), c: d.nearest ? `${d.nearest.id} (${d.nearest.village || "—"}), ${t("route.match", { s: d.nearest.score.toFixed(2) })}` : t("route.none") }))}</p></div>`;

  $("#panel-route").innerHTML = `<div class="route-grid">
    <div class="card dept-hero">
      <div class="label">${esc(t("route.sendto"))}</div>
      <h3>${esc(deptName(top.id, top.name))}</h3>
      <blockquote class="evidence">“${esc(top.evidence)}”<small>${esc(t("route.evidence", { s: top.evidence_score.toFixed(2) }))}</small></blockquote>
      <div class="label" style="margin-bottom:10px">${esc(t("route.all"))}</div>
      <div class="rank-list">${d.departments.map((x, i) => `<div class="rank-row ${i === 0 ? "top" : ""}"><span>${esc(deptName(x.id, x.name))}</span><div class="bar"><span data-w="${rel(x.score)}"></span></div><span class="n">${x.score.toFixed(2)}</span></div>`).join("")}</div>
    </div>
    <div>
      ${officialCard(d)}
      ${repeat}
      <div class="card repeat" style="margin-top:16px">
        <h3>${esc(t("route.file"))}</h3>
        <div class="file-form">
          <select id="file-dept">${d.departments.map((x) => `<option value="${x.id}">${esc(deptName(x.id, x.name))}</option>`).join("")}</select>
          <input type="text" id="file-village" placeholder="${esc(t("route.village"))}" maxlength="80">
          <button class="btn btn-primary btn-small" id="file-btn">${esc(t("route.fileBtn"))}</button>
        </div>
        <p class="compare-note">${esc(t("route.demo"))}</p>
      </div>
    </div></div>`;
  $("#file-btn").addEventListener("click", fileComplaint);
  wireOfficial(d);
}

function renderCompare(d) {
  const p2 = d.advisories.map((a) => `<li>${esc(a.title)} <span class="muted">(${esc(langName(a.lang))})</span></li>`).join("");
  const kw = d.keyword.advisories.length
    ? `<ol>${d.keyword.advisories.map((a) => `<li>${esc(a.title)}</li>`).join("")}</ol>`
    : `<p class="empty">${esc(t("cmp.nothing"))}</p>`;
  $("#panel-compare").innerHTML = `<div class="compare-grid">
    <div class="card compare-col p2"><h3>${esc(t("cmp.p2"))}</h3><ol>${p2}</ol>
      <div class="dept-line">${esc(t("cmp.dept"))} <strong>${esc(deptName(d.departments[0].id, d.departments[0].name))}</strong></div></div>
    <div class="card compare-col"><h3>${esc(t("cmp.kw"))}</h3>${kw}
      <div class="dept-line">${esc(t("cmp.dept"))} <strong>${esc(d.keyword.department ? deptName(d.keyword.dept_id, d.keyword.department) : t("cmp.nomatch"))}</strong></div></div>
  </div>
  <p class="compare-note">${esc(t("cmp.note"))}</p>`;
}

function showTab(name) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.dataset.panel === name));
  animateBars($(`[data-panel="${name}"]`));
}
document.querySelector(".tabs").addEventListener("click", (e) => { const t = e.target.closest(".tab"); if (t) showTab(t.dataset.tab); });

async function fileComplaint() {
  if (!last) return;
  const btn = $("#file-btn"); btn.disabled = true;
  try {
    const r = await fetch("/api/complaints", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: last.text, dept: $("#file-dept").value, village: $("#file-village").value }) });
    const rec = await r.json();
    if (!r.ok) throw new Error(rec.detail || r.status);
    toast(t("toast.filed", { id: rec.id, dept: deptName(rec.dept, rec.dept_name) }));
    await loadMeta(rec.id);
    window.dispatchEvent(new Event("km:filed"));
    document.getElementById("board").scrollIntoView({ behavior: "smooth" });
  } catch (e) { toast(t("toast.fail", { e: e.message })); }
  finally { btn.disabled = false; }
}

function toast(text) {
  const t = $("#toast"); t.textContent = text; t.classList.add("show");
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 4200);
}

// ---------- board + evaluation ----------
async function loadMeta(highlightId) {
  meta = await (await fetch("/api/meta")).json();
  renderBoard(highlightId);
  if (!loadMeta._evalDone && meta.evaluation) { renderEval(meta.evaluation); loadMeta._evalDone = true; }
}

const filter = $("#board-filter");
filter.addEventListener("change", () => renderBoard());

function renderBoard(highlightId) {
  const keep = filter.value;
  filter.innerHTML = `<option value="">${esc(t("board.all"))}</option>` + meta.departments.map((d) => `<option value="${d.id}">${esc(deptName(d.id, d.name))}</option>`).join("");
  filter.value = keep;
  const counts = Object.fromEntries(meta.departments.map((d) => [d.id, 0]));
  meta.complaints.forEach((c) => counts[c.dept]++);
  const max = Math.max(1, ...Object.values(counts));
  $("#dept-bars").innerHTML = meta.departments.slice().sort((a, b) => counts[b.id] - counts[a.id]).map((d) =>
    `<div class="dept-bar" data-id="${d.id}" title="${esc(d.desc)}"><span class="t">${esc(deptName(d.id, d.name))}</span><span class="c">${counts[d.id]}</span>
      <div class="track"><span style="width:${100 * counts[d.id] / max}%"></span></div></div>`).join("");
  $("#dept-bars").onclick = (e) => { const b = e.target.closest(".dept-bar"); if (b) { filter.value = b.dataset.id; renderBoard(); } };
  const items = meta.complaints.filter((c) => !filter.value || c.dept === filter.value);
  $("#feed").innerHTML = items.length ? items.map((c) =>
    `<li class="${c.id === highlightId ? "new" : ""}"><div class="meta"><b>${esc(c.id)}</b><span>📍 ${esc(c.village || "—")}</span><span>${esc(deptName(c.dept, c.dept_name))}</span></div><div class="txt">${esc(c.text)}</div></li>`).join("")
    : `<li class="muted">${esc(t("board.empty"))}</li>`;
}

const parse = (s) => { const m = /(\d+)\/(\d+) \((\d+)%\)/.exec(s || ""); return m ? { ok: +m[1], n: +m[2], p: +m[3] } : null; };

function renderEval(ev) {
  const byTask = Object.fromEntries(ev.tasks.map((x) => [x.task.toLowerCase(), x]));
  const cross = byTask["same, non-english questions only"], dept = byTask["complaint sent to right department"];
  if (cross) { $('[data-stat="cross"]').textContent = parse(cross.param2).p + "%"; $('[data-stat="cross-kw"]').textContent = t("stat.kw", { n: parse(cross.keyword).p + "%" }); }
  if (dept) { $('[data-stat="dept"]').textContent = parse(dept.param2).p + "%"; $('[data-stat="dept-kw"]').textContent = t("stat.kw", { n: parse(dept.keyword).p + "%" }); }

  $("#eval-sub").textContent = t("res2.sub", { n: ev.n, l: ev.languages });
  $("#eval-chart").innerHTML = ev.tasks.map((x, ti) => {
    const a = parse(x.param2), b = parse(x.keyword);
    return `<div class="eval-row"><div class="eval-label">${esc(I18N.en["task." + ti] ? t("task." + ti) : x.task)}</div><div class="eval-bars">
      <div class="eval-bar p2"><span>${esc(t("res2.p2"))}</span><div class="track"><span data-w="${a.p}"></span></div><span class="v">${a.ok}/${a.n} · ${a.p}%</span></div>
      <div class="eval-bar kw"><span>${esc(t("res2.kw"))}</span><div class="track"><span data-w="${b.p}"></span></div><span class="v">${b.ok}/${b.n} · ${b.p}%</span></div>
    </div></div>`;
  }).join("");
  $("#sweep").innerHTML = `<tr><th>${esc(t("res2.th"))}</th><th>${esc(t("res2.caught"))}</th><th>${esc(t("res2.wrong"))}</th></tr>` +
    ev.threshold_sweep.map((s) => `<tr class="${Math.abs(s.threshold - meta.threshold) < 1e-6 ? "chosen" : ""}"><td>${s.threshold.toFixed(2)}${Math.abs(s.threshold - meta.threshold) < 1e-6 ? " ✓" : ""}</td><td>${s.caught}/${s.repeats}</td><td>${s.false_alarms}/${s.new}</td></tr>`).join("");
  $("#lang-grid").innerHTML = Object.entries(ev.by_language).map(([k, v]) =>
    `<div class="lang-cell ${v.correct < v.total ? "lower" : ""}"><div class="ln">${esc(langName(k))}</div><div class="lv">${esc(t("res2.correct", { a: v.correct, b: v.total }))}</div></div>`).join("");

  // animate the chart when it scrolls into view (once; after a language switch, show it straight away)
  if (renderEval._seen) { animateBars($("#eval-chart")); return; }
  renderEval._seen = true;
  new IntersectionObserver((entries, obs) => {
    if (entries.some((e) => e.isIntersecting)) { animateBars($("#eval-chart")); obs.disconnect(); }
  }, { threshold: 0.2 }).observe($("#eval-chart"));
}

loadMeta().catch(() => {
  $("#error").hidden = false;
  $("#error").textContent = t("err.load");
});
applyI18n(); renderHeroTitle(); renderChips();
