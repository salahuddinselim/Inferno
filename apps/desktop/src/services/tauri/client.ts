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
};
