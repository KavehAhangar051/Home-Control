/**
 * Pure geometry for the gauge primitives.
 *
 * Angles are "gauge degrees": 0 points straight down (six o'clock) and
 * values increase clockwise, so a sweep from 40° to 320° leaves an opening
 * at the bottom. Coordinates are SVG units centred on the gauge origin.
 */
const DEG_TO_RAD = Math.PI / 180
const RAD_TO_DEG = 180 / Math.PI
const ARC_PATH_CACHE_LIMIT = 512
const arcPathCache = new Map<string, string>()

const round = (n: number) => {
  const rounded = Math.round(n * 1000) / 1000
  return rounded === 0 ? 0 : rounded
}

export const clamp = (value: number, min: number, max: number) =>
  value < min ? min : value > max ? max : value

/**
 * A value folded back inside [min, max) modulo the span, as on a closed ring:
 * 370° on a compass reads as 10°, and 25 o'clock as 1.
 */
export const foldValue = (value: number, min: number, max: number) => {
  const lo = min < max ? min : max
  const span = Math.abs(max - min)
  if (span === 0) return lo

  const remainder = (value - lo) % span
  return lo + (remainder < 0 ? remainder + span : remainder)
}

export const degreesToRadians = (degrees: number) => degrees * DEG_TO_RAD

/**
 * Point on a circle of `radius` at a gauge angle. Coordinates are rounded so
 * server and client render identical attributes and hydration stays clean.
 */
export const polar = (radius: number, angle: number) => {
  const theta = (angle + 90) * DEG_TO_RAD
  return {
    x: round(radius * Math.cos(theta)),
    y: round(radius * Math.sin(theta)),
  }
}

/**
 * Inverse of `polar`: the gauge angle, in [0, 360), of the direction `x`
 * right and `y` down, as on screen or in SVG.
 */
export const screenToGaugeDegrees = (x: number, y: number) => {
  const angle = Math.atan2(y, x) * RAD_TO_DEG - 90
  const mod = angle % 360
  return mod < 0 ? mod + 360 : mod
}

/**
 * The shortest turn from angle `from` to angle `to`, in degrees: positive
 * clockwise, negative anticlockwise, in [-180, 180). Crossing six o'clock
 * from 350° to 10° is a turn of 20°, not -340°.
 */
export const signedTurn = (from: number, to: number) => {
  const delta = (to - from + 180) % 360
  return (delta < 0 ? delta + 360 : delta) - 180
}

/** How far apart two angles are round the circle, in [0, 180]. */
export const turnBetween = (a: number, b: number) => Math.abs(signedTurn(b, a))

/** Linear map of a value in [min, max] onto the arc [startAngle, endAngle]. */
export const valueToAngle = (
  value: number,
  min: number,
  max: number,
  startAngle: number,
  endAngle: number
) => {
  const span = max - min
  if (span === 0) return startAngle

  const clamped = value < min ? min : value > max ? max : value
  return startAngle + ((clamped - min) / span) * (endAngle - startAngle)
}

/**
 * Angle for a value that wraps the arc more than once. A single turn maps the
 * domain onto the sweep exactly as `valueToAngle` does; past that each turn
 * runs the sweep again from its start, which is how a clock's minute hand
 * gets round twelve times while the hour hand goes round once.
 */
export const valueToTurnedAngle = (
  value: number,
  min: number,
  max: number,
  startAngle: number,
  endAngle: number,
  turns: number
) => {
  if (turns === 1) return valueToAngle(value, min, max, startAngle, endAngle)

  const span = max - min
  if (span === 0) return startAngle

  const t = (value - min) / span
  return startAngle + ((t * turns) % 1) * (endAngle - startAngle)
}

/**
 * SVG path for an arc of `radius` from `from` to `to` gauge degrees. Sweeps
 * over 180° are split so a single `A` command never has to disambiguate a
 * large arc, which also makes a full 360° circle render correctly.
 */
