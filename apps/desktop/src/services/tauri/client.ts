import { invoke } from "@tauri-apps/api/core";
import { mapBackendError } from "@/utils/backendStatus";

export class BackendError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "BackendError";
    this.code = code;
  }
}

export async function invokeBackend<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    const mapped = mapBackendError(error);
    throw new BackendError(mapped.code, mapped.message);
  }
}

export const tauriBackend = {
  status: () => invokeBackend<unknown>("backend_status"),
  systemStatus: () => invokeBackend<Record<string, unknown>>("get_system_status"),
  dashboardStats: () => invokeBackend<Record<string, unknown>>("get_dashboard_stats"),
  protectionStatus: () => invokeBackend<Record<string, unknown>>("get_protection_status"),
  settings: () => invokeBackend<Record<string, unknown>>("get_settings"),
  updateSettings: (patch: Record<string, unknown>) =>
    invokeBackend<Record<string, unknown>>("update_settings", { patch }),
  devices: () => invokeBackend<Record<string, unknown>>("get_devices"),
  filteringRules: () => invokeBackend<Record<string, unknown>>("get_filtering_rules"),
  activity: (query: Record<string, unknown>) => invokeBackend<Record<string, unknown>>("get_activity", { query }),
  diagnostics: () => invokeBackend<Record<string, unknown>>("get_diagnostics"),
  networkInterfaces: () => invokeBackend<Record<string, unknown>>("get_network_interfaces"),
  setCategoryEnabled: (id: string, enabled: boolean) =>
    invokeBackend<Record<string, unknown>>("set_category_enabled", { id, enabled }),
  createDomainRule: (rule: Record<string, unknown>) =>
    invokeBackend<Record<string, unknown>>("create_domain_rule", { rule }),
  deleteDomainRule: (id: string) =>
    invokeBackend<Record<string, unknown>>("delete_domain_rule", { id }),
  blocklistSources: () => invokeBackend<Record<string, unknown>>("get_blocklist_sources"),
  updateBlocklists: () => invokeBackend<Record<string, unknown>>("update_blocklists"),
  enableProtection: () => invokeBackend<Record<string, unknown>>("enable_protection"),
  disableProtection: () => invokeBackend<Record<string, unknown>>("disable_protection"),
  schedules: () => invokeBackend<Record<string, unknown>>("get_schedules"),
  saveSchedule: (schedule: Record<string, unknown>) =>
    invokeBackend<Record<string, unknown>>("save_schedule", { schedule }),
  deleteSchedule: (id: string) =>
    invokeBackend<Record<string, unknown>>("delete_schedule", { id }),
  setScheduleEnabled: (id: string, enabled: boolean) =>
    invokeBackend<Record<string, unknown>>("set_schedule_enabled", { id, enabled }),
  updateState: () => invokeBackend<Record<string, unknown>>("get_update_state"),
  securityConfig: () => invokeBackend<Record<string, unknown>>("get_security_config"),
  updateSecurityConfig: (patch: Record<string, unknown>) =>
    invokeBackend<Record<string, unknown>>("update_security_config", { patch }),
  lanStatus: () => invokeBackend<Record<string, unknown>>("get_lan_status"),
  setLANEnabled: (enabled: boolean) =>
    invokeBackend<Record<string, unknown>>("set_lan_enabled", { enabled }),
  routerGuidance: () => invokeBackend<Record<string, unknown>>("get_router_guidance"),
  checkUpdate: () => invokeBackend<Record<string, unknown>>("plugin:updater|check"),
  installUpdate: () => invokeBackend<Record<string, unknown>>("plugin:updater|install"),
};
