"use strict";
// Mirza privacy shield (Windows). Each option is applied and undone by this file; nothing is left to the user.
// Settings that need administrator rights run in ONE elevated PowerShell (a single UAC prompt), passed as an
// encoded command so there is no script file on disk that could be swapped. What was changed is remembered in
// shield-state.json, so every change can be reverted exactly (also after a crash: the next start reverts leftovers).
const fs = require("fs"), path = require("path"), { spawn } = require("child_process");

const OPTIONS = ["tun", "killswitch", "ipv6", "dns", "webrtc", "location", "timezone", "locale"];
const DEFAULT_OPTIONS = { tun: true, killswitch: true, ipv6: true, dns: true, webrtc: true, location: true, timezone: false, locale: false };
const ADMIN = ["killswitch", "ipv6", "dns", "webrtc", "location", "timezone"];
const ADMIN_KEYS = /^(fw_|fwcore|ipv6|dns_|webrtc|tz|tzauto|loc_m)/, USER_KEYS = /^(culture|geo|loc_u)/;
const TUN_ADAPTER = "Mirza", LEGACY_ADAPTER = "Arman VPN";

// Windows time-zone ids for the exit country (the most populated zone of multi-zone countries).
const TZ = { us: "Eastern Standard Time", ca: "Eastern Standard Time", gb: "GMT Standard Time", ie: "GMT Standard Time", de: "W. Europe Standard Time", fr: "Romance Standard Time",
  nl: "W. Europe Standard Time", ch: "W. Europe Standard Time", at: "W. Europe Standard Time", se: "W. Europe Standard Time", no: "W. Europe Standard Time", dk: "Romance Standard Time",
  be: "Romance Standard Time", es: "Romance Standard Time", it: "W. Europe Standard Time", pl: "Central European Standard Time", cz: "Central Europe Standard Time", ro: "GTB Standard Time",
  fi: "FLE Standard Time", ua: "FLE Standard Time", lt: "FLE Standard Time", lv: "FLE Standard Time", ee: "FLE Standard Time", bg: "FLE Standard Time", gr: "GTB Standard Time", pt: "GMT Standard Time",
  tr: "Turkey Standard Time", ru: "Russian Standard Time", il: "Israel Standard Time", ae: "Arabian Standard Time", jp: "Tokyo Standard Time", kr: "Korea Standard Time", sg: "Singapore Standard Time",
  hk: "China Standard Time", tw: "Taipei Standard Time", in: "India Standard Time", au: "AUS Eastern Standard Time", nz: "New Zealand Standard Time", br: "E. South America Standard Time",
  mx: "Central Standard Time (Mexico)", ar: "Argentina Standard Time", za: "South Africa Standard Time", cl: "Pacific SA Standard Time", co: "SA Pacific Standard Time" };
const tzFor = (cc) => TZ[String(cc || "").toLowerCase()] || null;
const q = (s) => `'${String(s).replace(/'/g, "''")}'`; // PowerShell single-quoted literal

const HEAD = (sf, rf) => `$ErrorActionPreference='Stop'
$sf=${q(sf)};$rf=${q(rf)};$S=@{};$err=@()
if(Test-Path $sf){try{$j=Get-Content $sf -Raw|ConvertFrom-Json;foreach($p in $j.saved.PSObject.Properties){$S[$p.Name]=$p.Value}}catch{}}
function Step($n,[scriptblock]$b){try{& $b}catch{$script:err+="\${n}: $($_.Exception.Message)"}}
function Drop($k){if($S.ContainsKey($k)){$S.Remove($k)}}
function RegSet($k,$n,$v,$t){if(-not (Test-Path $k)){New-Item $k -Force|Out-Null};Set-ItemProperty -Path $k -Name $n -Value $v -Type $t}
function RegGet($k,$n){try{(Get-ItemProperty -Path $k -Name $n -ErrorAction Stop).$n}catch{$null}}
function RegBack($k,$n,$old,$t){if($null -eq $old){Remove-ItemProperty -Path $k -Name $n -ErrorAction SilentlyContinue}else{RegSet $k $n $old $t}}
`;
const TAIL = (rf) => `@{ok=($err.Count -eq 0);errors=$err;saved=$S}|ConvertTo-Json -Depth 5 -Compress|Set-Content -Path ${q(rf)} -Encoding UTF8\n`;

