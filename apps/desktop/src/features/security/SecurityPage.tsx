import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Bell, Globe2, Lock, ShieldAlert, ShieldCheck, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { CardHeader, GlassCard } from "@/components/ui/GlassCard";
import { Switch } from "@/components/ui/Inputs";
import { StatusBadge } from "@/components/ui/Status";
import { queryKeys, useSecurity } from "@/hooks/useAppData";
import { services } from "@/services";
import { useAppStore } from "@/stores/useAppStore";
import { cn } from "@/utils";
import type { SecurityConfig, SecurityRecommendation } from "@/types";

type ToggleKey = "dnsBypassProtection" | "ipv6Protection" | "strictMode" | "tamperAlerts";

const toggleMeta: Array<{ key: ToggleKey; label: string; description: string; icon: LucideIcon }> = [
  {
    key: "dnsBypassProtection",
    label: "DNS bypass protection",
    description: "Preview flag for detecting attempts to route around the local filter.",
    icon: ShieldCheck,
  },
  {
    key: "ipv6Protection",
    label: "IPv6 protection",
    description: "Preview flag covering IPv6 traffic that can evade IPv4-only filtering.",
    icon: Globe2,
  },
  {
    key: "strictMode",
    label: "Strict mode",
    description: "Preview flag for failing closed when a request cannot be verified.",
    icon: Lock,
  },
  {
    key: "tamperAlerts",
    label: "Tamper alerts",
    description: "Preview flag for surfacing configuration changes in the activity log.",
    icon: Bell,
  },
];

function buildPatch(key: ToggleKey, value: boolean): Partial<SecurityConfig> {
  switch (key) {
    case "dnsBypassProtection":
      return { dnsBypassProtection: value };
    case "ipv6Protection":
      return { ipv6Protection: value };
    case "strictMode":
      return { strictMode: value };
    case "tamperAlerts":
      return { tamperAlerts: value };
  }
}

const severityMeta: Record<SecurityRecommendation["severity"], { label: string; className: string }> = {
  high: { label: "High", className: "bg-[rgba(var(--status-critical-rgb),0.12)] text-[var(--status-critical)]" },
  medium: { label: "Medium", className: "bg-[rgba(var(--status-warning-rgb),0.12)] text-[var(--status-warning)]" },
  low: { label: "Low", className: "bg-[rgba(var(--status-info-rgb),0.12)] text-[var(--status-info)]" },
};

