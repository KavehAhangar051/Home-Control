"use client";

import { AnimatePresence, m } from "motion/react";
import React, { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { ChevronDown, Play, Settings2, Zap } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDashboardActions } from "@/features/dashboard/context/DashboardContext";
import type { Macro } from "@/features/iot";
import { useBridgeAuthUser, useIoTStore } from "@/features/iot";
import { canBridgeUserEditHardwareConfig, canBridgeUserView } from "@/lib/authSessionBridge";
import {
  DURATION,
  EASE_OUT,
  EXIT_DURATION,
  getStaggerDelay,
  TRANSITION_ENTER_QUICK,
} from "@/lib/ease";
import { triggerHaptic } from "@/lib/haptics";
import { PresenceGate } from "@/lib/presence-gate";
import { cn } from "@/lib/utils";
import { isMultiCharTextIcon, MacroGlyph } from "./macro-utils";
import { filterFooterMacros } from "./macro-visibility";

export { MacroGlyph } from "./macro-utils";

const ZERO_TRANSITION = { duration: 0 } as const;
const CHECK_INITIAL = { opacity: 0, scale: 0.9 } as const;
const CHECK_ANIMATE = { opacity: 1, scale: 1 } as const;
const CHECK_TRANSITION = { duration: DURATION.quick, ease: EASE_OUT } as const;

const MENU_ANIMATE = { opacity: 1, y: 0, scale: 1 } as const;
const MENU_TRANSITION = { duration: DURATION.quick, ease: EASE_OUT } as const;
const MENU_EXIT_INSTANT = { opacity: 0, transition: ZERO_TRANSITION } as const;
const MENU_ENTER_DROPUP = { opacity: 0, y: 6, scale: 0.97 } as const;
const MENU_ENTER_DROPDOWN = { opacity: 0, y: -6, scale: 0.97 } as const;

const MENU_EXIT_DROPUP = {
  opacity: 0,
  y: 4,
  scale: 0.97,
  transition: { duration: EXIT_DURATION.quick, ease: EASE_OUT },
} as const;

const MENU_EXIT_DROPDOWN = {
  opacity: 0,
  y: -4,
  scale: 0.97,
  transition: { duration: EXIT_DURATION.quick, ease: EASE_OUT },
} as const;

const ITEM_INITIAL = { opacity: 0, y: 4 } as const;
const ITEM_ANIMATE = { opacity: 1, y: 0 } as const;

interface MacroMenuRowProps {
  macro: Macro;
  index: number;
  isRecent: boolean;
  reduceMotion: boolean;
  onExecute: (macro: Macro) => void;
}

const MacroMenuRow = React.memo(function MacroMenuRow({
  macro,
  index,
  isRecent,
  reduceMotion,
  onExecute,
}: MacroMenuRowProps) {
  const transition = useMemo(
    () =>
      reduceMotion
        ? ZERO_TRANSITION
        : {
            ...TRANSITION_ENTER_QUICK,
            delay: 0.025 + getStaggerDelay(index, 0.02, 0.14),
          },
    [index, reduceMotion],
  );

  const handleClick = useCallback(() => {
    onExecute(macro);
  }, [macro, onExecute]);

  return (
    <m.button
      type="button"
      role="menuitem"
      data-icon-active={isRecent ? "" : undefined}
      initial={reduceMotion ? false : ITEM_INITIAL}
      animate={ITEM_ANIMATE}
      transition={transition}
      onClick={handleClick}
      className={cn(
        "group/macro flex min-h-11 w-full cursor-pointer touch-manipulation items-center justify-between gap-2.5 rounded-xl px-2 py-2 text-start [-webkit-tap-highlight-color:transparent] transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:bg-sidebar-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 active:scale-[0.98]",
        isRecent ? "bg-accent3/12 text-text-primary" : "text-text-primary hover:bg-sidebar-hover",
      )}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <span
          className={cn(
            "flex h-9 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150",
            isRecent
              ? "border-accent3 bg-accent3 text-accent3-foreground"
              : "border-border-color bg-bg-main text-accent3 group-hover/macro:border-accent3/40 group-hover/macro:bg-accent3 group-hover/macro:text-accent3-foreground",
            isMultiCharTextIcon(macro.icon) ? "min-w-9 px-1.5" : "w-9",
          )}
        >
          <MacroGlyph
            {...(macro.icon !== undefined ? { icon: macro.icon } : {})}
            className="size-4"
          />
        </span>
        <span className="min-w-0 flex-1">
          <span
            className="block truncate text-xs font-semibold text-text-primary"
            title={macro.title}
          >
            {macro.title}
          </span>
          <span className="block text-micro tabular-nums text-text-muted">
            <bdi dir="ltr" className="tabular-nums">
              {macro.actions.length}
            </bdi>{" "}
            عملیات
          </span>
        </span>
      </span>

      <span
        aria-hidden="true"
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150",
          isRecent
            ? "border-accent3/40 bg-accent3/15 text-accent3"
            : "border-transparent bg-secondary/70 text-text-muted group-hover/macro:border-accent3/30 group-hover/macro:bg-accent3/12 group-hover/macro:text-accent3",
        )}
      >
        {isRecent ? (
          <Check strokeWidth={2.2} className="size-3.5" />
        ) : (
          <Play strokeWidth={2} className="size-3 translate-x-px" />
        )}
      </span>
    </m.button>
  );
});

