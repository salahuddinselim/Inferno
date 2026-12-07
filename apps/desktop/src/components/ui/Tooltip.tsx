import { motion } from "framer-motion";
import { useState, type ReactNode } from "react";
import { cn } from "@/utils";

export function Tooltip({ content, children, side = "top" }: { content: string; children: ReactNode; side?: "top" | "bottom" }) {
  const [visible, setVisible] = useState(false);
  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
    >
      {children}
      {visible && (
        <motion.span
          initial={{ opacity: 0, y: side === "top" ? 4 : -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.14 }}
          role="tooltip"
          className={cn(
            "glass-strong pointer-events-none absolute left-1/2 z-[190] w-max max-w-[220px] -translate-x-1/2 rounded-lg px-2.5 py-1.5 text-[10px] text-[var(--text-primary)] shadow-lg",
            side === "top" ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]",
          )}
        >
          {content}
        </motion.span>
      )}
    </span>
  );
}
