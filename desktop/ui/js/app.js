"use strict";
/* Mirza UI — talks to the engine's local API (/api/*) and, inside the desktop app, to window.mirza. */

const S = {
  page: "home", lang: "fa", theme: "dark", status: null, failures: 0, booted: false,
  locations: null, accounts: null, config: null, logs: [], logFilter: "", logLevel: "all",
  serverQuery: "", busy: {}, shell: null, shield: { info: null, stage: "", rows: null, testing: false },
};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const t = (k) => STR[S.lang][k] ?? STR.en[k] ?? k;
const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ico = (n, cls = "") => `<svg class="i ${cls}"><use href="#i-${n}"/></svg>`;
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage may be unavailable */ } },
};
const nf = () => new Intl.NumberFormat(S.lang === "fa" ? "fa-IR" : "en-US");
const num = (n, d = 0) => new Intl.NumberFormat(S.lang === "fa" ? "fa-IR" : "en-US", { maximumFractionDigits: d, minimumFractionDigits: d }).format(n || 0);
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

function bytes(v) {
  let n = Number(v) || 0, u = 0; const U = ["B", "KB", "MB", "GB", "TB"];
  while (n >= 1024 && u < 4) { n /= 1024; u++; }
  return { n: num(n, u === 0 ? 0 : n >= 100 ? 0 : n >= 10 ? 1 : 2), u: U[u] };
}
const bstr = (v) => { const b = bytes(v); return `${b.n} ${b.u}`; };
function uptime(from) {
  const d = new Date(from); if (!from || isNaN(d) || d.getFullYear() < 2000) return "—";
  let s = Math.max(0, Math.round((Date.now() - d) / 1000)); const h = Math.floor(s / 3600); s -= h * 3600; const m = Math.floor(s / 60); s -= m * 60;
  const p = (x) => String(x).padStart(2, "0"); return `${p(h)}:${p(m)}:${p(s)}`;
}
function toast(text, kind = "") {
  const n = document.createElement("div"); n.className = "toast " + kind; n.textContent = text; $("#toasts").append(n);
  setTimeout(() => { n.style.transition = "opacity .3s"; n.style.opacity = "0"; setTimeout(() => n.remove(), 320); }, 2800);
}
function flag(code, cls = "fl") {
  const c = String(code || "").toLowerCase();
  return /^[a-z]{2}$/.test(c) ? `<img class="${cls}" src="flags/${c}.svg" alt="">` : "";
}
function countryName(code, fb) {
  try { const u = String(code).toUpperCase(); if (u.length === 2) return new Intl.DisplayNames([S.lang], { type: "region" }).of(u) || fb || u; } catch { /* fall through */ }
  return fb || code || "—";
}

/* ---------------- theme + language ---------------- */
function applyTheme() {
  document.documentElement.dataset.theme = S.theme;
  $("#theme").setAttribute("aria-checked", S.theme === "dark");
  $("#themeLbl").textContent = S.theme === "dark" ? t("night") : t("day");
}
function applyLang() {
  const r = document.documentElement; r.lang = S.lang; r.dir = STR[S.lang].dir;
  $("#brandName").textContent = t("brand"); document.title = t("brand");
  $$("#lang button").forEach((b) => b.classList.toggle("on", b.dataset.l === S.lang));
  applyTheme(); renderDock(); buildAll();
}
$("#theme").addEventListener("click", () => { S.theme = S.theme === "dark" ? "light" : "dark"; store.set("mirza.theme", S.theme); applyTheme(); });
$("#lang").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; S.lang = b.dataset.l; store.set("mirza.lang", S.lang); applyLang(); window.mirza?.settings?.({ language: S.lang }); });
$("#about").addEventListener("click", openAbout);

/* ---------------- navigation ---------------- */
const PAGES = [["home", "home"], ["shield", "shield"], ["servers", "globe"], ["accounts", "users"], ["logs", "logs"], ["settings", "tune"]];
function renderDock() {
  $("#dock").innerHTML = PAGES.map(([id, ic]) => `<button data-p="${id}" class="${S.page === id ? "on" : ""}" aria-label="${esc(t("nav_" + id))}" title="${esc(t("nav_" + id))}">${ico(ic)}</button>`).join("");
}
$("#dock").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) go(b.dataset.p); });
function go(p) {
  S.page = p; document.body.dataset.page = p === "home" || p === "shield" ? "dash" : p; renderDock();
  $$(".page").forEach((x) => x.classList.toggle("on", x.id === "p-" + p));
  $("main").scrollTop = 0;
  if (p === "shield" || p === "home") loadShield();
  if (p === "servers") loadServers();
  if (p === "accounts") loadAccounts();
  if (p === "logs") paintLogs();
  if (p === "settings") loadSettings();
}

/* ---------------- status ---------------- */
function phase() {
  const s = S.status; if (!s) return "waiting";
  const p = s.state?.phase;
  if (s.connect_failure) return "off";
  if (s.connect_pending || p === "starting") return "connecting";
  if (p === "running") return s.proxy?.sleeping_since ? "sleeping" : "on";
  if (p === "error") return "error";
  if (p === "waiting") return "waiting";
  return "off";
}
async function pollStatus() {
  try {
    S.status = await api("GET", "/api/status"); S.failures = 0;
    if (!S.booted) { S.booted = true; go(S.page); }
  } catch (e) { S.failures++; S.status = null; if (S.failures === 3) toast(t("engine_down"), "bad"); }
  applyHome();
}

