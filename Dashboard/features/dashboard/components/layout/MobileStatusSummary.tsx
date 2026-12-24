"use client";

import { useMemo } from "react";
import { isOutputSegmentType, useIoTStore } from "@/features/iot";
import { cn } from "@/lib/utils";
import { createPersianNumberFormat } from "@/lib/localeFormat";

const numberFormat = createPersianNumberFormat();

interface MobileStatusSummaryProps {
  className?: string;
  /** `divider` keeps the leading border for the desktop breadcrumb; `bare` is for the mobile title block. */
  variant?: "divider" | "bare";
}

/**
 * Compact, sticky status strip for small screens: how many controllable outputs
 * are currently on. Read-only; it never issues device actions.
 */
export default function MobileStatusSummary({
  className,
  variant = "divider",
}: MobileStatusSummaryProps) {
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
        "inline-flex min-w-0 shrink-0 items-center gap-1.5 text-micro font-medium tabular-nums",
        variant === "divider"
          ? "border-s border-sidebar-border/70 ps-2 text-text-secondary"
          : "text-sidebar-muted",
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
