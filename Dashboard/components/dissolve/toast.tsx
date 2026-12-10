"use client";

import dynamic from "next/dynamic";
import {
  type CSSProperties,
  createContext,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { scheduleIdleTask } from "@/lib/asyncScheduler";
import {
  isNotificationVisible,
  type NotificationDisplayMode,
  shouldAnnounceHiddenNotification,
} from "@/lib/notifications/policy";
import type { DissolvePreset } from "./engine";
import type { ToastAnnouncement, ToastEntry } from "./toast-viewport";

const ToastStackViewport = dynamic(() => import("./toast-viewport"), {
  ssr: false,
});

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
  /** Global visibility policy; `"none"` silences the stack without touching callers. */
  notificationsMode?: NotificationDisplayMode;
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

type TimerEntry = { handle: ReturnType<typeof setTimeout>; startedAt: number; remaining: number };

const NOOP_CONTROLLER: ToastController = {
  show: () => 0,
  hide: () => {},
  dismiss: () => {},
  clear: () => {},
};

const ToastContext = createContext<ToastController>(NOOP_CONTROLLER);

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
  notificationsMode = "all",
}: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const [hasActivatedViewport, setHasActivatedViewport] = useState(false);

  const [announcements, setAnnouncements] = useState<ToastAnnouncement>({
    polite: null,
    assertive: null,
  });

  // Read through a ref inside `show` so a preference change never re-creates the
  // controller (every consumer of `useToast()` would otherwise re-render).
  const notificationsModeRef = useRef(notificationsMode);

  useEffect(() => {
    notificationsModeRef.current = notificationsMode;

    // Turning notifications off hides what is already on screen; a queued toast
    // would otherwise reappear on the next render.
    if (notificationsMode === "none") {
      setToasts([]);

      for (const timer of timersRef.current.values()) clearTimeout(timer.handle);
      timersRef.current.clear();
      lastToastRef.current = null;
    }
  }, [notificationsMode]);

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

  // Warm the toast viewport chunk while idle so the first notification animates immediately.
  useEffect(() => {
    return scheduleIdleTask(() => {
      void import("./toast-viewport").catch(() => undefined);
    }, 2000);
  }, []);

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
      const hasAction = Boolean(options.action);
      const mode = notificationsModeRef.current;
      const signature = [tone, options.title.trim(), options.message?.trim() ?? ""].join("\u0000");
      const now = Date.now();

      if (!isNotificationVisible({ mode, tone, hasAction })) {
        // Keep accessibility honest: only urgent notifications still speak.
        if (shouldAnnounceHiddenNotification({ tone, hasAction })) {
          const announcement = [options.title, options.message].filter(Boolean).join("، ");
          const announcementId = ++announcementIdRef.current;

          setAnnouncements({
            polite: null,
            assertive: { id: announcementId, text: announcement },
          });
        }

        return 0;
      }

      const previous = lastToastRef.current;

      if (previous?.signature === signature && now - previous.createdAt < 1000) {
        const duration = options.duration ?? (tone === "error" || options.action ? 0 : 5000);
        setHasActivatedViewport(true);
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
      setHasActivatedViewport(true);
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

  const handleEscape = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== "Escape" || toasts.length === 0) return;
      event.preventDefault();
      hide(toasts[toasts.length - 1].id);
    },
    [hide, toasts],
  );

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
      {hasActivatedViewport ? (
        <ToastStackViewport
          toasts={toasts}
          announcements={announcements}
          resolvedPosition={resolvedPosition}
          stackStyle={stackStyle}
          className={className}
          cardClassName={cardClassName}
          reducedMotion={reducedMotion}
          onEscape={handleEscape}
          onHide={hide}
          onPauseTimer={pauseTimer}
          onResumeTimer={resumeTimer}
        />
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastController {
  return useContext(ToastContext);
}
