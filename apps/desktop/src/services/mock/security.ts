import type { SecurityService } from "@/services/interfaces";
import type { SecurityConfig } from "@/types";
import { delay, loadPreview, savePreview } from "./storage";

export const mockSecurityService: SecurityService = {
  get: () => delay(loadPreview().security, 220),

  async update(patch: Partial<SecurityConfig>) {
    const security = { ...loadPreview().security, ...patch };
    savePreview({ security });
    return delay(security, 160);
  },
};
