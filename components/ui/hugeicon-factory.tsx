"use client";

import type { IconProps } from "@animate-ui/react/icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import React from "react";
import { getD2DashboardIcon } from "@/components/ui/dashboard-d2-icons";
import {
  FONTAWESOME_ICONS_BY_HUGEICON_NAME,
  FONTAWESOME_REGULAR_ICONS_BY_HUGEICON_NAME,
} from "@/components/ui/dashboard-fontawesome-icons";
import { LUCIDE_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-lucide-icons";
import { PHOSPHOR_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-phosphor-icons";
import { PIXELARTICONS_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-pixelarticons-icons";
import { TABLER_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-tabler-icons";
import { FontAwesomeGlyph } from "@/components/ui/fontawesome-glyph";
import { useActiveIconState } from "@/components/ui/icon-active-state";
import { isKoboyoIconCollection, KoboyoIcon } from "@/components/ui/inkbrush-icon";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { isD2IconPackId } from "@/lib/d2IconPacks";
import {
  type DashboardIconStyle,
  resolveFontAwesomeIconStyle,
  resolvePhosphorIconWeight,
} from "@/lib/dashboardIconStyles";

export interface HugeIconProps
  extends Omit<IconProps<never>, "size" | "animate" | "animateOnHover" | "ref"> {
  size?: number | string;
  strokeWidth?: number | string;
  color?: string;
  className?: string;
  animateOnHover?: boolean;
  animate?: IconProps<never>["animate"];
  ref?: React.Ref<SVGSVGElement>;
  iconStyleOverride?: DashboardIconStyle;
  /** Forces the filled selected-state glyph on or off instead of reading it from the DOM. */
  active?: boolean;
}

export type HugeIconComponent = React.NamedExoticComponent<HugeIconProps>;

let hugeiconsGlyphsPromise: Promise<
  typeof import("@/features/iot/utils/hugeiconsSegmentIcons")
> | null = null;

function loadHugeiconsGlyphs() {
  hugeiconsGlyphsPromise ??= import("@/features/iot/utils/hugeiconsSegmentIcons").catch(
    (cause: unknown) => {
      hugeiconsGlyphsPromise = null;

      if (cause instanceof Error) throw cause;
      throw new Error("بارگذاری آیکون‌های Hugeicons ناموفق بود.");
    },
  );

  return hugeiconsGlyphsPromise;
}

let cachedHoverMql: MediaQueryList | null = null;
let cachedReducedMotionMql: MediaQueryList | null = null;

function shouldEnableParentHoverListeners(): boolean {
  if (typeof window === "undefined") return false;

  cachedHoverMql ??= window.matchMedia("(hover: none)");
  cachedReducedMotionMql ??= window.matchMedia("(prefers-reduced-motion: reduce)");

  const dashboardMotion = document.documentElement.dataset["dashboardMotion"];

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
    const svg = svgs[i];
    if (svg) svgHoverListeners.get(svg)?.(hovered);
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
  resolveHugeiconsGlyph = false,
): HugeIconComponent {
  const BaseComponent = ({
    size = 24,
    strokeWidth = 2,
    className = "",
    animateOnHover = true,
    animate,
    ref: forwardedRef,
    iconStyleOverride,
    active: activeOverride,
    ...props
  }: HugeIconProps) => {
    const dashboardIconStyle = usePreferencesStore((state) => state.dashboardIconStyle);
    const dashboardIconVariant = usePreferencesStore((state) => state.dashboardIconVariant);
    const selectedIconStyle = iconStyleOverride ?? dashboardIconStyle;
    const [isActiveControl, registerActiveIcon] = useActiveIconState();

    const styleClassName =
      selectedIconStyle === "inkbrush" ? `${className} dashboard-icon-inkbrush` : className;

    const localRef = React.useRef<SVGSVGElement | null>(null);

    const [isParentHovered, setIsParentHovered] = React.useState(false);

    const [registeredHugeiconsGlyph, setRegisteredHugeiconsGlyph] =
      React.useState<IconSvgElement | null>(null);

    React.useEffect(() => {
      if (!resolveHugeiconsGlyph || selectedIconStyle !== "hugeicons" || !displayName) {
        setRegisteredHugeiconsGlyph(null);

        return;
      }

      let cancelled = false;
      void loadHugeiconsGlyphs()
        .then(({ HUGEICONS_SEGMENT_ICONS }) => {
          if (!cancelled) {
            setRegisteredHugeiconsGlyph(HUGEICONS_SEGMENT_ICONS[displayName] ?? null);
          }
        })
        .catch(() => {
          if (!cancelled) setRegisteredHugeiconsGlyph(null);
        });

      return () => {
        cancelled = true;
      };
    }, [selectedIconStyle]);

    const setRefs = React.useCallback(
      (node: SVGSVGElement | null) => {
        if (localRef.current && localRef.current !== node) {
          svgHoverListeners.delete(localRef.current);
        }

        localRef.current = node;
        registerActiveIcon(node);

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
      [forwardedRef, animateOnHover, registerActiveIcon],
    );

    if (!IconComponent) return null;

    // SAFETY: HugeIconProps mirrors the supported visual and accessibility props of HugeiconsIcon.
    const normalizedHugeiconsProps = props as unknown as React.ComponentProps<typeof HugeiconsIcon>;

    // SAFETY: The custom SVG icon wrappers render spans and accept the forwarded DOM attributes.
    const { color: _spanColor, ...spanProps } =
      props as unknown as React.HTMLAttributes<HTMLSpanElement>;

    // SAFETY: The wrapper refs target the span elements rendered by the custom icon components.
    const spanRef = forwardedRef as React.Ref<HTMLSpanElement>;

    const FontAwesomeIcon = displayName
      ? FONTAWESOME_ICONS_BY_HUGEICON_NAME[displayName]
      : undefined;

    if (FontAwesomeIcon && selectedIconStyle === "fontawesome") {
      const FontAwesomeRegularIcon = displayName
        ? FONTAWESOME_REGULAR_ICONS_BY_HUGEICON_NAME[displayName]
        : undefined;
      const fontAwesomeStyle = resolveFontAwesomeIconStyle(
        dashboardIconVariant,
        activeOverride ?? isActiveControl,
        FontAwesomeRegularIcon !== undefined,
      );
      const glyph =
        fontAwesomeStyle === "regular" && FontAwesomeRegularIcon
          ? FontAwesomeRegularIcon
          : FontAwesomeIcon;

      // SAFETY: The glyph renders the forwarded SVG props supported by the icon surface.
      const normalizedFontAwesomeProps = props as unknown as React.ComponentProps<
        typeof FontAwesomeGlyph
      >;

      return (
        <FontAwesomeGlyph
          {...normalizedFontAwesomeProps}
          ref={setRefs}
          definition={glyph}
          size={Number(size) || 24}
          className={styleClassName}
        />
      );
    }

    const PhosphorIcon = displayName ? PHOSPHOR_ICONS_BY_HUGEICON_NAME[displayName] : undefined;

    if (PhosphorIcon && selectedIconStyle === "phosphor") {
      // SAFETY: Props originate from HugeIconProps and are narrowed to the selected Phosphor component's contract.
      const phosphorProps = {
        ...props,
        ref: setRefs,
        size: Number(size) || 24,
        weight: resolvePhosphorIconWeight(dashboardIconVariant, activeOverride ?? isActiveControl),
        className: styleClassName,
      } as unknown as React.ComponentPropsWithRef<typeof PhosphorIcon>;

      return <PhosphorIcon {...phosphorProps} />;
    }

    if (displayName && isD2IconPackId(selectedIconStyle)) {
      const D2Icon = getD2DashboardIcon(selectedIconStyle, displayName);

      if (D2Icon) {
        // SAFETY: Props originate from HugeIconProps and are narrowed to the selected D2 icon's contract.
        const d2Props = {
          ...props,
          ref: setRefs,
          size: Number(size) || 24,
          className: styleClassName,
        } as unknown as React.ComponentPropsWithRef<typeof D2Icon>;

        return <D2Icon {...d2Props} />;
      }
    }

    if (resolveHugeiconsGlyph && selectedIconStyle === "hugeicons" && registeredHugeiconsGlyph) {
      return (
        <HugeiconsIcon
          {...normalizedHugeiconsProps}
          ref={setRefs}
          icon={registeredHugeiconsGlyph}
          size={Number(size) || 24}
          strokeWidth={Number(strokeWidth) || 2}
          className={styleClassName}
        />
      );
    }

    if (displayName && isKoboyoIconCollection(selectedIconStyle)) {
      return (
        <KoboyoIcon
          {...spanProps}
          ref={spanRef}
          collection={selectedIconStyle}
          name={displayName}
          size={Number(size) || 24}
          {...(props.color !== undefined ? { color: props.color } : {})}
          className={selectedIconStyle === "inkbrush" ? styleClassName : className}
        />
      );
    }

    const LucideIcon = displayName ? LUCIDE_ICONS_BY_HUGEICON_NAME[displayName] : undefined;

    const PixelartIcon = displayName
      ? PIXELARTICONS_ICONS_BY_HUGEICON_NAME[displayName]
      : undefined;

    if (selectedIconStyle === "pixelarticons" && PixelartIcon) {
      const pixelartProps = {
        ...props,
        ref: setRefs,
        width: Number(size) || 24,
        height: Number(size) || 24,
        className: styleClassName,
      };

      // SAFETY: pixelarticons renders an SVG element that accepts the forwarded DOM props.
      const normalizedPixelartProps = pixelartProps as unknown as React.ComponentProps<
        typeof PixelartIcon
      >;

      return <PixelartIcon {...normalizedPixelartProps} />;
    }

    if (selectedIconStyle === "tabler") {
      const TablerIcon = displayName ? TABLER_ICONS_BY_HUGEICON_NAME[displayName] : undefined;

      if (TablerIcon) {
        const tablerProps = {
          ...props,
          ref: setRefs,
          size: Number(size) || 24,
          stroke: strokeWidth,
          className: styleClassName,
        };

        // SAFETY: tablerProps adds only the ref, size, stroke, and class name expected by Tabler's icon contract.
        const normalizedTablerProps = tablerProps as unknown as React.ComponentProps<
          typeof TablerIcon
        >;

        return <TablerIcon {...normalizedTablerProps} />;
      }
    }

    if (selectedIconStyle === "lucide" && LucideIcon) {
      const lucideProps = {
        ...props,
        ref: setRefs,
        size: Number(size) || 24,
        strokeWidth,
        className: styleClassName,
      };

      // SAFETY: lucideProps adds only the ref, size, stroke width, and class name expected by the Lucide icon contract.
      const normalizedLucideProps = lucideProps as unknown as React.ComponentProps<
        typeof LucideIcon
      >;

      return <LucideIcon {...normalizedLucideProps} />;
    }

    const resolvedAnimate = animate ?? (animateOnHover ? isParentHovered : undefined);
    // SAFETY: Animate UI icon wrappers forward ref and data-hugeicon-hover without leaking React-unknown DOM props
    const resolvedProps = {
      ...props,
      "data-hugeicon-hover": animateOnHover ? "" : undefined,
      ref: setRefs,
      size: Number(size) || 24,
      strokeWidth,
      className: styleClassName,
      ...(resolvedAnimate && typeof resolvedAnimate !== "boolean"
        ? { animate: resolvedAnimate }
        : {}),
    } as IconProps<never>;

    return <IconComponent {...resolvedProps} />;
  };

  if (displayName) {
    BaseComponent.displayName = displayName;
  }

  return React.memo(BaseComponent);
}
