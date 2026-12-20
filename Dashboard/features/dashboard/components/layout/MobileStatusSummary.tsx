"use client";

import { useMemo } from "react";
import { isOutputSegmentType, useIoTStore } from "@/features/iot";
import { cn } from "@/lib/utils";

const numberFormat = new Intl.NumberFormat("fa-IR");

/**
 * Compact, sticky status strip for small screens: how many controllable outputs
 * are currently on. Read-only; it never issues device actions.
 */
export default function MobileStatusSummary({ className }: { className?: string }) {
  const segments = useIoTStore((s) => s.segments);

  const { total, active } = useMemo(() => {
    let totalCount = 0;
    let activeCount = 0;

    for (const segment of segments) {
      if (!isOutputSegmentType(segment.type)) continue;

      totalCount += 1;

      if (segment.state === true) activeCount += 1;
    }

    return { total: totalCount, active: activeCount };
  }, [segments]);

  if (total === 0) return null;

  const allOff = active === 0;

  return (
    <span
      aria-label={`وضعیت خانه: ${numberFormat.format(active)} از ${numberFormat.format(total)} روشن`}
      dir="rtl"
      className={cn(
        "inline-flex min-w-0 shrink-0 items-center gap-1.5 border-s border-sidebar-border/70 ps-2 text-[11px] font-medium text-text-secondary tabular-nums",
        className,
      )}
      role="status"
      aria-live="polite"
    >
      <span
        aria-hidden="true"
        className={cn("size-1.5 shrink-0 rounded-full", allOff ? "bg-text-muted" : "bg-accent3")}
      />
      <span className="truncate">
        {`${numberFormat.format(active)} از ${numberFormat.format(total)} روشن`}
      </span>
    </span>
  );
}
