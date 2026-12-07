import { ServerOff } from "lucide-react";
import { StatusIndicator } from "@/components/ui/Status";
import { useAppStore } from "@/stores/useAppStore";
import type { BackendConnectionState, ComponentStatus } from "@/types";

const labels: Record<BackendConnectionState, string> = {
  connecting: "Connecting",
  connected: "Connected",
  disconnected: "Disconnected",
  reconnecting: "Reconnecting",
  "service-unavailable": "Service unavailable",
  "communication-error": "Communication error",
};

const statuses: Record<BackendConnectionState, ComponentStatus> = {
  connecting: "warning",
  connected: "healthy",
  disconnected: "unknown",
  reconnecting: "warning",
  "service-unavailable": "critical",
  "communication-error": "critical",
};

export function BackendStatusChip() {
  const status = useAppStore((state) => state.backendStatus);
  const offline = status !== "connected" && status !== "connecting" && status !== "reconnecting";
  return (
    <span
      className="hidden items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--hover-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] md:inline-flex"
      title={`Core Service: ${labels[status]}. Protection status is reported separately.`}
    >
      {offline ? (
        <ServerOff className="h-3 w-3" />
      ) : (
        <StatusIndicator status={statuses[status]} pulse={status !== "connected"} />
      )}
      Backend: {labels[status]}
    </span>
  );
}
