import type { SecurityService } from "@/services/interfaces";
import type { SecurityConfig, SecurityConfigResponse } from "@/types";
import { delay, loadPreview, savePreview } from "./storage";

export const mockSecurityService: SecurityService = {
  get: () => delay({ ...loadPreview().security, source: "preview", ipv6DNSDetected: false }, 220),

  async update(patch: Partial<SecurityConfig>): Promise<SecurityConfigResponse> {
    const security = { ...loadPreview().security, ...patch };
    savePreview({ security });
    return delay({ ...security, source: "preview", ipv6DNSDetected: false }, 160);
  },
};
