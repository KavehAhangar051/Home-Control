"use client";

import { useMemo } from "react";
import { useIoTStore } from "@/features/iot";
import { isOutputSegmentType } from "@/features/iot/utils/outputDevice";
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
    <section
      aria-label="خلاصه وضعیت خانه"
      dir="rtl"
      className={cn(
        "sticky top-0 z-20 flex min-h-11 w-full items-center justify-between gap-3 border-b border-sidebar-border bg-sidebar-bg/95 px-3 py-2 backdrop-blur-md md:hidden",
        className,
      )}
    >
      <span className="text-sm font-semibold text-sidebar-text">وضعیت خانه</span>
      <span
        className="inline-flex min-h-8 items-center gap-2 rounded-full border border-border-color bg-card-bg px-3 text-xs font-medium text-text-secondary tabular-nums"
        role="status"
        aria-live="polite"
      >
        <span
          aria-hidden="true"
          className={cn("size-2 rounded-full", allOff ? "bg-text-muted" : "bg-accent3")}
        />
        {`${numberFormat.format(active)} از ${numberFormat.format(total)} روشن`}
      </span>
    </section>
  );
}
