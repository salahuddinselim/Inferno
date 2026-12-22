import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, Download, Info, RefreshCw, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Button";
import { DataTable, type DataColumn } from "@/components/ui/DataTable";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { FlameLogo } from "@/components/ui/FlameLogo";
import { CardHeader, GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/Status";
import { queryKeys, useUpdates } from "@/hooks/useAppData";
import { services } from "@/services";
import { useAppStore } from "@/stores/useAppStore";
import { cn, formatDateTime, formatRelative } from "@/utils";
import type { ComponentStatus, UpdateRecord, UpdateState } from "@/types";

const appStatus: Record<UpdateState["appUpdate"], ComponentStatus> = {
  "up-to-date": "healthy",
  available: "warning",
  checking: "unknown",
  error: "critical",
  "not-configured": "unknown",
};

const blocklistStatus: Record<UpdateState["blocklistUpdate"], ComponentStatus> = {
  "up-to-date": "healthy",
  available: "warning",
  updating: "unknown",
  error: "critical",
};

const appLabels: Record<UpdateState["appUpdate"], string> = {
  "up-to-date": "Up to date",
  available: "Update available",
  checking: "Checking…",
  error: "Check failed",
  "not-configured": "No update channel",
};

const blocklistLabels: Record<UpdateState["blocklistUpdate"], string> = {
  "up-to-date": "Up to date",
  available: "Update available",
  updating: "Updating…",
  error: "Update failed",
};

const historyColumns: DataColumn<UpdateRecord>[] = [
  {
    key: "component",
    header: "Component",
    width: "18%",
    render: (row) => <span className="text-[11px] font-medium text-[var(--text-primary)]">{row.component}</span>,
  },
  {
    key: "version",
    header: "Version",
    width: "20%",
    render: (row) => <span className="text-mono text-[11px] text-[var(--text-secondary)]">{row.version}</span>,
  },
  {
    key: "date",
    header: "Date",
    width: "18%",
    render: (row) => <span className="text-[11px] text-[var(--text-secondary)]">{formatDateTime(row.date)}</span>,
  },
  {
    key: "result",
    header: "Result",
    width: "12%",
    render: (row) => (
      <span
        className={cn(
          "rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.06em]",
          row.result === "success"
            ? "bg-[rgba(var(--status-protected-rgb),0.12)] text-[var(--status-protected)]"
            : "bg-[rgba(var(--status-critical-rgb),0.12)] text-[var(--status-critical)]",
        )}
      >
        {row.result}
      </span>
    ),
  },
  {
    key: "detail",
    header: "Detail",
    render: (row) => (
      <span title={row.detail} className="block max-w-[420px] truncate text-[11px] text-[var(--text-tertiary)]">
        {row.detail}
      </span>
    ),
  },
];

export default function UpdatesPage() {
  const updates = useUpdates();
  const setUpdates = useAppStore((state) => state.setUpdates);
  const addToast = useAppStore((state) => state.addToast);
  const queryClient = useQueryClient();

  const isConfigured = updates.data?.appUpdate !== "not-configured";

  const checkMutation = useMutation({
    mutationFn: () => services.updates.checkForUpdates(),
    onSuccess: (data) => {
      setUpdates(data);
      void queryClient.invalidateQueries({ queryKey: queryKeys.updates });
      const isReal = data.appUpdate !== "not-configured";
      addToast({
        title: isReal ? "Update check complete" : "Update check complete (preview)",
        description: isReal
          ? data.appUpdate === "available"
            ? "A new version is available. Click Install to update."
            : "You are on the latest version."
          : "Simulated preview response. Nothing was downloaded, installed, or contacted.",
        variant: "info",
      });
    },
    onError: (error) => {
      void updates.refetch();
      addToast({ title: "Could not check for updates", description: error instanceof Error ? error.message : "The update service did not respond.", variant: "error" });
    },
  });

  const installMutation = useMutation({
    mutationFn: () => services.updates.installUpdate(),
    onSuccess: () => {
      addToast({ title: "Update installed", description: "The application will restart to apply the update.", variant: "success" });
    },
    onError: (error) => {
      addToast({ title: "Install failed", description: error instanceof Error ? error.message : "Could not install the update.", variant: "error" });
    },
  });

  const blocklistMutation = useMutation({
    mutationFn: () => services.updates.updateBlocklist(),
    onSuccess: (data) => {
      setUpdates(data);
      void queryClient.invalidateQueries({ queryKey: queryKeys.updates });
      const isReal = data.appUpdate !== "not-configured";
      addToast({
        title: isReal ? "Blocklist updated" : "Blocklist refresh complete (preview)",
        description: isReal
          ? "New blocklist definitions have been downloaded and applied."
          : "Simulated preview response. No blocklist was downloaded and no network state changed.",
        variant: "info",
      });
    },
    onError: (error) => {
      void updates.refetch();
      addToast({ title: "Could not refresh the blocklist", description: error instanceof Error ? error.message : "The preview service did not respond.", variant: "error" });
    },
  });

  if (updates.isPending) {
    return (
      <>
        <PageHeader title="Updates" breadcrumb="Updates" subtitle="Versions and definitions" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5"><LoadingState label={isConfigured ? "Loading update state…" : "Loading preview update state…"} /></div>
      </>
    );
  }
  if (updates.isError || !updates.data) {
    return (
      <>
        <PageHeader title="Updates" breadcrumb="Updates" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
          <ErrorState title="Could not load updates" onRetry={() => void updates.refetch()} />
        </div>
      </>
    );
  }

  const data = updates.data;
  const busy = checkMutation.isPending || blocklistMutation.isPending || installMutation.isPending;
  const hasUpdate = data.appUpdate === "available" && isConfigured;

  return (
    <>
      <PageHeader
        title="Updates"
        breadcrumb="Updates"
        subtitle="Versions and definitions"
        actions={
          <span className="rounded-full border border-[var(--border-color)] bg-[var(--hover-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
            {isConfigured ? "Auto-update enabled" : "Demo / preview"}
          </span>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
        <div className="mx-auto max-w-[1100px] space-y-[var(--section-gap)]">
          {!isConfigured && (
            <GlassCard>
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[rgba(var(--status-info-rgb),0.14)] text-[var(--status-info)]">
                  <Info className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">Update controls are simulated</h2>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    These buttons demonstrate interface states only. No update server is contacted, no files are downloaded,
                    and no application or blocklist is changed on this device.
                  </p>
                </div>
              </div>
            </GlassCard>
          )}

          <GlassCard>
            <CardHeader
              title="Application and definitions"
              subtitle={isConfigured ? "Signed auto-updates via GitHub Releases" : "Preview state — no updates are applied"}
              action={<ShieldCheck className="h-4 w-4 text-[var(--text-tertiary)]" />}
            />
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-[17px] border border-[rgba(var(--inferno-red-rgb),0.2)] bg-[var(--accent-tint)]">
                <FlameLogo size={38} />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-[0.08em] text-[var(--text-tertiary)]">Current version</p>
                <p className="mt-0.5 text-mono text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                  {data.currentVersion}
                </p>
                <p className="mt-1 text-[10px] text-[var(--text-tertiary)]">
                  {isConfigured ? "Signed release build" : "Frontend preview build"}
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border-color)] bg-[var(--hover-surface)] p-3">
                <div>
                  <p className="text-[12px] font-medium text-[var(--text-primary)]">Application update</p>
                  <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">
                    {isConfigured ? "Checks GitHub Releases for signed updates" : "Simulated availability check"}
                  </p>
                </div>
                <StatusBadge status={appStatus[data.appUpdate]} label={appLabels[data.appUpdate]} />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border-color)] bg-[var(--hover-surface)] p-3">
                <div>
                  <p className="text-[12px] font-medium text-[var(--text-primary)]">Blocklist update</p>
                  <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">
                    {isConfigured ? "Downloads verified blocklist definitions" : "Simulated definition refresh"}
                  </p>
                </div>
                <StatusBadge status={blocklistStatus[data.blocklistUpdate]} label={blocklistLabels[data.blocklistUpdate]} />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <PrimaryButton
                onClick={() => checkMutation.mutate()}
                loading={checkMutation.isPending}
                disabled={busy}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Check for updates
              </PrimaryButton>
              {hasUpdate && (
                <PrimaryButton
                  onClick={() => installMutation.mutate()}
                  loading={installMutation.isPending}
                  disabled={busy}
                >
                  <Download className="h-3.5 w-3.5" /> Install update
                </PrimaryButton>
              )}
              <SecondaryButton
                onClick={() => blocklistMutation.mutate()}
                loading={blocklistMutation.isPending}
                disabled={busy}
              >
                <Download className="h-3.5 w-3.5" /> Update blocklist
              </SecondaryButton>
            </div>
          </GlassCard>

          <div className="grid grid-cols-2 gap-3">
            <GlassCard>
              <CardHeader
                title="Last update"
                subtitle={isConfigured ? "Most recent successful update" : "Most recent simulated refresh"}
                action={<Clock className="h-4 w-4 text-[var(--text-tertiary)]" />}
              />
              <p className="text-mono text-[15px] text-[var(--text-primary)]">{formatRelative(data.lastUpdate)}</p>
              <p className="mt-1 text-[10px] text-[var(--text-tertiary)]">{formatDateTime(data.lastUpdate)}</p>
            </GlassCard>
            <GlassCard>
              <CardHeader
                title="Next scheduled update"
                subtitle={isConfigured ? "Automatic checks every 6 hours" : "Preview schedule only — no timer is running"}
                action={<Clock className="h-4 w-4 text-[var(--text-tertiary)]" />}
              />
              <p className="text-mono text-[15px] text-[var(--text-primary)]">{formatDateTime(data.nextScheduledUpdate)}</p>
              <p className="mt-1 text-[10px] text-[var(--text-tertiary)]">
                {isConfigured ? "Background checks run automatically" : "Automatic updates are not active in this preview."}
              </p>
            </GlassCard>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">Update history</h3>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  {isConfigured ? "Signed application and blocklist updates" : "Simulated records — no real update was installed"}
                </p>
              </div>
              <span className="text-mono text-[10px] text-[var(--text-tertiary)]">{data.history.length} entries</span>
            </div>
            <DataTable columns={historyColumns} data={data.history} rowKey={(row) => row.id} compact />
          </div>

          <p className="pb-2 text-center text-[10px] text-[var(--text-tertiary)]">
            {isConfigured
              ? "Auto-updates enabled — checks GitHub Releases for signed updates every 6 hours"
              : "INFERNO preview — update states and history are simulated local data. No network protection is active."}
          </p>
        </div>
      </div>
    </>
  );
}
