"use client";

import { useEffect, useState } from "react";
import GroupFilterSelector from "@/components/MasterHeader/GroupFilterSelector";
import { BellDot, Settings2 } from "lucide-react";
import versionMetadata from "@/version.json";
import {
  fetchLatestOtaRelease,
  normalizeLegacyDashboardVersion,
} from "@/features/settings/components/ota-section/otaReleaseService";
import {
  getCapacitorUpdater,
  isCapacitorNativeRuntime,
} from "@/features/settings/components/ota-section/capacitorUpdaterBridge";
import { compareSemVer } from "@/lib/versioning/semver";
import { Cpu } from "@/components/ui/hugeicons-groups/controls";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/reui/breadcrumb";
import { House } from "@/components/ui/hugeicons-groups/shell";
import {
  AUTOMATIONS_TABS,
  MODULES_TABS,
  resolveSettingsTabId,
  SETTINGS_TABS,
  WORKSPACE_VIEW_META,
} from "@/features/dashboard/navigation";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";

export default function DashboardBreadcrumb() {
  const activeView = useIoTStore((s) => s.activeWorkspaceView);
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);
  const setActiveSettingsTab = useIoTStore((s) => s.setActiveSettingsTab);
  const [availableUpdate, setAvailableUpdate] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const checkOnce = async () => {
      const latest = await fetchLatestOtaRelease(AbortSignal.timeout(15000));

      if (!latest) return;

      let installedVersion = versionMetadata.dashboard;

      if (isCapacitorNativeRuntime()) {
        const updater = getCapacitorUpdater();

        const current = await Promise.race([
          updater.current(),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 6000)),
        ]).catch(() => null);

        const activeBundleVersion = current?.bundle?.version;

        if (activeBundleVersion && activeBundleVersion !== "builtin") {
          installedVersion = activeBundleVersion;
        } else {
          const builtin = await Promise.race([
            updater.getBuiltinVersion(),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 6000)),
          ]).catch(() => null);

          installedVersion = builtin?.version || installedVersion;
        }
      }

      const comparableInstalledVersion = normalizeLegacyDashboardVersion(installedVersion);

      const comparison = comparableInstalledVersion
        ? compareSemVer(latest.version, comparableInstalledVersion)
        : null;

      if (mounted && comparison !== null && comparison > 0) {
        setAvailableUpdate(latest.version);
      }
    };

    void checkOnce().catch(() => {
      // Update discovery is non-blocking; the Updates tab remains available manually.
    });

    return () => {
      mounted = false;
    };
  }, []);
  const activeModulesTab = useIoTStore((s) => s.activeModulesTab);
  const activeAutomationsTab = useIoTStore((s) => s.activeAutomationsTab);
  const rawSettingsTab = useIoTStore((s) => s.activeSettingsTab);
  const groupsOrder = useIoTStore((s) => s.groupsOrder);
  const segmentsLength = useIoTStore((s) => s.segments.length);
  const openAuxNodeModal = useIoTStore((s) => s.openAuxNodeModal);
  const selectedGroupFilter = useIoTStore((s) => s.selectedGroupFilter);
  const setSelectedGroupFilter = useIoTStore((s) => s.setSelectedGroupFilter);
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const setOpenSegmentMenuId = useIoTStore((s) => s.setOpenSegmentMenuId);
  const showSegmentSettingsMenus = usePreferencesStore((s) => s.showSegmentSettingsMenus);
  const setShowSegmentSettingsMenus = usePreferencesStore((s) => s.setShowSegmentSettingsMenus);
  const activeMeta = WORKSPACE_VIEW_META[activeView];
  const ActiveIcon = activeMeta.navIcon;

  const subSectionMeta =
    activeView === "modules"
      ? MODULES_TABS.find((t) => t.id === activeModulesTab)
      : activeView === "automations"
        ? AUTOMATIONS_TABS.find((t) => t.id === activeAutomationsTab)
        : activeView === "settings"
          ? SETTINGS_TABS.find((t) => t.id === resolveSettingsTabId(rawSettingsTab))
          : null;

  const SubSectionIcon = subSectionMeta?.icon;

  return (
    <header
      dir="rtl"
      style={{ contain: "style" }}
      className="relative z-30 flex h-12 w-full shrink-0 items-center justify-between gap-2 border-b border-sidebar-border bg-sidebar-bg px-3 [backface-visibility:hidden] sm:gap-3 sm:px-4 md:h-14 md:px-6 lg:px-8"
    >
      <Breadcrumb dir="rtl" className="relative z-10 min-w-0 shrink">
        <BreadcrumbList className="gap-1.5 text-sm text-sidebar-muted sm:gap-2">
          <BreadcrumbItem className="hidden sm:inline-flex">
            <BreadcrumbLink
              href="#"
              onClick={(event) => {
                event.preventDefault();
                setActiveWorkspaceView("home");
              }}
              className="inline-flex items-center gap-2 rounded-md px-2 py-1.5 font-medium text-sidebar-muted transition-colors hover:bg-sidebar-hover hover:text-sidebar-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              <House className="size-4 shrink-0" aria-hidden="true" />
              <span>خانه</span>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator className="hidden text-sidebar-muted opacity-60 sm:inline-flex" />
          <BreadcrumbItem className="min-w-0">
            {subSectionMeta ? (
              <span className="inline-flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1.5 font-medium text-sidebar-muted sm:px-2">
                <ActiveIcon className="size-4 shrink-0 text-sidebar-muted" aria-hidden="true" />
                <span className="truncate">{activeMeta.title}</span>
              </span>
            ) : (
              <BreadcrumbPage className="inline-flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1.5 font-semibold text-sidebar-text sm:px-2">
                <ActiveIcon className="size-4 shrink-0 text-accent3" aria-hidden="true" />
                <span className="truncate">{activeMeta.title}</span>
              </BreadcrumbPage>
            )}
          </BreadcrumbItem>
          {subSectionMeta && (
            <>
              <BreadcrumbSeparator className="inline-flex text-sidebar-muted opacity-60" />
              <BreadcrumbItem className="inline-flex min-w-0">
                <BreadcrumbPage className="inline-flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1.5 text-sm font-semibold text-sidebar-text sm:px-2">
                  {SubSectionIcon && (
                    <SubSectionIcon
                      className="size-3.5 shrink-0 text-accent3"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">{subSectionMeta.compactTitle}</span>
                </BreadcrumbPage>
              </BreadcrumbItem>
            </>
          )}
        </BreadcrumbList>
      </Breadcrumb>

      {availableUpdate && (
        <button
          type="button"
          onClick={() => {
            setActiveSettingsTab("updates");
            setActiveWorkspaceView("settings");
          }}
          aria-label={`نسخه جدید داشبورد ${availableUpdate} در دسترس است؛ مشاهده به‌روزرسانی‌ها`}
          className="relative z-10 inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-accent3/40 bg-accent3/10 px-2.5 py-2 text-xs font-semibold text-accent3 transition-colors hover:bg-accent3/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 sm:gap-2 sm:px-3"
        >
          <BellDot className="size-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">نسخه جدید</span>
          <span dir="ltr" className="tabular-nums">
            {availableUpdate}
          </span>
        </button>
      )}

      {activeView === "home" && (
        <>
          {segmentsLength > 0 && groupsOrder.length > 0 && (
            <div className="pointer-events-none absolute inset-0 hidden items-center justify-center px-4 xl:flex">
              <GroupFilterSelector
                groupsOrder={groupsOrder}
                selectedGroupFilter={selectedGroupFilter}
                setSelectedGroupFilter={setSelectedGroupFilter}
                animationsEnabled={animationsEnabled}
                isCompact
              />
            </div>
          )}
          <div className="relative z-10 flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              aria-label={showSegmentSettingsMenus ? "مخفی‌کردن منوهای سگمنت" : "نمایش منوهای سگمنت"}
              aria-pressed={showSegmentSettingsMenus}
              title={
                showSegmentSettingsMenus
                  ? "منوهای تنظیمات سگمنت فعال هستند"
                  : "منوهای تنظیمات سگمنت غیرفعال هستند"
              }
              onClick={() => {
                const nextEnabled = !showSegmentSettingsMenus;
                setShowSegmentSettingsMenus(nextEnabled);

                if (!nextEnabled) setOpenSegmentMenuId(null);
              }}
              className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                showSegmentSettingsMenus
                  ? "border-accent3/40 bg-accent3-transparent text-accent3"
                  : "border-border-color bg-card-bg text-text-muted hover:text-text-primary"
              }`}
            >
              <Settings2 className="size-3.5 shrink-0" aria-hidden="true" />
              <span>منوها</span>
            </button>
            <button
              type="button"
              onClick={() => openAuxNodeModal()}
              aria-label="افزودن برد کمکی (ESP)"
              className="group/aux inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border-color bg-card-bg px-2.5 py-2 text-xs font-medium text-text-primary transition-colors duration-150 hover:border-accent4 hover:bg-accent4 hover:text-accent4-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent4 md:hidden"
            >
              <Cpu
                className="size-3.5 shrink-0 text-accent4 group-hover/aux:text-accent4-foreground"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>برد کمکی</span>
            </button>
          </div>
        </>
      )}
    </header>
  );
}
