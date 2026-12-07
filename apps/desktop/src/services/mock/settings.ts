import type { SettingsService } from "@/services/interfaces";
import type { AppSettings } from "@/types";
import { delay, loadPreview, resetPreview, savePreview } from "./storage";

export const mockSettingsService: SettingsService = {
  get: () => delay(loadPreview().settings, 160),

  async update(patch: Partial<AppSettings>) {
    const settings = loadPreview().settings;
    const next: AppSettings = {
      appearance: { ...settings.appearance, ...patch.appearance },
      general: { ...settings.general, ...patch.general },
      protection: { ...settings.protection, ...patch.protection },
      privacy: { ...settings.privacy, ...patch.privacy },
    };
    savePreview({ settings: next });
    return structuredClone(next);
  },

  async reset() {
    resetPreview();
    return delay(loadPreview().settings, 120);
  },

  exportSettings(settings: AppSettings): string {
    return JSON.stringify(
      { product: "INFERNO", version: 1, exportedAt: new Date().toISOString(), settings },
      null,
      2,
    );
  },
};
