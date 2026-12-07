import type {
  ActivityQuery,
  AppSettings,
  CustomRule,
  DashboardData,
  Device,
  DiagnosticsData,
  FilterCategory,
  FilterCategoryId,
  Paginated,
  ActivityRecord,
  ProtectionData,
  ProtectionMode,
  Schedule,
  ScheduleDraft,
  SecurityConfig,
  UpdateState,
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
}

export interface DeviceService {
  list(): Promise<Device[]>;
  getById(id: string): Promise<Device | null>;
}

export interface ActivityService {
  query(query: ActivityQuery): Promise<Paginated<ActivityRecord>>;
}

export interface RulesService {
  listCategories(): Promise<FilterCategory[]>;
  listRules(): Promise<CustomRule[]>;
  setCategoryEnabled(id: FilterCategoryId, enabled: boolean): Promise<FilterCategory[]>;
  createRule(input: Omit<CustomRule, "id" | "createdAt">): Promise<CustomRule[]>;
  updateRule(id: string, patch: Partial<CustomRule>): Promise<CustomRule[]>;
  deleteRule(id: string): Promise<CustomRule[]>;
}

export interface ScheduleService {
  list(): Promise<Schedule[]>;
  create(draft: ScheduleDraft): Promise<Schedule[]>;
  update(id: string, draft: ScheduleDraft): Promise<Schedule[]>;
  delete(id: string): Promise<Schedule[]>;
  setEnabled(id: string, enabled: boolean): Promise<Schedule[]>;
}

export interface SecurityService {
  get(): Promise<SecurityConfig>;
  update(patch: Partial<SecurityConfig>): Promise<SecurityConfig>;
}

export interface UpdatesService {
  get(): Promise<UpdateState>;
  checkForUpdates(): Promise<UpdateState>;
  updateBlocklist(): Promise<UpdateState>;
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
