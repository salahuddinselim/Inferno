/** Shared domain types for the INFERNO frontend. Mock and real services both speak these shapes. */

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export type GlassOpacity = 0.2 | 0.3 | 0.4 | 0.5 | 0.6 | 0.7 | 0.8;

export type PageId =
  | "dashboard"
  | "protection"
  | "devices"
  | "activity"
  | "rules"
  | "schedules"
  | "security"
  | "updates"
  | "diagnostics"
  | "settings";

export type ProtectionState =
  | "not-configured"
  | "inactive"
  | "starting"
  | "protected"
  | "warning"
  | "service-unavailable";

export type ProtectionMode = "local" | "network";

export type BackendConnectionState =
  | "connecting"
  | "connected"
  | "disconnected"
  | "reconnecting"
  | "service-unavailable"
  | "communication-error";

export type ComponentStatus = "healthy" | "warning" | "critical" | "unknown";

export interface StatusCheck {
  id: string;
  label: string;
  status: ComponentStatus;
  detail: string;
}

export interface DashboardStats {
  totalDnsRequests: number;
  blockedRequests: number;
  threatsBlocked: number;
  connectedDevices: number;
}

export type ActivityRange = "1h" | "24h" | "7d";

export interface ActivityPoint {
  label: string;
  requests: number;
  blocked: number;
}

export interface BlockedEvent {
  id: string;
  domain: string;
  category: string;
  device: string;
  time: string;
  decision: "blocked" | "allowed";
}

export interface DashboardData {
  isDemo?: boolean;
  source: "preview" | "backend";
  generatedAt: string;
  protectionState: ProtectionState;
  protectionMode: ProtectionMode | null;
  lastHealthCheck: string;
  stats: DashboardStats;
  activity: Record<ActivityRange, ActivityPoint[]>;
  recentBlocked: BlockedEvent[];
  systemHealth: StatusCheck[];
}

export interface NetworkInfo {
  networkName: string;
  networkType: "Wi-Fi" | "Ethernet";
  localIp: string;
  gateway: string;
  dnsServers: string[];
  ipv4Status: ComponentStatus;
  ipv6Status: ComponentStatus;
  secureDns: "detected" | "not-detected" | "unknown";
  vpnOrProxy: "detected" | "not-detected" | "unknown";
}

export interface RouterInfo {
  name: string;
  configSteps: string[];
}

export interface RouterGuidanceData {
  lanAddresses: string[];
  instructions: string;
  commonRouters: RouterInfo[];
  source: "preview" | "backend";
}

export interface ProtectionData {
  isDemo?: boolean;
  source: "preview" | "backend";
  state: ProtectionState;
  mode: ProtectionMode | null;
  localAvailable: boolean;
  networkConfigured: boolean;
  dnsStatus: ComponentStatus;
  lastVerified: string;
  health: number;
  network: NetworkInfo;
}

export interface Device {
  id: string;
  name: string;
  ipAddress: string;
  macAddress: string | null;
  connection: "Wi-Fi" | "Ethernet" | "Unknown";
  status: "online" | "offline" | "away";
  policy: string;
  lastSeen: string;
  allowedCategories: string[];
  blockedCategories: string[];
  customRules: number;
  activitySummary: {
    requests24h: number;
    blocked24h: number;
  };
}

export type ActivityDecision = "allowed" | "blocked";

export interface ActivityRecord {
  id: string;
  domain: string;
  category: string;
  device: string;
  decision: ActivityDecision;
  timestamp: string;
  reason: string;
}

export interface ActivityQuery {
  search: string;
  category: string;
  device: string;
  date: "all" | "today" | "week";
  decision: "all" | ActivityDecision;
  page: number;
  pageSize: number;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  source: "preview" | "backend";
}

export interface DevicesResponse {
  devices: Device[];
  source: "preview" | "backend";
}

export interface CategoriesResponse {
  categories: FilterCategory[];
  source: "preview" | "backend";
}

export interface RulesResponse {
  rules: CustomRule[];
  source: "preview" | "backend";
}

export interface SchedulesResponse {
  schedules: Schedule[];
  source: "preview" | "backend";
}

