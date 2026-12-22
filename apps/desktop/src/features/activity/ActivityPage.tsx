import { ChevronLeft, ChevronRight, Eye, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { useDevices } from "@/hooks/useAppData";
import { PageHeader } from "@/components/layout/PageHeader";
import { IconButton, SecondaryButton } from "@/components/ui/Button";
import { DataTable, type DataColumn } from "@/components/ui/DataTable";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { GlassCard } from "@/components/ui/GlassCard";
import { FilterDropdown, SearchInput, SegmentedControl, type DropdownOption } from "@/components/ui/Inputs";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/Status";
import { useActivity } from "@/hooks/useAppData";
import { formatDateTime, formatNumber } from "@/utils";
import type { ActivityQuery, ActivityRecord } from "@/types";

const PAGE_SIZE = 10;

const categoryOptions: DropdownOption[] = [
  { value: "all", label: "All categories" },
  { value: "Adult", label: "Adult" },
  { value: "Ads", label: "Ads" },
  { value: "Entertainment", label: "Entertainment" },
  { value: "Gambling", label: "Gambling" },
  { value: "Infrastructure", label: "Infrastructure" },
  { value: "Malware", label: "Malware" },
  { value: "News", label: "News" },
  { value: "Phishing", label: "Phishing" },
  { value: "Productivity", label: "Productivity" },
  { value: "Trackers", label: "Trackers" },
];

const decisionOptions: DropdownOption[] = [
  { value: "all", label: "All decisions" },
  { value: "allowed", label: "Allowed" },
  { value: "blocked", label: "Blocked" },
];

const dateOptions: Array<{ value: ActivityQuery["date"]; label: string }> = [
  { value: "all", label: "All" },
  { value: "today", label: "Today" },
  { value: "week", label: "Week" },
];

export default function ActivityPage() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [device, setDevice] = useState("all");
  const [date, setDate] = useState<ActivityQuery["date"]>("all");
  const [decision, setDecision] = useState<ActivityQuery["decision"]>("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ActivityRecord | null>(null);

  const devices = useDevices();
  
  const deviceOptions = useMemo<DropdownOption[]>(() => [
    { value: "all", label: "All devices" },
    ...(devices.data ?? []).map((d) => ({ value: d.id, label: d.name })),
  ], [devices.data]);

  const query = useMemo<ActivityQuery>(
    () => ({ search, category, device, date, decision, page, pageSize: PAGE_SIZE }),
    [search, category, device, date, decision, page],
  );
  const activity = useActivity(query);

  const columns: DataColumn<ActivityRecord>[] = [
    { key: "domain", header: "Domain", render: (row) => <span className="text-mono text-[11px] text-[var(--text-primary)]">{row.domain}</span> },
    { key: "category", header: "Category", width: "132px", render: (row) => <span>{row.category}</span> },
    { key: "device", header: "Device", width: "150px", render: (row) => <span>{row.device}</span> },
    {
      key: "decision",
      header: "Decision",
      width: "118px",
      render: (row) => (
        <StatusBadge status={row.decision === "blocked" ? "critical" : "healthy"} label={row.decision === "blocked" ? "Blocked" : "Allowed"} />
      ),
    },
    { key: "time", header: "Time", width: "142px", render: (row) => <span className="text-[var(--text-tertiary)]">{formatDateTime(row.timestamp)}</span> },
    {
      key: "action",
      header: "",
      width: "70px",
      align: "right",
      render: (row) => (
        <IconButton label="View activity details" size="sm" onClick={() => setSelected(row)}>
          <Eye className="h-3.5 w-3.5" />
        </IconButton>
      ),
    },
  ];

  const resetFilters = () => {
    setSearch("");
    setCategory("all");
    setDevice("all");
    setDate("all");
    setDecision("all");
    setPage(1);
  };

  if (activity.isPending) {
    return (
      <>
        <PageHeader title="Activity" breadcrumb="Activity" subtitle="Recent DNS decisions" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5"><LoadingState /></div>
      </>
    );
  }
  if (activity.isError || !activity.data) {
    return (
      <>
        <PageHeader title="Activity" breadcrumb="Activity" />
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
          <ErrorState onRetry={() => void activity.refetch()} />
        </div>
      </>
    );
  }

  const data = activity.data;
  const totalPages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const canPrev = page > 1;
  const canNext = page < totalPages;
  const detailRows = selected
    ? [
        { label: "Domain", value: selected.domain, mono: true },
        { label: "Category", value: selected.category, mono: false },
        { label: "Device", value: selected.device, mono: false },
        { label: "Time", value: formatDateTime(selected.timestamp), mono: false },
      ]
    : [];

  return (
    <>
      <PageHeader
        title="Activity"
        breadcrumb="Activity"
        subtitle="Recent DNS decisions"
        actions={
          <span className="rounded-full border border-[var(--border-color)] bg-[var(--hover-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
            {activity.data?.source === "backend" ? "Backend data" : "Demo data"}
          </span>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-[var(--content-padding)] py-5">
        <div className="mx-auto max-w-[1100px] space-y-[var(--section-gap)]">
          <GlassCard className="!p-3">
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput
                value={search}
                onChange={(value) => { setSearch(value); setPage(1); }}
                placeholder="Search domain or device"
                className="min-w-[220px] flex-1"
              />
              <FilterDropdown
                value={category}
                options={categoryOptions}
                onChange={(value) => { setCategory(value); setPage(1); }}
                label="Filter by category"
              />
              <FilterDropdown
                value={device}
                options={deviceOptions}
                onChange={(value) => { setDevice(value); setPage(1); }}
                label="Filter by device"
              />
              <FilterDropdown
                value={decision}
                options={decisionOptions}
                onChange={(value) => { setDecision(value as ActivityQuery["decision"]); setPage(1); }}
                label="Filter by decision"
              />
              <SegmentedControl
                value={date}
                options={dateOptions}
                onChange={(value) => { setDate(value); setPage(1); }}
                label="Date range"
              />
              <SecondaryButton onClick={resetFilters}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </SecondaryButton>
            </div>
          </GlassCard>

          <DataTable
            columns={columns}
            data={data.items}
            rowKey={(row) => row.id}
            emptyTitle="No matching activity"
            emptyMessage="Try a different search, filter or date range."
            compact
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-[var(--text-tertiary)]">
              Page {page} of {totalPages} · {formatNumber(data.total)} entries
            </p>
            <div className="flex items-center gap-2">
              <SecondaryButton onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={!canPrev || activity.isFetching}>
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </SecondaryButton>
              <SecondaryButton onClick={() => setPage((current) => current + 1)} disabled={!canNext || activity.isFetching}>
                Next <ChevronRight className="h-3.5 w-3.5" />
              </SecondaryButton>
            </div>
          </div>

          <p className="pb-2 text-center text-[10px] text-[var(--text-tertiary)]">
            {activity.data?.source === "backend"
              ? "Backend data — DNS decisions from Core Service events. Full URLs and page contents are never shown."
              : "INFERNO preview — activity is simulated local data. Full URLs and page contents are never shown."}
          </p>
        </div>
      </div>

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title="Activity detail"
        description="Simulated DNS decision — domain only, no URLs or page content."
        width={460}
        footer={<SecondaryButton onClick={() => setSelected(null)}>Close</SecondaryButton>}
      >
        {selected && (
          <div className="space-y-3">
            <div className="space-y-2">
              {detailRows.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-[var(--text-tertiary)]">{row.label}</span>
                  <span className={`text-right text-[11px] text-[var(--text-secondary)] ${row.mono ? "text-mono" : ""}`}>{row.value}</span>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-[var(--text-tertiary)]">Decision</span>
                <StatusBadge status={selected.decision === "blocked" ? "critical" : "healthy"} label={selected.decision === "blocked" ? "Blocked" : "Allowed"} />
              </div>
            </div>
            <div className="rounded-[12px] border border-[var(--border-color)] bg-[var(--hover-surface)] p-3">
              <p className="text-[10px] font-medium text-[var(--text-tertiary)]">Reason</p>
              <p className="mt-1 text-[12px] text-[var(--text-primary)]">{selected.reason}</p>
            </div>
            <p className="text-[10px] text-[var(--text-tertiary)]">
              INFERNO preview — this record contains only a domain label and a simulated decision.
            </p>
          </div>
        )}
      </Modal>
    </>
  );
}
