import { Activity, Clipboard, Database, Download, Globe2, Info, Network, RefreshCw, Server } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { SecondaryButton } from "@/components/ui/Button";
import { DataTable, type DataColumn } from "@/components/ui/DataTable";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { CardHeader, GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/Status";
import { useDiagnostics } from "@/hooks/useAppData";
import { services } from "@/services";
import { useAppStore } from "@/stores/useAppStore";
import { cn, copyText, downloadText, formatDateTime, formatRelative } from "@/utils";
import type { NetworkInterface, SystemEvent } from "@/types";

const interfaceColumns: DataColumn<NetworkInterface>[] = [
  {
    key: "name",
    header: "Interface",
    width: "26%",
    render: (row) => <span className="text-[11px] font-medium text-[var(--text-primary)]">{row.name}</span>,
  },
  {
    key: "type",
    header: "Type",
    width: "16%",
    render: (row) => <span className="text-[11px] text-[var(--text-secondary)]">{row.type}</span>,
  },
  {
    key: "status",
    header: "Status",
    width: "14%",
    render: (row) => (
      <span
        className={cn(
          "rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.06em]",
          row.status === "active"
            ? "bg-[rgba(var(--status-protected-rgb),0.12)] text-[var(--status-protected)]"
            : "bg-[var(--hover-surface)] text-[var(--text-tertiary)]",
        )}
      >
        {row.status}
      </span>
    ),
  },
  {
    key: "ipv4",
    header: "IPv4",
    width: "22%",
    render: (row) => <span className="text-mono text-[11px] text-[var(--text-secondary)]">{row.ipv4}</span>,
  },
  {
    key: "ipv6",
    header: "IPv6",
    render: (row) => <span className="text-mono text-[11px] text-[var(--text-secondary)]">{row.ipv6 ?? "Not assigned"}</span>,
  },
];

const eventLevelStyles: Record<SystemEvent["level"], string> = {
  info: "bg-[rgba(var(--status-info-rgb),0.12)] text-[var(--status-info)]",
  warning: "bg-[rgba(var(--status-warning-rgb),0.14)] text-[var(--status-warning)]",
  error: "bg-[rgba(var(--status-critical-rgb),0.12)] text-[var(--status-critical)]",
};

export default function DiagnosticsPage() {
  const diagnostics = useDiagnostics();
  const addToast = useAppStore((state) => state.addToast);

  if (diagnostics.isPending) {
    return (
      <>
        <PageHeader title="Diagnostics" breadcrumb="Diagnostics" subtitle="Application and network state" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5"><LoadingState label="Collecting preview diagnostics…" /></div>
      </>
    );
  }
  if (diagnostics.isError || !diagnostics.data) {
    return (
      <>
        <PageHeader title="Diagnostics" breadcrumb="Diagnostics" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
          <ErrorState title="Could not load diagnostics" onRetry={() => void diagnostics.refetch()} />
        </div>
      </>
    );
  }

  const data = diagnostics.data;

  const handleCopy = async () => {
    const copied = await copyText(services.diagnostics.formatReport(data));
    addToast({
      title: copied ? "Diagnostics copied (preview)" : "Could not copy diagnostics",
      description: copied ? "The redacted preview report is on your clipboard." : "Clipboard access was unavailable.",
      variant: copied ? "success" : "error",
    });
  };

  const handleExport = () => {
    downloadText("inferno-diagnostics-preview.txt", services.diagnostics.formatReport(data));
    addToast({
      title: "Report exported (preview)",
      description: "A redacted text report was downloaded. No credentials or secrets are included.",
      variant: "success",
    });
  };

  return (
    <>
      <PageHeader
        title="Diagnostics"
        breadcrumb="Diagnostics"
        subtitle="Application and network state"
        actions={
          <span className="rounded-full border border-[var(--border-color)] bg-[var(--hover-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
            Backend data
          </span>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
        <div className="mx-auto max-w-[1100px] space-y-[var(--section-gap)]">
          <GlassCard>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[rgba(var(--status-info-rgb),0.14)] text-[var(--status-info)]">
                  <Info className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">
                    {data.source === "backend" ? "Core Service diagnostics" : "Preview diagnostics — no backend connected"}
                  </h2>
                  <p className="mt-1.5 max-w-xl text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {data.source === "backend"
                      ? "Values are reported by the Core Service. DNS filtering is not implemented yet, so resolver status is unknown. Copy and export produce a redacted report with no secrets."
                      : "All values below are simulated. No live network interface, DNS resolver, or database was inspected, and no credential, token, or secret is collected."}
                  </p>
                </div>
              </div>
              <p className="text-mono text-[10px] text-[var(--text-tertiary)]">
                Captured {formatRelative(data.capturedAt)} · {formatDateTime(data.capturedAt)}
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <SecondaryButton
                onClick={() => void diagnostics.refetch()}
                loading={diagnostics.isFetching && !diagnostics.isPending}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Refresh status
              </SecondaryButton>
              <SecondaryButton onClick={() => void handleCopy()}>
                <Clipboard className="h-3.5 w-3.5" /> Copy diagnostics
              </SecondaryButton>
              <SecondaryButton onClick={handleExport}>
                <Download className="h-3.5 w-3.5" /> Export diagnostic report
              </SecondaryButton>
            </div>
          </GlassCard>

          <div className="grid grid-cols-4 gap-3">
            <GlassCard className="p-4">
              <div className="mb-3 flex items-center gap-2 text-[var(--text-tertiary)]">
                <Activity className="h-3.5 w-3.5" />
                <p className="text-[10px] font-semibold uppercase tracking-[0.06em]">Application</p>
              </div>
              <StatusBadge status={data.applicationHealth} />
              <p className="mt-2 text-[10px] text-[var(--text-tertiary)]">{data.source === "backend" ? "Core Service health snapshot" : "Simulated health check"}</p>
            </GlassCard>
            <GlassCard className="p-4">
              <div className="mb-3 flex items-center gap-2 text-[var(--text-tertiary)]">
                <Server className="h-3.5 w-3.5" />
                <p className="text-[10px] font-semibold uppercase tracking-[0.06em]">Backend</p>
              </div>
              <StatusBadge status={data.backend.state} label={data.source === "backend" ? "IPC connected" : "Preview · not connected"} />
              <p className="mt-2 truncate text-mono text-[10px] text-[var(--text-tertiary)]" title={data.backend.transport}>
                {data.backend.transport}
              </p>
            </GlassCard>
            <GlassCard className="p-4">
              <div className="mb-3 flex items-center gap-2 text-[var(--text-tertiary)]">
                <Globe2 className="h-3.5 w-3.5" />
                <p className="text-[10px] font-semibold uppercase tracking-[0.06em]">DNS service</p>
              </div>
              <StatusBadge status={data.dnsService} />
              <p className="mt-2 text-[10px] text-[var(--text-tertiary)]">No resolver was queried</p>
            </GlassCard>
            <GlassCard className="p-4">
              <div className="mb-3 flex items-center gap-2 text-[var(--text-tertiary)]">
                <Database className="h-3.5 w-3.5" />
                <p className="text-[10px] font-semibold uppercase tracking-[0.06em]">Database</p>
              </div>
              <StatusBadge status={data.database} />
              <p className="mt-2 text-[10px] text-[var(--text-tertiary)]">{data.source === "backend" ? "SQLite connection verified" : "Local preview state only"}</p>
            </GlassCard>
          </div>

          <div className="grid grid-cols-[1fr_1.3fr] gap-3">
            <GlassCard>
              <CardHeader
                title="Active network"
                subtitle="Example values — not read from this device"
                action={<Network className="h-4 w-4 text-[var(--text-tertiary)]" />}
              />
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border-color)] bg-[var(--hover-surface)] p-3">
                  <span className="text-[11px] text-[var(--text-secondary)]">Network</span>
                  <span className="text-right text-mono text-[11px] text-[var(--text-primary)]">{data.activeNetwork}</span>
                </div>
                <div className="flex items-center justify-between gap-3 px-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">IPv4 address</span>
                  <span className="text-mono text-[11px] text-[var(--text-primary)]">{data.ipv4}</span>
                </div>
                <div className="flex items-center justify-between gap-3 px-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">IPv6 address</span>
                  <span className="text-mono text-[11px] text-[var(--text-primary)]">{data.ipv6 ?? "Not assigned"}</span>
                </div>
              </div>
            </GlassCard>

            <GlassCard>
              <CardHeader
                title="Connection state"
                subtitle={data.source === "backend" ? "How this data is obtained" : "How this preview obtains information"}
              />
              <div className="space-y-2.5">
                <div
                  className="flex items-start gap-3 rounded-[12px] border p-3"
                  style={
                    data.source === "backend"
                      ? { borderColor: "rgba(var(--status-protected-rgb),0.25)", background: "rgba(var(--status-protected-rgb),0.07)" }
                      : { borderColor: "rgba(var(--status-warning-rgb),0.2)", background: "rgba(var(--status-warning-rgb),0.07)" }
                  }
                >
                  <span
                    className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white"
                    style={{ background: data.source === "backend" ? "var(--status-protected)" : "var(--status-warning)" }}
                  >
                    <Info className="h-3 w-3" />
                  </span>
                  <div>
                    <p className="text-[12px] font-semibold text-[var(--text-primary)]">
                      {data.source === "backend" ? "Core Service connected" : "No backend connection"}
                    </p>
                    <p className="mt-1 text-[10px] leading-relaxed text-[var(--text-secondary)]">
                      {data.source === "backend"
                        ? "Data is read from the Core Service over the authenticated named pipe. DNS filtering and Windows network configuration are not implemented yet."
                        : "The desktop preview has no service attached. The planned transport shown above is informational only."}
                    </p>
                  </div>
                </div>
                <p className="px-1 text-[10px] leading-relaxed text-[var(--text-tertiary)]">
                  Copy and export produce a redacted text report. No configuration secrets or credentials are included.
                </p>
              </div>
            </GlassCard>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">Network interfaces</h3>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  {data.source === "backend" ? "Adapters reported by the Core Service (read-only)" : "Simulated adapter records"}
                </p>
              </div>
              <span className="text-mono text-[10px] text-[var(--text-tertiary)]">{data.interfaces.length} adapters</span>
            </div>
            <DataTable columns={interfaceColumns} data={data.interfaces} rowKey={(row) => row.name} compact />
          </div>

          <GlassCard>
            <CardHeader title="Recent system events" subtitle={data.source === "backend" ? "Events are not collected yet" : "Illustrative entries from the preview dataset"} />
            <div className="space-y-1">
              {data.events.map((event) => (
                <div key={event.id} className="flex items-center gap-3 rounded-[10px] px-2 py-2 transition-colors hover:bg-[var(--hover-surface)]">
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.06em]", eventLevelStyles[event.level])}>
                    {event.level}
                  </span>
                  <p className="min-w-0 flex-1 text-[11px] text-[var(--text-secondary)]">{event.message}</p>
                  <span title={formatDateTime(event.time)} className="w-[76px] shrink-0 text-right text-mono text-[10px] text-[var(--text-tertiary)]">
                    {formatRelative(event.time)}
                  </span>
                </div>
              ))}
            </div>
          </GlassCard>

          <p className="pb-2 text-center text-[10px] text-[var(--text-tertiary)]">
            {data.source === "backend"
              ? "INFERNO Core Service — real adapter and database state. DNS filtering is not implemented yet."
              : "INFERNO preview — diagnostics are simulated local data. No network protection is active."}
          </p>
        </div>
      </div>
    </>
  );
}
