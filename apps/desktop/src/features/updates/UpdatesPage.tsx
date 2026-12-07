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

  const checkMutation = useMutation({
    mutationFn: () => services.updates.checkForUpdates(),
    onSuccess: (data) => {
      setUpdates(data);
      void queryClient.invalidateQueries({ queryKey: queryKeys.updates });
      addToast({
        title: "Update check complete (preview)",
        description: "Simulated preview response. Nothing was downloaded, installed, or contacted.",
        variant: "info",
      });
    },
    onError: () => {
      void updates.refetch();
      addToast({ title: "Could not check for updates", description: "The preview service did not respond.", variant: "error" });
    },
  });

  const blocklistMutation = useMutation({
    mutationFn: () => services.updates.updateBlocklist(),
    onSuccess: (data) => {
      setUpdates(data);
      void queryClient.invalidateQueries({ queryKey: queryKeys.updates });
      addToast({
        title: "Blocklist refresh complete (preview)",
        description: "Simulated preview response. No blocklist was downloaded and no network state changed.",
        variant: "info",
      });
    },
    onError: () => {
      void updates.refetch();
      addToast({ title: "Could not refresh the blocklist", description: "The preview service did not respond.", variant: "error" });
    },
  });

  if (updates.isPending) {
    return (
      <>
        <PageHeader title="Updates" breadcrumb="Updates" subtitle="Versions and definitions" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5"><LoadingState label="Loading preview update state…" /></div>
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
  const busy = checkMutation.isPending || blocklistMutation.isPending;

  return (
    <>
      <PageHeader
        title="Updates"
        breadcrumb="Updates"
        subtitle="Versions and definitions"
        actions={
          <span className="rounded-full border border-[var(--border-color)] bg-[var(--hover-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
            Demo / preview
          </span>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
        <div className="mx-auto max-w-[1100px] space-y-[var(--section-gap)]">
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

          <GlassCard>
            <CardHeader
              title="Application and definitions"
              subtitle="Preview state — no updates are applied"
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
                <p className="mt-1 text-[10px] text-[var(--text-tertiary)]">Frontend preview build</p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border-color)] bg-[var(--hover-surface)] p-3">
                <div>
                  <p className="text-[12px] font-medium text-[var(--text-primary)]">Application update</p>
                  <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">Simulated availability check</p>
                </div>
                <StatusBadge status={appStatus[data.appUpdate]} label={appLabels[data.appUpdate]} />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border-color)] bg-[var(--hover-surface)] p-3">
                <div>
                  <p className="text-[12px] font-medium text-[var(--text-primary)]">Blocklist update</p>
                  <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">Simulated definition refresh</p>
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
                subtitle="Most recent simulated refresh"
                action={<Clock className="h-4 w-4 text-[var(--text-tertiary)]" />}
              />
              <p className="text-mono text-[15px] text-[var(--text-primary)]">{formatRelative(data.lastUpdate)}</p>
              <p className="mt-1 text-[10px] text-[var(--text-tertiary)]">{formatDateTime(data.lastUpdate)}</p>
            </GlassCard>
            <GlassCard>
              <CardHeader
                title="Next scheduled update"
                subtitle="Preview schedule only — no timer is running"
                action={<Clock className="h-4 w-4 text-[var(--text-tertiary)]" />}
              />
              <p className="text-mono text-[15px] text-[var(--text-primary)]">{formatDateTime(data.nextScheduledUpdate)}</p>
              <p className="mt-1 text-[10px] text-[var(--text-tertiary)]">Automatic updates are not active in this preview.</p>
            </GlassCard>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">Update history</h3>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">Simulated records — no real update was installed</p>
              </div>
              <span className="text-mono text-[10px] text-[var(--text-tertiary)]">{data.history.length} entries</span>
            </div>
            <DataTable columns={historyColumns} data={data.history} rowKey={(row) => row.id} compact />
          </div>

          <p className="pb-2 text-center text-[10px] text-[var(--text-tertiary)]">
            INFERNO preview — update states and history are simulated local data. No network protection is active.
          </p>
        </div>
      </div>
    </>
  );
}
