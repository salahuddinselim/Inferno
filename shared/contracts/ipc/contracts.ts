/** INFERNO Core Service IPC contract, version 1. Mirrors services/core/internal/api. */

export const IPC_PROTOCOL = "inferno/ipc" as const;
export const IPC_API_VERSION = "1" as const;
export const IPC_MAX_FRAME_SIZE = 1 << 20;

export type ApiCommand =
  | "GetSystemStatus"
  | "GetDashboardStats"
  | "GetProtectionStatus"
  | "GetSettings"
  | "UpdateSettings"
  | "GetDevices"
  | "GetFilteringRules"
  | "GetActivity"
  | "GetDiagnostics"
  | "GetNetworkInterfaces"
  | "SetCategoryEnabled"
  | "CreateDomainRule"
  | "DeleteDomainRule"
  | "GetBlocklistSources"
  | "UpdateBlocklists"
  | "EnableProtection"
  | "DisableProtection"
  | "ConfigureLocalDNS"
  | "RestoreNetworkSettings"
  | "GetSchedules"
  | "SaveSchedule"
  | "DeleteSchedule"
  | "SetScheduleEnabled"
  | "GetUpdateState"
  | "GetSecurityConfig"
  | "UpdateSecurityConfig"
  | "GetLANStatus"
  | "SetLANEnabled";

export const API_COMMANDS: readonly ApiCommand[] = [
  "GetSystemStatus",
  "GetDashboardStats",
  "GetProtectionStatus",
  "GetSettings",
  "UpdateSettings",
  "GetDevices",
  "GetFilteringRules",
  "GetActivity",
  "GetDiagnostics",
  "GetNetworkInterfaces",
  "SetCategoryEnabled",
  "CreateDomainRule",
  "DeleteDomainRule",
  "GetBlocklistSources",
  "UpdateBlocklists",
  "EnableProtection",
  "DisableProtection",
  "ConfigureLocalDNS",
  "RestoreNetworkSettings",
  "GetSchedules",
  "SaveSchedule",
  "DeleteSchedule",
  "SetScheduleEnabled",
  "GetUpdateState",
  "GetSecurityConfig",
  "UpdateSecurityConfig",
  "GetLANStatus",
  "SetLANEnabled",
];

export const UNSUPPORTED_COMMANDS: readonly string[] = [];

export type ApiErrorCode =
  | "invalid_request"
  | "unsupported_version"
  | "unsupported_operation"
  | "unknown_command"
  | "unauthorized"
  | "timeout"
  | "rate_limited"
  | "service_unavailable"
  | "configuration_error"
  | "network_error"
  | "verification_failed"
  | "not_implemented"
  | "internal_error";

export interface ApiRequest {
  api_version: typeof IPC_API_VERSION;
  request_id: string;
  command: ApiCommand;
  payload: unknown;
}

export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
}

export interface ApiResponse<T = unknown> {
  api_version: string;
  request_id: string;
  success: boolean;
  data?: T;
  error: ApiErrorBody | null;
}

export interface AuthChallenge {
  api_version: string;
  nonce: string;
}

export interface AuthResponse {
  api_version: typeof IPC_API_VERSION;
  request_id: string;
  mac: string;
}

export interface SystemStatusData {
  product: string;
  company: string;
  version: string;
  state: string;
  transport: string;
  connected: boolean;
  health: string;
}

export interface DashboardStatsData {
  totalDnsRequests: number;
  blockedRequests: number;
  threatsBlocked: number;
  connectedDevices: number;
  source: "preview" | "backend";
}

export interface ProtectionStatusData {
  state: string;
  mode: string;
  dnsStatus: string;
  lastVerified: string;
  health: number;
  source: "preview" | "backend";
}

export interface SettingsData {
  settings: Record<string, unknown>;
  source: "preview" | "backend";
}

export interface DeviceData {
  id: string;
  name: string;
  ipAddress: string;
  macAddress?: string;
  connection: string;
  status: string;
  policy: string;
  lastSeen: string;
}

export interface DevicesData {
  devices: DeviceData[];
  source: "preview" | "backend";
}

export interface FilteringRulesData {
  categories: Array<{
    id: string;
    name: string;
    description: string;
    enabled: boolean;
    ruleCount: number;
    lastUpdated: string;
  }>;
  rules: Array<{
    id: string;
    domain: string;
    action: "block" | "allow";
    category: string;
    note: string;
    enabled: boolean;
    createdAt: string;
  }>;
  source: "preview" | "backend";
}

export interface GetActivityRequest {
  search: string;
  category: string;
  device: string;
  date: "all" | "today" | "week";
  decision: "all" | "allowed" | "blocked";
  page: number;
  pageSize: number;
}

export interface ActivityItem {
  id: string;
  domain: string;
  category: string;
  device: string;
  decision: "allowed" | "blocked";
  timestamp: string;
  reason: string;
}

export interface ActivityData {
  items: ActivityItem[];
  total: number;
  page: number;
  pageSize: number;
  source: "preview" | "backend";
}

export interface DiagnosticsData {
  capturedAt: string;
  applicationHealth: string;
  database: string;
  uptimeSeconds: number;
  source: "preview" | "backend";
  redacted: boolean;
}

export interface NetworkInterfaceData {
  name: string;
  type: string;
  ipv4: string;
  ipv6?: string;
  status: string;
}

export interface NetworkInterfacesData {
  interfaces: NetworkInterfaceData[];
  source: "preview" | "backend";
}

export interface LANStatusData {
  enabled: boolean;
  address: string;
  addresses: string[];
  source: "preview" | "backend";
}

export interface SetLANEnabledRequest {
  enabled: boolean;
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

export const BACKEND_EVENTS = [
  "ServiceStatusChanged",
  "ProtectionStatusChanged",
  "NetworkChanged",
  "DeviceDiscovered",
  "BlockedDNSRequest",
  "BlocklistUpdateCompleted",
  "SecurityWarning",
] as const;
