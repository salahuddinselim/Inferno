import { motion } from "framer-motion";
import type { ComponentProps, HTMLAttributes, ReactNode } from "react";
import { cn } from "@/utils";

interface GlassCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  interactive?: boolean;
  padded?: boolean;
  className?: string;
}

export function GlassCard({ children, interactive = false, padded = true, className, ...props }: GlassCardProps) {
  return (
    <motion.div
      whileHover={interactive ? { y: -2 } : undefined}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      className={cn("glass-card", padded && "p-5", interactive && "cursor-pointer", className)}
      {...(props as ComponentProps<typeof motion.div>)}
    >
      {children}
    </motion.div>
  );
}

export function CardHeader({ title, subtitle, action, className }: { title: string; subtitle?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-4 flex items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">{title}</h3>
        {subtitle && <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
