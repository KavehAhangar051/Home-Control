import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { WorkspaceDisplayMode } from "@/features/iot/hooks/store/types";

const DEFAULT_CANVAS_DOT_GRID_STYLE = {
  backgroundImage: "radial-gradient(circle, var(--border-color) 1.25px, transparent 1.25px)",
  backgroundSize: "16px 16px",
  backgroundPosition: "-8px -8px",
} as const;

interface WorkspaceSkeletonProps {
  groupsCols?: number;
  mode?: WorkspaceDisplayMode;
}

const SEGMENT_TILE_SLOTS = [1, 2] as const;
const GRID_GROUP_SLOTS = [1, 2, 3] as const;

/**
 * ReUI Card/Stats skeleton sized to a real segment tile: leading icon and label
 * bar above a caption line and trailing action.
 */
function SegmentCardSkeleton() {
  return (
    <div className="flex min-h-[108px] min-w-0 flex-col justify-between rounded-xl border border-border-color bg-card-bg-solid p-3.5 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <Skeleton className="size-9 shrink-0 rounded-xl bg-text-muted/15" />
          <Skeleton className="h-4 w-24 rounded bg-text-muted/20" />
        </div>
        <Skeleton className="size-5 rounded-md bg-text-muted/15" />
      </div>

      <div className="flex items-center justify-between pt-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <Skeleton className="size-2 rounded-full bg-text-muted/30" />
          <Skeleton className="h-3 w-16 rounded bg-text-muted/15" />
        </div>
        <Skeleton className="h-6 w-11 rounded-md bg-text-muted/20" />
      </div>
    </div>
  );
}

