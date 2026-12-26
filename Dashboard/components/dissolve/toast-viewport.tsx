"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  XCircle,
} from "@/components/ui/dashboard-direct-icons";
import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { AnimatePresence, m } from "motion/react";
import type { CSSProperties, FocusEvent, KeyboardEvent, MouseEvent } from "react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { EASE_OUT } from "@/lib/ease";
import { PresenceGate } from "@/lib/presence-gate";
import { cn } from "@/lib/utils";
import type { ToastOptions, ToastPosition, ToastTone } from "./toast";

export type ToastEntry = ToastOptions & { id: number; tone: ToastTone };

export type ToastAnnouncement = {
  polite: { id: number; text: string } | null;
  assertive: { id: number; text: string } | null;
};

type AlertVariant = "default" | "destructive" | "info" | "success" | "warning" | "invert";

const TONE_PRESENTATION: Record<
  ToastTone,
  { Icon: HugeIconComponent; alertVariant: AlertVariant }
> = {
  default: { Icon: Info, alertVariant: "default" },
  neutral: { Icon: Info, alertVariant: "default" },
  info: { Icon: Info, alertVariant: "info" },
  success: { Icon: CheckCircle2, alertVariant: "success" },
  warning: { Icon: AlertTriangle, alertVariant: "warning" },
  error: { Icon: XCircle, alertVariant: "destructive" },
};

const TOAST_ENTER_TRANSITION = { duration: 0.2, ease: EASE_OUT } as const;
const TOAST_EXIT_TRANSITION = { duration: 0.14, ease: EASE_OUT } as const;

const TOAST_STACK_STYLES = `
.hc-toast-stack {
  position: fixed;
  z-index: 120;
  inset-inline-end: var(--hc-toast-inset, 20px);
  inset-block-end: var(--hc-toast-bottom, 20px);
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  width: min(380px, calc(100vw - 24px));
  pointer-events: none;
  direction: rtl;
}
.hc-toast-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
@media (max-width: 767px) {
  .hc-toast-stack {
    inset-inline: 12px;
    inset-block-end: max(var(--hc-toast-bottom, 20px), calc(92px + env(safe-area-inset-bottom, 0px)));
    width: auto;
    gap: 0;
  }

  .hc-toast-stack > [data-toast-stack-item][data-toast-stack-depth="0"] {
    z-index: 3;
  }

  .hc-toast-stack > [data-toast-stack-item][data-toast-stack-depth="1"] {
    z-index: 2;
  }

  .hc-toast-stack > [data-toast-stack-item][data-toast-stack-depth="2"] {
    z-index: 1;
  }

  .hc-toast-stack > [data-toast-stack-item]:not(:last-child) {
    margin-block-end: -30px;
  }

  /*
   * Phones get a single-line notification: one 14px line, a 16px icon and a 32px
   * close target. The desktop card keeps its message row and 36px close button,
   * which is what made the mobile sheet feel oversized.
   */
  .hc-toast-stack [data-toast-card] [data-toast-title] {
    font-size: 13px;
    line-height: 1.15rem;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
  }

  .hc-toast-stack [data-toast-card] [data-toast-message] {
    font-size: 11px;
    line-height: 1rem;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 1;
    overflow: hidden;
  }

  .hc-toast-stack [data-toast-card] [data-toast-close] {
    width: 2rem;
    min-width: 2rem;
    height: 2rem;
    min-height: 2rem;
  }

  .hc-toast-stack > [data-toast-stack-item][data-toast-stack-depth="1"] [data-toast-card] {
    transform: scale(0.975);
    transform-origin: center bottom;
  }

  .hc-toast-stack > [data-toast-stack-item][data-toast-stack-depth="2"] [data-toast-card] {
    transform: scale(0.95);
    transform-origin: center bottom;
  }
}
`;

export interface ToastStackViewportProps {
  toasts: ToastEntry[];
  announcements: ToastAnnouncement;
  resolvedPosition: ToastPosition;
  stackStyle: CSSProperties & { "--hc-toast-inset": string; "--hc-toast-bottom": string };
  className?: string;
  cardClassName?: string;
  reducedMotion: boolean;
  onEscape: (event: KeyboardEvent<HTMLElement>) => void;
  onHide: (id: number) => void;
  onPauseTimer: (id: number) => void;
  onResumeTimer: (id: number) => void;
}

