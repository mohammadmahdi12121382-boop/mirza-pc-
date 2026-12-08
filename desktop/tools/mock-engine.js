// Development stand-in for the Go engine: serves ui/ and a fake /api/* so the interface can be
// designed and tested without the core. `node tools/mock-engine.js [port]`
"use strict";
const http = require("http"), fs = require("fs"), path = require("path");
const UI = path.join(__dirname, "..", "ui"), PORT = Number(process.argv[2]) || 5173;
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const st = { on: false, pending: false, since: null, sel: "", sysproxy: "clear", up: 0, down: 0,
  accounts: [{ id: "a1", name: "demo@example.com", email: "demo@example.com", position: 1, enabled: true, active: true, status: "ready", usage: { limit_bytes: 50 * 2 ** 30, remaining_bytes: 38 * 2 ** 30 } },
             { id: "a2", name: "spare@example.com", email: "spare@example.com", position: 2, enabled: true, active: false, status: "ready", usage: { limit_bytes: 50 * 2 ** 30, remaining_bytes: 50 * 2 ** 30 } }],
  config: { dns: { servers: ["https://1.1.1.1/dns-query", "https://8.8.8.8/dns-query", "https://9.9.9.9/dns-query"], fallback_to_system: true }, routing: { enabled: true, region: "ir", block: [] }, system_proxy: { mode: "clear" } },
  logs: [], signin: null };
