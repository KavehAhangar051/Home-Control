"use client";
// Source: https://microinteractions.dev/worm-dots/

function isSlideChangeEvent(event: Event): event is CustomEvent<{ index: number }> {
  return event instanceof CustomEvent && typeof event.detail?.index === "number";
}

import * as React from "react";
import { cn } from "@/lib/utils";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "worm-dots": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement>;
    }
  }
}

export type WormDotsProps = {
  slides: readonly React.ReactNode[];
  "aria-label": string;
  /** Called whenever the active slide settles/changes during swipe, scrub, tap, or keyboard navigation. */
  onSlideChange?: (index: number) => void;
  className?: string;
  slideClassName?: string;
};

/**
 * Scrubbable carousel worm dots implementing https://microinteractions.dev/worm-dots/
 * (80ms hover ring, 180ms snap, 280–360ms ease-out-quint tap, 60ms exponential scrub catch-up).
 */
export function WormDots({
  slides,
  "aria-label": ariaLabel,
  onSlideChange,
  className,
  slideClassName,
}: WormDotsProps) {
  const rootRef = React.useRef<HTMLElement>(null);
  const onChangeRef = React.useRef(onSlideChange);
  onChangeRef.current = onSlideChange;

  React.useEffect(() => {
    void import("./worm-dots-element");
    const element = rootRef.current;

    if (!element) return;

    const handleSlideChange = (event: Event) => {
      if (!isSlideChangeEvent(event)) return;
      onChangeRef.current?.(event.detail.index);
    };

    element.addEventListener("slidechange", handleSlideChange);

    return () => element.removeEventListener("slidechange", handleSlideChange);
  }, []);

  const total = slides.length;

  if (total === 0) return null;

  if (total === 1) {
    return (
      <div className={cn("@container grid w-full", className)}>
        <div className="flex justify-center [--wd-peek:clamp(16px,8cqi,36px)] [--wd-slide:min(100cqi-2*var(--wd-peek),320px)]">
          <div
            dir="auto"
            className={cn(
              "w-(--wd-slide) rounded-xl border border-border-color bg-card-bg-solid text-text-primary",
              slideClassName,
            )}
          >
            {slides[0]}
          </div>
        </div>
      </div>
    );
  }

  return (
    <worm-dots
      key={total}
      ref={rootRef}
      dir="ltr"
      className={cn(
        "group/wd @container grid w-full gap-1.5 [--wd-dot:6px] [--wd-gap:24px] [--wd-hit:40px] [--wd-pill:12px] [--wd-reach:12px] [--wd-ring:16px] pointer-coarse:[--wd-hit:44px]",
        className,
      )}
      role="region"
      aria-roledescription="carousel"
      aria-label={ariaLabel}
    >
      <div
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-[calc((100cqi-var(--wd-slide))/2)] mask-[linear-gradient(to_right,transparent,#000_var(--wd-peek),#000_calc(100%-var(--wd-peek)),transparent)] [--wd-peek:clamp(16px,8cqi,36px)] [--wd-slide:min(100cqi-2*var(--wd-peek),340px)] [&::-webkit-scrollbar]:hidden [scrollbar-width:none]"
        tabIndex={-1}
        data-track
      >
        {slides.map((slide, index) => (
          // biome-ignore lint/a11y/useSemanticElements: WAI-ARIA carousel slide pattern requires role="group" with aria-roledescription="slide"
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: slides are positional carousel slots counted by length
            key={index}
            className={cn(
              "w-(--wd-slide) flex-none snap-center snap-always rounded-xl border border-border-color bg-card-bg-solid text-text-primary",
              slideClassName,
            )}
            dir="auto"
            role="group"
            aria-roledescription="slide"
            aria-label={`اسلاید ${index + 1} از ${total}`}
            data-slide
          >
            {slide}
          </div>
        ))}
      </div>

      <div className="grid w-(--wd-slide) grid-cols-[1fr_auto_1fr] items-center justify-self-center [--wd-peek:clamp(16px,8cqi,36px)] [--wd-slide:min(100cqi-2*var(--wd-peek),340px)]">
        {/* biome-ignore lint/a11y/useSemanticElements: WAI-ARIA carousel indicator strip is a navigation button group, not a form fieldset */}
        <div
          className="group/strip relative isolate col-start-2 flex cursor-pointer touch-pan-y px-(--wd-reach) select-none forced-color-adjust-none [-webkit-tap-highlight-color:transparent] group-data-scrubbing/wd:cursor-grabbing"
          role="group"
          aria-label="انتخاب اسلاید"
          data-strip
        >
          <span
            className="pointer-events-none absolute top-[calc(50%-var(--wd-ring)/2)] left-(--wd-reach) size-(--wd-ring) rounded-full bg-accent3/15 opacity-0 transition-[transform,width,opacity] duration-80 ease-[cubic-bezier(0.23,1,0.32,1)] data-visible:opacity-100 forced-colors:bg-transparent forced-colors:shadow-[inset_0_0_0_1px_CanvasText] motion-reduce:transition-opacity"
            aria-hidden="true"
            data-ring
          />
          <span
            className="pointer-events-none absolute top-[calc(50%-var(--wd-dot)/2)] left-(--wd-reach) z-1 h-(--wd-dot) w-(--wd-pill) transform-[translateX(calc(var(--wd-gap)/2-var(--wd-pill)/2))] rounded-full bg-accent3 group-has-focus-visible/strip:outline-2 group-has-focus-visible/strip:outline-offset-2 group-has-focus-visible/strip:outline-accent3 forced-colors:bg-[CanvasText] forced-colors:group-has-focus-visible/strip:outline-[Highlight]"
            aria-hidden="true"
            data-worm
          />
          {slides.map((_, index) => (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: dots are positional indicators matching slide count
              key={index}
              className="relative h-(--wd-hit) w-(--wd-gap) cursor-[inherit] before:absolute before:top-[calc(50%-var(--wd-dot)/2)] before:left-[calc(50%-var(--wd-dot)/2)] before:size-(--wd-dot) before:rounded-full before:bg-text-muted/55 before:transition-[background-color] before:duration-150 before:ease-[ease-out] before:content-[''] focus-visible:outline-none data-pressed:before:bg-text-primary forced-colors:before:bg-[GrayText] forced-colors:data-pressed:before:bg-[CanvasText]"
              type="button"
              aria-label={`اسلاید ${index + 1} از ${total}`}
              aria-current={index === 0 ? "true" : undefined}
              tabIndex={index === 0 ? undefined : -1}
              data-dot
            />
          ))}
        </div>
        <p
          className="justify-self-end font-mono text-[11px] whitespace-nowrap text-text-muted tabular-nums"
          aria-hidden="true"
          data-counter
        >
          {`1 / ${total}`}
        </p>
      </div>
      <p className="sr-only" aria-live="polite" data-status />
    </worm-dots>
  );
}
