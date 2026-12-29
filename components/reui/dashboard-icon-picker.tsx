"use client";

import { LayoutGrid as IconModeGlyph, Smile, X } from "@/components/ui/dashboard-direct-icons";
import { AnimatePresence, m, type Transition } from "motion/react";
import React, {
  type CSSProperties,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { ChevronDown } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getSegmentIcon, hasIcon, useMediaQuery, usePreferencesStore } from "@/features/iot";
import { ANDROID_BACK_PRIORITY } from "@/lib/capacitor/androidBackNavigation";
import { useAndroidBackHandler } from "@/lib/capacitor/useAndroidBackButton";
import {
  EASE_DRAWER,
  TRANSITION_BACKDROP_ENTER,
  TRANSITION_BACKDROP_EXIT,
  TRANSITION_ENTER_STANDARD,
  TRANSITION_EXIT_STANDARD,
} from "@/lib/ease";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";
import { cn } from "@/lib/utils";
import type { DashboardIconStyle } from "@/lib/dashboardIconStyles";

export interface DashboardIconPickerProps {
  label: string;
  isOptional?: boolean;
  selectedIcon: string;
  onSelectIcon: (val: string) => void;
  /** Optional text/emoji direct entry inside the picker (used by Settings -> Macros). */
  allowCustomText?: boolean;
  inputId?: string;
  className?: string;
}

const LazyEmojiPicker = lazy(() =>
  import("@/components/reui/c-emoji-picker-1").then((module) => ({
    default: module.CEmojiPicker1,
  })),
);

const LazyLineIconPicker = lazy(() =>
  import("@/components/reui/line-icon-picker").then((module) => ({
    default: module.LineIconPicker,
  })),
);

const CUSTOM_KEY_RE = /^[\w.-]+$/;
const REDUCED_TRANSITION: Transition = { duration: 0 };
const DRAWER_TRANSITION: Transition = { duration: 0.28, ease: EASE_DRAWER };
const BACKDROP_INITIAL = { opacity: 0 } as const;
const BACKDROP_ANIMATE = { opacity: 1 } as const;
const BACKDROP_EXIT = { opacity: 0, transition: TRANSITION_BACKDROP_EXIT } as const;
const BACKDROP_EXIT_REDUCED = { opacity: 0, transition: REDUCED_TRANSITION } as const;
const DESKTOP_INITIAL = { opacity: 0, scale: 0.96, y: 10 } as const;
const DESKTOP_ANIMATE = { opacity: 1, scale: 1, y: 0 } as const;

const DESKTOP_EXIT = {
  opacity: 0,
  scale: 0.97,
  y: 6,
  transition: TRANSITION_EXIT_STANDARD,
} as const;

const MOBILE_INITIAL = { y: "100%" } as const;
const MOBILE_ANIMATE = { y: 0 } as const;
const MOBILE_EXIT = { y: "100%", transition: TRANSITION_EXIT_STANDARD } as const;

let iconCatalogPromise: Promise<typeof import("@/features/iot/utils/iconCatalog")> | null = null;

function loadIconCatalog() {
  if (!iconCatalogPromise) {
    iconCatalogPromise = import("@/features/iot/utils/iconCatalog").catch((cause: unknown) => {
      iconCatalogPromise = null;

      if (cause instanceof Error) throw cause;
      throw new Error("بارگذاری فهرست آیکون‌ها ناموفق بود.");
    });
  }

  return iconCatalogPromise;
}

type CSSPropertiesWithVars = CSSProperties & Record<`--${string}`, string>;

const EMOJI_PANEL_STYLE: CSSPropertiesWithVars = {
  "--emoji-picker-list-height": "clamp(220px, 44dvh, 340px)",
};

function isCustomAsciiTag(value: string): boolean {
  const trimmed = value.trim();

  return trimmed.length > 2 && CUSTOM_KEY_RE.test(trimmed);
}