export default function SecurityPage() {
  const securityQuery = useSecurity();
  const setSecurity = useAppStore((state) => state.setSecurity);
  const addToast = useAppStore((state) => state.addToast);
  const setPage = useAppStore((state) => state.setPage);
  const queryClient = useQueryClient();
  const [busyToggle, setBusyToggle] = useState<ToggleKey | null>(null);

  const securityMutation = useMutation({
    mutationFn: ({ key, value }: { key: ToggleKey; value: boolean }) =>
      services.security.update(buildPatch(key, value)),
    onMutate: ({ key, value }) => {
      const current = queryClient.getQueryData<SecurityConfig>(queryKeys.security);
      if (current) {
        queryClient.setQueryData<SecurityConfig>(queryKeys.security, { ...current, ...buildPatch(key, value) });
      }
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.security, data);
      setSecurity(data);
      void queryClient.invalidateQueries({ queryKey: queryKeys.security });
      setBusyToggle(null);
      const label = toggleMeta.find((item) => item.key === variables.key)?.label ?? "Setting";
      addToast({
        title: `${label} ${variables.value ? "enabled" : "disabled"}${securityQuery.data?.source === "backend" ? "" : " (preview)"}`,
        description: securityQuery.data?.source === "backend" ? "Security setting updated in Core Service." : "Only local preview state changed. No network enforcement is active.",
        variant: variables.value ? "success" : "info",
      });
    },
    onError: () => {
      setBusyToggle(null);
      void securityQuery.refetch();
      addToast({ title: "Could not update security setting", description: "The preview service did not respond.", variant: "error" });
    },
  });

  if (securityQuery.isPending) {
    return (
      <>
        <PageHeader title="Security" breadcrumb="Security" subtitle="Hardening and detection settings" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5"><LoadingState /></div>
      </>
    );
  }
  if (securityQuery.isError || !securityQuery.data) {
    return (
      <>
        <PageHeader title="Security" breadcrumb="Security" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
          <ErrorState onRetry={() => void securityQuery.refetch()} />
        </div>
      </>
    );
  }

  const data = securityQuery.data;
  const dohLabel =
    data.dohDetection === "healthy"
      ? "No encrypted DNS bypass detected"
      : data.dohDetection === "warning"
        ? "Bypass detected on one device"
        : data.dohDetection === "critical"
          ? "Encrypted DNS bypass detected"
          : "Not detected in preview";
  const vpnLabel =
    data.vpnDetection === "healthy"
      ? "No VPN or proxy detected"
      : data.vpnDetection === "warning"
        ? "Possible proxy detected"
        : data.vpnDetection === "critical"
          ? "VPN or proxy detected"
          : "Not detected in preview";

  const handleRecommendation = (recommendation: SecurityRecommendation) => {
    if (!recommendation.actionLabel) {
      addToast({
        title: "Preview only",
        description: "This recommendation is informational in this build. No network enforcement is active.",
        variant: "info",
      });
      return;
    }
    if (recommendation.actionLabel === "View device") {
      setPage("devices");
      return;
    }
    if (recommendation.actionLabel === "Review rules") {
      setPage("rules");
      return;
    }
    addToast({
      title: "Preview action",
      description: "Use the switches above to change preview state. No network enforcement is active in this build.",
      variant: "info",
    });
  };

  return (
    <>
      <PageHeader
        title="Security"
        breadcrumb="Security"
        subtitle="Hardening and detection settings"
        actions={
          <span className="rounded-full border border-[var(--border-color)] bg-[var(--hover-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
            {securityQuery.data?.source === "backend" ? "Backend data" : "Demo / preview"}
          </span>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
        <div className="mx-auto max-w-[1100px] space-y-[var(--section-gap)]">
          <GlassCard>
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[rgba(var(--status-warning-rgb),0.14)] text-[var(--status-warning)]">
                <ShieldAlert className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">
                  {securityQuery.data?.source === "backend" ? "Real-time security configuration" : "Configuration and status preview only"}
                </h2>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {securityQuery.data?.source === "backend"
                    ? "Settings and detections come from the Core Service. DoH/VPN detection runs against live network adapters. Strict mode and tamper alerts are enforced when protection is enabled."
                    : "Every setting and status card on this screen is backed by local demo state. These are interface previews only: no DNS setting, firewall rule, IPv6 configuration, or network enforcement is changed. Nothing here protects, filters, or modifies traffic on this device."}
                </p>
              </div>
            </div>
          </GlassCard>

          <GlassCard>
            <CardHeader title="Protection settings" subtitle={securityQuery.data?.source === "backend" ? "Toggle security flags — changes applied to Core Service" : "Toggle local preview flags — no system changes are made"} />
            <div className="grid grid-cols-2 gap-3">
              {toggleMeta.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.key} className="flex items-start justify-between gap-3 rounded-[12px] border border-[var(--border-color)] bg-[var(--hover-surface)] p-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={cn(
                          "flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]",
                          data[item.key]
                            ? "bg-[var(--accent-tint)] text-[var(--flame-orange)]"
                            : "bg-[var(--glass-bg)] text-[var(--text-tertiary)]",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[12px] font-semibold text-[var(--text-primary)]">{item.label}</p>
                        <p className="mt-0.5 text-[10px] leading-snug text-[var(--text-secondary)]">{item.description}</p>
                      </div>
                    </div>
                    <Switch
                      checked={data[item.key]}
                      onChange={(next) => {
                        setBusyToggle(item.key);
                        securityMutation.mutate({ key: item.key, value: next });
                      }}
                      disabled={busyToggle !== null}
                      label={`Toggle ${item.label}`}
                    />
                  </div>
                );
              })}
            </div>
          </GlassCard>

          <div className="grid grid-cols-2 gap-3">
            <GlassCard>
              <CardHeader
                title="Secure DNS (DoH)"
                subtitle={securityQuery.data?.source === "backend" ? "Real-time DoH detection from network adapters" : "Simulated detection status"}
                action={<ShieldCheck className="h-4 w-4 text-[var(--text-tertiary)]" />}
              />
              <StatusBadge status={data.dohDetection} label={dohLabel} />
              <p className="mt-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {securityQuery.data?.source === "backend"
                  ? "Detection runs against browser policies and network adapter DNS configuration."
                  : "This badge reflects preview state only. No encrypted DNS traffic was inspected on your network."}
              </p>
            </GlassCard>

            <GlassCard>
              <CardHeader
                title="VPN / proxy"
                subtitle={securityQuery.data?.source === "backend" ? "Real-time VPN adapter detection" : "Simulated detection status"}
                action={<Globe2 className="h-4 w-4 text-[var(--text-tertiary)]" />}
              />
              <StatusBadge status={data.vpnDetection} label={vpnLabel} />
              <p className="mt-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {securityQuery.data?.source === "backend"
                  ? "Detection runs against network adapter names and known VPN signatures."
                  : "This badge reflects preview state only. No VPN or proxy detection ran against your connections."}
              </p>
            </GlassCard>
          </div>

          <GlassCard>
            <CardHeader title="Security recommendations" subtitle={securityQuery.data?.source === "backend" ? "Real-time guidance from Core Service detections" : "Preview guidance — actions navigate or explain"} />
            {data.recommendations.length === 0 ? (
              <p className="text-[11px] text-[var(--text-secondary)]">No recommendations in this preview.</p>
            ) : (
              <div className="space-y-2">
                {data.recommendations.map((recommendation) => (
                  <div
                    key={recommendation.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--border-color)] bg-[var(--hover-surface)] p-3"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={cn(
                          "mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.06em]",
                          severityMeta[recommendation.severity].className,
                        )}
                      >
                        {severityMeta[recommendation.severity].label}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[12px] font-medium text-[var(--text-primary)]">{recommendation.title}</p>
                        <p className="mt-0.5 text-[10px] leading-snug text-[var(--text-secondary)]">{recommendation.description}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRecommendation(recommendation)}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-color)] bg-[var(--glass-bg)] px-3 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
                    >
                      {recommendation.actionLabel ?? "Preview details"}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          <p className="pb-2 text-center text-[10px] text-[var(--text-tertiary)]">
            {securityQuery.data?.source === "backend"
              ? "Backend data — DoH/VPN detection, strict mode, tamper alerts from Core Service. Network enforcement active when protection is enabled."
              : "INFERNO preview — security settings are simulated local state. No network enforcement is active."}
          </p>
        </div>
      </div>
    </>
  );
}
