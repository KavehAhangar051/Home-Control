import type { HwModuleConfig, HwModuleKind, Segment } from "@/features/iot/hooks/store/types";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";

export const MAX_HW_MODULES = 8;
export const MAX_SHIFT_REG_CHIPS = 4;
export const SHIFT_REG_CHANNELS_PER_CHIP = 8;

export interface HwModuleKindMeta {
  kind: HwModuleKind;
  label: string;
  shortLabel: string;
  description: string;
  pinLabels: readonly [string, string, string];
}

/**
 * Narrows a value read from a `<select>` to a module kind this build supports.
 *
 * The select's `onChange` hands back a plain string; the option list below is the single source
 * of truth for which kinds exist, so membership there is the whole check.
 */
export function isHwModuleKind(value: string): value is HwModuleKind {
  return HW_MODULE_KINDS.some((meta) => meta.kind === value);
}

export const HW_MODULE_KINDS: readonly HwModuleKindMeta[] = [
  {
    kind: "shift_register_74hc595",
    label: "شیفت‌رجیستر 74HC595",
    shortLabel: "74HC595",
    description:
      "توسعه 8 تا 32 خروجی دیجیتال با تنها 3 پایه ESP32 (قابل اتصال زنجیره‌ای تا 4 آی‌سی).",
    pinLabels: ["DATA (DS / Pin 14)", "CLOCK (SHCP / Pin 11)", "LATCH (STCP / Pin 12)"],
  },
] as const;

export function getHwModuleKindMeta(kind: HwModuleKind): HwModuleKindMeta {
  return HW_MODULE_KINDS.find((item) => item.kind === kind) ?? HW_MODULE_KINDS[0]!;
}

export function isModuleChannelSegment(
  segment?: Pick<Segment, "moduleId" | "moduleChannel"> | null,
): boolean {
  return Boolean(
    segment &&
      segment.moduleId !== undefined &&
      segment.moduleId >= 1 &&
      segment.moduleChannel !== undefined &&
      segment.moduleChannel >= 0,
  );
}

/** Returns unique resolved groups for a segment (`[primaryGroup, ...extraGroups]`). */
export function getSegmentGroups(
  segment?: Pick<Segment, "group" | "extraGroups"> | null,
): string[] {
  if (!segment) return [];
  const primary = resolveSegmentGroup(segment.group);
  const groups = [primary];

  if (Array.isArray(segment.extraGroups)) {
    for (let i = 0; i < segment.extraGroups.length; i++) {
      const candidate = segment.extraGroups[i]?.trim();

      if (candidate && !groups.includes(candidate)) {
        groups.push(candidate);
      }
    }
  }

  return groups;
}

export function isSegmentInGroup(
  segment: Pick<Segment, "group" | "extraGroups">,
  groupName: string,
): boolean {
  const target = resolveSegmentGroup(groupName);

  if (resolveSegmentGroup(segment.group) === target) return true;

  return Array.isArray(segment.extraGroups) && segment.extraGroups.includes(target);
}

export interface OccupiedModuleLocalPin {
  module: HwModuleConfig;
  role: string;
}

/** Collects ESP32 local GPIOs reserved by ready-made hardware modules. */
export function getOccupiedHwModuleLocalPins(
  hwModules: readonly HwModuleConfig[],
  excludeModuleId?: number,
): Map<number, OccupiedModuleLocalPin> {
  const map = new Map<number, OccupiedModuleLocalPin>();

  for (let i = 0; i < hwModules.length; i++) {
    const mod = hwModules[i];

    if (!mod || mod.moduleId === excludeModuleId) continue;
    map.set(mod.pins.data, { module: mod, role: "DATA (DS)" });
    map.set(mod.pins.clock, { module: mod, role: "CLOCK (SHCP)" });
    map.set(mod.pins.latch, { module: mod, role: "LATCH (STCP)" });
  }

  return map;
}

export function findHwModuleByGroup(
  hwModules: readonly HwModuleConfig[],
  groupName: string,
): HwModuleConfig | undefined {
  const normalized = resolveSegmentGroup(groupName);

  return hwModules.find((mod) => resolveSegmentGroup(mod.groupName) === normalized);
}

export function allocateNextHwModuleId(hwModules: readonly HwModuleConfig[]): number | null {
  const used = new Set(hwModules.map((m) => m.moduleId));

  for (let id = 1; id <= MAX_HW_MODULES; id++) {
    if (!used.has(id)) return id;
  }

  return null;
}
