"use client";

import { Search, X } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import React from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import type { Segment } from "@/features/iot/hooks/store/types";
import { DURATION, EASE_DRAWER, EASE_OUT, EXIT_DURATION, SPRING_LAYOUT } from "@/lib/ease";
import { normalizePersianSearch } from "@/lib/persianText";
import { PresenceGate } from "@/lib/presence-gate";
import {
  PaletteGroupsSection,
  PaletteSegmentsSection,
  PaletteSymbolSection,
} from "./WorkflowPaletteSections";
import {
  CONTROL_ENTRIES,
  LOGIC_GATE_ENTRIES,
  type PaletteCategoryFilter,
} from "./workflowPaletteData";
import type { WorkflowPaletteDragPayload } from "./workflowTypes";

interface WorkflowPalettePanelProps {
  isOpen: boolean;
  onClose: () => void;
  segments: Segment[];
  groupsOrder: string[];
  animationsEnabled?: boolean;
  /** When true, renders as a docked panel inside ResizableSidebar instead of an absolute overlay drawer. */
  embedded?: boolean;
  onAddNode: (payload: WorkflowPaletteDragPayload) => void;
}

const PALETTE_TABS: ReadonlyArray<{ id: PaletteCategoryFilter; label: string }> = [
  { id: "all", label: "همه" },
  { id: "logic", label: "گیت و منطق" },
  { id: "groups", label: "گروه‌ها" },
  { id: "segments", label: "قطعات" },
];

