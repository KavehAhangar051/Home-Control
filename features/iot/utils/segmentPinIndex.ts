import type { Segment } from "@/features/iot/hooks/store/types";

const pinIndexes = new WeakMap<readonly Segment[], Map<string, Segment>>();

function buildPinIndex(segments: readonly Segment[]): Map<string, Segment> {
  const index = new Map<string, Segment>();

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    if (!segment) continue;
    const pin = segment.pin;

    if (!index.has(pin)) {
      index.set(pin, segment);
    }
  }

  return index;
}

/**
 * Finds the first segment whose pin matches `pin`, using a cached Map keyed by the
 * immutable segment array. This replaces a full linear scan on every MQTT pin_update
 * or Local WebSocket frame with an O(1) lookup while keeping `.find()` semantics.
 */
export function getSegmentByPin(
  segments: readonly Segment[] | undefined,
  pin: string,
): Segment | undefined {
  if (!Array.isArray(segments) || segments.length === 0) return undefined;

  let index = pinIndexes.get(segments);

  if (!index) {
    index = buildPinIndex(segments);
    pinIndexes.set(segments, index);
  }

  return index.get(pin);
}
