import { motion } from "framer-motion";
import { cn } from "@/utils";

interface ProtectionToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  loading?: boolean;
  size?: "md" | "lg";
  label?: string;
}

export function ProtectionToggle({ checked, onChange, disabled, loading, size = "md", label = "Toggle protection" }: ProtectionToggleProps) {
  const width = size === "lg" ? 58 : 44;
  const height = size === "lg" ? 32 : 25;
  const knob = height - 6;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled || loading}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex shrink-0 items-center rounded-full transition-colors duration-200",
        disabled && "opacity-50",
      )}
      style={{
        width,
        height,
        background: checked
          ? "linear-gradient(90deg, #F04444, #FF6B35)"
          : "var(--track-color)",
        boxShadow: checked ? "0 6px 18px rgba(240,68,68,0.28)" : "inset 0 1px 3px rgba(0,0,0,0.18)",
      }}
    >
      <motion.span
        layout
        transition={{ type: "spring", stiffness: 520, damping: 34 }}
        className="absolute left-[3px] flex items-center justify-center rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.24)]"
        style={{ width: knob, height: knob, x: checked ? width - knob - 6 : 0 }}
      >
        {loading && (
          <span className="h-2 w-2 animate-spin rounded-full border border-[#F04444] border-t-transparent" />
        )}
      </motion.span>
    </button>
  );
}
