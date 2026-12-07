"use client";

import { AnimatePresence, m } from "motion/react";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { ChevronDown, Play, Settings2, Zap } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDashboardActions } from "@/features/dashboard/context/DashboardContext";
import type { Macro } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  DURATION,
  EASE_OUT,
  EASE_OUT_BACK,
  EXIT_DURATION,
  getStaggerDelay,
  TRANSITION_ENTER_QUICK,
} from "@/lib/ease";
import { triggerHaptic } from "@/lib/haptics";
import { PresenceGate } from "@/lib/presence-gate";
import { cn } from "@/lib/utils";
import { isMultiCharTextIcon, MacroGlyph } from "./macro-utils";
import { filterVisibleMacros } from "./macro-visibility";

export { MacroGlyph } from "./macro-utils";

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
export default function MacroSidebar({
  compact = false,
  dropup = false,
  className = "",
}: MacroSidebarProps) {
  const { handleExecuteMacro } = useDashboardActions();
  const reduceMotion = useDashboardReducedMotion();
  const macros = useIoTStore((s) => s.macros);
  const setActiveSettingsTab = useIoTStore((s) => s.setActiveSettingsTab);
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);

  const visibleMacros = useMemo(() => filterVisibleMacros(macros), [macros]);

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

      if (!menuRef.current) return;

      const items = Array.from(
        menuRef.current.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'),
      );

      if (items.length === 0) return;

      const activeElement = document.activeElement;

      const currentIndex =
        activeElement instanceof HTMLButtonElement ? items.indexOf(activeElement) : -1;

      if (event.key === "ArrowDown") {
        event.preventDefault();
        const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
        items[nextIndex]?.focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        const prevIndex = currentIndex <= 0 ? items.length - 1 : (currentIndex - 1) % items.length;
        items[prevIndex]?.focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        items[0]?.focus();
      } else if (event.key === "End") {
        event.preventDefault();
        items[items.length - 1]?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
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
      void handleExecuteMacro(macro);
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

  if (visibleMacros.length === 0) {
    return null;
  }

  const triggerPadding = compact ? "ps-1.5 pe-2.5" : "ps-1.5 pe-3";

  if (visibleMacros.length === 1) {
    const singleMacro = visibleMacros[0];
    const isRunning = recentMacroId === singleMacro.id;

    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              onClick={() => executeMacro(singleMacro)}
              aria-label={`اجرای دکمه سفارشی ${singleMacro.title}`}
              className={cn(
                "group inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-xl border bg-card-bg-solid/95 text-[13px] font-semibold text-text-primary backdrop-blur-md transition-[background-color,border-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main active:scale-[0.96] motion-reduce:transition-none",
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
                    initial={reduceMotion ? false : { opacity: 0, scale: 0.72 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={
                      reduceMotion
                        ? { duration: 0 }
                        : { duration: DURATION.quick, ease: EASE_OUT_BACK }
                    }
                    className="inline-flex items-center justify-center"
                  >
                    <Check aria-hidden="true" strokeWidth={2.4} className="size-3.5" />
                  </m.span>
                ) : (
                  <MacroGlyph icon={singleMacro.icon} className="size-3.5" />
                )}
              </span>
              <span className="max-w-[9.5rem] truncate">{singleMacro.title}</span>
            </button>
          }
        />
        <TooltipContent>
          اجرای سریع «{singleMacro.title}» ({singleMacro.actions.length} فرمان)
        </TooltipContent>
      </Tooltip>
    );
  }

  const enterOffsetY = dropup ? 6 : -6;
  const exitOffsetY = dropup ? 4 : -4;
  const hasRecentExecution = recentMacroId !== null;

  return (
    <div ref={containerRef} dir="rtl" className={cn("relative shrink-0", className)}>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              ref={triggerRef}
              type="button"
              onClick={() => setIsOpen((prev) => !prev)}
              aria-expanded={isOpen}
              aria-haspopup="menu"
              aria-label="انتخاب و اجرای دکمه‌های سفارشی"
              className={cn(
                "group inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-xl border bg-card-bg-solid/95 text-[13px] font-semibold text-text-primary backdrop-blur-md transition-[background-color,border-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main active:scale-[0.96] motion-reduce:transition-none",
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
                    initial={reduceMotion ? false : { opacity: 0, scale: 0.72 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={
                      reduceMotion
                        ? { duration: 0 }
                        : { duration: DURATION.quick, ease: EASE_OUT_BACK }
                    }
                    className="inline-flex items-center justify-center"
                  >
                    <Check aria-hidden="true" strokeWidth={2.4} className="size-3.5" />
                  </m.span>
                ) : (
                  <Zap aria-hidden="true" strokeWidth={1.9} className="size-3.5" />
                )}
              </span>

              <span className="whitespace-nowrap">ماکروها</span>

              <span className="font-mono text-[11px] font-medium tabular-nums text-text-muted">
                {visibleMacros.length}
              </span>

              <ChevronDown
                aria-hidden="true"
                strokeWidth={1.8}
                className={cn(
                  "size-4 shrink-0 text-text-muted transition-[color,transform] duration-150 motion-reduce:transition-none",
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
            initial={reduceMotion ? false : { opacity: 0, y: enterOffsetY, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              reduceMotion
                ? { opacity: 0, transition: { duration: 0 } }
                : {
                    opacity: 0,
                    y: exitOffsetY,
                    scale: 0.97,
                    transition: { duration: EXIT_DURATION.quick, ease: EASE_OUT },
                  }
            }
            transition={
              reduceMotion ? { duration: 0 } : { duration: DURATION.quick, ease: EASE_OUT }
            }
            className={cn(
              "absolute left-1/2 z-50 w-72 max-w-[calc(100vw-1.5rem)] -translate-x-1/2 overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid text-right shadow-xl ring-1 ring-foreground/5",
              dropup ? "bottom-full mb-2.5 origin-bottom" : "top-full mt-2.5 origin-top",
            )}
          >
            <PresenceGate>
              {({ gate }) => (
                <div inert={gate.inert} style={gate.style} className="p-1.5">
                  <div className="flex items-center justify-between border-b border-border-color/70 px-2.5 pt-1 pb-2">
                    <span className="text-[11px] font-semibold text-text-secondary">
                      اجرای سریع ماکرو
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-text-muted">
                      {visibleMacros.length} مورد
                    </span>
                  </div>

                  <div className="custom-scrollbar mt-1 flex max-h-72 flex-col gap-0.5 overflow-y-auto pe-0.5">
                    {visibleMacros.map((macro, index) => {
                      const isRecent = recentMacroId === macro.id;

                      return (
                        <m.button
                          key={macro.id}
                          type="button"
                          role="menuitem"
                          initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={
                            reduceMotion
                              ? { duration: 0 }
                              : {
                                  ...TRANSITION_ENTER_QUICK,
                                  delay: 0.03 + getStaggerDelay(index, 0.02, 0.16),
                                }
                          }
                          onClick={() => executeMacro(macro)}
                          className={cn(
                            "group/macro flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl px-2 py-2 text-right transition-colors duration-150 focus-visible:bg-sidebar-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 active:scale-[0.99]",
                            isRecent
                              ? "bg-accent3/12 text-text-primary"
                              : "text-text-primary hover:bg-sidebar-hover",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={cn(
                                "flex h-9 shrink-0 items-center justify-center rounded-xl border transition-colors duration-150",
                                isRecent
                                  ? "border-accent3 bg-accent3 text-accent3-foreground"
                                  : "border-border-color bg-bg-main text-accent3 group-hover/macro:border-accent3/40 group-hover/macro:bg-accent3 group-hover/macro:text-accent3-foreground",
                                isMultiCharTextIcon(macro.icon) ? "min-w-9 px-1.5" : "w-9",
                              )}
                            >
                              <MacroGlyph icon={macro.icon} className="size-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-semibold text-text-primary">
                                {macro.title}
                              </span>
                              <span className="block text-[11px] tabular-nums text-text-muted">
                                {macro.actions.length} فرمان هم‌زمان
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
                              <Play strokeWidth={2} className="size-3" />
                            )}
                          </span>
                        </m.button>
                      );
                    })}
                  </div>

                  <div className="mt-1 border-t border-border-color/70 pt-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleManageMacros}
                      className="flex min-h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-text-secondary transition-colors hover:bg-sidebar-hover hover:text-text-primary focus-visible:bg-sidebar-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                    >
                      <Settings2 aria-hidden="true" className="size-3.5 shrink-0" />
                      <span>مدیریت دکمه‌های سفارشی</span>
                    </button>
                  </div>
                </div>
              )}
            </PresenceGate>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
