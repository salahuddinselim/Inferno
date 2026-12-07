# INFERNO Repository Audit (Phase A)

Company: SabrWare. Audit performed before backend changes. No frontend redesign was performed.

## 1. Desktop stack and versions (installed)

| Component | Version | Source |
| --- | --- | --- |
| Tauri CLI / API | 2.12.6 / 2.12.5 | `@tauri-apps/cli`, `@tauri-apps/api` |
| Tauri Rust crate | 2.12.7 | `Cargo.toml` resolution |
| React / React DOM | 19.3.1 | `npm ls --depth=0` |
| TypeScript | 5.9.3 | strict, `noUnusedLocals`, `noUncheckedIndexedAccess` |
| Vite | 7.3.8 | dev server port 1420 |
| Tailwind CSS | 4.3.5 | `@tailwindcss/vite` plugin |
| Zustand | 5.1.0 | global store with `persist` |
| TanStack Query | 5.108.4 | data lifecycle, caching, retries |
| Zod | 4.6.7 | form/API validation |
| React Hook Form | 7.92.0 | complex settings forms |
| Framer Motion | 12.43.0 | animation layer |
| Recharts | 3.11.1 | dashboard activity chart |
| Lucide React | 0.544.0 | icon set |

## 2. Tauri configuration

`apps/desktop/src-tauri/tauri.conf.json`: product `INFERNO`, publisher `SabrWare`, identifier `com.inferno.desktop`, window 1280×800 with min=max, `resizable: false`, `maximizable: false`, `minimizable: true`, `closable: true`, centered, custom title bar (`decorations: false`), shadow enabled. Bundle targets MSI + NSIS. Capability `main-capability` allows core defaults plus minimize/close/start-dragging/set-focus.

## 3. Frontend architecture

- `src/app/`: `AppShell`, lazy `pageRegistry` for ten screens.
- `src/components/`: layout, ui, charts, feedback design system; centralized tokens in `src/styles/tokens.css`.
- `src/features/`: Dashboard, Protection, Devices, Activity, Rules, Schedules, Security, Updates, Diagnostics, Settings.
- `src/stores/useAppStore.ts`: single Zustand store with pages, settings, protection snapshot, devices, categories, rules, schedules, security, updates, diagnostics, toasts, confirmations.
- `src/hooks/useAppData.ts`: TanStack Query wrappers that call `services` and mirror results into the store.
- `src/services/interfaces/index.ts`: ten typed service interfaces — the integration seam.
- `src/services/index.ts`: registry currently pointing at all mock adapters.
- `src/types/index.ts`: shared DTO vocabulary.

## 4. Mock data and simulated functionality

`src/services/mock/` contains 12 files: one adapter per service plus `data.ts` (fixtures) and `storage.ts` (localStorage persistence). Every screen labels its data `Demo data` / `Demo / preview`. `DashboardData`, `ProtectionData` and `DiagnosticsData` hardcode `isDemo: true`, which backend DTOs cannot satisfy — this must become optional before real integration. Protection toggles, rules, schedules and updates mutate only local state.

## 5. Rust desktop integration

Only three commands exist: `bridge_status()` (returns `connected: false, preview: true`), `minimize_window`, `close_window`. There is no named-pipe client, no IPC bridge, no privileged operation and no event emitter. `setup()` re-applies window constraints defensively.

## 6. Settings and persistence

- `inferno.preview.v1` (localStorage): settings, categories, rules, schedules, security, protection preview state, devices — written by `services/mock/storage.ts`.
- `inferno.ui.v1` (localStorage): only `currentPage` and `sidebarCollapsed` via Zustand `persist`.
- Theme, glass opacity, animations and density are applied to the document root by `ThemeProvider`.

## 7. Build and test commands

`npm install`, `npm run dev`, `npm run typecheck`, `npm run build`, `npm run tauri dev` at repo root. Go: `cd services/core && go test ./... && go vet ./... && go build ./cmd/inferno-service`. No frontend test runner is configured.

## 8. Backend communication abstraction

Present only as typed interfaces + a mock registry + the placeholder `bridge_status` Rust command. No real transport exists.

## Audit conclusions

1. The frontend is integration-ready: screens never import mock modules directly.
2. The smallest safe integration change is swapping `services/index.ts` and extending shared status types; no UI rewrite is needed.
3. Real IPC can be added behind the existing Rust command layer without touching React screens.
4. Backend must own all privileged operations; the desktop app must remain unprivileged.
5. The current `isDemo: true` types and string-formatted timestamps are the two concrete type-level blockers for backend DTOs.
