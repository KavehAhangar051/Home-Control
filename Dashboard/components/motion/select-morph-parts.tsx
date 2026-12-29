"use client";

// Adapted from BeUI Morph Select (MIT): https://beui.dev/components/motion/select/morph
import { AnimatePresence, m, type Variants } from "motion/react";
import {
  type ButtonHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ChevronDown } from "@/components/ui/hugeicons-groups/shell";
import { isCallable } from "@/lib/capabilityProbe";
import { getStaggerDelay, SPRING_MORPH } from "@/lib/ease";
import { PresenceGate } from "@/lib/presence-gate";
import { cn } from "@/lib/utils";
import {
  ActiveOptionContext,
  createActiveOptionStore,
  RegistrarContext,
  useMorphContext,
} from "./select-morph-root";

const MORPH_CLOSE = { type: "spring", duration: 0.22, bounce: 0 } as const;
const INSTANT = { duration: 0 } as const;
const TRIGGER_RADIUS = 20;
const PANEL_RADIUS = 16;
const ROW = "flex w-full items-center justify-between gap-2 px-3 text-start";

export interface MorphSelectValueProps {
  placeholder?: ReactNode;
  fallback?: ReactNode;
  className?: string;
}

export function MorphSelectValue({ placeholder, fallback, className }: MorphSelectValueProps) {
  const context = useMorphContext("MorphSelectValue");
  const label = context.labelFor(context.value);

  return (
    <span
      className={cn("min-w-0 truncate", label ? "text-text-primary" : "text-text-muted", className)}
    >
      {label ?? fallback ?? placeholder ?? "انتخاب کن"}
    </span>
  );
}

export interface MorphSelectTriggerProps
  extends Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    | "onDrag"
    | "onDragEnd"
    | "onDragEnter"
    | "onDragExit"
    | "onDragLeave"
    | "onDragOver"
    | "onDragStart"
    | "onAnimationStart"
    | "onAnimationEnd"
    | "onAnimationIteration"
  > {
  sizeClassName?: string;
  ref?: Ref<HTMLButtonElement>;
}

export function MorphSelectTrigger({
  className,
  sizeClassName,
  children,
  ref,
  style,
  onClick,
  onKeyDown,
  disabled,
  ...buttonProps
}: MorphSelectTriggerProps) {
  const context = useMorphContext("MorphSelectTrigger");

  const setRef = useCallback(
    (node: HTMLButtonElement | null) => {
      context.triggerRef.current = node;

      if (isCallable(ref)) ref(node);
      else if (ref) ref.current = node;
    },
    [context.triggerRef, ref],
  );

  const radiusStyle = { ...style, borderRadius: TRIGGER_RADIUS };

  return (
    <>
      <div aria-hidden="true" inert className={cn(ROW, "invisible", sizeClassName)}>
        {children}
        <ChevronDown aria-hidden="true" className="size-4" />
      </div>
      <AnimatePresence initial={false} mode="popLayout">
        {!context.open ? (
          <m.button
            key="trigger"
            ref={setRef}
            layoutId={context.layoutId}
            id={buttonProps.id ?? context.triggerId}
            type="button"
            disabled={context.disabled || disabled}
            aria-haspopup="listbox"
            aria-expanded={false}
            aria-controls={context.listId}
            {...buttonProps}
            onClick={(event) => {
              onClick?.(event);

              if (!event.defaultPrevented) context.setOpen(true, event.detail === 0);
            }}
            onKeyDown={(event) => {
              onKeyDown?.(event);

              if (
                !event.defaultPrevented &&
                (event.key === "ArrowDown" || event.key === "ArrowUp")
              ) {
                event.preventDefault();
                context.setOpen(true, true);
              }
            }}
            transition={context.reduceMotion || context.instant ? INSTANT : MORPH_CLOSE}
            style={radiusStyle as NonNullable<React.ComponentProps<typeof m.button>["style"]>}
            className={cn(
              ROW,
              "absolute inset-x-0 top-0 z-10 border border-input bg-bg-main text-base text-text-primary outline-none transition-colors hover:border-accent3-medium hover:bg-card-hover-bg/45 focus-visible:ring-2 focus-visible:ring-accent3/25 disabled:pointer-events-none disabled:opacity-50 sm:text-sm",
              sizeClassName,
              className,
            )}
          >
            <m.span layout="position" className="min-w-0 flex-1 truncate">
              {children}
            </m.span>
            <m.span layout="position" className="shrink-0 text-text-muted">
              <ChevronDown aria-hidden="true" className="size-4" />
            </m.span>
          </m.button>
        ) : null}
      </AnimatePresence>
    </>
  );
}

export interface MorphSelectContentProps {
  className?: string;
  listClassName?: string;
  children: ReactNode;
}

