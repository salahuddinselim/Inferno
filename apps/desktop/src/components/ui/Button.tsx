import { motion } from "framer-motion";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { cn } from "@/utils";

type BaseProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children?: ReactNode;
  loading?: boolean;
};

function Spinner() {
  return (
    <span
      className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
      aria-hidden="true"
    />
  );
}

const micro = { duration: 0.16, ease: [0.22, 1, 0.36, 1] as const };

export function PrimaryButton({ children, className, loading, disabled, ...props }: BaseProps) {
  return (
    <motion.button
      whileHover={disabled || loading ? undefined : { y: -1 }}
      whileTap={disabled || loading ? undefined : { scale: 0.98 }}
      transition={micro}
      disabled={disabled || loading}
      className={cn(
        "inline-flex h-9 items-center justify-center gap-2 rounded-[var(--radius-control)] px-4 text-[12px] font-semibold",
        "bg-gradient-to-r from-[#F04444] to-[#FF6B35] text-white shadow-[0_8px_22px_rgba(240,68,68,0.24)]",
        "transition-[filter,box-shadow] duration-150 hover:brightness-110 hover:shadow-[0_10px_26px_rgba(240,68,68,0.32)]",
        "disabled:shadow-none",
        className,
      )}
      {...(props as ComponentProps<typeof motion.button>)}
    >
      {loading && <Spinner />}
      {children}
    </motion.button>
  );
}

export function SecondaryButton({ children, className, loading, disabled, ...props }: BaseProps) {
  return (
    <motion.button
      whileHover={disabled || loading ? undefined : { y: -1 }}
      whileTap={disabled || loading ? undefined : { scale: 0.98 }}
      transition={micro}
      disabled={disabled || loading}
      className={cn(
        "inline-flex h-9 items-center justify-center gap-2 rounded-[var(--radius-control)] px-4 text-[12px] font-medium",
        "glass-surface text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--hover-surface)]",
        className,
      )}
      {...(props as ComponentProps<typeof motion.button>)}
    >
      {loading && <Spinner />}
      {children}
    </motion.button>
  );
}

export function GhostButton({ children, className, disabled, ...props }: BaseProps) {
  return (
    <motion.button
      whileHover={disabled ? undefined : { backgroundColor: "var(--hover-surface)" }}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={micro}
      disabled={disabled}
      className={cn(
        "inline-flex h-8 items-center justify-center gap-2 rounded-[var(--radius-sm)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--text-primary)]",
        className,
      )}
      {...(props as ComponentProps<typeof motion.button>)}
    >
      {children}
    </motion.button>
  );
}

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  label: string;
  children: ReactNode;
  size?: "sm" | "md";
  active?: boolean;
}

export function IconButton({ label, children, className, size = "md", active, disabled, ...props }: IconButtonProps) {
  return (
    <motion.button
      type="button"
      aria-label={label}
      title={label}
      whileHover={disabled ? undefined : { scale: 1.05 }}
      whileTap={disabled ? undefined : { scale: 0.94 }}
      transition={micro}
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center rounded-[10px] border border-transparent text-[var(--text-secondary)]",
        "transition-colors duration-150 hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]",
        size === "sm" ? "h-7 w-7" : "h-9 w-9",
        active && "bg-[var(--accent-tint)] text-[var(--flame-orange)]",
        className,
      )}
      {...(props as ComponentProps<typeof motion.button>)}
    >
      {children}
    </motion.button>
  );
}
