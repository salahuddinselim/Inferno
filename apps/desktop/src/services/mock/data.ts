import type {
  ActivityPoint,
  ActivityRange,
  ActivityRecord,
  AppSettings,
  BlockedEvent,
  CustomRule,
  Device,
  DiagnosticsData,
  FilterCategory,
  ProtectionData,
  Schedule,
  SecurityConfig,
  SystemEvent,
  UpdateState,
} from "@/types";

/** Clearly labeled preview data. No value here represents a real network measurement. */

export const APP_VERSION = "0.1.0-preview";

function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function makeSeries(range: ActivityRange): ActivityPoint[] {
  if (range === "1h") {
    return Array.from({ length: 13 }, (_, i) => {
      const wave = Math.sin(i / 1.9) * 14 + Math.cos(i / 3.1) * 7;
      return {
        label: `${String(new Date(Date.now() - (12 - i) * 5 * 60_000).getHours()).padStart(2, "0")}:${String(new Date(Date.now() - (12 - i) * 5 * 60_000).getMinutes()).padStart(2, "0")}`,
        requests: Math.round(58 + wave + i * 1.4),
        blocked: Math.round(6 + Math.abs(wave) * 0.32),
      };
    });
  }
  if (range === "24h") {
    return Array.from({ length: 24 }, (_, i) => {
      const wave = Math.sin(i / 2.6) * 18 + Math.cos(i / 4.4) * 9;
      return {
        label: `${String(i).padStart(2, "0")}:00`,
        requests: Math.round(72 + wave + (i > 7 && i < 22 ? 22 : 0)),
        blocked: Math.round(8 + Math.abs(wave) * 0.4),
      };
    });
  }
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.now() - (6 - i) * 86_400_000);
    const wave = Math.sin(i * 1.3) * 26;
    return {
      label: day.toLocaleDateString("en-US", { weekday: "short" }),
      requests: Math.round(1_480 + wave + i * 46),
      blocked: Math.round(184 + Math.abs(wave) * 1.6),
    };
  });
}

export const recentBlocked: BlockedEvent[] = [
  { id: "b1", domain: "example-porn.com", category: "Adult", device: "MacBook Pro", time: "2 min ago", decision: "blocked" },
  { id: "b2", domain: "bet365.com", category: "Gambling", device: "Living Room TV", time: "5 min ago", decision: "blocked" },
  { id: "b3", domain: "ads-tracker.net", category: "Ads", device: "iPhone 16", time: "8 min ago", decision: "blocked" },
  { id: "b4", domain: "phishing-secure-login.ru", category: "Phishing", device: "MacBook Pro", time: "14 min ago", decision: "blocked" },
  { id: "b5", domain: "casino-zone.bet", category: "Gambling", device: "iPad Air", time: "21 min ago", decision: "blocked" },
];

