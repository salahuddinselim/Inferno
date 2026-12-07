# INFERNO Design System

The interface is built entirely from centralized tokens in `apps/desktop/src/styles/tokens.css`. Screens consume tokens through CSS variables and the components in `src/components/`; no screen duplicates visual styling.

## Themes

Exactly two appearances are supported: Light and Dark. `ThemeProvider` resolves `light`, `dark` and `system` to one of the two and writes `data-theme` to the document root.

| Token | Dark | Light |
| --- | --- | --- |
| `--bg-app` | `#101014` | `#F3F4F7` |
| `--bg-sidebar` | `#15151B` | `#FFFFFF` |
| `--surface-elevated` | `#22222A` | `#FFFFFF` |
| `--text-primary` | `#F5F5F7` | `#18181B` |
| `--text-secondary` | `#A1A1AA` | `#71717A` |
| `--border-color` | `rgba(255,255,255,0.10)` | `rgba(20,20,30,0.09)` |

Status colors are identical in both themes: protected `#27AE75`, warning `#E5A33A`, critical `#E84B4B`, informational `#4D9BE8`.

Brand colors are deliberately selective: Inferno Red `#F04444`, Flame Orange `#FF6B35`, Amber `#FFAA45`, Soft Red `#FF7777`. They appear on primary actions, active navigation, protection indicators, alerts and small accents — never as a full-page background.

## Liquid Glass

Glass is a composited surface, not a flat color:

```css
--glass-opacity: 0.60;
--glass-blur: 24px;
--glass-border-opacity: 0.12;
--glass-bg: rgba(var(--glass-rgb), var(--glass-opacity));
```

RGB component variables are comma-separated so they can be used with `rgba()`:
`--inferno-red-rgb: 240, 68, 68`, `--glass-rgb: 35, 35, 44` (dark) / `255, 255, 255` (light).

The **Glass Transparency** setting (Settings → Appearance) writes `--glass-opacity` immediately and persists through the settings service. Elevated surfaces (modals, dropdowns) derive `min(0.97, opacity + 0.22)` so text always stays readable. Status warnings deliberately use solid-tinted backgrounds instead of glass. If `backdrop-filter` is unavailable, a `@supports` fallback replaces glass with an opaque elevated surface.

## Type and spacing

- Inter Variable for interface text; JetBrains Mono Variable for domains, IPs and diagnostics.
- Page title 21–26 px, section title 14–15 px, body 11–13 px, technical 10–12 px.
- 4/8 px spacing rhythm. Card radius 18 px, panel radius 24 px, controls 11 px.
- Sidebar 220 px (72 px when collapsed), header 64 px, title bar 36 px.
- `--content-padding` is 28 px (20 px in compact density).

## Flame emblem

`FlameLogo` is an original vector flame with three layered tongues and a red → orange → amber gradient. It renders sharply from 16 px to app-icon size, supports `monochrome`, and is used in the title bar, sidebar, loading/about surfaces and Windows icons.

## Motion

Micro-interactions 150 ms, menus 180 ms, modals 210 ms, page transitions 220 ms. All motion respects `prefers-reduced-motion`, and the Appearance → Animations switch sets `data-motion="off"` to suppress transitions entirely.

## Accessibility

Semantic headings, `role="switch"` toggles, labeled icon buttons, visible focus rings, keyboard-dismissible menus/modals/confirmations, and status colors paired with text labels rather than color alone.
