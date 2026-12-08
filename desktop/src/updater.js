"use strict";
// Mirza self-update: reads the public GitHub releases of this project (latest.yml, SHA-512 checked by
// electron-updater), downloads in the background, and installs silently when Mirza is quit or on request.
let au = null, ready = false, onChange = () => {};
function init(app, notify) {
  onChange = notify || onChange;
  if (!app.isPackaged) return;
  try { au = require("electron-updater").autoUpdater; } catch { return; }
  au.autoDownload = true; au.autoInstallOnAppQuit = false; au.allowPrerelease = false;
  au.on("update-downloaded", (i) => { ready = true; onChange(i.version); });
  au.on("error", (e) => console.log(`[mirza] update: ${e && e.message}`));
  const check = () => au.checkForUpdates().catch(() => {});
  setTimeout(check, 15000); setInterval(check, 6 * 3600 * 1000);
}
const isReady = () => ready;
// Silent install; relaunch=true starts Mirza again afterwards.
function install(relaunch) { if (au && ready) { au.quitAndInstall(true, relaunch); return true; } return false; }
module.exports = { init, isReady, install };
