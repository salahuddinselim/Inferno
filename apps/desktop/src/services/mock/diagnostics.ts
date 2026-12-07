import type { DiagnosticsService } from "@/services/interfaces";
import type { DiagnosticsData } from "@/types";
import { initialDiagnostics } from "./data";
import { delay } from "./storage";

export const mockDiagnosticsService: DiagnosticsService = {
  get: () => delay({ ...structuredClone(initialDiagnostics), capturedAt: new Date().toISOString() }, 320),

  formatReport(data: DiagnosticsData): string {
    const lines = [
      "INFERNO — DIAGNOSTIC REPORT (PREVIEW DATA)",
      `Captured: ${data.capturedAt}`,
      "",
      `Application health: ${data.applicationHealth}`,
      `Backend connection: ${data.backend.state} (${data.backend.transport})`,
      `DNS service: ${data.dnsService}`,
      `Database: ${data.database}`,
      `Active network: ${data.activeNetwork}`,
      `IPv4: ${data.ipv4}`,
      `IPv6: ${data.ipv6 ?? "not assigned"}`,
      "",
      "Network interfaces:",
      ...data.interfaces.map(
        (iface) => `  - ${iface.name} [${iface.type}] ${iface.status}: ${iface.ipv4}${iface.ipv6 ? ` / ${iface.ipv6}` : ""}`,
      ),
      "",
      "Recent events:",
      ...data.events.map((event) => `  [${event.level.toUpperCase()}] ${event.time} — ${event.message}`),
      "",
      "No credentials, tokens or secrets are included in this report.",
    ];
    return lines.join("\n");
  },
};
