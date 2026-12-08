"use strict";
// Mirza desktop shell: window, tray, autostart, and the lifetime of the Go engine.
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, nativeImage, session } = require("electron");
const fs = require("fs"), path = require("path"), { spawn } = require("child_process");
const { startBridge, engineCall } = require("./bridge");
const { Engine } = require("./engine");
const updater = require("./updater");

const argv = process.argv.slice(1);
const flag = (n) => argv.some((a) => a === n || a.startsWith(n + "="));
const arg = (n) => { const a = argv.find((x) => x.startsWith(n + "=")); return a ? a.slice(n.length + 1) : null; };

const UI_DIR = path.join(__dirname, "..", "ui");
const ENGINE_DIR = app.isPackaged ? path.join(process.resourcesPath, "engine") : path.join(__dirname, "..", "engine");
const CORE_EXE = arg("--core") || process.env.MIRZA_CORE || path.join(ENGINE_DIR, "arman-vpn-core.exe");
const TUN_EXE = path.join(path.dirname(CORE_EXE), "arman-vpn-tun.exe");
const DATA_DIR = arg("--data-dir") || path.join(app.getPath("userData"), "engine");
const HIDDEN = (flag("--hidden") || flag("--autostart")) && !flag("--show");

const DEFAULTS = { language: "", autostart: false, startHidden: false, closeAction: "tray" };
let settings = { ...DEFAULTS }, win = null, tray = null, bridge = null, engine = null, quitting = false, lastStatus = null;
const settingsFile = () => path.join(app.getPath("userData"), "app-settings.json");
function loadSettings() { try { const raw = JSON.parse(fs.readFileSync(settingsFile(), "utf8")); for (const k of Object.keys(DEFAULTS)) if (typeof raw[k] === typeof DEFAULTS[k]) settings[k] = raw[k]; } catch { /* first run */ } }
function saveSettings(patch) {
  for (const k of Object.keys(DEFAULTS)) if (patch && typeof patch[k] === typeof DEFAULTS[k]) settings[k] = patch[k];
  try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch { /* not fatal */ }
  if (patch && "autostart" in patch || patch && "startHidden" in patch) applyAutostart();
}
function applyAutostart() { try { app.setLoginItemSettings({ openAtLogin: settings.autostart, args: settings.startHidden ? ["--autostart", "--hidden"] : ["--autostart", "--show"] }); } catch { /* unsupported */ } }

const T = { fa: { open: "باز کردن میرزا", connect: "اتصال", disconnect: "قطع اتصال", quit: "خروج", upd: "نصب به‌روزرسانی و راه‌اندازی دوباره", updToast: "نسخهٔ تازه آماده است", on: "وصل", off: "قطع" }, en: { open: "Open Mirza", connect: "Connect", disconnect: "Disconnect", quit: "Quit", upd: "Install update and restart", updToast: "A new version is ready", on: "Connected", off: "Disconnected" } };
const tr = (k) => (T[settings.language === "en" ? "en" : "fa"][k]);

function createWindow() {
  win = new BrowserWindow({ width: 480, height: 860, minWidth: 400, minHeight: 640, show: false, backgroundColor: "#141519", title: "Mirza", icon: path.join(UI_DIR, "img", "logo-256.png"), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false } });
  win.setMenuBarVisibility(false);
  win.loadURL(bridge.origin + "/");
  win.once("ready-to-show", () => { if (!HIDDEN && !(settings.startHidden && flag("--autostart"))) win.show(); });
  // The page never navigates away and never opens windows; https links go to the real browser.
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(bridge.origin + "/")) e.preventDefault(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.on("close", (e) => {
    if (quitting) return;
    if (settings.closeAction === "quit") { e.preventDefault(); quit(); } else { e.preventDefault(); win.hide(); }
  });
}
const showWindow = () => { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); };

function updateTray() {
  if (!tray) return;
  const on = lastStatus?.state?.phase === "running";
  tray.setImage(nativeImage.createFromPath(path.join(__dirname, "assets", on ? "tray-on.png" : "tray-off.png")).resize({ width: 20, height: 20 }));
  tray.setToolTip(`Mirza · ${tr(on ? "on" : "off")}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: tr("open"), click: showWindow },
    { label: on ? tr("disconnect") : tr("connect"), enabled: !!lastStatus && (lastStatus.accounts?.total || 0) > 0, click: () => engineCall(DATA_DIR, "POST", "/api/power", { on: !on }) },
    ...(updater.isReady() ? [{ label: tr("upd"), click: () => quit(true) }] : []),
    { type: "separator" }, { label: tr("quit"), click: () => quit() }]));
}
async function tick() { lastStatus = await engineCall(DATA_DIR, "GET", "/api/status"); updateTray(); }

function runTun(cmd) {
  return new Promise((resolve) => {
    if (!fs.existsSync(TUN_EXE)) return resolve({ ok: false, code: -1, text: "the TUN helper is missing" });
    let text = ""; const c = spawn(TUN_EXE, [cmd], { windowsHide: false });
    c.stderr.on("data", (d) => { text += d; }); c.on("error", (e) => resolve({ ok: false, code: -1, text: e.message }));
    c.on("exit", (code) => resolve(code === 0 ? { ok: true, code } : code === 3 ? { ok: false, code, text: "declined" } : { ok: false, code, text: text.split("\n")[0] }));
  });
}
async function setMode(mode) {
  if (!["proxy", "set", "tun"].includes(mode)) return;
  if (mode === "tun") { const r = await runTun("install"); if (!r.ok) { if (r.code !== 3) win?.webContents.send("shell:toast", { kind: "bad", text: `TUN: ${r.text}` }); return; } }
  await engineCall(DATA_DIR, "POST", "/api/system-proxy", { mode: mode === "proxy" ? "clear" : mode });
  setTimeout(tick, 1000);
}

async function quit(relaunch = false) {
  if (quitting) return; quitting = true;
  try { await engine?.stop(); } catch { /* best effort */ }
  tray?.destroy(); tray = null;
  if (updater.install(relaunch)) return;  // installs the downloaded update, then exits
  app.exit(0);
}

if (!app.requestSingleInstanceLock()) { app.quit(); } else {
  app.on("second-instance", showWindow);
  app.on("window-all-closed", () => { /* lives in the tray; quit() ends it */ });
  app.on("before-quit", (e) => { if (!quitting) { e.preventDefault(); quit(); } });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    loadSettings();
    ipcMain.handle("shell:info", () => ({ version: app.getVersion(), dataDir: DATA_DIR, settings }));
    ipcMain.on("shell:settings", (_e, patch) => saveSettings(patch || {}));
    ipcMain.on("shell:mode", (_e, mode) => setMode(String(mode)));
    ipcMain.on("shell:reveal", () => shell.openPath(DATA_DIR));
    engine = new Engine({ exe: CORE_EXE, dataDir: DATA_DIR, log: (m) => console.log(`[mirza] ${m}`) });
    engine.start();
    bridge = await startBridge({ uiDir: UI_DIR, dataDir: DATA_DIR });
    createWindow();
    updater.init(app, () => { updateTray(); win?.webContents.send("shell:toast", { kind: "ok", text: tr("updToast") }); });
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "assets", "tray-off.png")).resize({ width: 20, height: 20 }));
    tray.on("click", showWindow); updateTray(); tick(); setInterval(tick, 2500);
  });
}
