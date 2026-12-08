"use strict";
// Loopback bridge between the Mirza window and the Go engine.
//  - serves the UI files;
//  - forwards /api/* to the engine, adding the engine's local token (which never reaches the page);
//  - refuses anything that is not the Mirza window itself: wrong Host (DNS rebinding), no session
//    cookie (other web pages), cross-origin or non-JSON writes (CSRF).
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");

const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon" };
const COOKIE = "mirza_session";

function engineEndpoint(dataDir) {
  let token = "";
  try { token = fs.readFileSync(path.join(dataDir, "local-api.token"), "utf8").trim(); } catch { /* engine not started yet */ }
  if (!token) return null;
  let listen = "127.0.0.1:10820";
  try { const l = JSON.parse(fs.readFileSync(path.join(dataDir, "config.json"), "utf8"))?.dashboard?.listen; if (typeof l === "string" && l.includes(":")) listen = l; } catch { /* default */ }
  const at = listen.lastIndexOf(":"); let host = listen.slice(0, at).replace(/^\[|\]$/g, ""); const port = parseInt(listen.slice(at + 1), 10) || 10820;
  if (!host || host === "0.0.0.0" || host === "::") host = "127.0.0.1";
  return { host, port, token };
}

function equal(a, b) { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function cookieOf(req, name) { for (const part of String(req.headers.cookie || "").split(";")) { const [k, ...v] = part.trim().split("="); if (k === name) return v.join("="); } return ""; }

function startBridge({ uiDir, dataDir }) {
  const secret = crypto.randomBytes(24).toString("hex");
  const root = path.resolve(uiDir);
  let origin = "";
  const deny = (res, code, msg) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: msg })); };

  const server = http.createServer((req, res) => {
    const port = server.address().port;
    if (req.headers.host !== `127.0.0.1:${port}`) return deny(res, 403, "bad host");
    const url = new URL(req.url, origin || "http://127.0.0.1");

    if (url.pathname.startsWith("/api/")) {
      if (!equal(cookieOf(req, COOKIE), secret)) return deny(res, 403, "no session");
      if (req.method !== "GET" && req.method !== "HEAD") {
        if (!String(req.headers["content-type"] || "").startsWith("application/json")) return deny(res, 415, "requests must be JSON");
        if (req.headers.origin && req.headers.origin !== origin) return deny(res, 403, "cross-origin request refused");
      }
      const ep = engineEndpoint(dataDir);
      if (!ep) return deny(res, 503, "the engine is starting");
      const headers = { ...req.headers };
      for (const h of ["host", "origin", "referer", "cookie", "x-local-token"]) delete headers[h];
      headers["X-Local-Token"] = ep.token; headers.host = `${ep.host}:${ep.port}`;
      const up = http.request({ host: ep.host, port: ep.port, path: req.url, method: req.method, headers }, (r) => { res.writeHead(r.statusCode || 502, r.headers); r.pipe(res); });
      up.on("error", () => { if (!res.headersSent) deny(res, 503, "the engine is not answering"); else res.end(); });
      res.on("close", () => up.destroy());
      req.pipe(up); return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") return deny(res, 405, "method not allowed");
    let rel; try { rel = decodeURIComponent(url.pathname); } catch { return deny(res, 400, "bad path"); }
    if (rel === "/" || rel === "") rel = "/index.html";
    const file = path.resolve(root, "." + rel);
    if (file !== root && !file.startsWith(root + path.sep)) return deny(res, 403, "forbidden");
    fs.readFile(file, (err, data) => {
      if (err) return deny(res, 404, "not found");
      const h = { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" };
      if (rel === "/index.html") h["Set-Cookie"] = `${COOKIE}=${secret}; HttpOnly; SameSite=Strict; Path=/`;
      res.writeHead(200, h); res.end(data);
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => { const port = server.address().port; origin = `http://127.0.0.1:${port}`; resolve({ port, origin, secret, close: () => new Promise((r) => server.close(r)) }); });
  });
}

// Small helper for the shell itself (tray, shutdown): call the engine directly with its token.
function engineCall(dataDir, method, apiPath, body, timeout = 4000) {
  return new Promise((resolve) => {
    const ep = engineEndpoint(dataDir); if (!ep) return resolve(null);
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const headers = { "X-Local-Token": ep.token }; if (payload) { headers["Content-Type"] = "application/json"; headers["Content-Length"] = payload.length; }
    const r = http.request({ host: ep.host, port: ep.port, path: apiPath, method, headers, timeout }, (res) => { let b = ""; res.setEncoding("utf8"); res.on("data", (c) => (b += c)); res.on("end", () => { try { resolve(JSON.parse(b)); } catch { resolve(res.statusCode < 400 ? {} : null); } }); });
    r.on("timeout", () => r.destroy()); r.on("error", () => resolve(null)); r.end(payload);
  });
}

module.exports = { startBridge, engineEndpoint, engineCall };
