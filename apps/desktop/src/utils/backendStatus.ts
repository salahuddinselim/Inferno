import type { BackendConnectionState } from "@/types";

export interface BackendStatusView {
  state: BackendConnectionState;
  connected: boolean;
  detail: string;
  serviceVersion: string;
}

const allowed: readonly string[] = [
  "connecting",
  "connected",
  "disconnected",
  "reconnecting",
  "service-unavailable",
  "communication-error",
];

/**
 * The Rust bridge reports states with underscore codes ("service_unavailable")
 * while the UI vocabulary uses hyphens. Normalize before validating so the
 * chip reflects the real bridge state instead of falling back to "disconnected".
 */
function normalizeState(value: string): string {
  return value.trim().toLowerCase().replace(/_/g, "-");
}

export function mapBackendStatus(value: unknown): BackendStatusView {
  const fallback: BackendStatusView = {
    state: "disconnected",
    connected: false,
    detail: "Core Service is not connected",
    serviceVersion: "",
  };
  if (typeof value !== "object" || value === null) return fallback;
  const candidate = value as Record<string, unknown>;
  const rawState = typeof candidate.state === "string" ? normalizeState(candidate.state) : "";
  const state = allowed.includes(rawState)
    ? (rawState as BackendConnectionState)
    : "disconnected";
  return {
    state,
    connected: state === "connected" && candidate.connected === true,
    detail: typeof candidate.detail === "string" ? candidate.detail : fallback.detail,
    serviceVersion: typeof candidate.serviceVersion === "string" ? candidate.serviceVersion : "",
  };
}

export function mapBackendError(value: unknown): { code: string; message: string } {
  const fallback = { code: "communication_error", message: "IPC communication failed" };
  if (typeof value === "string" && value.trim()) return { code: "communication_error", message: value };
  if (typeof value !== "object" || value === null) return fallback;
  const candidate = value as Record<string, unknown>;
  return {
    code: typeof candidate.code === "string" && candidate.code ? candidate.code : fallback.code,
    message: typeof candidate.message === "string" && candidate.message ? candidate.message : fallback.message,
  };
}
