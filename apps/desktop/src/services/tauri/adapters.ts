import { z } from "zod";
import { BackendError, tauriBackend } from "@/services/tauri/client";
import type {
  AppSettings,
  DashboardData,
  Device,
  DiagnosticsData,
  NetworkInterface,
  ProtectionData,
  ProtectionState,
} from "@/types";

const settingsSchema = z.object({
  appearance: z.object({
    theme: z.enum(["light", "dark", "system"]),
    glassOpacity: z.number().min(0.2).max(0.8),
    animations: z.boolean(),
    density: z.enum(["comfortable", "compact"]),
  }),
  general: z.object({
    launchOnStartup: z.boolean(),
    startMinimized: z.boolean(),
    showNotifications: z.boolean(),
    language: z.enum(["en-US", "de-DE", "fr-FR", "es-ES"]),
    defaultDashboardView: z.enum(["overview", "activity"]),
  }),
  protection: z.object({
    defaultMode: z.enum(["local", "network"]),
    defaultCategories: z.array(z.string()),
    failBehavior: z.enum(["fail-open", "fail-closed"]),
  }),
  privacy: z.object({
    activityLogging: z.boolean(),
    logRetentionDays: z.union([z.literal(7), z.literal(30), z.literal(90)]),
  }),
});

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null) return {};
  return value as Record<string, unknown>;
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function number(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function protectionState(value: unknown): ProtectionState {
  const allowed: ProtectionState[] = [
    "not-configured", "inactive", "starting", "protected", "warning", "service-unavailable",
  ];
  return typeof value === "string" && allowed.includes(value as ProtectionState)
    ? (value as ProtectionState)
    : "not-configured";
}

export const tauriDashboardService = {
  async getDashboard(): Promise<DashboardData> {
    const [statsData, protectionData, systemData] = await Promise.all([
      tauriBackend.dashboardStats(),
      tauriBackend.protectionStatus(),
      tauriBackend.systemStatus(),
    ]);
    const stats = record(statsData);
    const protection = record(protectionData);
    const system = record(systemData);
    const health = text(system.health, "unknown");
    return {
      isDemo: false,
      source: "backend",
      generatedAt: new Date().toISOString(),
      protectionState: protectionState(protection.state),
      protectionMode: null,
      lastHealthCheck: new Date().toISOString(),
      stats: {
        totalDnsRequests: number(stats.totalDnsRequests),
        blockedRequests: number(stats.blockedRequests),
        threatsBlocked: number(stats.threatsBlocked),
        connectedDevices: number(stats.connectedDevices),
      },
      activity: { "1h": [], "24h": [], "7d": [] },
      recentBlocked: [],
      systemHealth: [
        {
          id: "core",
          label: "Core Service",
          status: health === "healthy" ? "healthy" : health === "critical" ? "critical" : "warning",
          detail: text(system.version, "version unavailable"),
        },
      ],
    };
  },
};

function unsupported(operation: string): never {
  throw new BackendError(
    "unsupported_operation",
    `${operation} is not available in this build`,
  );
}

export const tauriProtectionService = {
  setEnabled(): Promise<ProtectionData> {
    return unsupported("Protection control");
  },

  setMode(): Promise<ProtectionData> {
    return unsupported("Protection mode changes");
  },

  async getState(): Promise<ProtectionData> {
    const data = record(await tauriBackend.protectionStatus());
    return {
      isDemo: false,
      source: "backend",
      state: protectionState(data.state),
      mode: data.mode === "local" || data.mode === "network" ? data.mode : null,
      localAvailable: false,
      networkConfigured: false,
      dnsStatus: "unknown",
      lastVerified: text(data.lastVerified),
      health: number(data.health),
      network: {
        networkName: "",
        networkType: "Wi-Fi",
        localIp: "",
        gateway: "",
        dnsServers: [],
        ipv4Status: "unknown",
        ipv6Status: "unknown",
        secureDns: "unknown",
        vpnOrProxy: "unknown",
      },
    };
  },
};

export const tauriDevicesService = {
  async list(): Promise<Device[]> {
    const data = record(await tauriBackend.devices());
    const raw = Array.isArray(data.devices) ? data.devices : [];
    return raw.map((entry) => {
      const item = record(entry);
      const connection = text(item.connection, "Unknown");
      const status = text(item.status, "online");
      return {
        id: text(item.id),
        name: text(item.name, text(item.ipAddress, "Unknown device")),
        ipAddress: text(item.ipAddress, ""),
        macAddress: typeof item.macAddress === "string" ? item.macAddress : null,
        connection: connection === "Wi-Fi" || connection === "Ethernet" ? connection : "Unknown",
        status: status === "away" || status === "offline" ? status : "online",
        policy: text(item.policy, "Unassigned"),
        lastSeen: text(item.lastSeen, "just now"),
        allowedCategories: Array.isArray(item.allowedCategories) ? item.allowedCategories.map(String) : [],
        blockedCategories: Array.isArray(item.blockedCategories) ? item.blockedCategories.map(String) : [],
        customRules: number(item.customRules),
        activitySummary: { requests24h: number(item.requests24h), blocked24h: number(item.blocked24h) },
      };
    });
  },

  async getById(id: string): Promise<Device | null> {
    const devices = await this.list();
    return devices.find((device) => device.id === id) ?? null;
  },
};

export const tauriDiagnosticsService = {
  async get(): Promise<DiagnosticsData> {
    const [data, interfaces] = await Promise.all([
      tauriBackend.diagnostics(),
      tauriBackend.networkInterfaces(),
    ]);
    const payload = record(data);
    const interfaceData = record(interfaces);
    const rawInterfaces = Array.isArray(interfaceData.interfaces) ? interfaceData.interfaces : [];
    const mapped: NetworkInterface[] = rawInterfaces.map((entry) => {
      const item = record(entry);
      const type = text(item.type, "Virtual");
      return {
        name: text(item.name, "unknown"),
        type: type === "Wi-Fi" || type === "Ethernet" ? type : "Virtual",
        ipv4: text(item.ipv4, ""),
        ipv6: typeof item.ipv6 === "string" ? item.ipv6 : null,
        status: item.status === "active" ? "active" : "inactive",
      };
    });
    return {
      isDemo: false,
      source: "backend",
      capturedAt: text(payload.capturedAt, new Date().toISOString()),
      applicationHealth: payload.applicationHealth === "healthy" ? "healthy" : "unknown",
      backend: {
        state: payload.redacted === true ? "healthy" : "unknown",
        transport: "windows-named-pipes",
        preview: false,
      },
      dnsService: "unknown",
      database: payload.database === "healthy" ? "healthy" : "unknown",
      activeNetwork: "",
      interfaces: mapped,
      ipv4: "",
      ipv6: null,
      events: [],
    };
  },

  formatReport(data: DiagnosticsData): string {
    return [
      "INFERNO — DIAGNOSTIC REPORT (BACKEND)",
      `Captured: ${data.capturedAt}`,
      `Application: ${data.applicationHealth}`,
      `Database: ${data.database}`,
      `Interfaces: ${data.interfaces.length}`,
      "No credentials, tokens or secrets are included in this report.",
    ].join("\n");
  },
};

export const tauriSettingsService = {
  async get(): Promise<AppSettings> {
    const data = record(await tauriBackend.settings());
    const parsed = settingsSchema.safeParse(record(data.settings));
    if (!parsed.success) throw new Error("backend settings are invalid");
    return parsed.data as AppSettings;
  },

  async update(patch: Partial<AppSettings>): Promise<AppSettings> {
    const data = record(await tauriBackend.updateSettings(patch as Record<string, unknown>));
    const parsed = settingsSchema.safeParse(record(data.settings));
    if (!parsed.success) throw new Error("backend settings are invalid");
    return parsed.data as AppSettings;
  },

  async reset(): Promise<AppSettings> {
    const defaults: AppSettings = {
      appearance: { theme: "system", glassOpacity: 0.6, animations: true, density: "comfortable" },
      general: {
        launchOnStartup: false,
        startMinimized: false,
        showNotifications: true,
        language: "en-US",
        defaultDashboardView: "overview",
      },
      protection: {
        defaultMode: "local",
        defaultCategories: ["adult", "pornography", "gambling", "malware", "phishing"],
        failBehavior: "fail-open",
      },
      privacy: { activityLogging: true, logRetentionDays: 30 },
    };
    return this.update(defaults);
  },

  exportSettings(settings: AppSettings): string {
    return JSON.stringify({ product: "INFERNO", company: "SabrWare", version: 2, settings }, null, 2);
  },
};
