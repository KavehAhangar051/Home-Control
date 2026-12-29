"use client"

import { type ReactNode, useMemo } from "react"
import { isJsonString } from "@/lib/json"
import { cn } from "@/lib/utils"
import { clamp, cutValues, foldValue, stepValues } from "./math"
import type { GaugeContextValue } from "./context"
import {
  fadeColor,
  fontClass,
  weightClass,
  type FontFamily,
  type FontWeight,
  type StrokeCap,
  type TextAnchor,
  type ValueColor,
} from "./utils"

import { useGauge } from "./context"

const ON_TICK = 1e-9
const DEFAULT_DIM_COLOR = fadeColor("currentColor", 15)

const buildTickValues = (
  min: number,
  max: number,
  closed: boolean,
  count: number
) => {
  const values = stepValues(min, max, count)
  if (closed) values.pop()
  return values
}

type CrossLineProps = {
  /** Length of each line across the scale: along the radius of a dial. */
  length?: number
  width?: number
  /** One colour, or a function of each line's value to colour some apart:
      the ticks inside a range, or each in the colour of its zone. */
  color?: ValueColor
  opacity?: number
  cap?: StrokeCap
  /** Offset of the line's midpoint from the scale's reference line. */
  offset?: number
}

const CrossLines = ({
  values,
  length = 12,
  lengthOf,
  width = 2,
  color = "currentColor",
  opacity = 1,
  cap = "round",
  offset = 0,
}: CrossLineProps & {
  values: number[]
  /** A length per line, in place of `length`. */
  lengthOf?: (value: number) => number
}) => {
  const { scale, positionOf } = useGauge()
  const isStaticColor = isJsonString(color)
  const each = isStaticColor ? undefined : color

  const lines = useMemo(() => {
    const items: ReactNode[] = []

    for (let i = 0; i < values.length; i += 1) {
      const value = values[i]!
      const half = (lengthOf ? lengthOf(value) : length) * 0.5
      const pos = positionOf(value)
      const a = scale.point(pos, offset - half)
      const b = scale.point(pos, offset + half)

      items.push(
        <line
          key={i}
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          stroke={each ? each(value) : undefined}
        />
      )
    }

    return items
  }, [values, length, lengthOf, scale, positionOf, offset, each])

  return (
    <g
      stroke={isStaticColor ? color : undefined}
      strokeOpacity={opacity}
      strokeWidth={width}
      strokeLinecap={cap}
    >
      {lines}
    </g>
  )
}

export type GaugeTicksProps = CrossLineProps & {
  /** Number of intervals across the domain; renders `count + 1` ticks. */
  count?: number
}

/** Evenly spaced tick marks along the whole scale. */
export const GaugeTicks = ({ count = 10, ...props }: GaugeTicksProps) => {
  const { min, max, scale } = useGauge()
  const values = useMemo(
    () => buildTickValues(min, max, scale.closed, count),
    [min, max, scale.closed, count]
  )

  return <CrossLines values={values} {...props} />
}

export type GaugeTickFillProps = Omit<CrossLineProps, "color"> & {
  /** Number of intervals across the domain; renders `count + 1` ticks. */
  count?: number
  /** Where the lit stretch starts. Defaults to the start of the gauge's
      range, or `min` on a single value. */
  from?: number
  /** Where it ends. Defaults to the current value, or a range's far end. */
  to?: number
  /**
   * `fill` lights every tick from `from` to `to`, as an arc would fill.
   * `nearest` lights only the tick nearest each end: on a single value a
   * pointer made of ticks, on a range one at either end.
   */
  mode?: "fill" | "nearest"
  /** Colour of the lit ticks: one, or a function of each tick's value, so a
      fill can run through zones or a gradient. */
  color?: ValueColor
  /** Colour of the ticks left unlit. Defaults to a faint `currentColor`. */
  dimColor?: ValueColor
  /** Length of a lit tick, for meters whose live segments stand out.
      Defaults to `length`. */
  litLength?: number
}

const stepOfValue = (
  value: number,
  min: number,
  span: number,
  steps: number
) => {
  const at = span === 0 ? 0 : ((value - min) / span) * steps
  const tick = Math.round(at)
  return Math.abs(at - tick) < ON_TICK ? tick : at
}

const nearestIndex = (
  at: number,
  wrap: boolean,
  steps: number,
  count: number
) => {
  if (!wrap) return clamp(Math.ceil(at - 0.5), 0, count - 1)

  const turn = foldValue(at, 0, steps)
  return turn >= steps - 0.5 ? 0 : Math.ceil(turn - 0.5)
}

/**
 * Ticks that are the fill: the whole sweep is ticked, and those between the
 * ends of the value are lit while the rest stay dim. It follows the value
 * frame by frame as `GaugeArc` does, fills a range between its ends, and on
 * a wrapped gauge runs forward from the start across the seam. With
 * `mode="nearest"` it lights a single tick at each end instead, for a
 * pointer drawn in ticks. Lit and dim colours can each be a function of the
 * tick's value, so one primitive covers segmented meters, LED rings, zoned
 * dials and dot-matrix pointers.
 */
