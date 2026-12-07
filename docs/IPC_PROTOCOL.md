# IPC Protocol (Milestone 2 — implemented)

SabrWare / INFERNO. Flow: `React → Tauri commands → Rust bridge → authenticated Named Pipe → Go Core Service → SQLite`. No HTTP server and no TCP substitute are used.

## Transport

- Pipe: `\\.\pipe\inferno-core-v1` (override for tests with `INFERNO_PIPE_NAME`).
- SDDL: `D:P(A;;GA;;;SY)(A;;GA;;;BA)(A;;GA;;;<allowed-SID>)`. Allowed SIDs come from the service token plus `INFERNO_ALLOWED_CLIENT_SIDS` (comma-separated).
- Client identity: the server obtains `GetNamedPipeClientProcessId`, opens the process with `PROCESS_QUERY_LIMITED_INFORMATION`, reads its token SID and rejects SIDs outside the allow list.
- Handshake: the server sends a 32-byte random nonce; the client replies with HMAC-SHA256(nonce, per-install key), verified in constant time. The key is generated once at `%PROGRAMDATA%\SabrWare\INFERNO\auth.key` with a restrictive DACL and is read by the Rust bridge.
- Framing: 4-byte little-endian length + UTF-8 JSON, maximum 1 MiB. Byte-stream pipes (message mode caused partial reads and response correlation failures). Read timeout 5 s; connect retries are bounded (0/150/300 ms) with a single mutex-guarded connection.
- Duplicate instances are prevented by a named mutex (`Global\InfernoCoreServiceSingleInstance`, with a `Local\` fallback). A second service process exits with code 1 instead of opening a second pipe listener.

## Request / response

```json
{ "api_version": "1", "request_id": "req-1", "command": "GetSystemStatus", "payload": {} }
```

```json
{ "api_version": "1", "request_id": "req-1", "success": true, "data": {}, "error": null }
```

```json
{ "api_version": "1", "request_id": "req-1", "success": false, "error": { "code": "unauthorized", "message": "authentication failed" } }
```

Error codes: `invalid_request`, `unsupported_version`, `unsupported_operation`, `unknown_command`, `unauthorized`, `timeout`, `rate_limited`, `service_unavailable`, `configuration_error`, `network_error`, `verification_failed`, `not_implemented`, `internal_error`. Internal errors and stack traces are never returned.

## Implemented commands

`GetSystemStatus`, `GetDashboardStats`, `GetProtectionStatus`, `GetSettings`, `UpdateSettings`, `GetDevices`, `GetFilteringRules`, `GetActivity`, `GetDiagnostics`, `GetNetworkInterfaces`.

`EnableProtection`, `DisableProtection`, `ConfigureLocalDNS`, `RestoreNetworkSettings`, `UpdateBlocklists`, `CreateDomainRule` and `DeleteDomainRule` return `unsupported_operation`. There is no generic forward-command Tauri API and no arbitrary shell execution.

## Frontend exposure

Typed Tauri commands only: `backend_status`, `get_system_status`, `get_dashboard_stats`, `get_protection_status`, `get_settings`, `update_settings`, `get_devices`, `get_filtering_rules`, `get_activity`, `get_diagnostics`, `get_network_interfaces`, `backend_events`, `minimize_window`, `close_window`.

Connection states: `connecting`, `connected`, `disconnected`, `reconnecting`, `service-unavailable`, `communication-error`. Protection status remains a separate value and is never inferred from IPC connectivity.

## Events (prepared, not emitted)

Go has a bounded priority `EventQueue` with backpressure. Names: `ServiceStatusChanged`, `ProtectionStatusChanged`, `NetworkChanged`, `DeviceDiscovered`, `BlockedDNSRequest`, `BlocklistUpdateCompleted`, `SecurityWarning`. The Rust command `backend_events` reports the approved list. No fake events are emitted in this milestone; Tauri event delivery will be wired when producers exist.
