"use client";

import * as React from "react";
import {
  MorphSelect,
  MorphSelectContent,
  MorphSelectGroup,
  MorphSelectItem,
  MorphSelectTrigger,
  MorphSelectValue,
} from "@/components/motion/select-morph";
import { cn, disabled as disabledClass } from "@/lib/utils";

const EMPTY_VALUE_SENTINEL = "__DASHBOARD_SELECT_EMPTY__";

interface ParsedSelectOption {
  kind: "option";
  value: string;
  internalValue: string;
  label: React.ReactNode;
  textLabel: string;
  disabled: boolean;
}

interface ParsedSelectGroup {
  kind: "group";
  label: string;
  options: ParsedSelectOption[];
}

type ParsedSelectEntry = ParsedSelectOption | ParsedSelectGroup;

function toInternalValue(value: string): string {
  return value === "" ? EMPTY_VALUE_SENTINEL : value;
}

function fromInternalValue(value: string): string {
  return value === EMPTY_VALUE_SENTINEL ? "" : value;
}

/** Whether a React child is a plain text node (string or number) whose text can be read. */
function isTextNode(node: React.ReactNode): node is string | number {
  return typeof node === "string" || typeof node === "number";
}

function extractText(node: React.ReactNode): string {
  if (isTextNode(node)) return String(node);

  if (Array.isArray(node)) return node.map(extractText).join("");

  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractText(node.props.children);
  }

  return "";
}

