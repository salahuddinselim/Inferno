import { z } from "zod";
import { BackendError, tauriBackend } from "@/services/tauri/client";
import type {
  ActivityPoint,
  ActivityQuery,
  ActivityRecord,
  AppSettings,
  BlockedEvent,
  CategoriesResponse,
  ComponentStatus,
  CustomRule,
  DashboardData,
  Device,
  DevicesResponse,
  DiagnosticsData,
  FilterCategory,
  FilterCategoryId,
  NetworkInterface,
  Paginated,
  ProtectionData,
  ProtectionMode,
  ProtectionState,
  RulesResponse,
  Schedule,
  ScheduleDraft,
  SchedulesResponse,
  SecurityConfig,
  SecurityConfigResponse,
  UpdatesResponse,
  RouterGuidanceData,
} from "@/types";

function withSourceDevices(arr: Device[], source: "preview" | "backend"): DevicesResponse {
  return { devices: arr, source };
}

function withSourceCategories(arr: FilterCategory[], source: "preview" | "backend"): CategoriesResponse {
  return { categories: arr, source };
}

function withSourceRules(arr: CustomRule[], source: "preview" | "backend"): RulesResponse {
  return { rules: arr, source };
}

function withSourceSchedules(arr: Schedule[], source: "preview" | "backend"): SchedulesResponse {
  return { schedules: arr, source };
}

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
  // The Core Service reports engine states; the UI speaks protection states.
  switch (value) {
    case "active":
      return "protected";
    case "degraded":
      return "warning";
    case "stopped":
      return "inactive";
    case "starting":
      return "starting";
    case "failed":
      return "service-unavailable";
    default:
      return "not-configured";
  }
}

function mapActivityPoints(rawValue: unknown): ActivityPoint[] {
  const raw = Array.isArray(rawValue) ? rawValue : [];
  return raw.map((entry) => {
    const item = record(entry);
    const bucket = text(item.bucket);
    const blocked = number(item.blocked);
    return {
      label: bucket.length >= 16 ? bucket.slice(11, 16) : bucket,
      requests: number(item.allowed) + blocked,
      blocked,
    };
  });
}