interface MacroSidebarProps {
  compact?: boolean;
  dropup?: boolean;
  className?: string;
}

/**
 * Footer-anchored custom buttons (macros) launcher for desktop.
 * Harmonized with the dashboard's concentric surface language, unified `--accent3`
 * accent system, full keyboard menu navigation, and tactile execution feedback.
 */
function MacroSidebar({ compact = false, dropup = false, className = "" }: MacroSidebarProps) {
  const { handleExecuteMacro } = useDashboardActions();
  const reduceMotion = useDashboardReducedMotion();
  const bridgeUser = useBridgeAuthUser();
  const macros = useIoTStore((s) => s.macros);
  const segments = useIoTStore((s) => s.segments);
  const compositeDevices = useIoTStore((s) => s.compositeDevices);
  const setActiveSettingsTab = useIoTStore((s) => s.setActiveSettingsTab);
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);

  const canManageMacros =
    canBridgeUserView(bridgeUser, "settings") && canBridgeUserEditHardwareConfig(bridgeUser);

  const visibleMacros = useMemo(
    () =>
      filterFooterMacros(macros, {
        bridgeUser,
        segments,
        compositeDevices,
      }),
    [bridgeUser, compositeDevices, macros, segments],
  );

  const [isOpen, setIsOpen] = useState(false);
  const [recentMacroId, setRecentMacroId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const onCloseMenu = useEffectEvent((restoreFocus = false) => {
    setIsOpen(false);

    if (restoreFocus) {
      triggerRef.current?.focus({ preventScroll: true });
    }
  });

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Node ? event.target : null;

      if (containerRef.current && target && !containerRef.current.contains(target)) {
        onCloseMenu(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseMenu(true);

        return;
      }

      if (
        event.key !== "ArrowDown" &&
        event.key !== "ArrowUp" &&
        event.key !== "Home" &&
        event.key !== "End"
      ) {
        return;
      }

      const menuEl = menuRef.current;

      if (!menuEl) return;

      const items = menuEl.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)');

      if (items.length === 0) return;

      event.preventDefault();

      if (event.key === "Home") {
        items[0]?.focus();

        return;
      }

      if (event.key === "End") {
        items[items.length - 1]?.focus();

        return;
      }

      const activeElement = document.activeElement;
      let currentIndex = -1;

      if (activeElement instanceof HTMLButtonElement) {
        for (let i = 0; i < items.length; i += 1) {
          if (items[i] === activeElement) {
            currentIndex = i;
            break;
          }
        }
      }

      if (event.key === "ArrowDown") {
        const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
        items[nextIndex]?.focus();
      } else {
        const prevIndex = currentIndex <= 0 ? items.length - 1 : (currentIndex - 1) % items.length;
        items[prevIndex]?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown, { passive: true });
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!recentMacroId) return;

    const timer = setTimeout(() => setRecentMacroId(null), 1100);

    return () => clearTimeout(timer);
  }, [recentMacroId]);

  const executeMacro = useCallback(
    (macro: Macro) => {
      triggerHaptic("macro");
      void handleExecuteMacro(macro, "scene");
      setRecentMacroId(macro.id);
      setIsOpen(false);
    },
    [handleExecuteMacro],
  );

  const handleManageMacros = useCallback(() => {
    setIsOpen(false);
    setActiveSettingsTab("macros");
    setActiveWorkspaceView("settings");
  }, [setActiveSettingsTab, setActiveWorkspaceView]);

  const handleToggleOpen = useCallback(() => {
    setIsOpen((prev) => !prev);
  }, []);

  if (visibleMacros.length === 0) {
    return null;
  }

  const triggerPadding = compact ? "ps-1.5 pe-2.5" : "ps-1.5 pe-3";

  if (visibleMacros.length === 1) {
    const singleMacro = visibleMacros[0];
    if (!singleMacro) return null;
    const isRunning = recentMacroId === singleMacro.id;

    return (
      <div className="@container/macro-sidebar relative min-w-0 shrink-0">
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={() => executeMacro(singleMacro)}
                aria-label={`اجرای دکمه سفارشی ${singleMacro.title}`}
                className={cn(
                  "group inline-flex min-h-11 shrink-0 cursor-pointer touch-manipulation items-center gap-2 rounded-xl border bg-card-bg-solid @max-xs/macro-sidebar:gap-1.5 text-ui font-semibold text-text-primary shadow-xs transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main [-webkit-tap-highlight-color:transparent] active:scale-[0.96] motion-reduce:transition-none",
                  triggerPadding,
                  isRunning
                    ? "border-accent3/60 bg-accent3/12"
                    : "border-border-color hover:border-accent3/50 hover:bg-card-hover-bg",
                  className,
                )}
              >
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150",
                    isRunning
                      ? "border-accent3 bg-accent3 text-accent3-foreground"
                      : "border-border-color/80 bg-bg-main text-accent3 group-hover:border-accent3/40 group-hover:bg-accent3 group-hover:text-accent3-foreground",
                    isMultiCharTextIcon(singleMacro.icon) ? "min-w-7 px-1" : "w-7",
                  )}
                >
                  {isRunning ? (
                    <m.span
                      key="single-macro-check"
                      initial={reduceMotion ? false : CHECK_INITIAL}
                      animate={CHECK_ANIMATE}
                      transition={reduceMotion ? ZERO_TRANSITION : CHECK_TRANSITION}
                      className="inline-flex items-center justify-center"
                    >
                      <Check aria-hidden="true" strokeWidth={2.4} className="size-3.5" />
                    </m.span>
                  ) : (
                    <MacroGlyph
                      {...(singleMacro.icon !== undefined ? { icon: singleMacro.icon } : {})}
                      className="size-3.5"
                    />
                  )}
                </span>
                <span
                  className="max-w-[9.5rem] truncate @max-xs/macro-sidebar:max-w-24"
                  title={singleMacro.title}
                >
                  {singleMacro.title}
                </span>
              </button>
            }
          />
          <TooltipContent>
            اجرای سریع «{singleMacro.title}» ({singleMacro.actions.length} عملیات)
          </TooltipContent>
        </Tooltip>
      </div>
    );
  }

  const hasRecentExecution = recentMacroId !== null;
  const menuInitial = reduceMotion ? false : dropup ? MENU_ENTER_DROPUP : MENU_ENTER_DROPDOWN;

  const menuExit = reduceMotion
    ? MENU_EXIT_INSTANT
    : dropup
      ? MENU_EXIT_DROPUP
      : MENU_EXIT_DROPDOWN;

  return (
    <div
      ref={containerRef}
      dir="rtl"
      className={cn("@container/macro-sidebar relative min-w-0 shrink-0", className)}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              ref={triggerRef}
              type="button"
              onClick={handleToggleOpen}
              aria-expanded={isOpen}
              aria-haspopup="menu"
              aria-label="انتخاب و اجرای دکمه‌های سفارشی"
              className={cn(
                "group inline-flex min-h-11 shrink-0 cursor-pointer touch-manipulation items-center gap-2 rounded-xl border bg-card-bg-solid @max-xs/macro-sidebar:gap-1.5 text-ui font-semibold text-text-primary shadow-xs transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main [-webkit-tap-highlight-color:transparent] active:scale-[0.96] motion-reduce:transition-none",
                triggerPadding,
                isOpen || hasRecentExecution
                  ? "border-accent3/60 bg-accent3/10"
                  : "border-border-color hover:border-accent3/50 hover:bg-card-hover-bg",
              )}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150",
                  isOpen || hasRecentExecution
                    ? "border-accent3 bg-accent3 text-accent3-foreground"
                    : "border-border-color/80 bg-bg-main text-accent3 group-hover:border-accent3/40 group-hover:bg-accent3 group-hover:text-accent3-foreground",
                )}
              >
                {hasRecentExecution ? (
                  <m.span
                    key="multi-macro-check"
                    initial={reduceMotion ? false : CHECK_INITIAL}
                    animate={CHECK_ANIMATE}
                    transition={reduceMotion ? ZERO_TRANSITION : CHECK_TRANSITION}
                    className="inline-flex items-center justify-center"
                  >
                    <Check aria-hidden="true" strokeWidth={2.4} className="size-3.5" />
                  </m.span>
                ) : (
                  <Zap aria-hidden="true" strokeWidth={1.9} className="size-3.5" />
                )}
              </span>

              <span className="whitespace-nowrap">ماکروها</span>

              <span className="font-mono text-micro font-medium tabular-nums text-text-muted">
                {visibleMacros.length}
              </span>

              <ChevronDown
                aria-hidden="true"
                strokeWidth={1.8}
                className={cn(
                  "size-4 shrink-0 text-text-muted transition-[color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none",
                  dropup
                    ? isOpen
                      ? "rotate-0 text-accent3"
                      : "rotate-180 group-hover:text-text-primary"
                    : isOpen
                      ? "rotate-180 text-accent3"
                      : "rotate-0 group-hover:text-text-primary",
                )}
              />
            </button>
          }
        />
        <TooltipContent>دکمه‌های سفارشی و سناریوهای سریع</TooltipContent>
      </Tooltip>

      <AnimatePresence>
        {isOpen && (
          <m.div
            key="macro-sidebar-menu"
            ref={menuRef}
            role="menu"
            aria-label="فهرست دکمه‌های سفارشی"
            initial={menuInitial}
            animate={MENU_ANIMATE}
            exit={menuExit}
            transition={reduceMotion ? ZERO_TRANSITION : MENU_TRANSITION}
            className={cn(
              "absolute left-1/2 z-50 w-72 max-w-[calc(100vw-1.5rem)] -translate-x-1/2 overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid text-start shadow-xl ring-1 ring-foreground/5",
              dropup ? "bottom-full mb-2.5 origin-bottom" : "top-full mt-2.5 origin-top",
            )}
          >
            <PresenceGate>
              {({ gate }) => (
                <div inert={gate.inert} style={gate.style} className="p-1">
                  <div className="flex items-center justify-between border-b border-border-color/70 px-2.5 pt-1 pb-2">
                    <span className="text-micro font-semibold text-text-secondary">
                      اجرای سریع ماکرو
                    </span>
                    <span className="font-mono text-nano tabular-nums text-text-muted">
                      {visibleMacros.length} مورد
                    </span>
                  </div>

                  <div className="custom-scrollbar mt-1 flex max-h-72 flex-col gap-0.5 overflow-y-auto overscroll-contain pe-0.5">
                    {visibleMacros.map((macro, index) => (
                      <MacroMenuRow
                        key={macro.id}
                        macro={macro}
                        index={index}
                        isRecent={recentMacroId === macro.id}
                        reduceMotion={reduceMotion}
                        onExecute={executeMacro}
                      />
                    ))}
                  </div>

                  {canManageMacros && (
                    <div className="mt-1 border-t border-border-color/70 pt-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleManageMacros}
                        className="flex min-h-11 w-full cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-micro font-semibold text-text-secondary transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-sidebar-hover hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.98] focus-visible:bg-sidebar-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                      >
                        <Settings2 aria-hidden="true" className="size-3.5 shrink-0" />
                        <span>مدیریت دکمه‌های سفارشی</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </PresenceGate>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default React.memo(MacroSidebar);