export const initialDevices: Device[] = [
  {
    id: "dev-1",
    name: "MacBook Pro",
    ipAddress: "192.168.1.24",
    macAddress: "A4:83:E7:2B:91:0C",
    connection: "Wi-Fi",
    status: "online",
    policy: "Strict Family",
    lastSeen: "Just now",
    allowedCategories: ["Productivity", "Education", "News"],
    blockedCategories: ["Adult Content", "Pornography", "Gambling", "Ads"],
    customRules: 3,
    activitySummary: { requests24h: 6_412, blocked24h: 184 },
  },
  {
    id: "dev-2",
    name: "iPhone 16",
    ipAddress: "192.168.1.31",
    macAddress: "F0:18:98:4D:22:7A",
    connection: "Wi-Fi",
    status: "online",
    policy: "Balanced",
    lastSeen: "Just now",
    allowedCategories: ["Productivity", "News", "Entertainment"],
    blockedCategories: ["Adult Content", "Pornography", "Trackers"],
    customRules: 1,
    activitySummary: { requests24h: 4_128, blocked24h: 96 },
  },
  {
    id: "dev-3",
    name: "Living Room TV",
    ipAddress: "192.168.1.42",
    macAddress: "7C:DF:A1:09:33:E5",
    connection: "Ethernet",
    status: "online",
    policy: "Household",
    lastSeen: "2 min ago",
    allowedCategories: ["Entertainment", "News"],
    blockedCategories: ["Adult Content", "Pornography", "Gambling", "Ads", "Trackers"],
    customRules: 0,
    activitySummary: { requests24h: 1_864, blocked24h: 211 },
  },
  {
    id: "dev-4",
    name: "iPad Air",
    ipAddress: "192.168.1.55",
    macAddress: "3C:22:FB:81:6D:04",
    connection: "Wi-Fi",
    status: "online",
    policy: "Strict Family",
    lastSeen: "4 min ago",
    allowedCategories: ["Education", "Productivity"],
    blockedCategories: ["Adult Content", "Pornography", "Gambling"],
    customRules: 2,
    activitySummary: { requests24h: 2_290, blocked24h: 74 },
  },
  {
    id: "dev-5",
    name: "Work Desktop",
    ipAddress: "192.168.1.18",
    macAddress: "D8:BB:C1:57:0E:92",
    connection: "Ethernet",
    status: "online",
    policy: "Work",
    lastSeen: "Just now",
    allowedCategories: ["Productivity", "Education", "News"],
    blockedCategories: ["Adult Content", "Pornography", "Gambling", "Ads"],
    customRules: 5,
    activitySummary: { requests24h: 9_730, blocked24h: 48 },
  },
  {
    id: "dev-6",
    name: "Guest Phone",
    ipAddress: "192.168.1.78",
    macAddress: null,
    connection: "Wi-Fi",
    status: "away",
    policy: "Guest",
    lastSeen: "3 hours ago",
    allowedCategories: ["News", "Entertainment"],
    blockedCategories: ["Adult Content", "Pornography", "Gambling"],
    customRules: 0,
    activitySummary: { requests24h: 312, blocked24h: 22 },
  },
  {
    id: "dev-7",
    name: "Smart Home Hub",
    ipAddress: "192.168.1.90",
    macAddress: "60:3E:6B:14:C8:11",
    connection: "Ethernet",
    status: "online",
    policy: "IoT",
    lastSeen: "1 min ago",
    allowedCategories: ["Productivity"],
    blockedCategories: ["Adult Content", "Pornography", "Gambling", "Ads", "Trackers"],
    customRules: 0,
    activitySummary: { requests24h: 486, blocked24h: 9 },
  },
  {
    id: "dev-8",
    name: "Old Laptop",
    ipAddress: "192.168.1.63",
    macAddress: "18:65:90:D2:4F:37",
    connection: "Wi-Fi",
    status: "offline",
    policy: "Balanced",
    lastSeen: "Yesterday",
    allowedCategories: ["Productivity", "News"],
    blockedCategories: ["Adult Content", "Pornography", "Gambling"],
    customRules: 1,
    activitySummary: { requests24h: 0, blocked24h: 0 },
  },
];

const activityDomains: Array<[string, string, string]> = [
  ["cdn.cloudflare.com", "Infrastructure", "MacBook Pro"],
  ["example-porn.com", "Adult", "MacBook Pro"],
  ["api.github.com", "Productivity", "Work Desktop"],
  ["bet365.com", "Gambling", "Living Room TV"],
  ["tracker.doubleclick.net", "Ads", "iPhone 16"],
  ["fonts.googleapis.com", "Infrastructure", "MacBook Pro"],
  ["secure-login-verify.ru", "Phishing", "iPad Air"],
  ["youtube.com", "Entertainment", "Living Room TV"],
  ["updates.microsoft.com", "Infrastructure", "Work Desktop"],
  ["ads-tracker.net", "Ads", "iPhone 16"],
  ["malware-download.xyz", "Malware", "MacBook Pro"],
  ["news.example.org", "News", "iPad Air"],
  ["casino-zone.bet", "Gambling", "iPad Air"],
  ["telemetry.metrics.io", "Trackers", "Smart Home Hub"],
  ["docs.example.dev", "Productivity", "Work Desktop"],
  ["cdn.jsdelivr.net", "Infrastructure", "MacBook Pro"],
];

const blockedCategories = new Set(["Adult", "Gambling", "Ads", "Trackers", "Phishing", "Malware"]);

export const activityRecords: ActivityRecord[] = Array.from({ length: 96 }, (_, i) => {
  const tuple = activityDomains[i % activityDomains.length] ?? activityDomains[0]!;
  const decision = blockedCategories.has(tuple[1]) ? "blocked" : "allowed";
  return {
    id: `act-${String(i + 1).padStart(3, "0")}`,
    domain: tuple[0],
    category: tuple[1],
    device: tuple[2],
    decision,
    timestamp: minutesAgo(i * 17 + 2),
    reason: decision === "blocked" ? `Matched ${tuple[1]} blocklist` : "No matching rule",
  };
});

