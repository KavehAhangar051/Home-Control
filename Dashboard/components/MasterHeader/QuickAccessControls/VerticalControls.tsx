"use client";

import { AnimatePresence, m, type Variants } from "motion/react";
import { useEffect, useId, useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { ChevronLeft } from "@/components/ui/hugeicons-groups/shell";
import { createRetryableLazy } from "@/components/ui/retryable-lazy";
import {
  preloadVoiceQuickButton,
  preloadWorkspaceSection,
} from "@/features/dashboard/components/layout/preloadWorkspaceSection";
import {
  AUTOMATIONS_TABS,
  EASY_SETUP_TABS,
  getVisibleSettingsTabs,
  MODULES_TABS,
  resolveSettingsTabId,
  WORKSPACE_VIEW_META,
} from "@/features/dashboard/navigation";
import {
  isLightingOutputSegment,
  useBridgeAuthUser,
  useIoTStore,
  type WorkspaceView,
} from "@/features/iot";
import {
  canBridgeUserEditHardwareConfig,
  canBridgeUserUseVoice,
  canBridgeUserView,
} from "@/lib/authSessionBridge";
import { useIsAndroidNative } from "@/lib/capacitor/usePlatformRuntime";
import { EASE_OUT, SPRING_LAYOUT } from "@/lib/ease";
import SidebarTooltip from "../SidebarTooltip";
import type { QuickAccessControlsProps } from "./types";

const LazyAndroidVoiceButton = createRetryableLazy(
  () => import("@/features/settings/public/AndroidVoiceButton"),
  { clientOnly: true },
);

interface SubMenuItem {
  id: string;
  label: string;
  icon: HugeIconComponent;
}

const SUBMENU_VARIANTS: Variants = {
  closed: {
    transition: {
      staggerChildren: 0.014,
      staggerDirection: -1,
    },
  },
  open: {
    transition: {
      delayChildren: 0.02,
      staggerChildren: 0.024,
    },
  },
};

const SUBMENU_ITEM_VARIANTS: Variants = {
  closed: {
    opacity: 0,
    y: -5,
    transition: {
      duration: 0.12,
      ease: EASE_OUT,
    },
  },
  open: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.18,
      ease: EASE_OUT,
    },
  },
};

const PRIMARY_NAV_VIEWS: readonly WorkspaceView[] = [
  "home",
  "easy_setup",
  "analytics",
  "modules",
  "lighting",
  "automations",
];

function resolveVisibleEasySetupTabs(canEditHardware: boolean) {
  return EASY_SETUP_TABS.filter((tab) => {
    if ((tab.id === "segments" || tab.id === "board_rules") && !canEditHardware) {
      return false;
    }

    return true;
  });
}

function getSubItemsForView(
  view: WorkspaceView,
  canEditHardware: boolean,
  isAndroidNative: boolean,
  canUseVoice: boolean,
): readonly SubMenuItem[] | null {
  switch (view) {
    case "easy_setup": {
      const tabs = resolveVisibleEasySetupTabs(canEditHardware);

      return tabs.map((t) => ({ id: t.id, label: t.compactTitle, icon: t.icon }));
    }

    case "modules":
      return MODULES_TABS.filter(
        (t) => canEditHardware || t.id === "list" || t.id === "customize",
      ).map((t) => ({ id: t.id, label: t.title, icon: t.icon }));
    case "automations":
      return AUTOMATIONS_TABS.map((t) => ({ id: t.id, label: t.title, icon: t.icon }));
    case "settings":
      return getVisibleSettingsTabs({
        canEditHardware,
        isAndroidNative,
        canUseVoice,
      }).map((t) => ({ id: t.id, label: t.compactTitle, icon: t.icon }));
    default:
      return null;
  }
}

