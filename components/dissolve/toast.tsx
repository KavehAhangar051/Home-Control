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
import {
  type CSSProperties,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import type {
  ToastAction,
  ToastInstance,
  ToastOptions,
  ToastPosition,
  ToastProps as CoreProps,
  ToastTone,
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

interface QueuedToast {
  provisionalId: number;
  input: ToastOptions | string;
}

export function ToastProvider({ children, className, style, ...props }: ToastProviderProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<ToastInstance | null>(null);
  const loadingRef = useRef<Promise<ToastInstance | null> | null>(null);
  const mountedRef = useRef(true);
  const lastPropsRef = useRef<CoreProps>(props);
  const nextProvisionalIdRef = useRef(-1);
  const queuedRef = useRef<QueuedToast[]>([]);
  const idMapRef = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      queuedRef.current = [];
      idMapRef.current.clear();
      instanceRef.current?.destroy();
      instanceRef.current = null;
      loadingRef.current = null;
    };
  }, []);

  useEffect(() => {
    const next: Partial<CoreProps> = { ...props };

    for (const key of Object.keys(lastPropsRef.current) as Array<keyof CoreProps>) {
      if (!(key in next)) {
        next[key] = undefined;
      }
    }

    lastPropsRef.current = props;
    instanceRef.current?.update(next);
  });

  const value = useMemo<ToastController>(() => {
    const ensureInstance = (): Promise<ToastInstance | null> => {
      if (instanceRef.current) {
        return Promise.resolve(instanceRef.current);
      }

      if (!loadingRef.current) {
        loadingRef.current = import("./toast.core")
          .then(({ createToast }) => {
            if (!mountedRef.current || !hostRef.current) {
              loadingRef.current = null;

              return null;
            }

            const inst = createToast(hostRef.current, lastPropsRef.current);
            instanceRef.current = inst;

            const pending = queuedRef.current;
            queuedRef.current = [];

            for (const item of pending) {
              const realId = inst.show(item.input);
              idMapRef.current.set(item.provisionalId, realId);
            }

            return inst;
          })
          .catch(() => {
            loadingRef.current = null;

            return null;
          });
      }

      return loadingRef.current;
    };

    const hideToast = (id: number) => {
      if (id < 0) {
        const queuedIdx = queuedRef.current.findIndex((item) => item.provisionalId === id);

        if (queuedIdx !== -1) {
          queuedRef.current.splice(queuedIdx, 1);

          return;
        }

        const mappedId = idMapRef.current.get(id);

        if (mappedId !== undefined) {
          idMapRef.current.delete(id);
          instanceRef.current?.hide(mappedId);
        }

        return;
      }

      instanceRef.current?.hide(id);
    };

    return {
      show: (o) => {
        if (instanceRef.current) {
          return instanceRef.current.show(o);
        }

        const provisionalId = nextProvisionalIdRef.current--;
        queuedRef.current.push({ provisionalId, input: o });
        void ensureInstance();

        return provisionalId;
      },
      hide: hideToast,
      dismiss: hideToast,
      clear: () => {
        queuedRef.current = [];
        idMapRef.current.clear();
        instanceRef.current?.clear();
      },
    };
  }, []);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div ref={hostRef} dir="rtl" className={className} style={style} />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastController {
  return useContext(ToastContext);
}
