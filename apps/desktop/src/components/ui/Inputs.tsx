import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { cn } from "@/utils";

export function SearchInput({
  value,
  onChange,
  placeholder = "Search…",
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-tertiary)]" />
      <input
        type="search"
        name={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border-color)] bg-[var(--glass-bg)] pl-9 pr-8 text-[12px] text-[var(--text-primary)] outline-none backdrop-blur-md placeholder:text-[var(--text-tertiary)] focus:border-[rgba(var(--inferno-red-rgb),0.5)]"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

export interface DropdownOption {
  value: string;
  label: string;
}

export function FilterDropdown({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className={cn("relative", className)}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((current) => !current)}
        className={cn(
          "flex h-9 min-w-[132px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-color)] bg-[var(--glass-bg)] px-3 text-[12px] text-[var(--text-primary)] backdrop-blur-md transition-colors hover:bg-[var(--hover-surface)]",
          open && "border-[rgba(var(--inferno-red-rgb),0.42)]",
        )}
      >
        <span className="truncate">{selected?.label ?? label}</span>
        <ChevronDown className={cn("h-3.5 w-3.5 text-[var(--text-tertiary)] transition-transform duration-200", open && "rotate-180")} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="listbox"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="glass-strong absolute right-0 z-50 mt-2 max-h-64 min-w-[168px] overflow-y-auto rounded-[14px] p-1.5"
          >
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={option.value === value}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-[9px] px-2.5 py-2 text-left text-[12px] transition-colors hover:bg-[var(--hover-surface)]",
                  option.value === value ? "text-[var(--flame-orange)]" : "text-[var(--text-secondary)]",
                )}
              >
                {option.label}
                {option.value === value && <Check className="h-3.5 w-3.5" />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-200",
        disabled && "opacity-50",
      )}
      style={{ background: checked ? "linear-gradient(90deg,#F04444,#FF6B35)" : "var(--track-color)" }}
    >
      <motion.span
        layout
        transition={{ type: "spring", stiffness: 540, damping: 34 }}
        className="absolute left-[3px] top-[3px] h-4 w-4 rounded-full bg-white shadow-sm"
        style={{ x: checked ? 16 : 0 }}
      />
    </button>
  );
}

export function TextField({
  label,
  hint,
  error,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label?: string; hint?: string; error?: string }) {
  return (
    <label className={cn("block", className)}>
      {label && <span className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]">{label}</span>}
      <input
        {...props}
        className={cn(
          "h-9 w-full rounded-[var(--radius-control)] border border-[var(--border-color)] bg-[var(--glass-bg)] px-3 text-[12px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-tertiary)] focus:border-[rgba(var(--inferno-red-rgb),0.5)]",
          error && "border-[var(--status-critical)]",
        )}
      />
      {(hint ?? error) && (
        <span className={cn("mt-1 block text-[10px]", error ? "text-[var(--status-critical)]" : "text-[var(--text-tertiary)]")}>
          {error ?? hint}
        </span>
      )}
    </label>
  );
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  label?: string;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-[10px] border border-[var(--border-color)] bg-[var(--glass-bg)] p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            "relative rounded-[8px] px-2.5 py-1 text-[11px] font-medium transition-colors duration-150",
            value === option.value ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
          )}
        >
          {value === option.value && (
            <motion.span
              layoutId={`segment-${label ?? "control"}`}
              className="absolute inset-0 rounded-[8px] bg-[var(--hover-surface)] shadow-sm"
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            />
          )}
          <span className="relative z-10">{option.label}</span>
        </button>
      ))}
    </div>
  );
}
