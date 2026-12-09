"use client";
// Adapted with https://microinteractions.dev/aligned-select/

import { Select as SelectPrimitive } from "@base-ui/react/select";
import * as React from "react";
import { LayoutGroup, m } from "motion/react";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { ChevronDown } from "@/components/ui/hugeicons-groups/shell";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { DURATION, EASE_OUT, getStaggerDelay, SPRING_MORPH } from "@/lib/ease";
import { cn, disabled as disabledClass } from "@/lib/utils";

const EMPTY_VALUE_SENTINEL = "__DASHBOARD_SELECT_EMPTY__";

// Pure GPU-composited item reveal (no per-option filter:blur pass that stalls mobile WebViews)
const MORPH_ITEM_INITIAL = { opacity: 0, y: -5 } as const;

const MORPH_ITEM_ANIMATE = {
  opacity: 1,
  y: 0,
} as const;

const ZERO_TRANSITION = { duration: 0 } as const;
const SURFACE_RADIUS_STYLE = { borderRadius: 12 } as const;

interface ParsedSelectOption {
  kind: "option";
  value: string;
  internalValue: string;
  label: React.ReactNode;
  textLabel: string;
  disabled?: boolean;
}

interface ParsedSelectGroup {
  kind: "group";
  label: string;
  options: ParsedSelectOption[];
}

type ParsedSelectEntry = ParsedSelectOption | ParsedSelectGroup;

interface ParsedSelectChildren {
  entries: ParsedSelectEntry[];
  optionMap: Map<string, ParsedSelectOption>;
}

function toInternalValue(raw: string): string {
  return raw === "" ? EMPTY_VALUE_SENTINEL : raw;
}

function fromInternalValue(internal: string | null): string {
  if (internal === null || internal === EMPTY_VALUE_SENTINEL) return "";

  return internal;
}

function isBooleanReactNode(node: React.ReactNode): node is boolean {
  return typeof node === "boolean";
}

function isReactTextNode(node: React.ReactNode): node is string | number {
  return typeof node === "string" || typeof node === "number";
}

function isOptionElement(
  node: React.ReactNode,
): node is React.ReactElement<React.OptionHTMLAttributes<HTMLOptionElement>> {
  return React.isValidElement(node) && node.type === "option";
}

function isOptgroupElement(
  node: React.ReactNode,
): node is React.ReactElement<React.OptgroupHTMLAttributes<HTMLOptGroupElement>> {
  return React.isValidElement(node) && node.type === "optgroup";
}

function extractNodeText(node: React.ReactNode): string {
  if (node === null || node === undefined || isBooleanReactNode(node)) return "";

  if (isReactTextNode(node)) return String(node);

  if (Array.isArray(node)) return node.map(extractNodeText).join("");

  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }

  return "";
}

function parseOptionElement(
  element: React.ReactElement<React.OptionHTMLAttributes<HTMLOptionElement>>,
): ParsedSelectOption {
  const textLabel = extractNodeText(element.props.children).trim();

  const rawValue =
    element.props.value !== undefined && element.props.value !== null
      ? String(element.props.value)
      : textLabel;

  return {
    kind: "option",
    value: rawValue,
    internalValue: toInternalValue(rawValue),
    label: element.props.children ?? textLabel,
    textLabel: textLabel || rawValue,
    disabled: Boolean(element.props.disabled),
  };
}

/**
 * Recursively extracts `<option>` and `<optgroup>` children into structured items
 * so callers can keep using standard JSX `<option>` syntax while rendering a fully
 * themed Base UI custom dropdown instead of a native OS popup.
 */