export interface SecurityConfigResponse {
  dnsBypassProtection: boolean;
  ipv6Protection: boolean;
  strictMode: boolean;
  tamperAlerts: boolean;
  dohDetection: "healthy" | "warning" | "critical" | "unknown";
  vpnDetection: "healthy" | "warning" | "critical" | "unknown";
  ipv6DNSDetected: boolean;
  recommendations: SecurityRecommendation[];
  source: "preview" | "backend";
}

export interface UpdatesResponse {
  currentVersion: string;
  appUpdate: "up-to-date" | "available" | "checking" | "error" | "not-configured";
  blocklistUpdate: "up-to-date" | "available" | "updating" | "error";
  lastUpdate: string;
  nextScheduledUpdate: string;
  history: UpdateRecord[];
  source: "preview" | "backend";
}

export type FilterCategoryId =
  | "adult"
  | "pornography"
  | "gambling"
  | "ads"
  | "trackers"
  | "malware"
  | "phishing"
  | "safesearch";

export interface FilterCategory {
  id: FilterCategoryId;
  name: string;
  description: string;
  enabled: boolean;
  ruleCount: number;
  lastUpdated: string;
}

export type RuleAction = "block" | "allow";

export interface CustomRule {
  id: string;
  domain: string;
  action: RuleAction;
  category: string;
  note: string;
  createdAt: string;
  enabled: boolean;
}

export interface Schedule {
  id: string;
  name: string;
  days: number[];
  startTime: string;
  endTime: string;
  categories: string[];
  devices: string[];
  enabled: boolean;
}

export interface ScheduleDraft {
  name: string;
  days: number[];
  startTime: string;
  endTime: string;
  categories: string[];
  devices: string[];
  enabled: boolean;
}

export interface SecurityConfig {
  dnsBypassProtection: boolean;
  ipv6Protection: boolean;
  strictMode: boolean;
  tamperAlerts: boolean;
  dohDetection: ComponentStatus;
  vpnDetection: ComponentStatus;
  recommendations: SecurityRecommendation[];
}

export interface SecurityRecommendation {
  id: string;
  title: string;
  description: string;
  severity: "high" | "medium" | "low";
  actionLabel: string | null;
}

export interface UpdateState {
  currentVersion: string;
  appUpdate: "up-to-date" | "available" | "checking" | "error" | "not-configured";
  blocklistUpdate: "up-to-date" | "available" | "updating" | "error";
  lastUpdate: string;
  nextScheduledUpdate: string;
  history: UpdateRecord[];
}

export interface UpdateRecord {
  id: string;
  component: "Application" | "Blocklist" | "Definitions";
  version: string;
  date: string;
  result: "success" | "failed";
  detail: string;
}

export interface NetworkInterface {
  name: string;
  type: "Wi-Fi" | "Ethernet" | "Virtual";
  ipv4: string;
  ipv6: string | null;
  status: "active" | "inactive";
}

export interface SystemEvent {
  id: string;
  time: string;
  level: "info" | "warning" | "error";
  message: string;
}

export interface DiagnosticsData {
  isDemo?: boolean;
  source: "preview" | "backend";
  capturedAt: string;
  applicationHealth: ComponentStatus;
  backend: {
    state: ComponentStatus;
    transport: string;
    preview: boolean;
  };
  dnsService: ComponentStatus;
  database: ComponentStatus;
  activeNetwork: string;
  interfaces: NetworkInterface[];
  ipv4: string;
  ipv6: string | null;
  events: SystemEvent[];
}

export interface AppearanceSettings {
  theme: ThemeMode;
  glassOpacity: GlassOpacity;
  animations: boolean;
  density: "comfortable" | "compact";
}

export interface GeneralSettings {
  launchOnStartup: boolean;
  startMinimized: boolean;
  showNotifications: boolean;
  language: "en-US" | "de-DE" | "fr-FR" | "es-ES";
  defaultDashboardView: "overview" | "activity";
}

export interface ProtectionSettings {
  defaultMode: ProtectionMode;
  defaultCategories: FilterCategoryId[];
  failBehavior: "fail-open" | "fail-closed";
}

export interface PrivacySettings {
  activityLogging: boolean;
  logRetentionDays: 7 | 30 | 90;
}

export interface AppSettings {
  appearance: AppearanceSettings;
  general: GeneralSettings;
  protection: ProtectionSettings;
  privacy: PrivacySettings;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: "success" | "info" | "warning" | "error";
}

export interface ConfirmationRequest {
  id: string;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
  onConfirm: () => void;
}
