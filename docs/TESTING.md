# Testing

## Milestone 2 — actual results (executed 2026-11-26, Windows)

| Command / check | Result |
| --- | --- |
| `go test ./... -count=1` | PASS — 9 packages, 0 failures |
| `go vet ./...` | PASS — no findings |
| `go test -race ./... -count=1` | PASS — no data races across all packages |
| `cargo test --lib` | PASS — 5 unit tests (frame codec, response parsing, HMAC vector, hex codec) |
| `npm test` (Vitest) | PASS — 4 tests (backend status mapping, error mapping) |
| `npm run typecheck` | PASS |
| `npm run build` | PASS |
| `cargo check` | PASS |
| Rust integration test against running Core Service (`--ignored`) | PASS — bridge authenticated, `GetSystemStatus` returned company `SabrWare`, state `connected` |
| Service stopped, bridge call retried | PASS — returned `service_unavailable` |
| Service restarted, bridge call retried | PASS — reconnected and returned `SabrWare` |
| Core Service alive after desktop UI process closed | PASS |
| Live Tauri UI at 1280×800 with service running | PASS — header shows `Backend: Connected`, `Backend data`, protection `Not configured`, dashboard counts `0`; design unchanged |
| Duplicate service instance | PASS — second process exited with code 1 and did not open a second pipe |
| All ten IPC commands through the real Rust bridge | PASS — every command returned success; no database errors in service log |

Windows-specific tests actually ran on Windows: named-pipe creation, SDDL-protected key file, authorized client connection, bad MAC rejection, multiple concurrent clients, service restart, client SID check. An unauthorized-SID test from a different user account was not executed and is not claimed.

## Coverage by area

- **Go:** envelope validation (version/id/command/size), payload validation, MAC verification, response serialization, command registry with ten SQLite-backed handlers, unsupported operations, repository round-trips, framed message codec, bounded priority event queue, named-pipe server with two clients, bad authentication, restart.
- **Rust:** frame encode/decode validation, response parsing, HMAC known vector, hex validation, live bridge connection/authentication, service-unavailable and reconnect behavior.
- **Frontend:** connection-state mapping for all six states, connected only when service confirms, malformed payload fallback, structured error mapping.
- **Manual/visual:** fixed window size, navigation, glass surfaces and layout unchanged; real dashboard values displayed; no browser console errors.

## Installer verification

| Check | Result |
| --- | --- |
| `npm run tauri build` | PASS — MSI and NSIS installers produced |
| Silent NSIS install to a temporary directory | PASS — installed `inferno-desktop.exe`, `uninstall.exe` and `resources/inferno-service.exe` |
| Launching the installed desktop app | PASS — Core Service auto-started, `%PROGRAMDATA%\SabrWare\INFERNO` created with `auth.key`, SQLite database and logs |
| Silent uninstall | PASS — installed files removed |

## Defects found and fixed during this pass

- Multiple Core Service instances could listen on the same pipe with different keys, causing `response correlation failed` and authentication errors. Fixed with a named-mutex singleton guard.
- Message-mode named pipes produced partial frame reads. Switched both sides to byte-stream framing.
- SQLite pool allowed four concurrent connections, risking "database is locked" under load. Reduced to one connection and replaced the periodic full integrity scan with a lightweight `SELECT 1` probe.
- Rust bridge read frames with a single large read, which could mix messages. Restored explicit length-prefixed reads.

## Still not tested

DNS behavior, Windows network configuration, firewall, blocklist updates — those modules do not exist yet.
