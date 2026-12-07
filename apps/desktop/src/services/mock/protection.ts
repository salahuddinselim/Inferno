import type { ProtectionService } from "@/services/interfaces";
import type { ProtectionData } from "@/types";
import { delay, loadPreview, savePreview } from "./storage";

function current(): ProtectionData {
  return loadPreview().protection;
}

function transition(patch: Partial<ProtectionData>): ProtectionData {
  const next = { ...current(), ...patch };
  savePreview({ protection: next });
  return next;
}

export const mockProtectionService: ProtectionService = {
  getState: () => delay(current(), 240),

  async setEnabled(enabled: boolean) {
    if (!enabled) {
      return delay(transition({ state: "inactive" }), 180);
    }
    transition({ state: "starting" });
    await new Promise((resolve) => window.setTimeout(resolve, 750));
    return delay(transition({ state: "protected", lastVerified: new Date().toISOString() }), 120);
  },

  async setMode(mode) {
    transition({ mode });
    if (mode === "network" && !current().networkConfigured) {
      return delay(transition({ state: "not-configured" }), 180);
    }
    return delay(current(), 180);
  },
};
