"use strict";
// Offline checks of the shield's script builder and state handling (no Windows needed).
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const { Shield, OPTIONS, buildScript, tzFor, encode } = require("../src/shield");
let n = 0; const ok = (name, fn) => { fn(); n++; console.log("  ✓ " + name); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shield-"));
const ctx = { stateFile: path.join(dir, "s.json"), resultFile: path.join(dir, "r.json"), exes: ["C:\\M\\mirza.exe"], tz: "Eastern Standard Time" };
const all = Object.fromEntries(OPTIONS.map((k) => [k, true])), none = Object.fromEntries(OPTIONS.map((k) => [k, false]));

ok("apply script changes things, restore script only restores", () => {
  const a = buildScript("admin", all, ctx), r = buildScript("admin", none, ctx);
  for (const w of ["Set-NetFirewallProfile -All -DefaultOutboundAction Block", "Disable-NetAdapterBinding", "tzutil /s 'Eastern Standard Time'", "disable_non_proxied_udp", "'Deny'"]) assert(a.includes(w), w);
  for (const w of ["Set-NetFirewallProfile -All", "Disable-NetAdapterBinding", "New-NetFirewallRule", "Set-Culture en-US"]) assert(!r.includes(w), "restore must not " + w);
});
ok("every apply is paired with a restore of the same saved key", () => {
  const r = buildScript("admin", none, ctx);
  for (const k of ["fw_Domain", "ipv6", "dns_sm", "webrtc", "tz", "loc_m"]) assert(r.includes(`ContainsKey('${k}')`), k);
  assert(buildScript("user", none, ctx).includes("ContainsKey('culture')"));
});
ok("a hostile time-zone value cannot break out of its quotes", () => {
  const s = buildScript("admin", { ...none, timezone: true }, { ...ctx, tz: "X'; Remove-Item C:\\ -Recurse; '" });
  assert(s.includes("tzutil /s 'X''; Remove-Item C:\\ -Recurse; '''"));
});
ok("no double-quoted PowerShell string has a `$name:` (that is a scope-qualified variable and a parse error)", () => {
  for (const sc of ["admin", "user"]) for (const o of [all, none]) for (const m of buildScript(sc, o, ctx).matchAll(/"[^"\n]*"/g)) assert(!/\$\w+:/.test(m[0]), m[0]);
});
ok("the kill switch refuses to start without the tunnel adapter, and only allows adapters that exist", () => {
  const s = buildScript("admin", { ...none, killswitch: true }, { ...ctx, tun: true });
  assert(s.includes("Get-NetAdapter -Name $_") && s.includes("foreach($ia in $al)") && s.includes("-and $al.Count -eq 0"));
  assert(buildScript("admin", { ...none, killswitch: true }, { ...ctx, tun: false }).includes("if($false -and"));
});
ok("the encoded command stays under the Windows limit", () => assert(encode(buildScript("admin", all, ctx)).length < 24000));
ok("time zones follow the exit country", () => { assert.strictEqual(tzFor("US"), "Eastern Standard Time"); assert.strictEqual(tzFor("de"), "W. Europe Standard Time"); assert.strictEqual(tzFor("zz"), null); });

(async () => {
  const sh = new Shield({ dir, exes: ctx.exes });
  const calls = [];
  sh.exec = async (args) => { // fake PowerShell: records the scope and writes a result like the script would
    calls.push(args.includes("-Command") ? "admin" : "user");
    const saved = calls[calls.length - 1] === "admin" ? { fw_Domain: "Allow", ipv6: ["Wi-Fi"], tz: "Iran Standard Time" } : { culture: "fa-IR", geo: 116 };
    fs.writeFileSync(sh.resultFile, JSON.stringify({ ok: true, errors: [], saved }));
    return { code: 0, out: "", err: "" };
  };
  Object.defineProperty(sh, "supported", { value: () => true });
  const r = await sh.apply({ ...sh.state.options, locale: true }, "Eastern Standard Time");
  ok("apply runs both scopes and remembers what to undo", () => { assert(r.ok); assert.deepStrictEqual(calls, ["user", "admin"]); assert(sh.hasLeftovers()); assert.strictEqual(sh.state.saved.culture, "fa-IR"); assert.strictEqual(sh.state.saved.tz, "Iran Standard Time"); });
  ok("state survives a restart", () => { const again = new Shield({ dir, exes: [] }); assert.strictEqual(again.state.saved.fw_Domain, "Allow"); assert(again.hasLeftovers()); });
  sh.exec = async () => { fs.writeFileSync(sh.resultFile, JSON.stringify({ ok: true, errors: [], saved: {} })); return { code: 0, out: "", err: "" }; };
  await sh.revertAll();
  ok("reverting clears the saved state", () => assert(!sh.hasLeftovers()));
  ok("nothing to do means no administrator prompt", async () => { calls.length = 0; sh.exec = async () => { calls.push("x"); return { code: 0 }; }; await sh.apply(sh.clean(none), null); assert.strictEqual(calls.length, 0); });
  console.log(`${n} checks passed`);
})();
