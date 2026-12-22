import { AnimatePresence, motion } from "framer-motion";
import { Laptop, RefreshCw, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { IconButton, SecondaryButton } from "@/components/ui/Button";
import { DataTable, type DataColumn } from "@/components/ui/DataTable";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { CardHeader } from "@/components/ui/GlassCard";
import { FilterDropdown, SearchInput, type DropdownOption } from "@/components/ui/Inputs";
import { StatusBadge } from "@/components/ui/Status";
import { useDevices } from "@/hooks/useAppData";
import { formatNumber } from "@/utils";
import type { ComponentStatus, Device } from "@/types";

const statusMeta: Record<Device["status"], { status: ComponentStatus; label: string }> = {
  online: { status: "healthy", label: "Online" },
  away: { status: "warning", label: "Away" },
  offline: { status: "unknown", label: "Offline" },
};

const statusOptions: DropdownOption[] = [
  { value: "all", label: "All statuses" },
  { value: "online", label: "Online" },
  { value: "away", label: "Away" },
  { value: "offline", label: "Offline" },
];

const connectionOptions: DropdownOption[] = [
  { value: "all", label: "All connections" },
  { value: "Wi-Fi", label: "Wi-Fi" },
  { value: "Ethernet", label: "Ethernet" },
];

const columns: DataColumn<Device>[] = [
  { key: "name", header: "Device", render: (row) => <span className="font-medium text-[var(--text-primary)]">{row.name}</span> },
  { key: "ip", header: "IP address", width: "140px", render: (row) => <span className="text-mono text-[11px]">{row.ipAddress}</span> },
  { key: "mac", header: "MAC address", width: "164px", render: (row) => <span className="text-mono text-[11px]">{row.macAddress ?? "—"}</span> },
  { key: "connection", header: "Connection", width: "116px", render: (row) => <span>{row.connection}</span> },
  { key: "status", header: "Status", width: "110px", render: (row) => <StatusBadge status={statusMeta[row.status].status} label={statusMeta[row.status].label} /> },
  { key: "policy", header: "Policy", width: "130px", render: (row) => <span>{row.policy}</span> },
  { key: "seen", header: "Last seen", width: "112px", render: (row) => <span className="text-[var(--text-tertiary)]">{row.lastSeen}</span> },
];

export default function DevicesPage() {
  const devices = useDevices();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [connectionFilter, setConnectionFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedId(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selectedId]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (devices.data ?? []).filter((device) => {
      if (term && !device.name.toLowerCase().includes(term) && !device.ipAddress.toLowerCase().includes(term) && !(device.macAddress ?? "").toLowerCase().includes(term) && !device.policy.toLowerCase().includes(term)) return false;
      if (statusFilter !== "all" && device.status !== statusFilter) return false;
      if (connectionFilter !== "all" && device.connection !== connectionFilter) return false;
      return true;
    });
  }, [devices.data, search, statusFilter, connectionFilter]);

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setConnectionFilter("all");
  };

  if (devices.isPending) {
    return (
      <>
        <PageHeader title="Devices" breadcrumb="Devices" subtitle="Managed devices on this network" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5"><LoadingState /></div>
      </>
    );
  }
  if (devices.isError || !devices.data) {
    return (
      <>
        <PageHeader title="Devices" breadcrumb="Devices" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
          <ErrorState onRetry={() => void devices.refetch()} />
        </div>
      </>
    );
  }

  const allDevices = devices.data ?? [];
  const selected = allDevices.find((device) => device.id === selectedId) ?? null;
  const detailRows = selected
    ? [
        { label: "IP address", value: selected.ipAddress, mono: true },
        { label: "MAC address", value: selected.macAddress ?? "—", mono: true },
        { label: "Connection", value: selected.connection, mono: false },
        { label: "Status", value: statusMeta[selected.status].label, mono: false },
        { label: "Last seen", value: selected.lastSeen, mono: false },
      ]
    : [];

  return (
    <>
      <PageHeader
        title="Devices"
        breadcrumb="Devices"
        subtitle="Managed devices on this network"
        actions={
          <span className="rounded-full border border-[var(--border-color)] bg-[var(--hover-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
            {devices.source === "backend" ? "Backend data" : "Discovered devices"}
          </span>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
        <div className="mx-auto max-w-[1100px] space-y-[var(--section-gap)]">
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={search} onChange={setSearch} placeholder="Search name, IP, MAC or policy" className="min-w-[240px] flex-1" />
            <FilterDropdown value={statusFilter} options={statusOptions} onChange={setStatusFilter} label="Filter by status" />
            <FilterDropdown value={connectionFilter} options={connectionOptions} onChange={setConnectionFilter} label="Filter by connection" />
            <SecondaryButton onClick={() => void devices.refetch()} loading={devices.isFetching && !devices.isPending}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </SecondaryButton>
          </div>

          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] text-[var(--text-tertiary)]">
              {filtered.length} of {allDevices.length} devices
            </p>
            {(search || statusFilter !== "all" || connectionFilter !== "all") && (
              <button type="button" onClick={resetFilters} className="text-[11px] font-medium text-[var(--flame-orange)] hover:underline">
                Clear filters
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="No devices match"
              message="Adjust your search or filters to see more devices."
              icon={<Search className="h-5 w-5" />}
              action={<SecondaryButton onClick={resetFilters}>Clear filters</SecondaryButton>}
            />
          ) : (
            <DataTable columns={columns} data={filtered} rowKey={(row) => row.id} onRowClick={(row) => setSelectedId(row.id)} compact />
          )}

          <p className="pb-2 text-center text-[10px] text-[var(--text-tertiary)]">
            {devices.source === "backend"
              ? "Backend data — devices from local ARP cache. No device is scanned or contacted; activity and policy data are not collected yet."
              : "INFERNO reads the local ARP cache. No device is scanned or contacted; activity and policy data are not collected yet."}
          </p>
        </div>
      </div>

      <AnimatePresence>
        {selected && (
          <motion.div
            key="devices-panel"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[150] bg-black/45 backdrop-blur-[2px]"
            onClick={() => setSelectedId(null)}
          >
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label={`${selected.name} details`}
              onClick={(event) => event.stopPropagation()}
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              className="glass-strong fixed inset-y-0 right-0 z-[151] flex w-[420px] max-w-[92vw] flex-col rounded-l-[22px]"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] px-5 py-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-[var(--accent-tint)] text-[var(--flame-orange)]">
                    <Laptop className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">{selected.name}</h2>
                    <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">Device details · ARP cache</p>
                  </div>
                </div>
                <IconButton label="Close device details" onClick={() => setSelectedId(null)}>
                  <X className="h-4 w-4" />
                </IconButton>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
                <section>
                  <CardHeader title="Device information" />
                  <div className="space-y-2">
                    {detailRows.map((row) => (
                      <div key={row.label} className="flex items-center justify-between gap-3">
                        <span className="text-[11px] text-[var(--text-tertiary)]">{row.label}</span>
                        <span className={`text-right text-[11px] text-[var(--text-secondary)] ${row.mono ? "text-mono" : ""}`}>{row.value}</span>
                      </div>
                    ))}
                  </div>
                </section>

                <section>
                  <CardHeader title="Assigned policy" subtitle={selected.policy} />
                  <div className="space-y-3">
                    <div>
                      <p className="mb-1.5 text-[10px] font-medium text-[var(--text-tertiary)]">Allowed categories</p>
                      <div className="flex flex-wrap gap-1.5">
                        {selected.allowedCategories.length === 0 && <span className="text-[11px] text-[var(--text-tertiary)]">None</span>}
                        {selected.allowedCategories.map((category) => (
                          <span key={category} className="rounded-full bg-[rgba(var(--status-protected-rgb),0.12)] px-2 py-0.5 text-[10px] font-medium text-[var(--status-protected)]">
                            {category}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="mb-1.5 text-[10px] font-medium text-[var(--text-tertiary)]">Blocked categories</p>
                      <div className="flex flex-wrap gap-1.5">
                        {selected.blockedCategories.length === 0 && <span className="text-[11px] text-[var(--text-tertiary)]">None</span>}
                        {selected.blockedCategories.map((category) => (
                          <span key={category} className="rounded-full bg-[rgba(var(--status-critical-rgb),0.12)] px-2 py-0.5 text-[10px] font-medium text-[var(--status-critical)]">
                            {category}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>

                <section>
                  <CardHeader title="Rules & activity" subtitle="No activity data collected yet" />
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: "Custom rules", value: formatNumber(selected.customRules) },
                      { label: "Requests", value: formatNumber(selected.activitySummary.requests24h) },
                      { label: "Blocked", value: formatNumber(selected.activitySummary.blocked24h) },
                    ].map((item) => (
                      <div key={item.label} className="rounded-[12px] border border-[var(--border-color)] bg-[var(--hover-surface)] p-3">
                        <p className="text-[10px] text-[var(--text-tertiary)]">{item.label}</p>
                        <p className="mt-1 text-[15px] font-semibold text-[var(--text-primary)]">{item.value}</p>
                      </div>
                    ))}
                  </div>
                </section>

                <p className="text-[10px] text-[var(--text-tertiary)]">
                  INFERNO does not inspect other devices. Policy rules and activity history are not implemented yet.
                </p>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
