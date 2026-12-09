"use strict";
// Mirza self-update: reads the public GitHub releases of this project (latest.yml, SHA-512 checked by
// electron-updater), downloads in the background, and installs silently when Mirza is quit or on request.
let au = null, ready = false, onChange = () => {};
const st = { status: "idle", version: "", percent: 0, error: "" };
function init(app, notify) {
  onChange = notify || onChange;
  if (!app.isPackaged) { st.status = "unsupported"; return; }
  try { au = require("electron-updater").autoUpdater; } catch { return; }
  au.autoDownload = true; au.autoInstallOnAppQuit = false; au.allowPrerelease = false;
  au.on("checking-for-update", () => { if (!ready) st.status = "checking"; });
  au.on("update-available", (i) => { st.status = "downloading"; st.version = i.version; st.percent = 0; });
  au.on("update-not-available", () => { if (!ready) st.status = "latest"; });
  au.on("download-progress", (p) => { st.status = "downloading"; st.percent = Math.round(p.percent || 0); });
  au.on("update-downloaded", (i) => { ready = true; st.status = "ready"; st.version = i.version; onChange(i.version); });
  au.on("error", (e) => { st.status = "error"; st.error = String((e && e.message) || e).split("\n")[0].slice(0, 160); console.log(`[mirza] update: ${st.error}`); });
  const check = () => au.checkForUpdates().catch(() => {});
  setTimeout(check, 15000); setInterval(check, 6 * 3600 * 1000);
}
const isReady = () => ready;
const state = () => ({ ...st });
function check() { if (au && !ready && st.status !== "downloading") { st.status = "checking"; au.checkForUpdates().catch(() => {}); } return state(); }
// Silent install; relaunch=true starts Mirza again afterwards.
function install(relaunch) { if (au && ready) { au.quitAndInstall(true, relaunch); return true; } return false; }
module.exports = { init, isReady, install, state, check };