const LOC_M = "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\location";
const LOC_U = "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\location";
const WEBRTC = [["HKLM:\\SOFTWARE\\Policies\\Google\\Chrome", "WebRtcIPHandling", "disable_non_proxied_udp", "String"],
  ["HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge", "WebRtcIPHandling", "disable_non_proxied_udp", "String"],
  ["HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave", "WebRtcIPHandling", "disable_non_proxied_udp", "String"],
  ["HKLM:\\SOFTWARE\\Policies\\Mozilla\\Firefox\\Preferences", "media.peerconnection.ice.default_address_only", 1, "DWord"],
  ["HKLM:\\SOFTWARE\\Policies\\Mozilla\\Firefox\\Preferences", "media.peerconnection.ice.no_host", 1, "DWord"]];

// Snippets: [apply, restore] per option. Restore does nothing when nothing was saved.
function snippets(ctx) {
  const exes = (ctx.exes || []).map(q).join(",") || "";
  return {
    ipv6: [
      `Step ipv6 {if(-not $S.ContainsKey('ipv6')){$S['ipv6']=@(Get-NetAdapterBinding -ComponentID ms_tcpip6|?{$_.Enabled}|%{$_.Name})};foreach($n in @($S['ipv6'])){Disable-NetAdapterBinding -Name $n -ComponentID ms_tcpip6 -ErrorAction SilentlyContinue}}`,
      `Step ipv6 {if($S.ContainsKey('ipv6')){foreach($n in @($S['ipv6'])){Enable-NetAdapterBinding -Name $n -ComponentID ms_tcpip6 -ErrorAction SilentlyContinue};Drop 'ipv6'}}`],
    dns: [
      `Step dns {$k='HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\DNSClient';if(-not $S.ContainsKey('dns_sm')){$S['dns_sm']=RegGet $k 'DisableSmartNameResolution';$S['dns_mc']=RegGet $k 'EnableMulticast'};RegSet $k 'DisableSmartNameResolution' 1 DWord;RegSet $k 'EnableMulticast' 0 DWord;Clear-DnsClientCache}`,
      `Step dns {if($S.ContainsKey('dns_sm')){$k='HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\DNSClient';RegBack $k 'DisableSmartNameResolution' $S['dns_sm'] DWord;RegBack $k 'EnableMulticast' $S['dns_mc'] DWord;Drop 'dns_sm';Drop 'dns_mc';Clear-DnsClientCache}}`],
    killswitch: [
      `Step fw {$al=@(${q(TUN_ADAPTER)},${q(LEGACY_ADAPTER)}|?{Get-NetAdapter -Name $_ -ErrorAction SilentlyContinue});if(${ctx.tun ? "$true" : "$false"} -and $al.Count -eq 0){throw 'the tunnel adapter was not found, so the kill switch was not turned on (it would cut your internet)'}
if(-not $S.ContainsKey('fw_Domain')){foreach($p in Get-NetFirewallProfile){$S['fw_'+$p.Name]=[string]$p.DefaultOutboundAction};$S['fwcore']=@(Get-NetFirewallRule -DisplayName 'Core Networking - DNS (UDP-Out)' -ErrorAction SilentlyContinue|?{$_.Enabled -eq 'True'}|%{$_.Name})}
Get-NetFirewallRule -Group MirzaShield -ErrorAction SilentlyContinue|Remove-NetFirewallRule
$x=@(${exes});$svc=Get-CimInstance Win32_Service -Filter "DisplayName='Mirza Network Service' OR DisplayName='Arman VPN TUN'" -ErrorAction SilentlyContinue;if($svc){$m=[regex]::Match($svc.PathName,'^"?([^"]+?\\.exe)');if($m.Success){$x+=$m.Groups[1].Value}}
foreach($e in $x){if(Test-Path $e){New-NetFirewallRule -DisplayName ('Mirza Shield: '+(Split-Path $e -Leaf)) -Group MirzaShield -Direction Outbound -Program $e -Action Allow -Profile Any|Out-Null}}
foreach($ia in $al){New-NetFirewallRule -DisplayName ('Mirza Shield: tunnel adapter '+$ia) -Group MirzaShield -Direction Outbound -InterfaceAlias $ia -Action Allow -Profile Any|Out-Null}
foreach($n in @($S['fwcore'])){Disable-NetFirewallRule -Name $n}
Set-NetFirewallProfile -All -DefaultOutboundAction Block}`,
      `Step fw {if($S.ContainsKey('fw_Domain')){foreach($p in 'Domain','Private','Public'){$v=$S['fw_'+$p];if($v -in 'Allow','Block','NotConfigured'){Set-NetFirewallProfile -Name $p -DefaultOutboundAction $v};Drop ('fw_'+$p)}
foreach($n in @($S['fwcore'])){Enable-NetFirewallRule -Name $n};Drop 'fwcore'};Get-NetFirewallRule -Group MirzaShield -ErrorAction SilentlyContinue|Remove-NetFirewallRule}`],
    webrtc: [
      `Step webrtc {$add=@();${WEBRTC.map(([k, n, v, t]) => `if($null -eq (RegGet ${q(k)} ${q(n)})){RegSet ${q(k)} ${q(n)} ${typeof v === "number" ? v : q(v)} ${t};$add+=${q(k + "|" + n)}}`).join(";")};if($S.ContainsKey('webrtc')){$add+=@($S['webrtc'])};$S['webrtc']=@($add|Select-Object -Unique)}`,
      `Step webrtc {if($S.ContainsKey('webrtc')){foreach($a in @($S['webrtc'])){$i=$a.LastIndexOf('|');Remove-ItemProperty -Path $a.Substring(0,$i) -Name $a.Substring($i+1) -ErrorAction SilentlyContinue};Drop 'webrtc'}}`],
    location: [
      `Step locm {if(-not $S.ContainsKey('loc_m')){$S['loc_m']=RegGet ${q(LOC_M)} 'Value'};RegSet ${q(LOC_M)} 'Value' 'Deny' String;RegSet 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\LocationAndSensors' 'DisableLocation' 1 DWord}`,
      `Step locm {if($S.ContainsKey('loc_m')){RegBack ${q(LOC_M)} 'Value' $S['loc_m'] String;Remove-ItemProperty -Path 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\LocationAndSensors' -Name DisableLocation -ErrorAction SilentlyContinue;Drop 'loc_m'}}`],
    location_user: [
      `Step locu {if(-not $S.ContainsKey('loc_u')){$S['loc_u']=RegGet ${q(LOC_U)} 'Value'};RegSet ${q(LOC_U)} 'Value' 'Deny' String}`,
      `Step locu {if($S.ContainsKey('loc_u')){RegBack ${q(LOC_U)} 'Value' $S['loc_u'] String;Drop 'loc_u'}}`],
    timezone: [
      `Step tz {if(-not $S.ContainsKey('tz')){$S['tz']=(tzutil /g);$S['tzauto']=RegGet 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\tzautoupdate' 'Start'};if(${q(ctx.tz || "")} -ne ''){Set-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\tzautoupdate' -Name Start -Value 4;tzutil /s ${q(ctx.tz || "")}}}`,
      `Step tz {if($S.ContainsKey('tz')){if($S['tzauto'] -ne $null){Set-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\tzautoupdate' -Name Start -Value $S['tzauto']};if([string]$S['tz'] -match '^[\\w .()+,/&-]+$'){tzutil /s ([string]$S['tz'])};Drop 'tz';Drop 'tzauto'}}`],
    locale: [
      `Step locale {if(-not $S.ContainsKey('culture')){$S['culture']=(Get-Culture).Name;$S['geo']=(Get-WinHomeLocation).GeoId};Set-Culture en-US;Set-WinHomeLocation -GeoId 244}`,
      `Step locale {if($S.ContainsKey('culture')){if([string]$S['culture'] -match '^[A-Za-z-]{2,12}$'){Set-Culture ([string]$S['culture'])};if($S['geo']){Set-WinHomeLocation -GeoId ([int]$S['geo'])};Drop 'culture';Drop 'geo'}}`],
  };
}

