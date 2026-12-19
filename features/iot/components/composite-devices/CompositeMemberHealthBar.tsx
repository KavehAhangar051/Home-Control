"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  SlidersHorizontal,
  WifiOff,
  XCircle,
} from "@/components/ui/dashboard-direct-icons";
import type React from "react";
import { useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import type {
  CompositeDeviceHealthSummary,
  CompositeMemberHealthItem,
  CompositeMemberHealthStatus,
} from "@/features/iot/utils/compositeDevices";
import { cn } from "@/lib/utils";

interface CompositeMemberHealthBarProps {
  health: CompositeDeviceHealthSummary;
  hideMemberSegments: boolean;
  canEditHardware: boolean;
  onEditDevice: () => void;
  compact?: boolean;
}

const STOP_POINTER_DOWN = (event: React.PointerEvent<HTMLDivElement>) => {
  event.stopPropagation();
};

function renderStatusIcon(status: CompositeMemberHealthStatus, className: string) {
  switch (status) {
    case "ok":
      return <CheckCircle2 className={className} aria-hidden="true" />;
    case "offline":
      return <WifiOff className={className} aria-hidden="true" />;
    case "unconfigured":
      return <SlidersHorizontal className={className} aria-hidden="true" />;
    case "invalid":
      return <AlertTriangle className={className} aria-hidden="true" />;
    case "missing":
      return <XCircle className={className} aria-hidden="true" />;
  }
}

function getMemberBadgeClass(item: CompositeMemberHealthItem): string {
  if (item.tone === "error") {
    return "text-destructive";
  }

  if (item.tone === "warning") {
    return "text-warning";
  }

  return "text-success";
}

export default function CompositeMemberHealthBar({
  health,
  hideMemberSegments,
  canEditHardware,
  onEditDevice,
  compact = false,
}: CompositeMemberHealthBarProps) {
  const [expanded, setExpanded] = useState(false);

  if (health.totalCount === 0) return null;

  if (health.unhealthyCount === 0 && !hideMemberSegments) return null;

  const faultyMembers = health.members.filter((member) => member.status !== "ok");
  const isError = health.overallStatus === "error";
  const isWarning = health.overallStatus === "warning";

  const surfaceClass = isError
    ? "border-destructive/45 bg-destructive-soft"
    : isWarning
      ? "border-warning/45 bg-warning-soft"
      : "border-border-color/80 bg-bg-main/60";

  const headerTextClass = isError
    ? "text-destructive"
    : isWarning
      ? "text-warning"
      : "text-text-secondary";

  const statusIcon =
    health.overallStatus === "ok" ? (
      <CheckCircle2 className="size-3.5 shrink-0 text-success" aria-hidden="true" />
    ) : isError ? (
      <AlertTriangle className="size-3.5 shrink-0 text-destructive" aria-hidden="true" />
    ) : (
      <WifiOff className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
    );

  return (
    <div
      dir="rtl"
      onPointerDown={STOP_POINTER_DOWN}
      role={health.unhealthyCount > 0 ? "status" : undefined}
      className={cn(
        "mx-3 mb-2 rounded-xl border px-2.5 py-1.5 text-start text-[11px]",
        surfaceClass,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-label={`جزئیات سلامت اعضای تجهیز: ${health.headline}`}
          className="flex min-h-7 min-w-0 flex-1 cursor-pointer items-center justify-between gap-1.5 rounded-lg text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
        >
          <span
            className={cn(
              "inline-flex min-w-0 items-center gap-1.5 font-semibold",
              headerTextClass,
            )}
          >
            {statusIcon}
            <span className="truncate">{health.headline}</span>
          </span>
          <ChevronDown
            className={cn(
              "size-3.5 shrink-0 text-text-muted transition-transform duration-150",
              expanded && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>

        {canEditHardware && health.needsReconfiguration && (
          <button
            type="button"
            onClick={onEditDevice}
            className="min-h-7 shrink-0 cursor-pointer rounded-lg border border-border-color bg-card-bg-solid px-2 text-[11px] font-semibold text-text-primary transition-colors hover:border-accent3/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
          >
            تنظیم مجدد
          </button>
        )}
      </div>

      {/* Always highlight faulty members immediately so hidden-segment issues are obvious without expanding */}
      {!expanded && faultyMembers.length > 0 && (
        <ul
          aria-label="اعضای دارای خطا یا قطع ارتباط"
          className={cn(
            "mt-1.5 space-y-1 border-t border-border-color/40 pt-1.5",
            compact && "text-[10px]",
          )}
        >
          {faultyMembers.map((member) => (
            <li
              key={member.roleKey}
              className="flex items-center justify-between gap-2 text-[11px] leading-4"
            >
              <span className="min-w-0 truncate font-medium text-text-primary">
                {member.roleLabel}
                {member.status !== "missing" && member.segmentTitle !== member.roleLabel
                  ? ` (${member.segmentTitle})`
                  : ""}
              </span>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 font-semibold",
                  getMemberBadgeClass(member),
                )}
              >
                {renderStatusIcon(member.status, "size-3 shrink-0")}
                <span>{member.statusLabel}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      <AutoHeight deps={[expanded]}>
        {expanded && (
          <ul
            aria-label="وضعیت تک‌تک اعضای تجهیز ترکیبی"
            className="mt-1.5 space-y-1 border-t border-border-color/40 pt-1.5"
          >
            {health.members.map((member) => (
              <li
                key={member.roleKey}
                className="flex items-start justify-between gap-2 rounded-lg bg-card-bg-solid/70 px-2 py-1 text-[11px] leading-4"
              >
                <div className="min-w-0">
                  <span className="block truncate font-medium text-text-primary">
                    {member.roleLabel}
                    {member.status !== "missing" && member.segmentTitle !== member.roleLabel
                      ? ` · ${member.segmentTitle}`
                      : ""}
                  </span>
                  {!compact && (
                    <span className="block truncate text-[10px] text-text-muted">
                      {member.detail}
                    </span>
                  )}
                </div>
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 pt-0.5 font-semibold",
                    getMemberBadgeClass(member),
                  )}
                >
                  {renderStatusIcon(member.status, "size-3 shrink-0")}
                  <span>{member.statusLabel}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </AutoHeight>
    </div>
  );
}
