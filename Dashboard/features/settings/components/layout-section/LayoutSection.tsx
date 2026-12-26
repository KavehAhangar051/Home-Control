"use client";

import { GrainToggleEffect } from "@/components/dissolve/toggle";
import GroupColsSelector from "@/components/MasterHeader/GroupColsSelector";
import WorkspaceViewModeSelector from "@/components/MasterHeader/WorkspaceViewModeSelector";
import { Toggle } from "@/components/ui/toggle";
import { useIoTStore, usePreferencesStore } from "@/features/iot";
import HeaderSettingsContent from "../header-settings/HeaderSettingsContent";
import PwaInstallAction from "../ota-section/PwaInstallAction";
import WakeLockToggle from "./WakeLockToggle";

interface LayoutSectionProps {
  headerTitle: string;
  setHeaderTitle: (val: string) => void;
  showInstallFallback?: boolean;
}

export default function LayoutSection({
  headerTitle,
  setHeaderTitle,
  showInstallFallback = false,
}: LayoutSectionProps) {
  const workspaceDisplayMode = useIoTStore((s) => s.workspaceDisplayMode);
  const setOpenSegmentMenuId = useIoTStore((s) => s.setOpenSegmentMenuId);
  const showSegmentSettingsMenus = usePreferencesStore((s) => s.showSegmentSettingsMenus);
  const setShowSegmentSettingsMenus = usePreferencesStore((s) => s.setShowSegmentSettingsMenus);
  const dragDropLockEnabled = usePreferencesStore((s) => s.dragDropLockEnabled);
  const setDragDropLockEnabled = usePreferencesStore((s) => s.setDragDropLockEnabled);
  const swipeGroupNavigationEnabled = usePreferencesStore((s) => s.swipeGroupNavigationEnabled);
  const setSwipeGroupNavigationEnabled = usePreferencesStore(
    (s) => s.setSwipeGroupNavigationEnabled,
  );

  const handleSegmentMenusChange = (enabled: boolean) => {
    setShowSegmentSettingsMenus(enabled);

    if (!enabled) setOpenSegmentMenuId(null);
  };

  return (
    <div className="space-y-fluid-md text-start" dir="rtl">
      <div className="space-y-fluid-xs">
        <h2 className="heading-panel">چیدمان فضای کار</h2>

        <div className="min-w-0 space-y-fluid-sm">
          <div className="min-w-0 space-y-1">
            <h3 className="heading-group">حالت نمایش فضای کار</h3>
            <p className="text-xs leading-5 text-text-secondary">
              نمای مناسب برای کار با گروه‌ها و قطعات را انتخاب کن.
            </p>
          </div>
          <WorkspaceViewModeSelector />
        </div>

        {workspaceDisplayMode === "grid" && (
          <>
            <div className="flex min-w-0 flex-col items-stretch gap-fluid-xs rounded-lg border border-border-color bg-card-bg-solid p-fluid-sm @xl/settings-card:flex-row @xl/settings-card:items-center @xl/settings-card:justify-between">
              <span className="text-xs font-medium text-text-primary">تعداد ستون گروه‌ها</span>

              <div className="w-full min-w-0 @xl/settings-card:w-auto">
                <GroupColsSelector />
              </div>
            </div>

            <Toggle
              variant="outline"
              pressed={swipeGroupNavigationEnabled}
              onPressedChange={setSwipeGroupNavigationEnabled}
              aria-label="جابجایی بین گروه‌ها با کشیدن افقی"
              className={`switch-toggle flex h-auto min-h-16 w-full min-w-0 flex-col items-stretch gap-2 whitespace-normal rounded-xl border p-3 text-start transition-[background-color,border-color] duration-150 ${
                swipeGroupNavigationEnabled
                  ? "border-accent3 bg-card-hover-bg"
                  : "border-border-color bg-card-bg hover:bg-card-hover-bg"
              }`}
            >
              <span className="flex min-w-0 w-full items-center justify-between gap-3">
                <span
                  className={`min-w-0 flex-1 break-words font-sans text-sm font-semibold leading-5 ${
                    swipeGroupNavigationEnabled ? "text-accent3" : "text-text-primary"
                  }`}
                >
                  جابجایی بین گروه‌ها با کشیدن افقی
                </span>
                <GrainToggleEffect
                  value={swipeGroupNavigationEnabled}
                  size="sm"
                  onColor="var(--accent3)"
                  offColor="var(--bg-main)"
                  className="shrink-0"
                />
              </span>
              <span className="block w-full break-words font-sans text-xs leading-relaxed text-text-secondary">
                با کشیدن افقی در نمای شبکه‌ای موبایل، فیلتر گروه به گروه بعدی یا قبلی می‌رود. این
                قابلیت به‌طور پیش‌فرض خاموش است.
              </span>
            </Toggle>

            <Toggle
              variant="outline"
              pressed={dragDropLockEnabled}
              onPressedChange={setDragDropLockEnabled}
              aria-label="قفل کشیدن و رها کردن المان‌ها و گروه‌ها"
              className={`switch-toggle flex h-auto min-h-16 w-full min-w-0 flex-col items-stretch gap-2 whitespace-normal rounded-xl border p-3 text-start transition-[background-color,border-color] duration-150 ${
                dragDropLockEnabled
                  ? "border-accent3 bg-card-hover-bg"
                  : "border-border-color bg-card-bg hover:bg-card-hover-bg"
              }`}
            >
              <span className="flex min-w-0 w-full items-center justify-between gap-3">
                <span
                  className={`min-w-0 flex-1 break-words font-sans text-sm font-semibold leading-5 transition-colors duration-150 ${
                    dragDropLockEnabled ? "text-accent3" : "text-text-primary"
                  }`}
                >
                  قفل کشیدن و رها کردن
                </span>
                <GrainToggleEffect
                  value={dragDropLockEnabled}
                  size="sm"
                  onColor="var(--accent3)"
                  offColor="var(--bg-main)"
                  className="shrink-0"
                />
              </span>
              <span className="block w-full break-words font-sans text-xs leading-relaxed text-text-secondary">
                درگ و دراپ گروه‌ها و قطعات را در نمای شبکه‌ای به‌طور کامل غیرفعال می‌کند
              </span>
            </Toggle>
          </>
        )}

        <Toggle
          variant="outline"
          pressed={showSegmentSettingsMenus}
          onPressedChange={handleSegmentMenusChange}
          aria-label="نمایش منوهای تنظیمات سگمنت"
          className={`switch-toggle flex h-auto min-h-16 w-full min-w-0 flex-col items-stretch gap-2 whitespace-normal rounded-xl border p-3 text-start transition-[background-color,border-color] duration-150 ${
            showSegmentSettingsMenus
              ? "border-accent3 bg-card-hover-bg"
              : "border-border-color bg-card-bg hover:bg-card-hover-bg"
          }`}
        >
          <span className="flex min-w-0 w-full items-center justify-between gap-3">
            <span
              className={`min-w-0 flex-1 break-words font-sans text-sm font-semibold leading-5 transition-colors duration-150 ${
                showSegmentSettingsMenus ? "text-accent3" : "text-text-primary"
              }`}
            >
              نمایش منوهای تنظیمات سگمنت
            </span>
            <GrainToggleEffect
              value={showSegmentSettingsMenus}
              size="sm"
              onColor="var(--accent3)"
              offColor="var(--bg-main)"
              className="shrink-0"
            />
          </span>
          <span className="block w-full break-words font-sans text-xs leading-relaxed text-text-secondary">
            دکمه‌های تنظیمات را روی کارت‌های سگمنت نمایش می‌دهد
          </span>
        </Toggle>

        <WakeLockToggle />
      </div>

      <div className="rounded-lg border border-border-color bg-card-bg-solid p-fluid-sm">
        <HeaderSettingsContent headerTitle={headerTitle} setHeaderTitle={setHeaderTitle} />
      </div>

      {showInstallFallback && <PwaInstallAction variant="banner" />}
    </div>
  );
}
