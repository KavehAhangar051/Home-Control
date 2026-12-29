import type {
  GroupsSlice,
  HwModuleConfig,
  HwModuleKind,
  Segment,
} from "@/features/iot/hooks/store/types";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";
import { validateEsp32Pin } from "@/features/iot/utils/pinValidation";
import { isVirtualPin, MAX_TOTAL_SEGMENTS, VIRTUAL_PIN_MAX, VIRTUAL_PIN_MIN } from "./auxNodeUtils";
import {
  allocateNextHwModuleId,
  getOccupiedHwModuleLocalPins,
  isModuleChannelSegment,
  isSegmentInGroup,
  MAX_HW_MODULES,
  MAX_SHIFT_REG_CHIPS,
  SHIFT_REG_CHANNELS_PER_CHIP,
} from "./hwModuleUtils";

export interface SaveHwModuleInput {
  kind: HwModuleKind;
  title: string;
  groupName?: string;
  chipCount: number;
  pins: {
    data: string | number;
    clock: string | number;
    latch: string | number;
  };
}

export interface SaveHwModulePlan {
  ok: true;
  module: HwModuleConfig;
  nextHwModules: HwModuleConfig[];
  nextSegments: Segment[];
  nextGroupsOrder: string[];
  nextGroupConfigs: GroupsSlice["groupConfigs"];
}

export interface SaveHwModuleError {
  ok: false;
  errorMessage: string;
}

function allocateFreeVirtualPins(segments: readonly Segment[], count: number): number[] | null {
  const slotCount = VIRTUAL_PIN_MAX - VIRTUAL_PIN_MIN + 1;
  const used = new Uint8Array(slotCount);

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];

    if (!seg || seg.type === "placeholder") continue;
    const pinNum = Number(seg.pin);

    if (isVirtualPin(pinNum)) {
      used[pinNum - VIRTUAL_PIN_MIN] = 1;
    }
  }

  const allocated: number[] = [];

  for (let offset = 0; offset < slotCount && allocated.length < count; offset++) {
    if (used[offset] === 0) {
      allocated.push(VIRTUAL_PIN_MIN + offset);
    }
  }

  return allocated.length === count ? allocated : null;
}

function validateShiftRegisterPins(params: {
  pins: SaveHwModuleInput["pins"];
  segments: readonly Segment[];
  hwModules: readonly HwModuleConfig[];
  excludeModuleId?: number;
}): { ok: true; pins: { data: number; clock: number; latch: number } } | SaveHwModuleError {
  const rawPins: Array<{ key: "data" | "clock" | "latch"; label: string; value: string }> = [
    { key: "data", label: "DATA (DS)", value: String(params.pins.data).trim() },
    { key: "clock", label: "CLOCK (SHCP)", value: String(params.pins.clock).trim() },
    { key: "latch", label: "LATCH (STCP)", value: String(params.pins.latch).trim() },
  ];

  const occupiedByModule = getOccupiedHwModuleLocalPins(params.hwModules, params.excludeModuleId);
  const occupiedBySegment = new Map<number, Segment>();

  for (let i = 0; i < params.segments.length; i++) {
    const seg = params.segments[i];

    if (!seg || seg.type === "placeholder" || seg.isVirtual || isModuleChannelSegment(seg)) continue;
    const num = Number(seg.pin);

    if (Number.isInteger(num) && num >= 0 && num <= 39) {
      occupiedBySegment.set(num, seg);
    }
  }

  const parsed: Record<"data" | "clock" | "latch", number> = { data: -1, clock: -1, latch: -1 };

  for (const item of rawPins) {
    const check = validateEsp32Pin(item.value, "gpio_toggle");

    if (!check.isValid) {
      return { ok: false, errorMessage: `پایه ${item.label}: ${check.message}` };
    }

    const pinNum = Number(item.value);
    const modConflict = occupiedByModule.get(pinNum);

    if (modConflict) {
      return {
        ok: false,
        errorMessage: `پایه GPIO ${pinNum} (${item.label}) قبلاً توسط ماژول «${modConflict.module.title}» (${modConflict.role}) استفاده شده است.`,
      };
    }

    const segConflict = occupiedBySegment.get(pinNum);

    if (segConflict) {
      return {
        ok: false,
        errorMessage: `پایه GPIO ${pinNum} (${item.label}) قبلاً به قطعه «${segConflict.title}» اختصاص یافته است.`,
      };
    }

    parsed[item.key] = pinNum;
  }

  if (
    parsed.data === parsed.clock ||
    parsed.clock === parsed.latch ||
    parsed.data === parsed.latch
  ) {
    return {
      ok: false,
      errorMessage: "پایه‌های DATA، CLOCK و LATCH باید سه GPIO مجزا از ESP32 باشند.",
    };
  }

  return { ok: true, pins: parsed };
}