function renderSelectedGlyph(selectedIcon: string, iconStyle: DashboardIconStyle) {
  if (!selectedIcon) return null;

  if (hasIcon(selectedIcon)) {
    return React.createElement(getSegmentIcon(selectedIcon), {
      iconStyleOverride: iconStyle,
      strokeWidth: 1.75,
      className: "size-4.5 text-accent3",
      "aria-hidden": true,
    });
  }

  if (isCustomAsciiTag(selectedIcon)) {
    return (
      <span
        aria-hidden="true"
        className="rounded bg-card-hover-bg px-1.5 py-0.5 font-mono text-micro font-semibold text-accent3"
      >
        {selectedIcon.trim()}
      </span>
    );
  }

  return (
    <span aria-hidden="true" className="text-base leading-none">
      {selectedIcon}
    </span>
  );
}

function getSelectedLabel(selectedIcon: string, selectedIconLabel: string | null): string {
  if (!selectedIcon) return "انتخاب آیکون یا ایموجی";

  if (hasIcon(selectedIcon)) {
    return selectedIconLabel ?? "آیکون انتخاب‌شده";
  }

  return isCustomAsciiTag(selectedIcon) ? "برچسب دلخواه" : "ایموجی انتخاب شد";
}

/**
 * Mobile-first Dashboard Icon & Emoji Picker:
 * - Compact 44px form trigger with optional quick-clear action
 * - Opens a Bottom Sheet on mobile (< md) and centered Dialog on desktop (md:+)
 * - Houses unified unboxed `@reui/c-emoji-picker-1` and categorized `LineIconPicker`
 */
