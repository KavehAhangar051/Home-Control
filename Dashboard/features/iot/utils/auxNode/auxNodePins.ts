/**
 * @file features/iot/utils/auxNode/auxNodePins.ts
 * @description Auxiliary node id and virtual pin allocation, pin labels,
 * occupancy helpers and placeholder slot creation.
 */

import type { AuxNodeConfig } from "@/features/iot/services/config/types";
import type { Segment } from "@/features/iot/hooks/store/types";
import { isVirtualPin, MAX_AUX_NODES, VIRTUAL_PIN_MAX, VIRTUAL_PIN_MIN } from "./auxNodeMeta";

export function allocateNextAuxNodeId(existing: readonly AuxNodeConfig[]): number | null {
  let usedMask = 0;

  for (let i = 0; i < existing.length; i++) {
    const node = existing[i];
    if (!node) continue;
    const id = node.nodeId;

    if (id >= 1 && id <= MAX_AUX_NODES) {
      usedMask |= 1 << id;
    }
  }

  for (let id = 1; id <= MAX_AUX_NODES; id++) {
    if ((usedMask & (1 << id)) === 0) return id;
  }

  return null;
}

export function allocateNextVirtualPin(
  segments: readonly Pick<Segment, "type" | "pin">[],
): number | null {
  const span = VIRTUAL_PIN_MAX - VIRTUAL_PIN_MIN + 1;
  const used = new Uint8Array(span);

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (!segment || segment.type === "placeholder") continue;

    const pin = Number(segment.pin);

    if (Number.isInteger(pin) && pin >= VIRTUAL_PIN_MIN && pin <= VIRTUAL_PIN_MAX) {
      used[pin - VIRTUAL_PIN_MIN] = 1;
    }
  }

  for (let offset = 0; offset < span; offset++) {
    if (used[offset] === 0) return VIRTUAL_PIN_MIN + offset;
  }

  return null;
}

export function isVirtualSegment(
  segment?: Pick<Segment, "isVirtual" | "pin" | "moduleId"> | null,
): boolean {
  if (!segment) return false;

  if (segment.moduleId !== undefined && segment.moduleId >= 1) return false;

  if (segment.isVirtual === true) return true;

  const pinNum = Number(segment.pin);

  return segment.pin !== "" && isVirtualPin(pinNum);
}

export function formatSegmentPinLabel(
  segment: Pick<Segment, "pin" | "isVirtual" | "remotePin" | "moduleId" | "moduleChannel">,
  compact = false,
): string {
  if (
    segment.moduleId !== undefined &&
    segment.moduleId >= 1 &&
    segment.moduleChannel !== undefined
  ) {
    return compact
      ? `Mod#${segment.moduleId} · CH ${segment.moduleChannel}`
      : `ماژول #${segment.moduleId} · خروجی ${segment.moduleChannel + 1} (vPin ${segment.pin})`;
  }

  if (isVirtualSegment(segment)) {
    const rpin =
      segment.remotePin !== undefined && Number.isInteger(segment.remotePin)
        ? segment.remotePin
        : "?";

    return compact ? `R${rpin} · v${segment.pin}` : `Remote GPIO ${rpin} · vPin ${segment.pin}`;
  }

  return `GPIO ${segment.pin}`;
}

export function getAuxNodeActiveSegmentCount(
  segments: readonly Pick<Segment, "type" | "isVirtual" | "nodeId" | "remotePin">[],
  nodeId: number,
): number {
  let count = 0;

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];

    if (s && s.type !== "placeholder" && s.isVirtual && s.nodeId === nodeId) {
      count += 1;
    }
  }

  return count;
}

export function getOccupiedRemotePins(
  segments: readonly Pick<Segment, "type" | "isVirtual" | "nodeId" | "remotePin">[],
  nodeId: number,
): Set<number> {
  const used = new Set<number>();

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];

    if (
      s &&
      s.type !== "placeholder" &&
      s.isVirtual &&
      s.nodeId === nodeId &&
      s.remotePin !== undefined &&
      Number.isInteger(s.remotePin)
    ) {
      used.add(s.remotePin);
    }
  }

  return used;
}

export function findAuxNodeByGroup(
  auxNodes: readonly AuxNodeConfig[],
  groupName: string,
): AuxNodeConfig | undefined {
  const normalized = groupName.trim();

  return auxNodes.find((n) => n.groupName === normalized);
}

/** Creates an empty virtual placeholder segment for an auxiliary ESP pin slot. */
export function createVirtualPlaceholder(
  nodeId: number,
  groupName: string,
  createId: () => string,
  slotIndex?: number,
): Segment {
  return {
    id: createId(),
    type: "placeholder",
    pin: "",
    title: slotIndex !== undefined ? `پایه خالی ${slotIndex}` : "جایگاه خالی برد کمکی",
    group: groupName,
    isVirtual: true,
    nodeId,
  };
}
