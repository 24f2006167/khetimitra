// Sahayak: a chat-style helper with NO language model.
// Every reply is either (a) a fixed phrase written in advance (i18n.js, "p.*" keys, in six languages) or
// (b) an advisory / department / complaint found by Param 2 Embedding on the server.
// Nothing is generated. The voice hint points to the device's own keyboard dictation,
// which runs outside this product.

(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const SIMILAR = 0.78; // below the repeat threshold but close: ask the farmer instead of staying silent

  // Sahayak's own words are fixed phrases written in advance, in every interface
  // language (i18n.js, keys "p.*"). It never generates text.
  const say = (key) => `<p>${esc(t("p." + key))}</p>`;
  const B = (key) => t("b." + key);

  const STARTERS = [
    "मेरे गेहूँ के पत्तों पर पीली धारियाँ हैं",
    "PM-KISAN पैसा कब आएगा, कैसे देखें?",
    "Transformer for our farm pumps burnt 2 weeks ago",
    "ಕಾಲುವೆಯಲ್ಲಿ ನೀರು ಬರುತ್ತಿಲ್ಲ",
  ];

  // ---------- markup ----------
  document.body.insertAdjacentHTML("beforeend", `
    <button class="chat-launch" id="chat-launch" data-i18n-title="chat.open"><span>💬</span><b data-i18n="chat.open">Ask Sahayak</b></button>
    <section class="chat" id="chat" aria-label="Sahayak chat" hidden>
      <header class="chat-head">
        <div class="chat-avatar">🌾</div>
        <div><strong>Sahayak</strong><small data-i18n="chat.sub">Finds answers with Param 2 Embedding · never makes up text</small></div>
        <button class="chat-x" id="chat-x" aria-label="Close">×</button>
      </header>
      <div class="chat-log" id="chat-log" aria-live="polite"></div>
      <form class="chat-input" id="chat-form" autocomplete="off">
        <button type="button" class="mic" data-for="chat-text" title="How to speak instead of typing">🎤?</button>
        <input id="chat-text" type="text" maxlength="1000" data-i18n-ph="chat.ph" placeholder="Type in any language…">
        <button class="send" aria-label="Send">➤</button>
      </form>
    </section>`);
  applyI18n($("#chat").parentElement);

  const chat = $("#chat"), log = $("#chat-log"), input = $("#chat-text");
  let state = { d: null, text: "", advIdx: 0, mode: "idle", dept: null };
  let started = false;

  function open() {
    chat.hidden = false; $("#chat-launch").classList.add("hidden");
    if (!started) { started = true; bot(say("greet"), STARTERS.map((s) => ({ label: s, silent: true, run: () => send(s) }))); }
    setTimeout(() => input.focus(), 50);
  }
  function close() { chat.hidden = true; $("#chat-launch").classList.remove("hidden"); }
  $("#chat-launch").addEventListener("click", open);
  $("#chat-x").addEventListener("click", close);
  document.querySelectorAll("[data-open-chat]").forEach((el) => el.addEventListener("click", (e) => { e.preventDefault(); open(); }));
  window.openSahayak = open;

  // ---------- messages ----------
  function scroll() { log.scrollTop = log.scrollHeight; }
  function user(text) { log.insertAdjacentHTML("beforeend", `<div class="msg me">${esc(text)}</div>`); scroll(); }
  function bot(html, buttons = []) {
    log.querySelectorAll(".quick").forEach((q) => q.remove()); // old buttons go stale
    const div = document.createElement("div");
    div.className = "msg bot";
    div.innerHTML = html;
    log.appendChild(div);
    if (buttons.length) {
      const q = document.createElement("div");
      q.className = "quick";
      buttons.forEach((b) => {
        const btn = document.createElement("button");
        btn.type = "button"; btn.textContent = b.label;
        btn.addEventListener("click", () => { if (!b.silent) user(b.label); b.run(); });
        q.appendChild(btn);
      });
      log.appendChild(q);
    }
    scroll();
  }
  function typing(on) {
    log.querySelector(".typing")?.remove();
    if (on) { log.insertAdjacentHTML("beforeend", `<div class="msg bot typing"><span></span><span></span><span></span></div>`); scroll(); }
  }

  const advCard = (a) => `<div class="chat-card"><div class="cc-title" lang="${a.lang}">${esc(a.title)}</div>
    <div class="cc-text" lang="${a.lang}">${esc(a.text)}</div>
    <div class="cc-meta">${esc(t("c.written", { lang: langName(a.lang), s: a.score.toFixed(2), src: a.source }))}</div></div>`;

  // ---------- flow ----------
  $("#chat-form").addEventListener("submit", (e) => { e.preventDefault(); const txt = input.value.trim(); if (txt) { input.value = ""; send(txt); } });

  async function send(text) {
    user(text);
    if (state.mode === "village") return fileIt(text);
    typing(true);
    try {
      const r = await fetch("/api/analyse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail);
      state = { d, text, advIdx: 0, mode: "idle", dept: null };
      window.dispatchEvent(new CustomEvent("km:result", { detail: d }));
      typing(false);
      if (d.confidence < 0.62) {
        bot(say("unsure"), [{ label: B("advice"), run: () => showAdvice(0) }, { label: B("complain"), run: showComplaint }]);
      } else if (d.intent === "question") showAdvice(0);
      else showComplaint();
    } catch {
      typing(false); bot(say("error"));
    }
  }

  function showAdvice(i) {
    const a = state.d.advisories[i];
    state.advIdx = i;
    if (!a) return bot(say("noMore"), [{ label: B("fileAs"), run: showComplaint }]);
    bot(say(i === 0 ? "found" : "next") + advCard(a), [
      { label: B("helped"), run: () => bot(say("thanks")) },
      ...(i < state.d.advisories.length - 1 ? [{ label: B("another"), run: () => showAdvice(i + 1) }] : []),
      { label: B("related"), run: () => showRelated(a.id) },
      { label: B("itsComplaint"), run: showComplaint },
      { label: B("expert"), run: () => bot(say("kcc")) },
    ]);
  }

  async function showRelated(id) {
    typing(true);
    try {
      const rel = await (await fetch(`/api/related/${encodeURIComponent(id)}`)).json();
      typing(false);
      bot(say("related") + rel.map(advCard).join(""), [{ label: B("thatHelped"), run: () => bot(say("thanks")) }, { label: B("expert"), run: () => bot(say("kcc")) }]);
    } catch { typing(false); bot(say("error")); }
  }

  function showComplaint() {
    const d = state.d, top = d.departments[0], dup = d.duplicates[0];
    let html = say("complaint") + `<div class="chat-card dept"><div class="cc-title">${esc(deptName(top.id, top.name))}</div>
      <div class="cc-meta">${esc(t("c.decided", { e: top.evidence }))}</div></div>`;
    if (dup) html += say("repeat") + `<div class="chat-card warn"><div class="cc-title">${esc(dup.id)} · ${esc(dup.village || "—")}</div>
      <div class="cc-text">${esc(dup.text)}</div><div class="cc-meta">${esc(t("route.match", { s: dup.score.toFixed(2) }))} · ${esc(deptName(dup.dept, dup.dept_name))}</div></div>`;
    else if (d.nearest && d.nearest.score >= SIMILAR) html += say("similar") + `<div class="chat-card"><div class="cc-title">${esc(d.nearest.id)} · ${esc(d.nearest.village || "—")}</div>
      <div class="cc-text">${esc(d.nearest.text)}</div><div class="cc-meta">${esc(t("route.match", { s: d.nearest.score.toFixed(2) }))} · ${esc(deptName(d.nearest.dept, d.nearest.dept_name))}</div></div>`;
    bot(html, [
      { label: `${B("fileWith")}: ${deptName(top.id, top.name).split(":")[0]}`, run: () => askVillage(top.id) },
      { label: B("otherDept"), run: pickDept },
      { label: B("wantedAdvice"), run: () => showAdvice(0) },
    ]);
  }

  function pickDept() {
    bot(say("pickDept"), state.d.departments.slice(0, 4).map((x) => ({ label: deptName(x.id, x.name), run: () => askVillage(x.id) })));
  }

  function askVillage(deptId) {
    state.mode = "village"; state.dept = deptId;
    bot(say("village"), [{ label: B("skip"), run: () => fileIt("") }]);
    input.focus();
  }

  async function fileIt(village) {
    state.mode = "idle";
    if (village === B("skip")) village = "";
    typing(true);
    try {
      const r = await fetch("/api/complaints", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: state.text, dept: state.dept, village }) });
      const rec = await r.json();
      if (!r.ok) throw new Error(rec.detail);
      typing(false);
      bot(say("filed") + `<div class="chat-card ok"><div class="cc-title">${esc(rec.id)}</div><div class="cc-meta">${esc(deptName(rec.dept, rec.dept_name))}${rec.village ? " · " + esc(rec.village) : ""}</div></div>`,
        [{ label: B("askElse"), silent: true, run: () => input.focus() }]);
      if (typeof loadMeta === "function") loadMeta(rec.id);
      window.dispatchEvent(new Event("km:filed"));
    } catch { typing(false); bot(say("error")); }
  }

  window.addEventListener("km:lang", () => document.querySelectorAll(".mic-tip").forEach((x) => x.remove()));

  // ---------- voice hint (device dictation, outside the product) ----------
  const isTouch = matchMedia("(pointer: coarse)").matches;
  const isMac = /Mac/.test(navigator.platform);
  const device = isTouch ? "Touch" : isMac ? "Mac" : "Win";

  function showTip(btn) {
    document.querySelectorAll(".mic-tip").forEach((x) => x.remove());
    const target = document.getElementById(btn.dataset.for);
    target?.focus();
    const tip = document.createElement("div");
    // Show the steps for this device first, and the other kind too: the same page is opened on phones and computers.
    const pcKind = isMac ? "Mac" : "Win";
    const block = (head, kind) => `<div class="tip-block"><b>${esc(head)}</b><ol>${t("voice." + kind.toLowerCase()).split("|").map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
      <p class="fix">${esc(t("voice.fix" + kind))}</p></div>`;
    const phone = block(t("voice.phone"), "Touch"), pc = block(t("voice.pc"), pcKind);
    tip.className = "mic-tip"; tip.setAttribute("role", "status");
    tip.innerHTML = `<strong>${esc(t("voice.title"))}</strong><p class="tip-langs">${esc(t("voice.langs"))}</p>
      ${isTouch ? phone + pc : pc + phone}<small>${esc(t("voice.note"))}</small><button type="button" class="tip-x" aria-label="Close">×</button>`;
    tip.querySelector(".tip-x").addEventListener("click", () => tip.remove());
    btn.parentElement.style.position ||= "relative";
    btn.parentElement.appendChild(tip);
    setTimeout(() => tip.remove(), 15000);
  }
  document.addEventListener("click", (e) => { const b = e.target.closest(".mic"); if (b) { e.preventDefault(); showTip(b); } });
})();
