# INFERNO Milestone Plan

Owner: SabrWare. Each milestone has an acceptance gate. Do not start the next milestone until the current one's tests pass and are reviewed.

| # | Milestone | Outcome | Gate |
| --- | --- | --- | --- |
| 0 | Repository & architecture audit | This assessment plus contracts and plans | Approved plan |
| 1 | Go Core Foundation | Service executable, config, structured logging, SQLite migrations, health registry, graceful shutdown | `go test ./...`, `go vet ./...`, `go test -race ./...`, binary starts and creates DB — DONE |
| 2 | Secure IPC | Named pipe, SDDL ACL, challenge auth, versioned envelope, Rust bridge, frontend health | Auth/oversize/malformed-payload tests; UI shows real connection state |
| 3 | DNS Engine | UDP/TCP listener, normalization, upstream forwarding, cache, metrics | Protocol tests incl. UDP/TCP/IPv4/IPv6, malformed packets, cache TTL, upstream failure, concurrency |
| 4 | Filtering & Blocklists | Category engine, rules, source validation, atomic index swap, rollback | Precedence tests, IDNA/subdomain tests, malicious/oversized source tests, rollback test |
| 5 | Local PC Protection | Adapter discovery, DNS snapshot, apply, verify, restore | Automated restore test on a disposable VM; manual Wi-Fi/Ethernet check |
| 6 | Windows Service Integration | SCM registration, recovery actions, desktop-independent run | Install/start/stop/crash-recovery/uninstall test on Windows 10 and 11 |
| 7 | Whole-Network Protection | LAN binding, client detection, stable-IP guidance, router guide | LAN client test, no open-resolver test, unauthorized client rejection — ✅ DONE |
| 8 | Advanced Protection | Bypass detection, IPv6/DoH awareness, strict mode, tamper alerts | Honest detection reporting; no false "all bypass blocked" claim — ✅ DONE |
| 9 | Remaining Logic | Real analytics, device policies, scheduler, diagnostics, updates, privacy | Integration tests for each; dashboard uses only real aggregates — ✅ DONE |
| 10 | Production QA | Security audit, performance baseline, installer/uninstaller, docs, release, **signed auto-updates (Tauri updater plugin)** | Full test report and measured benchmark results — ✅ auto-updater integrated, keypair generated, pubkey in config |

## Current state

Milestones 0–9 are complete and verified on Windows. The app's ten screens are all served by the Core Service. Milestone 7 (whole-network protection) is done: multi-interface LAN binding, IPv4/IPv6 listeners, open-resolver prevention, router guidance. Milestone 8 (advanced protection) is done: dual-stack filtering, honest DoH/VPN detection, strict mode, tamper monitor. Milestone 9 (remaining logic) is done: scheduler, analytics, updates wired. Milestone 10 (Production QA) in progress: **Tauri auto-updater fully configured** — keypair generated (`npm run tauri signer generate`), public key in `tauri.conf.json`, `createUpdaterArtifacts: true`, GitHub Releases endpoint set. Remaining: CI/CD signing env vars, GitHub Release upload, security audit, performance benchmarks, installer polish.

## Frontend integration gates

- No screen rewrite: only `services/index.ts` registry and `src/types` status fields change.
- `source: "preview" | "backend"` discriminator added to backend DTOs; demo banners removed only when `source === "backend"`.
- Tauri events invalidate TanStack Query keys; no per-second polling.
- Protection state is never set to active without a confirmed backend status.
