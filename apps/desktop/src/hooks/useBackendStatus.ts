import { useCallback, useEffect } from "react";
import { tauriBackend } from "@/services/tauri/client";
import { useAppStore } from "@/stores/useAppStore";
import { mapBackendStatus } from "@/utils/backendStatus";

/** Probes the real Tauri bridge. Protection status is never inferred from this probe. */
export function useBackendStatus(): { refresh: () => Promise<void> } {
  const setBackendStatus = useAppStore((state) => state.setBackendStatus);

  const refresh = useCallback(async (initial = false) => {
    if (initial) setBackendStatus("connecting");
    try {
      const status = mapBackendStatus(await tauriBackend.status());
      setBackendStatus(status.state);
    } catch {
      setBackendStatus("disconnected");
    }
  }, [setBackendStatus]);

  useEffect(() => {
    void refresh(true);
    const timer = window.setInterval(() => void refresh(), 15_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  return { refresh };
}
