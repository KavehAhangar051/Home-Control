const DEFAULT_CANVAS_DOT_GRID_STYLE = {
  backgroundImage: "radial-gradient(circle, var(--border-color) 1.25px, transparent 1.25px)",
  backgroundSize: "16px 16px",
  backgroundPosition: "-8px -8px",
} as const;

const FORM_ROW_SLOTS = [0, 1, 2] as const;
const LIST_ITEM_SLOTS = [0, 1, 2, 3] as const;
const WORKFLOW_NODE_SLOTS = [0, 1] as const;

/**
 * Matches settings and creation form panels (header, labeled input rows, action footer).
 */
export function FormPanelSkeleton() {
  return (
    <div
      dir="rtl"
      aria-busy="true"
      className="space-y-fluid-md rounded-xl border border-border-color bg-card-bg p-fluid-md"
    >
      <div className="grid grid-cols-1 gap-fluid-sm sm:grid-cols-2">
        {FORM_ROW_SLOTS.map((slot) => (
          <div key={slot} className="space-y-fluid-xs">
            <div className="h-3.5 w-24 rounded bg-text-muted/20 animate-pulse" />
            <div className="h-10 w-full rounded-lg border border-border-color bg-bg-main/70 animate-pulse" />
          </div>
        ))}
      </div>

      <div className="flex items-center justify-end gap-fluid-xs border-t border-border-color pt-fluid-sm">
        <div className="h-9 w-28 rounded-lg bg-text-muted/20 animate-pulse" />
      </div>
    </div>
  );
}

/**
 * Matches segment and automation management lists (toolbar + stacked item cards).
 */
export function ListPanelSkeleton() {
  return (
    <div dir="rtl" aria-busy="true" className="space-y-fluid-sm">
      <div className="flex items-center justify-between gap-fluid-xs">
        <div className="h-9 w-48 rounded-lg border border-border-color bg-bg-main/70 animate-pulse" />
        <div className="h-7 w-20 rounded-md bg-text-muted/15 animate-pulse" />
      </div>

      {LIST_ITEM_SLOTS.map((slot) => (
        <div
          key={slot}
          className="flex items-center justify-between gap-fluid-sm rounded-xl border border-border-color bg-card-bg-solid p-fluid-sm"
        >
          <div className="flex min-w-0 items-center gap-fluid-sm">
            <div className="size-9 shrink-0 rounded-xl bg-text-muted/20 animate-pulse" />
            <div className="min-w-0 space-y-fluid-unit">
              <div className="h-3.5 w-28 max-w-full rounded bg-text-muted/20 animate-pulse" />
              <div className="h-3 w-40 max-w-full rounded bg-text-muted/15 animate-pulse" />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="h-6 w-11 rounded-md bg-text-muted/20 animate-pulse" />
            <div className="size-7 rounded-lg bg-text-muted/15 animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Matches the outer WorkspaceSection header and body when lazily loading a sub-section.
 */
export function WorkspaceSectionSkeleton() {
  return (
    <section
      dir="rtl"
      aria-busy="true"
      className="mx-auto w-full max-w-5xl space-y-fluid-sm text-start"
    >
      <header className="flex items-center gap-fluid-sm border-b border-border-color pb-fluid-sm">
        <div className="hidden size-12 shrink-0 rounded-xl border border-border-color bg-card-bg animate-pulse md:block" />
        <div className="flex min-w-0 flex-col gap-fluid-unit">
          <div className="hidden h-4 w-24 rounded bg-text-muted/15 animate-pulse md:block" />
          <div className="h-7.5 w-48 max-w-full rounded bg-text-muted/20 animate-pulse sm:h-9 lg:h-10" />
        </div>
      </header>

      <FormPanelSkeleton />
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
          <div className="h-8 w-24 rounded-lg bg-text-muted/20 animate-pulse" />
          <div className="h-8 w-32 rounded-lg bg-text-muted/15 animate-pulse" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-8 w-20 rounded-lg bg-text-muted/15 animate-pulse" />
          <div className="h-8 w-20 rounded-lg bg-text-muted/20 animate-pulse" />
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
                <div className="h-3.5 w-24 rounded bg-text-muted/20 animate-pulse" />
                <div className="h-3.5 w-10 rounded bg-text-muted/15 animate-pulse" />
              </div>
              <div className="space-y-2.5 p-3">
                <div className="flex items-center gap-2">
                  <div className="size-8 rounded-lg bg-text-muted/20 animate-pulse" />
                  <div className="space-y-1">
                    <div className="h-3.5 w-24 rounded bg-text-muted/20 animate-pulse" />
                    <div className="h-2.5 w-16 rounded bg-text-muted/15 animate-pulse" />
                  </div>
                </div>
                <div className="h-7 w-full rounded-lg bg-text-muted/15 animate-pulse" />
              </div>
            </div>
          ))}
        </div>

        <div className="mx-auto h-9 w-48 rounded-2xl border border-border-color bg-card-bg-solid/90 animate-pulse" />
      </div>
    </section>
  );
}