function mapBlockedEvents(rawValue: unknown): BlockedEvent[] {
  const raw = Array.isArray(rawValue) ? rawValue : [];
  return raw.map((entry) => {
    const item = record(entry);
    return {
      id: text(item.id),
      domain: text(item.domain),
      category: text(item.category),
      device: text(item.device),
      time: text(item.timestamp),
      decision: "blocked",
    };
  });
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
      activity: {
        "1h": mapActivityPoints(stats.activity1h),
        "24h": mapActivityPoints(stats.activity24h),
        "7d": mapActivityPoints(stats.activity7d),
      },
      recentBlocked: mapBlockedEvents(stats.recentBlocked),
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

export const tauriProtectionService = {
  async setEnabled(enabled: boolean): Promise<ProtectionData> {
    if (enabled) {
      await tauriBackend.enableProtection();
    } else {
      await tauriBackend.disableProtection();
    }
    return this.getState();
  },

  async setMode(mode: ProtectionMode): Promise<ProtectionData> {
    await tauriBackend.setLANEnabled(mode === "network");
    return this.getState();
  },

  async getState(): Promise<ProtectionData> {
    const [statusData, lanData, interfacesData] = await Promise.all([
      tauriBackend.protectionStatus(),
      tauriBackend.lanStatus(),
      tauriBackend.networkInterfaces(),
    ]);
    const data = record(statusData);
    const lan = record(lanData);
    const interfaces = record(interfacesData);
    const lanEnabled = lan.enabled === true;
    const lanAddresses = Array.isArray(lan.addresses) ? lan.addresses : (lan.address ? [lan.address] : []);
    const primaryLanAddress = lanAddresses[0] || "";
    
    // Find the active network interface that matches the LAN address
    const rawInterfaces = Array.isArray(interfaces.interfaces) ? interfaces.interfaces : [];
    const activeInterface = rawInterfaces.find((iface: Record<string, unknown>) => {
      const item = record(iface);
      return item.ipv4 === primaryLanAddress || item.ipv6 === primaryLanAddress;
    });
    
    const activeIface = activeInterface ? record(activeInterface) : null;
    const networkName = activeIface ? text(activeIface.name) : "";
    const networkType = activeIface ? (text(activeIface.type, "Unknown") as "Wi-Fi" | "Ethernet") : "Wi-Fi";
    const gateway = ""; // Would require additional system calls to determine
    
    // Check for IPv6 LAN listener
    const hasIPv6Lan = lanAddresses.some((addr: string) => addr.includes(":"));
    
    // Determine DNS servers from LAN addresses
    const dnsServers = lanEnabled && lanAddresses.length > 0 ? lanAddresses : [];
    
    return {
      isDemo: false,
      source: "backend",
      state: protectionState(data.state),
      mode: data.mode === "local" || data.mode === "network" ? data.mode : null,
      localAvailable: true, // Local protection is always available
      networkConfigured: lanEnabled,
      dnsStatus: "unknown",
      lastVerified: text(data.lastVerified),
      health: number(data.health),
      network: {
        networkName,
        networkType,
        localIp: primaryLanAddress,
        gateway,
        dnsServers,
        ipv4Status: lanAddresses.some((a: string) => !a.includes(":")) ? "healthy" : "unknown",
        ipv6Status: hasIPv6Lan ? "healthy" : "unknown",
        secureDns: "unknown",
        vpnOrProxy: "unknown",
      },
    };
  },

  async getRouterGuidance(): Promise<RouterGuidanceData> {
    const data = record(await tauriBackend.routerGuidance());
    return {
      lanAddresses: Array.isArray(data.lanAddresses) ? data.lanAddresses.map(String) : [],
      instructions: text(data.instructions),
      commonRouters: Array.isArray(data.commonRouters) ? data.commonRouters.map((r: Record<string, unknown>) => {
        const item = record(r);
        return {
          name: text(item.name),
          configSteps: Array.isArray(item.configSteps) ? item.configSteps.map(String) : [],
        };
      }) : [],
      source: "backend",
    };
  },
};

export const tauriDevicesService = {
  async list(): Promise<DevicesResponse> {
    const data = record(await tauriBackend.devices());
    const raw = Array.isArray(data.devices) ? data.devices : [];
    const devices = raw.map((entry) => {
      const item = record(entry);
      const connection = text(item.connection, "Unknown");
      const status = text(item.status, "online");
      const conn = connection === "Wi-Fi" || connection === "Ethernet" ? connection : "Unknown";
      const stat = status === "away" || status === "offline" ? status : "online";
      return {
        id: text(item.id),
        name: text(item.name, text(item.ipAddress, "Unknown device")),
        ipAddress: text(item.ipAddress, ""),
        macAddress: typeof item.macAddress === "string" ? item.macAddress : null,
        connection: conn as "Wi-Fi" | "Ethernet" | "Unknown",
        status: stat as "online" | "offline" | "away",
        policy: text(item.policy, "Unassigned"),
        lastSeen: text(item.lastSeen, "just now"),
        allowedCategories: Array.isArray(item.allowedCategories) ? item.allowedCategories.map(String) : [],
        blockedCategories: Array.isArray(item.blockedCategories) ? item.blockedCategories.map(String) : [],
        customRules: number(item.customRules),
        activitySummary: { requests24h: number(item.requests24h), blocked24h: number(item.blocked24h) },
      };
    });
    return withSourceDevices(devices, text(data.source, "backend") as "preview" | "backend");
  },

  async getById(id: string): Promise<Device | null> {
    const response = await this.list();
    return response.devices.find((device) => device.id === id) ?? null;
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

function mapCategories(data: Record<string, unknown>): CategoriesResponse {
  const raw = Array.isArray(data.categories) ? data.categories : [];
  const categories = raw.map((entry) => {
    const item = record(entry);
    return {
      id: text(item.id) as FilterCategoryId,
      name: text(item.name),
      description: text(item.description),
      enabled: item.enabled === true,
      ruleCount: number(item.ruleCount),
      lastUpdated: text(item.lastUpdated),
    };
  });
  return withSourceCategories(categories, text(data.source, "backend") as "preview" | "backend");
}

function mapRules(data: Record<string, unknown>): RulesResponse {
  const raw = Array.isArray(data.rules) ? data.rules : [];
  const rules = raw.map((entry) => {
    const item = record(entry);
    return {
      id: text(item.id),
      domain: text(item.domain),
      action: (item.action === "allow" ? "allow" : "block") as "allow" | "block",
      category: text(item.category),
      note: text(item.note),
      createdAt: text(item.createdAt),
      enabled: item.enabled === true,
    };
  });
  return withSourceRules(rules, text(data.source, "backend") as "preview" | "backend");
}

export const tauriRulesService = {
  async listCategories(): Promise<CategoriesResponse> {
    return mapCategories(record(await tauriBackend.filteringRules()));
  },

  async listRules(): Promise<RulesResponse> {
    return mapRules(record(await tauriBackend.filteringRules()));
  },

  async setCategoryEnabled(id: FilterCategoryId, enabled: boolean): Promise<CategoriesResponse> {
    return mapCategories(record(await tauriBackend.setCategoryEnabled(id, enabled)));
  },

  async createRule(input: Omit<CustomRule, "id" | "createdAt">): Promise<RulesResponse> {
    return mapRules(record(await tauriBackend.createDomainRule(input)));
  },

  async updateRule(id: string, patch: Partial<CustomRule>): Promise<RulesResponse> {
    const existingResponse = await this.listRules();
    const existing = existingResponse.rules.find((rule) => rule.id === id);
    if (!existing) throw new BackendError("invalid_request", "rule not found");
    const merged = { ...existing, ...patch };
    await tauriBackend.deleteDomainRule(id);
    return mapRules(
      record(
        await tauriBackend.createDomainRule({
          domain: merged.domain,
          action: merged.action,
          category: merged.category,
          note: merged.note,
          enabled: merged.enabled,
        }),
      ),
    );
  },

  async deleteRule(id: string): Promise<RulesResponse> {
    return mapRules(record(await tauriBackend.deleteDomainRule(id)));
  },
};

export const tauriActivityService = {
  async query(query: ActivityQuery): Promise<Paginated<ActivityRecord>> {
    const data = record(await tauriBackend.activity(query as unknown as Record<string, unknown>));
    const raw = Array.isArray(data.items) ? data.items : [];
    const items: ActivityRecord[] = raw.map((entry) => {
      const item = record(entry);
      const decision = text(item.decision) === "blocked" ? "blocked" : "allowed";
      return {
        id: text(item.id),
        domain: text(item.domain),
        category: text(item.category),
        device: text(item.device),
        decision,
        timestamp: text(item.timestamp),
        reason: text(item.reason),
      };
    });
    return {
      items,
      total: number(data.total),
      page: number(data.page, query.page),
      pageSize: number(data.pageSize, query.pageSize),
      source: text(data.source, "backend") as "preview" | "backend",
    };
  },
};

function mapSchedules(data: Record<string, unknown>): SchedulesResponse {
  const raw = Array.isArray(data.schedules) ? data.schedules : [];
  const schedules = raw.map((entry) => {
    const item = record(entry);
    return {
      id: text(item.id),
      name: text(item.name),
      days: Array.isArray(item.days)
        ? item.days.map(Number).filter((day) => day >= 0 && day <= 6)
        : [],
      startTime: text(item.startTime),
      endTime: text(item.endTime),
      categories: Array.isArray(item.categories) ? item.categories.map(String) : [],
      devices: Array.isArray(item.devices) ? item.devices.map(String) : [],
      enabled: item.enabled === true,
    };
  });
  return withSourceSchedules(schedules, text(data.source, "backend") as "preview" | "backend");
}

export const tauriScheduleService = {
  async list(): Promise<SchedulesResponse> {
    return mapSchedules(record(await tauriBackend.schedules()));
  },

  async create(draft: ScheduleDraft): Promise<SchedulesResponse> {
    return mapSchedules(record(await tauriBackend.saveSchedule(draft as unknown as Record<string, unknown>)));
  },

  async update(id: string, draft: ScheduleDraft): Promise<SchedulesResponse> {
    return mapSchedules(
      record(await tauriBackend.saveSchedule({ ...draft, id } as unknown as Record<string, unknown>)),
    );
  },

  async delete(id: string): Promise<SchedulesResponse> {
    return mapSchedules(record(await tauriBackend.deleteSchedule(id)));
  },

  async setEnabled(id: string, enabled: boolean): Promise<SchedulesResponse> {
    return mapSchedules(record(await tauriBackend.setScheduleEnabled(id, enabled)));
  },
};

function mapUpdateState(data: Record<string, unknown>): UpdatesResponse {
  const history = Array.isArray(data.history) ? data.history : [];
  const appUpdate = text(data.applicationUpdate);
  return {
    currentVersion: text(data.applicationVersion, "0.0.0"),
    appUpdate: (appUpdate === "available"
        ? "available"
        : appUpdate === "checking"
          ? "checking"
          : appUpdate === "error"
            ? "error"
            : "not-configured") as "up-to-date" | "available" | "checking" | "error" | "not-configured",
    blocklistUpdate: (data.updating === true
        ? "updating"
        : number(data.blocklistDomains) > 0
          ? "up-to-date"
          : "available") as "up-to-date" | "available" | "updating" | "error",
    lastUpdate: text(data.blocklistLastUpdate),
    nextScheduledUpdate: "",
    history: history.map((entry) => {
      const item = record(entry);
      const component = text(item.component);
      return {
        id: `${text(item.timestamp)}-${component}`,
        component:
          component === "Application" || component === "Definitions" ? component : "Blocklist",
        version: text(item.version),
        date: text(item.timestamp),
        result: text(item.status) === "success" ? "success" : "failed",
        detail: text(item.detail),
      };
    }),
    source: text(data.source, "backend") as "preview" | "backend",
  };
}

export const tauriUpdatesService = {
  async get(): Promise<UpdatesResponse> {
    const [stateData, updaterData] = await Promise.all([
      tauriBackend.updateState(),
      tauriBackend.checkUpdate().catch(() => ({})),
    ]);
    const baseState = mapUpdateState(record(stateData));
    
    // If updater is configured and returns real data, use it
    const updater = record(updaterData);
    if (updater && typeof updater === "object" && "version" in updater) {
      return {
        ...baseState,
        currentVersion: text(updater.version, baseState.currentVersion),
        appUpdate: text(updater.status, baseState.appUpdate) as "up-to-date" | "available" | "checking" | "error" | "not-configured",
      };
    }
    return baseState;
  },

  async checkForUpdates(): Promise<UpdatesResponse> {
    try {
      const result = await tauriBackend.checkUpdate();
      const data = record(result);
      if (data && typeof data === "object" && "version" in data) {
        const state = await tauriUpdatesService.get();
        return {
          ...state,
          currentVersion: text(data.version, state.currentVersion),
          appUpdate: text(data.status, "available") as "up-to-date" | "available" | "checking" | "error" | "not-configured",
        };
      }
      return tauriUpdatesService.get();
    } catch {
      // Updater not configured or error - fall back to simulated state
      return tauriUpdatesService.get();
    }
  },

  async installUpdate(): Promise<void> {
    await tauriBackend.installUpdate();
  },

  async updateBlocklist(): Promise<UpdatesResponse> {
    await tauriBackend.updateBlocklists();
    // The Core Service refreshes in the background; report the state shortly after.
    await new Promise((resolve) => setTimeout(resolve, 800));
    return tauriUpdatesService.get();
  },
};

function componentStatus(value: unknown): ComponentStatus {
  switch (value) {
    case "detected":
      return "warning";
    case "not-detected":
      return "healthy";
    default:
      return "unknown";
  }
}

function mapSecurityConfig(data: Record<string, unknown>): SecurityConfigResponse {
  const raw = Array.isArray(data.recommendations) ? data.recommendations : [];
  return {
    dnsBypassProtection: data.dnsBypassProtection === true,
    ipv6Protection: data.ipv6Protection === true,
    strictMode: data.strictMode === true,
    tamperAlerts: data.tamperAlerts === true,
    dohDetection: componentStatus(data.dohDetection),
    vpnDetection: componentStatus(data.vpnDetection),
    ipv6DNSDetected: data.ipv6DNSDetected === true,
    recommendations: raw.map((entry) => {
      const item = record(entry);
      const severity = text(item.severity);
      return {
        id: text(item.id),
        title: text(item.title),
        description: text(item.description),
        severity: severity === "high" ? "high" : severity === "medium" ? "medium" : "low",
        actionLabel: typeof item.actionLabel === "string" && item.actionLabel ? item.actionLabel : null,
      };
    }),
    source: text(data.source, "backend") as "preview" | "backend",
  };
}

export const tauriSecurityService = {
  async get(): Promise<SecurityConfigResponse> {
    return mapSecurityConfig(record(await tauriBackend.securityConfig()));
  },

  async update(patch: Partial<SecurityConfig>): Promise<SecurityConfigResponse> {
    return mapSecurityConfig(
      record(
        await tauriBackend.updateSecurityConfig({
          dnsBypassProtection: patch.dnsBypassProtection,
          ipv6Protection: patch.ipv6Protection,
          strictMode: patch.strictMode,
          tamperAlerts: patch.tamperAlerts,
        }),
      ),
    );
  },
};
