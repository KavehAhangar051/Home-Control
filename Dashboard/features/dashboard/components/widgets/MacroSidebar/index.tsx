"use client";

import { AnimatePresence, m, useReducedMotion } from "motion/react";
import React, { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { ChevronDown, Play, Settings2, Zap } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDashboard } from "@/features/dashboard/context/DashboardContext";
import type { Macro } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import { DURATION, EASE_IN, EASE_OUT, EXIT_DURATION } from "@/lib/ease";
import { triggerHaptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

interface MacroSidebarProps {
  compact?: boolean;
  dropup?: boolean;
  className?: string;
}

const BIDI_CHARS_REGEX = /[\u200c\u200f\u202a-\u202e]/g;
const MULTI_SPACE_REGEX = /\s+/g;

export function filterVisibleMacros(macros: readonly Macro[]): Macro[] {
  return macros.filter(
    (macro) =>
      macro.title.replace(BIDI_CHARS_REGEX, "").replace(MULTI_SPACE_REGEX, " ").trim() !==
      "تمام سگمنت ها روشن",
  );
}

export function isMultiCharTextIcon(icon?: string): boolean {
  if (!icon || hasIcon(icon)) return false;

  const trimmed = icon.trim();

  return trimmed.length > 2 && /^[\w.-]+$/.test(trimmed);
}

export function MacroGlyph({
  icon,
  className = "size-3.5",
}: {
  icon?: string;
  className?: string;
}) {
  if (icon) {
    if (hasIcon(icon)) {
      return React.createElement(getSegmentIcon(icon), {
        className: cn(className, "shrink-0"),
        strokeWidth: 1.9,
        "aria-hidden": true,
      });
    }

    if (isMultiCharTextIcon(icon)) {
      return (
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center justify-center px-1 font-mono text-[10px] font-semibold tracking-tight leading-none"
          dir="ltr"
        >
          {icon.trim()}
        </span>
      );
    }

    return (
      <span
        aria-hidden="true"
        className="inline-flex shrink-0 items-center justify-center text-sm leading-none"
      >
        {icon}
      </span>
    );
  }

  return <Zap aria-hidden="true" strokeWidth={1.9} className={cn(className, "shrink-0")} />;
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
  const { handleExecuteMacro } = useDashboard();
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const prefersReduced = useReducedMotion();
  const reduceMotion = !animationsEnabled || Boolean(prefersReduced);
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
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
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

      const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);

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
                "group inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-xl border bg-card-bg-solid/95 text-[13px] font-semibold text-text-primary backdrop-blur-md transition-[background-color,border-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main active:scale-[0.97] motion-reduce:transition-none",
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
                  <Check aria-hidden="true" strokeWidth={2.4} className="size-3.5" />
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
                "group inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-xl border bg-card-bg-solid/95 text-[13px] font-semibold text-text-primary backdrop-blur-md transition-[background-color,border-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main active:scale-[0.97] motion-reduce:transition-none",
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
                  <Check aria-hidden="true" strokeWidth={2.4} className="size-3.5" />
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
                    transition: { duration: EXIT_DURATION.quick, ease: EASE_IN },
                  }
            }
            transition={
              reduceMotion ? { duration: 0 } : { duration: DURATION.quick, ease: EASE_OUT }
            }
            className={cn(
              "absolute left-1/2 z-50 w-72 max-w-[calc(100vw-1.5rem)] -translate-x-1/2 overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid p-1.5 text-right shadow-xl ring-1 ring-foreground/5",
              dropup ? "bottom-full mb-2.5 origin-bottom" : "top-full mt-2.5 origin-top",
            )}
          >
            <div className="flex items-center justify-between border-b border-border-color/70 px-2.5 pt-1 pb-2">
              <span className="text-[11px] font-semibold text-text-secondary">
                اجرای سریع ماکرو
              </span>
              <span className="font-mono text-[10px] tabular-nums text-text-muted">
                {visibleMacros.length} مورد
              </span>
            </div>

            <div className="custom-scrollbar mt-1 flex max-h-72 flex-col gap-0.5 overflow-y-auto pe-0.5">
              {visibleMacros.map((macro) => {
                const isRecent = recentMacroId === macro.id;

                return (
                  <button
                    key={macro.id}
                    type="button"
                    role="menuitem"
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
                  </button>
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
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