// Builds the script of one scope ("admin" or "user") that brings the system to exactly `opts`.
function buildScript(scope, opts, ctx) {
  const sn = snippets(ctx), parts = [HEAD(ctx.stateFile, ctx.resultFile)];
  const pick = (name, on) => parts.push(sn[name][on ? 0 : 1]);
  if (scope === "admin") {
    for (const k of ["killswitch", "ipv6", "dns", "webrtc", "timezone"]) pick(k, !!opts[k]);
    pick("location", !!opts.location);
  } else {
    pick("location_user", !!opts.location); pick("locale", !!opts.locale);
  }
  parts.push(TAIL(ctx.resultFile));
  return parts.join("\n");
}
const encode = (script) => Buffer.from(script, "utf16le").toString("base64");

function ps(args, { timeout = 120000 } = {}) {
  return new Promise((resolve) => {
    let out = "", err = "";
    // stdin is closed up front: a PowerShell that inherits an open pipe can wait for it forever.
    const exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const c = spawn(fs.existsSync(exe) ? exe : "powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", ...args], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    const t = setTimeout(() => { try { c.kill(); } catch { /* gone */ } }, timeout);
    c.stdout.on("data", (d) => { out += d; }); c.stderr.on("data", (d) => { err += d; });
    c.on("error", (e) => { clearTimeout(t); resolve({ code: -1, out, err: e.message }); });
    c.on("exit", (code) => { clearTimeout(t); resolve({ code, out, err }); });
  });
}

