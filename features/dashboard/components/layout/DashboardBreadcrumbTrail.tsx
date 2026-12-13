"use client";

import { BreadcrumbItem, BreadcrumbPage, BreadcrumbSeparator } from "@/components/reui/breadcrumb";
import {
  AUTOMATIONS_TABS,
  LIGHTING_TABS,
  MODULES_TABS,
  resolveSettingsTabId,
  SETTINGS_TABS,
  WORKSPACE_VIEW_META,
} from "@/features/dashboard/navigation";
import type { WorkspaceView } from "@/features/iot";
import { useIoTStore } from "@/features/iot";
import { useIsAndroidNative } from "@/lib/capacitor/usePlatformRuntime";

interface DashboardBreadcrumbTrailProps {
  activeView: Exclude<WorkspaceView, "home">;
}

export default function DashboardBreadcrumbTrail({ activeView }: DashboardBreadcrumbTrailProps) {
  const isAndroidNative = useIsAndroidNative();
  const activeModulesTab = useIoTStore((s) => s.activeModulesTab);
  const activeLightingTab = useIoTStore((s) => s.activeLightingTab);
  const activeAutomationsTab = useIoTStore((s) => s.activeAutomationsTab);
  const rawSettingsTab = useIoTStore((s) => s.activeSettingsTab);

  const activeMeta = WORKSPACE_VIEW_META[activeView];
  const ActiveIcon = activeMeta.navIcon;

  const subSectionMeta =
    activeView === "modules"
      ? MODULES_TABS.find((t) => t.id === activeModulesTab)
      : activeView === "lighting"
        ? LIGHTING_TABS.find((t) => t.id === activeLightingTab)
        : activeView === "automations"
          ? AUTOMATIONS_TABS.find((t) => t.id === activeAutomationsTab)
          : activeView === "settings"
            ? SETTINGS_TABS.find(
                (t) => t.id === resolveSettingsTabId(rawSettingsTab, isAndroidNative),
              )
            : null;

  const SubSectionIcon = subSectionMeta?.icon;

  return (
    <>
      <BreadcrumbItem className="min-w-0">
        {subSectionMeta ? (
          <span className="inline-flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1.5 font-medium text-sidebar-muted sm:px-2">
            <ActiveIcon className="size-4 shrink-0 text-sidebar-muted" aria-hidden="true" />
            <span className="truncate" title={activeMeta.title}>
              {activeMeta.title}
            </span>
          </span>
        ) : (
          <BreadcrumbPage className="inline-flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1.5 font-semibold text-sidebar-text sm:px-2">
            <ActiveIcon className="size-4 shrink-0 text-accent3" aria-hidden="true" />
            <span className="truncate" title={activeMeta.title}>
              {activeMeta.title}
            </span>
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
    </>
  );
}
