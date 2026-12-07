import type {
  AppSettings,
  CustomRule,
  Device,
  FilterCategory,
  ProtectionData,
  Schedule,
  SecurityConfig,
} from "@/types";
import {
  defaultSettings,
  initialCategories,
  initialDevices,
  initialProtection,
  initialRules,
  initialSchedules,
  initialSecurity,
} from "./data";

const STORAGE_KEY = "inferno.preview.v1";

export interface PreviewState {
  settings: AppSettings;
  categories: FilterCategory[];
  rules: CustomRule[];
  schedules: Schedule[];
  security: SecurityConfig;
  protection: ProtectionData;
  devices: Device[];
}

function defaults(): PreviewState {
  return {
    settings: structuredClone(defaultSettings),
    categories: structuredClone(initialCategories),
    rules: structuredClone(initialRules),
    schedules: structuredClone(initialSchedules),
    security: structuredClone(initialSecurity),
    protection: structuredClone(initialProtection),
    devices: structuredClone(initialDevices),
  };
}

export function loadPreview(): PreviewState {
  const base = defaults();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<PreviewState>;
    return {
      settings: parsed.settings ? mergeSettings(base.settings, parsed.settings) : base.settings,
      categories: parsed.categories ?? base.categories,
      rules: parsed.rules ?? base.rules,
      schedules: parsed.schedules ?? base.schedules,
      security: parsed.security ? { ...base.security, ...parsed.security } : base.security,
      protection: parsed.protection ? { ...base.protection, ...parsed.protection } : base.protection,
      devices: parsed.devices ?? base.devices,
    };
  } catch {
    return base;
  }
}

export function savePreview(patch: Partial<PreviewState>): void {
  try {
    const current = loadPreview();
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, ...patch }));
  } catch {
    /* Storage may be unavailable; preview continues in memory. */
  }
}

export function resetPreview(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* no-op */
  }
}

function mergeSettings(base: AppSettings, saved: Partial<AppSettings>): AppSettings {
  return {
    appearance: { ...base.appearance, ...saved.appearance },
    general: { ...base.general, ...saved.general },
    protection: { ...base.protection, ...saved.protection },
    privacy: { ...base.privacy, ...saved.privacy },
  };
}

export function delay<T>(value: T, ms = 220): Promise<T> {
  return new Promise((resolve) => window.setTimeout(() => resolve(structuredClone(value)), ms));
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
