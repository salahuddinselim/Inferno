# Backend Architecture

SabrWare / INFERNO. The system runs as two processes with least privilege.

## Process A — INFERNO Desktop (existing Tauri app)

- React UI, Zustand state, TanStack Query data lifecycle.
- Tauri Rust bridge: transport only, no privileged networking.
- Talks to the Core Service over an authenticated Windows Named Pipe.
- Never independently changes DNS, firewall or adapter settings.

## Process B — INFERNO Core Service (`inferno-service.exe`)

- Runs as a Windows service (local system or a dedicated low-privilege account with narrowly granted rights).
- Owns DNS filtering, policy evaluation, blocklists, devices, network configuration, firewall rules, scheduler, database, updates and diagnostics.
- Continues running when the UI closes.
- Recoverable from unexpected termination through SCM recovery actions (Milestone 6).

## Module map (`services/core/internal`)

| Package | Responsibility | Status |
| --- | --- | --- |
| `config` | Paths, environment overrides, validation | Implemented M1 |
| `repository` | Settings/devices/rules/events/categories abstractions | Implemented M2 |
| `devices` | Passive ARP-cache discovery (no active scanning) | Implemented M2 |
| `logging` | Structured JSON logs to stdout + file | Implemented M1 |
| `version` | Product/company identity, version | Implemented M1 |
| `database` | SQLite open, migrations, integrity, settings, events | Implemented M1 |
| `migrations` | Embedded SQL migrations | Implemented M1 |
| `health` | Thread-safe health registry and monitor | Implemented M1 |
| `app` | Lifecycle, ordered startup/shutdown | Implemented M1 (foundation) |
| `api` | Versioned request/response contracts and validation | Implemented M2 |
| `ipc` | Named pipe server, ACL, challenge auth, framing, event queue | Implemented M2 |
| `protection` | Wires DNS, policy, blocklists and the database event sink into the service lifecycle | Implemented M3/M4 |
| `service` | Command registry with SQLite-backed handlers | Implemented M2 |
| `dns` | Resolver, cache, UDP/TCP, upstream | Implemented M3 |
| `policy` | Decision pipeline and precedence | Implemented M4 |
| `filtering` | Categories, rule matching, IDNA | Implemented M4 |
| `blocklists` | Sources, validation, atomic index swap | Implemented M4 |
| `devices` | Discovery, identity, policies | Planned M9 |
| `network` | Adapter discovery, DNS snapshot/apply/restore | Implemented M5 (Windows apply pending elevated verification) |
| `firewall` | Authorized bypass mitigation rules | Planned M8 |
| `scheduler` | Weekly schedules, DST/midnight handling | Planned M9 |
| `updater` | Verified blocklist/application updates | Planned M4/9 |
| `diagnostics` | Redacted reports and metrics | Planned M9 |
| `security` | Threat-model controls, strict mode policy | Planned M8 |

## Lifecycle

`main` loads config → prepares directories → creates logger → registers signal handling → `app.Run(ctx)` opens and migrates the database, seeds defaults, verifies integrity, starts health monitoring, blocks on cancellation, then shuts down within a bounded timeout. Errors are logged and returned; the process exits non-zero. No `os.Exit` inside library code.

## Audit-derived decisions

- The desktop process stays unprivileged; all privileged operations live in the Core Service.
- The frontend already isolates every screen behind `ServiceRegistry`, so integration is a registry swap plus shared type changes — not a UI rewrite.
- Contracts are defined in Go (`internal/api`) and mirrored in TypeScript (`shared/contracts/ipc/contracts.ts`).
- Until a real transport exists, the only backend status reported to the UI is derived from an actual `bridge_status` probe and will be `Disconnected` or `Error`, never `Connected`.

## Status vocabulary

The UI must distinguish: `starting`, `active`, `degraded`, `stopped`, `failed`, `not-configured`, plus `service-unavailable` when IPC is unreachable. A running process is never treated as protection being active.
