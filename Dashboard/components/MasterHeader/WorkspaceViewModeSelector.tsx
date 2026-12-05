"use client";

import { Box, LayoutGrid, PanelsTopLeft, Workflow } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { WorkspaceDisplayMode } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";

interface ViewModeOption {
  id: WorkspaceDisplayMode;
  label: string;
  shortLabel: string;
  description: string;
  icon: typeof LayoutGrid;
}

const VIEW_MODE_OPTIONS: readonly ViewModeOption[] = [
  {
    id: "grid",
    label: "چیدمان ستونی",
    shortLabel: "ستونی",
    description: "نمایش کلاسیک گروه‌ها و قطعات با تنظیم تعداد ستون‌ها",
    icon: LayoutGrid,
  },
  {
    id: "trellis",
    label: "چیدمان آزاد",
    shortLabel: "آزاد",
    description: "پنجره‌های شناور، تب‌دار و مقیاس‌پذیر بدون محدودیت ستون",
    icon: PanelsTopLeft,
  },
  {
    id: "canvas",
    label: "شیت بوم",
    shortLabel: "شیت بوم",
    description: "بوم یکپارچه با قابلیت جابه‌جایی آزاد، تغییر اندازه و بزرگ‌نمایی لمسی",
    icon: Workflow,
  },
  {
    id: "spatial",
    label: "فضای سه‌بعدی",
    shortLabel: "سه‌بعدی",
    description: "محیط سه‌بعدی واقعی با زمین شبکه‌بندی‌شده، بدنه حجمی قطعات و دوربین پرسپکتیو",
    icon: Box,
  },
];

export default function WorkspaceViewModeSelector() {
  const displayMode = useIoTStore((s) => s.workspaceDisplayMode);
  const setDisplayMode = useIoTStore((s) => s.setWorkspaceDisplayMode);

  return (
    <Tabs
      value={displayMode}
      onValueChange={setDisplayMode}
      variant="pill"
      icons="selected"
      sound
      className="max-w-full"
    >
      <TabsList aria-label="فرم نمایش گروه‌ها و قطعات" className="bg-bg-main p-1 shadow-2xs">
        {VIEW_MODE_OPTIONS.map((option) => {
          const Icon = option.icon;

          return (
            <Tooltip key={option.id}>
              <TooltipTrigger
                render={
                  <TabsTrigger
                    value={option.id}
                    aria-label={option.label}
                    icon={<Icon className="size-3.5 shrink-0" aria-hidden="true" />}
                    className="min-h-8 px-2.5 py-1 text-xs font-semibold sm:px-3"
                  >
                    <span className="hidden sm:inline">{option.label}</span>
                    <span className="sm:hidden">{option.shortLabel}</span>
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
