# INFERNO Implementation Roadmap

SabrWare. Each milestone has an acceptance gate. Do not start the next milestone until the current one is reviewed and approved.

| # | Milestone | Outcome | Gate |
| --- | --- | --- | --- |
| 0/1 | Repository audit + Go foundation | Audit docs, config, logging, SQLite, migrations, health, lifecycle | Complete and tested |
| 2 | Secure IPC + frontend integration | Named pipe, SDDL ACL, challenge auth, Rust bridge, typed Tauri commands, SQLite-backed dashboard/settings/diagnostics/protection | Complete and tested |
| 3 | DNS engine | UDP/TCP listener, domain normalization, upstream forwarding, cache, metrics | Protocol tests; no Windows configuration changes |
| 4 | Filtering & blocklists | Category engine, custom rules, validated atomic blocklist updates | Precedence and hostile-source tests |
| 5 | Local PC protection | Adapter discovery, DNS snapshot/apply/verify/restore | Restore test on disposable VM |
| 6 | Windows service | SCM registration, recovery actions, uninstall support | Install/start/stop/crash-recovery/uninstall test |
| 7 | Whole-network protection | LAN binding, client verification, router guidance | LAN client test, no open-resolver test |
| 8 | Advanced protection | Bypass detection, strict mode, tamper alerts | Honest detection reporting |
| 9 | Remaining logic | Real analytics, device policies, scheduler, diagnostics, updates | Integration tests |
| 10 | Production QA | Security audit, measured performance baseline, installer, docs, release | Full test report and benchmark results |

## Milestone 2 scope that is deliberately absent

No DNS resolution/filtering, blocklist downloading, firewall changes, Windows DNS changes, router configuration or protection operations. Those commands return `unsupported_operation`.

## Rules

- No milestone starts before the previous one is reviewed and approved.
- No fake success states: connection status comes from a real probe and protection status from the Core Service.
- Every schema change is a new migration, never an edit to an applied one.
