"use client"

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react"
import { useEffectEvent } from "@/lib/hooks/use-effect-event"
import { createPortal } from "react-dom"

import { cn } from "@/lib/utils"
import { foldValue } from "./math"

import { useGauge } from "./context"
import { useGaugeControlElement } from "./control"

/**
 * What the tooltip is pinned to. `pointer` follows the cursor round the
 * gauge, `value` sits on the scale at the value, and the rest are fixed
 * points of the gauge: its centre, or the middle of an edge or a corner of
 * the box its scale fills.
 */
export type GaugeTooltipPosition =
  | "pointer"
  | "value"
  | "center"
  | "top"
  | "right"
  | "bottom"
  | "left"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right"

/**
 * Which way the bubble stands off its point. `auto` picks for the position:
 * outward from the scale at the value, so the bubble swings round a dial with it,
 * above the pointer, centred on the centre, and away from the dial at an
 * edge or corner.
 */
export type GaugeTooltipSide =
  "auto" | "center" | "top" | "right" | "bottom" | "left"

export type GaugeTooltipProps = {
  position?: GaugeTooltipPosition
  side?: GaugeTooltipSide
  /**
   * Domain value a `value` tooltip points at and shows. Defaults to the
   * current value, or for a range the middle of it, showing both ends; a
   * fixed one marks a target or a cutoff.
   */
  at?: number
  /**
   * How far out from the scale's reference line the point sits, in SVG
   * units: the spot on the scale for `value`, and the box round the scale
   * for the edges and corners.
   */
  offset?: number
  /** Room between the point and the bubble, in CSS pixels. */
  gap?: number
  /**
   * Keep the bubble on screen: flip it to the far side of its point when
   * that side has more room, then slide it sideways in from the left or
   * right edge while it still overlaps its point. On by default.
   */
  avoidCollisions?: boolean
  /** Room kept clear between the bubble and the viewport edge, in CSS pixels. */
  collisionPadding?: number
  /**
   * Hold the tooltip open, or shut, instead of showing it on hover, while
   * a press that started on the gauge is held, and on keyboard focus.
   */
  open?: boolean
  /** Small line above the value. Leave out for the value on its own. */
  label?: ReactNode
  /** Printed after the value, a size down. */
  unit?: ReactNode
  decimals?: number
  /** Formats each number shown; a range formats its two ends apart. */
  format?: (value: number) => string
  /** Placed between the two ends of a range. */
  separator?: string
  /** Classes for the bubble, merged over its defaults. */
  className?: string
  style?: CSSProperties
  /**
   * Replaces the default label, value and unit with any HTML, or a function
   * of the value being shown for content that has to follow it. On a range
   * the function gets its start as well.
   */
  children?: ReactNode | ((value: number, from?: number) => ReactNode)
}

type Point = { x: number; y: number }
type Size = { width: number; height: number }

const AXES = ["x", "y"] as const

const computeCorner = (
  px: number,
  py: number,
  dx: number,
  dy: number,
  width: number,
  height: number,
  gap: number
): Point => {
  const m = Math.max(Math.abs(dx), Math.abs(dy)) || 1
  const ux = dx / m
  const uy = dy / m
  const len = Math.hypot(ux, uy) || 1
  return {
    x: px + (ux / len) * gap + ((ux - 1) * 0.5) * width,
    y: py + (uy / len) * gap + ((uy - 1) * 0.5) * height,
  }
}

const sides: Record<Exclude<GaugeTooltipSide, "auto">, Point> = {
  center: { x: 0, y: 0 },
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
}

const boxPoints: Record<string, Point> = {
  top: { x: 0.5, y: 0 },
  right: { x: 1, y: 0.5 },
  bottom: { x: 0.5, y: 1 },
  left: { x: 0, y: 0.5 },
  "top-left": { x: 0, y: 0 },
  "top-right": { x: 1, y: 0 },
  "bottom-left": { x: 0, y: 1 },
  "bottom-right": { x: 1, y: 1 },
}

const FOCUSABLE =
  '[tabindex]:not([tabindex="-1"]), a[href], button, input, select, textarea'

const subscribe = () => () => {}
const getClientTrue = () => true
const getServerFalse = () => false
const useIsClient = () =>
  useSyncExternalStore(subscribe, getClientTrue, getServerFalse)

/**
 * An HTML tooltip for the gauge, shown while the pointer is over it. It reads
 * the value with an optional label and unit by default, or renders whatever
 * its children are, and can be pinned to the value on the arc, follow the
 * pointer, or hold a fixed spot on the dial.
 *
 * The bubble is portalled to the body and placed through the SVG's screen
 * transform, so it is never clipped by the gauge and keeps its own CSS size
 * however the gauge, or an inset it sits in, is scaled.
 */
