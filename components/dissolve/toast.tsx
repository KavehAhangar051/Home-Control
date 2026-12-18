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

type ParsedToastInput =
  | { kind: "title"; title: string }
  | { kind: "options"; options: ToastOptions };

function isToastOptions(value: unknown): value is ToastOptions {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;

  // SAFETY: The object-shape check above establishes a string-keyed record for validating external options.
  const options = value as Record<string, unknown>;
  if (typeof options.title !== "string") return false;
  if (options.message !== undefined && typeof options.message !== "string") return false;

  const tones: readonly string[] = ["default", "neutral", "info", "success", "warning", "error"];
  if (
    options.tone !== undefined &&
    (typeof options.tone !== "string" || !tones.includes(options.tone))
  ) {
    return false;
  }
  if (options.duration !== undefined && typeof options.duration !== "number") return false;
  if (options.enter !== undefined && typeof options.enter !== "string") return false;
  if (options.exit !== undefined && typeof options.exit !== "string") return false;

  if (options.action !== undefined) {
    const action = options.action;
    if (typeof action !== "object" || action === null || Array.isArray(action)) return false;

    // SAFETY: The non-null object check above permits key lookup for the action's runtime contract.
    const actionOptions = action as Record<string, unknown>;
    if (typeof actionOptions.label !== "string") return false;
    if (actionOptions.onPress !== undefined && typeof actionOptions.onPress !== "function")
      return false;
    if (actionOptions.onClick !== undefined && typeof actionOptions.onClick !== "function")
      return false;
  }

  return true;
}

function parseToastInput(input: unknown): ParsedToastInput {
  if (typeof input === "string") return { kind: "title", title: input };
  if (isToastOptions(input)) return { kind: "options", options: input };

  return { kind: "options", options: { title: "" } };
}

function normalizeToastOptions(input: ToastOptions | string): ToastOptions {
  const parsed = parseToastInput(input);

  if (parsed.kind === "title") return { title: parsed.title };

  return parsed.options;
}

function announceHidden(message: string, tone: ToastTone, hasAction: boolean): boolean {
  return shouldAnnounceHiddenNotification({ tone, hasAction }) && Boolean(message.trim());
}

export function ToastProvider({
  children,
  position = "bottom-right",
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

    lastToastRef.current = { signature, id, createdAt: Date.now() };
    return id;
  }, []);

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

  return (
    <ToastContext.Provider value={controller}>
      <Toaster
        position={toasterPosition}
        dir="rtl"
        theme="dark"
        richColors
        closeButton
        className={reducedMotion ? "hc-sonner-reduced-motion" : undefined}
        visibleToasts={max}
        offset={top ?? bottom}
        mobileOffset={Math.max(bottom, 96)}
        toastOptions={{
          classNames: {
            toast: "!rounded-xl !font-sans",
            title: "!text-sm !font-medium",
            description: "!text-xs !leading-5",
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
