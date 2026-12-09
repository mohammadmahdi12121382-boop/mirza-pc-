"use strict";
// The only calls the page can make into the desktop shell.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("mirza", {
  info: () => ipcRenderer.invoke("shell:info"),
  settings: (patch) => ipcRenderer.send("shell:settings", patch),
  setMode: (mode) => ipcRenderer.send("shell:mode", mode),
  reveal: () => ipcRenderer.send("shell:reveal"),
  update: { state: () => ipcRenderer.invoke("update:state"), check: () => ipcRenderer.invoke("update:check"), install: () => ipcRenderer.send("update:install") },
  shield: { get: () => ipcRenderer.invoke("shield:get"), set: (on) => ipcRenderer.invoke("shield:set", !!on), options: (patch) => ipcRenderer.invoke("shield:options", patch), check: () => ipcRenderer.invoke("shield:check") },
  onToast: (cb) => ipcRenderer.on("shell:toast", (_e, p) => cb(p)),
});
