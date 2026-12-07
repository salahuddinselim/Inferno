import { Minus, X } from "lucide-react";
import { FlameLogo } from "@/components/ui/FlameLogo";
import { dragRegionProps, windowControls } from "@/hooks/useWindowControls";

export function TitleBar() {
  return (
    <div
      {...dragRegionProps()}
      className="relative z-30 flex h-9 shrink-0 items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-sidebar)]/70 pl-4 backdrop-blur-xl"
    >
      <div className="flex items-center gap-2.5" {...dragRegionProps()}>
        <FlameLogo size={16} />
        <span className="text-[10px] font-semibold tracking-[0.2em] text-[var(--text-secondary)]" {...dragRegionProps()}>
          INFERNO
        </span>
      </div>
      <div className="flex h-full items-center" {...dragRegionProps()}>
        <button
          type="button"
          aria-label="Minimize window"
          onClick={() => void windowControls.minimize()}
          className="flex h-full w-11 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
          {...dragRegionProps()}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Close window"
          onClick={() => void windowControls.close()}
          className="flex h-full w-11 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--inferno-red)] hover:text-white"
          {...dragRegionProps()}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
