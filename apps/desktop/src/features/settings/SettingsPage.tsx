import { Check, ChevronRight, Eye, Info, Monitor, Moon, Palette, ShieldCheck, SlidersHorizontal, Sun, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { SecondaryButton } from "@/components/ui/Button";
import { FlameLogo, Wordmark } from "@/components/ui/FlameLogo";
import { CardHeader, GlassCard } from "@/components/ui/GlassCard";
import { GlassSlider } from "@/components/ui/GlassSlider";
import { FilterDropdown, SegmentedControl, Switch, type DropdownOption } from "@/components/ui/Inputs";
import { Modal } from "@/components/ui/Modal";
import { useTheme } from "@/components/ui/ThemeProvider";
import { services } from "@/services";
import { useAppStore } from "@/stores/useAppStore";
import { cn, downloadText } from "@/utils";
import type {
  AppearanceSettings,
  FilterCategoryId,
  GeneralSettings,
  PrivacySettings,
  ProtectionMode,
  ProtectionSettings,
  ThemeMode,
} from "@/types";

type SectionId = "appearance" | "general" | "protection" | "privacy" | "about";
type AboutKey = "version" | "build" | "license" | "credits" | "privacy" | "licenses";

const PREVIEW_VERSION = "0.1.0-preview";

const sections: Array<{ id: SectionId; label: string; icon: LucideIcon }> = [
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "general", label: "General", icon: SlidersHorizontal },
  { id: "protection", label: "Protection", icon: ShieldCheck },
  { id: "privacy", label: "Privacy", icon: Eye },
  { id: "about", label: "About", icon: Info },
];

const themeOptions: Array<{ value: ThemeMode; label: string; description: string; icon: LucideIcon }> = [
  { value: "light", label: "Light", description: "Bright surfaces", icon: Sun },
  { value: "dark", label: "Dark", description: "Low-light default", icon: Moon },
  { value: "system", label: "System", description: "Match OS setting", icon: Monitor },
];

const densityOptions: Array<{ value: AppearanceSettings["density"]; label: string }> = [
  { value: "comfortable", label: "Comfortable" },
  { value: "compact", label: "Compact" },
];

const dashboardViewOptions: Array<{ value: GeneralSettings["defaultDashboardView"]; label: string }> = [
  { value: "overview", label: "Overview" },
  { value: "activity", label: "Activity" },
];

const languageOptions: DropdownOption[] = [
  { value: "en-US", label: "English (US)" },
  { value: "de-DE", label: "Deutsch" },
  { value: "fr-FR", label: "Français" },
  { value: "es-ES", label: "Español" },
];

const languageByValue: Record<string, GeneralSettings["language"]> = {
  "en-US": "en-US",
  "de-DE": "de-DE",
  "fr-FR": "fr-FR",
  "es-ES": "es-ES",
};

const modeOptions: Array<{ value: ProtectionMode; label: string }> = [
  { value: "local", label: "Local" },
  { value: "network", label: "Network" },
];

const failBehaviorOptions: Array<{ value: ProtectionSettings["failBehavior"]; label: string }> = [
  { value: "fail-open", label: "Fail open" },
  { value: "fail-closed", label: "Fail closed" },
];

const categoryOptions: Array<{ id: FilterCategoryId; label: string }> = [
  { id: "adult", label: "Adult content" },
  { id: "pornography", label: "Pornography" },
  { id: "gambling", label: "Gambling" },
  { id: "ads", label: "Advertisements" },
  { id: "trackers", label: "Trackers" },
  { id: "malware", label: "Malware" },
  { id: "phishing", label: "Phishing" },
  { id: "safesearch", label: "SafeSearch" },
];

const retentionOptions: DropdownOption[] = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
];

const retentionByValue: Record<string, PrivacySettings["logRetentionDays"]> = {
  "7": 7,
  "30": 30,
  "90": 90,
};

const aboutRows: Array<{ key: AboutKey; label: string; detail: string }> = [
  { key: "version", label: "Version", detail: `${PREVIEW_VERSION} — a frontend-only preview build. No installer or automatic updater is included.` },
  { key: "build", label: "Build information", detail: "Built with Tauri 2, React 19, strict TypeScript, Vite and Tailwind CSS v4. This preview runs entirely in the desktop frontend." },
  { key: "license", label: "License", detail: "Released under the MIT license (see the repository LICENSE file). Copyright SabrWare." },
  { key: "credits", label: "Credits", detail: "Designed and implemented by SabrWare for the INFERNO desktop preview. Interface icons are provided by Lucide; typography is based on Inter and JetBrains Mono." },
  { key: "privacy", label: "Privacy policy", detail: "This preview stores preferences locally in this desktop window. It does not collect, transmit, or sell personal data, and no activity history is recorded outside mock data." },
  { key: "licenses", label: "Open-source licenses", detail: "Open-source components are declared in the project dependency manifest. This preview does not bundle a separate license-notice viewer in the interface." },
];

