// Tests the loopback bridge's security rules against a fake engine. Run: node tools/test-bridge.js
"use strict";
const assert = require("assert"), http = require("http"), fs = require("fs"), os = require("os"), path = require("path");
const { startBridge } = require("../src/bridge");

function req(port, opts, body) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: "127.0.0.1", port, ...opts }, (res) => { let b = ""; res.on("data", (c) => (b += c)); res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: b })); });
    r.on("error", reject); if (body) r.write(body); r.end();
  });
}
(async () => {
  let seen = null;
  const engine = http.createServer((q, s) => { seen = { token: q.headers["x-local-token"], cookie: q.headers.cookie, url: q.url }; s.writeHead(200, { "Content-Type": "application/json" }); s.end('{"ok":true}'); });
  await new Promise((r) => engine.listen(0, "127.0.0.1", r));
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "mirza-test-"));
  fs.writeFileSync(path.join(data, "local-api.token"), "SECRET-TOKEN\n");
  fs.writeFileSync(path.join(data, "config.json"), JSON.stringify({ dashboard: { listen: `127.0.0.1:${engine.address().port}` } }));
  const b = await startBridge({ uiDir: path.join(__dirname, "..", "ui"), dataDir: data });
  const host = `127.0.0.1:${b.port}`, ok = [];
  const check = (name, fn) => { fn(); ok.push(name); };

  const home = await req(b.port, { path: "/", headers: { Host: host } });
  check("serves the UI and sets an HttpOnly SameSite=Strict session cookie", () => { assert.strictEqual(home.status, 200); assert.match(home.headers["set-cookie"][0], /HttpOnly; SameSite=Strict/); });
  const cookie = home.headers["set-cookie"][0].split(";")[0];

  const noCookie = await req(b.port, { path: "/api/status", headers: { Host: host } });
  check("refuses /api without the session cookie (other web pages)", () => assert.strictEqual(noCookie.status, 403));

  const good = await req(b.port, { path: "/api/status", headers: { Host: host, Cookie: cookie, Origin: "http://evil.example" } });
  check("forwards GET with the engine token and without the page's cookie", () => { assert.strictEqual(good.status, 200); assert.strictEqual(seen.token, "SECRET-TOKEN"); assert.strictEqual(seen.cookie, undefined); });

  const badHost = await req(b.port, { path: "/api/status", headers: { Host: "evil.example:80", Cookie: cookie } });
  check("refuses a wrong Host header (DNS rebinding)", () => assert.strictEqual(badHost.status, 403));

  const notJson = await req(b.port, { path: "/api/power", method: "POST", headers: { Host: host, Cookie: cookie, "Content-Type": "text/plain" } }, "on");
  check("refuses non-JSON writes", () => assert.strictEqual(notJson.status, 415));

  const crossOrigin = await req(b.port, { path: "/api/power", method: "POST", headers: { Host: host, Cookie: cookie, "Content-Type": "application/json", Origin: "https://evil.example" } }, "{}");
  check("refuses cross-origin writes", () => assert.strictEqual(crossOrigin.status, 403));

  const sameOrigin = await req(b.port, { path: "/api/power", method: "POST", headers: { Host: host, Cookie: cookie, "Content-Type": "application/json", Origin: b.origin } }, '{"on":true}');
  check("accepts a same-origin JSON write", () => assert.strictEqual(sameOrigin.status, 200));

  const trav = await req(b.port, { path: "/..%2fsrc%2fmain.js", headers: { Host: host } });
  check("blocks path traversal out of the UI folder", () => assert.ok([403, 404].includes(trav.status)));

  const put = await req(b.port, { path: "/index.html", method: "POST", headers: { Host: host } });
  check("refuses writes to static files", () => assert.strictEqual(put.status, 405));

  await b.close(); engine.close();
  console.log(ok.map((n) => "  ✓ " + n).join("\n") + `\n${ok.length} checks passed`);
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
