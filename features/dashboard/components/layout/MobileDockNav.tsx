"use client";

/**
 * @file features/dashboard/components/layout/MobileDockNav.tsx
 * @description Mobile-only floating bottom navigation combining beui.dev Dock and ExpandableTabs.
 * Replaces the desktop right rail, mobile bottom footer, mobile top view-mode switcher, and
 * floating voice button on screens narrower than `md` (768px).
 */

import { m } from "motion/react";
import dynamic from "next/dynamic";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVoiceCommandHandler } from "@/components/MasterHeader/VoiceCommandButton/useVoiceCommandHandler";
import { DockItem, DockSeparator } from "@/components/motion/dock";
import { ExpandableTabs, type ExpandableTabsItem } from "@/components/motion/expandable-tabs";
import { resolveMobileDockTabAction } from "@/components/motion/expandable-tabs-layout";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { Activity, Check, ShieldCheck } from "@/components/ui/hugeicons-groups/controls";
import { Globe, Monitor } from "@/components/ui/hugeicons-groups/media";
import {
  Clock3,
  House,
  Layers,
  Lightbulb,
  Settings,
  Settings2,
} from "@/components/ui/hugeicons-groups/navigation";
import { ChevronLeft, Mic, PanelRightClose, Zap } from "@/components/ui/hugeicons-groups/shell";
import { Workflow } from "@/components/ui/hugeicons-groups/welcome";
import { filterVisibleMacros } from "@/features/dashboard/components/widgets/MacroSidebar/macro-visibility";
import { useDashboardActions } from "@/features/dashboard/context/DashboardContext";
import {
  AUTOMATIONS_TABS,
  type AutomationsTabId,
  EASY_SETUP_TABS,
  type EasySetupTabId,
  getVisibleSettingsTabs,
  MODULES_TABS,
  type ModulesTabId,
  resolveSettingsTabId,
  type SettingsTabId,
} from "@/features/dashboard/navigation-tabs";
import type { Macro, WorkspaceDisplayMode, WorkspaceView } from "@/features/iot";
import { isLightingOutputSegment, useBridgeAuthUser, useIoTStore } from "@/features/iot";
import { scheduleIdleTask } from "@/lib/asyncScheduler";
import {
  canBridgeUserEditHardwareConfig,
  canBridgeUserUseVoice,
  canBridgeUserView,
  filterVisibleBridgeGroups,
} from "@/lib/authSessionBridge";
import { ANDROID_BACK_PRIORITY } from "@/lib/capacitor/androidBackNavigation";
import { useAndroidBackHandler } from "@/lib/capacitor/useAndroidBackButton";
import { useIsAndroidNative } from "@/lib/capacitor/usePlatformRuntime";
import { EASE_OUT } from "@/lib/ease";
import { triggerHaptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import {
  createRetryablePreloader,
  preloadWorkspaceSection,
  preloadWorkspaceSectionView,
  scheduleFrequentWorkspacePrefetch,
} from "./preloadWorkspaceSection";

type MobileDockTabId = Exclude<WorkspaceView, "profile" | "analytics" | "users"> | "macros";

function isMobileDockTabId(value: string | null): value is MobileDockTabId {
  return (
    value === "home" ||
    value === "easy_setup" ||
    value === "modules" ||
    value === "lighting" ||
    value === "automations" ||
    value === "settings" ||
    value === "macros"
  );
}

const DISPLAY_MODE_OPTIONS: ReadonlyArray<{
  id: WorkspaceDisplayMode;
  label: string;
  icon: HugeIconComponent;
}> = [
  { id: "grid", label: "شبکه‌ای", icon: Settings2 },
  { id: "trellis", label: "ترلیس", icon: PanelRightClose },
  { id: "canvas", label: "بوم آزاد", icon: Monitor },
  { id: "spatial", label: "فضای سه‌بعدی", icon: Globe },
];

const DIRECT_NAV_VIEWS: readonly MobileDockTabId[] = ["home", "lighting"];
const DOCK_PANEL_PRELOAD_DELAY_MS = 240;

const MOBILE_DOCK_CLASS_NAMES = {
  tab: "!size-11",
  panel:
    "@max-xs/mobile-dock:px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
} as const;

const HOME_ICON = <House className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />;

const EASY_SETUP_ICON = (
  <Workflow className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
);

const MODULES_ICON = <Layers className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />;
const LIGHTING_ICON = <Lightbulb className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />;
const AUTOMATIONS_ICON = <Clock3 className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />;
const SETTINGS_ICON = <Settings className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />;
const MACROS_ICON = <Zap className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />;

const PREVENT_CONTEXT_MENU = (event: React.MouseEvent) => {
  event.preventDefault();
};

const preloadMobileDockMacrosPanelOnce = createRetryablePreloader(
  () => import("./MobileDockMacrosPanel"),
);

function preloadMobileDockMacrosPanel() {
  void preloadMobileDockMacrosPanelOnce().catch((cause: unknown) => {
    console.warn("[MobileDock] Could not preload macros panel:", cause);
  });
}

function MobileDockMacrosLoading() {
  return (
    <div aria-hidden="true" dir="rtl" className="flex min-h-44 w-full min-w-0 flex-col gap-2 p-1">
      <div className="h-5 rounded-lg bg-sidebar-hover/60" />
      <div className="h-11 rounded-xl bg-sidebar-hover/45" />
      <div className="h-11 rounded-xl bg-sidebar-hover/45" />
      <div className="h-9 rounded-xl bg-sidebar-hover/35" />
    </div>
  );
}

const MobileDockMacrosPanel = dynamic(() => import("./MobileDockMacrosPanel"), {
  loading: MobileDockMacrosLoading,
});

interface DockSubRowProps {
  label: string;
  icon: HugeIconComponent;
  isActive: boolean;
  onClick: () => void;
}

const DockSubRow = React.memo(function DockSubRow({
  label,
  icon: Icon,
  isActive,
  onClick,
}: DockSubRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "flex min-h-11 w-full cursor-pointer touch-manipulation items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-start text-xs font-medium transition-[background-color,color,transform] duration-120 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
        isActive
          ? "bg-sidebar-hover text-text-primary dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          : "text-text-secondary hover:bg-sidebar-hover/70 hover:text-text-primary",
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Icon
          aria-hidden="true"
          strokeWidth={1.75}
          className={cn("size-3.5 shrink-0", isActive ? "text-accent3" : "text-text-muted")}
        />
        <span className="truncate">{label}</span>
      </span>
      {isActive ? (
        <Check className="size-3.5 shrink-0 text-accent3" strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <ChevronLeft
          className="size-3.5 shrink-0 text-text-muted"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      )}
    </button>
  );
});