function SettingRow({ label, description, children }: { label: string; description?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-[12px] border border-[var(--border-color)] bg-[var(--hover-surface)] p-3">
      <div className="min-w-0">
        <p className="text-[12px] font-medium text-[var(--text-primary)]">{label}</p>
        {description && <p className="mt-0.5 text-[10px] leading-snug text-[var(--text-tertiary)]">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <GlassCard>
      <CardHeader title={title} subtitle={subtitle} />
      {children}
    </GlassCard>
  );
}

export default function SettingsPage() {
  const [section, setSection] = useState<SectionId>("appearance");
  const [aboutModal, setAboutModal] = useState<AboutKey | null>(null);
  const [resetting, setResetting] = useState(false);
  const settings = useAppStore((state) => state.settings);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const resetSettings = useAppStore((state) => state.resetSettings);
  const requestConfirmation = useAppStore((state) => state.requestConfirmation);
  const addToast = useAppStore((state) => state.addToast);
  const { resolvedTheme } = useTheme();

  const updateAppearance = (patch: Partial<AppearanceSettings>) =>
    void updateSettings({ appearance: { ...settings.appearance, ...patch } });
  const updateGeneral = (patch: Partial<GeneralSettings>) =>
    void updateSettings({ general: { ...settings.general, ...patch } });
  const updateProtection = (patch: Partial<ProtectionSettings>) =>
    void updateSettings({ protection: { ...settings.protection, ...patch } });
  const updatePrivacy = (patch: Partial<PrivacySettings>) =>
    void updateSettings({ privacy: { ...settings.privacy, ...patch } });

  const toggleCategory = (id: FilterCategoryId) => {
    const current = settings.protection.defaultCategories;
    const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
    updateProtection({ defaultCategories: next });
  };

  const handleLanguage = (value: string) => {
    const language = languageByValue[value];
    if (language) updateGeneral({ language });
  };

  const handleRetention = (value: string) => {
    const retention = retentionByValue[value];
    if (retention) updatePrivacy({ logRetentionDays: retention });
  };

  const handleClearHistory = () => {
    requestConfirmation({
      title: "Clear activity history?",
      message: "This preview keeps no activity history outside mock data. Confirming will only acknowledge that nothing can be cleared here.",
      confirmLabel: "Continue",
      onConfirm: () =>
        addToast({
          title: "Not available in this preview",
          description: "No history is stored outside mock data — nothing was cleared.",
          variant: "info",
        }),
    });
  };

  const handleExport = () => {
    downloadText("inferno-settings-preview.json", services.settings.exportSettings(settings));
    addToast({
      title: "Settings exported (preview)",
      description: "Local preferences were downloaded as JSON. No account or network data was included.",
      variant: "success",
    });
  };

  const handleReset = () => {
    requestConfirmation({
      title: "Reset all settings?",
      message: "Local preview preferences return to their defaults. This does not change the device, the network, or any backend state.",
      confirmLabel: "Reset settings",
      tone: "danger",
      onConfirm: () => {
        setResetting(true);
        void resetSettings().then(
          () => {
            setResetting(false);
            addToast({ title: "Settings reset (preview)", description: "Local preview preferences were restored to defaults.", variant: "success" });
          },
          () => {
            setResetting(false);
            addToast({ title: "Could not reset settings", description: "The preview service did not respond.", variant: "error" });
          },
        );
      },
    });
  };

  const activeAbout = aboutRows.find((row) => row.key === aboutModal) ?? null;

  const renderSection = (): ReactNode => {
    switch (section) {
      case "appearance":
        return (
          <Panel title="Appearance" subtitle="Visual preferences saved locally in this preview">
            <div className="space-y-[var(--section-gap)]">
              <div>
                <p className="mb-2 text-[11px] font-medium text-[var(--text-secondary)]">Theme</p>
                <div className="grid grid-cols-3 gap-2">
                  {themeOptions.map((option) => {
                    const Icon = option.icon;
                    const selected = settings.appearance.theme === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => updateAppearance({ theme: option.value })}
                        className={cn(
                          "flex flex-col items-start gap-1.5 rounded-[12px] border p-3 text-left transition-colors",
                          selected
                            ? "border-[rgba(var(--inferno-red-rgb),0.5)] bg-[var(--accent-tint)]"
                            : "border-[var(--border-color)] bg-[var(--hover-surface)] hover:bg-[var(--glass-bg)]",
                        )}
                      >
                        <Icon className={cn("h-4 w-4", selected ? "text-[var(--flame-orange)]" : "text-[var(--text-tertiary)]")} />
                        <span className="text-[12px] font-medium text-[var(--text-primary)]">{option.label}</span>
                        <span className="text-[10px] text-[var(--text-tertiary)]">{option.description}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-[10px] text-[var(--text-tertiary)]">
                  Resolved theme: <span className="text-mono text-[var(--text-secondary)]">{resolvedTheme}</span>
                </p>
              </div>
              <div className="border-t border-[var(--border-color)] pt-4">
                <GlassSlider
                  value={settings.appearance.glassOpacity}
                  onChange={(value) => updateAppearance({ glassOpacity: value })}
                />
              </div>
              <div className="border-t border-[var(--border-color)] pt-4">
                <SettingRow label="Animations" description="Reduce interface motion in this window.">
                  <Switch
                    checked={settings.appearance.animations}
                    onChange={(checked) => updateAppearance({ animations: checked })}
                    label="Toggle animations"
                  />
                </SettingRow>
              </div>
              <div className="border-t border-[var(--border-color)] pt-4">
                <SettingRow label="Interface density" description="Adjusts spacing across the preview screens.">
                  <SegmentedControl
                    value={settings.appearance.density}
                    options={densityOptions}
                    onChange={(value) => updateAppearance({ density: value })}
                    label="Interface density"
                  />
                </SettingRow>
              </div>
            </div>
          </Panel>
        );
      case "general":
        return (
          <Panel title="General" subtitle="Startup and regional preferences (preview only)">
            <div className="space-y-3">
              <SettingRow label="Launch on startup" description="Stored preference — no operating system setting is changed.">
                <Switch
                  checked={settings.general.launchOnStartup}
                  onChange={(checked) => updateGeneral({ launchOnStartup: checked })}
                  label="Toggle launch on startup"
                />
              </SettingRow>
              <SettingRow label="Start minimized" description="Stored preference for a future window manager integration.">
                <Switch
                  checked={settings.general.startMinimized}
                  onChange={(checked) => updateGeneral({ startMinimized: checked })}
                  label="Toggle start minimized"
                />
              </SettingRow>
              <SettingRow label="Show notifications" description="Stored preference — notification delivery arrives with a future backend.">
                <Switch
                  checked={settings.general.showNotifications}
                  onChange={(checked) => updateGeneral({ showNotifications: checked })}
                  label="Toggle notifications"
                />
              </SettingRow>
              <SettingRow label="Language" description="Display preference — translated strings are not available in this preview.">
                <FilterDropdown
                  value={settings.general.language}
                  options={languageOptions}
                  onChange={handleLanguage}
                  label="Language"
                />
              </SettingRow>
              <SettingRow label="Default dashboard view" description="Which dashboard tab opens first in the preview.">
                <SegmentedControl
                  value={settings.general.defaultDashboardView}
                  options={dashboardViewOptions}
                  onChange={(value) => updateGeneral({ defaultDashboardView: value })}
                  label="Default dashboard view"
                />
              </SettingRow>
            </div>
          </Panel>
        );
      case "protection":
        return (
          <Panel title="Protection" subtitle="Defaults for simulated protection — no filtering is enforced">
            <div className="space-y-[var(--section-gap)]">
              <SettingRow label="Default protection mode" description="Applied when protection starts in this preview.">
                <SegmentedControl
                  value={settings.protection.defaultMode}
                  options={modeOptions}
                  onChange={(value: ProtectionMode) => updateProtection({ defaultMode: value })}
                  label="Default protection mode"
                />
              </SettingRow>
              <div className="border-t border-[var(--border-color)] pt-4">
                <p className="text-[11px] font-medium text-[var(--text-secondary)]">Default categories</p>
                <p className="mt-1 text-[10px] leading-relaxed text-[var(--text-tertiary)]">
                  Chosen for new setups. No category is blocked in this preview.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {categoryOptions.map((item) => {
                    const selected = settings.protection.defaultCategories.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="checkbox"
                        aria-checked={selected}
                        onClick={() => toggleCategory(item.id)}
                        className={cn(
                          "flex items-center gap-2 rounded-[10px] border px-2.5 py-2 text-left transition-colors",
                          selected
                            ? "border-[rgba(var(--inferno-red-rgb),0.45)] bg-[var(--accent-tint)] text-[var(--text-primary)]"
                            : "border-[var(--border-color)] bg-[var(--hover-surface)] text-[var(--text-secondary)] hover:bg-[var(--glass-bg)]",
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border",
                            selected
                              ? "border-transparent bg-gradient-to-r from-[#F04444] to-[#FF6B35] text-white"
                              : "border-[var(--border-strong)]",
                          )}
                        >
                          {selected && <Check className="h-3 w-3" />}
                        </span>
                        <span className="text-[11px]">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="border-t border-[var(--border-color)] pt-4">
                <SettingRow
                  label="Failure behavior"
                  description="A future backend preference — no routing or network state changes here."
                >
                  <SegmentedControl
                    value={settings.protection.failBehavior}
                    options={failBehaviorOptions}
                    onChange={(value) => updateProtection({ failBehavior: value })}
                    label="Failure behavior"
                  />
                </SettingRow>
                <p className="mt-2 text-[10px] leading-relaxed text-[var(--text-tertiary)]">
                  {settings.protection.failBehavior === "fail-open"
                    ? "Fail open would allow traffic if a future protection backend were unavailable. This is stored locally only."
                    : "Fail closed would block traffic if a future protection backend were unavailable. This is stored locally only."}
                </p>
              </div>
            </div>
          </Panel>
        );
      case "privacy":
        return (
          <Panel title="Privacy" subtitle="Local preferences only — no telemetry is collected">
            <div className="space-y-3">
              <SettingRow label="Activity logging" description="Preview preference only — no activity log is written.">
                <Switch
                  checked={settings.privacy.activityLogging}
                  onChange={(checked) => updatePrivacy({ activityLogging: checked })}
                  label="Toggle activity logging"
                />
              </SettingRow>
              <SettingRow label="Log retention" description="Future retention preference for a backend log that is not present here.">
                <FilterDropdown
                  value={String(settings.privacy.logRetentionDays)}
                  options={retentionOptions}
                  onChange={handleRetention}
                  label="Log retention"
                />
              </SettingRow>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border-color)] pt-4">
              <SecondaryButton onClick={handleClearHistory}>Clear activity history</SecondaryButton>
              <SecondaryButton onClick={handleExport}>Export personal settings</SecondaryButton>
              <SecondaryButton onClick={handleReset} loading={resetting} disabled={resetting}>
                Reset settings
              </SecondaryButton>
            </div>
          </Panel>
        );
      case "about":
        return (
          <GlassCard>
            <div className="flex items-center gap-4">
              <span className="flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-[17px] border border-[rgba(var(--inferno-red-rgb),0.2)] bg-[var(--accent-tint)]">
                <FlameLogo size={36} />
              </span>
              <div>
                <Wordmark />
                <p className="mt-2 text-[10px] text-[var(--text-tertiary)]">Frontend preview · v{PREVIEW_VERSION}</p>
              </div>
            </div>
            <div className="mt-5 space-y-1">
              {aboutRows.map((row) => (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => setAboutModal(row.key)}
                  className="flex w-full items-center justify-between gap-3 rounded-[10px] border border-[var(--border-color)] bg-[var(--hover-surface)] px-3 py-2.5 text-left transition-colors hover:bg-[var(--glass-bg)]"
                >
                  <span className="min-w-0">
                    <span className="block text-[12px] font-medium text-[var(--text-primary)]">{row.label}</span>
                    <span className="mt-0.5 block truncate text-[10px] text-[var(--text-tertiary)]">{row.detail}</span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" />
                </button>
              ))}
            </div>
            <p className="mt-4 text-[10px] leading-relaxed text-[var(--text-tertiary)]">
              This build is a frontend-only preview. No protection backend, update service, or account system is connected.
            </p>
          </GlassCard>
        );
      default:
        return null;
    }
  };

  return (
    <>
      <PageHeader title="Settings" breadcrumb="Settings" subtitle="Preferences and information" />
      <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
        <div className="mx-auto max-w-[1100px]">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[200px_1fr]">
            <GlassCard className="h-fit !p-2 lg:sticky lg:top-0">
              <div className="space-y-1">
                {sections.map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? "page" : undefined}
                      onClick={() => setSection(item.id)}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[11px] transition-colors",
                        active
                          ? "bg-[var(--accent-tint)] font-medium text-[var(--text-primary)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]",
                      )}
                    >
                      <Icon className={cn("h-3.5 w-3.5 shrink-0", active && "text-[var(--flame-orange)]")} />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </GlassCard>

            <div className="min-w-0 space-y-[var(--section-gap)]">
              <GlassCard>
                <div className="flex items-start gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[rgba(var(--status-info-rgb),0.14)] text-[var(--status-info)]">
                    <Info className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="text-[12px] font-semibold text-[var(--text-primary)]">Preferences are stored by the INFERNO Core Service</p>
                    <p className="mt-1 text-[10px] leading-relaxed text-[var(--text-secondary)]">
                      Changes are written to the Core Service database. No system setting, network configuration, or protection state is changed by this page.
                    </p>
                  </div>
                </div>
              </GlassCard>
              {renderSection()}
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={aboutModal !== null}
        onClose={() => setAboutModal(null)}
        title={activeAbout?.label ?? "About INFERNO"}
        description="Preview information"
      >
        <p className="text-[12px] leading-relaxed text-[var(--text-secondary)]">{activeAbout?.detail}</p>
      </Modal>
    </>
  );
}
