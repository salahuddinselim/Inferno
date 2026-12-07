import type { ServiceRegistry } from "./interfaces";
import { mockActivityService } from "./mock/activity";



import { mockRulesService } from "./mock/rules";
import { mockScheduleService } from "./mock/schedules";
import { mockSecurityService } from "./mock/security";

import { mockUpdatesService } from "./mock/updates";
import {
  tauriDashboardService,
  tauriDevicesService,
  tauriDiagnosticsService,
  tauriProtectionService,
  tauriSettingsService,
} from "./tauri/adapters";

/**
 * Single swap point for backend integration. Dashboard, protection, diagnostics,
 * settings and devices are served by the real Core Service; the remaining screens
 * stay on clearly labeled local preview state until their commands are implemented.
 */
export const services: ServiceRegistry = {
  dashboard: tauriDashboardService,
  protection: tauriProtectionService,
  devices: tauriDevicesService,
  activity: mockActivityService,
  rules: mockRulesService,
  schedules: mockScheduleService,
  security: mockSecurityService,
  updates: mockUpdatesService,
  diagnostics: tauriDiagnosticsService,
  settings: tauriSettingsService,
};