export const initialCategories: FilterCategory[] = [
  { id: "adult", name: "Adult Content", description: "Age-inappropriate sites and explicit material.", enabled: true, ruleCount: 12_480, lastUpdated: "2 hours ago" },
  { id: "pornography", name: "Pornography", description: "Explicit adult content domains.", enabled: true, ruleCount: 28_915, lastUpdated: "2 hours ago" },
  { id: "gambling", name: "Gambling and Betting", description: "Betting, casinos and gambling services.", enabled: true, ruleCount: 9_346, lastUpdated: "5 hours ago" },
  { id: "ads", name: "Advertisements", description: "Ad networks and banner delivery domains.", enabled: true, ruleCount: 41_207, lastUpdated: "Yesterday" },
  { id: "trackers", name: "Trackers", description: "Analytics and cross-site tracking endpoints.", enabled: true, ruleCount: 18_602, lastUpdated: "Yesterday" },
  { id: "malware", name: "Malware", description: "Known malicious and command-and-control domains.", enabled: true, ruleCount: 32_774, lastUpdated: "38 min ago" },
  { id: "phishing", name: "Phishing", description: "Credential harvesting and impersonation sites.", enabled: true, ruleCount: 15_118, lastUpdated: "38 min ago" },
  { id: "safesearch", name: "SafeSearch", description: "Enforces safe results on major search engines.", enabled: false, ruleCount: 12, lastUpdated: "3 days ago" },
];

export const initialRules: CustomRule[] = [
  { id: "rule-1", domain: "example-social.com", action: "block", category: "Custom", note: "Distraction during work hours", createdAt: minutesAgo(180), enabled: true },
  { id: "rule-2", domain: "app.work-tools.dev", action: "allow", category: "Productivity", note: "Required for internal tooling", createdAt: minutesAgo(1_440), enabled: true },
  { id: "rule-3", domain: "games.example.net", action: "block", category: "Custom", note: "", createdAt: minutesAgo(2_880), enabled: true },
  { id: "rule-4", domain: "*.analytics.example", action: "block", category: "Trackers", note: "Wildcard rule", createdAt: minutesAgo(4_320), enabled: false },
  { id: "rule-5", domain: "family.example.org", action: "allow", category: "Education", note: "Approved educational portal", createdAt: minutesAgo(7_200), enabled: true },
];

export const initialSchedules: Schedule[] = [
  {
    id: "sched-1",
    name: "Evening Family Mode",
    days: [0, 1, 2, 3, 4, 5, 6],
    startTime: "19:00",
    endTime: "07:00",
    categories: ["Adult Content", "Pornography", "Gambling and Betting"],
    devices: ["MacBook Pro", "iPad Air", "Living Room TV"],
    enabled: true,
  },
  {
    id: "sched-2",
    name: "Focus Work Blocks",
    days: [0, 1, 2, 3, 4], // Monday–Friday (day 0 = Monday, matching the UI)
    startTime: "09:00",
    endTime: "17:00",
    categories: ["Advertisements", "Trackers"],
    devices: ["Work Desktop"],
    enabled: false,
  },
];

export const initialProtection: ProtectionData = {
  isDemo: true,
  source: "preview",
  state: "protected",
  mode: "network",
  localAvailable: true,
  networkConfigured: true,
  dnsStatus: "healthy",
  lastVerified: minutesAgo(12),
  health: 98,
  network: {
    networkName: "Home Network — 5 GHz",
    networkType: "Wi-Fi",
    localIp: "192.168.1.24",
    gateway: "192.168.1.1",
    dnsServers: ["1.1.1.1", "8.8.8.8"],
    ipv4Status: "healthy",
    ipv6Status: "warning",
    secureDns: "not-detected",
    vpnOrProxy: "not-detected",
  },
};

export const initialSecurity: SecurityConfig = {
  dnsBypassProtection: true,
  ipv6Protection: false,
  strictMode: true,
  tamperAlerts: true,
  dohDetection: "warning",
  vpnDetection: "healthy",
  recommendations: [
    { id: "sec-r1", title: "Enable IPv6 protection", description: "IPv6 traffic can bypass IPv4-only filtering on this network.", severity: "high", actionLabel: "Enable protection" },
    { id: "sec-r2", title: "Secure DNS detected on one device", description: "One device may use encrypted DNS outside INFERNO's visibility.", severity: "medium", actionLabel: "View device" },
    { id: "sec-r3", title: "Review strict mode exceptions", description: "Two custom allow rules bypass category filtering.", severity: "low", actionLabel: "Review rules" },
  ],
};