function buildModuleChannelSegment(params: {
  moduleId: number;
  channel: number;
  virtualPin: number;
  moduleTitle: string;
  groupName: string;
  createId: () => string;
}): Segment {
  return {
    id: params.createId(),
    type: "gpio_toggle",
    pin: String(params.virtualPin),
    title: `${params.moduleTitle} · خروجی ${params.channel + 1}`,
    group: params.groupName,
    extraGroups: [],
    mode: "switch",
    state: false,
    moduleId: params.moduleId,
    moduleChannel: params.channel,
    outputCategory: "other",
  };
}

export function planSaveHwModule(params: {
  editingModuleId?: number | null;
  input: SaveHwModuleInput;
  hwModules: readonly HwModuleConfig[];
  segments: readonly Segment[];
  groupsOrder: readonly string[];
  groupConfigs: GroupsSlice["groupConfigs"];
  createId: () => string;
}): SaveHwModulePlan | SaveHwModuleError {
  const { editingModuleId, input, hwModules, segments, groupsOrder, groupConfigs, createId } =
    params;

  const isEdit = editingModuleId !== undefined && editingModuleId !== null;
  const existing = isEdit ? hwModules.find((m) => m.moduleId === editingModuleId) : undefined;

  if (isEdit && !existing) {
    return { ok: false, errorMessage: "ماژول انتخاب‌شده یافت نشد." };
  }

  const trimmedTitle = input.title.trim();

  if (!trimmedTitle) {
    return { ok: false, errorMessage: "نام ماژول را وارد کن." };
  }

  const chipCount = Math.min(
    MAX_SHIFT_REG_CHIPS,
    Math.max(1, Math.round(Number(input.chipCount) || 1)),
  );

  const channelCount = chipCount * SHIFT_REG_CHANNELS_PER_CHIP;
  const resolvedGroupName = (input.groupName?.trim() || trimmedTitle).trim();

  if (!resolvedGroupName) {
    return { ok: false, errorMessage: "نام گروه ماژول نمی‌تواند خالی باشد." };
  }

  const groupTakenByOtherMod = hwModules.some(
    (m) =>
      m.moduleId !== existing?.moduleId && resolveSegmentGroup(m.groupName) === resolvedGroupName,
  );

  if (groupTakenByOtherMod) {
    return {
      ok: false,
      errorMessage: `نام گروه «${resolvedGroupName}» قبلاً برای ماژول دیگری ثبت شده است.`,
    };
  }

  const pinValidation = validateShiftRegisterPins({
    pins: input.pins,
    segments,
    hwModules,
    ...(existing?.moduleId !== undefined ? { excludeModuleId: existing.moduleId } : {}),
  });

  if (!pinValidation.ok) return pinValidation;

  const moduleId = existing ? existing.moduleId : allocateNextHwModuleId(hwModules);

  if (moduleId === null) {
    return {
      ok: false,
      errorMessage: `حداکثر ${MAX_HW_MODULES} ماژول آماده در فریم‌ور ESP32 پشتیبانی می‌شود.`,
    };
  }

  const nonModActiveCount = segments.filter(
    (s) => s.type !== "placeholder" && !(isModuleChannelSegment(s) && s.moduleId === moduleId),
  ).length;

  if (nonModActiveCount + channelCount > MAX_TOTAL_SEGMENTS) {
    return {
      ok: false,
      errorMessage: `افزودن ${channelCount} خروجی جدید از سقف ${MAX_TOTAL_SEGMENTS} قطعه فعال برد مرکزی (${nonModActiveCount} فعال + ${channelCount}) فراتر می‌رود.`,
    };
  }

  const nextModule: HwModuleConfig = {
    id: existing?.id ?? createId(),
    moduleId,
    kind: input.kind,
    title: trimmedTitle,
    groupName: resolvedGroupName,
    chipCount,
    channelCount,
    pins: pinValidation.pins,
  };

  let nextSegments = segments.map((seg) => {
    if (existing && isModuleChannelSegment(seg) && seg.moduleId === existing.moduleId) {
      return {
        ...seg,
        group: resolvedGroupName,
        extraGroups: (seg.extraGroups ?? []).filter((g) => g !== resolvedGroupName),
      };
    }

    if (
      existing &&
      existing.groupName !== resolvedGroupName &&
      Array.isArray(seg.extraGroups) &&
      seg.extraGroups.includes(existing.groupName)
    ) {
      return {
        ...seg,
        extraGroups: seg.extraGroups.map((g) => (g === existing.groupName ? resolvedGroupName : g)),
      };
    }

    return seg;
  });

  const keptByChannel = new Map<number, Segment>();
  const remainingSegments: Segment[] = [];

  for (let i = 0; i < nextSegments.length; i++) {
    const seg = nextSegments[i];
    if (!seg) continue;

    if (isModuleChannelSegment(seg) && seg.moduleId === moduleId) {
      const ch = seg.moduleChannel ?? 0;

      if (ch < channelCount) {
        keptByChannel.set(ch, seg);
        remainingSegments.push(seg);
      }

      continue;
    }

    remainingSegments.push(seg);
  }

  const missingChannels: number[] = [];

  for (let ch = 0; ch < channelCount; ch++) {
    if (!keptByChannel.has(ch)) missingChannels.push(ch);
  }

  if (missingChannels.length > 0) {
    const allocatedVpins = allocateFreeVirtualPins(remainingSegments, missingChannels.length);

    if (!allocatedVpins) {
      return {
        ok: false,
        errorMessage: "ظرفیت پایه‌های مجازی (vPin 40 تا 127) برای کانال‌های جدید تکمیل شده است.",
      };
    }

    for (let i = 0; i < missingChannels.length; i++) {
      const channel = missingChannels[i];
      const virtualPin = allocatedVpins[i];
      if (channel === undefined || virtualPin === undefined) continue;
      remainingSegments.push(
        buildModuleChannelSegment({
          moduleId,
          channel,
          virtualPin,
          moduleTitle: trimmedTitle,
          groupName: resolvedGroupName,
          createId,
        }),
      );
    }
  }

  nextSegments = remainingSegments;

  const nextHwModules = existing
    ? hwModules.map((m) => (m.moduleId === moduleId ? nextModule : m))
    : [...hwModules, nextModule];

  let nextGroupsOrder = [...groupsOrder];

  if (existing && existing.groupName !== resolvedGroupName) {
    nextGroupsOrder = nextGroupsOrder.map((g) =>
      g === existing.groupName ? resolvedGroupName : g,
    );
  }

  if (!nextGroupsOrder.includes(resolvedGroupName)) {
    nextGroupsOrder.push(resolvedGroupName);
  }

  const nextGroupConfigs = { ...groupConfigs };

  if (
    existing &&
    existing.groupName !== resolvedGroupName &&
    nextGroupConfigs[existing.groupName]
  ) {
    nextGroupConfigs[resolvedGroupName] = nextGroupConfigs[existing.groupName]!;
    delete nextGroupConfigs[existing.groupName];
  } else if (!nextGroupConfigs[resolvedGroupName]) {
    nextGroupConfigs[resolvedGroupName] = { maxCols: 3 };
  }

  return {
    ok: true,
    module: nextModule,
    nextHwModules,
    nextSegments,
    nextGroupsOrder,
    nextGroupConfigs,
  };
}

