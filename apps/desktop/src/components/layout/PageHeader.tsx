import { AnimatePresence, motion } from "framer-motion";
import { Bell, ChevronRight, Moon, MoreHorizontal, Sun, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BackendStatusChip } from "@/components/ui/BackendStatusChip";
import { useTheme } from "@/components/ui/ThemeProvider";
import { ProtectionBadge, StatusIndicator } from "@/components/ui/Status";
import { useAppStore } from "@/stores/useAppStore";
import { cn } from "@/utils";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  breadcrumb?: string;
  actions?: ReactNode;
}

const notifications = [
  { id: "n1", title: "Preview mode active", detail: "Network protection is simulated in this build.", time: "Now", unread: true },
  { id: "n2", title: "Blocklist refreshed", detail: "Preview definitions updated 3 hours ago.", time: "3h", unread: true },
  { id: "n3", title: "IPv6 protection available", detail: "Review security recommendations.", time: "1d", unread: false },
];

export function PageHeader({ title, subtitle, breadcrumb, actions }: PageHeaderProps) {
  const { isDark } = useTheme();
  const theme = useAppStore((state) => state.settings.appearance.theme);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const protection = useAppStore((state) => state.protection);
  const backendStatus = useAppStore((state) => state.backendStatus);
  const addToast = useAppStore((state) => state.addToast);
  const setPage = useAppStore((state) => state.setPage);
  const [openMenu, setOpenMenu] = useState<"notifications" | "profile" | null>(null);
  const [read, setRead] = useState<Set<string>>(new Set());
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onPointer = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpenMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  const toggleTheme = () => {
    const next = isDark ? "light" : "dark";
    void updateSettings({ appearance: { ...useAppStore.getState().settings.appearance, theme: next } });
  };

  const unreadCount = notifications.filter((item) => item.unread && !read.has(item.id)).length;

  return (
    <header ref={root} className="relative z-20 flex h-[var(--header-height)] shrink-0 items-center justify-between gap-4 border-b border-[var(--border-color)] bg-[var(--glass-bg)] px-[var(--content-padding)] backdrop-blur-xl">
      <div className="min-w-0">
        {breadcrumb && (
          <div className="mb-0.5 flex items-center gap-1 text-[10px] text-[var(--text-tertiary)]">
            <span>INFERNO</span>
            <ChevronRight className="h-3 w-3" />
            <span>{breadcrumb}</span>
          </div>
        )}
        <div className="flex items-baseline gap-3">
          <h1 className="truncate text-[21px] font-semibold tracking-[-0.025em] text-[var(--text-primary)]">{title}</h1>
          {subtitle && <p className="hidden truncate text-[11px] text-[var(--text-secondary)] xl:block">{subtitle}</p>}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {actions}
        <BackendStatusChip />
        <div className="mr-1 hidden lg:block">
          {backendStatus === "connected" ? (
            <ProtectionBadge state={protection?.state ?? "inactive"} />
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--hover-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
              <StatusIndicator status="unknown" />
              Preview mode
            </span>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            aria-label="Notifications"
            aria-expanded={openMenu === "notifications"}
            onClick={() => setOpenMenu((current) => (current === "notifications" ? null : "notifications"))}
            className="relative flex h-9 w-9 items-center justify-center rounded-[10px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
          >
            <Bell className="h-[16px] w-[16px]" strokeWidth={1.8} />
            {unreadCount > 0 && (
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--inferno-red)] ring-2 ring-[var(--bg-app)]" />
            )}
          </button>
          <AnimatePresence>
            {openMenu === "notifications" && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="glass-strong absolute right-0 z-50 mt-2 w-[320px] rounded-[16px] p-2"
              >
                <div className="flex items-center justify-between px-2 py-1.5">
                  <p className="text-[12px] font-semibold text-[var(--text-primary)]">Notifications</p>
                  <button type="button" onClick={() => setRead(new Set(notifications.map((item) => item.id)))} className="text-[10px] font-medium text-[var(--flame-orange)] hover:underline">
                    Mark all read
                  </button>
                </div>
                <div className="max-h-[280px] overflow-y-auto">
                  {notifications.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setRead((current) => new Set([...current, item.id]))}
                      className={cn(
                        "flex w-full gap-3 rounded-[10px] px-2 py-2.5 text-left transition-colors hover:bg-[var(--hover-surface)]",
                        item.unread && !read.has(item.id) && "bg-[var(--accent-tint)]",
                      )}
                    >
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: item.unread && !read.has(item.id) ? "var(--flame-orange)" : "var(--text-tertiary)" }} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11px] font-medium text-[var(--text-primary)]">{item.title}</span>
                        <span className="mt-0.5 block text-[10px] leading-snug text-[var(--text-secondary)]">{item.detail}</span>
                        <span className="mt-1 block text-mono text-[9px] text-[var(--text-tertiary)]">{item.time}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <button
          type="button"
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          title={theme === "system" ? "Following system theme" : undefined}
          onClick={toggleTheme}
          className="flex h-9 w-9 items-center justify-center rounded-[10px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={isDark ? "moon" : "sun"}
              initial={{ opacity: 0, rotate: -30, scale: 0.8 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 30, scale: 0.8 }}
              transition={{ duration: 0.16 }}
            >
              {isDark ? <Moon className="h-[16px] w-[16px]" strokeWidth={1.8} /> : <Sun className="h-[16px] w-[16px]" strokeWidth={1.8} />}
            </motion.span>
          </AnimatePresence>
        </button>

        <div className="relative">
          <button
            type="button"
            aria-label="System menu"
            aria-expanded={openMenu === "profile"}
            onClick={() => setOpenMenu((current) => (current === "profile" ? null : "profile"))}
            className="flex h-9 items-center gap-2 rounded-[10px] border border-[var(--border-color)] bg-[var(--glass-bg)] px-2.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
          >
            <UserRound className="h-3.5 w-3.5" />
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
          <AnimatePresence>
            {openMenu === "profile" && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.18 }}
                className="glass-strong absolute right-0 z-50 mt-2 w-[210px] rounded-[14px] p-1.5"
              >
                {[
                  { label: "Settings", action: () => setPage("settings") },
                  { label: "Diagnostics", action: () => setPage("diagnostics") },
                  { label: "About INFERNO", action: () => setPage("settings") },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      item.action();
                      setOpenMenu(null);
                    }}
                    className="block w-full rounded-[9px] px-2.5 py-2 text-left text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
                  >
                    {item.label}
                  </button>
                ))}
                <div className="my-1 h-px bg-[var(--border-color)]" />
                <button
                  type="button"
                  onClick={() => {
                    addToast({ title: "Not available in this preview", description: "Account features arrive with the released application.", variant: "info" });
                    setOpenMenu(null);
                  }}
                  className="block w-full rounded-[9px] px-2.5 py-2 text-left text-[11px] text-[var(--text-tertiary)] transition-colors hover:bg-[var(--hover-surface)]"
                >
                  Account (preview)
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