export const GaugeTooltip = ({
  position = "value",
  side = "auto",
  at,
  offset = 24,
  gap = 8,
  avoidCollisions = true,
  collisionPadding = 8,
  open,
  label,
  unit,
  decimals = 0,
  format,
  separator = "–",
  className,
  style,
  children,
}: GaugeTooltipProps) => {
  const gauge = useGauge()
  const control = useGaugeControlElement()
  const isClient = useIsClient()
  const anchor = useRef<SVGGElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const pointer = useRef<Point>({ x: 0, y: 0 })
  const hasPointer = useRef(false)
  const placeRafRef = useRef<number | null>(null)
  const [hovered, setHovered] = useState(false)
  const [pressed, setPressed] = useState(false)
  const [focused, setFocused] = useState(false)
  const shown = open ?? (hovered || pressed || focused)

  const value = at ?? gauge.value
  const spread = at === undefined && gauge.range
  const middle = !spread
    ? value
    : gauge.wrap
      ? foldValue(
          gauge.from +
            foldValue(gauge.value - gauge.from, 0, gauge.max - gauge.min) * 0.5,
          gauge.min,
          gauge.max
        )
      : (gauge.from + gauge.value) * 0.5
  const along = gauge.positionOf(middle)

  const pinned = (): Point | null => {
    if (position === "pointer") {
      return hasPointer.current ? pointer.current : null
    }

    const ctm = anchor.current?.getScreenCTM()
    if (!ctm) return null

    let px = 0
    let py = 0

    if (position === "value") {
      const pt = gauge.scale.point(along, offset)
      px = pt.x
      py = pt.y
    } else if (position !== "center") {
      const b = gauge.scale.box(offset)
      const spot = boxPoints[position]!
      px = b.x + b.width * spot.x
      py = b.y + b.height * spot.y
    }

    // Inline affine SVGMatrix multiply avoids allocating a DOMPoint every frame.
    return {
      x: ctm.a * px + ctm.c * py + ctm.e,
      y: ctm.b * px + ctm.d * py + ctm.f,
    }
  }

  const direction = (): Point => {
    if (side !== "auto") return sides[side]
    if (position === "pointer") return sides.top
    if (position === "center") return sides.center

    if (position !== "value") {
      const spot = boxPoints[position]!
      return { x: spot.x * 2 - 1, y: spot.y * 2 - 1 }
    }

    return gauge.scale.normal(along)
  }

  const place = useEffectEvent(() => {
    const el = box.current
    if (!el) return

    const p = pinned()
    if (!p) {
      el.style.visibility = "hidden"
      return
    }

    const size: Size = { width: el.offsetWidth, height: el.offsetHeight }
    const d = direction()
    let dx = d.x
    let dy = d.y
    let pos = computeCorner(p.x, p.y, dx, dy, size.width, size.height, gap)

    if (avoidCollisions) {
      const viewWidth = document.documentElement.clientWidth
      const viewHeight = document.documentElement.clientHeight
      const pad = collisionPadding

      const spill = (cx: number, cy: number, axis: "x" | "y") => {
        const span = axis === "x" ? size.width : size.height
        const coord = axis === "x" ? cx : cy
        const room = (axis === "x" ? viewWidth : viewHeight) - pad
        const out = Math.max(0, pad - coord) + Math.max(0, coord + span - room)
        return out < span ? out : span
      }

      for (let i = 0; i < AXES.length; i += 1) {
        const axis = AXES[i]!
        const axisDir = axis === "x" ? dx : dy
        const before = spill(pos.x, pos.y, axis)
        if (before === 0 || axisDir === 0) continue

        const nextDx = axis === "x" ? -dx : dx
        const nextDy = axis === "y" ? -dy : dy
        const there = computeCorner(
          p.x,
          p.y,
          nextDx,
          nextDy,
          size.width,
          size.height,
          gap
        )

        if (spill(there.x, there.y, axis) < before) {
          dx = nextDx
          dy = nextDy
          pos = there
        }
      }

      if (p.x >= pos.x && p.x <= pos.x + size.width) {
        const inside = Math.max(
          pad,
          Math.min(pos.x, viewWidth - pad - size.width)
        )
        pos.x = Math.max(p.x - size.width, Math.min(inside, p.x))
      }
    }

    el.style.visibility = ""
    el.style.transform = `translate3d(${Math.round(pos.x)}px, ${Math.round(pos.y)}px, 0)`
  })

  const schedulePlace = useEffectEvent(() => {
    if (placeRafRef.current !== null) return

    placeRafRef.current = window.requestAnimationFrame(() => {
      placeRafRef.current = null
      place()
    })
  })

  useEffect(() => {
    return () => {
      if (placeRafRef.current !== null) {
        window.cancelAnimationFrame(placeRafRef.current)
        placeRafRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    const svg = anchor.current?.ownerSVGElement
    if (!svg) return

    const track = (e: PointerEvent) => {
      pointer.current.x = e.clientX
      pointer.current.y = e.clientY
      hasPointer.current = true
    }

    const enter = (e: PointerEvent) => {
      track(e)
      setHovered(true)
    }

    const move = (e: PointerEvent) => {
      track(e)
      if (position === "pointer") {
        schedulePlace()
      }
    }

    const leave = () => setHovered(false)

    const down = (e: PointerEvent) => {
      track(e)
      setPressed(true)
    }

    svg.addEventListener("pointerenter", enter, { passive: true })
    svg.addEventListener("pointermove", move, { passive: true })
    svg.addEventListener("pointerleave", leave, { passive: true })
    svg.addEventListener("pointerdown", down, { passive: true })

    return () => {
      svg.removeEventListener("pointerenter", enter)
      svg.removeEventListener("pointermove", move)
      svg.removeEventListener("pointerleave", leave)
      svg.removeEventListener("pointerdown", down)
    }
  }, [position])

  useEffect(() => {
    const owner =
      control?.current ?? anchor.current?.ownerSVGElement?.closest(FOCUSABLE)
    if (!owner) return

    const within = () => owner.contains(document.activeElement)

    const check = () =>
      setFocused(
        within() &&
          Boolean(
            document.activeElement?.matches(
              ":focus-visible:not([data-pointer])"
            )
          )
      )

    const key = () => setFocused(within())

    const blur = (e: Event) => {
      // SAFETY: focusout listeners always receive a FocusEvent instance.
      const next = (e as FocusEvent).relatedTarget as Node | null
      if (!owner.contains(next)) setFocused(false)
    }

    check()
    owner.addEventListener("focusin", check)
    owner.addEventListener("keydown", key)
    owner.addEventListener("focusout", blur)

    return () => {
      owner.removeEventListener("focusin", check)
      owner.removeEventListener("keydown", key)
      owner.removeEventListener("focusout", blur)
    }
  }, [control])

  useEffect(() => {
    if (!pressed) return

    const move = (e: PointerEvent) => {
      pointer.current.x = e.clientX
      pointer.current.y = e.clientY
      hasPointer.current = true
      schedulePlace()
    }

    const release = () => setPressed(false)

    window.addEventListener("pointermove", move, { passive: true })
    window.addEventListener("pointerup", release, { passive: true })
    window.addEventListener("pointercancel", release, { passive: true })

    return () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", release)
      window.removeEventListener("pointercancel", release)
    }
  }, [pressed])

  useEffect(() => {
    if (!shown) return

    const update = () => schedulePlace()
    window.addEventListener("scroll", update, { capture: true, passive: true })
    window.addEventListener("resize", update, { passive: true })

    return () => {
      window.removeEventListener("scroll", update, true)
      window.removeEventListener("resize", update)
    }
  }, [shown])

  useLayoutEffect(() => {
    if (shown) place()
  })

  const text = (v: number) => (format ? format(v) : v.toFixed(decimals))
  const content =
    typeof children === "function"
      ? spread
        ? children(value, gauge.from)
        : children(value)
      : (children ?? (
          <DefaultContent
            text={
              spread
                ? `${text(gauge.from)}${separator}${text(value)}`
                : text(value)
            }
            label={label}
            unit={unit}
          />
        ))

  return (
    <>
      <g ref={anchor} />
      {shown &&
        isClient &&
        createPortal(
          <div
            ref={box}
            className="pointer-events-none fixed top-0 left-0 z-150"
          >
            <div
              role="tooltip"
              data-slot="gauge-tooltip"
              style={style}
              className={cn(
                "gauge-tooltip-enter w-max max-w-xs rounded-lg border border-border-color/40 bg-foreground px-3 py-1.5 text-xs text-background shadow-md",
                className
              )}
            >
              {content}
            </div>
          </div>,
          document.body
        )}
    </>
  )
}

const DefaultContent = ({
  text,
  label,
  unit,
}: {
  text: string
  label?: ReactNode
  unit?: ReactNode
}) => (
  <div className="flex flex-col items-center leading-snug">
    {label && <span className="opacity-70">{label}</span>}
    <span className="text-sm font-semibold tabular-nums">
      {text}
      {unit && (
        <span className="ms-0.5 text-xs font-medium opacity-70">{unit}</span>
      )}
    </span>
  </div>
)
