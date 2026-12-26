import { Skeleton } from "@/components/ui/skeleton";

const DEFAULT_CANVAS_DOT_GRID_STYLE = {
  backgroundImage: "radial-gradient(circle, var(--border-color) 1.25px, transparent 1.25px)",
  backgroundSize: "16px 16px",
  backgroundPosition: "-8px -8px",
} as const;

const LIST_ITEM_SLOTS = [0, 1, 2] as const;
const PROFILE_STAT_SLOTS = [0, 1, 2] as const;
const PROFILE_DETAIL_SLOTS = [0, 1, 2, 3] as const;
const TABLE_ROW_SLOTS = [0, 1, 2, 3] as const;
const STAT_CARD_SLOTS = [0, 1, 2] as const;
const WORKFLOW_NODE_SLOTS = [0, 1] as const;

/**
 * ReUI Form skeleton: a stack of label bars over full-width input bars, closed by
 * one shorter button bar. Matches settings and creation form panels.
 */
export function FormPanelSkeleton() {
  return (
    <div
      dir="rtl"
      aria-busy="true"
      className="space-y-fluid-md rounded-xl border border-border-color bg-card-bg p-fluid-md"
    >
      <div className="flex flex-col gap-fluid-sm">
        {[0, 1].map((slot) => (
          <div key={slot} className="flex flex-col gap-fluid-xs">
            <Skeleton className="h-4 w-24 rounded bg-text-muted/20" />
            <Skeleton className="h-10 w-full rounded-lg border border-border-color bg-bg-main/70" />
          </div>
        ))}
      </div>

      <div className="flex items-center justify-end gap-fluid-xs border-t border-border-color pt-fluid-sm">
        <Skeleton className="h-10 w-24 rounded-lg bg-text-muted/20" />
      </div>
    </div>
  );
}

/**
 * ReUI List With Actions skeleton: a titled list with a header button bar over
 * three divided rows of circular avatar, two text lines, and a trailing action.
 * Matches segment and automation management lists.
 */
