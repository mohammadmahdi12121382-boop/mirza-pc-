# Security notes

**Verify what you install.** Releases come only from this repository's GitHub Actions; compare the file with `SHA256SUMS.txt`.

**Local trust boundary.** The engine listens on `127.0.0.1` and is protected by a token file in the app's data folder
(`%APPDATA%\Mirza\engine`). The desktop shell's bridge adds that token; the page never sees it. Anything that can read your
user profile can read the token, as with any per-user application.

**Engine.** Same behaviour as the original project (shared relays, relay list, saved account credentials, WARP engine). Mirza only adds the interface and branding.

**Privacy shield.** The options change Windows settings (firewall default outbound policy, IPv6 bindings, DNS client policy, browser WebRTC policies, location consent, time zone, region). Administrator changes run in one elevated PowerShell passed as an encoded command (no script file to swap); what was changed is saved in `shield-state.json` so it can be undone exactly. Mirza undoes everything when you turn the shield off, when it quits, and at the next start after a crash, so the kill switch cannot trap you offline.

**What leaves the computer** (from the engine's source): Mozilla's accounts/VPN servers, DNS-over-HTTPS resolvers (Cloudflare/Google/Quad9),
relay manifests on GitHub, `ip.sb` (exit-IP lookup), connectivity probes (gstatic, msftconnecttest, Cloudflare trace), community routing lists on GitHub (`geosite.dat`, `geoip.dat`, `iran.dat`)
and flag images. No telemetry.

**Updates.** Auto-update is off in this build (no signing key). To enable it you must generate an Ed25519 key (`core/tools/sign`), build with
`-X .../internal/signing.Key=<public>` and sign `SHA256SUMS.txt` in CI. Do not enable it without that.

Report problems privately to the repository owner.