const CODES = ["us", "de", "nl", "gb", "fr", "ca", "se", "jp", "sg", "fi", "ch", "at", "it", "es", "au", "br"];
const NAMES = { us: "United States", de: "Germany", nl: "Netherlands", gb: "United Kingdom", fr: "France", ca: "Canada", se: "Sweden", jp: "Japan", sg: "Singapore", fi: "Finland", ch: "Switzerland", at: "Austria", it: "Italy", es: "Spain", au: "Australia", br: "Brazil" };
const locs = CODES.map((c, i) => ({ code: c.toUpperCase(), name: NAMES[c], city: "", ping_ms: 90 + i * 37 }));
let logId = 0; const sse = new Set();
function log(level, message) { const e = { id: ++logId, level, time: new Date().toISOString(), message }; st.logs.push(e); st.logs = st.logs.slice(-300); sse.forEach((r) => r.write(`data: ${JSON.stringify(e)}\n\n`)); }
log("INFO", "mock engine started"); log("INFO", "server list loaded count=16");
setInterval(() => { if (st.on) { st.rateD = 300e3 + Math.random() * 4e6; st.rateU = 20e3 + Math.random() * 600e3; st.down += st.rateD * 2; st.up += st.rateU * 2; } else st.rateD = st.rateU = 0; }, 2000);
function status() {
  const code = (st.sel && st.sel !== "fastest" ? st.sel : "de").toUpperCase();
  const used = 50 * 2 ** 30 - st.accounts[0].usage.remaining_bytes;
  return { state: { phase: st.on ? "running" : "stopped" }, connect_pending: st.pending, selection: st.sel, selection_name: "", system_proxy: st.sysproxy, system_proxy_supported: true, tun_supported: true,
    version: "mock-0", accounts: { total: st.accounts.length }, active_account: st.accounts[0], switch_threshold_percent: 95,
    proxy: st.on ? { country_code: code, country_name: NAMES[code.toLowerCase()], transport: "h2", listen: "127.0.0.1:10810", started_at: st.since } : null,
    exit: st.on ? { ipv4: "203.0.113.7", country_code: code, country_name: NAMES[code.toLowerCase()] } : null,
    traffic: { up: st.up, down: st.down, up_rate: st.rateU || 0, down_rate: st.rateD || 0 }, last_test: st.on ? { ok: true, response_ms: 212 } : null, _used: used };
}
const json = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
const body = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { try { r(JSON.parse(b || "{}")); } catch { r({}); } }); });
http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x"), p = u.pathname, m = req.method;
  if (p.startsWith("/api/")) {
    const b = m === "GET" || m === "DELETE" ? {} : await body(req); const delayMs = (ms) => new Promise((r) => setTimeout(r, ms));
    if (p === "/api/status") return json(res, 200, status());
    if (p === "/api/power") { st.pending = true; log("INFO", b.on ? "connecting" : "disconnecting"); await delayMs(1600); st.pending = false; st.on = !!b.on; st.since = st.on ? new Date().toISOString() : null; log("INFO", st.on ? "tunnel up" : "tunnel down"); return json(res, 200, {}); }
    if (p === "/api/locations") return json(res, 200, { locations: locs });
    if (p === "/api/locations/ping") return json(res, 200, { locations: locs.map((l) => ({ ...l, ping_ms: 60 + Math.round(Math.random() * 900) })) });
    if (p === "/api/location") { st.sel = String(b.country || "").toUpperCase() === "FASTEST" ? "fastest" : String(b.country || "").toLowerCase(); return json(res, 200, {}); }
    if (p === "/api/accounts") return json(res, 200, { accounts: st.accounts, switch_threshold_percent: 95 });
    let mm;
    if ((mm = p.match(/^\/api\/accounts\/([^/]+)\/enabled$/))) { const a = st.accounts.find((x) => x.id === mm[1]); if (a) a.enabled = !!b.enabled; return json(res, 200, {}); }
    if ((mm = p.match(/^\/api\/accounts\/([^/]+)\/refresh$/))) return json(res, 200, {});
    if ((mm = p.match(/^\/api\/accounts\/([^/]+)$/)) && m === "DELETE") { st.accounts = st.accounts.filter((x) => x.id !== mm[1]); return json(res, 200, {}); }
    if (p === "/api/signin" && m === "POST") { st.signin = { id: "s1", email: b.email, n: 0 }; return json(res, 202, { id: "s1", step: "working", email: b.email }); }
    if ((mm = p.match(/^\/api\/signin\/([^/]+)$/))) {
      if (m === "POST") { st.signin.n = 2; return json(res, 200, {}); } if (m === "DELETE") { st.signin = null; return json(res, 200, {}); }
      const s = st.signin; if (!s) return json(res, 404, { error: "gone" }); s.n++;
      if (s.n < 3) return json(res, 200, { id: s.id, email: s.email, step: "working", message: "Signing in…" });
      if (s.n < 5 && !s.coded) return json(res, 200, { id: s.id, email: s.email, step: "need_email_code", message: "Enter the 6-digit code sent to " + s.email });
      if (!s.done) { s.done = true; st.accounts.push({ id: "a" + Date.now(), name: s.email, email: s.email, position: st.accounts.length + 1, enabled: true, active: false, status: "ready", usage: { limit_bytes: 50 * 2 ** 30, remaining_bytes: 50 * 2 ** 30 } }); }
      return json(res, 200, { id: s.id, email: s.email, step: "done" });
    }
    if (p === "/api/settings" && m === "GET") return json(res, 200, { config: st.config });
    if (p === "/api/settings" && m === "PUT") { st.config = b.config; st.sysproxy = st.config.system_proxy?.mode === "clear" ? "clear" : st.config.system_proxy?.mode || "clear"; return json(res, 200, {}); }
    if (p === "/api/system-proxy") { st.sysproxy = b.mode; return json(res, 200, {}); }
    if (p === "/api/logs") return json(res, 200, { entries: st.logs });
    if (p === "/api/logs/stream") { res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" }); res.write(": ok\n\n"); sse.add(res); req.on("close", () => sse.delete(res)); return; }
    return json(res, 404, { error: "not found in mock" });
  }
  const f = path.normalize(path.join(UI, p === "/" ? "index.html" : decodeURIComponent(p)));
  if (!f.startsWith(UI)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end("not found"); } res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(d); });
}).listen(PORT, "127.0.0.1", () => console.log(`mirza mock engine on http://127.0.0.1:${PORT}`));