export const arcPath = (radius: number, from: number, to: number) => {
  const sweep = to - from
  const clampedSweep = sweep > 360 ? 360 : sweep
  if (clampedSweep <= 0 || radius <= 0) return ""

  const r = round(radius)
  const fromRounded = round(from)
  const sweepRounded = round(clampedSweep)
  const cacheKey = `${r}|${fromRounded}|${sweepRounded}`
  const cached = arcPathCache.get(cacheKey)
  if (cached !== undefined) return cached

  const startTheta = (from + 90) * DEG_TO_RAD
  const startX = round(radius * Math.cos(startTheta))
  const startY = round(radius * Math.sin(startTheta))

  let path: string
  if (clampedSweep <= 180) {
    const endTheta = (from + clampedSweep + 90) * DEG_TO_RAD
    const endX = round(radius * Math.cos(endTheta))
    const endY = round(radius * Math.sin(endTheta))
    path = `M ${startX} ${startY} A ${r} ${r} 0 0 1 ${endX} ${endY}`
  } else {
    const midTheta = (from + clampedSweep * 0.5 + 90) * DEG_TO_RAD
    const midX = round(radius * Math.cos(midTheta))
    const midY = round(radius * Math.sin(midTheta))
    const endTheta = (from + clampedSweep + 90) * DEG_TO_RAD
    const endX = round(radius * Math.cos(endTheta))
    const endY = round(radius * Math.sin(endTheta))
    path = `M ${startX} ${startY} A ${r} ${r} 0 0 1 ${midX} ${midY} A ${r} ${r} 0 0 1 ${endX} ${endY}`
  }

  if (arcPathCache.size >= ARC_PATH_CACHE_LIMIT) {
    arcPathCache.clear()
  }

  arcPathCache.set(cacheKey, path)
  return path
}

/**
 * Tight bounding box of an arc sweep, inflated by `padding`. Takes the two
 * endpoints, every quarter turn the sweep crosses, and the origin, so a gauge
 * that pivots a needle keeps its hub inside the box. A sweep that closes on
 * itself crosses all four quarters and lands back on the full square.
 */
export const arcBox = (
  radius: number,
  from: number,
  to: number,
  padding = 0
) => {
  const sweep = clamp(to - from, 0, 360)
  const end = from + sweep

  const startTheta = (from + 90) * DEG_TO_RAD
  const endTheta = (end + 90) * DEG_TO_RAD
  const sx = round(radius * Math.cos(startTheta))
  const sy = round(radius * Math.sin(startTheta))
  const ex = round(radius * Math.cos(endTheta))
  const ey = round(radius * Math.sin(endTheta))

  let minX = sx < 0 ? sx : 0
  let maxX = sx > 0 ? sx : 0
  let minY = sy < 0 ? sy : 0
  let maxY = sy > 0 ? sy : 0

  if (ex < minX) minX = ex
  if (ex > maxX) maxX = ex
  if (ey < minY) minY = ey
  if (ey > maxY) maxY = ey

  const r = round(radius)
  const firstQuarter = Math.ceil(from / 90) * 90

  for (let a = firstQuarter; a <= end; a += 90) {
    const q = (((a / 90) | 0) % 4 + 4) % 4
    let qx = 0
    let qy = 0

    if (q === 0) {
      qy = r
    } else if (q === 1) {
      qx = -r
    } else if (q === 2) {
      qy = -r
    } else {
      qx = r
    }

    if (qx < minX) minX = qx
    if (qx > maxX) maxX = qx
    if (qy < minY) minY = qy
    if (qy > maxY) maxY = qy
  }

  const x = round(minX - padding)
  const y = round(minY - padding)

  return {
    x,
    y,
    width: round(maxX + padding - x),
    height: round(maxY + padding - y),
  }
}

/** Evenly spaced values across the domain, inclusive of both ends. */
export const stepValues = (min: number, max: number, intervals: number) => {
  const n = Math.max(1, Math.round(intervals))
  const span = max - min
  const result: number[] = []

  for (let i = 0; i <= n; i += 1) {
    result.push(min + (span * i) / n)
  }

  return result
}

/**
 * The cutoffs that split the domain into `segments` equal parts: the values
 * between the segments, none at the two ends. Ten glasses of water make nine
 * cuts.
 */
export const cutValues = (min: number, max: number, segments: number) => {
  const n = Math.max(1, Math.round(segments))
  const span = max - min
  const result: number[] = []

  for (let i = 1; i < n; i += 1) {
    result.push(min + (span * i) / n)
  }

  return result
}

/**
 * Inverse of `valueToAngle`: the domain value under a gauge angle. An angle
 * in the opening outside the sweep goes to whichever end is nearer, so a
 * pointer dragged past an end holds there rather than jumping to the other.
 */
export const angleToValue = (
  angle: number,
  min: number,
  max: number,
  startAngle: number,
  endAngle: number
) => {
  const rawOffset = (angle - startAngle) % 360
  let a = startAngle + (rawOffset < 0 ? rawOffset + 360 : rawOffset)

  if (a > endAngle) {
    a = a - endAngle < startAngle + 360 - a ? endAngle : startAngle
  }

  const sweep = endAngle - startAngle
  if (sweep === 0) return min

  return min + ((a - startAngle) / sweep) * (max - min)
}
