"use client";

import type { IconProps } from "@animate-ui/react/icons";
import React from "react";
import { LUCIDE_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-lucide-icons";
import { PHOSPHOR_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-phosphor-icons";
import { TABLER_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-tabler-icons";
import { InkbrushIcon } from "@/components/ui/inkbrush-icon";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import type { DashboardIconStyle } from "@/lib/dashboardIconStyles";

export interface HugeIconProps
  extends Omit<IconProps<never>, "size" | "animate" | "animateOnHover" | "ref"> {
  size?: number | string;
  strokeWidth?: number;
  color?: string;
  className?: string;
  animateOnHover?: boolean;
  animate?: IconProps<never>["animate"];
  ref?: React.Ref<SVGSVGElement>;
  iconStyleOverride?: DashboardIconStyle;
}

export type HugeIconComponent = React.NamedExoticComponent<HugeIconProps>;

let cachedHoverMql: MediaQueryList | null = null;
let cachedReducedMotionMql: MediaQueryList | null = null;

function shouldEnableParentHoverListeners(): boolean {
  if (typeof window === "undefined") return false;

  cachedHoverMql ??= window.matchMedia("(hover: none)");
  cachedReducedMotionMql ??= window.matchMedia("(prefers-reduced-motion: reduce)");

  const dashboardMotion = document.documentElement.dataset.dashboardMotion;
  const motionDisabled =
    dashboardMotion !== undefined ? dashboardMotion === "reduced" : cachedReducedMotionMql.matches;

  return !cachedHoverMql.matches && !motionDisabled;
}

const HOVER_TARGET_SELECTOR =
  'button, a, [role="button"], [data-slot="breadcrumb-page"], [data-slot="breadcrumb-link"], [data-animate-icon-parent]';

const svgHoverListeners = new WeakMap<SVGSVGElement, (hovered: boolean) => void>();
let activeHoverTarget: HTMLElement | null = null;
let delegatedHoverInitialized = false;

function setTargetIconsHovered(target: HTMLElement | null, hovered: boolean) {
  if (!target) return;

  const svgs = target.querySelectorAll<SVGSVGElement>("[data-hugeicon-hover]");

  for (let i = 0; i < svgs.length; i++) {
    svgHoverListeners.get(svgs[i])?.(hovered);
  }
}

function ensureDelegatedHoverListeners() {
  if (delegatedHoverInitialized || typeof document === "undefined") return;

  delegatedHoverInitialized = true;

  const motionPreferenceObserver = new MutationObserver(() => {
    if (shouldEnableParentHoverListeners()) return;

    setTargetIconsHovered(activeHoverTarget, false);
    activeHoverTarget = null;
  });
  motionPreferenceObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-dashboard-motion"],
  });

  cachedReducedMotionMql ??= window.matchMedia("(prefers-reduced-motion: reduce)");
  cachedReducedMotionMql.addEventListener("change", () => {
    if (shouldEnableParentHoverListeners()) return;

    setTargetIconsHovered(activeHoverTarget, false);
    activeHoverTarget = null;
  });

  document.addEventListener(
    "pointerover",
    (e: PointerEvent) => {
      if (e.pointerType === "touch" || !shouldEnableParentHoverListeners()) return;

      const el = e.target instanceof Element ? e.target : null;
      const nextTarget = el?.closest<HTMLElement>(HOVER_TARGET_SELECTOR) ?? null;

      if (nextTarget === activeHoverTarget) return;

      setTargetIconsHovered(activeHoverTarget, false);
      activeHoverTarget = nextTarget;
      setTargetIconsHovered(activeHoverTarget, true);
    },
    { passive: true },
  );

  document.addEventListener(
    "pointerout",
    (e: PointerEvent) => {
      if (!activeHoverTarget) return;

      const related = e.relatedTarget instanceof Element ? e.relatedTarget : null;

      if (related && activeHoverTarget.contains(related)) return;

      setTargetIconsHovered(activeHoverTarget, false);
      activeHoverTarget = null;
    },
    { passive: true },
  );
}

/**
 * Creates an animated Hugeicons component backed by Animate UI and Motion.
 * Automatically animates when hovering either the icon or its parent container
 * via a single shared passive delegated pointer listener (zero per-icon mount DOM queries).
 */
export function createHugeIcon(
  IconComponent: React.ComponentType<IconProps<never>>,
  displayName?: string,
): HugeIconComponent {
  const BaseComponent = ({
    size = 24,
    strokeWidth = 2,
    className = "",
    animateOnHover = true,
    animate,
    ref: forwardedRef,
    iconStyleOverride,
    ...props
  }: HugeIconProps) => {
    const dashboardIconStyle = usePreferencesStore((state) => state.dashboardIconStyle);
    const selectedIconStyle = iconStyleOverride ?? dashboardIconStyle;
    const styleClassName =
      selectedIconStyle === "inkbrush" ? `${className} dashboard-icon-inkbrush` : className;
    const localRef = React.useRef<SVGSVGElement | null>(null);
    const [isParentHovered, setIsParentHovered] = React.useState(false);

    const setRefs = React.useCallback(
      (node: SVGSVGElement | null) => {
        if (localRef.current && localRef.current !== node) {
          svgHoverListeners.delete(localRef.current);
        }

        localRef.current = node;

        if (node && animateOnHover) {
          ensureDelegatedHoverListeners();
          svgHoverListeners.set(node, setIsParentHovered);
        }

        if (forwardedRef instanceof Function) {
          forwardedRef(node);
        } else if (forwardedRef && "current" in forwardedRef) {
          forwardedRef.current = node;
        }
      },
      [forwardedRef, animateOnHover],
    );

    if (!IconComponent) return null;

    const PhosphorIcon = displayName ? PHOSPHOR_ICONS_BY_HUGEICON_NAME[displayName] : undefined;

    if (selectedIconStyle === "phosphor" && PhosphorIcon) {
      const phosphorProps = {
        ...props,
        ref: forwardedRef,
        size: Number(size) || 24,
        weight: "regular",
        className: styleClassName,
      } as React.ComponentPropsWithRef<typeof PhosphorIcon>;

      return <PhosphorIcon {...phosphorProps} />;
    }

    if (selectedIconStyle === "inkbrush" && displayName) {
      return (
        <InkbrushIcon
          {...(props as React.HTMLAttributes<HTMLSpanElement>)}
          ref={forwardedRef as React.Ref<HTMLSpanElement>}
          name={displayName}
          size={Number(size) || 24}
          color={typeof props.color === "string" ? props.color : undefined}
          className={styleClassName}
        />
      );
    }

    const LucideIcon = displayName ? LUCIDE_ICONS_BY_HUGEICON_NAME[displayName] : undefined;

    if (selectedIconStyle === "tabler") {
      const TablerIcon = displayName ? TABLER_ICONS_BY_HUGEICON_NAME[displayName] : undefined;

      if (TablerIcon) {
        const tablerProps = {
          ...props,
          ref: forwardedRef,
          size: Number(size) || 24,
          stroke: strokeWidth,
          className: styleClassName,
        };

        return <TablerIcon {...(tablerProps as React.ComponentProps<typeof TablerIcon>)} />;
      }
    }

    if (selectedIconStyle === "lucide" && LucideIcon) {
      const lucideProps = {
        ...props,
        ref: forwardedRef,
        size: Number(size) || 24,
        strokeWidth,
        className: styleClassName,
      };

      return <LucideIcon {...(lucideProps as React.ComponentProps<typeof LucideIcon>)} />;
    }

    // SAFETY: Animate UI icon wrappers forward ref and data-hugeicon-hover to the underlying motion SVG element
    const resolvedProps = {
      ...props,
      "data-hugeicon-hover": animateOnHover ? "" : undefined,
      ref: setRefs,
      size: Number(size) || 24,
      strokeWidth,
      className: styleClassName,
      animateOnHover,
      animate: animate ?? (animateOnHover ? isParentHovered : undefined),
    } as IconProps<never>;

    return <IconComponent {...resolvedProps} />;
  };

  if (displayName) {
    BaseComponent.displayName = displayName;
  }

  return React.memo(BaseComponent);
}
