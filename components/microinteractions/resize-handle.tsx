"use client";
// Source: https://microinteractions.dev/resize-handle/

import * as React from "react";
import { cn } from "@/lib/utils";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "resizable-sidebar": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement>;
    }
  }
}

export type ResizableSidebarProps = {
  sidebar: React.ReactNode;
  children: React.ReactNode;
  /** Starting sidebar width in px. The element keeps the main area at least `mainMinWidth` wide. */
  defaultWidth?: number;
  mainMinWidth?: number;
  /** When false, collapses the sidebar column and hides the drag handle while keeping `children` mounted. */
  sidebarOpen?: boolean;
  handleLabel?: string;
  dir?: "ltr" | "rtl";
  className?: string;
  sidebarClassName?: string;
  mainClassName?: string;
};

/**
 * Resizable split sidebar with pointer-tracking grip and collapse give implementing
 * https://microinteractions.dev/resize-handle/ (100–240ms custom ease-out, window splitter ARIA).
 */
export function ResizableSidebar({
  sidebar,
  children,
  defaultWidth = 288,
  mainMinWidth = 280,
  sidebarOpen = true,
  handleLabel = "تغییر عرض پنل کناری",
  dir = "ltr",
  className,
  sidebarClassName,
  mainClassName,
}: ResizableSidebarProps) {
  React.useEffect(() => {
    void import("./resize-handle-element");
  }, []);

  // SAFETY: The custom properties are consumed by the resizable-sidebar CSS and both values are pixel lengths.
  const sidebarStyle = {
    "--rsb-width": `${defaultWidth}px`,
    "--rsb-main-min": `${mainMinWidth}px`,
  } as React.CSSProperties;

  return (
    <resizable-sidebar
      dir={dir}
      className={cn(
        "group/rsb relative grid size-full min-h-0 grid-cols-[min(var(--rsb-width),100%-var(--rsb-main-min))_minmax(0,1fr)] overflow-hidden [--rsb-ease:cubic-bezier(0.23,1,0.32,1)] [--rsb-hit:12px] [--rsb-reveal:1] pointer-coarse:[--rsb-hit:24px] motion-safe:[--rsb-reveal:0.5]",
        !sidebarOpen && "!grid-cols-[0px_minmax(0,1fr)] [&>[data-handle]]:hidden",
        className,
      )}
      style={sidebarStyle}
    >
      <div className={cn("min-w-0 overflow-hidden", sidebarClassName)} data-side>
        {sidebar}
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: interactive window splitter contains the pointer-tracking grip element; HTML <hr> is a void element */}
      <div
        className="group/handle absolute inset-y-0 inset-s-[calc(var(--rsb-hit)/-2)] z-35 w-(--rsb-hit) translate-x-[max(var(--rsb-width),var(--rsb-hit)/2)] rtl:-translate-x-[max(var(--rsb-width),var(--rsb-hit)/2)] cursor-col-resize touch-pan-y outline-none select-none [-webkit-tap-highlight-color:transparent] group-not-[&:defined]/rsb:hidden before:pointer-events-none before:absolute before:inset-y-0 before:left-[calc(50%-1px)] before:w-px before:bg-border-color before:content-[''] group-data-collapsed/rsb:before:opacity-0 focus-visible:before:bg-accent3 forced-colors:before:bg-[CanvasText] forced-colors:focus-visible:before:bg-[Highlight]"
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-valuenow={defaultWidth}
        aria-label={handleLabel}
        data-handle
        data-state="idle"
      >
        <span
          className="pointer-events-none absolute top-0 left-1/2 h-8 w-1 -translate-x-[calc(50%+0.5px)] translate-y-(--rsb-grip-y) scale-y-(--rsb-reveal) rounded-full bg-text-muted opacity-0 transition-[opacity,scale,background-color,width] duration-[100ms,100ms,120ms,100ms] ease-[ease-out,var(--rsb-ease),ease-out,var(--rsb-ease)] group-focus-visible/handle:scale-y-100 group-focus-visible/handle:bg-accent3 group-focus-visible/handle:opacity-100 group-focus-visible/handle:duration-[120ms,120ms,120ms,100ms] group-focus-visible/handle:group-data-[state=idle]/handle:duration-0 group-data-[state=drag]/handle:w-1.5 group-data-[state=drag]/handle:scale-y-100 group-data-[state=drag]/handle:bg-accent3 group-data-[state=drag]/handle:opacity-100 group-data-[state=drag]/handle:duration-[120ms,120ms,120ms,100ms] group-data-[state=hover]/handle:scale-y-100 group-data-[state=hover]/handle:opacity-100 group-data-[state=hover]/handle:delay-[60ms,60ms,0s,0s] group-data-[state=hover]/handle:duration-[120ms,120ms,120ms,100ms] forced-colors:bg-[CanvasText] forced-colors:group-focus-visible/handle:bg-[Highlight] motion-reduce:transition-[opacity,scale,background-color] [@media(hover:none)]:scale-y-100 [@media(hover:none)]:opacity-100"
          data-grip
        />
      </div>
      <div
        className={cn(
          "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
          mainClassName,
        )}
      >
        {children}
      </div>
    </resizable-sidebar>
  );
}
