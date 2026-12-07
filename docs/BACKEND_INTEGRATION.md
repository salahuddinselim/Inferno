# Backend Integration (Milestone 2)

The Go Core Service and the Tauri desktop app now communicate over an authenticated Windows Named Pipe. Dashboard, protection, diagnostics and settings are backed by real SQLite state; other screens remain on clearly labeled local preview data until their commands exist.

## Architecture

`React → typed Tauri commands → Rust IPC bridge → authenticated Named Pipe → Go Core Service → SQLite`.

The desktop process holds no privileged networking capability. The Core Service runs independently and continues after the UI closes.

## Contract

Versioned contract (`inferno/ipc`, version `1`) is defined in Go (`services/core/internal/api`) and mirrored in TypeScript (`shared/contracts/ipc/contracts.ts`). See `IPC_PROTOCOL.md` for frames, error codes and the command registry.

## Integrated services

| Frontend service | Source |
| --- | --- |
| Dashboard | `GetDashboardStats` + `GetProtectionStatus` + `GetSystemStatus` |
| Protection | `GetProtectionStatus`; mutations return `unsupported_operation` |
| Diagnostics | `GetDiagnostics` + `GetNetworkInterfaces` |
| Settings | `GetSettings` / `UpdateSettings` (validated with Zod) |
| Devices, activity, rules, schedules, security, updates | local preview adapters, clearly labeled |

## Connection state

The UI probes `backend_status` on mount and every 15 seconds. States: `connecting`, `connected`, `disconnected`, `reconnecting`, `service-unavailable`, `communication-error`. Protection status is a separate payload and is reported as `not-configured` until protection is implemented; IPC connectivity never implies active protection.

## Adding a new command

1. Add the command and payload types to `internal/api` and the TypeScript contract.
2. Add a handler in `internal/service` and register it in `NewRegistry`.
3. Add a typed Tauri command in `src-tauri/src/lib.rs` — never a generic forward command.
4. Implement the matching method in `src/services/tauri/adapters.ts` and swap the registry entry in `src/services/index.ts`.
5. Add Go, Rust and frontend tests.

## Security rules

- Authenticate both ends; do not rely on pipe name secrecy.
- Restrict the pipe and key file with SDDL; verify the client token SID.
- Validate every payload with Zod (frontend), serde (Rust) and typed decoding (Go).
- Diagnostics exports contain no credentials, tokens or browsing content.
- Fail-open/fail-closed is stored but not enforced; no firewall or DNS changes exist.
