import { useId } from "react";
import { cn } from "@/utils";

interface FlameLogoProps {
  size?: number;
  monochrome?: boolean;
  className?: string;
  title?: string;
}

/** Original INFERNO flame emblem. Vector so it stays sharp from 16px to app-icon size. */
export function FlameLogo({ size = 28, monochrome = false, className, title = "INFERNO" }: FlameLogoProps) {
  const id = useId().replace(/:/g, "");
  const outer = `flame-outer-${id}`;
  const inner = `flame-inner-${id}`;
  const core = `flame-core-${id}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", className)}
      role="img"
      aria-label={title}
    >
      {!monochrome && (
        <defs>
          <linearGradient id={outer} x1="18" y1="8" x2="46" y2="58" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FF6B35" />
            <stop offset="0.52" stopColor="#F04444" />
            <stop offset="1" stopColor="#C93434" />
          </linearGradient>
          <linearGradient id={inner} x1="24" y1="18" x2="42" y2="54" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFAA45" />
            <stop offset="1" stopColor="#FF6B35" />
          </linearGradient>
          <linearGradient id={core} x1="30" y1="32" x2="34" y2="54" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFD79A" />
            <stop offset="1" stopColor="#FFAA45" />
          </linearGradient>
        </defs>
      )}
      <path
        d="M32 3C37 15 50 20 50 34C50 46 42 56 32 61C22 56 14 46 14 34C14 26 19 21 22 16C24 23 27 26 30 28C29 20 30 10 32 3Z"
        fill={monochrome ? "currentColor" : `url(#${outer})`}
      />
      <path
        d="M47 12C53 20 56 27 56 36C56 45 51 52 45 56C49 47 49 35 46 23C47 19 47 15 47 12Z"
        fill={monochrome ? "currentColor" : `url(#${outer})`}
        opacity={monochrome ? 0.75 : 0.92}
      />
      <path
        d="M32 18C36 26 43 30 43 39C43 47 38 53 32 56C26 53 21 47 21 39C21 32 26 28 28 23C29 28 31 30 32 32C32 27 31 22 32 18Z"
        fill={monochrome ? "var(--bg-app)" : `url(#${inner})`}
      />
      <path
        d="M32 32C35 37 38 40 38 45C38 49 35 52 32 54C29 52 26 49 26 45C26 40 29 37 31 33L32 32Z"
        fill={monochrome ? "currentColor" : `url(#${core})`}
      />
    </svg>
  );
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex flex-col leading-none">
      <span className="text-[13px] font-semibold tracking-[0.22em] text-[var(--text-primary)]">INFERNO</span>
      {!compact && (
        <span className="mt-1 text-[8px] font-medium tracking-[0.18em] text-[var(--text-tertiary)]">
          PROTECT EVERY CONNECTION
        </span>
      )}
    </div>
  );
}