function isFragmentElement(
  element: React.ReactElement,
): element is React.ReactElement<{ children?: React.ReactNode }, typeof React.Fragment> {
  return element.type === React.Fragment;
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

function parseOption(
  element: React.ReactElement<React.OptionHTMLAttributes<HTMLOptionElement>>,
): ParsedSelectOption {
  const textLabel = extractText(element.props.children).trim();
  const value = String(element.props.value ?? textLabel);

  return {
    kind: "option",
    value,
    internalValue: toInternalValue(value),
    label: element.props.children ?? textLabel,
    textLabel: textLabel || value,
    disabled: Boolean(element.props.disabled),
  };
}

/**
 * Builds the change event handed to `onChange`.
 *
 * The dashboard's `Select` wraps a custom popup but still announces changes through a native
 * `change` event, so the payload is assembled on a detached `<select>` that carries the same
 * value, name and id as the visible control. React's `ChangeEvent` is the contract every caller
 * already expects, and the detached element is exactly the `currentTarget`/`target` shape it
 * requires — nothing about the event is synthesized beyond what a browser would report.
 */
function createChangeEvent(
  nextValue: string,
  option: ParsedSelectOption | undefined,
  name: string | undefined,
  selectId: string,
): React.ChangeEvent<HTMLSelectElement> {
  const target = document.createElement("select");
  const optionElement = document.createElement("option");
  optionElement.value = nextValue;
  optionElement.textContent = option?.textLabel ?? nextValue;
  target.add(optionElement);
  target.value = nextValue;
  target.name = name ?? "";
  target.id = selectId;

  const nativeEvent = new Event("change", { bubbles: true });
  let propagationStopped = false;

  // SAFETY: `React.ChangeEvent` is structurally this object for a change on a `<select>`; the
  // members below are the full surface React's synthetic events expose to handlers, and
  // `currentTarget`/`target` are the prepared detached element, so no member is missing.
  return {
    bubbles: nativeEvent.bubbles,
    cancelable: nativeEvent.cancelable,
    currentTarget: target,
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
    target,
    timeStamp: nativeEvent.timeStamp,
    type: nativeEvent.type,
  } as React.ChangeEvent<HTMLSelectElement>;
}

/** Returns the first parsed option without asserting the iterator's result type. */
function firstParsedOption(
  optionMap: Map<string, ParsedSelectOption>,
): ParsedSelectOption | undefined {
  for (const option of optionMap.values()) return option;

  return undefined;
}

function parseChildren(children: React.ReactNode) {
  const entries: ParsedSelectEntry[] = [];
  const optionMap = new Map<string, ParsedSelectOption>();

  const walk = (nodes: React.ReactNode) => {
    React.Children.forEach(nodes, (child) => {
      if (!React.isValidElement(child)) return;

      if (isFragmentElement(child)) {
        walk(child.props.children);

        return;
      }

      if (isOptionElement(child)) {
        const option = parseOption(child);

        entries.push(option);
        optionMap.set(option.internalValue, option);

        return;
      }

      if (isOptgroupElement(child)) {
        const props = child.props;
        const options: ParsedSelectOption[] = [];
        React.Children.forEach(props.children, (groupChild) => {
          if (!isOptionElement(groupChild)) return;

          const option = parseOption(groupChild);

          if (props.disabled) option.disabled = true;
          options.push(option);
          optionMap.set(option.internalValue, option);
        });

        if (options.length) entries.push({ kind: "group", label: props.label ?? "", options });
      }
    });
  };

  walk(children);

  return { entries, optionMap };
}

export type SelectSize = "xs" | "sm" | "md";

const TRIGGER_SIZE_CLASSES: Record<SelectSize, string> = {
  xs: "h-7 rounded-full px-2 text-micro gap-1.5",
  sm: "h-8 rounded-full px-2.5 text-xs gap-2",
  md: "h-10 rounded-full px-3 text-base sm:text-sm gap-2",
};

const ITEM_SIZE_CLASSES: Record<SelectSize, string> = {
  xs: "min-h-8 px-2.5 py-1.5 text-micro",
  sm: "min-h-9 px-2.5 py-1.5 text-xs",
  md: "min-h-10 px-3 py-2 text-base sm:text-ui",
};

export interface SelectProps
  extends Omit<
    React.SelectHTMLAttributes<HTMLSelectElement>,
    "size" | "value" | "defaultValue" | "onPointerDown" | "title"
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
 * Dashboard-wide adapter to the BeUI Morph Select surface. Existing
 * `<Select><option /></Select>` call sites keep their values and change events.
 */
export function Select({
  className,
  wrapperClassName,
  contentClassName,
  error,
  id,
  name,
  form,
  disabled = false,
  required,
  dir,
  size = "md",
  value,
  defaultValue,
  onChange,
  onPointerDown,
  ref,
  children,
  style,
  autoFocus,
  tabIndex,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
}: SelectProps) {
  const generatedId = React.useId();
  const selectId = id ?? generatedId;
  const errorId = `${selectId}-error`;
  const { entries, optionMap } = React.useMemo(() => parseChildren(children), [children]);
  const firstOption = firstParsedOption(optionMap);
  const isControlled = value !== undefined;

  const normalizeValue = (input: string | number | readonly string[] | undefined) =>
    input === undefined ? "" : String(Array.isArray(input) ? (input[0] ?? "") : input);

  const [uncontrolledValue, setUncontrolledValue] = React.useState(() =>
    normalizeValue(defaultValue),
  );

  const selectedValue = isControlled ? normalizeValue(value) : uncontrolledValue;
  const internalValue = toInternalValue(selectedValue);
  const selectedOption = optionMap.get(internalValue);
  const placeholderOption = selectedOption ?? firstOption;
  const isEmptyPlaceholder = selectedOption?.value === "" || selectedOption?.disabled;

  const handleValueChange = (nextInternalValue: string) => {
    const nextValue = fromInternalValue(nextInternalValue);

    if (!isControlled) setUncontrolledValue(nextValue);

    if (!onChange) return;

    onChange(createChangeEvent(nextValue, optionMap.get(nextInternalValue), name, selectId));
  };

  const renderOption = (option: ParsedSelectOption) => (
    <MorphSelectItem
      key={option.internalValue}
      value={option.internalValue}
      textValue={option.textLabel}
      disabled={option.disabled}
      className={ITEM_SIZE_CLASSES[size]}
    >
      {option.label}
    </MorphSelectItem>
  );

  return (
    <div className={cn("relative w-full", wrapperClassName)} dir={dir}>
      {name ? (
        <input type="hidden" name={name} form={form} value={selectedValue} disabled={disabled} />
      ) : null}
      <MorphSelect value={internalValue} onValueChange={handleValueChange} disabled={disabled}>
        <MorphSelectTrigger
          {...(ref !== undefined ? { ref } : {})}
          id={selectId}
          dir={dir}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          aria-invalid={Boolean(error) || undefined}
          aria-required={required || undefined}
          aria-describedby={
            error ? `${errorId}${ariaDescribedBy ? ` ${ariaDescribedBy}` : ""}` : ariaDescribedBy
          }
          autoFocus={autoFocus}
          tabIndex={tabIndex}
          style={style}
          onPointerDown={onPointerDown}
          sizeClassName={TRIGGER_SIZE_CLASSES[size]}
          className={cn(
            "group/select-trigger border border-input bg-bg-main text-text-primary transition-colors hover:border-accent3-medium hover:bg-card-hover-bg/45 focus-visible:border-accent3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3/25",
            disabledClass,
            error &&
              "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25",
            className,
          )}
        >
          <MorphSelectValue
            placeholder="انتخاب کن"
            fallback={placeholderOption?.label}
            className={cn(
              "flex-1",
              isEmptyPlaceholder ? "font-normal text-text-muted" : "font-medium text-text-primary",
            )}
          />
        </MorphSelectTrigger>
        <MorphSelectContent className={cn("bg-card-bg-solid", contentClassName)}>
          {entries.map((entry) =>
            entry.kind === "group" ? (
              <MorphSelectGroup
                key={`group-${entry.options.map((option) => option.internalValue).join("|")}`}
                label={entry.label}
              >
                {entry.options.map(renderOption)}
              </MorphSelectGroup>
            ) : (
              <MorphSelectGroup key={`group-${entry.internalValue}`} label="">
                {renderOption(entry)}
              </MorphSelectGroup>
            ),
          )}
        </MorphSelectContent>
      </MorphSelect>
      {error ? (
        <p
          id={errorId}
          className="mt-1.5 text-xs leading-relaxed text-destructive text-pretty"
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