export const GaugeTickFill = ({
  count = 40,
  from,
  to,
  mode = "fill",
  color = "currentColor",
  dimColor = DEFAULT_DIM_COLOR,
  length = 12,
  litLength = length,
  width = 2,
  opacity = 1,
  cap = "round",
  offset = 0,
}: GaugeTickFillProps) => {
  const gauge: GaugeContextValue = useGauge()
  const { min, max, scale, positionOf, wrap, range } = gauge
  const values = useMemo(
    () => buildTickValues(min, max, scale.closed, count),
    [min, max, scale.closed, count]
  )

  const steps = Math.max(1, Math.round(count))
  const span = max - min
  const tail = stepOfValue(from ?? gauge.from, min, span, steps)
  const head = stepOfValue(to ?? gauge.value, min, span, steps)
  const loStep = tail < head ? tail : head
  const hiStep = tail > head ? tail : head
  const wrappedHeadSpan = wrap ? foldValue(head - tail, 0, steps) : 0

  const isNearest = mode === "nearest"
  const nearestHead = isNearest
    ? nearestIndex(head, wrap, steps, values.length)
    : -1
  const nearestTail =
    isNearest && (range || from !== undefined)
      ? nearestIndex(tail, wrap, steps, values.length)
      : -1

  const colorIsString = isJsonString(color)
  const dimIsString = isJsonString(dimColor)
  const litHalf = litLength * 0.5
  const dimHalf = length * 0.5
  const lines: ReactNode[] = []

  for (let i = 0; i < values.length; i += 1) {
    const value = values[i]!
    const isLit = isNearest
      ? i === nearestHead || i === nearestTail
      : wrap
        ? foldValue(i - tail, 0, steps) <= wrappedHeadSpan
        : i >= loStep && i <= hiStep

    const half = isLit ? litHalf : dimHalf
    const pos = positionOf(value)
    const a = scale.point(pos, offset - half)
    const b = scale.point(pos, offset + half)
    const stroke = isLit
      ? colorIsString
        ? color
        : color(value)
      : dimIsString
        ? dimColor
        : dimColor(value)

    lines.push(
      <line
        key={i}
        x1={a.x}
        y1={a.y}
        x2={b.x}
        y2={b.y}
        stroke={stroke}
      />
    )
  }

  return (
    <g strokeOpacity={opacity} strokeWidth={width} strokeLinecap={cap}>
      {lines}
    </g>
  )
}

export type GaugeMarksProps = CrossLineProps & {
  /** Domain values to mark, for example the cutoffs between zones. */
  values?: number[]
  /**
   * Cut the domain into this many equal segments instead: the marks fall
   * between the segments, none at the two ends. On a closed ring the seam is
   * cut too, since the last segment meets the first there. Drawn in the
   * surface's colour over a band, they slice it the way a water ring is cut
   * into glasses.
   */
  count?: number
}

/** Marks across the scale at arbitrary domain values, or at equal cuts of
    the domain. */
export const GaugeMarks = ({ values, count, ...props }: GaugeMarksProps) => {
  const { min, max, scale } = useGauge()
  const marks = useMemo(() => {
    if (values) return values
    if (!count || count <= 1) return []

    const cuts = cutValues(min, max, count)
    return scale.closed ? [min, ...cuts] : cuts
  }, [values, count, min, max, scale.closed])

  return <CrossLines values={marks} {...props} />
}

export type GaugeTickLabelsProps = {
  count?: number
  /** Offset of the label from the scale's reference line. */
  offset?: number
  /** Which edge of each label sits at its point: `end` lines labels up
      against the left of a vertical bar. */
  anchor?: TextAnchor
  fontSize?: number
  /** One colour, or a function of each label's value. */
  color?: ValueColor
  font?: FontFamily
  weight?: FontWeight
  decimals?: number
  format?: (value: number) => string
}

/** Numeric labels at evenly spaced values along the scale. */
export const GaugeTickLabels = ({
  count = 10,
  offset = -48,
  anchor = "middle",
  fontSize = 16,
  color = "currentColor",
  font = "sans",
  weight = "medium",
  decimals = 0,
  format,
}: GaugeTickLabelsProps) => {
  const { min, max, scale, positionOf } = useGauge()
  const isStaticColor = isJsonString(color)
  const each = isStaticColor ? undefined : color
  const values = useMemo(
    () => buildTickValues(min, max, scale.closed, count),
    [min, max, scale.closed, count]
  )

  const labels = useMemo(() => {
    const items: ReactNode[] = []

    for (let i = 0; i < values.length; i += 1) {
      const value = values[i]!
      const p = scale.point(positionOf(value), offset)

      items.push(
        <text key={i} x={p.x} y={p.y} fill={each ? each(value) : undefined}>
          {format ? format(value) : value.toFixed(decimals)}
        </text>
      )
    }

    return items
  }, [values, scale, positionOf, offset, each, format, decimals])

  return (
    <g
      fill={isStaticColor ? color : undefined}
      fontSize={fontSize}
      textAnchor={anchor}
      dominantBaseline="central"
      className={cn(fontClass[font], weightClass[weight], "tabular-nums")}
    >
      {labels}
    </g>
  )
}