class Shield {
  // dir: folder for the state file; exes: programs the kill switch lets through; log: logger
  constructor({ dir, exes, log }) {
    this.dir = dir; this.exes = exes; this.log = log || (() => {});
    this.stateFile = path.join(dir, "shield-state.json"); this.resultFile = path.join(dir, "shield-result.json");
    this.state = { active: false, options: { ...DEFAULT_OPTIONS }, saved: {} };
    try { const raw = JSON.parse(fs.readFileSync(this.stateFile, "utf8")); if (raw && typeof raw === "object") { this.state.options = this.clean(raw.options); this.state.saved = raw.saved && typeof raw.saved === "object" ? raw.saved : {}; this.state.active = !!raw.active; } } catch { /* first run */ }
    this.busy = false; this.exec = ps; // exec is replaceable for tests
  }
  logRun(scope, r) { // shield.log keeps the last run of each scope so a failure can be diagnosed
    try { fs.appendFileSync(path.join(this.dir, "shield.log"), `[${new Date().toISOString()}] ${scope} exit=${r.code} ${(r.err || "").trim().slice(0, 600)} ${(r.out || "").trim().slice(0, 300)}\n`); } catch { /* not fatal */ }
  }
  supported() { return process.platform === "win32"; }
  clean(o) { const r = { ...DEFAULT_OPTIONS }; for (const k of OPTIONS) if (o && typeof o[k] === "boolean") r[k] = o[k]; return r; }
  persist() { try { fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(this.stateFile, JSON.stringify(this.state, null, 2)); } catch { /* not fatal */ } }
  info() { return { supported: this.supported(), active: this.state.active, busy: this.busy, options: this.state.options }; }
  setOptions(o) { this.state.options = this.clean({ ...this.state.options, ...o }); this.persist(); }
  hasLeftovers() { return Object.keys(this.state.saved).length > 0; }

  // Runs one scope; returns { ok, errors }.
  async run(scope, opts, tz) {
    const ctx = { stateFile: this.stateFile, resultFile: this.resultFile, exes: this.exes, tz, tun: !!opts.tun };
    try { fs.rmSync(this.resultFile, { force: true }); } catch { /* none */ }
    const b64 = encode(buildScript(scope, opts, ctx));
    let r;
    if (scope === "admin") {
      const cmd = `try{Start-Process -FilePath powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand','${b64}'}catch{exit 3}`;
      r = await this.exec(["-Command", cmd], { timeout: 300000 });
      if (r.code === 3) return { ok: false, declined: true, errors: ["administrator approval was declined"] };
    } else r = await this.exec(["-EncodedCommand", b64]);
    this.logRun(scope, r);
    let res; try { res = JSON.parse(fs.readFileSync(this.resultFile, "utf8").replace(/^﻿/, "")); } catch { return { ok: false, errors: [`${scope}: no result (exit ${r.code}${r.err ? ", " + r.err.trim().split("\n")[0].slice(0, 160) : ""})`] }; }
    const keep = scope === "admin" ? ADMIN_KEYS : USER_KEYS, saved = res.saved || {};
    for (const k of Object.keys(this.state.saved)) if (keep.test(k)) delete this.state.saved[k];
    for (const k of Object.keys(saved)) if (keep.test(k)) this.state.saved[k] = saved[k];
    this.persist();
    return { ok: !!res.ok, errors: res.errors ? [].concat(res.errors) : [] };
  }

  // Brings the system to `opts` (scopes with nothing to do are skipped: no needless UAC prompt).
  async apply(opts, tz) {
    if (!this.supported()) return { ok: false, errors: ["the shield works on Windows only"] };
    const needAdmin = ADMIN.some((k) => opts[k]) || Object.keys(this.state.saved).some((k) => ADMIN_KEYS.test(k));
    const needUser = opts.location || opts.locale || Object.keys(this.state.saved).some((k) => USER_KEYS.test(k));
    const errors = []; let declined = false;
    if (needUser) { const r = await this.run("user", opts, tz); errors.push(...r.errors); }
    if (needAdmin) { const r = await this.run("admin", opts, tz); errors.push(...r.errors); declined = !!r.declined; }
    return { ok: errors.length === 0, declined, errors };
  }
  async revertAll() { return this.apply(this.clean(Object.fromEntries(OPTIONS.map((k) => [k, false]))), null); }

