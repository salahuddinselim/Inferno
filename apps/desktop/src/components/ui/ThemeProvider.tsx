import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAppStore } from "@/stores/useAppStore";
import type { ResolvedTheme } from "@/types";

interface ThemeContextValue {
  resolvedTheme: ResolvedTheme;
  isDark: boolean;
}

const ThemeContext = createContext<ThemeContextValue>({ resolvedTheme: "dark", isDark: true });

function systemTheme(): ResolvedTheme {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Applies centralized design tokens to the document root and tracks system theme changes. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const appearance = useAppStore((state) => state.settings.appearance);
  const [preferred, setPreferred] = useState<ResolvedTheme>(() => systemTheme());

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!media) return;
    const listener = (event: MediaQueryListEvent) => setPreferred(event.matches ? "dark" : "light");
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, []);

  const resolved: ResolvedTheme = appearance.theme === "system" ? preferred : appearance.theme;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.motion = appearance.animations ? "on" : "off";
    root.dataset.density = appearance.density;
    root.style.setProperty("--glass-opacity", String(appearance.glassOpacity));
    root.style.setProperty("--glass-blur", "24px");
    root.style.setProperty("--glass-border-opacity", String(0.1 + appearance.glassOpacity * 0.04));
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", resolved === "dark" ? "#101014" : "#F3F4F7");
  }, [resolved, appearance.animations, appearance.density, appearance.glassOpacity]);

  // Appearance comes from the settings service (backend, or the preview store
  // initialized from localStorage). No second write path: the store is the
  // single source of truth, so nothing here re-reads persisted state on mount.
  const value = useMemo(() => ({ resolvedTheme: resolved, isDark: resolved === "dark" }), [resolved]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
