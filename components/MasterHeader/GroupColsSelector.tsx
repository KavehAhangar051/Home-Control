"use client";

import { Columns2, Columns3, Rows2 } from "@/components/ui/dashboard-direct-icons";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";

interface GroupColsOption {
  cols: 1 | 2 | 3;
  label: string;
  description: string;
  icon: typeof Rows2;
}

const GROUP_COLS_OPTIONS: readonly GroupColsOption[] = [
  {
    cols: 1,
    label: "۱",
    description: "نمایش گروه‌ها در ۱ ستون",
    icon: Rows2,
  },
  {
    cols: 2,
    label: "۲",
    description: "نمایش گروه‌ها در ۲ ستون",
    icon: Columns2,
  },
  {
    cols: 3,
    label: "۳",
    description: "نمایش گروه‌ها در ۳ ستون",
    icon: Columns3,
  },
];

export default function GroupColsSelector() {
  const groupsCols = useIoTStore((s) => s.groupsCols);
  const setGroupsCols = useIoTStore((s) => s.setGroupsCols);
  const selectedGroupFilter = useIoTStore((s) => s.selectedGroupFilter);
  const setSelectedGroupFilter = useIoTStore((s) => s.setSelectedGroupFilter);

  const handleSelectCols = (nextValue: string) => {
    const cols: 1 | 2 | 3 = nextValue === "1" ? 1 : nextValue === "2" ? 2 : 3;

    setGroupsCols(cols);

    if (selectedGroupFilter && cols > 1) {
      setSelectedGroupFilter(null);
    }
  };

  return (
    <Tabs
      value={String(groupsCols)}
      onValueChange={handleSelectCols}
      variant="pill"
      icons="selected"
      sound
      className="w-full min-w-0 @xl/settings-card:w-auto"
    >
      <TabsList
        aria-label="تعداد ستون گروه‌های داشبورد"
        className="grid w-full min-w-0 max-w-full grid-cols-3 bg-bg-main p-1 shadow-2xs"
      >
        {GROUP_COLS_OPTIONS.map((option) => {
          const Icon = option.icon;

          return (
            <Tooltip key={option.cols}>
              <TooltipTrigger
                render={
                  <TabsTrigger
                    value={String(option.cols)}
                    aria-label={option.description}
                    icon={
                      <Icon
                        className="hidden min-[360px]:inline-block size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    }
                    className="min-h-11 w-full min-w-0 max-w-full justify-center gap-0.5 min-[360px]:gap-1 overflow-hidden px-1 py-1 text-[11px] min-[360px]:text-xs font-semibold tabular-nums"
                  >
                    <span className="truncate">{option.label} ستون</span>
                  </TabsTrigger>
                }
              />
              <TooltipContent>{option.description}</TooltipContent>
            </Tooltip>
          );
        })}
      </TabsList>
    </Tabs>
  );
}