export function ListPanelSkeleton() {
  return (
    <div
      dir="rtl"
      aria-busy="true"
      className="rounded-xl border border-border-color bg-card-bg p-fluid-md"
    >
      <div className="flex items-center justify-between gap-fluid-xs pb-fluid-sm">
        <Skeleton className="h-5 w-32 rounded bg-text-muted/20" />
        <Skeleton className="h-9 w-24 rounded-lg bg-text-muted/20" />
      </div>

      <div className="divide-y divide-border-color">
        {LIST_ITEM_SLOTS.map((slot) => (
          <div key={slot} className="flex items-center gap-fluid-sm py-fluid-sm">
            <Skeleton className="size-10 shrink-0 rounded-full bg-text-muted/20" />
            <div className="min-w-0 flex-1 space-y-fluid-unit">
              <Skeleton className="h-4 w-[180px] max-w-full rounded bg-text-muted/20" />
              <Skeleton className="h-3.5 w-[120px] max-w-full rounded bg-text-muted/15" />
            </div>
            <Skeleton className="size-8 shrink-0 rounded-lg bg-text-muted/15" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * ReUI Avatar Info skeleton for the section header (circular avatar beside two
 * falling-width text bars) above a ReUI Form body.
 */
export function WorkspaceSectionSkeleton() {
  return (
    <section
      dir="rtl"
      aria-busy="true"
      className="mx-auto w-full max-w-7xl space-y-fluid-sm text-start"
    >
      <header className="flex items-center gap-fluid-sm border-b border-border-color pb-fluid-sm">
        <Skeleton className="hidden size-12 shrink-0 rounded-full bg-text-muted/20 md:block" />
        <div className="flex min-w-0 flex-col gap-fluid-unit">
          <Skeleton className="h-4 w-[250px] max-w-full rounded bg-text-muted/20" />
          <Skeleton className="h-4 w-[200px] max-w-full rounded bg-text-muted/15" />
        </div>
      </header>

      <FormPanelSkeleton />
    </section>
  );
}

/**
 * ReUI Profile Page skeleton: a profile card with an 80px avatar, name lines and
 * three stat pairs, above a details card of four label and value rows.
 */
export function ProfilePageSkeleton() {
  return (
    <section
      dir="rtl"
      aria-busy="true"
      aria-label="در حال بارگذاری پروفایل"
      className="mx-auto w-full max-w-7xl space-y-fluid-sm text-start"
    >
      <div className="rounded-xl border border-border-color bg-card-bg p-fluid-md">
        <div className="flex flex-col items-center gap-fluid-sm text-center">
          <Skeleton className="size-20 shrink-0 rounded-full bg-text-muted/20" />
          <div className="flex flex-col items-center gap-fluid-unit">
            <Skeleton className="h-5 w-[180px] max-w-full rounded bg-text-muted/20" />
            <Skeleton className="h-4 w-[120px] max-w-full rounded bg-text-muted/15" />
          </div>
          <div className="flex items-start justify-center gap-fluid-md pt-fluid-xs">
            {PROFILE_STAT_SLOTS.map((slot) => (
              <div key={slot} className="flex flex-col items-center gap-fluid-unit">
                <Skeleton className="h-3 w-12 rounded bg-text-muted/15" />
                <Skeleton className="h-5 w-14 rounded bg-text-muted/20" />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border-color bg-card-bg p-fluid-md">
        <div className="divide-y divide-border-color">
          {PROFILE_DETAIL_SLOTS.map((slot) => (
            <div key={slot} className="flex items-center justify-between gap-fluid-sm py-fluid-sm">
              <Skeleton className="h-4 w-24 rounded bg-text-muted/15" />
              <Skeleton className="h-4 w-40 max-w-full rounded bg-text-muted/20" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * ReUI Data Table skeleton: a three column header row with a bottom border over
 * four body rows laid out with flex divs. Matches user management tables.
 */
export function DataTableSkeleton() {
  return (
    <section
      dir="rtl"
      aria-busy="true"
      aria-label="در حال بارگذاری جدول داده‌ها"
      className="mx-auto w-full max-w-7xl rounded-xl border border-border-color bg-card-bg p-fluid-md"
    >
      <div className="flex items-center gap-fluid-sm border-b border-border-color pb-fluid-sm">
        <Skeleton className="h-4 w-32 rounded bg-text-muted/20" />
        <Skeleton className="h-4 w-24 rounded bg-text-muted/20" />
        <Skeleton className="ms-auto h-4 w-16 rounded bg-text-muted/20" />
      </div>

      <div className="divide-y divide-border-color">
        {TABLE_ROW_SLOTS.map((slot) => (
          <div key={slot} className="flex items-center gap-fluid-sm py-fluid-sm">
            <Skeleton className="h-4 w-32 max-w-full rounded bg-text-muted/20" />
            <Skeleton className="h-4 w-24 max-w-full rounded bg-text-muted/15" />
            <Skeleton className="ms-auto h-8 w-16 rounded-lg bg-text-muted/15" />
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * ReUI Stats Row skeleton: a row of metric cards, each a small label bar over a
 * tall value bar and a caption line. Matches dashboard analytics summaries.
 */
export function StatsRowSkeleton() {
  return (
    <section
      dir="rtl"
      aria-busy="true"
      aria-label="در حال بارگذاری آمار"
      className="mx-auto w-full max-w-7xl text-start"
    >
      <div className="grid grid-cols-1 gap-fluid-sm sm:grid-cols-3">
        {STAT_CARD_SLOTS.map((slot) => (
          <div
            key={slot}
            className="flex flex-col gap-fluid-xs rounded-xl border border-border-color bg-card-bg p-fluid-md"
          >
            <Skeleton className="h-3 w-16 rounded bg-text-muted/15" />
            <Skeleton className="h-9 w-24 rounded bg-text-muted/20" />
            <Skeleton className="h-3 w-20 rounded bg-text-muted/15" />
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Matches the n8n WorkflowStudio header toolbar, left palette rail, dot-grid plane, and sample node cards.
 */
export function WorkflowStudioSkeleton() {
  return (
    <section
      dir="rtl"
      aria-busy="true"
      aria-label="در حال بارگذاری استودیوی گردش کار"
      className="relative flex size-full min-h-[480px] flex-1 flex-col overflow-hidden bg-bg-main"
    >
      {/* Top Workflow Header Bar Skeleton */}
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border-color bg-card-bg-solid px-3">
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-24 rounded-lg bg-text-muted/20" />
          <Skeleton className="h-8 w-32 rounded-lg bg-text-muted/15" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-20 rounded-lg bg-text-muted/15" />
          <Skeleton className="h-8 w-20 rounded-lg bg-text-muted/20" />
        </div>
      </div>

      {/* Dot-grid Studio Surface + Node Silhouettes */}
      <div
        style={DEFAULT_CANVAS_DOT_GRID_STYLE}
        className="relative flex flex-1 flex-col justify-between overflow-hidden p-6 md:p-10"
      >
        <div className="flex flex-wrap items-start gap-10">
          {WORKFLOW_NODE_SLOTS.map((slot) => (
            <div
              key={slot}
              className="relative w-60 rounded-2xl border border-border-color bg-card-bg-solid shadow-sm"
            >
              <div className="flex h-8 items-center justify-between rounded-t-2xl border-b border-border-color/70 bg-secondary/70 px-3">
                <Skeleton className="h-3.5 w-24 rounded bg-text-muted/20" />
                <Skeleton className="h-3.5 w-10 rounded bg-text-muted/15" />
              </div>
              <div className="space-y-2.5 p-3">
                <div className="flex items-center gap-2">
                  <Skeleton className="size-8 rounded-lg bg-text-muted/20" />
                  <div className="space-y-1">
                    <Skeleton className="h-3.5 w-24 rounded bg-text-muted/20" />
                    <Skeleton className="h-2.5 w-16 rounded bg-text-muted/15" />
                  </div>
                </div>
                <Skeleton className="h-7 w-full rounded-lg bg-text-muted/15" />
              </div>
            </div>
          ))}
        </div>

        <Skeleton className="mx-auto h-9 w-48 rounded-2xl border border-border-color bg-card-bg-solid/90" />
      </div>
    </section>
  );
}
