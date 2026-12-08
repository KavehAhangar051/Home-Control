"use client";

import { Folder, Layers } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { useDashboardReadiness } from "@/features/dashboard/context/DashboardContext";
import SkeletonLoader from "./SkeletonLoader";
import type { GroupFilterSelectorProps } from "./types";

export default function GroupFilterSelector({
  groupsOrder,
  selectedGroupFilter,
  setSelectedGroupFilter,
  isCompact = false,
}: GroupFilterSelectorProps) {
  const isFullyReady = useDashboardReadiness();

  if (!isFullyReady) {
    return <SkeletonLoader isCompact={isCompact} />;
  }

  if (groupsOrder.length === 0) return null;

  const selectedIndex =
    selectedGroupFilter === null ? -1 : groupsOrder.indexOf(selectedGroupFilter);

  const activeValue = selectedIndex >= 0 ? `group:${selectedIndex}` : "all";

  const handleValueChange = (nextValue: string) => {
    if (nextValue === "all") {
      setSelectedGroupFilter(null);

      return;
    }

    const parsedIndex = Number.parseInt(nextValue.replace("group:", ""), 10);

    if (Number.isFinite(parsedIndex) && parsedIndex >= 0 && parsedIndex < groupsOrder.length) {
      setSelectedGroupFilter(groupsOrder[parsedIndex] ?? null);
    }
  };

  return (
    <Tabs
      value={activeValue}
      onValueChange={handleValueChange}
      variant="pill"
      icons="selected"
      sound
      className={
        isCompact
          ? "pointer-events-auto max-w-[min(34rem,calc(100vw-28rem))]"
          : "pointer-events-auto mb-2 max-w-full"
      }
    >
      <TabsList
        aria-label="فیلتر گروه"
        className={isCompact ? "bg-bg-main p-0.5 shadow-2xs" : "bg-bg-main p-1 shadow-xs"}
      >
        <TabsTrigger
          value="all"
          icon={<Layers className="size-3 shrink-0" aria-hidden="true" />}
          className={
            isCompact
              ? "min-h-7 px-2.5 py-1 text-xs font-semibold"
              : "min-h-9 px-3.5 py-1.5 text-xs font-semibold"
          }
        >
          همه گروه‌ها
        </TabsTrigger>

        {groupsOrder.map((group, index) => {
          const label = group || "گروه بدون نام";

          return (
            <TabsTrigger
              key={`group:${group}`}
              value={`group:${index}`}
              icon={<Folder className="size-3 shrink-0" aria-hidden="true" />}
              className={
                isCompact
                  ? "min-h-7 max-w-36 px-2.5 py-1 text-xs font-semibold"
                  : "min-h-9 max-w-44 px-3.5 py-1.5 text-xs font-semibold"
              }
            >
              <span className="truncate">{label}</span>
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
}
