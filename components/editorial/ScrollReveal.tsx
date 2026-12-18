"use client";

import * as React from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { cn } from "@/lib/utils";

interface ScrollRevealProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Position in a staggered list; multiplies the cascade delay (80ms steps). */
  index?: number;
}

/**
 * Quiet, present-but-invisible scroll entry: a 12px rise + fade over 600ms on
 * a soft cubic-bezier, revealed via IntersectionObserver (never scroll events).
 * Staggered lists pass `index` to cascade children.
 */
export function ScrollReveal({
  index = 0,
  className,
  style,
  children,
  ...rest
}: ScrollRevealProps) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const reduceMotion = useDashboardReducedMotion();
  const [visible, setVisible] = React.useState(false);
  const isVisible = visible || reduceMotion;

  React.useEffect(() => {
    if (reduceMotion) {
      setVisible(true);

      return;
    }

    const el = ref.current;

    if (!el) return;

    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);

      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" },
    );

    observer.observe(el);

    return () => observer.disconnect();
  }, [reduceMotion]);

  return (
    <div
      ref={ref}
      data-reveal={isVisible ? "visible" : "hidden"}
      className={cn("ed-reveal", isVisible && "is-visible", className)}
      style={
        // SAFETY: React.CSSProperties omits CSS custom properties; the .ed-reveal styles consume --index.
        { ...style, "--index": index } as React.CSSProperties
      }
      {...rest}
    >
      {children}
    </div>
  );
}
