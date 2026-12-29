"use client"

import { type ReactNode, useMemo } from "react"

import { foldValue } from "./math"
import type { StrokeCap, Zone } from "./utils"

import { useGauge } from "./context"

type ArcStyleProps = {
  width?: number
  color?: string
  opacity?: number
  cap?: StrokeCap
  /** Offset from the scale's reference line: radial on a dial, across a
      bar. Positive moves outward, away from the centre or up from a bar. */
  offset?: number
}

/** The whole scale as a background: a dial's full sweep, a bar's length. */
export const GaugeTrack = ({
  width = 24,
  color = "currentColor",
  opacity = 0.15,
  cap = "round",
  offset = 0,
}: ArcStyleProps) => {
  const { scale } = useGauge()
  const d = useMemo(
    () => scale.path(scale.start, scale.end, offset),
    [scale, offset]
  )

  return (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeOpacity={opacity}
      strokeWidth={width}
      strokeLinecap={cap}
    />
  )
}

export type GaugeArcProps = ArcStyleProps & {
  /** Domain value the arc is anchored at. Defaults to `min`, or to the start
      of the gauge's range. */
  from?: number
  /** Domain value the arc ends at. Defaults to the current value. */
  to?: number
  /**
   * Grow the arc back from the end of the sweep instead of forward from its
   * start. The length is the same; only the end it is anchored to changes,
   * which is what a dial filling towards its start needs.
   */
  reverse?: boolean
  /**
   * Carry the arc on round a closed ring instead of clamping it at the
   * domain: a span from eleven at night to two in the morning crosses the
   * seam in one piece. The arc runs forward from `from` however far past
   * `max` the `to` reaches.
   */
  wrap?: boolean
}

/**
 * The filled arc, from `min` (or `from`) up to the current value (or `to`).
 * The ends may arrive either way round: an arc anchored above the value
 * grows back towards it, which is what a dial centred on zero needs. On a
 * gauge showing a range it fills between the two ends, and on a wrapped one
 * runs forward from the start across the seam where the range does.
 */
export const GaugeArc = ({
  width = 24,
  color = "currentColor",
  opacity = 1,
  cap = "round",
  offset = 0,
  from,
  to,
  reverse = false,
  wrap = false,
}: GaugeArcProps) => {
  const gauge = useGauge()
  const { min, max, value, scale, positionOf } = gauge
  const tail = from ?? gauge.from
  let head = to ?? value
  const forward =
    gauge.range && gauge.wrap && from === undefined && to === undefined

  if (forward) head = tail + foldValue(head - tail, 0, Math.abs(max - min))

  const lo = tail < head ? tail : head
  const hi = tail > head ? tail : head

  let d: string

  if (wrap || forward) {
    const span = max - min
    if (span <= 0) return null

    const perUnit = (scale.end - scale.start) / span
    d = scale.wrappedPath(
      scale.start + foldValue(lo - min, 0, span) * perUnit,
      (hi - lo) * perUnit,
      offset
    )
  } else {
    const a0 = reverse ? positionOf(max - (hi - lo)) : positionOf(lo)
    const a1 = reverse ? positionOf(max) : positionOf(hi)
    d = scale.path(a0, a1, offset)
  }

  if (!d) return null

  return (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeOpacity={opacity}
      strokeWidth={width}
      strokeLinecap={cap}
    />
  )
}

export type GaugeStackPart = {
  /** Share of the fill. Weighted parts split the value between them. */
  weight?: number
  /** Fixed upper cutoff in domain units, for parts that stand still while
      the value sweeps across them. Runs from the end of the part before. */
  to?: number
  color: string
  opacity?: number
}

export type GaugeStackProps = Omit<ArcStyleProps, "color"> & {
  parts: GaugeStackPart[]
  /** Domain value the stack starts at. Defaults to `min`, or to the start of
      the gauge's range. */
  from?: number
}