  // Compares the machine with what an exit in `cc` looks like. Each row: { id, ok: true|false|null, detail }.
  async check(exit) {
    const script = `$r=@{};try{$r.tz=(tzutil /g)}catch{};try{$r.v6=@(Get-NetAdapterBinding -ComponentID ms_tcpip6|?{$_.Enabled -and $_.Name -ne ${q(TUN_ADAPTER)}}|%{$_.Name})}catch{};try{$r.culture=(Get-Culture).Name;$r.geo=(Get-WinHomeLocation).GeoId}catch{};try{$r.loc=(Get-ItemProperty ${q(LOC_M)} -ErrorAction Stop).Value}catch{};try{$r.fw=@(Get-NetFirewallProfile|%{[string]$_.DefaultOutboundAction})}catch{};try{$r.sm=(Get-ItemProperty 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows NT\\DNSClient' -ErrorAction Stop).DisableSmartNameResolution}catch{};try{$r.ad=@(Get-NetAdapter|%{@{n=$_.Name;d=$_.InterfaceDescription;s=[string]$_.Status}})}catch{};try{$r.proxy=(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings').ProxyEnable}catch{};try{$r.proc=@(Get-Process|?{$_.Name -match 'mirza|arman|aether'}|%{$_.Name}|Sort-Object -Unique)}catch{};try{$r.routes=@(Get-NetRoute -DestinationPrefix '0.0.0.0/0'|%{@{i=$_.InterfaceAlias;m=$_.RouteMetric}})}catch{};try{$r.dns=@(Get-DnsClientServerAddress -AddressFamily IPv4|?{$_.ServerAddresses}|%{@{i=$_.InterfaceAlias;a=($_.ServerAddresses -join ',')}})}catch{};try{$r.ip=(Invoke-RestMethod 'https://api.ip.sb/ip' -TimeoutSec 8).ToString().Trim()}catch{$r.ip=$null};$r|ConvertTo-Json -Depth 4 -Compress`;
    const r = await this.exec(["-EncodedCommand", encode(script)], { timeout: 30000 });
    let d = {}; try { d = JSON.parse(r.out); } catch { /* leave empty */ }
    const rows = [], want = tzFor(exit?.country_code), blocked = (d.fw || []).every((x) => x === "Block") && (d.fw || []).length > 0;
    rows.push({ id: "ip", ok: d.ip ? d.ip === exit?.ipv4 : blocked ? true : null, detail: d.ip ? d.ip : blocked ? "blocked" : "" });
    rows.push({ id: "ipv6", ok: !(d.v6 && [].concat(d.v6).length), detail: [].concat(d.v6 || []).join(", ") });
    rows.push({ id: "dns", ok: d.sm === 1 || blocked, detail: "" });
    rows.push({ id: "tz", ok: want ? d.tz === want : null, detail: d.tz || "" });
    rows.push({ id: "loc", ok: d.loc === "Deny", detail: d.loc || "" });
    rows.push({ id: "lang", ok: d.geo === 244 && /^en-US$/i.test(d.culture || ""), detail: `${d.culture || ""}` });
    rows.push({ id: "fw", ok: blocked, detail: "" });
    // What a desktop app can see of the tunnel itself.
    const ads = [].concat(d.ad || []).filter((a) => a && a.s === "Up"), mine = ads.filter((a) => /mirza|arman|wintun|tunnel|vpn|tap/i.test(`${a.n} ${a.d}`));
    rows.push({ id: "adname", ok: !mine.some((a) => /vpn|tap|tun\b|wintun|wireguard/i.test(a.n)), detail: mine.map((a) => a.n).join(", ") });
    rows.push({ id: "addesc", ok: mine.some((a) => /wintun|tunnel/i.test(a.d)) ? null : true, detail: mine.map((a) => a.d).join(", ") });
    rows.push({ id: "proc", ok: null, detail: [].concat(d.proc || []).join(", ") });
    rows.push({ id: "proxy", ok: d.proxy !== 1, detail: d.proxy === 1 ? "on" : "off" });
    try { fs.writeFileSync(path.join(this.dir, "shield-report.json"), JSON.stringify({ at: new Date().toISOString(), exit: exit || null, raw: d, rows }, null, 2)); } catch { /* not fatal */ }
    return rows;
  }
}

module.exports = { Shield, OPTIONS, DEFAULT_OPTIONS, buildScript, tzFor, encode };
