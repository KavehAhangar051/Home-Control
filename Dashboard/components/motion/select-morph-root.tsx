"use client";

import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { useDismiss } from "@/lib/hooks/use-dismiss";
import { cn } from "@/lib/utils";

export interface MorphOptionRow {
  id: string;
  label: string;
  disabled: boolean;
}

interface RegisteredOption extends MorphOptionRow {
  count: number;
}

export interface MorphContextValue {
  value: string | undefined;
  open: boolean;
  instant: boolean;
  disabled: boolean;
  reduceMotion: boolean;
  layoutId: string;
  triggerId: string;
  listId: string;
  headerId: string;
  triggerRef: RefObject<HTMLButtonElement | null>;
  rows: MorphOptionRow[];
  labelFor: (value: string | undefined) => string | undefined;
  setOpen: (open: boolean, instant?: boolean) => void;
  select: (value: string, instant?: boolean) => void;
  close: (instant?: boolean) => void;
  register: (value: string, label: string, disabled: boolean) => void;
  unregister: (value: string) => void;
}

/** @public */
export const MorphContext = createContext<MorphContextValue | null>(null);
export const RegistrarContext = createContext(false);

export type ActiveOptionSnapshot = "inactive" | "glide" | "instant";

export interface ActiveOptionStore {
  getActiveId: () => string | undefined;
  getSnapshot: (value: string) => ActiveOptionSnapshot;
  setActive: (value: string | undefined, glide: boolean) => void;
  subscribe: (value: string, listener: () => void) => () => void;
}

export function createActiveOptionStore(): ActiveOptionStore {
  let activeId: string | undefined;
  let glide = true;
  const listeners = new Map<string, Set<() => void>>();

  const notify = (value: string | undefined) => {
    if (value === undefined) return;
    listeners.get(value)?.forEach((listener) => {
      listener();
    });
  };

  const setActive = (nextId: string | undefined, nextGlide: boolean) => {
    if (activeId === nextId && glide === nextGlide) return;
    const previousId = activeId;
    activeId = nextId;
    glide = nextGlide;
    notify(previousId);

    if (nextId !== previousId) notify(nextId);
  };

  return {
    getActiveId: () => activeId,
    getSnapshot: (value) => (activeId !== value ? "inactive" : glide ? "glide" : "instant"),
    setActive,
    subscribe: (value, listener) => {
      const optionListeners = listeners.get(value) ?? new Set<() => void>();
      optionListeners.add(listener);
      listeners.set(value, optionListeners);

      return () => {
        optionListeners.delete(listener);

        if (optionListeners.size === 0) listeners.delete(value);
      };
    },
  };
}

const EMPTY_ACTIVE_OPTION_STORE: ActiveOptionStore = {
  getActiveId: () => undefined,
  getSnapshot: () => "inactive",
  setActive: () => {},
  subscribe: () => () => {},
};

export const ActiveOptionContext = createContext(EMPTY_ACTIVE_OPTION_STORE);

export function useMorphContext(name: string) {
  const context = useContext(MorphContext);

  if (!context) throw new Error(`${name} must be used inside <MorphSelect>.`);

  return context;
}

export interface MorphSelectProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

export function MorphSelect({
  value,
  defaultValue,
  onValueChange,
  disabled = false,
  className,
  children,
}: MorphSelectProps) {
  const reduceMotion = useDashboardReducedMotion();
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [open, setOpenState] = useState(false);
  const [instant, setInstant] = useState(false);
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue);
  const [options, setOptions] = useState<Map<string, RegisteredOption>>(() => new Map());
  const currentValue = value === undefined ? uncontrolledValue : value;

  const setOpen = useCallback(
    (next: boolean, nextInstant = false) => {
      if (next === open) return;
      setInstant(nextInstant);
      setOpenState(next);
    },
    [open],
  );

  const register = useCallback((optionValue: string, label: string, isDisabled: boolean) => {
    setOptions((current) => {
      const next = new Map(current);
      const existing = current.get(optionValue);
      next.set(optionValue, {
        id: optionValue,
        label,
        disabled: isDisabled,
        count: (existing?.count ?? 0) + 1,
      });

      return next;
    });
  }, []);

  const unregister = useCallback((optionValue: string) => {
    setOptions((current) => {
      const existing = current.get(optionValue);

      if (!existing) return current;
      const next = new Map(current);

      if (existing.count <= 1) next.delete(optionValue);
      else next.set(optionValue, { ...existing, count: existing.count - 1 });

      return next;
    });
  }, []);

  const rows = useMemo(
    () =>
      Array.from(options.values(), ({ id: optionId, label, disabled: isDisabled }) => ({
        id: optionId,
        label,
        disabled: isDisabled,
      })),
    [options],
  );

  const close = useCallback(
    (nextInstant = false) => {
      if (rootRef.current?.contains(document.activeElement)) restoreFocus.current = true;
      setOpen(false, nextInstant);
    },
    [setOpen],
  );

  useEffect(() => {
    if (open || !restoreFocus.current) return;
    restoreFocus.current = false;
    triggerRef.current?.focus();
  }, [open]);

  const select = useCallback(
    (next: string, nextInstant = false) => {
      if (value === undefined) setUncontrolledValue(next);
      onValueChange?.(next);
      close(nextInstant);
    },
    [value, onValueChange, close],
  );

  const dismiss = useCallback(() => close(false), [close]);
  useDismiss(open, dismiss, rootRef);

  const context = useMemo<MorphContextValue>(
    () => ({
      value: currentValue,
      open,
      instant,
      disabled,
      reduceMotion,
      layoutId: `${id}-surface`,
      triggerId: `${id}-trigger`,
      listId: `${id}-list`,
      headerId: `${id}-header`,
      triggerRef,
      rows,
      labelFor: (optionValue) =>
        optionValue === undefined ? undefined : options.get(optionValue)?.label,
      setOpen,
      select,
      close,
      register,
      unregister,
    }),
    [
      currentValue,
      open,
      instant,
      disabled,
      reduceMotion,
      id,
      rows,
      options,
      setOpen,
      select,
      close,
      register,
      unregister,
    ],
  );

  return (
    <MorphContext.Provider value={context}>
      <div
        ref={rootRef}
        className={cn("relative w-full", className)}
        onKeyDownCapture={(event) => {
          if (event.key !== "Escape" || !open) return;
          event.preventDefault();
          event.stopPropagation();
          close(true);
        }}
      >
        {children}
      </div>
    </MorphContext.Provider>
  );
}
