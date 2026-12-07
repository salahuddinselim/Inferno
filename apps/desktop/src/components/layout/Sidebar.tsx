import { motion } from "framer-motion";
import {
  Activity,
  CalendarClock,
  CircleHelp,
  Filter,
  Info,
  LayoutDashboard,
  Laptop,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { FlameLogo, Wordmark } from "@/components/ui/FlameLogo";
import { Modal } from "@/components/ui/Modal";
import { Tooltip } from "@/components/ui/Tooltip";
import { StatusIndicator, protectionMeta } from "@/components/ui/Status";
import { APP_VERSION } from "@/services/mock/data";
import { useAppStore } from "@/stores/useAppStore";
import type { PageId } from "@/types";
import { cn } from "@/utils";

interface NavItem {
  id: PageId;
  label: string;
  icon: LucideIcon;
}

const primaryNav: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "protection", label: "Protection", icon: ShieldCheck },
  { id: "devices", label: "Devices", icon: Laptop },
  { id: "activity", label: "Activity", icon: Activity },
  { id: "rules", label: "Filtering Rules", icon: Filter },
  { id: "schedules", label: "Schedules", icon: CalendarClock },
];

const secondaryNav: NavItem[] = [
  { id: "security", label: "Security", icon: ShieldAlert },
  { id: "updates", label: "Updates", icon: RefreshCw },
  { id: "diagnostics", label: "Diagnostics", icon: Stethoscope },
  { id: "settings", label: "Settings", icon: Settings },
];

function NavButton({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const current = useAppStore((state) => state.currentPage);
  const setPage = useAppStore((state) => state.setPage);
  const active = current === item.id;
  const Icon = item.icon;

  const button = (
    <button
      type="button"
      onClick={() => setPage(item.id)}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-9 w-full items-center gap-3 rounded-[11px] px-3 text-left text-[12px] font-medium transition-colors duration-150",
        active ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]",
        collapsed && "justify-center px-0",
      )}
    >
      {active && (
        <motion.span
          layoutId="sidebar-active"
          className="absolute inset-0 rounded-[11px] border border-[rgba(var(--inferno-red-rgb),0.18)] bg-[var(--accent-tint)]"
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        />
      )}
      {active && <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-gradient-to-b from-[#FF6B35] to-[#F04444]" />}
      <Icon className={cn("relative z-10 h-[15px] w-[15px] shrink-0", active && "text-[var(--flame-orange)]")} strokeWidth={1.8} />
      {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
    </button>
  );

  return collapsed ? (
    <Tooltip content={item.label} side="top">
      {button}
    </Tooltip>
  ) : (
    button
  );
}

export function Sidebar() {
  const collapsed = useAppStore((state) => state.sidebarCollapsed);
  const toggle = useAppStore((state) => state.toggleSidebar);
  const setPage = useAppStore((state) => state.setPage);
  const protection = useAppStore((state) => state.protection);
  const addToast = useAppStore((state) => state.addToast);
  const [aboutOpen, setAboutOpen] = useState(false);

  const backendStatus = useAppStore((state) => state.backendStatus);
  const backendConnected = backendStatus === "connected";
  const meta = backendConnected
    ? protectionMeta(protection?.state ?? "inactive")
    : protectionMeta("service-unavailable");

  return (
    <aside
      className={cn(
        "glass-surface relative z-20 flex h-full shrink-0 flex-col border-y-0 border-l-0 py-4 transition-[width] duration-200",
        collapsed ? "w-[72px]" : "w-[var(--sidebar-width)]",
      )}
      style={{ backgroundColor: "var(--glass-sidebar-bg)" }}
    >
      <div className={cn("mb-5 flex items-center gap-2.5 px-4", collapsed && "justify-center px-0")}>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-[rgba(var(--inferno-red-rgb),0.22)] bg-[var(--accent-tint)]">
          <FlameLogo size={22} />
        </div>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <Wordmark />
            <span className="mt-1 block text-mono text-[9px] text-[var(--text-tertiary)]">v{APP_VERSION}</span>
          </div>
        )}
      </div>

      <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2.5" aria-label="Main navigation">
        {primaryNav.map((item) => (
          <NavButton key={item.id} item={item} collapsed={collapsed} />
        ))}
        <div className="my-3 h-px bg-[var(--border-color)]" />
        {secondaryNav.map((item) => (
          <NavButton key={item.id} item={item} collapsed={collapsed} />
        ))}
      </nav>

      <div className="mt-3 space-y-0.5 border-t border-[var(--border-color)] px-2.5 pt-3">
        <button
          type="button"
          onClick={() => setPage("protection")}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left transition-colors hover:bg-[var(--hover-surface)]",
            collapsed && "justify-center px-0",
          )}
          aria-label={`Protection status: ${meta.label}. Open protection settings.`}
        >
          <StatusIndicator status={meta.status} pulse={backendConnected && protection?.state === "protected"} />
          {!collapsed && (
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] font-medium text-[var(--text-primary)]">{meta.label}</span>
              <span className="block truncate text-[9px] text-[var(--text-tertiary)]">
                {backendConnected ? "Backend status" : "Preview status"}
              </span>
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() =>
            addToast({
              title: "Help is not available in this preview",
              description: "Support documentation will be added with the released application.",
              variant: "info",
            })
          }
          className={cn("flex w-full items-center gap-3 rounded-[10px] px-3 py-2 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]", collapsed && "justify-center px-0")}
          aria-label="Help and support"
        >
          <CircleHelp className="h-[15px] w-[15px]" strokeWidth={1.8} />
          {!collapsed && "Help & support"}
        </button>
        <button
          type="button"
          onClick={() => setAboutOpen(true)}
          className={cn("flex w-full items-center gap-3 rounded-[10px] px-3 py-2 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]", collapsed && "justify-center px-0")}
          aria-label="About INFERNO"
        >
          <Info className="h-[15px] w-[15px]" strokeWidth={1.8} />
          {!collapsed && "About INFERNO"}
        </button>
        <button
          type="button"
          onClick={toggle}
          className={cn("flex w-full items-center gap-3 rounded-[10px] px-3 py-2 text-[11px] text-[var(--text-tertiary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]", collapsed && "justify-center px-0")}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen className="h-[15px] w-[15px]" /> : <PanelLeftClose className="h-[15px] w-[15px]" />}
          {!collapsed && "Collapse sidebar"}
        </button>
      </div>

      <Modal open={aboutOpen} onClose={() => setAboutOpen(false)} title="About INFERNO" description="Protect Every Connection." width={420}>
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-[14px] border border-[rgba(var(--inferno-red-rgb),0.22)] bg-[var(--accent-tint)]">
            <FlameLogo size={28} />
          </div>
          <div>
            <p className="text-[14px] font-semibold text-[var(--text-primary)]">INFERNO</p>
            <p className="text-mono text-[10px] text-[var(--text-secondary)]">v{APP_VERSION}</p>
          </div>
        </div>
        <p className="mt-4 text-[12px] leading-relaxed text-[var(--text-secondary)]">
          A local-first network protection application by SabrWare. This build is a frontend preview: all protection,
          device and activity data shown is simulated and no network controls are active.
        </p>
        <div className="mt-4 rounded-[12px] border border-[var(--border-color)] bg-[var(--hover-surface)] p-3 text-[10px] text-[var(--text-tertiary)]">
          SabrWare  -  Windows desktop  -  Tauri 2  -  Preview build
        </div>
      </Modal>
    </aside>
  );
}
