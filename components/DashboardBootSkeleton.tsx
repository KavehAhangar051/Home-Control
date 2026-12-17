import { LoaderCircle } from "@/components/ui/dashboard-direct-icons";
import { HousePlug } from "@/components/ui/hugeicons-groups/shell";
import { Skeleton } from "@/components/ui/skeleton";

const SIDEBAR_NAV_SLOTS = [0, 1, 2, 3, 4] as const;
const GROUP_CARD_SLOTS = [0, 1] as const;
const INNER_TILE_SLOTS = [0, 1] as const;

/**
 * Renders the initial application boot skeleton matching the exact RTL sidebar,
 * breadcrumb header, group-filter strip, concentric group/segment cards, and footer chrome.
 *
 * Built from the ReUI `Skeleton` primitives sized to the real chrome: sidebar list
 * rows, falling-width card title bars, `rounded-full` pill filters, and stat-like
 * segment tiles.
 */
export default function DashboardBootSkeleton() {
  return (
    <section
      dir="rtl"
      className="flex h-dvh w-full overflow-hidden bg-background text-foreground"
      aria-busy="true"
      aria-label="در حال بارگذاری داشبورد خانه هوشمند"
    >
      {/* Right Vertical Sidebar Skeleton */}
      <aside className="flex h-full w-16 shrink-0 flex-col justify-between border-e border-border bg-sidebar md:w-64">
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border px-2 md:px-3">
          <div className="flex min-w-0 flex-1 items-center justify-center gap-2.5 md:justify-start">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-accent4/40 bg-accent4-transparent text-accent4">
              <HousePlug aria-hidden="true" className="size-4" />
            </div>
            <span className="hidden truncate text-sm font-semibold text-sidebar-text md:block">
              خانه هوشمند
            </span>
          </div>
          <Skeleton className="hidden size-8 shrink-0 rounded-md border border-foreground/10 bg-foreground/12 md:block" />
        </div>

        <div className="flex flex-1 flex-col gap-2 px-2 py-3 md:px-3">
          {SIDEBAR_NAV_SLOTS.map((slot) => (
            <div
              key={slot}
              className={`flex h-10 items-center gap-3 rounded-lg px-2.5 ${
                slot === 0 ? "border border-foreground/12 bg-foreground/10" : "bg-transparent"
              }`}
            >
              <Skeleton className="size-5 shrink-0 rounded bg-foreground/18" />
              <Skeleton className="hidden h-3.5 flex-1 rounded bg-foreground/14 md:block" />
            </div>
          ))}
        </div>

        <div className="hidden h-14 shrink-0 items-center justify-between border-t border-border px-3 md:flex">
          <Skeleton className="h-4 w-16 rounded bg-foreground/14" />
          <Skeleton className="h-3.5 w-20 rounded bg-foreground/12" />
        </div>
      </aside>

      {/* Main Workspace Column Skeleton */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Breadcrumb + Centered Filter Strip + Calm Loading Status */}
        <header className="relative flex h-14 w-full shrink-0 items-center justify-between gap-3 border-b border-border bg-sidebar px-3 sm:px-4 md:px-8">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-sidebar-text md:hidden">خانه هوشمند</span>
            <div className="hidden items-center gap-2 md:flex">
              <Skeleton className="h-6 w-14 rounded-md border border-foreground/10 bg-foreground/14" />
              <span className="text-xs text-text-secondary">/</span>
              <Skeleton className="h-6 w-24 rounded-md border border-foreground/10 bg-foreground/18" />
            </div>
          </div>

          <div className="hidden items-center gap-2 lg:flex">
            <Skeleton className="h-6 w-16 rounded-lg border border-foreground/12 bg-foreground/10" />
            <Skeleton className="h-7 w-24 rounded-lg border border-foreground/15 bg-foreground/16" />
            <Skeleton className="h-6 w-16 rounded-lg border border-foreground/12 bg-foreground/10" />
          </div>

          <div
            role="status"
            aria-live="polite"
            className="flex shrink-0 items-center gap-2 text-xs font-medium text-text-secondary"
          >
            <LoaderCircle
              className="size-3.5 shrink-0 animate-spin text-accent3"
              aria-hidden="true"
            />
            <span>در حال بارگذاری…</span>
          </div>
        </header>

        {/* Concentric Group & Segment Card Skeleton Grid */}
        <main className="flex-1 overflow-hidden p-3 md:p-6 md:px-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {GROUP_CARD_SLOTS.map((groupSlot) => (
              <div
                key={groupSlot}
                className="flex flex-col rounded-3xl border border-foreground/12 bg-card sm:rounded-[28px]"
              >
                <div className="flex items-center justify-between border-b border-foreground/10 px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <Skeleton className="size-8 rounded-xl border border-foreground/10 bg-foreground/16" />
                    <div className="space-y-1.5">
                      <Skeleton className="h-3.5 w-24 rounded bg-foreground/20" />
                      <Skeleton className="h-2.5 w-14 rounded bg-foreground/14" />
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Skeleton className="h-7 w-14 rounded-lg border border-foreground/10 bg-foreground/14" />
                    <Skeleton className="size-7 rounded-lg border border-foreground/10 bg-foreground/12" />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 sm:gap-4 sm:p-4">
                  {INNER_TILE_SLOTS.map((tileSlot) => (
                    <div
                      key={tileSlot}
                      className="flex min-h-[108px] flex-col justify-between rounded-xl border border-foreground/12 bg-secondary/75 p-3.5"
                    >
                      <div className="flex items-center gap-2.5">
                        <Skeleton className="size-10 shrink-0 rounded-xl border border-foreground/10 bg-foreground/16" />
                        <Skeleton className="h-4 w-24 rounded bg-foreground/18" />
                      </div>

                      <div className="flex items-center justify-between pt-3">
                        <div className="flex items-center gap-2">
                          <Skeleton className="size-2 rounded-full bg-foreground/25" />
                          <Skeleton className="h-3 w-16 rounded bg-foreground/14" />
                        </div>
                        <Skeleton className="h-6 w-11 rounded-md border border-foreground/10 bg-foreground/16" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </main>

        {/* Bottom Footer Chrome Skeleton */}
        <footer className="flex h-14 w-full shrink-0 items-center justify-end border-t border-border bg-sidebar px-4 md:px-8">
          <Skeleton className="size-9 rounded-lg border border-foreground/12 bg-foreground/12" />
        </footer>
      </div>
    </section>
  );
}
