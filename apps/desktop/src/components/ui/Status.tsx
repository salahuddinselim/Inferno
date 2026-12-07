import type { ReactNode } from "react";
import type { ComponentStatus, ProtectionState } from "@/types";

const statusStyles: Record<ComponentStatus, { dot: string; text: string; bg: string; label: string }> = {
  healthy: { dot: "var(--status-protected)", text: "var(--status-protected)", bg: "rgba(var(--status-protected-rgb), 0.12)", label: "Healthy" },
  warning: { dot: "var(--status-warning)", text: "var(--status-warning)", bg: "rgba(var(--status-warning-rgb), 0.12)", label: "Warning" },
  critical: { dot: "var(--status-critical)", text: "var(--status-critical)", bg: "rgba(var(--status-critical-rgb), 0.12)", label: "Critical" },
  unknown: { dot: "var(--text-tertiary)", text: "var(--text-secondary)", bg: "var(--hover-surface)", label: "Unknown" },
};

export function StatusIndicator({ status, pulse = false }: { status: ComponentStatus; pulse?: boolean }) {
  const style = statusStyles[status];
  return (
    <span className="relative inline-flex h-2 w-2 shrink-0" aria-hidden="true">
      {pulse && (
        <span
          className="absolute inset-0 animate-ping rounded-full opacity-40"
          style={{ backgroundColor: style.dot }}
        />
      )}
      <span className="relative h-2 w-2 rounded-full" style={{ backgroundColor: style.dot }} />
    </span>
  );
}

export function StatusBadge({ status, label, icon }: { status: ComponentStatus; label?: string; icon?: ReactNode }) {
  const style = statusStyles[status];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold tracking-[0.02em]"
      style={{ color: style.text, backgroundColor: style.bg }}
    >
      <StatusIndicator status={status} />
      {icon}
      {label ?? style.label}
    </span>
  );
}

const protectionStyles: Record<ProtectionState, { label: string; status: ComponentStatus; description: string }> = {
  "not-configured": { label: "Not configured", status: "warning", description: "Protection has not been set up yet." },
  inactive: { label: "Inactive", status: "unknown", description: "Protection is turned off." },
  starting: { label: "Starting", status: "warning", description: "Protection is starting up." },
  protected: { label: "Protected", status: "healthy", description: "Your network is safe and secure." },
  warning: { label: "Attention needed", status: "warning", description: "Protection is active with a configuration issue." },
  "service-unavailable": { label: "Service unavailable", status: "critical", description: "The protection service cannot be reached." },
};

export function protectionMeta(state: ProtectionState) {
  return protectionStyles[state];
}

export function ProtectionBadge({ state }: { state: ProtectionState }) {
  const meta = protectionStyles[state];
  return <StatusBadge status={meta.status} label={meta.label} />;
}