export interface RemoveHwModuleInput {
  moduleId: number;
  hwModules: readonly HwModuleConfig[];
  segments: readonly Segment[];
  groupsOrder: readonly string[];
}

export interface RemoveHwModulePlan {
  removedModule: HwModuleConfig | undefined;
  removedSegments: Segment[];
  nextHwModules: HwModuleConfig[];
  nextSegments: Segment[];
  nextGroupsOrder: string[];
}

export function planRemoveHwModule(params: RemoveHwModuleInput): RemoveHwModulePlan {
  const removedModule = params.hwModules.find((m) => m.moduleId === params.moduleId);

  const removedSegments = params.segments.filter(
    (s) => isModuleChannelSegment(s) && s.moduleId === params.moduleId,
  );

  const removedIds = new Set(removedSegments.map((s) => s.id));
  const nextSegments = params.segments.filter((s) => !removedIds.has(s.id));
  const nextHwModules = params.hwModules.filter((m) => m.moduleId !== params.moduleId);

  let nextGroupsOrder = [...params.groupsOrder];

  if (removedModule) {
    const groupStillUsed = nextSegments.some((s) => isSegmentInGroup(s, removedModule.groupName));

    if (!groupStillUsed) {
      nextGroupsOrder = nextGroupsOrder.filter((g) => g !== removedModule.groupName);
    }
  }

  return {
    removedModule,
    removedSegments,
    nextHwModules,
    nextSegments,
    nextGroupsOrder,
  };
}
