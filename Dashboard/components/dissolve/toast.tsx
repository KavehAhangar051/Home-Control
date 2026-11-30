"use client";

import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useDissolveContext } from "./dust";

export type ToastTone = "info" | "success" | "warning" | "error" | "neutral";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastInput {
  id?: string;
  title: string;
  message?: string;
  tone?: ToastTone;
  duration?: number;
  action?: ToastAction;
}

export interface ToastController {
  show: (input: ToastInput | string) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

interface ToastRecord extends Required<Pick<ToastInput, "id" | "title" | "tone" | "duration">> {
  message?: string;
  action?: ToastAction;
}

const MAX_VISIBLE_TOASTS = 3;
const DEFAULT_DURATION_MS = 4200;
const TOAST_DUST_OPTIONS = {
  preset: "dust" as const,
  grain: 3,
  duration: 1100,
  fixed: true,
};

const NOOP_CONTROLLER: ToastController = {
  show: () => "",
  dismiss: () => {},
  clear: () => {},
};

const ToastContext = createContext<ToastController>(NOOP_CONTROLLER);

export function useToast(): ToastController {
  return useContext(ToastContext);
}

function getToneAppearance(tone: ToastTone) {
  switch (tone) {
    case "success":
      return {
        border: "border-success/40",
        accent: "text-success",
        badge: "bg-success-soft text-success",
        icon: CheckCircle2,
        role: "status" as const,
      };
    case "error":
      return {
        border: "border-destructive/45",
        accent: "text-destructive",
        badge: "bg-destructive-soft text-destructive",
        icon: AlertCircle,
        role: "alert" as const,
      };
    case "warning":
      return {
        border: "border-warning/45",
        accent: "text-warning",
        badge: "bg-warning-soft text-warning",
        icon: AlertTriangle,
        role: "status" as const,
      };
    case "info":
      return {
        border: "border-info/45",
        accent: "text-info",
        badge: "bg-info-soft text-info",
        icon: Info,
        role: "status" as const,
      };
    default:
      return {
        border: "border-border-color",
        accent: "text-text-primary",
        badge: "bg-secondary text-text-secondary",
        icon: Info,
        role: "status" as const,
      };
  }
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const { playNode } = useDissolveContext();
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const nodeMapRef = useRef(new Map<string, HTMLDivElement>());
  const exitingIdsRef = useRef(new Set<string>());

  const removeToastWithDust = useCallback(
    (id: string) => {
      if (exitingIdsRef.current.has(id)) return;
      exitingIdsRef.current.add(id);

      const timer = timersRef.current.get(id);
      if (timer) {
        clearTimeout(timer);
        timersRef.current.delete(id);
      }

      const node = nodeMapRef.current.get(id);
      if (!node) {
        exitingIdsRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
        return;
      }

      void playNode(node, TOAST_DUST_OPTIONS, () => {
        node.style.opacity = "0";
      }).finally(() => {
        exitingIdsRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      });
    },
    [playNode],
  );

  const dismiss = useCallback(
    (id: string) => {
      removeToastWithDust(id);
    },
    [removeToastWithDust],
  );

  const clear = useCallback(() => {
    for (const timer of timersRef.current.values()) {
      clearTimeout(timer);
    }
    timersRef.current.clear();
    exitingIdsRef.current.clear();
    setToasts([]);
  }, []);

  const show = useCallback(
    (input: ToastInput | string): string => {
      const normalized: ToastInput = typeof input === "string" ? { title: input } : input;
      const title = normalized.title.trim();
      if (!title) return "";

      const id =
        normalized.id ||
        (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `toast_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

      const duration = normalized.duration ?? DEFAULT_DURATION_MS;
      const record: ToastRecord = {
        id,
        title,
        message: normalized.message,
        tone: normalized.tone ?? "info",
        duration,
        action: normalized.action,
      };

      const overflowIds: string[] = [];
      setToasts((prev) => {
        const filtered = prev.filter((item) => item.id !== id);
        const next = [...filtered, record];
        const live = next.filter((item) => !exitingIdsRef.current.has(item.id));
        if (live.length > MAX_VISIBLE_TOASTS) {
          for (const dropped of live.slice(0, live.length - MAX_VISIBLE_TOASTS)) {
            overflowIds.push(dropped.id);
          }
        }
        return next;
      });

      for (const droppedId of overflowIds) {
        dismiss(droppedId);
      }

      const existingTimer = timersRef.current.get(id);
      if (existingTimer) clearTimeout(existingTimer);

      if (duration > 0) {
        const timer = setTimeout(() => {
          dismiss(id);
        }, duration);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismiss],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const controller = useMemo<ToastController>(
    () => ({ show, dismiss, clear }),
    [show, dismiss, clear],
  );

  return (
    <ToastContext.Provider value={controller}>
      {children}
      {toasts.length > 0 && (
        <section
          aria-live="polite"
          aria-label="اعلان‌ها"
          dir="rtl"
          className="pointer-events-none fixed inset-x-3 bottom-24 z-[120] flex flex-col items-center gap-2 md:inset-x-auto md:start-6 md:bottom-6 md:items-start"
        >
          {toasts.map((item) => {
            const appearance = getToneAppearance(item.tone);
            const ToneIcon = appearance.icon;

            return (
              <div
                key={item.id}
                ref={(el) => {
                  if (el) nodeMapRef.current.set(item.id, el);
                  else nodeMapRef.current.delete(item.id);
                }}
                role={appearance.role}
                className={`pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-2xl border bg-card-bg-solid/95 px-3.5 py-3 text-right text-text-primary shadow-lg backdrop-blur-md transition-all duration-200 animate-slide-in ${appearance.border}`}
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-xl ${appearance.badge}`}
                >
                  <ToneIcon className="size-4" strokeWidth={2} />
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="line-clamp-2 text-xs font-semibold leading-5 text-text-primary">
                    {item.title}
                  </p>
                  {item.message && (
                    <p className="line-clamp-2 text-[11px] leading-4 text-text-secondary">
                      {item.message}
                    </p>
                  )}
                  {item.action && (
                    <button
                      type="button"
                      onClick={() => {
                        item.action?.onClick();
                        dismiss(item.id);
                      }}
                      className={`mt-1 inline-flex cursor-pointer items-center text-[11px] font-bold hover:underline ${appearance.accent}`}
                    >
                      {item.action.label}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label="بستن اعلان"
                  className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-card-hover-bg hover:text-text-primary"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </section>
      )}
    </ToastContext.Provider>
  );
}
