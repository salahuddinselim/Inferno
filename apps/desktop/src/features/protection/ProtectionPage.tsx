import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe2, Laptop, RefreshCw, ShieldCheck, HelpCircle, ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { CardHeader, GlassCard } from "@/components/ui/GlassCard";
import { FlameLogo } from "@/components/ui/FlameLogo";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { GhostButton, PrimaryButton, SecondaryButton } from "@/components/ui/Button";
import { ProtectionToggle } from "@/components/ui/ProtectionToggle";
import { StatusBadge, protectionMeta } from "@/components/ui/Status";
import { queryKeys, useProtection } from "@/hooks/useAppData";
import { services } from "@/services";
import { savePreview } from "@/services/mock/storage";
import { useAppStore } from "@/stores/useAppStore";
import { cn, formatDateTime, formatRelative } from "@/utils";
import type { ComponentStatus, ProtectionData, ProtectionMode, RouterInfo } from "@/types";

export default function ProtectionPage() {
  const protectionQuery = useProtection();
  const storedProtection = useAppStore((state) => state.protection);
  const setProtection = useAppStore((state) => state.setProtection);
  const addToast = useAppStore((state) => state.addToast);
  const queryClient = useQueryClient();

  const routerGuidanceQuery = useQuery({
    queryKey: ["router-guidance"],
    queryFn: services.protection.getRouterGuidance,
    enabled: protectionQuery.data?.networkConfigured === true,
    staleTime: 5 * 60 * 1000,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.protection });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
    void queryClient.invalidateQueries({ queryKey: ["router-guidance"] });
  };

  const toggleMutation = useMutation({
    mutationFn: (enabled: boolean) => services.protection.setEnabled(enabled),
    onSuccess: (data) => {
      setProtection(data);
      invalidate();
      addToast({
        title: data.state === "protected" ? "Protection enabled (preview)" : "Protection paused (preview)",
        description: "This is a simulated state. No network changes were made.",
        variant: data.state === "protected" ? "success" : "info",
      });
    },
    onError: (error) => {
      void protectionQuery.refetch();
      addToast({
        title: "Protection control unavailable",
        description: error instanceof Error ? error.message : "The Core Service rejected this operation.",
        variant: "warning",
      });
    },
  });

  const modeMutation = useMutation({
    mutationFn: (mode: ProtectionMode) => services.protection.setMode(mode),
    onSuccess: (data, mode) => {
      setProtection(data);
      invalidate();
      const needsSetup = mode === "network" && !data.networkConfigured;
      addToast({
        title: `${mode === "local" ? "Local" : "Network"} mode selected (preview)`,
        description: needsSetup
          ? "Network protection is not set up yet. Complete setup before enabling it."
          : "Mode changed in preview state only. No system settings were modified.",
        variant: needsSetup ? "warning" : "info",
      });
    },
    onError: (error) => {
      void protectionQuery.refetch();
      addToast({
        title: "Mode change unavailable",
        description: error instanceof Error ? error.message : "The Core Service rejected this operation.",
        variant: "warning",
      });
    },
  });

  const setupMutation = useMutation({
    mutationFn: async () => {
      const base = storedProtection ?? protectionQuery.data;
      if (!base) throw new Error("Protection state is unavailable");
      const next: ProtectionData = { ...base, networkConfigured: true, mode: "network", state: "inactive" };
      savePreview({ protection: next });
      return next;
    },
    onSuccess: (next) => {
      setProtection(next);
      invalidate();
      addToast({
        title: "Network setup simulated",
        description: "Setup is local preview state only. Protection stays off until you enable it above.",
        variant: "info",
      });
    },
    onError: () => {
      addToast({ title: "Could not complete setup", description: "The preview state was unavailable.", variant: "error" });
    },
  });

  if (protectionQuery.isPending) {
    return (
      <>
        <PageHeader title="Protection" breadcrumb="Protection" subtitle="Control how traffic is filtered" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5"><LoadingState /></div>
      </>
    );
  }
  if (protectionQuery.isError || !protectionQuery.data) {
    return (
      <>
        <PageHeader title="Protection" breadcrumb="Protection" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
          <ErrorState onRetry={() => void protectionQuery.refetch()} />
        </div>
      </>
    );
  }

  // The live query is the source of truth; persisted preview state is only a
  // fallback for offline demos and must never override real backend data.
  const data = protectionQuery.data ?? storedProtection;
  const meta = protectionMeta(data.state);
  const active = data.state === "protected";
  const networkActive = data.networkConfigured && data.mode === "network" && active;
  const localActive = data.mode === "local" && active;
  const healthStatus: ComponentStatus = data.health >= 90 ? "healthy" : data.health >= 60 ? "warning" : "critical";
  const dnsLabel = data.dnsStatus === "healthy" ? "DNS protection active" : data.dnsStatus === "warning" ? "DNS protection degraded" : data.dnsStatus === "critical" ? "DNS protection unavailable" : "DNS protection unknown";
  const networkRows = [
    { label: "Network name", value: data.network.networkName, mono: false },
    { label: "Network type", value: data.network.networkType, mono: false },
    { label: "Local IP", value: data.network.localIp, mono: true },
    { label: "Gateway", value: data.network.gateway, mono: true },
    { label: "DNS servers", value: data.network.dnsServers.join(", "), mono: true },
  ];

  return (
    <>
      <PageHeader
        title="Protection"
        breadcrumb="Protection"
        subtitle="Control how INFERNO filters traffic"
        actions={
          <span className="rounded-full border border-[var(--border-color)] bg-[var(--hover-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
            {data.source === "backend" ? "Backend data" : "Demo data"}
          </span>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
        <div className="mx-auto max-w-[1100px] space-y-[var(--section-gap)]">
          <GlassCard className="relative overflow-hidden !p-0">
            <div className="pointer-events-none absolute inset-y-0 left-0 w-[38%] bg-gradient-to-r from-[rgba(var(--inferno-red-rgb),0.16)] to-transparent" />
            <div className="pointer-events-none absolute -left-16 -top-24 h-64 w-64 rounded-full bg-[rgba(var(--flame-orange-rgb),0.1)] blur-3xl" />
            <div className="relative flex items-center gap-5 p-6">
              <div className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-[20px] border border-[rgba(var(--inferno-red-rgb),0.2)] bg-[var(--accent-tint)]">
                <FlameLogo size={46} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-[23px] font-semibold tracking-[-0.03em] text-[var(--text-primary)]">{meta.label}</h2>
                  <StatusBadge status={meta.status} />
                </div>
                <p className="mt-1 text-[12px] text-[var(--text-secondary)]">{meta.description}</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[var(--text-tertiary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5" /> Mode:{" "}
                    <span className="font-medium text-[var(--text-secondary)]">
                      {data.mode === "network" ? "Whole Network" : data.mode === "local" ? "Local Device" : "Not selected"}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <RefreshCw className="h-3.5 w-3.5" /> Last verified:{" "}
                    <span className="font-medium text-[var(--text-secondary)]">{formatRelative(data.lastVerified)}</span>
                  </span>
                </div>
              </div>
              <div className="flex flex-col items-center gap-2">
                <ProtectionToggle
                  checked={active}
                  size="lg"
                  loading={toggleMutation.isPending}
                  disabled={data.state === "service-unavailable"}
                  onChange={(next) => toggleMutation.mutate(next)}
                  label="Toggle global protection"
                />
                <span className="text-[10px] text-[var(--text-tertiary)]">{active ? "On" : "Off"}</span>
                <span className="text-[9px] text-[var(--text-tertiary)]">Simulated</span>
              </div>
            </div>
          </GlassCard>

          <div className="grid grid-cols-2 gap-3">
            <GlassCard>
              <CardHeader title="Local device protection" subtitle="Filters traffic on this computer only" action={<Laptop className="h-4 w-4 text-[var(--text-tertiary)]" />} />
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  status={localActive ? "healthy" : "unknown"}
                  label={localActive ? "Active on this device" : data.localAvailable ? "Available" : "Not available"}
                />
                {data.mode === "local" && <span className="text-[10px] text-[var(--text-tertiary)]">Selected mode</span>}
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Filters DNS requests from this device on every network you join, including Wi-Fi away from home. Other devices on your network are not covered.
              </p>
              <div className="mt-4">
                <SecondaryButton onClick={() => modeMutation.mutate("local")} loading={modeMutation.isPending && modeMutation.variables === "local"}>
                  {data.mode === "local" ? "Keep local mode" : "Use local mode"}
                </SecondaryButton>
              </div>
            </GlassCard>

            <GlassCard>
              <CardHeader title="Whole network protection" subtitle="Covers every device on this network" action={<Globe2 className="h-4 w-4 text-[var(--text-tertiary)]" />} />
              {!data.networkConfigured ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status="warning" label="Setup required" />
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    Configuring this network lets INFERNO filter traffic for every connected device. Set up the LAN listener, then configure your router or devices to use it as DNS.
                  </p>
                  <div className="mt-4">
                    <PrimaryButton onClick={() => setupMutation.mutate()} loading={setupMutation.isPending}>
                      Set up network protection
                    </PrimaryButton>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      status={networkActive ? "healthy" : "unknown"}
                      label={networkActive ? "Active on this network" : data.mode === "network" ? "Network mode selected" : "Configured"}
                    />
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    Once enabled, all devices on this network use INFERNO's filter, including devices that cannot run the app.
                  </p>
                  <div className="mt-4">
                    <SecondaryButton onClick={() => modeMutation.mutate("network")} loading={modeMutation.isPending && modeMutation.variables === "network"}>
                      {data.mode === "network" ? "Keep network mode" : "Use network mode"}
                    </SecondaryButton>
                  </div>
                  
                  {routerGuidanceQuery.data && (
                    <div className="mt-6 p-4 rounded-[12px] bg-[rgba(var(--flame-orange-rgb),0.08)] border border-[rgba(var(--flame-orange-rgb),0.15)]">
                      <div className="flex items-start gap-3">
                        <HelpCircle className="h-5 w-5 text-[var(--flame-orange)] shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <h4 className="text-[12px] font-semibold text-[var(--text-primary)]">Router Configuration Guide</h4>
                          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{routerGuidanceQuery.data.instructions}</p>
                          <div className="mt-3 space-y-2">
                            {routerGuidanceQuery.data.commonRouters.map((router: RouterInfo) => (
                              <details key={router.name} className="group">
                                <summary className="flex items-center gap-2 cursor-pointer text-[11px] font-medium text-[var(--text-primary)] select-none">
                                  <span>{router.name}</span>
                                  <ExternalLink className="h-3.5 w-3.5 text-[var(--text-tertiary)] group-hover:text-[var(--flame-orange)] transition-colors" />
                                </summary>
                                <ul className="mt-2 ml-6 space-y-1 list-disc text-[11px] text-[var(--text-secondary)]">
                                  {router.configSteps.map((step, i) => (
                                    <li key={i}>{step}</li>
                                  ))}
                                </ul>
                              </details>
                            ))}
                          </div>
                          <p className="mt-3 text-[10px] text-[var(--text-tertiary)]">
                            LAN listener addresses: {routerGuidanceQuery.data.lanAddresses.join(", ")}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </GlassCard>
          </div>

          <div className="grid grid-cols-[1.5fr_1fr] gap-3">
            <GlassCard>
              <CardHeader title="Current network" subtitle={data.source === "backend" ? "Backend data" : "Detected in preview"} />
              <div className="space-y-1.5">
                {networkRows.map((row) => (
                  <div key={row.label} className="flex items-start justify-between gap-4 rounded-[10px] px-1 py-1">
                    <span className="text-[11px] text-[var(--text-tertiary)]">{row.label}</span>
                    <span className={cn("text-right text-[11px] text-[var(--text-primary)]", row.mono && "text-mono")}>{row.value}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-color)] pt-3">
                <StatusBadge status={data.dnsStatus} label={dnsLabel} />
                <StatusBadge status={data.network.ipv4Status} label="IPv4" />
                <StatusBadge status={data.network.ipv6Status} label="IPv6" />
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-[var(--text-tertiary)]">
                {data.network.ipv6Status !== "healthy" && "IPv6 may bypass IPv4-only filtering. "}
                Secure DNS: {data.network.secureDns.replace("-", " ")} · VPN/proxy: {data.network.vpnOrProxy.replace("-", " ")}
              </p>
            </GlassCard>

            <GlassCard>
              <CardHeader
                title="Protection health"
                subtitle={data.source === "backend" ? "Backend health metrics" : "Preview checks only"}
                action={
                  <GhostButton onClick={() => void protectionQuery.refetch()}>
                    <RefreshCw className="h-3.5 w-3.5" /> Refresh
                  </GhostButton>
                }
              />
              <div className="flex items-end justify-between gap-3">
                <span className="text-[28px] font-semibold tracking-[-0.03em] text-[var(--text-primary)]">{data.health}%</span>
                <StatusBadge status={healthStatus} label={healthStatus === "healthy" ? "Good" : healthStatus === "warning" ? "Attention" : "Poor"} />
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--track-color)]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[var(--status-protected)] to-[var(--status-info)] transition-[width] duration-300"
                  style={{ width: `${data.health}%` }}
                />
              </div>
              <div className="mt-4 space-y-2 border-t border-[var(--border-color)] pt-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-[var(--text-tertiary)]">Last successful verification</span>
                  <span className="text-[11px] font-medium text-[var(--text-secondary)]" title={formatDateTime(data.lastVerified)}>
                    {formatRelative(data.lastVerified)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-[var(--text-tertiary)]">DNS protection</span>
                  <span className="text-[11px] font-medium capitalize text-[var(--text-secondary)]">{data.dnsStatus}</span>
                </div>
              </div>
            </GlassCard>
          </div>

          <p className="pb-2 text-center text-[10px] text-[var(--text-tertiary)]">
            {data.source === "backend"
              ? "Backend data — protection state comes from the Core Service. Network traffic is filtered when enabled."
              : "INFERNO preview — protection modes and status are simulated local state. No network traffic is filtered."}
          </p>
        </div>
      </div>
    </>
  );
}
