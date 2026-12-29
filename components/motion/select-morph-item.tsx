"use client";

import { m, type Variants } from "motion/react";
import {
  Children,
  isValidElement,
  type ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useSyncExternalStore,
} from "react";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { cn } from "@/lib/utils";
import { MENU_ITEM_CLASS, MenuItemHighlight } from "./menu/menu-item-highlight";
import { ActiveOptionContext, RegistrarContext, useMorphContext } from "./select-morph-root";

const ITEM_VARIANTS: Variants = {
  hidden: { opacity: 0, y: -6 },
  show: { opacity: 1, y: 0 },
};

/** Whether a React child is a plain text node (string or number) whose text can be read. */
function isTextNode(node: ReactNode): node is string | number {
  return typeof node === "string" || typeof node === "number";
}

/**
 * Reads the visible text of a React child tree.
 *
 * React's own helpers decide which children are traversable, so no member of the child is
 * probed by hand: valid elements expose their `children` and are walked, everything else is
 * either text or inert.
 */
function getText(node: ReactNode): string {
  if (isTextNode(node)) return String(node);

  if (Array.isArray(node)) return node.map(getText).join("");

  let text = "";

  Children.forEach(node, (child) => {
    if (isValidElement<{ children?: ReactNode }>(child)) text += getText(child.props.children);
  });

  return text;
}

export interface MorphSelectItemProps {
  value: string;
  textValue?: string;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

export function MorphSelectItem({
  value,
  textValue,
  disabled = false,
  className,
  children,
}: MorphSelectItemProps) {
  const context = useMorphContext("MorphSelectItem");
  const activeOptionStore = useContext(ActiveOptionContext);
  const registrarOnly = useContext(RegistrarContext);

  const subscribe = useCallback(
    (listener: () => void) => activeOptionStore.subscribe(value, listener),
    [activeOptionStore, value],
  );

  const getSnapshot = useCallback(
    () => activeOptionStore.getSnapshot(value),
    [activeOptionStore, value],
  );

  const activeSnapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const selected = context.value === value;
  const active = activeSnapshot !== "inactive";
  const label = textValue ?? (getText(children).trim() || value);

  useLayoutEffect(() => {
    if (!registrarOnly) return;
    context.register(value, label, disabled);

    return () => context.unregister(value);
  }, [context.register, context.unregister, registrarOnly, value, label, disabled]);

  if (registrarOnly) return null;

  return (
    <m.div
      role="none"
      {...(!(context.reduceMotion || context.instant) ? { variants: ITEM_VARIANTS } : {})}
    >
      <button
        type="button"
        role="option"
        aria-selected={selected}
        aria-disabled={disabled || undefined}
        disabled={disabled}
        tabIndex={active ? 0 : -1}
        data-morph-option={value}
        onPointerMove={(event) => {
          if (event.pointerType !== "touch" && !disabled && !active) {
            activeOptionStore.setActive(value, true);
          }
        }}
        onClick={(event) => context.select(value, event.detail === 0)}
        className={cn(
          MENU_ITEM_CLASS,
          "min-h-9 justify-between gap-2 text-text-primary disabled:pointer-events-none disabled:opacity-45",
          className,
        )}
      >
        {active && !disabled ? (
          <MenuItemHighlight
            layoutId={`${context.listId}-highlight`}
            reduce={context.reduceMotion}
            instant={activeSnapshot === "instant"}
          />
        ) : null}
        <span className="relative z-1 min-w-0 flex-1 truncate">{children}</span>
        {selected ? (
          <Check aria-hidden="true" className="relative z-1 size-3.5 shrink-0 text-accent3" />
        ) : null}
      </button>
    </m.div>
  );
}

export interface MorphSelectGroupProps {
  label: string;
  children: ReactNode;
}

export function MorphSelectGroup({ label, children }: MorphSelectGroupProps) {
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      {label ? (
        <legend className="px-3 py-1 text-micro font-semibold text-text-muted">{label}</legend>
      ) : null}
      {children}
    </fieldset>
  );
}