export function DashboardIconPicker({
  label,
  isOptional = true,
  selectedIcon,
  onSelectIcon,
  allowCustomText = false,
  inputId,
  className,
}: DashboardIconPickerProps) {
  const dashboardIconStyle = usePreferencesStore((state) => state.dashboardIconStyle);
  const reduceMotion = useDashboardReducedMotion();
  const isLiteTier = useIsLitePerformanceTier();
  const animationsEnabled = !reduceMotion;
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const generatedId = useId();
  const titleId = `dashboard-icon-title-${generatedId}`;
  const dialogId = `dashboard-icon-dialog-${generatedId}`;
  const iconModeRadioName = `${dialogId}-mode`;
  const textInputId = inputId ?? `dashboard-icon-input-${generatedId}`;

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isModalActive, setIsModalActive] = useState(false);

  const [iconMode, setIconMode] = useState<"emoji" | "hugeicons">(() =>
    selectedIcon && !hasIcon(selectedIcon) ? "emoji" : "hugeicons",
  );

  const [customDraft, setCustomDraft] = useState(selectedIcon);

  const [selectedIconLabel, setSelectedIconLabel] = useState<{ key: string; label: string } | null>(
    null,
  );

  const openPicker = useCallback(() => {
    setCustomDraft(selectedIcon);

    const nextIconMode = selectedIcon ? (hasIcon(selectedIcon) ? "hugeicons" : "emoji") : iconMode;

    setIconMode(nextIconMode);

    if (nextIconMode === "hugeicons") void loadIconCatalog().catch(() => undefined);
    setIsModalActive(true);
    setIsOpen(true);
  }, [selectedIcon, iconMode]);

  const closePicker = useCallback(() => {
    setIsOpen(false);
  }, []);

  useAndroidBackHandler(ANDROID_BACK_PRIORITY.PICKER, isOpen, () => {
    closePicker();

    return true;
  });

  const handleSelectLineIcon = useCallback(
    (picked: string) => {
      onSelectIcon(picked);
      void loadIconCatalog()
        .then(({ getIconPersianLabel }) => {
          setSelectedIconLabel({
            key: picked,
            label: getIconPersianLabel(picked) ?? picked,
          });
        })
        .catch(() => setSelectedIconLabel({ key: picked, label: picked }));
    },
    [onSelectIcon],
  );

  const handleEmojiPick = useCallback(
    (picked: string | null) => {
      onSelectIcon(picked ?? "");

      if (picked) closePicker();
    },
    [onSelectIcon, closePicker],
  );

  useEffect(() => {
    if (!isOpen || !selectedIcon || !hasIcon(selectedIcon)) return;

    let cancelled = false;
    void loadIconCatalog()
      .then(({ getIconPersianLabel }) => {
        if (!cancelled) {
          setSelectedIconLabel({
            key: selectedIcon,
            label: getIconPersianLabel(selectedIcon) ?? selectedIcon,
          });
        }
      })
      .catch(() => {
        if (!cancelled) setSelectedIconLabel({ key: selectedIcon, label: selectedIcon });
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedIcon]);

  const resolvedSelectedIconLabel =
    selectedIconLabel?.key === selectedIcon ? selectedIconLabel.label : null;

  useEffect(() => {
    if (!isModalActive) return;

    previousFocusRef.current =
      triggerRef.current ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null);

    const portalRoot = dialogRef.current?.parentElement;
    const inerted: Array<{ element: HTMLElement; wasInert: boolean }> = [];
    const bodyChildren = document.body.children;

    for (let i = 0; i < bodyChildren.length; i += 1) {
      const child = bodyChildren[i];

      if (!(child instanceof HTMLElement) || child === portalRoot) continue;
      inerted.push({ element: child, wasInert: child.inert });
      child.inert = true;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusableElements = () => {
      if (!dialogRef.current) return [];

      const raw = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );

      const candidates: HTMLElement[] = [];

      for (let i = 0; i < raw.length; i += 1) {
        const element = raw[i];

        if (
          element &&
          element.getClientRects().length > 0 &&
          !element.closest('[hidden], [inert], [aria-hidden="true"]')
        ) {
          candidates.push(element);
        }
      }

      const tabStopByRadioGroup = new Map<string, HTMLInputElement>();

      for (let i = 0; i < candidates.length; i += 1) {
        const element = candidates[i];

        if (!(element instanceof HTMLInputElement) || element.type !== "radio" || !element.name) {
          continue;
        }

        const currentTabStop = tabStopByRadioGroup.get(element.name);

        if (!currentTabStop || element.checked) tabStopByRadioGroup.set(element.name, element);
      }

      const filtered: HTMLElement[] = [];

      for (let i = 0; i < candidates.length; i += 1) {
        const element = candidates[i];
        if (!element) continue;

        if (!(element instanceof HTMLInputElement) || element.type !== "radio" || !element.name) {
          filtered.push(element);
        } else if (tabStopByRadioGroup.get(element.name) === element) {
          filtered.push(element);
        }
      }

      return filtered;
    };

    const focusFrame = window.requestAnimationFrame(() => {
      dialogRef.current?.querySelector<HTMLElement>("[data-dialog-initial-focus]")?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closePicker();

        return;
      }

      if (event.key !== "Tab" || !dialogRef.current) return;

      const focusable = focusableElements();
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (!first || !last) {
        event.preventDefault();
        dialogRef.current.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (
        dialogRef.current &&
        event.target instanceof Node &&
        !dialogRef.current.contains(event.target)
      ) {
        (focusableElements()[0] ?? dialogRef.current).focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("focusin", handleFocusIn, true);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("focusin", handleFocusIn, true);
      document.body.style.overflow = previousOverflow;

      for (let i = 0; i < inerted.length; i += 1) {
        const item = inerted[i];
        if (item) item.element.inert = item.wasInert;
      }
    };
  }, [isModalActive, closePicker]);

  useEffect(() => {
    if (!isModalActive) previousFocusRef.current?.focus();
  }, [isModalActive]);

  const sheetPortal =
    typeof document !== "undefined"
      ? createPortal(
          <AnimatePresence onExitComplete={() => setIsModalActive(false)}>
            {isOpen && (
              <m.div
                key="dashboard-icon-picker-backdrop"
                dir="rtl"
                initial={reduceMotion ? false : BACKDROP_INITIAL}
                animate={BACKDROP_ANIMATE}
                exit={reduceMotion ? BACKDROP_EXIT_REDUCED : BACKDROP_EXIT}
                transition={reduceMotion ? REDUCED_TRANSITION : TRANSITION_BACKDROP_ENTER}
                onClick={closePicker}
                className={cn(
                  "fixed inset-0 z-130 flex items-end justify-center bg-black/60 md:items-center md:p-4",
                  !isLiteTier && "backdrop-blur-xs",
                )}
              >
                <m.div
                  key="dashboard-icon-picker-surface"
                  initial={reduceMotion ? false : isDesktop ? DESKTOP_INITIAL : MOBILE_INITIAL}
                  animate={isDesktop ? DESKTOP_ANIMATE : MOBILE_ANIMATE}
                  exit={
                    reduceMotion ? BACKDROP_EXIT_REDUCED : isDesktop ? DESKTOP_EXIT : MOBILE_EXIT
                  }
                  transition={
                    reduceMotion
                      ? REDUCED_TRANSITION
                      : isDesktop
                        ? TRANSITION_ENTER_STANDARD
                        : DRAWER_TRANSITION
                  }
                  ref={dialogRef}
                  id={dialogId}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby={titleId}
                  tabIndex={-1}
                  onClick={(event) => event.stopPropagation()}
                  className="flex max-h-[min(86dvh,720px)] w-full flex-col overflow-hidden overscroll-contain rounded-t-3xl border border-b-0 border-border-color bg-card-bg-solid pb-[env(safe-area-inset-bottom)] text-start shadow-2xl md:max-h-[min(82dvh,680px)] md:max-w-lg md:rounded-2xl md:border-b md:pb-0"
                >
                  <div className="flex justify-center pt-2.5 pb-1 md:hidden" aria-hidden="true">
                    <span className="h-1 w-10 rounded-full bg-border-color" />
                  </div>

                  <div className="flex items-center justify-between gap-2 border-b border-border-color px-4 py-3">
                    <h3 id={titleId} className="heading-item min-w-0 truncate font-sans">
                      {label}
                    </h3>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {selectedIcon && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectIcon("");
                            closePicker();
                          }}
                          className={cn(
                            "min-h-11 cursor-pointer rounded-lg border border-input bg-bg-main px-3 text-xs font-medium text-text-secondary hover:border-destructive hover:text-destructive [-webkit-tap-highlight-color:transparent] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                            animationsEnabled
                              ? "transition-[border-color,color,transform]"
                              : "transition-none",
                            "motion-reduce:transition-none",
                          )}
                        >
                          حذف آیکون
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={closePicker}
                        aria-label="بستن پنجره انتخاب آیکون"
                        data-dialog-initial-focus
                        className={cn(
                          "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-input bg-bg-main text-text-secondary hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                          animationsEnabled ? "transition-[color,transform]" : "transition-none",
                          "motion-reduce:transition-none",
                        )}
                      >
                        <X className="size-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5 border-b border-border-color bg-bg-main/50 px-3.5 py-2.5">
                    <fieldset className="grid grid-cols-2 gap-1 rounded-xl border border-input bg-bg-main p-1">
                      <legend className="sr-only">نوع آیکون</legend>
                      <label
                        className={cn(
                          "inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold focus-within:outline-2 focus-within:outline-offset-[-2px] focus-within:outline-ring",
                          animationsEnabled ? "transition-colors" : "transition-none",
                          "motion-reduce:transition-none",
                          iconMode === "hugeicons"
                            ? "bg-accent3 text-accent3-foreground shadow-2xs"
                            : "text-text-secondary hover:text-text-primary",
                        )}
                      >
                        <input
                          type="radio"
                          name={iconModeRadioName}
                          value="hugeicons"
                          checked={iconMode === "hugeicons"}
                          onChange={() => setIconMode("hugeicons")}
                          className="sr-only"
                        />
                        <IconModeGlyph className="size-3.5" strokeWidth={1.85} aria-hidden="true" />
                        <span>آیکون خطی</span>
                      </label>
                      <label
                        className={cn(
                          "inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold focus-within:outline-2 focus-within:outline-offset-[-2px] focus-within:outline-ring",
                          animationsEnabled ? "transition-colors" : "transition-none",
                          "motion-reduce:transition-none",
                          iconMode === "emoji"
                            ? "bg-accent3 text-accent3-foreground shadow-2xs"
                            : "text-text-secondary hover:text-text-primary",
                        )}
                      >
                        <input
                          type="radio"
                          name={iconModeRadioName}
                          value="emoji"
                          checked={iconMode === "emoji"}
                          onChange={() => setIconMode("emoji")}
                          className="sr-only"
                        />
                        <Smile className="size-3.5" strokeWidth={1.85} aria-hidden="true" />
                        <span>ایموجی</span>
                      </label>
                    </fieldset>

                    {allowCustomText && (
                      <div className="flex items-center gap-2">
                        <label htmlFor={textInputId} className="sr-only">
                          {label}
                        </label>
                        <Input
                          id={textInputId}
                          name={textInputId}
                          autoComplete="off"
                          value={customDraft}
                          maxLength={24}
                          onChange={(event) => {
                            const val = event.target.value;
                            setCustomDraft(val);
                            onSelectIcon(val);
                          }}
                          onKeyDown={(event) => {
                            if (
                              event.key === "Enter" &&
                              !event.nativeEvent.isComposing &&
                              event.keyCode !== 229
                            ) {
                              event.preventDefault();
                              onSelectIcon(customDraft.trim());
                              closePicker();
                            }
                          }}
                          placeholder="یا متن کوتاه دلخواه (مثلاً 💡 یا ON)…"
                          className="h-11 flex-1 text-start font-sans text-base sm:text-sm"
                        />
                        {customDraft.trim().length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectIcon(customDraft.trim());
                              closePicker();
                            }}
                            className={cn(
                              "min-h-11 shrink-0 cursor-pointer rounded-lg bg-accent3 px-3 text-xs font-semibold text-accent3-foreground pointer-fine:hover:bg-accent3-dark [-webkit-tap-highlight-color:transparent] active:scale-[0.97]",
                              animationsEnabled
                                ? "transition-[background-color,transform]"
                                : "transition-none",
                              "motion-reduce:transition-none",
                            )}
                          >
                            اعمال
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="min-h-0 flex-1 overflow-hidden">
                    <Suspense
                      fallback={
                        <div
                          role="status"
                          aria-live="polite"
                          className="flex min-h-[clamp(220px,44dvh,340px)] items-center justify-center px-4 py-8 text-sm text-text-secondary"
                        >
                          در حال بارگذاری فهرست آیکون‌ها…
                        </div>
                      }
                    >
                      {iconMode === "emoji" ? (
                        <LazyEmojiPicker
                          bare
                          columns="auto"
                          size="xl"
                          reduceMotion={reduceMotion}
                          value={selectedIcon && !hasIcon(selectedIcon) ? selectedIcon : null}
                          onValueChange={handleEmojiPick}
                          panelStyle={EMOJI_PANEL_STYLE}
                        />
                      ) : (
                        <LazyLineIconPicker
                          {...(hasIcon(selectedIcon) ? { value: selectedIcon } : {})}
                          onSelect={handleSelectLineIcon}
                          onCommit={closePicker}
                        />
                      )}
                    </Suspense>
                  </div>
                </m.div>
              </m.div>
            )}
          </AnimatePresence>,
          document.body,
        )
      : null;

  const selectedLabelText = getSelectedLabel(selectedIcon, resolvedSelectedIconLabel);

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center gap-1.5">
        <span className="block text-sm font-bold text-text-primary">{label}</span>
        {isOptional && <span className="text-xs font-normal text-text-secondary">(اختیاری)</span>}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-controls={dialogId}
          aria-label={`${label}: ${selectedLabelText}${selectedIcon && !hasIcon(selectedIcon) ? ` ${selectedIcon}` : ""}`}
          onClick={openPicker}
          className={cn(
            "flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl border border-input bg-bg-main px-3.5 font-sans text-sm text-text-primary hover:border-accent3 [-webkit-tap-highlight-color:transparent] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            animationsEnabled ? "transition-[border-color,transform]" : "transition-none",
            "motion-reduce:transition-none",
          )}
        >
          <span className="flex min-w-0 items-center gap-2.5">
            {renderSelectedGlyph(selectedIcon, dashboardIconStyle)}
            <span
              className={selectedIcon ? "truncate font-medium" : "truncate text-text-secondary"}
            >
              {selectedLabelText}
            </span>
          </span>
          <ChevronDown
            strokeWidth={1.75}
            aria-hidden="true"
            className="size-4 shrink-0 text-text-secondary"
          />
        </button>

        {selectedIcon && (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={() => onSelectIcon("")}
                  aria-label={`پاک کردن ${label}`}
                  className={cn(
                    "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-input bg-bg-main text-text-secondary hover:border-destructive hover:text-destructive [-webkit-tap-highlight-color:transparent] active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    animationsEnabled
                      ? "transition-[border-color,color,transform]"
                      : "transition-none",
                    "motion-reduce:transition-none",
                  )}
                >
                  <X className="size-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              }
            />
            <TooltipContent>پاک کردن آیکون</TooltipContent>
          </Tooltip>
        )}
      </div>

      {sheetPortal}
    </div>
  );
}
