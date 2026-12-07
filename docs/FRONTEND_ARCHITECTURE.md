# Frontend Architecture

## Layers

1. **Types** (`src/types`) — the shared vocabulary for every screen and service.
2. **Service interfaces** (`src/services/interfaces`) — contracts for dashboard, protection, devices, activity, rules, schedules, security, updates, diagnostics and settings.
3. **Service registry** (`src/services/index.ts`) — the single swap point. Today it points at `services/mock/*`; a backend adapter can replace one entry without touching screens.
4. **Zustand store** (`src/stores/useAppStore.ts`) — canonical client state: pages, settings, protection snapshot, cached domain data, toasts, confirmations. Persists UI navigation and, through the settings service, all preferences.
5. **Data hooks** (`src/hooks/useAppData.ts`) — TanStack Query wrappers that own loading, error, caching and refetch lifecycle and mirror results into the store.
6. **Pages** (`src/features/*`) — screens consume hooks and components only; they never import mock data.
7. **Design system** (`src/components/*`) — layout, primitives, charts and feedback components.

## Data flow

```
Screen → useX() → ServiceRegistry → mock adapter → localStorage
             ↓
        Zustand snapshot → re-render
```

Mutations follow the same path: the screen calls a service through `useMutation`, invalidates the relevant query key, updates the store and raises a toast. Optimistic updates are used for the protection toggle.

## State guarantees

- **Loading** — TanStack Query `isPending`; shared `LoadingState` and skeleton table rows.
- **Empty** — `EmptyState` / table empty rows with actionable reset buttons.
- **Error** — `ErrorState` with retry wired to `refetch()`.
- **Confirmation** — `requestConfirmation()` pushes a request; `ConfirmDialogHost` owns keyboard handling and invokes the callback only on confirm.
- **Disabled** — buttons receive explicit disabled states while requests are in flight or actions are unavailable.

## Performance

- Pages are lazy-loaded through `pageRegistry` (`React.lazy` + `Suspense`).
- Recharts renders with `isAnimationActive={false}` and only the visible range's points.
- No continuous blur animation; the ambient backdrop is static CSS.
- Framer Motion `layout` is limited to small indicators; reduced-motion handling is global.
- Fonts are bundled locally with Fontsource — no network font requests at runtime.

## Window integration

`src-tauri/tauri.conf.json` pins the window to 1280 × 800 with `resizable: false`, `maximizable: false`, `minimizable: true`, `closable: true` and `center: true`. Decorations are disabled in favor of `TitleBar`, which uses `data-tauri-drag-region` and the two allowed window commands. The Rust setup re-applies the constraints defensively at runtime.