/**
 * The value arc split into parts that sweep as one. A part with a `weight`
 * takes that share of the fill, so a memory ring keeps wired, app and cache
 * in proportion frame by frame; a part with a fixed `to` runs from the end
 * of the one before and is clipped to the value, so a night of sleep stages
 * draws on in order as the dial sweeps in. Use one kind or the other in a
 * single stack.
 */
export const GaugeStack = ({
  parts,
  width = 24,
  opacity = 1,
  cap = "butt",
  offset = 0,
  from,
}: GaugeStackProps) => {
  const gauge = useGauge()
  const { value, scale, positionOf } = gauge
  if (parts.length === 0) return null

  let total = 0

  for (let i = 0; i < parts.length; i += 1) {
    total += parts[i]!.weight ?? 0
  }

  const start = from ?? gauge.from
  const fill = value - start
  const paths: ReactNode[] = []
  let prevEnd = start

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i]!
    const nextEnd =
      part.to ??
      prevEnd + (total > 0 ? (fill * (part.weight ?? 0)) / total : 0)
    const a0 = positionOf(prevEnd)
    const a1 = positionOf(nextEnd < value ? nextEnd : value)
    prevEnd = nextEnd

    if (a1 <= a0) continue

    paths.push(
      <path
        key={i}
        d={scale.path(a0, a1, offset)}
        fill="none"
        stroke={part.color}
        strokeOpacity={part.opacity}
        strokeWidth={width}
        strokeLinecap={cap}
      />
    )
  }

  return <g opacity={opacity}>{paths}</g>
}

export type GaugeZonesProps = Omit<ArcStyleProps, "color"> & {
  /**
   * Ordered cutoffs. Each zone runs from the previous zone's `to` (or `min`)
   * up to its own `to`; the last zone always extends to `max`.
   */
  zones: Zone[]
  /** Gap between neighbouring zones, in the scale's units: degrees round a
      dial, SVG units along a bar. */
  gap?: number
  /**
   * Cap on the two outer ends of the whole band (the start of the first zone
   * and the end of the last). `cap` covers the joints between zones. Defaults
   * to `cap`, so a single value still rounds or squares every end.
   */
  endCap?: StrokeCap
}

/** Coloured bands marking the cutoffs of the domain. */
export const GaugeZones = ({
  zones,
  width = 8,
  opacity = 1,
  cap = "butt",
  endCap = cap,
  offset = 0,
  gap = 0,
}: GaugeZonesProps) => {
  const { min, max, scale, positionOf } = useGauge()

  const content = useMemo(() => {
    if (zones.length === 0) return null

    const halfGap = gap * 0.5
    const dotRadius = width * 0.5
    const items: ReactNode[] = []
    let prevTo = min

    for (let i = 0; i < zones.length; i += 1) {
      const zone = zones[i]!
      const isFirst = i === 0
      const isLast = i === zones.length - 1
      const fromVal = isFirst ? min : prevTo
      const toVal = isLast ? max : Math.min(Math.max(zone.to, fromVal), max)
      prevTo = toVal

      const a0 = positionOf(fromVal) + (isFirst ? 0 : halfGap)
      const a1 = positionOf(toVal) - (isLast ? 0 : halfGap)
      if (a1 <= a0) continue

      const startCap = isFirst ? endCap : cap
      const finishCap = isLast ? endCap : cap
      const startDot = startCap === "round" ? scale.point(a0, offset) : null
      const endDot = finishCap === "round" ? scale.point(a1, offset) : null

      items.push(
        <g key={i}>
          <path
            d={scale.path(a0, a1, offset)}
            fill="none"
            stroke={zone.color}
            strokeWidth={width}
            strokeLinecap="butt"
          />
          {startDot && (
            <circle cx={startDot.x} cy={startDot.y} r={dotRadius} fill={zone.color} />
          )}
          {endDot && (
            <circle cx={endDot.x} cy={endDot.y} r={dotRadius} fill={zone.color} />
          )}
        </g>
      )
    }

    return items
  }, [zones, min, max, scale, positionOf, width, cap, endCap, offset, gap])

  if (!content) return null

  return <g opacity={opacity}>{content}</g>
}