export function MorphSelectContent({
  className,
  listClassName,
  children,
}: MorphSelectContentProps) {
  const context = useMorphContext("MorphSelectContent");
  const listRef = useRef<HTMLDivElement>(null);
  const [activeOptionStore] = useState(createActiveOptionStore);
  const typed = useRef({ text: "", at: 0 });
  const label = context.labelFor(context.value);
  const enabledRows = useMemo(() => context.rows.filter((row) => !row.disabled), [context.rows]);

  const listVariants = useMemo<Variants>(() => {
    const lastIndex = Math.max(context.rows.length - 1, 0);
    const staggerBudget = getStaggerDelay(lastIndex, 0.03, 0.18);

    return {
      hidden: {},
      show: {
        transition: {
          delayChildren: 0.03,
          staggerChildren: lastIndex > 0 ? staggerBudget / lastIndex : 0,
        },
      },
    };
  }, [context.rows.length]);

  const focusOption = useCallback(
    (value: string | undefined) => {
      if (value === undefined) return;
      activeOptionStore.setActive(value, false);

      const option = Array.from(
        listRef.current?.querySelectorAll<HTMLButtonElement>("[data-morph-option]") ?? [],
      ).find((element) => element.dataset["morphOption"] === value);

      option?.focus({ preventScroll: true });
      option?.scrollIntoView({ block: "nearest" });
    },
    [activeOptionStore],
  );

  useEffect(() => {
    if (!context.open) return;
    const selected = enabledRows.find((row) => row.id === context.value);
    const initial = selected?.id ?? enabledRows[0]?.id;
    activeOptionStore.setActive(initial, true);

    if (initial === undefined) return;

    const frame = requestAnimationFrame(() => {
      const option = Array.from(
        listRef.current?.querySelectorAll<HTMLButtonElement>("[data-morph-option]") ?? [],
      ).find((element) => element.dataset["morphOption"] === initial);

      option?.focus({ preventScroll: true });
    });

    return () => cancelAnimationFrame(frame);
  }, [activeOptionStore, context.open, context.value, enabledRows]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const { key } = event;
    const activeIndex = enabledRows.findIndex((row) => row.id === activeOptionStore.getActiveId());

    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      const step = key === "ArrowDown" ? 1 : -1;

      const nextIndex =
        activeIndex < 0
          ? step > 0
            ? 0
            : enabledRows.length - 1
          : (activeIndex + step + enabledRows.length) % enabledRows.length;

      focusOption(enabledRows[nextIndex]?.id);
    } else if (key === "Home" || key === "End") {
      event.preventDefault();
      focusOption(key === "Home" ? enabledRows[0]?.id : enabledRows.at(-1)?.id);
    } else if (key === "Tab") {
      event.preventDefault();
      context.close(true);
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const char = key.toLocaleLowerCase();
      const query = now - typed.current.at < 500 ? typed.current.text + char : char;
      typed.current = { text: query, at: now };
      const from = query.length === 1 ? activeIndex + 1 : Math.max(0, activeIndex);

      for (let offset = 0; offset < enabledRows.length; offset += 1) {
        const row = enabledRows[(from + offset) % enabledRows.length];

        if (row && row.label.toLocaleLowerCase().startsWith(query)) {
          focusOption(row.id);
          break;
        }
      }
    }
  };

  return (
    <>
      <RegistrarContext.Provider value>
        <div hidden inert aria-hidden="true">
          {children}
        </div>
      </RegistrarContext.Provider>
      <AnimatePresence initial={false} mode="popLayout">
        {context.open ? (
          <m.div
            key="panel"
            layoutId={context.layoutId}
            transition={context.reduceMotion || context.instant ? INSTANT : SPRING_MORPH}
            style={{ borderRadius: PANEL_RADIUS }}
            onPointerDown={(event) => event.stopPropagation()}
            className={cn(
              "pointer-events-none absolute inset-x-0 top-0 z-150 overflow-hidden border border-border-color bg-card-bg-solid text-text-primary shadow-xl ring-1 ring-foreground/5",
              className,
            )}
          >
            <PresenceGate>
              {({ gate }) => (
                <div {...gate}>
                  <m.button
                    type="button"
                    id={context.headerId}
                    layout="position"
                    aria-haspopup="listbox"
                    aria-expanded="true"
                    aria-controls={context.listId}
                    onClick={(event) => context.close(event.detail === 0)}
                    className={cn(
                      ROW,
                      "pointer-events-auto h-11 text-base outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent3/40 sm:h-10 sm:text-sm",
                    )}
                  >
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate",
                        label ? "font-medium text-text-primary" : "text-text-muted",
                      )}
                    >
                      {label ?? "انتخاب کن"}
                    </span>
                    <m.span
                      aria-hidden="true"
                      animate={{ rotate: 180 }}
                      transition={context.reduceMotion || context.instant ? INSTANT : SPRING_MORPH}
                      className="text-text-muted"
                    >
                      <ChevronDown className="size-4" />
                    </m.span>
                  </m.button>
                  <div className="h-px bg-border-color/70" />
                  <m.div
                    ref={listRef}
                    id={context.listId}
                    role="listbox"
                    aria-labelledby={context.headerId}
                    initial="hidden"
                    animate="show"
                    {...(!(context.reduceMotion || context.instant)
                      ? { variants: listVariants }
                      : {})}
                    onKeyDown={onKeyDown}
                    className={cn(
                      "pointer-events-auto custom-scrollbar max-h-[min(20rem,calc(100dvh-8rem))] overflow-y-auto overscroll-contain p-2",
                      listClassName,
                    )}
                  >
                    <ActiveOptionContext.Provider value={activeOptionStore}>
                      {children}
                    </ActiveOptionContext.Provider>
                  </m.div>
                </div>
              )}
            </PresenceGate>
          </m.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
