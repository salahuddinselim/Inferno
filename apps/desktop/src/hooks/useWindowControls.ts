import { invoke } from "@tauri-apps/api/core";

/** Desktop window controls with a safe browser fallback for preview builds in Vite. */
export const windowControls = {
  async minimize() {
    try {
      await invoke("minimize_window");
    } catch {
      /* Running in a browser preview — no native window to minimize. */
    }
  },
  async close() {
    try {
      await invoke("close_window");
    } catch {
      /* Running in a browser preview — no native window to close. */
    }
  },
};

export function dragRegionProps() {
  return { "data-tauri-drag-region": "" } as const;
}
