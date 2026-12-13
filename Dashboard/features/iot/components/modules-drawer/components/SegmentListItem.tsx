"use client";

import React from "react";
import { DEFAULT_DUST_OPTIONS, preloadDissolve, useDissolve } from "@/components/dissolve/dust";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { getSegmentIcon } from "@/features/iot/utils/icons";
import type { Segment } from "../core/types";

interface SegmentListItemProps {
  seg: Segment;
  pinLabel: string;
  groupLabel: string;
  categoryLabel: string;
  specLabel: string;
  compositeTitles?: readonly string[];
  onRemoveSegment: (id: string) => void;
}

export default function SegmentListItem({
  seg,
  pinLabel,
  groupLabel,
  categoryLabel,
  specLabel,
  compositeTitles,
  onRemoveSegment,
}: SegmentListItemProps) {
  const { ref, dissolving, dissolve } = useDissolve<HTMLDivElement>();
  const showSpecLabel = specLabel !== categoryLabel;

  const handleConfirmDelete = async () => {
    await dissolve(DEFAULT_DUST_OPTIONS);
    onRemoveSegment(seg.id);
  };

  return (
    <li className="min-w-0">
      <Card
        ref={ref}
        style={{ opacity: dissolving ? 0 : 1, pointerEvents: dissolving ? "none" : undefined }}
        className="group relative flex min-w-0 flex-row items-start justify-between gap-3 !rounded-xl !border-border-color !bg-bg-main/70 !p-3.5 text-right shadow-none transition-[border-color,background-color] duration-150 focus-within:!border-accent3/45 md:hover:!border-accent3/45 md:hover:!bg-card-hover-bg/70"
      >
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border-color bg-card-bg-solid text-accent3 transition-colors duration-150 group-hover:border-accent3/35 group-hover:bg-accent3/10">
            {React.createElement(getSegmentIcon(seg.icon), {
              className: "size-4",
              strokeWidth: 1.75,
              "aria-hidden": true,
            })}
          </span>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
              <h3 className="heading-item min-w-0 break-words">{seg.title}</h3>
              <span className="inline-flex min-h-6 shrink-0 items-center rounded-md border border-accent3/25 bg-accent3/10 px-2 text-xs font-medium text-accent3">
                {categoryLabel}
              </span>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs leading-5">
              <span
                dir={seg.type === "placeholder" ? "rtl" : "ltr"}
                className="inline-flex min-h-7 items-center rounded-lg border border-border-color bg-card-bg-solid px-2.5 font-mono font-medium tabular-nums text-text-secondary"
              >
                {pinLabel}
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg bg-card-bg-solid/70 px-2.5 text-text-secondary">
                گروه {groupLabel}
              </span>
              {seg.extraGroups && seg.extraGroups.length > 0 && (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-accent3/25 bg-accent3/10 px-2.5 text-accent3">
                  +{seg.extraGroups.length} گروه دیگر: {seg.extraGroups.join("، ")}
                </span>
              )}
            </div>

            {showSpecLabel && (
              <p className="break-words text-xs leading-5 text-text-secondary">{specLabel}</p>
            )}

            {compositeTitles && compositeTitles.length > 0 && (
              <p className="break-words text-xs font-medium leading-5 text-accent3">
                عضو تجهیز ترکیبی: {compositeTitles.join("، ")}
              </p>
            )}
          </div>
        </div>

        <div className="shrink-0 max-sm:absolute max-sm:end-3 max-sm:top-3 max-sm:z-20">
          <DeleteButton
            size="default"
            resetAfter={0}
            onStatusChange={(status) => {
              if (status === "armed") {
                preloadDissolve({ immediate: true });
              }
            }}
            onConfirm={handleConfirmDelete}
            label={`حذف ${seg.title}`}
            classNames={{ confirmation: "shadow-md ring-1 ring-border/80" }}
          />
        </div>
      </Card>
    </li>
  );
}
