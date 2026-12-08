"use strict";
// Runs the Go engine (arman-vpn-core) for the desktop app and keeps it alive.
// The engine stops when its standard input closes, and restores the system proxy when it exits.
const { spawn } = require("child_process"), fs = require("fs"), path = require("path"), net = require("net");
const { engineCall } = require("./bridge");

function freePort(from) {
  const tryPort = (p) => new Promise((res) => { const s = net.createServer(); s.once("error", () => res(false)); s.once("listening", () => s.close(() => res(true))); s.listen(p, "127.0.0.1"); });
  return (async () => { for (let p = from + 1; p < from + 200; p++) if (await tryPort(p)) return p; return from + 1; })();
}

class Engine {
  constructor({ exe, dataDir, log = () => {} }) { Object.assign(this, { exe, dataDir, log }); this.child = null; this.stopping = false; this.startedAt = 0; this.lastError = null; this.moves = 0; }
  get running() { return !!this.child; }
  start() {
    if (this.child || this.stopping) return;
    if (!fs.existsSync(this.exe)) { this.lastError = { code: "no_core", detail: this.exe }; return; }
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.lastError = null; this.startedAt = Date.now();
    const child = spawn(this.exe, ["-app", "-data-dir", this.dataDir], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"], cwd: path.dirname(this.exe) });
    this.child = child; child.stdout.on("data", () => {}); child.stderr.setEncoding("utf8");
    let buf = "";
    child.stderr.on("data", (chunk) => { buf += chunk; let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).replace(/\r$/, ""); buf = buf.slice(i + 1);
      if (line.startsWith("app-error: ")) { const rest = line.slice(11), sp = rest.indexOf(" "); this.lastError = sp < 0 ? { code: rest, detail: "" } : { code: rest.slice(0, sp), detail: rest.slice(sp + 1) }; }
      this.log(`engine: ${line}`); } });
    child.on("error", (e) => { this.lastError = { code: "spawn", detail: e.message }; this.log(`engine spawn failed: ${e.message}`); });
    child.on("exit", async (code) => {
      if (this.child !== child) return; this.child = null; this.log(`engine exited: ${code}`);
      if (this.stopping) return;
      const fast = Date.now() - this.startedAt < 15000;
      if (fast && this.lastError?.code === "dashboard_port_in_use" && this.moves < 3) { this.moves++; await this.moveApiPort(); }
      else if (fast) { this.fastFails = (this.fastFails || 0) + 1; if (this.fastFails > 3) return; }
      setTimeout(() => this.start(), fast ? 2000 : 500);
    });
  }
  async moveApiPort() {
    const file = path.join(this.dataDir, "config.json");
    let cfg = {}; try { cfg = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* none yet */ }
    const cur = cfg?.dashboard?.listen || "127.0.0.1:10820", at = cur.lastIndexOf(":");
    const port = await freePort(parseInt(cur.slice(at + 1), 10) || 10820);
    cfg.dashboard = { ...(cfg.dashboard || {}), listen: `${at < 0 ? "127.0.0.1" : cur.slice(0, at)}:${port}` };
    fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
  }
  async stop() {
    this.stopping = true; const child = this.child; if (!child) return;
    await engineCall(this.dataDir, "POST", "/api/app/exit", {}, 1500);
    await new Promise((r) => setTimeout(r, 300)); try { child.stdin.end(); } catch { /* gone */ }
    for (let i = 0; i < 40 && this.child; i++) await new Promise((r) => setTimeout(r, 100));
    if (this.child) { try { child.kill(); } catch { /* gone */ } }
  }
}
module.exports = { Engine };
