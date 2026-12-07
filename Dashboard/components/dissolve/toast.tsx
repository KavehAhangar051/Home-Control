"use client";

import { AlertTriangle, CheckCircle2, Info, type LucideIcon, X, XCircle } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import {
  type CSSProperties,
  createContext,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { EASE_OUT, EXIT_DURATION } from "@/lib/ease";
import { PresenceGate } from "@/lib/presence-gate";
import { cn } from "@/lib/utils";
import type { DissolvePreset } from "./engine";

export type ToastTone = "default" | "neutral" | "info" | "success" | "warning" | "error";

export type ToastPosition =
  | "bottom-right"
  | "bottom-left"
  | "top-right"
  | "top-left"
  | "top-center";

export type ToastAction = {
  label: string;
  onPress?: () => void;
  onClick?: () => void;
};

export type ToastOptions = {
  title: string;
  message?: string;
  tone?: ToastTone;
  action?: ToastAction;
  duration?: number;
  enter?: DissolvePreset | (string & {});
  exit?: DissolvePreset | (string & {});
};

export type ToastProps = {
  position?: ToastPosition;
  bottom?: number;
  inset?: number;
  top?: number;
  max?: number;
  reducedMotion?: boolean;
  disableGrain?: boolean;
  cardClassName?: string;
};

export type ToastProviderProps = ToastProps & {
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
};

export interface ToastController {
  show: (options: ToastOptions | string) => number;
  hide: (id: number) => void;
  dismiss: (id: number) => void;
  clear: () => void;
}

type ToastEntry = ToastOptions & { id: number; tone: ToastTone };

type TimerEntry = { handle: ReturnType<typeof setTimeout>; startedAt: number; remaining: number };

type Announcement = {
  polite: { id: number; text: string } | null;
  assertive: { id: number; text: string } | null;
};

type AlertVariant = "default" | "destructive" | "info" | "success" | "warning" | "invert";

const NOOP_CONTROLLER: ToastController = {
  show: () => 0,
  hide: () => {},
  dismiss: () => {},
  clear: () => {},
};

const ToastContext = createContext<ToastController>(NOOP_CONTROLLER);

const TONE_PRESENTATION: Record<ToastTone, { Icon: LucideIcon; alertVariant: AlertVariant }> = {
  default: { Icon: Info, alertVariant: "default" },
  neutral: { Icon: Info, alertVariant: "default" },
  info: { Icon: Info, alertVariant: "info" },
  success: { Icon: CheckCircle2, alertVariant: "success" },
  warning: { Icon: AlertTriangle, alertVariant: "warning" },
  error: { Icon: XCircle, alertVariant: "destructive" },
};

const TOAST_ENTER_TRANSITION = { duration: 0.24, ease: EASE_OUT } as const;

const TOAST_EXIT_TRANSITION = { duration: EXIT_DURATION.standard, ease: EASE_OUT } as const;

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
    margin-block-end: -42px;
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

function normalizeToastOptions(input: ToastOptions | string): ToastOptions {
  return Object.assign({ title: input.toString() }, Object(input));
}

export function ToastProvider({
  children,
  className,
  style,
  cardClassName,
  position = "bottom-right",
  bottom = 20,
  inset = 20,
  top,
  max = 3,
  reducedMotion = false,
}: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);

  const [announcements, setAnnouncements] = useState<Announcement>({
    polite: null,
    assertive: null,
  });

  const nextIdRef = useRef(1);
  const announcementIdRef = useRef(0);
  const lastToastRef = useRef<{ signature: string; id: number; createdAt: number } | null>(null);
  const timersRef = useRef(new Map<number, TimerEntry>());

  useEffect(() => {
    const activeIds = new Set(toasts.map((toast) => toast.id));

    for (const id of timersRef.current.keys()) {
      if (!activeIds.has(id)) {
        const timer = timersRef.current.get(id);

        if (timer) clearTimeout(timer.handle);

        timersRef.current.delete(id);
      }
    }
  }, [toasts]);

  useEffect(
    () => () => {
      for (const timer of timersRef.current.values()) clearTimeout(timer.handle);
      timersRef.current.clear();
      lastToastRef.current = null;
    },
    [],
  );

  const clearTimer = useCallback((id: number) => {
    const entry = timersRef.current.get(id);

    if (entry) clearTimeout(entry.handle);

    timersRef.current.delete(id);
  }, []);

  const hide = useCallback(
    (id: number) => {
      clearTimer(id);

      if (lastToastRef.current?.id === id) lastToastRef.current = null;
      setToasts((current) => current.filter((toast) => toast.id !== id));
    },
    [clearTimer],
  );

  const startTimer = useCallback((id: number, remaining: number) => {
    if (remaining <= 0) return;

    const handle = setTimeout(() => {
      timersRef.current.delete(id);

      if (lastToastRef.current?.id === id) lastToastRef.current = null;
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, remaining);

    timersRef.current.set(id, { handle, startedAt: Date.now(), remaining });
  }, []);

  const pauseTimer = useCallback((id: number) => {
    const entry = timersRef.current.get(id);

    if (!entry) return;

    clearTimeout(entry.handle);
    entry.remaining = Math.max(0, entry.remaining - (Date.now() - entry.startedAt));
    timersRef.current.set(id, entry);
  }, []);

  const resumeTimer = useCallback(
    (id: number) => {
      const entry = timersRef.current.get(id);

      if (!entry) return;

      clearTimeout(entry.handle);
      startTimer(id, entry.remaining);
    },
    [startTimer],
  );

  const show = useCallback(
    (input: ToastOptions | string) => {
      const options = normalizeToastOptions(input);

      const tone = options.tone ?? "default";
      const signature = [tone, options.title.trim(), options.message?.trim() ?? ""].join("\u0000");
      const now = Date.now();
      const previous = lastToastRef.current;

      if (previous?.signature === signature && now - previous.createdAt < 1000) {
        const duration = options.duration ?? (tone === "error" || options.action ? 0 : 5000);
        setToasts((current) =>
          current.map((entry) =>
            entry.id === previous.id
              ? { ...entry, ...options, id: previous.id, tone, duration }
              : entry,
          ),
        );
        clearTimer(previous.id);

        if (duration > 0) startTimer(previous.id, duration);
        lastToastRef.current = { ...previous, createdAt: now };

        return previous.id;
      }

      const id = nextIdRef.current++;

      if (!options.title.trim()) return id;

      const entry: ToastEntry = { ...options, id, tone };
      const announcement = [options.title, options.message].filter(Boolean).join("، ");
      const announcementId = ++announcementIdRef.current;

      lastToastRef.current = { signature, id, createdAt: now };
      setAnnouncements({
        polite: tone === "error" ? null : { id: announcementId, text: announcement },
        assertive: tone === "error" ? { id: announcementId, text: announcement } : null,
      });

      setToasts((current) => {
        const next = [...current, entry];

        return next.slice(-Math.max(1, max));
      });

      const duration = options.duration ?? (tone === "error" || options.action ? 0 : 5000);

      if (duration > 0) startTimer(id, duration);

      return id;
    },
    [clearTimer, max, startTimer],
  );

  const clear = useCallback(() => {
    for (const id of timersRef.current.keys()) clearTimer(id);
    lastToastRef.current = null;
    setToasts([]);
  }, [clearTimer]);

  const controller = useMemo<ToastController>(
    () => ({
      show,
      hide,
      dismiss: hide,
      clear,
    }),
    [clear, hide, show],
  );

  const handleEscape = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape" || toasts.length === 0) return;
    event.preventDefault();
    hide(toasts[toasts.length - 1].id);
  };

  const resolvedPosition =
    top !== undefined && position === "bottom-right" ? "top-center" : position;

  const toastLayoutDependency = toasts.map((toast) => toast.id).join(":");

  const stackStyle: CSSProperties & { "--hc-toast-inset": string; "--hc-toast-bottom": string } = {
    ...style,
    "--hc-toast-inset": `${inset}px`,
    "--hc-toast-bottom": `${bottom}px`,
  };

  if (resolvedPosition.startsWith("top")) {
    stackStyle.insetBlockStart = `${top ?? 20}px`;
    stackStyle.insetBlockEnd = "auto";
  }

  if (resolvedPosition.endsWith("left")) {
    stackStyle.insetInlineStart = `${inset}px`;
    stackStyle.insetInlineEnd = "auto";
  }

  if (resolvedPosition === "top-center") {
    stackStyle.insetInline = "12px";
    stackStyle.width = "min(380px, calc(100vw - 24px))";
    stackStyle.marginInline = "auto";
  }

  return (
    <ToastContext.Provider value={controller}>
      {children}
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
        onKeyDown={handleEscape}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {toasts.map((toast, index) => {
            const presentation = TONE_PRESENTATION[toast.tone];
            const stackDepth = toasts.length - index - 1;
            const Icon = presentation.Icon;
            const isTopEdge = resolvedPosition.startsWith("top");
            const edgeOffsetY = isTopEdge ? -12 : 12;
            const pause = () => pauseTimer(toast.id);

            const resume = (event: FocusEvent<HTMLElement> | MouseEvent<HTMLElement>) => {
              if (event.currentTarget.contains(document.activeElement)) return;

              if (
                event.relatedTarget instanceof Node &&
                event.currentTarget.contains(event.relatedTarget)
              ) {
                return;
              }

              resumeTimer(toast.id);
            };

            return (
              <m.div
                key={toast.id}
                data-toast-stack-item
                data-toast-stack-depth={stackDepth}
                layout={!reducedMotion ? "position" : false}
                layoutDependency={toastLayoutDependency}
                initial={
                  reducedMotion
                    ? false
                    : { opacity: 0, y: edgeOffsetY, scale: 0.97, filter: "blur(4px)" }
                }
                animate={
                  reducedMotion
                    ? { opacity: 1 }
                    : {
                        opacity: 1,
                        y: 0,
                        scale: 1,
                        filter: "blur(0px)",
                        transitionEnd: { filter: "none" },
                      }
                }
                exit={
                  reducedMotion
                    ? { opacity: 0, transition: { duration: 0 } }
                    : {
                        opacity: 0,
                        y: edgeOffsetY,
                        scale: 0.97,
                        filter: "blur(4px)",
                        transition: TOAST_EXIT_TRANSITION,
                      }
                }
                transition={reducedMotion ? { duration: 0 } : TOAST_ENTER_TRANSITION}
                className="rounded-xl bg-card-bg-solid/95 shadow-[0_12px_32px_rgb(0_0_0/0.22)] backdrop-blur-md"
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
                          "!grid !grid-cols-[1rem_minmax(0,1fr)_auto] !items-start !gap-x-3 !gap-y-1 !rounded-xl !px-3.5 !py-3 !pe-3.5 text-right",
                          presentation.alertVariant === "default" &&
                            "border-border-color [&>svg]:text-text-secondary",
                          cardClassName,
                        )}
                      >
                        <Icon
                          className="col-start-1 row-start-1 mt-0.5 size-4 shrink-0"
                          aria-hidden="true"
                        />
                        <AlertTitle className="!col-start-2 !row-start-1 !min-h-0 !line-clamp-none min-w-0 break-words text-sm font-medium leading-5 text-text-primary">
                          {toast.title}
                        </AlertTitle>
                        {toast.message ? (
                          <AlertDescription className="!col-start-2 !row-start-2 min-w-0 break-words whitespace-normal text-xs leading-5 text-text-secondary">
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
                                hide(toast.id);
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
                            className="size-9 min-h-9 min-w-9 text-text-secondary hover:text-text-primary"
                            onClick={() => hide(toast.id)}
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
    </ToastContext.Provider>
  );
}

export function useToast(): ToastController {
  return useContext(ToastContext);
}
