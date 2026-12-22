<div align="center">

# 🔥 INFERNO — Protect Every Connection

**A local-first network protection desktop app by [SabrWare](https://github.com/salahuddinselim).**

Tauri 2 · React 19 · strict TypeScript · Rust IPC bridge · Go Core Service · SQLite

[![CI](https://github.com/salahuddinselim/Inferno/actions/workflows/ci.yml/badge.svg)](https://github.com/salahuddinselim/Inferno/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)](#platform-support)

</div>

---

INFERNO is a network protection application with a simple promise: **the desktop
app never touches your network — the backend does all privileged work.** The UI
talks to a local Core Service over an authenticated IPC channel, and every value
on screen is either *real backend data* or *clearly labeled preview data*.
Nothing claims to protect you when it doesn't.

```
┌────────────────────────┐   typed Tauri commands   ┌──────────────────┐
│  React 19 frontend     │ ───────────────────────▶ │  Rust IPC bridge │
│  (10 screens, TS)      │ ◀─────────────────────── │  (unprivileged)  │
└────────────────────────┘                          └────────┬─────────┘
                                     authenticated challenge-response  │
                          Windows named pipe  │  Unix domain socket
                                                       ┌────────▼─────────┐
                                                       │  Go Core Service │
                                                       │  SQLite · health │
                                                       └──────────────────┘
```

## Status: what's real today

| Area | State |
| --- | --- |
| Desktop shell (fixed 1280×800 window, custom title bar, light/dark, glass) | ✅ shipped |
| Go Core Service (config, JSON logs, SQLite + checksum-verified migrations, health registry, graceful shutdown) | ✅ shipped |
| Authenticated IPC (HMAC-SHA256 challenge, pipe SDDL + client-SID checks on Windows, Unix socket elsewhere, 1 MiB frame cap, bounded retries) | ✅ shipped |
| Dashboard, protection status, diagnostics, settings, device discovery (passive ARP cache), rules, activity, schedules, updates, security | ✅ real backend data |
| DNS filtering engine (UDP/TCP, cache, upstream forwarding, metrics), policy engine, blocklist ingestion with rollback, DNS snapshot/apply/restore | ✅ shipped in the Core Service |
| Windows service mode (SCM registration, crash recovery, cross-privilege IPC), registered by the MSI and NSIS installers | ✅ verified on Windows 11 |
| Whole-network protection (multi-interface LAN binding, IPv4/IPv6, open-resolver prevention, router guidance) | ✅ shipped in the Core Service |
| Auto-update | ❌ not built yet — see [roadmap](#roadmap) |

> **Honesty is a feature.** Screens mark their data source ("Backend data" /
> "Demo / preview"), protection is never inferred from connectivity, and the
> Core Service never returns internal errors over IPC.

## Quick start

Prerequisites: **Node 20.19+**, **Rust 1.77+** ([rustup](https://rustup.rs)),
**Go 1.26+**. Linux additionally needs the Tauri system libraries:

```bash
# Debian/Ubuntu
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

```bash
git clone https://github.com/salahuddinselim/Inferno.git
cd INFERNO
npm install

npm run dev            # frontend only, http://localhost:1420
npm run tauri dev      # full desktop app (spawns the Core Service for you)

# Core Service on its own
cd services/core
go test -race ./... && go vet ./...
go run ./cmd/inferno-service
```

State lives in `%PROGRAMDATA%\SabrWare\INFERNO` (Windows), `~/.config/INFERNO`
(Linux) or `~/Library/Application Support/INFERNO` (macOS) — override with
`INFERNO_DATA_DIR`. Other knobs: `INFERNO_LOG_LEVEL`, `INFERNO_ENV`,
`INFERNO_SHUTDOWN_TIMEOUT`, `INFERNO_HEALTH_INTERVAL`, `INFERNO_PIPE_NAME`,
`INFERNO_DNS_ADDR`, `INFERNO_DNS_UPSTREAMS`.

## Build an installer

```bash
# Windows — MSI + NSIS (bundles the Go service as a Tauri resource)
powershell -File scripts\build-installer.ps1
# → apps/desktop/src-tauri/target/release/bundle/{msi,nsis}/

# macOS / Linux — bundles for the host OS
npm run tauri build
```

The Windows installer auto-starts the Core Service with the app and survives
UI exit; the service keeps its SQLite state between runs. Uninstall from
Windows "Apps & features" (entry: **INFERNO**).

**Verified on this codebase (Windows 11):** installer built → installed → app
launched → service auto-spawned → the Rust integration suite authenticated over
the pipe and exercised all 10 IPC commands against the live SQLite-backed
service (`cargo test --lib -- --ignored`).

## Auto-update (Milestone 10) ✅ Configured

Signed auto-updates are implemented via Tauri's updater plugin (`@tauri-apps/plugin-updater` / `tauri-plugin-updater`). The bundle config has `createUpdaterArtifacts: true` and a GitHub Releases endpoint.

**✅ Already done:**
- Signing keypair generated (`npm run tauri signer generate`)
- Public key added to `tauri.conf.json` → `plugins.updater.pubkey`
- `createUpdaterArtifacts: true` in bundle config
- GitHub Releases endpoint configured

**To enable for releases:**
```bash
# 1. Set signing environment variables (copy .env.example → .env and fill in)
cp .env.example .env
# Edit .env with your TAURI_SIGNING_PRIVATE_KEY and PASSWORD

# 2. Build signed installer + updater artifacts
# Windows (MSI + NSIS + latest.json + .msi/.exe.sig)
powershell -File scripts\build-installer.ps1

# 3. Upload artifacts to GitHub Releases
# Go to https://github.com/salahuddinselim/Inferno/releases/new
# Tag: v0.1.0 (matches tauri.conf.json version + package.json)
# Upload: *.msi, *.exe, latest.json, *.sig files from target/release/bundle/
# Publish release

# 4. Users on v0.1.0 will auto-detect update within 6 hours (or click "Check for updates")
```

**Environment variables for CI/CD:**
| Variable | Purpose |
|----------|---------|
| `TAURI_SIGNING_PRIVATE_KEY` | Base64-encoded Ed25519 private key |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Key password (`inferno-signer-2026`) |
| `GH_TOKEN` | GitHub token for uploading releases (optional, for CI) |

See `.env.example` for template.

## Platform support

| Platform | Transport | Status |
| --- | --- | --- |
| Windows 10/11 | named pipe + SDDL + client-SID verification | ✅ full — installers, auto-spawn, e2e-verified |
| macOS | Unix domain socket + 0600 key | ✅ supported — CI bundles it |
| Linux | Unix domain socket + 0600 key | ✅ supported — CI bundles it |
| Android / iOS | Tauri 2 mobile | 🧭 planned — see roadmap |

The Go service cross-compiles for `linux` and `darwin` out of the box
(`CGO_ENABLED=0 GOOS=<os> go build ./cmd/inferno-service`).

## Roadmap

Milestones are acceptance-gated in [`docs/MILESTONE_PLAN.md`](docs/MILESTONE_PLAN.md) —
each has test criteria that must pass before the next starts.

| # | Milestone | State |
| --- | --- | --- |
| 0–2 | Audit, Go foundation, secure IPC | ✅ done |
| 3 | DNS engine (UDP/TCP listener, cache, metrics) | ✅ done |
| 4 | Filtering & blocklists (category engine, atomic index swap, rollback) | ✅ done |
| 5 | Local PC protection (adapter discovery, apply/verify/restore) | ✅ verified elevated on Windows 11 |
| 6 | Windows service integration (SCM, recovery actions) | ✅ done — installer registers the service |
| 7 | Whole-network protection (LAN binding, router guide) | ✅ multi-interface, IPv4/IPv6, open-resolver prevention, router guide |
| 8 | Advanced protection (bypass detection, DoH/IPv6 awareness) | ✅ dual-stack filtering, honest DoH/VPN detection, strict mode, tamper monitor |
| 9 | Remaining logic (real analytics, scheduler, updates) | ✅ scheduler, analytics and updates wired |
| 10 | Production QA, signed auto-updates, release | 🟡 auto-updater configured (keypair + pubkey), CI/CD + release upload pending |
| 11 | **Mobile (Android/iOS) via Tauri 2** — embed or pair the Core Service with a mobile transport, then `tauri android init` / `tauri ios init` | 🧭 exploratory |

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for the
development setup, the IPC-command checklist, the honesty rules for UI data,
and the CI gates. Good first issues are tagged `good first issue`.

For security issues, please follow [SECURITY.md](SECURITY.md) — no public
issues for vulnerabilities.

## Documentation

| Doc | Contents |
| --- | --- |
| [docs/MILESTONE_PLAN.md](docs/MILESTONE_PLAN.md) | Acceptance-gated roadmap |
| [docs/BACKEND_ARCHITECTURE.md](docs/BACKEND_ARCHITECTURE.md) | Service internals and environment |
| [docs/IPC_PROTOCOL.md](docs/IPC_PROTOCOL.md) | Frames, handshake, error codes, command registry |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | SQLite schema |
| [docs/BACKEND_INTEGRATION.md](docs/BACKEND_INTEGRATION.md) | Which screens use which source |
| [docs/FIXES_2026-12.md](docs/FIXES_2026-12.md) | Audit findings, fixes, update strategy |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | Tokens and components |

## License

[MIT](LICENSE) © SabrWare. The flame emblem in `logo/` and the UI reference in
`UIDESIGN/` are SabrWare design assets.
