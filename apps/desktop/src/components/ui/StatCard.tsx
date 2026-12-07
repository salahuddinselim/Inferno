import type { LucideIcon } from "lucide-react";
import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { cn } from "@/utils";

interface StatCardProps {
  label: string;
  value: string;
  icon: LucideIcon;
  accent?: "red" | "orange" | "amber" | "blue" | "green";
  hint?: string;
  badge?: ReactNode;
  className?: string;
}

const accents = {
  red: { color: "var(--inferno-red)", bg: "rgba(var(--inferno-red-rgb),0.13)" },
  orange: { color: "var(--flame-orange)", bg: "rgba(var(--flame-orange-rgb),0.13)" },
  amber: { color: "var(--amber)", bg: "rgba(var(--amber-rgb),0.14)" },
  blue: { color: "var(--status-info)", bg: "rgba(var(--status-info-rgb),0.13)" },
  green: { color: "var(--status-protected)", bg: "rgba(var(--status-protected-rgb),0.13)" },
};

export function StatCard({ label, value, icon: Icon, accent = "red", hint, badge, className }: StatCardProps) {
  const style = accents[accent];
  return (
    <motion.div
      whileHover={{ y: -2 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      className={cn("glass-card flex items-center gap-3.5 p-4", className)}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px]" style={{ backgroundColor: style.bg, color: style.color }}>
        <Icon className="h-4 w-4" strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-[11px] text-[var(--text-secondary)]">{label}</p>
          {badge}
        </div>
        <p className="mt-0.5 text-[19px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">{value}</p>
        {hint && <p className="mt-0.5 truncate text-[10px] text-[var(--text-tertiary)]">{hint}</p>}
      </div>
    </motion.div>
  );
}
