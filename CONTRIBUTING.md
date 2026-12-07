# Contributing to INFERNO

Thank you for wanting to improve INFERNO! This document gets you from clone to
first pull request.

## Project layout

```
apps/desktop/            Tauri 2 desktop app
  src/                   React 19 + strict TypeScript + Tailwind v4 frontend
    services/            Typed service interfaces — the integration seam
      tauri/             Real backend adapters (typed Tauri commands)
      mock/              Clearly labeled preview adapters
  src-tauri/             Rust window manager + authenticated IPC bridge
services/core/           Go Core Service (config, SQLite, IPC server, health)
  internal/api/          Versioned IPC contract (source of truth)
  internal/ipc/          Transport: Windows named pipes / Unix domain sockets
  internal/service/      Command handlers
  migrations/            Embedded, checksum-verified SQL migrations
shared/contracts/        TypeScript mirror of the IPC contract
docs/                    Architecture, protocol, milestone plan, audit reports
```

## Development setup

Prerequisites: **Node 20.19+**, **Rust 1.77+**, and **Go 1.26+**. Platform
specifics:

- **Windows:** WebView2 (preinstalled on Windows 10/11). NSIS/WiX are fetched
  automatically when bundling.
- **macOS:** Xcode Command Line Tools (`xcode-select --install`).
- **Linux (Debian/Ubuntu):**
  `sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev`

```bash
npm install                      # frontend deps
npm run dev                      # Vite dev server on http://localhost:1420
npm run tauri dev                # full desktop app with hot reload
cd services/core && go run ./cmd/inferno-service   # backend on its own
```

The desktop app spawns the Core Service automatically (and skips it when one is
already listening). Set `INFERNO_DATA_DIR` to relocate all state; see
`docs/BACKEND_ARCHITECTURE.md` for the full environment variable list.

## Test gates

CI runs all of these on Windows, macOS and Linux — please run the relevant ones
locally before pushing:

```bash
npm run typecheck && npm run test && npm run build      # frontend
cd apps/desktop/src-tauri && cargo test --lib           # Rust bridge
cd services/core && go vet ./... && go test -race ./... # Go service
```

Tests that need a live Core Service are marked `#[ignore]` in Rust; run them
with the service up: `cargo test --lib -- --ignored`.

## Ground rules

1. **Honesty in the UI.** Anything simulated must stay clearly labeled
   ("Demo / preview"). Never imply that protection, filtering or detection is
   active when it is not — see the "Not implemented yet" section of the README
   for what is real today.
2. **Backend owns privileged operations.** The desktop app stays unprivileged;
   no shell execution and no generic forward-command IPC.
3. **Contracts first.** New IPC commands start in `internal/api` (Go) and are
   mirrored in `shared/contracts/ipc/contracts.ts`, then wired Rust → adapter →
   registry (checklist below).
4. **Validate at every boundary.** Zod in the frontend, serde in Rust, typed
   decoding plus the settings validator in Go.
5. **Milestone gates.** `docs/MILESTONE_PLAN.md` defines the acceptance tests
   per milestone. Do not start the next milestone in a PR that claims the
   current one.

### Adding an IPC command (checklist)

1. Command + payload/response types in `services/core/internal/api/contracts.go`.
2. Handler in `services/core/internal/service/commands.go`, registered in
   `NewRegistry`; unit tests in the same package.
3. Typed Tauri command in `apps/desktop/src-tauri/src/lib.rs` — never a generic
   forward command.
4. Adapter method in `apps/desktop/src/services/tauri/adapters.ts`, registry
   entry swapped in `apps/desktop/src/services/index.ts`, TypeScript mirror in
   `shared/contracts/ipc/contracts.ts`.
5. Tests: Go handler test, Rust `bridge_all_commands` entry, frontend mapping.

## Platform support

| Platform | Status |
| --- | --- |
| Windows | fully supported (named-pipe transport, NSIS + MSI installers) |
| macOS / Linux | supported via the Unix-socket transport (`go build` cross-compiles; CI builds bundles) |
| Android / iOS | planned — Tauri 2 mobile; the service must embed or pair with a local transport first (see roadmap in README) |

## Pull requests

- One logical change per PR; include or update tests for behavior changes.
- Update docs when you change the protocol, schema, or user-visible behavior.
- Keep the CI matrix green; a maintainer will review after CI passes.

## Reporting bugs and security issues

Open a GitHub Issue for bugs with steps to reproduce, expected vs actual
behavior, and logs (`%PROGRAMDATA%\SabrWare\INFERNO\logs` on Windows,
`~/.config/INFERNO/logs` on Linux, `~/Library/Application Support/INFERNO/logs`
on macOS). Logs contain no browsing content or credentials by design — please
keep it that way.

For security vulnerabilities, **do not open a public issue** — see
`SECURITY.md`.
