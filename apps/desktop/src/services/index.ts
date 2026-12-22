import type { ServiceRegistry } from "./interfaces";

import {
  tauriActivityService,
  tauriDashboardService,
  tauriDevicesService,
  tauriDiagnosticsService,
  tauriProtectionService,
  tauriRulesService,
  tauriScheduleService,
  tauriSecurityService,
  tauriSettingsService,
  tauriUpdatesService,
} from "./tauri/adapters";

/**
 * Single swap point for backend integration. Every screen is served by the
 * real Core Service; nothing here falls back to preview state.
 */
export const services: ServiceRegistry = {
  dashboard: tauriDashboardService,
  protection: tauriProtectionService,
  devices: tauriDevicesService,
  activity: tauriActivityService,
  rules: tauriRulesService,
  schedules: tauriScheduleService,
  security: tauriSecurityService,
  updates: tauriUpdatesService,
  diagnostics: tauriDiagnosticsService,
  settings: tauriSettingsService,
};
