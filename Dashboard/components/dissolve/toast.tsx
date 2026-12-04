"use client";

import { AlertTriangle, CheckCircle2, Info, X, XCircle, type LucideIcon } from "lucide-react";
import {
  createContext,
  type CSSProperties,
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

type Announcement = { polite: string; assertive: string };

const NOOP_CONTROLLER: ToastController = {
  show: () => 0,
  hide: () => {},
  dismiss: () => {},
  clear: () => {},
};

const ToastContext = createContext<ToastController>(NOOP_CONTROLLER);

const TONE_PRESENTATION: Record<ToastTone, { Icon: LucideIcon; label: string; className: string }> =
  {
    default: { Icon: Info, label: "اطلاع‌رسانی", className: "hc-toast--default" },
    neutral: { Icon: Info, label: "اطلاع‌رسانی", className: "hc-toast--default" },
    info: { Icon: Info, label: "اطلاع‌رسانی", className: "hc-toast--info" },
    success: { Icon: CheckCircle2, label: "انجام شد", className: "hc-toast--success" },
    warning: { Icon: AlertTriangle, label: "هشدار", className: "hc-toast--warning" },
    error: { Icon: XCircle, label: "خطا", className: "hc-toast--error" },
  };

const TOAST_STYLES = `
.hc-toast-stack[data-reduced-motion="true"] .hc-toast { animation: none; }
.hc-toast-stack {
  position: fixed;
  z-index: 120;
  inset-inline-end: var(--hc-toast-inset, 20px);
  inset-block-end: var(--hc-toast-bottom, 20px);
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  width: min(360px, calc(100vw - 24px));
  pointer-events: none;
  direction: rtl;
}
.hc-toast {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) 40px;
  align-items: start;
  gap: 10px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--border-color, var(--border));
  border-radius: 14px;
  background: var(--card-bg-solid, var(--card));
  color: var(--text-primary, var(--foreground));
  box-shadow: 0 8px 24px rgb(0 0 0 / .14);
  pointer-events: auto;
  animation: hc-toast-enter 160ms cubic-bezier(.2, 0, 0, 1) both;
}
.hc-toast__mark {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border-radius: 10px;
  background: var(--hc-toast-tint);
  color: var(--hc-toast-tone);
}
.hc-toast__content { min-width: 0; padding-block: 1px; }
.hc-toast__label {
  display: block;
  margin-block-end: 2px;
  color: var(--hc-toast-tone);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}
.hc-toast__title {
  overflow-wrap: anywhere;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.55;
}
.hc-toast__message {
  margin-block-start: 2px;
  color: var(--text-secondary, var(--muted-foreground));
  overflow-wrap: anywhere;
  font-size: 12px;
  line-height: 1.55;
}
.hc-toast__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-block-start: 8px;
}
.hc-toast__action {
  min-height: 40px;
  padding: 6px 12px;
  border: 1px solid var(--border-color, var(--border));
  border-radius: 8px;
  color: var(--accent3, var(--primary));
  font-size: 12px;
  font-weight: 600;
}
.hc-toast__close {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  border-radius: 8px;
  color: var(--text-secondary, var(--muted-foreground));
}
@media (hover: hover) {
  .hc-toast__close:hover, .hc-toast__action:hover { background: var(--bg-main, var(--muted)); }
}
.hc-toast :is(button):focus-visible {
  outline: 2px solid var(--accent3, var(--primary));
  outline-offset: 2px;
}
.hc-toast--default { --hc-toast-tone: var(--text-secondary, #8b8b92); --hc-toast-tint: var(--bg-main, rgb(128 128 128 / .12)); }
.hc-toast--info { --hc-toast-tone: var(--info, #3b82f6); --hc-toast-tint: color-mix(in srgb, var(--hc-toast-tone) 12%, transparent); }
.hc-toast--success { --hc-toast-tone: var(--success, #22a06b); --hc-toast-tint: color-mix(in srgb, var(--hc-toast-tone) 12%, transparent); }
.hc-toast--warning { --hc-toast-tone: var(--warning, #d97706); --hc-toast-tint: color-mix(in srgb, var(--hc-toast-tone) 12%, transparent); }
.hc-toast--error { --hc-toast-tone: var(--danger, #dc4444); --hc-toast-tint: color-mix(in srgb, var(--hc-toast-tone) 12%, transparent); }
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
@keyframes hc-toast-enter {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}
@media (max-width: 767px) {
  .hc-toast-stack {
    inset-inline: 12px;
    inset-block-end: max(var(--hc-toast-bottom, 20px), calc(92px + env(safe-area-inset-bottom, 0px)));
    width: auto;
  }
}
@media (prefers-reduced-motion: reduce) {
  .hc-toast { animation: none; }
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
  const [announcements, setAnnouncements] = useState<Announcement>({ polite: "", assertive: "" });

  const nextIdRef = useRef(1);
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
      setToasts((current) => current.filter((toast) => toast.id !== id));
    },
    [clearTimer],
  );

  const startTimer = useCallback((id: number, remaining: number) => {
    if (remaining <= 0) return;

    const handle = setTimeout(() => {
      timersRef.current.delete(id);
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
      const id = nextIdRef.current++;

      if (!options.title.trim()) return id;

      const entry: ToastEntry = { ...options, id, tone };
      const announcement = [options.title, options.message].filter(Boolean).join("، ");

      setAnnouncements({
        polite: tone === "error" ? "" : announcement,
        assertive: tone === "error" ? announcement : "",
      });

      setToasts((current) => {
        const next = [...current, entry];

        return next.slice(-Math.max(1, max));
      });

      const duration = options.duration ?? (tone === "error" || options.action ? 0 : 5000);

      if (duration > 0) startTimer(id, duration);

      return id;
    },
    [max, startTimer],
  );

  const clear = useCallback(() => {
    for (const id of timersRef.current.keys()) clearTimer(id);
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
      <style>{TOAST_STYLES}</style>
      <div className="hc-toast-sr" role="status" aria-live="polite" aria-atomic="true">
        {announcements.polite}
      </div>
      <div className="hc-toast-sr" role="alert" aria-live="assertive" aria-atomic="true">
        {announcements.assertive}
      </div>
      <section
        className={`hc-toast-stack ${className ?? ""}`}
        data-reduced-motion={reducedMotion ? "true" : undefined}
        style={stackStyle}
        aria-label="اعلان‌ها"
        onKeyDown={handleEscape}
      >
        {toasts.map((toast) => {
          const presentation = TONE_PRESENTATION[toast.tone];
          const Icon = presentation.Icon;
          const pause = () => pauseTimer(toast.id);

          const resume = (event: FocusEvent<HTMLElement> | MouseEvent<HTMLElement>) => {
            if (event.currentTarget.contains(document.activeElement)) return;

            if (
              event.relatedTarget instanceof Node &&
              event.currentTarget.contains(event.relatedTarget)
            )
              return;
            resumeTimer(toast.id);
          };

          return (
            <article
              key={toast.id}
              className={`hc-toast ${presentation.className} ${cardClassName ?? ""}`}
              dir="rtl"
              onMouseEnter={pause}
              onMouseLeave={resume}
              onFocusCapture={pause}
              onBlurCapture={resume}
            >
              <span className="hc-toast__mark" aria-hidden="true">
                <Icon size={17} strokeWidth={2} />
              </span>
              <div className="hc-toast__content">
                <span className="hc-toast__label">{presentation.label}</span>
                <div className="hc-toast__title">{toast.title}</div>
                {toast.message ? <p className="hc-toast__message">{toast.message}</p> : null}
                {toast.action ? (
                  <div className="hc-toast__actions">
                    <button
                      type="button"
                      className="hc-toast__action"
                      onClick={() => {
                        toast.action?.onPress?.();
                        toast.action?.onClick?.();
                        hide(toast.id);
                      }}
                    >
                      {toast.action.label}
                    </button>
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                className="hc-toast__close"
                aria-label="بستن اعلان"
                onClick={() => hide(toast.id)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </article>
          );
        })}
      </section>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastController {
  return useContext(ToastContext);
}
