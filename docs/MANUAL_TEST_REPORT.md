# Manual Functionality Test Report

Executed on Windows 10/11 desktop with the release build and a running INFERNO Core Service. The app was driven through real clicks in the Tauri window; screenshots were captured at each step.

## Environment

- Desktop: `apps/desktop/src-tauri/target/release/inferno-desktop.exe`
- Core Service: Go `inferno-service` with `INFERNO_DATA_DIR` set to a temporary directory
- Window: 1280 × 800, custom title bar, verified unchanged from the approved design

## Results by screen

| Screen | Result | Notes |
| --- | --- | --- |
| Dashboard | PASS | Header shows `Backend: Connected`, `Backend data`, protection `Not configured`, real zero counts, empty activity chart (no DNS engine yet) |
| Protection toggle | PASS (honest rejection) | Returns `Protection control unavailable — Protection control is not available in this build`; state stays `Not configured` |
| Protection | PASS | Shows local/network mode explanations, empty network fields, honest `Not configured` state |
| Devices | PASS | Real devices from the local ARP cache (4 resolved entries with actual IPs/MACs), search/filter controls, row-click detail panel; policy/activity fields honestly empty |
| Activity | PASS | Search box, filters, table, pagination (page 1 → 2 verified), row detail modal |
| Filtering Rules | PASS | Category switches, custom rule table, Add rule modal with validation (`Enter a domain` on empty submit), edit/delete actions |
| Schedules | PASS | Weekly overview, schedule cards, enable switches, New schedule modal with days/time/categories/devices |
| Security | PASS | Preview flags, DoH/VPN status cards, recommendations; IPv6 toggle produced an honest preview toast |
| Updates | PASS | Check for updates runs simulated states and reports "Simulated preview response" |
| Diagnostics | PASS | Real adapter list and SQLite status from backend; redacted copy/export; no secrets |
| Settings | PASS | Theme switch to Light persisted to SQLite; glass slider 60 % → 70 % persisted to SQLite |
| Navigation / modals / toasts | PASS | All ten nav items, dialogs, toggles and notifications responded |

## Database verification

SQLite `settings` row was read after UI actions: `theme: light`, `glassOpacity: 0.7`, all four sections present. Persistence across app restart was confirmed.

## Defects found and fixed during manual testing

1. Protection toggle showed a generic "preview service did not respond" error → now shows the real `unsupported_operation` message.
2. Optimistic `Starting` state never reverted after rejection → optimistic updates removed for unsupported operations.
3. Empty backend timestamps rendered `NaN days ago` → formatter returns `never` / `—` for invalid dates.
4. Backend status stuck at `Connecting` on mock-only screens → `backend_status` now actively probes the service.
5. Settings were loaded from local preview state instead of SQLite → global `useSettings` hook added.
6. Protection badge could show stale `Protected` from local storage → global `useProtection` hook added and sidebar shows "Service unavailable" when backend is down.
7. Diagnostics claimed "no backend connected" while showing real backend data → text now switches on `source`.

## Known limitations observed

- Protection, DNS filtering, blocklists, firewall and network configuration are not implemented; the UI states this clearly.
- Devices, Activity, Rules, Schedules, Security and Updates screens still use clearly labeled local preview data.
- The Core Service is a detached per-user process, not an SCM Windows Service yet.
- Browser search/filter typing was partially limited by the automation method; dropdowns and pagination were verified directly.