function parseSelectChildren(children: React.ReactNode): ParsedSelectChildren {
  const entries: ParsedSelectEntry[] = [];
  const optionMap = new Map<string, ParsedSelectOption>();

  const walk = (nodes: React.ReactNode) => {
    React.Children.forEach(nodes, (child) => {
      if (!React.isValidElement(child)) return;

      if (child.type === React.Fragment) {
        const fragment = React.isValidElement<{ children?: React.ReactNode }>(child)
          ? child.props.children
          : undefined;

        walk(fragment);

        return;
      }

      if (isOptionElement(child)) {
        const parsed = parseOptionElement(child);

        entries.push(parsed);
        optionMap.set(parsed.internalValue, parsed);

        return;
      }

      if (isOptgroupElement(child)) {
        const groupProps = child.props;
        const groupOptions: ParsedSelectOption[] = [];

        React.Children.forEach(groupProps.children, (groupChild) => {
          if (isOptionElement(groupChild)) {
            const parsed = parseOptionElement(groupChild);

            groupOptions.push(parsed);
            optionMap.set(parsed.internalValue, parsed);
          }
        });

        if (groupOptions.length > 0) {
          entries.push({
            kind: "group",
            label: groupProps.label ?? "",
            options: groupOptions,
          });
        }
      }
    });
  };

  walk(children);

  return { entries, optionMap };
}

export type SelectSize = "xs" | "sm" | "md";

const TRIGGER_SIZE_CLASSES: Record<SelectSize, string> = {
  xs: "h-7 rounded-lg px-2 text-[11px] gap-1.5",
  sm: "h-8 rounded-lg px-2.5 text-xs gap-2",
  md: "h-10 rounded-xl px-3 text-sm gap-2",
};

const TRIGGER_HEIGHT: Record<SelectSize, number> = {
  xs: 28,
  sm: 32,
  md: 40,
};

const ITEM_SIZE_CLASSES: Record<SelectSize, string> = {
  xs: "min-h-8 rounded-md px-2.5 py-1.5 text-[11px]",
  sm: "min-h-9 rounded-lg px-2.5 py-1.5 text-xs",
  md: "min-h-10 rounded-lg px-3 py-2 text-xs sm:text-[13px]",
};

export interface SelectProps
  extends Omit<
    React.SelectHTMLAttributes<HTMLSelectElement>,
    "size" | "value" | "defaultValue" | "onPointerDown"
  > {
  value?: string | number | readonly string[];
  defaultValue?: string | number | readonly string[];
  error?: string;
  wrapperClassName?: string;
  contentClassName?: string;
  size?: SelectSize;
  onPointerDown?: React.PointerEventHandler<HTMLButtonElement>;
  ref?: React.Ref<HTMLButtonElement>;
}

/**
 * Dashboard-themed custom dropdown select built on `@base-ui/react/select`.
 * Preserves the standard `<Select><option /></Select>` API while eliminating
 * native browser `<select>` popups and default OS chevrons.
 */
