"use client";

/**
 * Toast for React on the web, from dissolve (dissolve-ui). This file is yours.
 * Same API as the React Native version; the canvas grain stack itself lives in toast.core.ts.
 *
 * Toasts that arrive in grains ('gather') and leave as dust ('dust'), anchored to the
 * bottom-right corner by default with full Persian RTL support.
 *
 * <ToastProvider>{app}</ToastProvider>
 * const toast = useToast();
 * toast.show({ title: 'Changes saved', tone: 'success' });
 * toast.show({ title: 'Photo deleted', message: 'Lisbon, 3 years ago', action: { label: 'Undo', onPress: restore } });
 */
import { type CSSProperties, createContext, type ReactNode, useContext, useMemo } from "react";
import { useDissolveCore } from "./react";
import {
  createToast,
  type ToastAction,
  type ToastOptions,
  type ToastPosition,
  type ToastProps as CoreProps,
  type ToastTone,
} from "./toast.core";

export type { ToastAction, ToastOptions, ToastPosition, ToastTone };

export type ToastInput = ToastOptions;

export type ToastProviderProps = CoreProps & {
  children?: ReactNode;
  /** Stack classes (position, side insets, width). */
  className?: string;
  style?: CSSProperties;
};

export interface ToastController {
  show: (o: ToastOptions | string) => number;
  hide: (id: number) => void;
  /** Alias for hide(id). */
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

export function ToastProvider({ children, className, style, ...props }: ToastProviderProps) {
  const { host, current } = useDissolveCore(createToast, props);

  const value = useMemo<ToastController>(
    () => ({
      show: (o) => current.current?.show(o) ?? 0,
      hide: (id) => current.current?.hide(id),
      dismiss: (id) => current.current?.hide(id),
      clear: () => current.current?.clear(),
    }),
    [current],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div ref={host} dir="rtl" className={className} style={style} />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastController {
  return useContext(ToastContext);
}