export default function WorkflowPalettePanel({
  isOpen,
  onClose,
  segments,
  groupsOrder,
  animationsEnabled = true,
  embedded = false,
  onAddNode,
}: WorkflowPalettePanelProps) {
  const [query, setQuery] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<PaletteCategoryFilter>("all");
  const dashboardReduced = useDashboardReducedMotion();
  const shouldAnimateMotion = animationsEnabled && !dashboardReduced;
  const categoryPillLayoutId = React.useId();
  const normalizedQuery = normalizePersianSearch(query);

  const matchesSearch = React.useCallback(
    (fields: string[]) => {
      if (!normalizedQuery) return true;

      return fields.some((f) => normalizePersianSearch(f).includes(normalizedQuery));
    },
    [normalizedQuery],
  );

  const filteredGates = React.useMemo(
    () => LOGIC_GATE_ENTRIES.filter((item) => matchesSearch([item.title, ...item.searchKeywords])),
    [matchesSearch],
  );

  const filteredControls = React.useMemo(
    () => CONTROL_ENTRIES.filter((item) => matchesSearch([item.title, ...item.searchKeywords])),
    [matchesSearch],
  );

  const activeSegments = React.useMemo(
    () =>
      segments.filter(
        (seg) =>
          seg.type !== "placeholder" &&
          matchesSearch([seg.title, seg.group || "Test", seg.pin, `gpio ${seg.pin}`]),
      ),
    [segments, matchesSearch],
  );

  const groupCounts = React.useMemo(() => {
    const map = new Map<string, number>();

    for (const groupName of groupsOrder) map.set(groupName, 0);

    for (const seg of segments) {
      if (seg.type === "placeholder") continue;
      const key = seg.group || "Test";
      map.set(key, (map.get(key) ?? 0) + 1);
    }

    return map;
  }, [groupsOrder, segments]);

  const filteredGroups = React.useMemo(
    () => groupsOrder.filter((g) => matchesSearch([g, `گروه ${g}`, "group"])),
    [groupsOrder, matchesSearch],
  );

  const showCustomGroup = matchesSearch(["گروه سفارشی", "group"]);
  const showLogicSection = categoryFilter === "all" || categoryFilter === "logic";
  const showGroupsSection = categoryFilter === "all" || categoryFilter === "groups";
  const showSegmentsSection = categoryFilter === "all" || categoryFilter === "segments";

  const panelContent = (
    <>
      <div className="shrink-0 space-y-2.5 border-b border-border-color p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="truncate text-xs font-bold text-text-primary">کتابخانه قطعات و گیت‌ها</h2>

          <button
            type="button"
            onClick={onClose}
            aria-label="بستن کتابخانه گره‌ها"
            className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-[color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-secondary hover:text-text-primary active:scale-[0.96] motion-reduce:transition-none md:hidden"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="جستجو در کتابخانه گره‌ها"
            placeholder="جستجو..."
            className="h-8 w-full rounded-lg border border-border-color bg-bg-main ps-8 pe-7 text-[11px] text-text-primary outline-none transition-colors placeholder:text-text-muted focus:border-accent3 focus-visible:ring-2 focus-visible:ring-accent3/35"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="پاک کردن جستجو"
              className="absolute top-1/2 left-1.5 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-text-muted transition-colors hover:bg-secondary hover:text-text-primary"
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="دسته‌بندی گره‌ها"
          className="grid grid-cols-4 gap-1 rounded-lg bg-bg-main p-1"
        >
          {PALETTE_TABS.map((tab) => {
            const active = categoryFilter === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategoryFilter(tab.id)}
                className={`relative h-6 cursor-pointer truncate rounded-md px-1.5 text-[10px] font-semibold whitespace-nowrap transition-[color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.96] motion-reduce:transition-none ${
                  active ? "text-text-primary" : "text-text-muted hover:text-text-primary"
                }`}
              >
                {active && (
                  <m.span
                    layoutId={shouldAnimateMotion ? categoryPillLayoutId : undefined}
                    transition={SPRING_LAYOUT}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-md bg-card-bg-solid shadow-xs"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        data-canvas-scroll-area="true"
        className="custom-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto p-3"
      >
        {showLogicSection && (
          <>
            <PaletteSymbolSection
              title="گیت‌های منطقی"
              entries={filteredGates}
              monospaceTitle
              onAddNode={onAddNode}
            />
            <PaletteSymbolSection
              title="محرک‌ها و زمان‌بندی"
              entries={filteredControls}
              onAddNode={onAddNode}
            />
          </>
        )}

        {showGroupsSection && (
          <PaletteGroupsSection
            showCustomGroup={showCustomGroup}
            filteredGroups={filteredGroups}
            groupCounts={groupCounts}
            onAddNode={onAddNode}
          />
        )}

        {showSegmentsSection && (
          <PaletteSegmentsSection
            activeSegments={activeSegments}
            query={query}
            normalizedQuery={normalizedQuery}
            onAddNode={onAddNode}
          />
        )}
      </div>
    </>
  );

  if (embedded) {
    if (!isOpen) return null;

    return (
      <aside
        dir="rtl"
        aria-label="کتابخانه شماتیک گره‌ها"
        onPointerDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
        className="flex size-full min-h-0 min-w-0 flex-col bg-card-bg-solid"
      >
        {panelContent}
      </aside>
    );
  }

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <m.aside
          key="workflow-palette-drawer"
          dir="rtl"
          aria-label="کتابخانه شماتیک گره‌ها"
          initial={shouldAnimateMotion ? { opacity: 0, x: "-100%" } : false}
          animate={{
            opacity: 1,
            x: 0,
            transition: {
              duration: shouldAnimateMotion ? DURATION.standard : 0,
              ease: EASE_DRAWER,
            },
          }}
          exit={
            shouldAnimateMotion
              ? {
                  opacity: 0,
                  x: "-100%",
                  transition: {
                    duration: EXIT_DURATION.standard,
                    ease: EASE_OUT,
                  },
                }
              : { opacity: 0, transition: { duration: 0 } }
          }
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.stopPropagation()}
          className="absolute top-12 bottom-0 left-0 z-30 flex w-[288px] max-w-[86vw] flex-col border-r border-border-color bg-card-bg-solid shadow-xl"
        >
          <PresenceGate>
            {({ gate }) => (
              <div inert={gate.inert} style={gate.style} className="flex min-h-0 flex-1 flex-col">
                {panelContent}
              </div>
            )}
          </PresenceGate>
        </m.aside>
      )}
    </AnimatePresence>
  );
}
