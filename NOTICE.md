# Notice

Mirza is free software under the **GNU General Public License v3.0 or later** (see `LICENSE`).

## Origin

The folder `core/` is a modified copy of the Go engine from
<https://github.com/armanlife/firefox-vpn-client> (GPL-3.0), taken from its public `main` branch.
The Android/mobile code and Flutter app of that project are not included.
Fonts: Vazirmatn (SIL OFL 1.1, `desktop/ui/fonts/OFL.txt`). Flag images: flag-icons (MIT, `core/internal/service/web/flags`).

## Changes made to the engine (GPL §5a)

- `internal/config/config.go`: shared relays are off by default.
- `internal/service/auto_relay.go`: the remote relay manifest list is empty (no download of a relay list).
- `internal/service/daemon.go`, `internal/service/backup.go`, `cmd/arman-vpn-core/commands.go`: the Firefox account password is never stored; an old stored password is wiped on sign-in.
- `internal/update/update.go`: the release URL points to this project (`OWNER` placeholder); builds without an update key take no updates.
- `internal/desktop/programs.go`: `mirza.exe` is registered as one of the app's own programs.
- Branding strings in `cmd/arman-vpn-core`, `cmd/arman-vpn-tun`, `internal/desktop/platform_other.go`.
- Removed: the mobile bindings (`core/mobile`).

The interface (`desktop/ui`), the desktop shell (`desktop/src`) and the build workflow are new.

## Your responsibilities

- The "Mirza" name and the logo are yours: make sure you hold the rights to them.
- "Mozilla" and "Firefox" are trademarks of their owners. Mirza is independent software.
- Use Mozilla's service only in line with its terms; quota and availability are Mozilla's.
