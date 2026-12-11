"use client";

import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { Toggle } from "@/components/ui/toggle";
import GroupColsSelector from "@/components/MasterHeader/GroupColsSelector";
import WorkspaceViewModeSelector from "@/components/MasterHeader/WorkspaceViewModeSelector";
import { useIoTStore } from "@/features/iot";
import { usePreferencesStore } from "@/features/iot";
import HeaderSettingsContent from "../header-settings/HeaderSettingsContent";

interface LayoutSectionProps {
  headerTitle: string;
  setHeaderTitle: (val: string) => void;
}

export default function LayoutSection({ headerTitle, setHeaderTitle }: LayoutSectionProps) {
  const workspaceDisplayMode = useIoTStore((s) => s.workspaceDisplayMode);
  const setOpenSegmentMenuId = useIoTStore((s) => s.setOpenSegmentMenuId);
  const showSegmentSettingsMenus = usePreferencesStore((s) => s.showSegmentSettingsMenus);
  const setShowSegmentSettingsMenus = usePreferencesStore((s) => s.setShowSegmentSettingsMenus);

  const handleSegmentMenusChange = (enabled: boolean) => {
    setShowSegmentSettingsMenus(enabled);

    if (!enabled) setOpenSegmentMenuId(null);
  };

  return (
    <div className="space-y-fluid-md text-start" dir="rtl">
      <div className="space-y-fluid-xs">
        <h2 className="heading-panel">چیدمان فضای کار</h2>

        <div className="flex flex-col gap-fluid-xs rounded-lg border border-border-color bg-card-bg-solid p-fluid-sm @xl/settings-card:flex-row @xl/settings-card:items-center @xl/settings-card:justify-between">
          <div className="min-w-0">
            <span className="text-xs font-medium text-text-primary">حالت نمایش فضا</span>
            <p className="mt-0.5 text-xs text-text-muted">
              ستونی، پنجره‌های آزاد، شیت بوم یا فضای سه‌بعدی
            </p>
          </div>

          <div className="min-w-0 max-w-full shrink-0">
            <WorkspaceViewModeSelector />
          </div>
        </div>

        {workspaceDisplayMode === "grid" && (
          <div className="flex flex-col gap-fluid-xs rounded-lg border border-border-color bg-card-bg-solid p-fluid-sm @xl/settings-card:flex-row @xl/settings-card:items-center @xl/settings-card:justify-between">
            <span className="text-xs font-medium text-text-primary">تعداد ستون گروه‌ها</span>

            <div className="min-w-0 max-w-full shrink-0">
              <GroupColsSelector />
            </div>
          </div>
        )}

        <Toggle
          variant="outline"
          pressed={showSegmentSettingsMenus}
          onPressedChange={handleSegmentMenusChange}
          aria-label="نمایش منوهای تنظیمات سگمنت"
          className={`switch-toggle h-auto min-h-16 flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-right transition-[background-color,border-color] duration-150 ${
            showSegmentSettingsMenus
              ? "border-accent3 bg-card-hover-bg"
              : "border-border-color bg-card-bg hover:bg-card-hover-bg"
          }`}
        >
          <span className="min-w-0 flex-1 space-y-1 text-right">
            <span
              className={`block font-sans text-xs font-medium leading-5 transition-colors duration-150 ${
                showSegmentSettingsMenus ? "text-accent3" : "text-text-primary"
              }`}
            >
              نمایش منوهای تنظیمات سگمنت
            </span>
            <span className="block font-sans text-xs leading-relaxed text-text-secondary">
              دکمه‌های تنظیمات را روی کارت‌های سگمنت نمایش می‌دهد
            </span>
          </span>
          <GrainToggleEffect
            value={showSegmentSettingsMenus}
            size="sm"
            onColor="var(--accent3)"
            offColor="var(--bg-main)"
            className="shrink-0"
          />
        </Toggle>
      </div>

      <div className="rounded-lg border border-border-color bg-card-bg-solid p-fluid-sm">
        <HeaderSettingsContent headerTitle={headerTitle} setHeaderTitle={setHeaderTitle} />
      </div>
    </div>
  );
}