export const initialUpdates: UpdateState = {
  currentVersion: APP_VERSION,
  appUpdate: "up-to-date",
  blocklistUpdate: "up-to-date",
  lastUpdate: minutesAgo(184),
  nextScheduledUpdate: new Date(Date.now() + 6 * 3_600_000).toISOString(),
  history: [
    { id: "upd-1", component: "Blocklist", version: "2026.11.26-1", date: minutesAgo(184), result: "success", detail: "Added 1,204 domains across 8 categories." },
    { id: "upd-2", component: "Definitions", version: "2026.11.24-3", date: minutesAgo(4_320), result: "success", detail: "Updated phishing signature definitions." },
    { id: "upd-3", component: "Application", version: "0.1.0-preview", date: minutesAgo(10_080), result: "success", detail: "Preview build installed." },
    { id: "upd-4", component: "Blocklist", version: "2026.11.20-2", date: minutesAgo(14_400), result: "failed", detail: "Update source timed out. Retried successfully." },
  ],
};

export const initialEvents: SystemEvent[] = [
  { id: "ev-1", time: minutesAgo(2), level: "info", message: "Health check completed — all monitored components responsive." },
  { id: "ev-2", time: minutesAgo(38), level: "info", message: "Blocklist definitions refreshed (preview data)." },
  { id: "ev-3", time: minutesAgo(94), level: "warning", message: "IPv6 support is not enabled on this network." },
  { id: "ev-4", time: minutesAgo(210), level: "info", message: "Device 'Work Desktop' appeared on the network." },
  { id: "ev-5", time: minutesAgo(430), level: "error", message: "Simulated backend connection timeout — preview mode active." },
];

export const initialDiagnostics: DiagnosticsData = {
  isDemo: true,
  source: "preview",
  capturedAt: new Date().toISOString(),
  applicationHealth: "healthy",
  backend: { state: "unknown", transport: "windows-named-pipes (planned)", preview: true },
  dnsService: "healthy",
  database: "healthy",
  activeNetwork: "Home Network — 5 GHz",
  ipv4: "192.168.1.24",
  ipv6: null,
  events: initialEvents,
  interfaces: [
    { name: "Wi-Fi", type: "Wi-Fi", ipv4: "192.168.1.24", ipv6: null, status: "active" },
    { name: "Ethernet", type: "Ethernet", ipv4: "0.0.0.0", ipv6: null, status: "inactive" },
    { name: "Hyper-V Virtual Switch", type: "Virtual", ipv4: "172.28.112.1", ipv6: "fe80::1", status: "inactive" },
  ],
};

export const defaultSettings: AppSettings = {
  appearance: { theme: "dark", glassOpacity: 0.6, animations: true, density: "comfortable" },
  general: { launchOnStartup: false, startMinimized: false, showNotifications: true, language: "en-US", defaultDashboardView: "overview" },
  protection: { defaultMode: "network", defaultCategories: ["adult", "pornography", "gambling", "malware", "phishing"], failBehavior: "fail-open" },
  privacy: { activityLogging: true, logRetentionDays: 30 },
};

export function makeDashboard() {
  return {
    isDemo: true as const,
    source: "preview" as const,
    generatedAt: new Date().toISOString(),
    protectionState: initialProtection.state,
    protectionMode: initialProtection.mode,
    lastHealthCheck: minutesAgo(2),
    stats: { totalDnsRequests: 48_320, blockedRequests: 3_842, threatsBlocked: 742, connectedDevices: 8 },
    activity: { "1h": makeSeries("1h"), "24h": makeSeries("24h"), "7d": makeSeries("7d") } as Record<ActivityRange, ActivityPoint[]>,
    recentBlocked,
    systemHealth: [
      { id: "h1", label: "Core service", status: "unknown" as const, detail: "Preview — service not connected" },
      { id: "h2", label: "DNS engine", status: "healthy" as const, detail: "Simulated responsive state" },
      { id: "h3", label: "Blocklist", status: "healthy" as const, detail: "Updated 3 hours ago" },
      { id: "h4", label: "Network connection", status: "healthy" as const, detail: "Home Network — 5 GHz" },
    ],
  };
}
