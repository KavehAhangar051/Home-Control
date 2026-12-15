"use client"

import { useEffect, useRef, useState } from "react"
import { isJsonBoolean } from "@/lib/json"
import {
  easingFunction,
  resolveTransition,
  springPhysics,
  stepSpring,
  type GaugeTransition,
  type SpringState,
} from "./transition"

const MAX_FRAME_DT_SECONDS = 0.05

const shortestDelta = (delta: number, span: number) => {
  const s = span > 1e-9 ? span : 1e-9
  const shifted = (delta + s * 0.5) % s
  return (shifted < 0 ? shifted + s : shifted) - s * 0.5
}

const serializeTransitionKey = (
  transition: GaugeTransition | boolean | undefined
): string => {
  if (transition === undefined) return "u"

  if (isJsonBoolean(transition)) return transition ? "t" : "f"

  if (transition.type === "spring") {
    return `s:${transition.stiffness ?? ""}:${transition.damping ?? ""}:${transition.mass ?? ""}:${transition.bounce ?? ""}`
  }

  const easeKey = Array.isArray(transition.ease)
    ? transition.ease.join(",")
    : (transition.ease ?? "")

  return `tw:${transition.duration ?? ""}:${easeKey}`
}

export type AnimatedValueOptions = {
  /** Size of the domain, which sets how near the target counts as at rest. */
  span: number
  /** Where the value starts on mount, for a sweep-in from the minimum.
      Defaults to the target. */
  initial?: number
  /**
   * Treat the domain as circular: every change is followed the shortest way
   * round, so a heading crossing north never swings the long way back. The
   * returned value may then sit outside the domain mid-flight; map it back
   * with a modulo.
   */
  wrap?: boolean
}

/**
 * Follows `target` with the given transition and returns the value to draw
 * this frame. With no transition it returns `target` as is and renders
 * nothing extra. Honors the dashboard motion preference, falling back to the
 * OS preference only when used outside a dashboard with no preference set.
 */
export const useAnimatedValue = (
  target: number,
  transition: GaugeTransition | boolean | undefined,
  { span, initial, wrap = false }: AnimatedValueOptions
) => {
  const enabled = Boolean(transition)
  const [display, setDisplay] = useState(initial ?? target)
  const spring = useRef<SpringState>({ value: initial ?? target, velocity: 0 })

  const start = initial ?? target
  const [series, setSeries] = useState(() => ({
    raw: target,
    goal: wrap ? start + shortestDelta(target - start, span) : target,
  }))

  if (wrap && (target !== series.raw || (!enabled && target !== series.goal))) {
    setSeries(
      enabled
        ? {
            raw: target,
            goal: series.goal + shortestDelta(target - series.raw, span),
          }
        : { raw: target, goal: target }
    )
  }

  const goal = wrap ? series.goal : target

  const transitionRef = useRef(transition)
  transitionRef.current = transition
  const configKey = serializeTransitionKey(transition)

  useEffect(() => {
    if (!enabled) {
      spring.current.value = target
      spring.current.velocity = 0
    }
  }, [enabled, target])

  useEffect(() => {
    const config = resolveTransition(transitionRef.current)
    if (!config) return

    const precision = Math.max(span, 1e-6) * 1e-4
    const snap = prefersReducedMotion()
    const restAt = target

    if (
      snap ||
      (Math.abs(goal - spring.current.value) <= precision &&
        Math.abs(spring.current.velocity) <= precision)
    ) {
      spring.current.value = restAt
      spring.current.velocity = 0

      if (wrap) {
        setSeries((s) =>
          s.raw === restAt && s.goal === restAt
            ? s
            : { raw: restAt, goal: restAt }
        )
      }

      setDisplay((prev) => (prev === restAt ? prev : restAt))
      return
    }

    const isSpring = config.type === "spring"
    const physics = isSpring ? springPhysics(config) : null
    const duration = isSpring ? 0 : Math.max(config.duration ?? 0.5, 1e-3)
    const ease = isSpring ? null : easingFunction(config.ease)

    let frame = 0
    let last = performance.now()
    const from = spring.current.value
    const startTime = last

    const tick = (now: number) => {
      if (document.hidden) {
        last = now
        frame = requestAnimationFrame(tick)
        return
      }

      const dt = Math.min((now - last) / 1000, MAX_FRAME_DT_SECONDS)
      last = now
      let done: boolean

      if (physics) {
        const next = stepSpring(spring.current, goal, physics, dt, precision)
        spring.current = next.state
        done = next.done
      } else {
        const progress = Math.min((now - startTime) / 1000 / duration, 1)
        const eased = ease ? ease(progress) : progress
        spring.current.value = from + (goal - from) * eased
        spring.current.velocity = 0
        done = progress >= 1
      }

      if (done) {
        spring.current.value = restAt
        spring.current.velocity = 0

        if (wrap) {
          setSeries((s) =>
            s.raw === restAt && s.goal === restAt
              ? s
              : { raw: restAt, goal: restAt }
          )
        }
      }

      const nextValue = spring.current.value
      setDisplay((prev) => (prev === nextValue ? prev : nextValue))

      if (!done) {
        frame = requestAnimationFrame(tick)
      }
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [goal, target, configKey, span, wrap])

  return enabled ? display : target
}

const prefersReducedMotion = () => {
  if (typeof window === "undefined") return false;

  const dashboardMotion = document.documentElement.dataset.dashboardMotion;

  if (dashboardMotion !== undefined) return dashboardMotion === "reduced";

  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