/**
 * Floating mobile bottom Dock with upward-morphing ExpandableTabs panels,
 * custom buttons (macros) launcher, and integrated Voice Command.
 */
function MobileDockNav() {
  const { handleExecuteMacro: runMacro } = useDashboardActions();
  const activeWorkspaceView = useIoTStore((s) => s.activeWorkspaceView);
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);
  const activeEasySetupTab = useIoTStore((s) => s.activeEasySetupTab);
  const setActiveEasySetupTab = useIoTStore((s) => s.setActiveEasySetupTab);
  const activeModulesTab = useIoTStore((s) => s.activeModulesTab);
  const setActiveModulesTab = useIoTStore((s) => s.setActiveModulesTab);
  const activeAutomationsTab = useIoTStore((s) => s.activeAutomationsTab);
  const setActiveAutomationsTab = useIoTStore((s) => s.setActiveAutomationsTab);
  const rawSettingsTab = useIoTStore((s) => s.activeSettingsTab);
  const setActiveSettingsTab = useIoTStore((s) => s.setActiveSettingsTab);
  const workspaceDisplayMode = useIoTStore((s) => s.workspaceDisplayMode);
  const setWorkspaceDisplayMode = useIoTStore((s) => s.setWorkspaceDisplayMode);
  const groupsOrder = useIoTStore((s) => s.groupsOrder);
  const selectedGroupFilter = useIoTStore((s) => s.selectedGroupFilter);
  const setSelectedGroupFilter = useIoTStore((s) => s.setSelectedGroupFilter);
  const macros = useIoTStore((s) => s.macros);
  const segments = useIoTStore((s) => s.segments);
  const compositeDevices = useIoTStore((s) => s.compositeDevices);
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const reduceMotion = useDashboardReducedMotion();
  const activeGroupId = useIoTStore((s) => s.activeGroupId);
  const activeSegmentId = useIoTStore((s) => s.activeSegmentId);
  const hasLightingSegments = segments.some(isLightingOutputSegment);

  const isAndroidNative = useIsAndroidNative();
  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);
  const canUseVoice = canBridgeUserUseVoice(bridgeUser);
  const isOwner = bridgeUser?.role === "owner";

  const visibleGroupsOrder = useMemo(
    () => filterVisibleBridgeGroups(bridgeUser, groupsOrder, segments, compositeDevices),
    [bridgeUser, compositeDevices, groupsOrder, segments],
  );

  const visibleMacros = useMemo(
    () => filterVisibleMacros(macros, { bridgeUser, segments, compositeDevices }),
    [bridgeUser, compositeDevices, macros, segments],
  );

  const activeSettingsTab = resolveSettingsTabId(rawSettingsTab, isAndroidNative);
  const [openPanel, setOpenPanel] = useState<MobileDockTabId | null>(null);
  const [recentMacroId, setRecentMacroId] = useState<string | null>(null);
  const dockRootRef = useRef<HTMLElement>(null);
  const previousPanelRef = useRef<MobileDockTabId | null>(null);

  useAndroidBackHandler(ANDROID_BACK_PRIORITY.DOCK_PANEL, openPanel !== null, () => {
    setOpenPanel(null);

    return true;
  });

  useEffect(() => {
    const previousPanel = previousPanelRef.current;
    let focusFrame: number | null = null;

    if (openPanel) {
      focusFrame = window.requestAnimationFrame(() => {
        const panel = dockRootRef.current?.querySelector<HTMLElement>('[id$="-panel"]');

        const firstControl = panel?.querySelector<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );

        firstControl?.focus({ preventScroll: true });
      });
    } else if (previousPanel) {
      focusFrame = window.requestAnimationFrame(() => {
        dockRootRef.current
          ?.querySelector<HTMLButtonElement>(`button[id$="-${previousPanel}-trigger"]`)
          ?.focus({ preventScroll: true });
      });
    }

    previousPanelRef.current = openPanel;

    if (!openPanel) {
      return () => {
        if (focusFrame !== null) window.cancelAnimationFrame(focusFrame);
      };
    }

    const handlePanelKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        setOpenPanel(null);

        return;
      }

      if (event.key !== "Tab") return;

      const panel = dockRootRef.current?.querySelector<HTMLElement>('[id$="-panel"]');

      const focusable = Array.from(
        panel?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => element.getClientRects().length > 0 && !element.closest("[inert]"));

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (!first || !last) return;

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handlePanelKeyDown, true);

    return () => {
      if (focusFrame !== null) window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handlePanelKeyDown, true);
    };
  }, [openPanel]);

  const { isListening, handlePointerDown, handlePointerUp, handlePointerCancel } =
    useVoiceCommandHandler({ openSettingsOnStart: false });

  useEffect(() => {
    if (!recentMacroId) return;

    const timer = setTimeout(() => setRecentMacroId(null), 900);

    return () => clearTimeout(timer);
  }, [recentMacroId]);

  useEffect(() => {
    // Warm up the lazy WorkspaceSection shell and frequent views during idle time
    // after initial mount settles so first dock taps respond immediately.
    return scheduleFrequentWorkspacePrefetch(1600);
  }, []);

  useEffect(() => {
    if (
      openPanel !== "easy_setup" &&
      openPanel !== "modules" &&
      openPanel !== "automations" &&
      openPanel !== "settings"
    ) {
      return;
    }

    const targetPanel = openPanel;
    let cancelIdle: (() => void) | null = null;

    const timer = window.setTimeout(
      () => {
        cancelIdle = scheduleIdleTask(() => preloadWorkspaceSectionView(targetPanel), 800);
      },
      animationsEnabled ? DOCK_PANEL_PRELOAD_DELAY_MS : 0,
    );

    return () => {
      window.clearTimeout(timer);
      cancelIdle?.();
    };
  }, [animationsEnabled, openPanel]);

  const handleExecuteMacro = useCallback(
    (macro: Macro) => {
      triggerHaptic("macro");
      void runMacro(macro, "scene");
      setRecentMacroId(macro.id);
      setOpenPanel(null);
    },
    [runMacro],
  );

  const handleManageMacros = useCallback(() => {
    triggerHaptic("tap");
    setActiveSettingsTab("macros");
    setActiveWorkspaceView("settings");
    setOpenPanel(null);
  }, [setActiveSettingsTab, setActiveWorkspaceView]);

  const handleSelectEasySetupTab = useCallback(
    (tabId: EasySetupTabId) => {
      triggerHaptic("tap");
      setActiveEasySetupTab(tabId);
      setActiveWorkspaceView("easy_setup");
      setOpenPanel(null);
    },
    [setActiveEasySetupTab, setActiveWorkspaceView],
  );

  const handleSelectModulesTab = useCallback(
    (tabId: ModulesTabId) => {
      triggerHaptic("tap");
      setActiveModulesTab(tabId);
      setActiveWorkspaceView("modules");
      setOpenPanel(null);
    },
    [setActiveModulesTab, setActiveWorkspaceView],
  );

  const handleSelectAutomationsTab = useCallback(
    (tabId: AutomationsTabId) => {
      triggerHaptic("tap");
      setActiveAutomationsTab(tabId);
      setActiveWorkspaceView("automations");
      setOpenPanel(null);
    },
    [setActiveAutomationsTab, setActiveWorkspaceView],
  );

  const handleSelectSettingsTab = useCallback(
    (tabId: SettingsTabId) => {
      triggerHaptic("tap");
      setActiveSettingsTab(tabId);
      setActiveWorkspaceView("settings");
      setOpenPanel(null);
    },
    [setActiveSettingsTab, setActiveWorkspaceView],
  );

  const handleSelectDisplayMode = useCallback(
    (mode: WorkspaceDisplayMode) => {
      triggerHaptic("tap");
      setWorkspaceDisplayMode(mode);
      setActiveWorkspaceView("home");
      setOpenPanel(null);
    },
    [setWorkspaceDisplayMode, setActiveWorkspaceView],
  );

  const handleSelectGroupFilter = useCallback(
    (group: string | null) => {
      triggerHaptic("tap");
      setSelectedGroupFilter(group);
      setOpenPanel(null);
    },
    [setSelectedGroupFilter],
  );

  const handleOpenAnalytics = useCallback(() => {
    triggerHaptic("tap");
    setActiveWorkspaceView("analytics");
    setOpenPanel(null);
  }, [setActiveWorkspaceView]);

  const handleOpenUsers = useCallback(() => {
    triggerHaptic("tap");
    setActiveWorkspaceView("users");
    setOpenPanel(null);
  }, [setActiveWorkspaceView]);

  const handleTabClick = useCallback(
    (id: string) => {
      if (!isMobileDockTabId(id)) return;

      const clicked = id;

      if (clicked === "lighting" && !hasLightingSegments) return;

      triggerHaptic("tap");

      if (clicked === "macros") {
        preloadMobileDockMacrosPanel();
        setOpenPanel((current) => (current === "macros" ? null : "macros"));

        return;
      }

      if (clicked === "lighting") {
        preloadWorkspaceSection();
        setActiveWorkspaceView("lighting");
        setOpenPanel(null);

        return;
      }

      const result = resolveMobileDockTabAction<MobileDockTabId>({
        clickedTabId: clicked,
        activeWorkspaceView:
          activeWorkspaceView === "profile" ||
          activeWorkspaceView === "analytics" ||
          activeWorkspaceView === "users"
            ? "home"
            : activeWorkspaceView,
        openPanelId: openPanel,
        directNavigateViews: DIRECT_NAV_VIEWS,
      });

      if (result.navigateToView && result.navigateToView !== "macros") {
        setActiveWorkspaceView(result.navigateToView);
      }

      setOpenPanel(result.nextOpenPanelId);
    },
    [activeWorkspaceView, hasLightingSegments, openPanel, setActiveWorkspaceView],
  );

  const handleTabIntent = useCallback((id: string) => {
    if (id === "macros") {
      preloadMobileDockMacrosPanel();

      return;
    }

    if (
      id === "easy_setup" ||
      id === "modules" ||
      id === "lighting" ||
      id === "automations" ||
      id === "settings"
    ) {
      preloadWorkspaceSectionView(id);
    }
  }, []);

  const handleOpenPanelChange = useCallback((next: string | null) => {
    if (isMobileDockTabId(next)) setOpenPanel(next);
    else if (next === null) setOpenPanel(null);
  }, []);

  const canAccessAnalytics = canBridgeUserView(bridgeUser, "analytics");

  const homePanelContent = useMemo(
    () => (
      <div className="flex w-full min-w-0 flex-col gap-3 p-1" dir="rtl">
        <div className="space-y-1.5">
          <span className="block px-1 text-xs font-medium text-text-secondary">
            فرم نمایش داشبورد
          </span>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-border-color bg-bg-main p-1">
            {DISPLAY_MODE_OPTIONS.map((option) => {
              const Icon = option.icon;
              const isActive = workspaceDisplayMode === option.id;

              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => handleSelectDisplayMode(option.id)}
                  className={cn(
                    "flex min-h-11 min-w-0 cursor-pointer touch-manipulation items-center justify-center gap-1 min-[360px]:gap-1.5 rounded-lg px-1.5 min-[360px]:px-2 text-[11px] min-[360px]:text-xs font-medium transition-[background-color,color,transform] duration-120 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                    isActive
                      ? "bg-accent3 text-accent3-foreground shadow-2xs"
                      : "text-text-secondary hover:text-text-primary",
                  )}
                >
                  <Icon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="min-w-0 truncate">{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {visibleGroupsOrder.length > 0 && (
          <div className="space-y-1.5 border-t border-border-color/70 pt-2.5">
            <span className="block px-1 text-xs font-medium text-text-secondary">فیلتر گروه</span>
            <div className="flex max-h-[min(32dvh,14rem)] flex-wrap gap-1.5 overflow-y-auto overscroll-y-contain">
              <button
                type="button"
                aria-pressed={selectedGroupFilter === null}
                onClick={() => handleSelectGroupFilter(null)}
                className={cn(
                  "min-h-11 cursor-pointer touch-manipulation rounded-lg border px-2.5 py-1 text-xs font-medium transition-[background-color,border-color,color,transform] duration-120 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                  selectedGroupFilter === null
                    ? "border-accent3 bg-accent3/15 text-text-primary"
                    : "border-border-color bg-bg-main text-text-secondary hover:text-text-primary",
                )}
              >
                همه گروه‌ها
              </button>
              {visibleGroupsOrder.map((group) => {
                const isSelected = selectedGroupFilter === group;

                return (
                  <button
                    key={group}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectGroupFilter(group)}
                    className={cn(
                      "min-h-11 max-w-[11rem] cursor-pointer touch-manipulation truncate rounded-lg border px-2.5 py-1 text-xs font-medium transition-[background-color,border-color,color,transform] duration-120 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                      isSelected
                        ? "border-accent3 bg-accent3/15 text-text-primary"
                        : "border-border-color bg-bg-main text-text-secondary hover:text-text-primary",
                    )}
                  >
                    {group}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {canAccessAnalytics && (
          <button
            type="button"
            onClick={handleOpenAnalytics}
            className="flex min-h-11 w-full min-w-0 cursor-pointer touch-manipulation items-center justify-between gap-2 rounded-xl border border-border-color bg-bg-main px-3 text-start text-xs font-semibold text-text-secondary transition-[background-color,color,transform] duration-120 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-sidebar-hover hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Activity
                className="size-4 shrink-0 text-accent3"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span className="min-w-0 break-words">تحلیل سنسورها</span>
            </span>
            <ChevronLeft
              className="size-3.5 shrink-0 text-text-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>
        )}

        {isOwner && (
          <button
            type="button"
            onClick={handleOpenUsers}
            className="flex min-h-11 w-full min-w-0 cursor-pointer touch-manipulation items-center justify-between gap-2 rounded-xl border border-accent3/35 bg-accent3-transparent px-3 text-start text-xs font-semibold text-text-primary transition-[background-color,color,transform] duration-120 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-accent3/20 [-webkit-tap-highlight-color:transparent] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
          >
            <span className="flex min-w-0 items-center gap-2">
              <ShieldCheck
                className="size-4 shrink-0 text-accent3"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span className="min-w-0 break-words">مدیریت کاربران و دسترسی‌ها</span>
            </span>
            <ChevronLeft
              className="size-3.5 shrink-0 text-text-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>
        )}
      </div>
    ),
    [
      canAccessAnalytics,
      handleOpenAnalytics,
      handleOpenUsers,
      handleSelectDisplayMode,
      handleSelectGroupFilter,
      isOwner,
      selectedGroupFilter,
      visibleGroupsOrder,
      workspaceDisplayMode,
    ],
  );

  const visibleModulesTabs = useMemo(
    () =>
      canEditHardware
        ? MODULES_TABS
        : MODULES_TABS.filter((tab) => tab.id === "list" || tab.id === "customize"),
    [canEditHardware],
  );

  const modulesPanelContent = useMemo(
    () => (
      <div className="flex w-full min-w-0 flex-col gap-0.5 p-0.5" dir="rtl">
        {visibleModulesTabs.map((tab) => (
          <DockSubRow
            key={tab.id}
            label={tab.title}
            icon={tab.icon}
            isActive={activeWorkspaceView === "modules" && activeModulesTab === tab.id}
            onClick={() => handleSelectModulesTab(tab.id)}
          />
        ))}
      </div>
    ),
    [activeModulesTab, activeWorkspaceView, handleSelectModulesTab, visibleModulesTabs],
  );

  const easySetupPanelContent = useMemo(
    () => (
      <div
        className="custom-scrollbar grid max-h-[min(45dvh,19rem)] w-full min-w-0 grid-cols-1 gap-1 overflow-y-auto overscroll-y-contain p-0.5 min-[360px]:grid-cols-2"
        dir="rtl"
      >
        {EASY_SETUP_TABS.filter((tab) => {
          if ((tab.id === "segments" || tab.id === "board_rules") && !canEditHardware) {
            return false;
          }

          if (tab.id === "voice" && !canUseVoice) {
            return false;
          }

          return true;
        }).map((tab) => {
          const isActive = activeWorkspaceView === "easy_setup" && activeEasySetupTab === tab.id;
          const TabIcon = tab.icon;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectEasySetupTab(tab.id)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex min-h-11 w-full min-w-0 cursor-pointer touch-manipulation items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 text-start text-xs font-medium transition-[background-color,color,transform] duration-120 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                isActive
                  ? "bg-sidebar-hover text-text-primary dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                  : "text-text-secondary hover:bg-sidebar-hover/70 hover:text-text-primary",
              )}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <TabIcon
                  aria-hidden="true"
                  strokeWidth={1.75}
                  className={cn("size-3.5 shrink-0", isActive ? "text-accent3" : "text-text-muted")}
                />
                <span className="min-w-0 break-words min-[360px]:truncate">{tab.compactTitle}</span>
              </span>
              {isActive && (
                <Check
                  className="size-3.5 shrink-0 text-accent3"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>
    ),
    [
      activeEasySetupTab,
      activeWorkspaceView,
      canEditHardware,
      canUseVoice,
      handleSelectEasySetupTab,
    ],
  );

  const automationsPanelContent = useMemo(
    () => (
      <div className="flex w-full min-w-0 flex-col gap-0.5 p-0.5" dir="rtl">
        {AUTOMATIONS_TABS.map((tab) => (
          <DockSubRow
            key={tab.id}
            label={tab.title}
            icon={tab.icon}
            isActive={activeWorkspaceView === "automations" && activeAutomationsTab === tab.id}
            onClick={() => handleSelectAutomationsTab(tab.id)}
          />
        ))}
      </div>
    ),
    [activeAutomationsTab, activeWorkspaceView, handleSelectAutomationsTab],
  );

  const visibleSettingsTabs = useMemo(
    () =>
      getVisibleSettingsTabs({
        canEditHardware,
        canUseVoice,
        isAndroidNative,
      }),
    [canEditHardware, canUseVoice, isAndroidNative],
  );

  const settingsPanelContent = useMemo(
    () => (
      <div
        className="custom-scrollbar grid max-h-[min(45dvh,19rem)] w-full min-w-0 grid-cols-1 gap-1 overflow-y-auto overscroll-y-contain p-0.5 min-[360px]:grid-cols-2"
        dir="rtl"
      >
        {visibleSettingsTabs.map((tab) => {
          const isActive = activeWorkspaceView === "settings" && activeSettingsTab === tab.id;
          const TabIcon = tab.icon;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectSettingsTab(tab.id)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex min-h-11 w-full min-w-0 cursor-pointer touch-manipulation items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 text-start text-xs font-medium transition-[background-color,color,transform] duration-120 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                isActive
                  ? "bg-sidebar-hover text-text-primary dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                  : "text-text-secondary hover:bg-sidebar-hover/70 hover:text-text-primary",
              )}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <TabIcon
                  aria-hidden="true"
                  strokeWidth={1.75}
                  className={cn("size-3.5 shrink-0", isActive ? "text-accent3" : "text-text-muted")}
                />
                <span className="min-w-0 break-words min-[360px]:truncate">{tab.compactTitle}</span>
              </span>
              {isActive && (
                <Check
                  className="size-3.5 shrink-0 text-accent3"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>
    ),
    [activeSettingsTab, activeWorkspaceView, handleSelectSettingsTab, visibleSettingsTabs],
  );

  const macrosPanelContent = useMemo(
    () =>
      visibleMacros.length > 0 ? (
        <MobileDockMacrosPanel
          macros={visibleMacros}
          recentMacroId={recentMacroId}
          onExecuteMacro={handleExecuteMacro}
          onManageMacros={handleManageMacros}
        />
      ) : null,
    [handleExecuteMacro, handleManageMacros, recentMacroId, visibleMacros],
  );

  const items = useMemo<ExpandableTabsItem[]>(() => {
    const baseItems: ExpandableTabsItem[] = [];

    if (canBridgeUserView(bridgeUser, "home")) {
      baseItems.push({
        id: "home",
        label: "خانه",
        icon: HOME_ICON,
        content: homePanelContent,
      });
    }

    if (canBridgeUserView(bridgeUser, "easy_setup")) {
      baseItems.push({
        id: "easy_setup",
        label: "راه‌اندازی آسوده",
        icon: EASY_SETUP_ICON,
        content: easySetupPanelContent,
      });
    }

    if (canBridgeUserView(bridgeUser, "modules")) {
      baseItems.push({
        id: "modules",
        label: "قطعات",
        icon: MODULES_ICON,
        content: modulesPanelContent,
      });
    }

    if (canBridgeUserView(bridgeUser, "lighting")) {
      baseItems.push({
        id: "lighting",
        label: "روشنایی",
        ariaLabel: hasLightingSegments
          ? "تجهیزات روشنایی"
          : "تجهیزات روشنایی (برای فعال‌سازی، یک خروجی روشنایی اضافه کن)",
        icon: LIGHTING_ICON,
        disabled: !hasLightingSegments,
        content: null,
      });
    }

    if (canBridgeUserView(bridgeUser, "automations")) {
      baseItems.push({
        id: "automations",
        label: "اتوماسیون",
        icon: AUTOMATIONS_ICON,
        content: automationsPanelContent,
      });
    }

    if (canBridgeUserView(bridgeUser, "settings")) {
      baseItems.push({
        id: "settings",
        label: "تنظیمات",
        icon: SETTINGS_ICON,
        content: settingsPanelContent,
      });
    }

    if (macrosPanelContent !== null) {
      baseItems.push({
        id: "macros",
        label: "سفارشی",
        icon: MACROS_ICON,
        content: macrosPanelContent,
      });
    }

    return baseItems;
  }, [
    automationsPanelContent,
    bridgeUser,
    easySetupPanelContent,
    hasLightingSegments,
    homePanelContent,
    macrosPanelContent,
    modulesPanelContent,
    settingsPanelContent,
  ]);

  const trailingVoiceControl = useMemo(
    () => (
      <>
        <DockSeparator className="!mx-0" />
        <DockItem
          active={isListening}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onContextMenu={PREVENT_CONTEXT_MENU}
          touchAction="none"
          aria-label={isListening ? "در حال شنیدن فرمان صوتی" : "فرمان صوتی (نگه دار)"}
          className={cn(
            "!size-11 rounded-[16px] min-[360px]:rounded-[18px]",
            reduceMotion ? "transition-none" : "transition-colors duration-150",
            isListening
              ? "bg-accent3 text-accent3-foreground hover:text-accent3-foreground"
              : "text-text-secondary hover:bg-sidebar-hover hover:text-text-primary",
          )}
        >
          <Mic
            strokeWidth={1.75}
            aria-hidden="true"
            className={cn(
              "size-[18px]",
              isListening && animationsEnabled && !reduceMotion ? "animate-pulse" : "",
            )}
          />
        </DockItem>
      </>
    ),
    [
      animationsEnabled,
      handlePointerCancel,
      handlePointerDown,
      handlePointerUp,
      isListening,
      reduceMotion,
    ],
  );

  const isDragging = Boolean(activeGroupId || activeSegmentId);

  return (
    <m.nav
      ref={dockRootRef}
      aria-label="ناوبری پایین موبایل"
      aria-hidden={isDragging || undefined}
      inert={isDragging}
      initial={false}
      animate={{
        opacity: isDragging ? 0 : 1,
        y: reduceMotion ? 0 : isDragging ? 16 : 0,
      }}
      style={{ willChange: isDragging && !reduceMotion ? "transform, opacity" : undefined }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: EASE_OUT }}
      className="@container/mobile-dock pointer-events-none fixed inset-x-0 bottom-3 z-40 flex justify-center ps-[max(0.5rem,env(safe-area-inset-right,0px))] pe-[max(0.5rem,env(safe-area-inset-left,0px))] pb-[env(safe-area-inset-bottom,0px)] [contain:layout_style] md:hidden"
    >
      <div className={isDragging ? "pointer-events-none" : "pointer-events-auto"}>
        <ExpandableTabs
          items={items}
          value={openPanel}
          onValueChange={handleOpenPanelChange}
          onTabClick={handleTabClick}
          onTabPointerDown={handleTabIntent}
          onTabFocus={handleTabIntent}
          activeNavId={activeWorkspaceView}
          classNames={MOBILE_DOCK_CLASS_NAMES}
          dir="rtl"
          trailing={canUseVoice ? trailingVoiceControl : undefined}
        />
      </div>
    </m.nav>
  );
}

export default React.memo(MobileDockNav);
