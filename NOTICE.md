# Notice

Mirza is free software under the **GNU General Public License v3.0 or later** (see `LICENSE`).

## Origin

The folder `core/` is a modified copy of the Go engine from
<https://github.com/armanlife/firefox-vpn-client> (GPL-3.0), taken from its public `main` branch.
The Android/mobile code and Flutter app of that project are not included.
Fonts: Vazirmatn (SIL OFL 1.1, `desktop/ui/fonts/OFL.txt`). Flag images: flag-icons (MIT, `core/internal/service/web/flags`).

## Changes made to the engine (GPL §5a)

The engine's behaviour is unchanged. Only these non-functional edits exist:

- `internal/update/update.go`: the release URL points to this project; builds without an update key take no updates (same as the original without its key).
- `internal/desktop/programs.go`: `mirza.exe` is registered as one of the app's own programs.
- Branding strings in `cmd/arman-vpn-core`, `cmd/arman-vpn-tun`, `internal/desktop/platform_other.go`.
- Removed: the mobile bindings (`core/mobile`).
- The pinned, checksum-verified WARP engine (`aether.exe`) is bundled in the installer as in the original release.

The privacy shield (`desktop/src/shield.js`) is new and separate from the engine.

The interface (`desktop/ui`), the desktop shell (`desktop/src`) and the build workflow are new.

## Your responsibilities

- The "Mirza" name and the logo are yours: make sure you hold the rights to them.
- "Mozilla" and "Firefox" are trademarks of their owners. Mirza is independent software.
- Use Mozilla's service only in line with its terms; quota and availability are Mozilla's.
