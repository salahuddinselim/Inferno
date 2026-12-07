import type { GlassOpacity } from "@/types";

interface GlassSliderProps {
  value: GlassOpacity;
  onChange: (value: GlassOpacity) => void;
  label?: string;
}

const steps: GlassOpacity[] = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8];

export function GlassSlider({ value, onChange, label = "Glass Transparency" }: GlassSliderProps) {
  const index = steps.indexOf(value);
  return (
    <div className="w-full">
      <div className="mb-3 flex items-center justify-between">
        <label htmlFor="glass-opacity" className="text-[12px] font-medium text-[var(--text-primary)]">
          {label}
        </label>
        <span className="rounded-md bg-[var(--hover-surface)] px-2 py-0.5 text-mono text-[11px] text-[var(--text-secondary)]">
          {Math.round(value * 100)}%
        </span>
      </div>
      <input
        id="glass-opacity"
        type="range"
        min={0}
        max={6}
        step={1}
        value={index < 0 ? 3 : index}
        onChange={(event) => onChange(steps[Number(event.target.value)] ?? 0.6)}
        className="inferno-range w-full"
        aria-valuetext={`${Math.round(value * 100)} percent`}
      />
      <div className="mt-2 flex justify-between px-0.5 text-mono text-[9px] text-[var(--text-tertiary)]">
        {steps.map((step) => (
          <span key={step}>{Math.round(step * 100)}</span>
        ))}
      </div>
    </div>
  );
}