export default function VerticalControls({
  isSidebarCollapsed,
  setIsSidebarCollapsed,
}: QuickAccessControlsProps) {
  const isAndroidNative = useIsAndroidNative();
  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);
  const canUseVoice = canBridgeUserUseVoice(bridgeUser);

  useEffect(() => {
    if (isAndroidNative && canUseVoice) {
      preloadVoiceQuickButton();
    }
  }, [isAndroidNative, canUseVoice]);
  const activeWorkspaceView = useIoTStore((s) => s.activeWorkspaceView);
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);
  const activeEasySetupTab = useIoTStore((s) => s.activeEasySetupTab);
  const setActiveEasySetupTab = useIoTStore((s) => s.setActiveEasySetupTab);
  const activeModulesTab = useIoTStore((s) => s.activeModulesTab);
  const setActiveModulesTab = useIoTStore((s) => s.setActiveModulesTab);
  const activeAutomationsTab = useIoTStore((s) => s.activeAutomationsTab);
  const setActiveAutomationsTab = useIoTStore((s) => s.setActiveAutomationsTab);
  const rawActiveSettingsTab = useIoTStore((s) => s.activeSettingsTab);
  const setActiveSettingsTab = useIoTStore((s) => s.setActiveSettingsTab);
  const hasLightingSegments = useIoTStore((s) => s.segments.some(isLightingOutputSegment));

  const activeSettingsTab = resolveSettingsTabId(rawActiveSettingsTab, isAndroidNative);
  const dashboardReduced = useDashboardReducedMotion();
  const reduceMotion = dashboardReduced;
  const submenuLayoutId = useId();

  const visiblePrimaryViews = PRIMARY_NAV_VIEWS.filter((view) =>
    canBridgeUserView(bridgeUser, view),
  );

  const [accordionState, setAccordionState] = useState<{
    forView: WorkspaceView;
    open: WorkspaceView | null;
  }>(() => ({
    forView: activeWorkspaceView,
    open: activeWorkspaceView !== "home" ? activeWorkspaceView : null,
  }));

  const openSection =
    accordionState.forView === activeWorkspaceView
      ? accordionState.open
      : activeWorkspaceView !== "home"
        ? activeWorkspaceView
        : null;

  const itemClass = `relative flex items-center rounded-lg border border-transparent text-sm font-normal text-text-secondary transition-colors duration-150 hover:bg-sidebar-hover hover:text-sidebar-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
    isSidebarCollapsed
      ? "size-9 justify-center px-0 py-0"
      : "h-9 w-full justify-between gap-2.5 px-2.5 py-0 text-start max-md:mx-auto max-md:w-9 max-md:justify-center max-md:px-0"
  }`;

  const getActiveSubItemId = (view: WorkspaceView): string | null => {
    if (activeWorkspaceView !== view) return null;

    if (view === "easy_setup") return activeEasySetupTab;

    if (view === "modules") return activeModulesTab;

    if (view === "automations") return activeAutomationsTab;

    if (view === "settings") return activeSettingsTab;

    return null;
  };

  const handleParentClick = (view: WorkspaceView, hasChildren: boolean, isDisabled: boolean) => {
    if (isDisabled) return;

    if (!hasChildren) {
      setAccordionState({ forView: view, open: null });
      setActiveWorkspaceView(view);

      return;
    }

    if (isSidebarCollapsed) {
      setIsSidebarCollapsed?.(false);
      setAccordionState({ forView: activeWorkspaceView, open: view });

      return;
    }

    setAccordionState({
      forView: activeWorkspaceView,
      open: openSection === view ? null : view,
    });
  };

  const handleSubItemClick = (view: WorkspaceView, subId: string) => {
    if (view === "easy_setup") {
      const matched = EASY_SETUP_TABS.find((tab) => tab.id === subId);

      if (matched) setActiveEasySetupTab(matched.id);
    } else if (view === "modules") {
      const matched = MODULES_TABS.find((tab) => tab.id === subId);

      if (matched) setActiveModulesTab(matched.id);
    } else if (view === "automations") {
      setActiveAutomationsTab(subId === "manage" ? "manage" : "create");
    } else if (view === "settings") {
      setActiveSettingsTab(subId);
    }

    setAccordionState({ forView: view, open: view });
    setActiveWorkspaceView(view);
  };

  const renderNavItem = (view: WorkspaceView) => {
    const meta = WORKSPACE_VIEW_META[view];
    const NavIcon = meta.navIcon;
    const isDisabled = view === "lighting" && !hasLightingSegments;

    const subItems = isDisabled
      ? null
      : getSubItemsForView(view, canEditHardware, isAndroidNative, canUseVoice);

    const hasChildren = Boolean(subItems && subItems.length > 0);
    const isExpanded = hasChildren && openSection === view && !isSidebarCollapsed;
    const isParentActive = activeWorkspaceView === view;
    const activeSubId = getActiveSubItemId(view);

    const tooltipLabel = isDisabled
      ? `${meta.title} — برای فعال‌سازی، یک خروجی با نوع «تجهیزات روشنایی» اضافه کن`
      : meta.title;

    const navButton = (
      <Button
        variant="ghost"
        type="button"
        disabled={isDisabled}
        aria-disabled={isDisabled || undefined}
        onPointerEnter={!isDisabled && view !== "home" ? preloadWorkspaceSection : undefined}
        onFocus={!isDisabled && view !== "home" ? preloadWorkspaceSection : undefined}
        onClick={() => handleParentClick(view, hasChildren, isDisabled)}
        className={`${itemClass} ${
          isDisabled
            ? "cursor-not-allowed opacity-40 hover:bg-transparent hover:text-text-secondary"
            : isParentActive
              ? "border-sidebar-border bg-sidebar-hover font-medium text-sidebar-text dark:shadow-[inset_0_1px_0_var(--edge-highlight)]"
              : ""
        }`}
        aria-current={isParentActive && !hasChildren ? "page" : undefined}
        aria-expanded={hasChildren ? isExpanded : undefined}
        aria-label={tooltipLabel}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <NavIcon className="size-4 shrink-0 text-sidebar-muted" strokeWidth={1.5} />
          {!isSidebarCollapsed && <span className="truncate text-sm">{meta.title}</span>}
        </div>
        {!isSidebarCollapsed && hasChildren && (
          <ChevronLeft
            aria-hidden="true"
            strokeWidth={1.5}
            className={`hidden size-3.5 shrink-0 text-sidebar-muted transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none md:block ${
              isExpanded ? "-rotate-90 text-sidebar-text" : "rotate-0"
            }`}
          />
        )}
      </Button>
    );

    return (
      <div key={view} className="min-w-0">
        <SidebarTooltip label={tooltipLabel} enabled={Boolean(isSidebarCollapsed) || isDisabled}>
          {isDisabled ? (
            <span className="block min-w-0 cursor-not-allowed">{navButton}</span>
          ) : (
            navButton
          )}
        </SidebarTooltip>

        <AutoHeight
          deps={[isExpanded, view]}
          transition={{ duration: 0.2 }}
          className="hidden md:block"
        >
          <AnimatePresence initial={false}>
            {isExpanded && subItems && (
              <m.ul
                key={`${view}-submenu`}
                variants={reduceMotion ? undefined : SUBMENU_VARIANTS}
                initial={reduceMotion ? false : "closed"}
                animate={reduceMotion ? { opacity: 1 } : "open"}
                exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : "closed"}
                aria-label={`زیرمنوی ${meta.title}`}
                className="relative mt-1 ms-4 flex min-w-0 flex-col gap-0.5 border-s border-sidebar-border ps-2"
              >
                {subItems.map((sub) => {
                  const isSubActive = activeSubId === sub.id;
                  const SubIcon = sub.icon;

                  return (
                    <m.li
                      key={sub.id}
                      variants={reduceMotion ? undefined : SUBMENU_ITEM_VARIANTS}
                      className="relative min-w-0"
                    >
                      <button
                        type="button"
                        onClick={() => handleSubItemClick(view, sub.id)}
                        aria-current={isSubActive ? "page" : undefined}
                        className={`group/sub relative flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-start text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                          isSubActive
                            ? "font-medium text-sidebar-text"
                            : "font-normal text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-text"
                        }`}
                      >
                        {isSubActive && (
                          <m.div
                            layoutId={reduceMotion ? undefined : submenuLayoutId}
                            transition={reduceMotion ? { duration: 0 } : SPRING_LAYOUT}
                            className="absolute inset-0 rounded-md border border-sidebar-border bg-sidebar-hover dark:shadow-[inset_0_1px_0_var(--edge-highlight-soft)]"
                          />
                        )}
                        <SubIcon
                          aria-hidden="true"
                          strokeWidth={1.75}
                          className={`relative z-10 size-3.5 shrink-0 transition-colors duration-150 ${
                            isSubActive
                              ? "text-accent3"
                              : "text-sidebar-muted group-hover/sub:text-sidebar-text"
                          }`}
                        />
                        <span className="relative z-10 truncate leading-5">{sub.label}</span>
                      </button>
                    </m.li>
                  );
                })}
              </m.ul>
            )}
          </AnimatePresence>
        </AutoHeight>
      </div>
    );
  };

  return (
    <nav className="flex flex-col gap-1" aria-label="بخش‌های کاربری">
      {!isSidebarCollapsed && (
        <span className="mb-1.5 block px-2.5 text-xs font-normal text-sidebar-muted">
          فضای خانه
        </span>
      )}

      {visiblePrimaryViews.map(renderNavItem)}

      <div className="my-2 border-t border-sidebar-border" />

      {bridgeUser?.role === "owner" && renderNavItem("users")}
      {canBridgeUserView(bridgeUser, "settings") && renderNavItem("settings")}

      {isAndroidNative && canUseVoice && (
        <LazyAndroidVoiceButton variant="vertical" collapsed={isSidebarCollapsed} />
      )}
    </nav>
  );
}
