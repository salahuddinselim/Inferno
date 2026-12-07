import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { PageId } from "@/types";

/** Pages are code-split so the fixed-size window stays responsive on integrated graphics. */
export const pageRegistry: Record<PageId, LazyExoticComponent<ComponentType>> = {
  dashboard: lazy(() => import("@/features/dashboard/DashboardPage")),
  protection: lazy(() => import("@/features/protection/ProtectionPage")),
  devices: lazy(() => import("@/features/devices/DevicesPage")),
  activity: lazy(() => import("@/features/activity/ActivityPage")),
  rules: lazy(() => import("@/features/rules/RulesPage")),
  schedules: lazy(() => import("@/features/schedules/SchedulesPage")),
  security: lazy(() => import("@/features/security/SecurityPage")),
  updates: lazy(() => import("@/features/updates/UpdatesPage")),
  diagnostics: lazy(() => import("@/features/diagnostics/DiagnosticsPage")),
  settings: lazy(() => import("@/features/settings/SettingsPage")),
};
