import type {
  ActivityQuery,
  AppSettings,
  CustomRule,
  DashboardData,
  Device,
  DevicesResponse,
  DiagnosticsData,
  FilterCategoryId,
  Paginated,
  ActivityRecord,
  ProtectionData,
  ProtectionMode,
  RouterGuidanceData,
  RulesResponse,
  ScheduleDraft,
  SchedulesResponse,
  SecurityConfig,
  SecurityConfigResponse,
  CategoriesResponse,
  UpdatesResponse,
} from "@/types";

/**
 * Contracts the UI depends on. Every screen imports only these interfaces and the
 * `services` registry — never a mock module directly. Replacing the mock registry
 * with a Tauri/Go IPC implementation therefore requires no screen changes.
 */

export interface DashboardService {
  getDashboard(): Promise<DashboardData>;
}

export interface ProtectionService {
  getState(): Promise<ProtectionData>;
  setEnabled(enabled: boolean): Promise<ProtectionData>;
  setMode(mode: ProtectionMode): Promise<ProtectionData>;
  getRouterGuidance(): Promise<RouterGuidanceData>;
}

export interface DeviceService {
  list(): Promise<DevicesResponse>;
  getById(id: string): Promise<Device | null>;
}

export interface ActivityService {
  query(query: ActivityQuery): Promise<Paginated<ActivityRecord>>;
}

export interface RulesService {
  listCategories(): Promise<CategoriesResponse>;
  listRules(): Promise<RulesResponse>;
  setCategoryEnabled(id: FilterCategoryId, enabled: boolean): Promise<CategoriesResponse>;
  createRule(input: Omit<CustomRule, "id" | "createdAt">): Promise<RulesResponse>;
  updateRule(id: string, patch: Partial<CustomRule>): Promise<RulesResponse>;
  deleteRule(id: string): Promise<RulesResponse>;
}

export interface ScheduleService {
  list(): Promise<SchedulesResponse>;
  create(draft: ScheduleDraft): Promise<SchedulesResponse>;
  update(id: string, draft: ScheduleDraft): Promise<SchedulesResponse>;
  delete(id: string): Promise<SchedulesResponse>;
  setEnabled(id: string, enabled: boolean): Promise<SchedulesResponse>;
}

export interface SecurityService {
  get(): Promise<SecurityConfigResponse>;
  update(patch: Partial<SecurityConfig>): Promise<SecurityConfigResponse>;
}

export interface UpdatesService {
  get(): Promise<UpdatesResponse>;
  checkForUpdates(): Promise<UpdatesResponse>;
  updateBlocklist(): Promise<UpdatesResponse>;
  installUpdate(): Promise<void>;
}

export interface DiagnosticsService {
  get(): Promise<DiagnosticsData>;
  formatReport(data: DiagnosticsData): string;
}

export interface SettingsService {
  get(): Promise<AppSettings>;
  update(patch: Partial<AppSettings>): Promise<AppSettings>;
  reset(): Promise<AppSettings>;
  exportSettings(settings: AppSettings): string;
}

export interface ServiceRegistry {
  dashboard: DashboardService;
  protection: ProtectionService;
  devices: DeviceService;
  activity: ActivityService;
  rules: RulesService;
  schedules: ScheduleService;
  security: SecurityService;
  updates: UpdatesService;
  diagnostics: DiagnosticsService;
  settings: SettingsService;
}