export function Select({
  className,
  wrapperClassName,
  contentClassName,
  error,
  id,
  name,
  disabled,
  required,
  dir,
  size = "md",
  value,
  defaultValue,
  onChange,
  onPointerDown,
  ref,
  children,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
}: SelectProps) {
  const generatedId = React.useId();
  const selectId = id ?? generatedId;
  const errorId = `${selectId}-error`;
  const [isOpen, setIsOpen] = React.useState(false);
  const reducedMotion = useDashboardReducedMotion();
  const morphTransition = reducedMotion ? ZERO_TRANSITION : SPRING_MORPH;

  const { entries, optionMap } = React.useMemo(() => parseSelectChildren(children), [children]);

  const controlledValue =
    value !== undefined
      ? toInternalValue(Array.isArray(value) ? String(value[0] ?? "") : String(value))
      : undefined;

  const uncontrolledDefault =
    defaultValue !== undefined
      ? toInternalValue(
          Array.isArray(defaultValue) ? String(defaultValue[0] ?? "") : String(defaultValue),
        )
      : undefined;

  const [uncontrolledValue, setUncontrolledValue] = React.useState<string | null>(
    uncontrolledDefault ?? null,
  );

  const currentValue = controlledValue ?? uncontrolledValue;

  const handleValueChange = React.useCallback(
    (nextInternal: string | null) => {
      if (controlledValue === undefined) setUncontrolledValue(nextInternal);

      if (!onChange) return;

      const nextExternal = fromInternalValue(nextInternal);

      const syntheticTarget = document.createElement("select");
      const selectedOption = optionMap.get(toInternalValue(nextExternal));
      const eventOption = document.createElement("option");
      eventOption.value = nextExternal;
      eventOption.textContent = selectedOption?.textLabel ?? nextExternal;
      syntheticTarget.add(eventOption);
      syntheticTarget.value = nextExternal;
      syntheticTarget.name = name ?? "";
      syntheticTarget.id = selectId;

      const nativeEvent = new Event("change", { bubbles: true });
      let propagationStopped = false;

      const syntheticEvent: React.ChangeEvent<HTMLSelectElement> = {
        bubbles: nativeEvent.bubbles,
        cancelable: nativeEvent.cancelable,
        currentTarget: syntheticTarget,
        get defaultPrevented() {
          return nativeEvent.defaultPrevented;
        },
        eventPhase: nativeEvent.eventPhase,
        isTrusted: nativeEvent.isTrusted,
        nativeEvent,
        preventDefault: () => nativeEvent.preventDefault(),
        isDefaultPrevented: () => nativeEvent.defaultPrevented,
        stopPropagation: () => {
          propagationStopped = true;
          nativeEvent.stopPropagation();
        },
        isPropagationStopped: () => propagationStopped,
        persist: () => {},
        target: syntheticTarget,
        timeStamp: nativeEvent.timeStamp,
        type: nativeEvent.type,
      };

      onChange(syntheticEvent);
    },
    [controlledValue, name, onChange, optionMap, selectId],
  );

  const selectedOption = currentValue !== null ? optionMap.get(currentValue) : undefined;

  const panelLabel =
    selectedOption?.label ?? optionMap.values().next().value?.label ?? "انتخاب کنید";

  const isPlaceholderSelected =
    selectedOption !== undefined &&
    (selectedOption.value === "" || Boolean(selectedOption.disabled));

  let optionVisualIndex = 0;

  const renderItem = (opt: ParsedSelectOption) => {
    const itemDelay = reducedMotion ? 0 : 0.03 + getStaggerDelay(optionVisualIndex, 0.015, 0.14);

    optionVisualIndex += 1;

    return (
      <SelectPrimitive.Item
        key={opt.internalValue}
        render={
          <m.div
            initial={reducedMotion ? false : MORPH_ITEM_INITIAL}
            animate={reducedMotion ? undefined : MORPH_ITEM_ANIMATE}
            transition={
              reducedMotion
                ? ZERO_TRANSITION
                : { duration: DURATION.quick, ease: EASE_OUT, delay: itemDelay }
            }
          />
        }
        value={opt.internalValue}
        disabled={opt.disabled}
        className={cn(
          "group/select-item relative flex w-full cursor-pointer select-none items-center justify-between gap-2 text-start font-medium text-text-primary outline-none transition-colors duration-100 data-highlighted:bg-sidebar-hover data-selected:bg-accent3/12 data-selected:font-semibold data-selected:text-text-primary data-disabled:pointer-events-none data-disabled:opacity-45",
          ITEM_SIZE_CLASSES[size],
        )}
      >
        <SelectPrimitive.ItemText className="min-w-0 flex-1 truncate">
          {opt.label}
        </SelectPrimitive.ItemText>
        <SelectPrimitive.ItemIndicator className="inline-flex shrink-0 items-center justify-center text-accent3">
          <Check className="size-3.5" strokeWidth={2.2} aria-hidden="true" />
        </SelectPrimitive.ItemIndicator>
      </SelectPrimitive.Item>
    );
  };

  return (
    <div className={cn("relative w-full", wrapperClassName)} dir={dir}>
      <LayoutGroup id={`dashboard-select-${selectId}`}>
        <SelectPrimitive.Root
          name={name}
          disabled={disabled}
          required={required}
          modal={false}
          open={isOpen}
          value={currentValue}
          onValueChange={handleValueChange}
          onOpenChange={(open) => setIsOpen(open)}
        >
          <SelectPrimitive.Trigger
            render={
              <m.button
                layoutId={`${selectId}-surface`}
                layoutDependency={isOpen}
                transition={morphTransition}
                animate={{ opacity: isOpen ? 0 : 1 }}
                style={SURFACE_RADIUS_STYLE}
              />
            }
            id={selectId}
            ref={ref}
            data-slot="select"
            dir={dir}
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? errorId : ariaDescribedBy}
            onPointerDown={onPointerDown}
            className={cn(
              "group/select-trigger flex w-full cursor-pointer items-center justify-between border border-border-color bg-bg-main text-start text-text-primary transition-[border-color,background-color,color] duration-150 hover:border-accent3-medium hover:bg-card-hover-bg/45 focus-visible:border-accent3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3/25 data-popup-open:border-accent3 data-popup-open:ring-2 data-popup-open:ring-accent3/25",
              TRIGGER_SIZE_CLASSES[size],
              disabledClass,
              error &&
                "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25 data-popup-open:border-destructive",
              className,
            )}
          >
            <SelectPrimitive.Value
              className={cn(
                "min-w-0 flex-1 truncate",
                isPlaceholderSelected && "text-text-muted font-normal",
              )}
            >
              {(currentVal: string | null) => {
                const matched =
                  currentVal !== null
                    ? optionMap.get(currentVal)
                    : (selectedOption ?? optionMap.values().next().value);

                return matched ? matched.label : fromInternalValue(currentVal);
              }}
            </SelectPrimitive.Value>
            <SelectPrimitive.Icon className="inline-flex shrink-0 items-center text-text-muted transition-[color,transform] duration-150 group-hover/select-trigger:text-text-primary group-data-popup-open/select-trigger:rotate-180 group-data-popup-open/select-trigger:text-accent3 motion-reduce:transition-none">
              <ChevronDown
                className={size === "xs" ? "size-3.5" : "size-4"}
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </SelectPrimitive.Icon>
          </SelectPrimitive.Trigger>

          <SelectPrimitive.Portal>
            <SelectPrimitive.Positioner
              alignItemWithTrigger={false}
              side="bottom"
              align="start"
              sideOffset={-TRIGGER_HEIGHT[size]}
              className="isolate z-[120] outline-none"
            >
              <SelectPrimitive.Popup
                render={
                  <m.div
                    layoutId={`${selectId}-surface`}
                    layoutDependency={isOpen}
                    transition={morphTransition}
                    style={SURFACE_RADIUS_STYLE}
                  />
                }
                dir={dir ?? "rtl"}
                onPointerDown={(e) => e.stopPropagation()}
                data-slot="select-content"
                className={cn(
                  "z-[120] max-h-(--available-height) min-w-(--anchor-width) max-w-[min(22rem,calc(100vw-1.5rem))] origin-(--transform-origin) overflow-hidden rounded-xl border border-border-color bg-card-bg-solid text-text-primary shadow-xl ring-1 ring-foreground/5 outline-none",
                  contentClassName,
                )}
              >
                <div className="flex h-10 w-full items-center justify-between gap-2 px-4 text-sm">
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate",
                      isPlaceholderSelected
                        ? "font-normal text-text-muted"
                        : "font-medium text-text-primary",
                    )}
                  >
                    {panelLabel}
                  </span>
                  <button
                    type="button"
                    aria-label="بستن فهرست انتخاب"
                    onClick={() => setIsOpen(false)}
                    className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-sidebar-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                  >
                    <ChevronDown
                      className="size-4 rotate-180"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </button>
                </div>
                <div className="h-px bg-border-color/70" />
                <SelectPrimitive.List className="custom-scrollbar max-h-64 overflow-y-auto p-2">
                  {entries.map((entry) =>
                    entry.kind === "group" ? (
                      <SelectPrimitive.Group key={`group-${entry.label}`} className="py-0.5">
                        {entry.label && (
                          <SelectPrimitive.GroupLabel className="px-2.5 py-1 text-[10px] font-semibold text-text-muted">
                            {entry.label}
                          </SelectPrimitive.GroupLabel>
                        )}
                        {entry.options.map(renderItem)}
                      </SelectPrimitive.Group>
                    ) : (
                      renderItem(entry)
                    ),
                  )}
                </SelectPrimitive.List>
              </SelectPrimitive.Popup>
            </SelectPrimitive.Positioner>
          </SelectPrimitive.Portal>
        </SelectPrimitive.Root>
      </LayoutGroup>

      {error && (
        <p id={errorId} className="mt-1.5 text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