function CanvasModeSkeleton() {
  return (
    <section
      dir="rtl"
      style={DEFAULT_CANVAS_DOT_GRID_STYLE}
      aria-busy="true"
      aria-label="در حال بارگذاری بوم آزاد"
      className="relative flex size-full min-h-[480px] flex-1 flex-col justify-between overflow-hidden bg-bg-main p-6 md:p-10"
    >
      <div className="grid max-w-4xl grid-cols-1 gap-8 md:grid-cols-2">
        {[0, 1].map((nodeIdx) => (
          <div
            key={nodeIdx}
            className="flex flex-col rounded-2xl border border-border-color bg-card-bg-solid"
          >
            <div className="flex items-center justify-between rounded-t-2xl border-b border-border-color bg-card-hover-bg/65 px-4 py-2">
              <div className="flex items-center gap-2">
                <Skeleton className="size-4 rounded bg-text-muted/20" />
                <Skeleton className="size-7 rounded-lg bg-text-muted/15" />
                <div className="space-y-1">
                  <Skeleton className="h-3.5 w-20 rounded bg-text-muted/20" />
                  <Skeleton className="h-2.5 w-14 rounded bg-text-muted/15" />
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Skeleton className="h-7 w-14 rounded-lg bg-text-muted/15" />
                <Skeleton className="size-7 rounded-lg bg-text-muted/15" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2">
              {SEGMENT_TILE_SLOTS.map((slot) => (
                <SegmentCardSkeleton key={slot} />
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Bottom Floating Canvas Chrome Bar Skeleton */}
      <div className="mx-auto flex items-center gap-2 rounded-xl border border-border-color bg-card-bg-solid/90 px-3 py-1.5">
        <Skeleton className="h-7 w-28 rounded-lg bg-text-muted/15" />
        <Skeleton className="h-7 w-16 rounded-lg bg-text-muted/15" />
        <Skeleton className="h-7 w-20 rounded-lg bg-text-muted/15" />
      </div>
    </section>
  );
}

function TrellisModeSkeleton() {
  return (
    <section
      dir="rtl"
      aria-busy="true"
      aria-label="در حال بارگذاری چیدمان شبکه‌ای"
      className="grid size-full min-h-[460px] flex-1 grid-cols-1 gap-3 md:grid-cols-2"
    >
      {[0, 1].map((paneIdx) => (
        <div
          key={paneIdx}
          className="flex flex-col overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid"
        >
          <div className="flex h-10 items-center justify-between border-b border-border-color bg-card-hover-bg/60 px-3">
            <div className="flex items-center gap-2">
              <Skeleton className="size-6 rounded-lg bg-text-muted/20" />
              <Skeleton className="h-3.5 w-24 rounded bg-text-muted/20" />
            </div>
            <Skeleton className="h-6 w-14 rounded-lg bg-text-muted/15" />
          </div>
          <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2">
            {SEGMENT_TILE_SLOTS.map((slot) => (
              <SegmentCardSkeleton key={slot} />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function SpatialModeSkeleton() {
  return (
    <section
      dir="rtl"
      aria-busy="true"
      aria-label="در حال بارگذاری فضای سه‌بعدی"
      className="relative flex size-full min-h-[480px] flex-1 flex-col items-center justify-between overflow-hidden bg-bg-main p-6 md:p-10"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 opacity-35"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--border-color) 1px, transparent 1px), linear-gradient(to bottom, var(--border-color) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
          transform: "perspective(560px) rotateX(62deg) scale(1.45)",
          transformOrigin: "center bottom",
        }}
      />

      <div className="relative z-10 my-auto grid w-full max-w-3xl grid-cols-1 gap-6 sm:grid-cols-3">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="flex flex-col rounded-2xl border border-border-color bg-card-bg-solid p-3.5"
          >
            <div className="mb-3 flex items-center justify-between border-b border-border-color/60 pb-2">
              <Skeleton className="h-3 w-16 rounded bg-text-muted/20" />
              <Skeleton className="size-5 rounded-md bg-text-muted/15" />
            </div>
            <SegmentCardSkeleton />
          </div>
        ))}
      </div>

      <div className="relative z-10 mx-auto flex items-center gap-2 rounded-2xl border border-border-color bg-card-bg-solid/95 px-3 py-1.5 shadow-md">
        <Skeleton className="h-7 w-24 rounded-lg bg-text-muted/15" />
        <Skeleton className="h-7 w-20 rounded-lg bg-text-muted/15" />
        <Skeleton className="h-7 w-16 rounded-lg bg-text-muted/15" />
      </div>
    </section>
  );
}

/**
 * Renders an element-matched workspace skeleton aligned to the active layout mode
 * (columnar grid, trellis split-pane, infinite dot-grid canvas, or 3D spatial floor).
 *
 * Every placeholder is a ReUI `Skeleton` sized to the workspace chrome it replaces.
 */
export default function WorkspaceSkeleton({
  groupsCols = 2,
  mode = "grid",
}: WorkspaceSkeletonProps) {
  if (mode === "spatial") {
    return <SpatialModeSkeleton />;
  }

  if (mode === "canvas") {
    return <CanvasModeSkeleton />;
  }

  if (mode === "trellis") {
    return <TrellisModeSkeleton />;
  }

  return (
    <div dir="rtl" className="workspace-groups" data-columns={groupsCols}>
      {GRID_GROUP_SLOTS.map((groupId) => (
        <div key={groupId} className="@container/group bezel-shell max-md:portrait:!basis-full">
          <Card className="relative w-full !gap-0 !rounded-[calc(1.25rem-1px-0.375rem)] !border !border-border-color !bg-card-bg !p-0 !shadow-none !ring-0">
            <div className="flex w-full items-center justify-between gap-2 border-b border-border-color bg-card-hover-bg px-3 py-fluid-xs @md/group:px-fluid-sm">
              <div className="flex min-w-0 items-center gap-2.5">
                <Skeleton className="size-8 shrink-0 rounded-lg bg-text-muted/20" />
                <Skeleton className="h-4 w-24 rounded bg-text-muted/20" />
                <Skeleton className="h-4 w-10 rounded bg-text-muted/15" />
              </div>
              <div className="flex items-center gap-1.5">
                <Skeleton className="h-7 w-14 rounded-lg bg-text-muted/15" />
                <Skeleton className="size-7 rounded-lg bg-text-muted/15" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-fluid-xs p-3 @sm/group:grid-cols-2 @md/group:p-fluid-sm">
              {SEGMENT_TILE_SLOTS.map((segId) => (
                <SegmentCardSkeleton key={segId} />
              ))}
            </div>
          </Card>
        </div>
      ))}
    </div>
  );
}