/* ---------------- home ---------------- */
function buildHome() {
  $("#p-home").innerHTML = `
    <section class="hero">
      <div class="hrow"><div class="chip">${ico("bolt", "fill")}</div><div class="ttl">${esc(t("home_title"))}</div></div>
      <div class="big"><b id="word">—</b><span id="wordSub"></span></div>
      <div class="place" id="place"></div>
      <div class="cta-wrap"><button class="cta" id="cta" data-state="idle" aria-live="polite"><span class="spin"></span><span class="face">${ico("bolt", "fill")}<span id="ctaLbl">${esc(t("connect"))}</span></span></button></div>
    </section>
    <div class="grid2">
      <div class="card stat"><div class="k"><span>${esc(t("down"))}</span>${ico("down")}</div><div class="v num" id="vDown">—</div><div class="bar"><i id="bDown"></i></div></div>
      <div class="card stat"><div class="k"><span>${esc(t("up"))}</span>${ico("up")}</div><div class="v num" id="vUp">—</div><div class="bar"><i id="bUp"></i></div></div>
    </div>
    <div class="card stat"><div class="k"><span>${esc(t("quota"))}</span>${ico("gauge")}</div><div class="v num" id="vQuota">—</div><div class="bar" id="qbar"><i id="bQuota"></i></div><p class="sub" style="margin:10px 0 0;direction:ltr;text-align:start" id="qText"></p></div>
    <div class="card"><h3>${ico("shield")}${esc(t("session"))}</h3><div id="details"></div></div>`;
  $("#cta").addEventListener("click", togglePower);
}
let maxRate = 1;
function rateBar(id, rate) { maxRate = Math.max(maxRate * 0.995, rate || 0, 256 * 1024); $("#" + id).style.width = Math.min(100, Math.max(2, ((rate || 0) / maxRate) * 100)) + "%"; }
function applyHome() {
  if (!$("#cta")) return;
  const s = S.status, ph = phase(), on = ph === "on" || ph === "sleeping";
  const busy = S.busy.power || ph === "connecting";
  $("#cta").dataset.state = busy ? "connecting" : on ? "on" : "idle";
  $("#ctaLbl").textContent = on ? t("disconnect") : t("connect");
  $("#word").textContent = t(ph === "connecting" ? "connecting" : ph);
  const noacc = s && (s.accounts?.total || 0) === 0;
  $("#wordSub").textContent = on ? uptime(s?.proxy?.started_at) : "";
  const subKey = !s ? "engine_starting" : noacc ? "sub_noacc" : ph === "connecting" ? "sub_connecting" : on ? "sub_on" : "sub_off";
  const proxy = s?.proxy, exit = s?.exit;
  const code = proxy && proxy.country_code !== "REC" ? proxy.country_code : exit?.country_code;
  const name = on && code ? countryName(code, proxy?.country_name || exit?.country_name) : "";
  const sel = String(s?.selection || "").toLowerCase();
  $("#place").innerHTML = (on && code ? `${flag(code)}<span>${esc(name)}</span>` : `<span class="hint">${esc(t(subKey))}</span>`) +
    `<button class="chg" data-go="servers">${esc(t("change"))}</button>`;
  $("#place .chg").onclick = () => go("servers");
  const tr = s?.traffic || {};
  const d = bytes(tr.down_rate), u = bytes(tr.up_rate);
  $("#vDown").innerHTML = tr.down_rate > 0 ? `${d.n}<small>${d.u}/s</small>` : "—"; $("#vUp").innerHTML = tr.up_rate > 0 ? `${u.n}<small>${u.u}/s</small>` : "—";
  rateBar("bDown", tr.down_rate); rateBar("bUp", tr.up_rate);
  const acc = s?.active_account, use = acc?.usage;
  if (!acc) { $("#vQuota").textContent = "—"; $("#bQuota").style.width = "0"; $("#qText").textContent = t("no_account"); }
  else if (use?.unlimited || !(use?.limit_bytes > 0)) { $("#vQuota").textContent = "∞"; $("#bQuota").style.width = "100%"; $("#qText").textContent = t("unlimited"); }
  else {
    const pct = Math.max(0, Math.min(100, ((use.limit_bytes - use.remaining_bytes) / use.limit_bytes) * 100));
    $("#vQuota").innerHTML = `${num(Math.round(pct))}<small>%</small>`; $("#bQuota").style.width = Math.max(2, pct) + "%";
    $("#qbar").className = "bar " + (pct >= 95 ? "bad" : pct >= 85 ? "warn" : ""); $("#qText").textContent = `${bstr(use.limit_bytes - use.remaining_bytes)} / ${bstr(use.limit_bytes)}`;
  }
  const mode = s?.system_proxy === "tun" ? "mode_tun" : s?.system_proxy === "set" ? "mode_system" : "mode_proxy";
  const rows = [[t("mode"), t(mode)], [t("protocol"), proxy ? ({ h3: "HTTP/3 · QUIC", h1: "HTTP/1.1 · TLS" }[proxy.transport] || "HTTP/2 · TLS") : "—"],
    [t("exit_ip"), exit?.ipv4 || exit?.ipv6 || "—"], [t("uptime"), on ? uptime(proxy?.started_at) : "—"],
    [t("delay"), s?.last_test?.ok ? `${num(s.last_test.response_ms || s.last_test.total_ms || 0)} ms` : "—"]];
  $("#details").innerHTML = rows.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><span>${esc(v)}</span></div>`).join("");
}
async function togglePower() {
  if (S.busy.power || !S.status) return;
  if ((S.status.accounts?.total || 0) === 0) { go("accounts"); return; }
  const on = ["on", "sleeping"].includes(phase());
  S.busy.power = true; applyHome();
  try { if (on && S.shield.info?.active && window.mirza?.shield) { await window.mirza.shield.set(false); S.shield.info = await window.mirza.shield.get(); } else await api("POST", "/api/power", { on: !on }); await delay(600); await pollStatus(); }
  catch (e) { toast(e.message, "bad"); }
  finally { S.busy.power = false; applyHome(); }
}


/* ---------------- privacy shield ---------------- */
const SH_OPTS = [["tun", false], ["killswitch", true], ["ipv6", true], ["dns", true], ["webrtc", true], ["location", true], ["timezone", true], ["locale", false]];
async function loadShield() {
  if (window.mirza?.shield) { try { S.shield.info = await window.mirza.shield.get(); } catch { /* keep */ } }
  paintShield();
}
function buildShield() {
  $("#p-shield").innerHTML = `
    <div><h2 class="h2">${esc(t("shield_title"))}</h2><p class="sub">${esc(t("shield_sub"))}</p></div>
    <div class="card shieldbox"><button class="glass" id="gsw" role="switch" aria-checked="false" aria-label="${esc(t("shield_title"))}">
      <span class="gl gl-off">${esc(t("sh_off"))}</span><span class="gl gl-on">${esc(t("sh_on"))}</span>
      <span class="gknob"><svg class="i gi-off"><use href="#i-moon"/></svg><svg class="i gi-on"><use href="#i-shield"/></svg></span></button>
      <p class="gstate" id="gstate" aria-live="polite"></p></div>
    <div class="card"><h3>${ico("tune")}${esc(t("sh_opts"))}</h3><p class="sub" style="margin:-4px 0 6px">${esc(t("sh_opts_sub"))}</p><div id="shOpts"></div></div>
    <div class="card"><h3>${ico("search")}${esc(t("sh_test"))}</h3><p class="sub" style="margin:-4px 0 12px">${esc(t("sh_test_sub"))}</p>
      <div id="shRows"></div><button class="btn pri" id="shRun" style="width:100%;margin-top:10px"></button></div>`;
  $("#gsw").addEventListener("click", toggleShield);
  $("#shRun").addEventListener("click", runLeakTest);
  paintShield();
}
function paintShield() {
  if (!$("#gsw")) return;
  const i = S.shield.info, ok = !!window.mirza?.shield && i?.supported !== false, on = !!i?.active, busy = !!(S.shield.stage || i?.busy);
  const g = $("#gsw"); g.setAttribute("aria-checked", on); g.dataset.busy = busy ? "1" : "0"; g.disabled = !ok;
  $("#gstate").textContent = !ok ? t("sh_only_win") : S.shield.stage ? t(S.shield.stage) : on ? t("sh_st_on") : t("sh_st_off");
  const o = i?.options || {};
  $("#shOpts").innerHTML = SH_OPTS.map(([k, adm]) => `<label class="opt" title="${esc(t("o_" + k + "_d"))}"><input type="checkbox" data-o="${k}" ${o[k] ? "checked" : ""} ${ok && !busy ? "" : "disabled"}><span class="box">${ico("check")}</span>
    <span class="grow"><span class="t">${esc(t("o_" + k))}${adm ? `<em class="adm" title="${esc(t("sh_admin"))}">${esc(t("sh_admin"))}</em>` : ""}</span><span class="s">${esc(t("o_" + k + "_d"))}</span></span></label>`).join("");
  $$("#shOpts input").forEach((c) => c.addEventListener("change", () => changeOption(c.dataset.o, c.checked)));
  $("#shRun").textContent = S.shield.testing ? t("sh_running") : t("sh_run"); $("#shRun").disabled = !ok || S.shield.testing;
  $("#shRows").innerHTML = (S.shield.rows || []).map((r) => `<div class="chk ${r.ok === true ? "good" : r.ok === false ? "bad" : "na"}"><span class="dot">${r.ok === true ? ico("check") : r.ok === false ? "×" : "–"}</span><span class="grow">${esc(t("c_" + r.id))}</span><span class="det">${esc(r.detail || "")}</span></div>`).join("");
}
async function toggleShield() {
  const sh = window.mirza?.shield; if (!sh || S.shield.stage) return;
  if ((S.status?.accounts?.total || 0) === 0 && !S.shield.info?.active) { go("accounts"); return; }
  const turnOn = !S.shield.info?.active;
  S.shield.stage = turnOn ? "sh_st_connect" : "sh_st_off_work"; S.shield.rows = null; paintShield();
  const phaseTimer = turnOn ? setTimeout(() => { S.shield.stage = "sh_st_apply"; paintShield(); }, 9000) : 0;
  try {
    const r = await sh.set(turnOn);
    if (r.declined) toast(t("sh_declined"), "bad");
    else if (r.stage === "connect") toast(t("sh_err_connect"), "bad");
    else if (r.stage === "mode") toast(t("sh_err_mode"), "bad");
    else if (r.errors?.length && r.errors[0] !== "busy") { toast(t("sh_some_failed") + ": " + r.errors[0], "bad"); }
    else if (turnOn) toast(r.tz === "unknown" ? t("sh_tz_unknown") : t("sh_on_done"), "good"); else toast(t("sh_off_done"), "good");
  } catch (e) { toast(e.message, "bad"); }
  clearTimeout(phaseTimer); S.shield.stage = ""; S.shield.info = await sh.get().catch(() => S.shield.info); paintShield(); pollStatus();
}
async function changeOption(k, v) {
  const sh = window.mirza?.shield; if (!sh) return;
  const active = !!S.shield.info?.active;
  if (active) { S.shield.stage = "sh_st_apply"; paintShield(); }
  try {
    const r = await sh.options({ [k]: v });
    if (r?.declined) toast(t("sh_declined"), "bad"); else if (r?.errors?.length) toast(t("sh_some_failed") + ": " + r.errors[0], "bad"); else toast(t("saved"), "good");
  } catch (e) { toast(e.message, "bad"); }
  S.shield.stage = ""; S.shield.info = await sh.get().catch(() => S.shield.info); paintShield();
}
async function runLeakTest() {
  const sh = window.mirza?.shield; if (!sh || S.shield.testing) return;
  S.shield.testing = true; paintShield();
  try { S.shield.rows = await sh.check(); } catch { S.shield.rows = []; }
  S.shield.testing = false; paintShield();
}

/* ---------------- servers ---------------- */
function buildServers() {
  $("#p-servers").innerHTML = `
    <div><h2 class="h2">${esc(t("servers"))}</h2><p class="sub">${esc(t("servers_sub"))}</p></div>
    <div class="search">${ico("search")}<input id="q" placeholder="${esc(t("search"))}" value="${esc(S.serverQuery)}"><button class="btn sm" id="pingAll">${ico("gauge")}${esc(t("ping_all"))}</button></div>
    <div class="list" id="srvList"></div>`;
  $("#q").addEventListener("input", (e) => { S.serverQuery = e.target.value; paintServers(); });
  $("#pingAll").addEventListener("click", pingAll);
}
async function loadServers() {
  if (!S.locations) { try { S.locations = (await api("GET", "/api/locations")).locations || []; } catch (e) { S.locations = []; toast(e.message, "bad"); } }
  paintServers();
}
function paintServers() {
  const list = $("#srvList"); if (!list) return;
  const q = S.serverQuery.trim().toLowerCase(); const sel = String(S.status?.selection || "").toLowerCase();
  const rows = [{ code: "", icon: "star", name: t("recommended"), sub: t("rec_hint") }, { code: "fastest", icon: "shuffle", name: t("fastest"), sub: "" }];
  (S.locations || []).filter((l) => String(l.code).toUpperCase() !== "REC").forEach((l) => rows.push({ code: l.code, name: countryName(l.code, l.name), sub: l.city && l.city !== l.name ? l.city : "", ping: l.ping_ms, err: l.ping_error, flag: l.code }));
  const shown = rows.filter((r) => !q || `${r.name} ${r.sub} ${r.code}`.toLowerCase().includes(q))
    .sort((a, b) => { if (a.icon && !b.icon) return -1; if (b.icon && !a.icon) return 1; if (a.icon && b.icon) return a.code === "" ? -1 : 1; return (a.ping || 1e9) - (b.ping || 1e9) || a.name.localeCompare(b.name, S.lang); });
  if (!shown.length) { list.innerHTML = `<div class="empty">${esc(t("no_results"))}</div>`; return; }
  list.innerHTML = shown.map((r) => {
    const on = r.code.toLowerCase() === sel;
    const badge = S.busy.ping && !r.ping ? `<span class="badge">…</span>` : r.err ? `<span class="badge">${esc(t("no_answer"))}</span>` : r.ping ? `<span class="badge ${r.ping < 400 ? "good" : r.ping < 1000 ? "mid" : "bad"}">${num(r.ping)} ms</span>` : "";
    return `<button class="row ${on ? "sel" : ""}" data-code="${esc(r.code)}">${r.icon ? `<span class="ic">${ico(r.icon)}</span>` : flag(r.flag)}<span class="grow"><div class="t">${esc(r.name)}</div>${r.sub ? `<div class="s">${esc(r.sub)}</div>` : ""}</span>${badge}${on ? `<span class="chk">${ico("check")}</span>` : ""}</button>`;
  }).join("");
  $$(".row", list).forEach((b) => b.addEventListener("click", () => chooseLocation(b.dataset.code)));
  $$("img.fl", list).forEach((im) => im.addEventListener("error", () => im.remove(), { once: true }));
}
async function chooseLocation(code) {
  try { await api("POST", "/api/location", { country: code }); toast(t("location_set"), "good"); await pollStatus(); paintServers(); } catch (e) { toast(e.message, "bad"); }
}
async function pingAll() {
  if (S.busy.ping) return; S.busy.ping = true; paintServers(); toast(t("pinging"));
  try {
    const r = await api("POST", "/api/locations/ping", { codes: (S.locations || []).map((l) => l.code), fresh: true });
    const by = new Map((r.locations || []).map((l) => [String(l.code).toUpperCase(), l]));
    S.locations = S.locations.map((l) => ({ ...l, ...(by.get(String(l.code).toUpperCase()) || {}) }));
  } catch (e) { toast(e.message, "bad"); } finally { S.busy.ping = false; paintServers(); }
}

/* ---------------- accounts ---------------- */
function buildAccounts() {
  $("#p-accounts").innerHTML = `<div><h2 class="h2">${esc(t("accounts"))}</h2><p class="sub">${esc(t("accounts_sub"))}</p></div>
    <button class="btn pri" id="addAcc">${ico("plus")}${esc(t("add_account"))}</button><div class="list" id="accList"></div>`;
  $("#addAcc").addEventListener("click", () => signInForm(""));
}
async function loadAccounts() { try { S.accounts = await api("GET", "/api/accounts"); } catch (e) { S.accounts = { accounts: [] }; toast(e.message, "bad"); } paintAccounts(); }
function pill(a) {
  if (!a.enabled) return `<span class="badge">${esc(t("disabled"))}</span>`;
  return { ready: `<span class="badge good">${esc(t("ready"))}</span>`, reauth_required: `<span class="badge bad">${esc(t("reauth"))}</span>`, reserved: `<span class="badge mid">${esc(t("reserved"))}</span>`, unavailable: `<span class="badge mid">${esc(t("unavailable"))}</span>` }[a.status] || `<span class="badge">${esc(a.status || "—")}</span>`;
}
function paintAccounts() {
  const list = $("#accList"); if (!list) return; const acc = S.accounts?.accounts || [];
  if (!acc.length) { list.innerHTML = `<div class="card empty"><b>${esc(t("no_accounts"))}</b><div class="sub">${esc(t("no_accounts_hint"))}</div></div>`; return; }
  list.innerHTML = acc.map((a) => {
    const u = a.usage, lim = u?.limit_bytes || 0, used = lim - (u?.remaining_bytes || 0);
    const pct = u?.unlimited ? 100 : lim > 0 ? Math.max(0, Math.min(100, (used / lim) * 100)) : a.used_percent || 0;
    return `<div class="card" style="${a.enabled ? "" : "opacity:.6"}"><div class="set" style="padding-top:0">
      <span class="pos">${num(a.position || 1)}</span>
      <div class="grow"><div class="t" style="direction:ltr;text-align:start">${esc(a.name || a.email)}</div><div style="margin-top:4px">${pill(a)}</div></div>
      <button class="sw" data-tg="${esc(a.id)}" role="switch" aria-checked="${a.enabled}" aria-label="toggle"></button>
      <button class="ibtn" data-rf="${esc(a.id)}" aria-label="refresh">${ico("refresh")}</button>
      <button class="ibtn" data-rm="${esc(a.id)}" aria-label="remove">${ico("trash")}</button></div>
      <div class="bar ${pct >= 95 ? "bad" : pct >= 85 ? "warn" : ""}"><i style="width:${u?.unlimited ? 100 : Math.max(2, pct)}%"></i></div>
      <p class="sub" style="margin:8px 0 0;direction:ltr;text-align:start">${u?.unlimited ? esc(t("unlimited")) : lim ? `${bstr(used)} / ${bstr(lim)}` : "—"}</p></div>`;
  }).join("");
  $$("[data-tg]", list).forEach((b) => b.onclick = () => accAct(b.dataset.tg, "enabled", { enabled: b.getAttribute("aria-checked") !== "true" }));
  $$("[data-rf]", list).forEach((b) => b.onclick = () => accAct(b.dataset.rf, "refresh", {}));
  $$("[data-rm]", list).forEach((b) => b.onclick = async () => { if (await confirmBox(t("remove_q"), t("remove"), true)) { try { await api("DELETE", `/api/accounts/${encodeURIComponent(b.dataset.rm)}`, {}); await loadAccounts(); pollStatus(); } catch (e) { toast(e.message, "bad"); } } });
}
async function accAct(id, act, body) { try { await api("POST", `/api/accounts/${encodeURIComponent(id)}/${act}`, body); await delay(350); await loadAccounts(); pollStatus(); } catch (e) { toast(e.message, "bad"); } }

/* dialogs */
function dialog(html) { const d = $("#dlg"); d.innerHTML = html; if (!d.open) d.showModal(); return d; }
function confirmBox(text, label, danger) {
  return new Promise((res) => { const d = dialog(`<h2>${esc(text)}</h2><div class="acts"><button class="btn" data-r="0">${esc(t("cancel"))}</button><button class="btn pri ${danger ? "danger" : ""}" data-r="1">${esc(label)}</button></div>`);
    d.onclick = (e) => { const b = e.target.closest("[data-r]"); if (b) { d.close(); res(b.dataset.r === "1"); } }; d.oncancel = () => res(false); });
}
function signInForm(email) {
  const d = dialog(`<h2>${esc(t("signin"))}</h2><p>${esc(t("signin_help"))}</p>
    <div class="field"><label>${esc(t("email"))}</label><input id="em" type="email" autocomplete="username" value="${esc(email)}"></div>
    <div class="field"><label>${esc(t("password"))}</label><input id="pw" type="password" autocomplete="current-password"></div>
    <div class="err" id="er"></div><div class="acts"><button class="btn" data-c>${esc(t("cancel"))}</button><button class="btn pri" id="go">${esc(t("enter"))}</button></div>`);
  d.querySelector("[data-c]").onclick = () => d.close();
  const submit = async () => {
    const e = $("#em", d).value.trim(), p = $("#pw", d).value;
    if (!e.includes("@") || !p) { $("#er", d).textContent = !e.includes("@") ? t("email") : t("password"); return; }
    try { const v = await api("POST", "/api/signin", { email: e, password: p }); followSignIn(v.id); } catch (x) { $("#er", d).textContent = x.message; }
  };
  $("#go", d).onclick = submit; $("#pw", d).onkeydown = (e) => { if (e.key === "Enter") submit(); };
}
function followSignIn(id) {
  const d = dialog(`<h2>${esc(t("working"))}</h2><div id="sb" class="empty"></div><div class="acts" id="sa"><button class="btn" data-c>${esc(t("cancel"))}</button></div>`);
  let sig = "";
  const stop = () => { clearInterval(timer); };
  d.querySelector("[data-c]").onclick = () => { stop(); api("DELETE", `/api/signin/${encodeURIComponent(id)}`, {}).catch(() => {}); d.close(); };
  const timer = setInterval(async () => {
    let v; try { v = await api("GET", `/api/signin/${encodeURIComponent(id)}`); } catch { return; }
    if (!d.open) { stop(); return; }
    const sb = $("#sb", d), sa = $("#sa", d);
    if (v.step === "done") { stop(); sb.textContent = "✓ " + t("acc_ready"); sa.innerHTML = `<button class="btn pri" id="dn">${esc(t("ok"))}</button>`; $("#dn", d).onclick = () => { d.close(); loadAccounts(); pollStatus(); }; return; }
    if (v.step === "failed" || v.step === "cancelled") { stop(); sb.innerHTML = `<div class="err">${esc(v.error || "")}</div>`; sa.innerHTML = `<button class="btn" data-c>${esc(t("close"))}</button><button class="btn pri" id="rt">${esc(t("retry"))}</button>`; sa.querySelector("[data-c]").onclick = () => d.close(); $("#rt", d).onclick = () => signInForm(v.email || ""); return; }
    const s2 = `${v.step}|${v.captcha || ""}|${v.message || ""}`;
    if (v.step.startsWith("need_") && v.step !== "need_email_link") {
      if (s2 !== sig) { sig = s2; sb.innerHTML = `<p>${esc(v.message || "")}</p>${v.captcha ? `<img src="${esc(v.captcha)}" alt="" style="border-radius:12px;width:180px;margin-bottom:10px">` : ""}<div class="field"><input id="cd" placeholder="${esc(v.step === "need_captcha" ? t("captcha") : t("code"))}" autocomplete="one-time-code"></div>`;
        sa.innerHTML = `<button class="btn" data-c>${esc(t("cancel"))}</button><button class="btn pri" id="ct">${esc(t("cont"))}</button>`; sa.querySelector("[data-c]").onclick = () => { stop(); api("DELETE", `/api/signin/${encodeURIComponent(id)}`, {}).catch(() => {}); d.close(); };
        const send = () => api("POST", `/api/signin/${encodeURIComponent(id)}`, { value: $("#cd", d).value.trim() }).catch((e) => toast(e.message, "bad")); $("#ct", d).onclick = send; $("#cd", d).onkeydown = (e) => { if (e.key === "Enter") send(); }; $("#cd", d).focus(); }
    } else if (v.step === "need_email_link") {
      if (s2 !== sig) { sig = s2; sb.innerHTML = `<p>${esc(v.message || "")}</p>`; sa.innerHTML = `<button class="btn pri" id="ln">${esc(t("opened_link"))}</button>`; $("#ln", d).onclick = () => api("POST", `/api/signin/${encodeURIComponent(id)}`, { value: "continue" }); }
    } else if (s2 !== sig) { sig = s2; sb.textContent = v.message || t("working"); }
  }, 1000);
}

/* ---------------- logs ---------------- */
function buildLogs() {
  $("#p-logs").innerHTML = `<div><h2 class="h2">${esc(t("logs"))}</h2><p class="sub">${esc(t("logs_sub"))}</p></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><div class="seg" id="lv">${["all", "INFO", "WARN", "ERROR"].map((l) => `<button data-v="${l}" class="${S.logLevel === l ? "on" : ""}">${l === "all" ? esc(t("all")) : l}</button>`).join("")}</div>
    <span style="flex:1"></span><button class="btn sm" id="lcopy">${esc(t("copy"))}</button><button class="btn sm" id="lclear">${esc(t("clear"))}</button></div><pre class="log" id="logv"></pre>`;
  $("#lv").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; S.logLevel = b.dataset.v; $$("#lv button").forEach((x) => x.classList.toggle("on", x === b)); paintLogs(); };
  $("#lclear").onclick = () => { S.logsClearedAfter = S.logs.at(-1)?.id || 0; paintLogs(); };
  $("#lcopy").onclick = () => navigator.clipboard?.writeText(visibleLogs().map(logLine).join("\n")).then(() => toast(t("copied"), "good"), () => {});
}
const LV = { DEBUG: 0, INFO: 1, WARN: 2, ERROR: 3 };
const visibleLogs = () => S.logs.filter((e) => (!S.logsClearedAfter || e.id > S.logsClearedAfter) && (S.logLevel === "all" || (LV[e.level] ?? 1) >= LV[S.logLevel]));
const logLine = (e) => `${new Date(e.time).toLocaleTimeString("en-GB")} ${String(e.level).padEnd(5)} ${e.message}`;
function paintLogs() {
  const v = $("#logv"); if (!v) return;
  v.innerHTML = visibleLogs().slice(-400).map((e) => `<span class="${e.level === "ERROR" ? "e" : e.level === "WARN" ? "w" : ""}">${esc(logLine(e))}</span>`).join("\n"); v.scrollTop = v.scrollHeight;
}
function startLogs() {
  api("GET", "/api/logs").then((d) => { S.logs = d?.entries || []; if (S.page === "logs") paintLogs(); }).catch(() => {});
  try { const es = new EventSource("/api/logs/stream"); es.onmessage = (m) => { try { const e = JSON.parse(m.data); if (e.id > (S.logs.at(-1)?.id || 0)) { S.logs.push(e); if (S.logs.length > 2000) S.logs.shift(); if (S.page === "logs") paintLogs(); } } catch { /* ignore frame */ } }; } catch { /* optional */ }
}

/* ---------------- settings ---------------- */
function buildSettings() { $("#p-settings").innerHTML = `<div><h2 class="h2">${esc(t("settings"))}</h2></div><div id="setBody" class="empty">…</div>`; }
async function loadSettings() { try { S.config = (await api("GET", "/api/settings")).config; } catch (e) { toast(e.message, "bad"); return; } paintSettings(); }
function modeValue() { const m = S.status?.system_proxy; return m === "tun" ? "tun" : m === "set" ? "set" : "proxy"; }
function paintSettings() {
  const c = S.config; if (!c) return; const sh = S.shell?.settings || {};
  const servers = (c.dns?.servers || []).join(","); const dnsv = !servers ? "system" : servers.includes("1.1.1.1") && servers.includes("8.8.8.8") ? "auto" : servers.includes("1.1.1.1") ? "cloudflare" : servers.includes("8.8.8.8") ? "google" : servers.includes("9.9.9.9") ? "quad9" : "auto";
  const sw = (id, on) => `<button class="sw" id="${id}" role="switch" aria-checked="${!!on}"></button>`;
  const sel = (id, opts, v) => `<select class="sel" id="${id}">${opts.map(([a, b]) => `<option value="${a}" ${a === v ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>`;
  const row = (tt, s, ctl) => `<div class="set"><div class="grow"><div class="t">${esc(tt)}</div>${s ? `<div class="s">${esc(s)}</div>` : ""}</div>${ctl}</div>`;
  $("#setBody").className = ""; $("#setBody").innerHTML = `
    <div class="note">${ico("shield")}<div>${[t("p1"), t("p2"), t("p3")].map(esc).join("<br>")}</div></div>
    <div class="card"><h3>${esc(t("s_conn"))}</h3><div class="seg" id="mode" style="width:100%">${[["proxy", "mode_proxy"], ["set", "mode_system"], ["tun", "mode_tun"]].map(([v, k]) => `<button style="flex:1;padding:10px 4px" data-m="${v}" class="${modeValue() === v ? "on" : ""}">${esc(t(k))}</button>`).join("")}</div>
      <p class="sub" id="modeHint" style="margin:12px 4px 0">${esc(t("mode_" + (modeValue() === "set" ? "system" : modeValue()) + "_d"))}</p></div>
    <div class="card"><h3>${esc(t("s_net"))}</h3>
      ${row(t("dns"), "", sel("dns", [["system", t("dns_system")], ["auto", t("dns_auto")], ["cloudflare", "Cloudflare"], ["google", "Google"], ["quad9", "Quad9"]], dnsv))}
      ${row(t("dns_fallback"), "", sw("dnsfb", c.dns?.fallback_to_system))}
      ${row(t("route_local"), "", sw("route", c.routing?.enabled))}
      ${row(t("route_region"), "", sel("region", [["", t("region_none")], ["ir", t("region_ir")], ["cn", t("region_cn")], ["ru", t("region_ru")], ["tr", t("region_tr")]], c.routing?.region || ""))}
      ${row(t("block_ads"), "", sw("ads", (c.routing?.block || []).includes("geosite:category-ads-all")))}</div>
    ${window.mirza ? `<div class="card"><h3>${esc(t("s_app"))}</h3>
      ${row(t("autostart"), "", sw("autostart", sh.autostart !== false))}${row(t("start_hidden"), "", sw("hidden", sh.startHidden))}
      ${row(t("on_close"), "", sel("closeAct", [["tray", t("close_tray")], ["quit", t("close_quit")]], sh.closeAction || "tray"))}
      ${row(t("open_data"), "", `<button class="btn sm" id="openData">${esc(t("open"))}</button>`)}
      <div class="set"><div class="grow"><div class="t">${esc(t("upd_title"))}</div><div class="s" id="updSub">${esc(t("version"))} ${esc(S.shell?.version || "")}</div></div><button class="btn sm" id="updBtn">${esc(t("upd_check"))}</button></div></div>` : ""}
    <p class="sub" style="text-align:center">${esc(t("version"))} ${esc(S.shell?.version || "")} · engine ${esc(S.status?.version || "—")}</p>`;
  const patch = async (fn) => { try { const cfg = structuredClone(S.config); fn(cfg); await api("PUT", "/api/settings", { config: cfg }); S.config = cfg; toast(t("saved"), "good"); pollStatus(); } catch (e) { toast(e.message, "bad"); loadSettings(); } };
  const tog = (id, fn) => $("#" + id)?.addEventListener("click", (e) => { const b = e.currentTarget, n = b.getAttribute("aria-checked") !== "true"; b.setAttribute("aria-checked", n); fn(n); });
  $("#mode").onclick = async (e) => { const b = e.target.closest("button"); if (!b) return; const m = b.dataset.m; $$("#mode button").forEach((x) => x.classList.toggle("on", x === b));
    if (window.mirza) window.mirza.setMode(m); else await patch((cfg) => { cfg.system_proxy = { ...(cfg.system_proxy || {}), mode: m === "proxy" ? "clear" : m }; }); setTimeout(pollStatus, 1200); };
  const P = { system: [], auto: ["https://1.1.1.1/dns-query", "https://8.8.8.8/dns-query", "https://9.9.9.9/dns-query"], cloudflare: ["https://1.1.1.1/dns-query", "https://1.0.0.1/dns-query"], google: ["https://8.8.8.8/dns-query", "https://8.8.4.4/dns-query"], quad9: ["https://9.9.9.9/dns-query"] };
  $("#dns").onchange = (e) => patch((cfg) => { cfg.dns.servers = P[e.target.value] || []; });
  tog("dnsfb", (n) => patch((cfg) => { cfg.dns.fallback_to_system = n; })); tog("route", (n) => patch((cfg) => { cfg.routing.enabled = n; }));
  $("#region").onchange = (e) => patch((cfg) => { cfg.routing.region = e.target.value; if (e.target.value) cfg.routing.enabled = true; });
  tog("ads", (n) => patch((cfg) => { const r = new Set(cfg.routing.block || []); n ? r.add("geosite:category-ads-all") : r.delete("geosite:category-ads-all"); cfg.routing.block = [...r]; }));
  tog("autostart", (n) => window.mirza?.settings({ autostart: n })); tog("hidden", (n) => window.mirza?.settings({ startHidden: n }));
  if (window.mirza?.update) updateUi();
  $("#closeAct")?.addEventListener("change", (e) => window.mirza?.settings({ closeAction: e.target.value })); $("#openData")?.addEventListener("click", () => window.mirza?.reveal());
}
function openAbout() {
  const d = dialog(`<h2>${esc(t("about_title"))}</h2><p>${esc(t("about_text"))}</p><div class="note">${ico("shield")}<div>${[t("p1"), t("p2"), t("p3")].map(esc).join("<br>")}</div></div><div class="acts"><button class="btn pri" data-c>${esc(t("close"))}</button></div>`);
  d.querySelector("[data-c]").onclick = () => d.close();
}

/* ---------------- boot ---------------- */
function buildAll() { buildHome(); buildShield(); buildServers(); buildAccounts(); buildLogs(); buildSettings(); applyHome(); if (S.booted) go(S.page); }
(async function boot() {
  S.lang = store.get("mirza.lang") || "fa"; S.theme = store.get("mirza.theme") || "dark";
  window.mirza?.onToast?.((p) => toast(p.text, p.kind));
  if (window.mirza) { try { S.shell = await window.mirza.info(); } catch { /* browser preview */ } }
  $$("#p-home,#p-shield,#p-servers,#p-accounts,#p-logs,#p-settings").forEach((x) => x.classList.remove("on")); $("#p-home").classList.add("on");
  applyLang(); await pollStatus(); setInterval(pollStatus, 2000); startLogs();
})();

/* ---------------- app update button ---------------- */
let updTimer = 0;
async function updateUi() {
  const b = $("#updBtn"), sub = $("#updSub"); if (!b) return clearTimeout(updTimer);
  const u = await window.mirza.update.state().catch(() => ({ status: "error", error: "" }));
  const map = { idle: ["upd_check", "upd_s_idle"], checking: ["upd_checking", "upd_s_checking"], latest: ["upd_check", "upd_s_latest"], downloading: ["upd_downloading", "upd_s_downloading"], ready: ["upd_install", "upd_s_ready"], error: ["upd_check", "upd_s_error"], unsupported: ["upd_check", "upd_s_unsupported"] };
  const [bt, st] = map[u.status] || map.idle;
  b.textContent = t(bt) + (u.status === "downloading" ? ` ${u.percent}%` : ""); b.disabled = ["checking", "downloading", "unsupported"].includes(u.status); b.classList.toggle("pri", u.status === "ready");
  sub.textContent = `${t(st)}${u.version && u.status !== "latest" ? " " + u.version : ""}${u.status === "error" && u.error ? " (" + u.error + ")" : ""}`;
  b.onclick = async () => { if (u.status === "ready") { window.mirza.update.install(); return; } await window.mirza.update.check(); updateUi(); };
  clearTimeout(updTimer); if (["checking", "downloading"].includes(u.status)) updTimer = setTimeout(updateUi, 1000);
}
