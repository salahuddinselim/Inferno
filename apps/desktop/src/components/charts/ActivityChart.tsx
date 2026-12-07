import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ActivityPoint, ActivityRange } from "@/types";
import { useTheme } from "@/components/ui/ThemeProvider";
import { SegmentedControl } from "@/components/ui/Inputs";

interface ActivityChartProps {
  data: ActivityPoint[];
  range: ActivityRange;
  onRangeChange: (range: ActivityRange) => void;
  height?: number;
}

const rangeOptions: Array<{ value: ActivityRange; label: string }> = [
  { value: "1h", label: "1h" },
  { value: "24h", label: "24h" },
  { value: "7d", label: "7d" },
];

export function ActivityChart({ data, range, onRangeChange, height = 140 }: ActivityChartProps) {
  const { isDark } = useTheme();
  const grid = isDark ? "rgba(255,255,255,0.07)" : "rgba(20,20,30,0.07)";
  const axis = isDark ? "#71717a" : "#8b8b95";

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-4 text-[10px] text-[var(--text-tertiary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-info)]" /> Requests
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--flame-orange)]" /> Blocked
          </span>
        </div>
        <SegmentedControl value={range} options={rangeOptions} onChange={onRangeChange} label="Activity time range" />
      </div>
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 6, left: -22, bottom: 0 }}>
            <defs>
              <linearGradient id="requestsFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#4D9BE8" stopOpacity={isDark ? 0.28 : 0.22} />
                <stop offset="100%" stopColor="#4D9BE8" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="blockedFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FF6B35" stopOpacity={isDark ? 0.26 : 0.2} />
                <stop offset="100%" stopColor="#FF6B35" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={grid} strokeDasharray="3 5" vertical={false} />
            <XAxis dataKey="label" stroke={axis} tickLine={false} axisLine={false} tick={{ fontSize: 9, fill: axis }} interval="preserveStartEnd" minTickGap={26} />
            <YAxis stroke={axis} tickLine={false} axisLine={false} tick={{ fontSize: 9, fill: axis }} width={44} />
            <Tooltip
              cursor={{ stroke: "rgba(255,107,53,0.45)", strokeDasharray: "3 3" }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                return (
                  <div className="glass-strong rounded-[11px] px-3 py-2 text-[11px]">
                    <p className="mb-1 font-medium text-[var(--text-primary)]">{label}</p>
                    {payload.map((entry) => (
                      <p key={String(entry.dataKey)} className="flex items-center justify-between gap-6 text-[var(--text-secondary)]">
                        <span>{entry.name}</span>
                        <span className="text-mono text-[var(--text-primary)]">{Number(entry.value ?? 0).toLocaleString()}</span>
                      </p>
                    ))}
                  </div>
                );
              }}
            />
            <Area type="monotone" dataKey="requests" name="Requests" stroke="#4D9BE8" strokeWidth={1.8} fill="url(#requestsFill)" isAnimationActive={false} dot={false} activeDot={{ r: 3, strokeWidth: 0 }} />
            <Area type="monotone" dataKey="blocked" name="Blocked" stroke="#FF6B35" strokeWidth={1.8} fill="url(#blockedFill)" isAnimationActive={false} dot={false} activeDot={{ r: 3, strokeWidth: 0 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
