"use client";

import React from "react";
import { DEFAULT_DUST_OPTIONS, preloadDissolve, useDissolve } from "@/components/dissolve/dust";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import type { Segment } from "@/features/iot/hooks/store/types";
import { getSegmentIcon } from "@/features/iot/utils/icons";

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
  const isPlaceholder = seg.type === "placeholder";
  const primaryCategoryLabel = isPlaceholder ? specLabel : categoryLabel;
  const showSpecLabel = !isPlaceholder && specLabel !== categoryLabel;
  const hasExtraGroups = Boolean(seg.extraGroups && seg.extraGroups.length > 0);
  const hasCompositeTitles = Boolean(compositeTitles && compositeTitles.length > 0);
  const hasDetails = showSpecLabel || hasExtraGroups || hasCompositeTitles;

  const handleConfirmDelete = async () => {
    await dissolve(DEFAULT_DUST_OPTIONS);
    onRemoveSegment(seg.id);
  };

  return (
    <li className="min-w-0 [content-visibility:auto] [contain-intrinsic-size:auto_112px]">
      <Card
        ref={ref}
        style={{ opacity: dissolving ? 0 : 1, pointerEvents: dissolving ? "none" : undefined }}
        className="group relative flex min-w-0 flex-col !gap-2.5 !rounded-xl !border-border-color !bg-bg-main/70 !p-3.5 text-start shadow-none [contain:layout_style_paint] transition-[border-color,background-color] duration-150 focus-within:!border-accent3/45 md:hover:!border-accent3/45 md:hover:!bg-card-hover-bg/70"
      >
        {/* Row 1: Header — Icon + Title + Delete action */}
        <div className="flex min-w-0 items-start justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border-color bg-card-bg-solid text-accent3 transition-colors duration-150 group-hover:border-accent3/35 group-hover:bg-accent3/10">
              {React.createElement(getSegmentIcon(seg.icon), {
                className: "size-4",
                strokeWidth: 1.75,
                "aria-hidden": true,
              })}
            </span>
            <div className="flex min-h-10 min-w-0 flex-1 items-center">
              <h3 className="heading-item min-w-0 flex-1 break-words leading-snug">{seg.title}</h3>
            </div>
          </div>

          <div className="relative -my-0.5 flex min-h-11 w-10 shrink-0 items-center justify-end">
            <DeleteButton
              size="sm"
              resetAfter={0}
              onStatusChange={(status) => {
                if (status === "armed") {
                  preloadDissolve({ immediate: true });
                }
              }}
              onConfirm={handleConfirmDelete}
              label={`حذف ${seg.title}`}
              className="absolute end-0 top-1/2 z-30 -translate-y-1/2"
              classNames={{
                root: "bg-card-bg-solid shadow-md ring-1 ring-border-color",
                tile: "after:absolute after:-inset-1.5 after:content-['']",
                confirmation: "bg-card-bg-solid shadow-md ring-1 ring-border/80",
              }}
            />
          </div>
        </div>

        {/* Row 2: Primary metadata — Category, Pin (non-placeholder), Group */}
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs leading-5">
          <span className="inline-flex min-h-6 max-w-full items-center rounded-md bg-accent3/10 px-2 py-0.5 font-medium text-accent3">
            {primaryCategoryLabel}
          </span>

          {!isPlaceholder && (
            <span
              dir="ltr"
              className="inline-flex min-h-6 max-w-full items-center rounded-md bg-card-bg-solid px-2 py-0.5 font-mono font-medium tabular-nums text-text-primary/90 ring-1 ring-inset ring-border-color/60"
            >
              {pinLabel}
            </span>
          )}

          <span className="inline-flex min-h-6 max-w-full items-center rounded-md bg-card-bg-solid/55 px-2 py-0.5 text-text-secondary">
            گروه {groupLabel}
          </span>
        </div>

        {/* Row 3: Supplementary details — Specs, Extra groups, Composite devices */}
        {hasDetails && (
          <div className="mt-1.5 min-w-0 space-y-1 border-t border-border-color/45 pt-2 text-xs leading-5 text-text-secondary">
            {showSpecLabel && <p className="min-w-0 break-words">{specLabel}</p>}

            {hasExtraGroups && seg.extraGroups && (
              <p className="min-w-0 break-words">
                <span className="font-medium text-text-primary/80">
                  +{seg.extraGroups.length} گروه دیگر:
                </span>{" "}
                {seg.extraGroups.join("، ")}
              </p>
            )}

            {hasCompositeTitles && compositeTitles && (
              <p className="min-w-0 break-words text-accent3">
                <span className="font-medium">عضو تجهیز ترکیبی:</span> {compositeTitles.join("، ")}
              </p>
            )}
          </div>
        )}
      </Card>
    </li>
  );
}
