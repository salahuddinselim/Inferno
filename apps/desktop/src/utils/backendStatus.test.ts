import { describe, expect, it } from "vitest";
import { mapBackendError, mapBackendStatus } from "@/utils/backendStatus";

describe("backend status mapping", () => {
  it("accepts the six honest connection states", () => {
    for (const state of [
      "connecting",
      "connected",
      "disconnected",
      "reconnecting",
      "service-unavailable",
      "communication-error",
    ]) {
      expect(mapBackendStatus({ state, connected: false }).state).toBe(state);
    }
  });

  it("only reports connected when the service confirms it", () => {
    expect(mapBackendStatus({ state: "connected", connected: true }).connected).toBe(true);
    expect(mapBackendStatus({ state: "connected", connected: false }).connected).toBe(false);
    expect(mapBackendStatus({ state: "connected" }).connected).toBe(false);
  });

  it("falls back to disconnected for malformed payloads", () => {
    expect(mapBackendStatus(null).state).toBe("disconnected");
    expect(mapBackendStatus("connected").state).toBe("disconnected");
    expect(mapBackendStatus({ state: "protected" }).state).toBe("disconnected");
  });

  it("normalizes underscore codes reported by the Rust bridge", () => {
    expect(mapBackendStatus({ state: "service_unavailable", connected: false }).state).toBe("service-unavailable");
    expect(mapBackendStatus({ state: "communication_error", connected: false }).state).toBe("communication-error");
    expect(mapBackendStatus({ state: "SERVICE_UNAVAILABLE" }).state).toBe("service-unavailable");
  });

  it("maps structured IPC errors without inventing codes", () => {
    expect(mapBackendError({ code: "unauthorized", message: "denied" })).toEqual({
      code: "unauthorized",
      message: "denied",
    });
    expect(mapBackendError("boom").message).toBe("boom");
    expect(mapBackendError(undefined).code).toBe("communication_error");
  });
});
