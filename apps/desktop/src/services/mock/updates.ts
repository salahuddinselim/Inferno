import type { UpdatesService } from "@/services/interfaces";
import type { UpdateState, UpdatesResponse } from "@/types";
import { initialUpdates } from "./data";
import { delay } from "./storage";

let state: UpdateState = structuredClone(initialUpdates);

export const mockUpdatesService: UpdatesService = {
  get: () => delay({ ...state, source: "preview" }, 260),

  async checkForUpdates(): Promise<UpdatesResponse> {
    state = { ...state, appUpdate: "checking" };
    await new Promise((resolve) => window.setTimeout(resolve, 900));
    state = { ...state, appUpdate: "up-to-date", blocklistUpdate: "available" };
    return { ...structuredClone(state), source: "preview" };
  },

  async updateBlocklist(): Promise<UpdatesResponse> {
    state = { ...state, blocklistUpdate: "updating" };
    await new Promise((resolve) => window.setTimeout(resolve, 1_100));
    state = {
      ...state,
      blocklistUpdate: "up-to-date",
      lastUpdate: new Date().toISOString(),
      nextScheduledUpdate: new Date(Date.now() + 6 * 3_600_000).toISOString(),
      history: [
        {
          id: `upd-${Date.now()}`,
          component: "Blocklist",
          version: new Date().toISOString().slice(0, 10) + "-preview",
          date: new Date().toISOString(),
          result: "success",
          detail: "Preview blocklist refresh completed. No network changes were applied.",
        },
        ...state.history,
      ],
    };
    return { ...structuredClone(state), source: "preview" };
  },

  async installUpdate(): Promise<void> {
    // Mock: no-op
  },
};
