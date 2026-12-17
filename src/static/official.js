// "Complain on the official site": where each department's complaints officially go, and a letter
// the farmer can copy. Fixed data and fixed letter templates (i18n "off.tpl"): no model call, no translation.
"use strict";

const CPGRAMS = { name: "CPGRAMS (Government of India grievance portal)", url: "https://pgportal.gov.in" };
const KCC = { name: "Kisan Call Centre", tel: "1800-180-1551" };

const OFFICIAL = {
  PMKISAN: { sites: [{ name: "PM-KISAN portal (Help Desk)", url: "https://pmkisan.gov.in" }, CPGRAMS],
             phones: [{ name: "PM-KISAN helpline", tel: "155261" }, { name: "PM-KISAN toll-free", tel: "1800-115-526" }] },
  INSURANCE: { sites: [{ name: "PMFBY crop insurance portal", url: "https://pmfby.gov.in" }, CPGRAMS],
               phones: [{ name: "Krishi Rakshak (PMFBY) helpline", tel: "14447" }] },
  INPUTS: { sites: [CPGRAMS], phones: [KCC] },
  IRRIGATION: { sites: [CPGRAMS], phones: [KCC] },
  POWER: { sites: [CPGRAMS], phones: [{ name: "Electricity complaints (most states)", tel: "1912" }] },
  PROCUREMENT: { sites: [CPGRAMS], phones: [KCC] },
  ANIMAL: { sites: [CPGRAMS], phones: [{ name: "Mobile veterinary unit (most states)", tel: "1962" }] },
  BANK: { sites: [{ name: "RBI complaint portal (CMS)", url: "https://cms.rbi.org.in" }, CPGRAMS],
          phones: [{ name: "RBI helpline", tel: "14448" }] },
};

// Translate into a chosen language without changing the page language.
function tIn(lang, key, vars = {}) {
  let s = I18N[lang]?.[key] ?? I18N.en[key] ?? key;
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

function officialLinks(deptId) {
  const info = OFFICIAL[deptId] || { sites: [CPGRAMS], phones: [KCC] };
  const links = info.sites.map((s) =>
    `<a class="off-link" href="${s.url}" target="_blank" rel="noopener noreferrer"><span>🌐</span><b>${esc(s.name)}</b><small>${esc(s.url.replace("https://", ""))} ↗</small></a>`).join("");
  const phones = info.phones.map((p) =>
    `<a class="off-link phone" href="tel:${p.tel.replaceAll("-", "")}"><span>📞</span><b>${esc(p.tel)}</b><small>${esc(p.name)}</small></a>`).join("");
  return links + phones;
}

function officialCard(d) {
  const langs = Object.keys(I18N);
  return `<div class="card official" id="official">
    <h3>📮 ${esc(t("off.title"))}</h3>
    <p class="compare-note">${esc(t("off.intro"))}</p>
    <label class="off-dept">${esc(t("off.dept"))}<select id="off-dept">${d.departments.map((x) => `<option value="${x.id}">${esc(deptName(x.id, x.name))}</option>`).join("")}</select></label>
    <div class="label">${esc(t("off.where"))}</div>
    <div class="off-links" id="off-links">${officialLinks(d.departments[0].id)}</div>
    <p class="compare-note">${esc(t("off.howto"))}</p>
    <div class="label">${esc(t("off.letter"))}</div>
    <div class="off-fields">
      <label>${esc(t("off.lang"))}<select id="off-lang">${langs.map((l) => `<option value="${l}" ${l === UI_LANG ? "selected" : ""}>${esc(I18N[l]["ln." + l] || l)}</option>`).join("")}</select></label>
      <label>${esc(t("off.name"))}<input id="off-name" type="text" maxlength="60" autocomplete="name"></label>
      <label>${esc(t("off.village"))}<input id="off-village" type="text" maxlength="80"></label>
    </div>
    <textarea id="off-letter" rows="13" spellcheck="false"></textarea>
    <div class="off-actions">
      <button class="btn btn-primary btn-small" id="off-copy" type="button">📋 ${esc(t("off.copy"))}</button>
      ${navigator.share ? `<button class="btn btn-ghost btn-small" id="off-share" type="button">↗ ${esc(t("off.share"))}</button>` : ""}
    </div>
    <p class="compare-note">${esc(t("off.note"))}</p>
  </div>`;
}

function wireOfficial(d) {
  const box = document.getElementById("off-letter");
  if (!box) return;
  let edited = false;
  const build = () => {
    const lang = document.getElementById("off-lang").value;
    const deptId = document.getElementById("off-dept").value;
    box.lang = lang;
    box.value = tIn(lang, "off.tpl", {
      dept: tIn(lang, "dept." + deptId),
      village: document.getElementById("off-village").value.trim() || "________",
      name: document.getElementById("off-name").value.trim() || "________",
      text: d.text.trim(),
      date: new Date().toLocaleDateString("en-IN"),
    });
    edited = false;
  };
  const rebuild = () => { if (!edited || confirm(t("off.redo"))) build(); };
  box.addEventListener("input", () => { edited = true; });
  document.getElementById("off-lang").addEventListener("change", rebuild);
  document.getElementById("off-dept").addEventListener("change", (e) => {
    document.getElementById("off-links").innerHTML = officialLinks(e.target.value);
    rebuild();
  });
  document.getElementById("off-name").addEventListener("input", rebuild);
  document.getElementById("off-village").addEventListener("input", rebuild);
  const copyBtn = document.getElementById("off-copy");
  copyBtn.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(box.value); }
    catch { box.select(); document.execCommand("copy"); }
    copyBtn.textContent = "✓ " + t("off.copied");
    setTimeout(() => { copyBtn.textContent = "📋 " + t("off.copy"); }, 2200);
  });
  document.getElementById("off-share")?.addEventListener("click", () => navigator.share({ text: box.value }).catch(() => {}));
  build();
}
