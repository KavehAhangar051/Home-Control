import type { Segment } from "@/features/iot/hooks/store/types";

const pinIndexes = new WeakMap<Segment[], Map<string, Segment>>();

function buildPinIndex(segments: Segment[]): Map<string, Segment> {
  const index = new Map<string, Segment>();

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    const pin = segment.pin;

    if (pin && !index.has(pin)) {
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

  const segmentList = segments as Segment[];
  let index = pinIndexes.get(segmentList);

  if (!index) {
    index = buildPinIndex(segmentList);
    pinIndexes.set(segmentList, index);
  }

  return index.get(pin);
}
