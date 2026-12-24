"use client";

import { useMemo } from "react";
import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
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

export interface WorkspaceHeaderMeta {
  title: string;
  subtitle: string | null;
  icon: HugeIconComponent;
}

/**
 * Single source for the header title block: the active view title, its current
 * sub-section title (if any), and the matching icon. Shared by the mobile app
 * bar and the desktop breadcrumb trail so both stay in sync.
 */
export function useWorkspaceHeaderMeta(activeView: WorkspaceView): WorkspaceHeaderMeta {
  const isAndroidNative = useIsAndroidNative();
  const activeModulesTab = useIoTStore((s) => s.activeModulesTab);
  const activeLightingTab = useIoTStore((s) => s.activeLightingTab);
  const activeAutomationsTab = useIoTStore((s) => s.activeAutomationsTab);
  const rawSettingsTab = useIoTStore((s) => s.activeSettingsTab);

  return useMemo(() => {
    const viewMeta = WORKSPACE_VIEW_META[activeView];

    const subSection =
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

    return {
      title: viewMeta.title,
      subtitle: subSection?.compactTitle ?? null,
      icon: viewMeta.navIcon,
    };
  }, [
    activeAutomationsTab,
    activeLightingTab,
    activeModulesTab,
    activeView,
    isAndroidNative,
    rawSettingsTab,
  ]);
}
