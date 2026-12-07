import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Activity as ActivityIcon, Ban, Globe2, Laptop, Shield, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { ActivityChart } from "@/components/charts/ActivityChart";
import { PageHeader } from "@/components/layout/PageHeader";
import { ProtectionToggle } from "@/components/ui/ProtectionToggle";
import { CardHeader, GlassCard } from "@/components/ui/GlassCard";
import { FlameLogo } from "@/components/ui/FlameLogo";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { StatusBadge, protectionMeta } from "@/components/ui/Status";
import { StatCard } from "@/components/ui/StatCard";
import { queryKeys, useDashboard, useProtection } from "@/hooks/useAppData";
import { services } from "@/services";
import { useAppStore } from "@/stores/useAppStore";
import { formatRelative, formatNumber } from "@/utils";
import type { ActivityRange, ProtectionState } from "@/types";

export default function DashboardPage() {
  const dashboard = useDashboard();
  const protectionQuery = useProtection();
  const setProtection = useAppStore((state) => state.setProtection);
  const addToast = useAppStore((state) => state.addToast);
  const setPage = useAppStore((state) => state.setPage);
  const queryClient = useQueryClient();
  const [range, setRange] = useState<ActivityRange>("24h");

  const toggleMutation = useMutation({
    mutationFn: (enabled: boolean) => services.protection.setEnabled(enabled),

    onSuccess: (data) => {
      setProtection(data);
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
      void queryClient.invalidateQueries({ queryKey: queryKeys.protection });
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

  if (dashboard.isPending || protectionQuery.isPending) {
    return (
      <>
        <PageHeader title="Dashboard" breadcrumb="Dashboard" subtitle="Your network at a glance" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5"><LoadingState /></div>
      </>
    );
  }
  if (dashboard.isError || !dashboard.data) {
    return (
      <>
        <PageHeader title="Dashboard" breadcrumb="Dashboard" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
          <ErrorState onRetry={() => void dashboard.refetch()} />
        </div>
      </>
    );
  }

  const data = dashboard.data;
  const state: ProtectionState = protectionQuery.data?.state ?? data.protectionState;
  const meta = protectionMeta(state);
  const active = state === "protected";

  return (
    <>
      <PageHeader
        title="Dashboard"
        breadcrumb="Dashboard"
        subtitle="Your network at a glance"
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
                  <span className="inline-flex items-center gap-1.5"><Shield className="h-3.5 w-3.5" /> Mode: <span className="font-medium text-[var(--text-secondary)]">Whole Network (simulated)</span></span>
                  <span className="inline-flex items-center gap-1.5"><ActivityIcon className="h-3.5 w-3.5" /> Last health check: <span className="font-medium text-[var(--text-secondary)]">{formatRelative(data.lastHealthCheck)}</span></span>
                </div>
              </div>
              <div className="flex flex-col items-center gap-2">
                <ProtectionToggle
                  checked={active}
                  size="lg"
                  loading={toggleMutation.isPending}
                  disabled={state === "service-unavailable"}
                  onChange={(next) => toggleMutation.mutate(next)}
                  label="Toggle network protection"
                />
                <span className="text-[10px] text-[var(--text-tertiary)]">{active ? "On" : "Off"}</span>
              </div>
            </div>
          </GlassCard>

          <div className="grid grid-cols-4 gap-3">
            <StatCard label="Total DNS requests" value={formatNumber(data.stats.totalDnsRequests)} icon={ActivityIcon} accent="blue" hint={data.source === "backend" ? "Backend · last 24 hours" : "Demo · last 24 hours"} />
            <StatCard label="Blocked requests" value={formatNumber(data.stats.blockedRequests)} icon={Ban} accent="orange" hint={data.source === "backend" ? "Backend · all categories" : "Demo · all categories"} />
            <StatCard label="Threats blocked" value={formatNumber(data.stats.threatsBlocked)} icon={ShieldCheck} accent="red" hint={data.source === "backend" ? "Backend · malware & phishing" : "Demo · malware & phishing"} />
            <StatCard label="Connected devices" value={formatNumber(data.stats.connectedDevices)} icon={Laptop} accent="green" hint={data.source === "backend" ? "Backend · online devices" : "Demo · 6 online"} />
          </div>

          <GlassCard>
            <CardHeader title="Network Activity" subtitle={data.source === "backend" ? "No DNS engine connected — no requests recorded yet" : "Simulated DNS request volume"} />
            <ActivityChart data={data.activity[range]} range={range} onRangeChange={setRange} />
          </GlassCard>

          <div className="grid grid-cols-[1.6fr_1fr] gap-3">
            <GlassCard>
              <CardHeader
                title="Recent Blocked Activity"
                subtitle="Demo events — domains are simplified for preview"
                action={
                  <button type="button" onClick={() => setPage("activity")} className="text-[11px] font-medium text-[var(--flame-orange)] hover:underline">
                    View all
                  </button>
                }
              />
              <div className="space-y-1">
                {data.recentBlocked.map((event) => (
                  <div key={event.id} className="flex items-center gap-3 rounded-[10px] px-2 py-2 transition-colors hover:bg-[var(--hover-surface)]">
                    <span className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[rgba(var(--status-critical-rgb),0.11)] text-[var(--status-critical)]">
                      <Ban className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-mono text-[11px] text-[var(--text-primary)]">{event.domain}</p>
                      <p className="text-[10px] text-[var(--text-tertiary)]">{event.device}</p>
                    </div>
                    <span className="rounded-full bg-[rgba(var(--amber-rgb),0.13)] px-2 py-0.5 text-[9px] font-semibold text-[var(--amber)]">{event.category}</span>
                    <span className="w-[70px] text-right text-[10px] text-[var(--text-tertiary)]">{event.time}</span>
                  </div>
                ))}
              </div>
            </GlassCard>

            <GlassCard>
              <CardHeader title="System Health" subtitle="Preview checks only" action={<Globe2 className="h-4 w-4 text-[var(--text-tertiary)]" />} />
              <div className="flex items-center gap-3 rounded-[12px] border border-[rgba(var(--status-protected-rgb),0.2)] bg-[rgba(var(--status-protected-rgb),0.07)] p-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--status-protected)] text-white">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-[12px] font-semibold text-[var(--text-primary)]">Preview checks complete</p>
                  <p className="text-[10px] text-[var(--text-secondary)]">No real services were contacted.</p>
                </div>
              </div>
              <div className="mt-3 space-y-2">
                {data.systemHealth.map((check) => (
                  <div key={check.id} className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-medium text-[var(--text-primary)]">{check.label}</p>
                      <p className="text-[10px] text-[var(--text-tertiary)]">{check.detail}</p>
                    </div>
                    <StatusBadge status={check.status} />
                  </div>
                ))}
              </div>
            </GlassCard>
          </div>

          <p className="pb-2 text-center text-[10px] text-[var(--text-tertiary)]">
            INFERNO preview — all statistics and activity are simulated local data. No network protection is active.
          </p>
        </div>
      </div>
    </>
  );
}