export default function ToastStackViewport({
  toasts,
  announcements,
  resolvedPosition,
  stackStyle,
  className,
  cardClassName,
  reducedMotion,
  onEscape,
  onHide,
  onPauseTimer,
  onResumeTimer,
}: ToastStackViewportProps) {
  const toastLayoutDependency = toasts.map((toast) => toast.id).join(":");

  return (
    <>
      <style>{TOAST_STACK_STYLES}</style>
      <div className="hc-toast-sr" role="status" aria-live="polite" aria-atomic="true">
        {announcements.polite ? (
          <span key={announcements.polite.id}>{announcements.polite.text}</span>
        ) : null}
      </div>
      <div className="hc-toast-sr" role="alert" aria-live="assertive" aria-atomic="true">
        {announcements.assertive ? (
          <span key={announcements.assertive.id}>{announcements.assertive.text}</span>
        ) : null}
      </div>
      <section
        className={cn("hc-toast-stack", className)}
        data-reduced-motion={reducedMotion ? "true" : undefined}
        style={stackStyle}
        aria-label="اعلان‌ها"
        onKeyDown={onEscape}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {toasts.map((toast, index) => {
            const presentation = TONE_PRESENTATION[toast.tone];
            const stackDepth = toasts.length - index - 1;
            const Icon = presentation.Icon;
            const isTopEdge = resolvedPosition.startsWith("top");
            const edgeOffsetY = isTopEdge ? -12 : 12;
            const pause = () => onPauseTimer(toast.id);

            const resume = (event: FocusEvent<HTMLElement> | MouseEvent<HTMLElement>) => {
              if (event.currentTarget.contains(document.activeElement)) return;

              if (
                event.relatedTarget instanceof Node &&
                event.currentTarget.contains(event.relatedTarget)
              ) {
                return;
              }

              onResumeTimer(toast.id);
            };

            return (
              <m.div
                key={toast.id}
                data-toast-stack-item
                data-toast-stack-depth={stackDepth}
                layout={!reducedMotion ? "position" : false}
                layoutDependency={toastLayoutDependency}
                initial={reducedMotion ? false : { opacity: 0, y: edgeOffsetY, scale: 0.97 }}
                animate={
                  reducedMotion
                    ? { opacity: 1 }
                    : {
                        opacity: 1,
                        y: 0,
                        scale: 1,
                      }
                }
                exit={
                  reducedMotion
                    ? { opacity: 0, transition: { duration: 0 } }
                    : {
                        opacity: 0,
                        y: edgeOffsetY,
                        scale: 0.97,
                        transition: TOAST_EXIT_TRANSITION,
                      }
                }
                transition={reducedMotion ? { duration: 0 } : TOAST_ENTER_TRANSITION}
                style={{ backfaceVisibility: "hidden" }}
                className="rounded-xl bg-card-bg-solid shadow-[0_12px_32px_rgb(0_0_0/0.22)] md:bg-card-bg-solid/95 md:backdrop-blur-md"
                onMouseEnter={pause}
                onMouseLeave={resume}
                onFocusCapture={pause}
                onBlurCapture={resume}
              >
                <PresenceGate>
                  {({ gate }) => (
                    <div
                      inert={gate.inert}
                      style={gate.style}
                      className="hc-toast-card rounded-xl"
                      data-toast-card
                    >
                      <Alert
                        dir="rtl"
                        variant={presentation.alertVariant}
                        role="group"
                        aria-label={`اعلان: ${toast.title}`}
                        className={cn(
                          "!grid !grid-cols-[1rem_minmax(0,1fr)_auto] !items-start !gap-x-2.5 !gap-y-0.5 !rounded-xl",
                          "!px-3 !py-2 !pe-2.5 sm:!gap-x-3 sm:!gap-y-1 sm:!px-3.5 sm:!py-3 sm:!pe-3.5",
                          "text-start",
                          presentation.alertVariant === "default" &&
                            "border-border-color [&>svg]:text-text-secondary",
                          cardClassName,
                        )}
                      >
                        <Icon
                          className="col-start-1 row-start-1 mt-0.5 size-4 shrink-0"
                          aria-hidden="true"
                        />
                        <AlertTitle
                          data-toast-title
                          className="!col-start-2 !row-start-1 !min-h-0 !line-clamp-none min-w-0 break-words text-sm font-medium leading-5 text-text-primary"
                        >
                          {toast.title}
                        </AlertTitle>
                        {toast.message ? (
                          <AlertDescription
                            data-toast-message
                            className="!col-start-2 !row-start-2 min-w-0 break-words whitespace-normal text-xs leading-5 text-text-secondary"
                          >
                            {toast.message}
                          </AlertDescription>
                        ) : null}
                        <AlertAction className="!static !col-start-3 !row-start-1 !mt-0 row-span-2 flex items-center !justify-end gap-1.5 self-start">
                          {toast.action ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={() => {
                                toast.action?.onPress?.();
                                toast.action?.onClick?.();
                                onHide(toast.id);
                              }}
                            >
                              {toast.action.label}
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label="بستن اعلان"
                            data-toast-close
                            className="size-11 min-h-11 min-w-11 text-text-secondary hover:text-text-primary sm:size-9 sm:min-h-9 sm:min-w-9"
                            onClick={() => onHide(toast.id)}
                          >
                            <X className="size-3.5" aria-hidden="true" />
                          </Button>
                        </AlertAction>
                      </Alert>
                    </div>
                  )}
                </PresenceGate>
              </m.div>
            );
          })}
        </AnimatePresence>
      </section>
    </>
  );
}
