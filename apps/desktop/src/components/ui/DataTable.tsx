import type { ReactNode } from "react";
import { cn } from "@/utils";

export interface DataColumn<T> {
  key: string;
  header: string;
  width?: string;
  align?: "left" | "right";
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: DataColumn<T>[];
  data: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
  className?: string;
  compact?: boolean;
}

export function DataTable<T>({
  columns,
  data,
  rowKey,
  loading,
  error,
  onRetry,
  emptyTitle = "Nothing here yet",
  emptyMessage,
  onRowClick,
  className,
  compact,
}: DataTableProps<T>) {
  return (
    <div className={cn("overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-color)] bg-[var(--glass-bg)] backdrop-blur-xl", className)}>
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-[var(--border-color)]">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                style={{ width: column.width }}
                className={cn(
                  "px-4 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]",
                  compact ? "py-2.5" : "py-3",
                  column.align === "right" && "text-right",
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading &&
            Array.from({ length: 5 }, (_, index) => (
              <tr key={`skeleton-${index}`} className="border-b border-[var(--border-color)] last:border-0">
                {columns.map((column) => (
                  <td key={column.key} className={cn("px-4", compact ? "py-2.5" : "py-3")}>
                    <span className="block h-3 animate-pulse rounded bg-[var(--hover-surface)]" style={{ width: `${45 + ((index * 13) % 40)}%` }} />
                  </td>
                ))}
              </tr>
            ))}

          {!loading && error && (
            <tr>
              <td colSpan={columns.length} className="px-4 py-12 text-center">
                <p className="text-[12px] font-medium text-[var(--text-primary)]">Could not load this data</p>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">The preview service did not respond.</p>
                {onRetry && (
                  <button type="button" onClick={onRetry} className="mt-3 text-[11px] font-semibold text-[var(--flame-orange)] hover:underline">
                    Try again
                  </button>
                )}
              </td>
            </tr>
          )}

          {!loading && !error && data.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="px-4 py-12 text-center">
                <p className="text-[12px] font-medium text-[var(--text-primary)]">{emptyTitle}</p>
                {emptyMessage && <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{emptyMessage}</p>}
              </td>
            </tr>
          )}

          {!loading && !error &&
            data.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  "border-b border-[var(--border-color)] last:border-0 transition-colors duration-150",
                  onRowClick && "cursor-pointer hover:bg-[var(--hover-surface)]",
                )}
              >
                {columns.map((column) => (
                  <td key={column.key} className={cn("px-4 text-[12px] text-[var(--text-secondary)]", compact ? "py-2.5" : "py-3", column.align === "right" && "text-right")}>
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
