import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Info, LoaderCircle, XCircle } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { useAppStore } from "@/stores/useAppStore";
import type { ToastMessage } from "@/types";
import { cn } from "@/utils";

export function LoadingState({ label = "Loading preview data…" }: { label?: string }) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border border-[var(--border-color)] bg-[var(--glass-bg)] backdrop-blur-xl">
      <LoaderCircle className="h-5 w-5 animate-spin text-[var(--flame-orange)]" />
      <p className="text-[12px] text-[var(--text-secondary)]">{label}</p>
    </div>
  );
}

export function ErrorState({ title = "Core Service unavailable", message, onRetry }: { title?: string; message?: string; onRetry?: () => void }) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-[rgba(var(--status-critical-rgb),0.2)] bg-[rgba(var(--status-critical-rgb),0.05)] p-6 text-center backdrop-blur-xl">
      <XCircle className="h-6 w-6 text-[var(--status-critical)]" />
      <p className="text-[13px] font-semibold text-[var(--text-primary)]">{title}</p>
      <p className="max-w-sm text-[11px] text-[var(--text-secondary)]">{message ?? "The INFERNO Core Service could not complete this request. Start the service and try again."}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-2 text-[11px] font-semibold text-[var(--flame-orange)] hover:underline">
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, message, icon, action }: { title: string; message?: string; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-dashed border-[var(--border-strong)] bg-[var(--glass-bg)] p-6 text-center backdrop-blur-xl">
      {icon && <div className="mb-1 text-[var(--text-tertiary)]">{icon}</div>}
      <p className="text-[13px] font-semibold text-[var(--text-primary)]">{title}</p>
      {message && <p className="max-w-sm text-[11px] text-[var(--text-secondary)]">{message}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

const toastIcons: Record<ToastMessage["variant"], ReactNode> = {
  success: <CheckCircle2 className="h-4 w-4 text-[var(--status-protected)]" />,
  info: <Info className="h-4 w-4 text-[var(--status-info)]" />,
  warning: <AlertTriangle className="h-4 w-4 text-[var(--status-warning)]" />,
  error: <XCircle className="h-4 w-4 text-[var(--status-critical)]" />,
};

function Toast({ toast }: { toast: ToastMessage }) {
  const dismiss = useAppStore((state) => state.dismissToast);
  useEffect(() => {
    const timer = window.setTimeout(() => dismiss(toast.id), 4_200);
    return () => window.clearTimeout(timer);
  }, [toast.id, dismiss]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 32, scale: 0.96 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 32, scale: 0.96 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="glass-strong pointer-events-auto flex w-[320px] items-start gap-3 rounded-[14px] p-3.5"
      role="status"
    >
      <span className="mt-0.5">{toastIcons[toast.variant]}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-semibold text-[var(--text-primary)]">{toast.title}</p>
        {toast.description && <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">{toast.description}</p>}
      </div>
      <button type="button" onClick={() => dismiss(toast.id)} aria-label="Dismiss notification" className="rounded p-0.5 text-[var(--text-tertiary)] hover:text-[var(--text-primary)]">
        <XCircle className="h-3.5 w-3.5" />
      </button>
    </motion.div>
  );
}

export function ToastViewport() {
  const toasts = useAppStore((state) => state.toasts);
  return (
    <div className="pointer-events-none fixed bottom-6 right-6 z-[200] flex flex-col items-end gap-2" aria-live="polite">
      <AnimatePresence>
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} />
        ))}
      </AnimatePresence>
    </div>
  );
}

export function ConfirmDialogHost() {
  const confirmations = useAppStore((state) => state.confirmations);
  const resolve = useAppStore((state) => state.resolveConfirmation);
  const current = confirmations[0];

  useEffect(() => {
    if (!current) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") resolve(current.id, false);
      if (event.key === "Enter") resolve(current.id, true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [current, resolve]);

  return (
    <AnimatePresence>
      {current && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[180] flex items-center justify-center bg-black/45 backdrop-blur-[3px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) resolve(current.id, false);
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.21, ease: [0.22, 1, 0.36, 1] }}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            className="glass-strong w-[400px] rounded-[20px] p-5"
          >
            <div className={cn("mb-3 flex h-9 w-9 items-center justify-center rounded-[11px]", current.tone === "danger" ? "bg-[rgba(var(--status-critical-rgb),0.12)] text-[var(--status-critical)]" : "bg-[var(--accent-tint)] text-[var(--flame-orange)]")}>
              <AlertTriangle className="h-4 w-4" />
            </div>
            <h2 id="confirm-title" className="text-[15px] font-semibold text-[var(--text-primary)]">{current.title}</h2>
            <p className="mt-2 text-[12px] leading-relaxed text-[var(--text-secondary)]">{current.message}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => resolve(current.id, false)} className="h-9 rounded-[var(--radius-control)] border border-[var(--border-color)] px-4 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--hover-surface)]">
                {current.cancelLabel ?? "Cancel"}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => resolve(current.id, true)}
                className={cn(
                  "h-9 rounded-[var(--radius-control)] px-4 text-[12px] font-semibold text-white",
                  current.tone === "danger" ? "bg-[var(--status-critical)]" : "bg-gradient-to-r from-[#F04444] to-[#FF6B35]",
                )}
              >
                {current.confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
