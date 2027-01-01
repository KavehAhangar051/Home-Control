"use client";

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
import { toast as sonnerToast, Toaster } from "sonner";
import {
  isNotificationVisible,
  type NotificationDisplayMode,
  shouldAnnounceHiddenNotification,
} from "@/lib/notifications/policy";
import type { DissolvePreset } from "./engine";

export type ToastTone = "default" | "neutral" | "info" | "success" | "warning" | "error";

export type ToastPosition =
  "bottom-right" | "bottom-left" | "top-right" | "top-left" | "top-center";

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
  top?: number;
  max?: number;
  reducedMotion?: boolean;
  notificationsMode?: NotificationDisplayMode;
  disableGrain?: boolean;
  cardClassName?: string;
};

export type ToastProviderProps = ToastProps & {
  children?: ReactNode;
  className?: string;
  style?: React.CSSProperties;
};

export interface ToastController {
  show: (options: ToastOptions | string) => number;
  hide: (id: number) => void;
  dismiss: (id: number) => void;
  clear: () => void;
}

const NOOP_CONTROLLER: ToastController = {
  show: () => 0,
  hide: () => {},
  dismiss: () => {},
  clear: () => {},
};

const ToastContext = createContext<ToastController>(NOOP_CONTROLLER);

function isToastOptions(input: ToastOptions | string): input is ToastOptions {
  return Object.hasOwn(Object(input), "title");
}

function normalizeToastOptions(input: ToastOptions | string): ToastOptions {
  if (isToastOptions(input)) return input;

  return { title: String(input) };
}

function announceHidden(message: string, tone: ToastTone, hasAction: boolean): boolean {
  return shouldAnnounceHiddenNotification({ tone, hasAction }) && Boolean(message.trim());
}

export function ToastProvider({
  children,
  position = "top-center",
  bottom = 20,
  top,
  max = 3,
  reducedMotion = false,
  notificationsMode = "all",
}: ToastProviderProps) {
  const modeRef = useRef(notificationsMode);
  modeRef.current = notificationsMode;
  const nextIdRef = useRef(1);
  const sonnerIdsRef = useRef(new Map<number, string | number>());
  const lastToastRef = useRef<{ signature: string; id: number; createdAt: number } | null>(null);
  const [announcement, setAnnouncement] = useState<{ id: number; text: string } | null>(null);
  const announcementIdRef = useRef(0);

  useEffect(() => {
    if (notificationsMode !== "none") return;
    sonnerToast.dismiss();
    sonnerIdsRef.current.clear();
    lastToastRef.current = null;
  }, [notificationsMode]);

  const hide = useCallback((id: number) => {
    const sonnerId = sonnerIdsRef.current.get(id);

    if (sonnerId === undefined) return;
    sonnerToast.dismiss(sonnerId);
    sonnerIdsRef.current.delete(id);

    if (lastToastRef.current?.id === id) lastToastRef.current = null;
  }, []);

  const show = useCallback((input: ToastOptions | string) => {
    const options = normalizeToastOptions(input);
    const tone = options.tone ?? "default";

    const hasAction = Boolean(options.action);
    const signature = [tone, options.title.trim(), options.message?.trim() ?? ""].join("\u0000");

    const visible = isNotificationVisible({ mode: modeRef.current, tone, hasAction });

    if (!visible) {
      const text = [options.title, options.message].filter(Boolean).join("، ");

      if (announceHidden(text, tone, hasAction)) {
        setAnnouncement({ id: ++announcementIdRef.current, text });
      }

      return 0;
    }

    if (!options.title.trim()) return 0;

    const previous = lastToastRef.current;

    const id =
      previous?.signature === signature && Date.now() - previous.createdAt < 1000
        ? previous.id
        : nextIdRef.current++;

    const sonnerId = sonnerIdsRef.current.get(id) ?? `dashboard-toast-${id}`;

    const configuredDuration =
      options.duration ?? (tone === "error" || hasAction ? Number.POSITIVE_INFINITY : 5000);

    const toastOptions = {
      id: sonnerId,
      description: options.message,
      duration: configuredDuration === 0 ? Number.POSITIVE_INFINITY : configuredDuration,
      onAutoClose: () => sonnerIdsRef.current.delete(id),
      onDismiss: () => sonnerIdsRef.current.delete(id),
      action: options.action
        ? {
            label: options.action.label,
            onClick: options.action.onClick ?? options.action.onPress ?? (() => {}),
          }
        : undefined,
    };

    switch (tone) {
      case "success":
        sonnerIdsRef.current.set(id, sonnerToast.success(options.title, toastOptions));
        break;
      case "error":
        sonnerIdsRef.current.set(id, sonnerToast.error(options.title, toastOptions));
        break;
      case "warning":
        sonnerIdsRef.current.set(id, sonnerToast.warning(options.title, toastOptions));
        break;
      case "info":
        sonnerIdsRef.current.set(id, sonnerToast.info(options.title, toastOptions));
        break;
      default:
        sonnerIdsRef.current.set(id, sonnerToast(options.title, toastOptions));
    }

    const toastLimit = Math.max(1, Math.trunc(max));

    while (sonnerIdsRef.current.size > toastLimit) {
      const oldestId = sonnerIdsRef.current.keys().next().value;

      if (oldestId === undefined) break;

      const oldestSonnerId = sonnerIdsRef.current.get(oldestId);
      sonnerIdsRef.current.delete(oldestId);

      if (oldestSonnerId !== undefined) sonnerToast.dismiss(oldestSonnerId);
      if (lastToastRef.current?.id === oldestId) lastToastRef.current = null;
    }

    lastToastRef.current = { signature, id, createdAt: Date.now() };

    return id;
  }, [max]);

  const clear = useCallback(() => {
    sonnerToast.dismiss();
    sonnerIdsRef.current.clear();
    lastToastRef.current = null;
  }, []);

  const controller = useMemo<ToastController>(
    () => ({ show, hide, dismiss: hide, clear }),
    [clear, hide, show],
  );

  const toasterPosition =
    top !== undefined && position === "bottom-right" ? "top-center" : position;
  const isTopPosition = toasterPosition.startsWith("top");
  const toasterOffset = isTopPosition ? (top ?? 12) : bottom;

  return (
    <ToastContext.Provider value={controller}>
      <Toaster
        position={toasterPosition}
        dir="rtl"
        theme="dark"
        richColors
        closeButton
        className={`hc-sonner-toaster${reducedMotion ? " hc-sonner-reduced-motion" : ""}`}
        visibleToasts={max}
        offset={toasterOffset}
        mobileOffset={isTopPosition ? toasterOffset : Math.max(bottom, 96)}
        toastOptions={{
          closeButtonAriaLabel: "بستن اعلان",
          classNames: {
            toast: "hc-sonner-toast !rounded-xl !font-sans",
            title: "hc-sonner-title font-medium",
            description: "hc-sonner-description",
            closeButton: "hc-sonner-close",
            actionButton: "!bg-accent3 !text-accent3-foreground",
            cancelButton: "!bg-secondary !text-text-secondary",
          },
        }}
      />
      {announcement ? (
        <span
          key={announcement.id}
          className="sr-only"
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
        >
          {announcement.text}
        </span>
      ) : null}
      {children}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastController {
  return useContext(ToastContext);
}
