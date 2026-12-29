import {
  type Automation,
  clampPwmResolution,
  isAnalogOutputSegment,
  isLightingOutputSegment,
  type Macro,
  percentToAnalogDuty,
  type Segment,
  type VoiceCommand,
} from "@/features/iot";
import { type LightingEngineSnapshot, updateFlasherConfig } from "@/features/lighting";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import type {
  EasySetupCustomGroup,
  EasySetupEdge,
  EasySetupNode,
  EasySetupNodePosition,
} from "./easySetupTypes";
import { summarizeCustomGroup } from "./easySetupWorkspaceMeta";

export interface EasySetupMutationDeps {
  segments: readonly Segment[];
  macros: readonly Macro[];
  voiceCommands: readonly VoiceCommand[];
  automations: readonly Automation[];
  customGroups?: readonly EasySetupCustomGroup[];
  flasher: LightingEngineSnapshot;
  pinsPwmResolution: Readonly<Record<string, number>>;
  setMacros: (updater: (prev: Macro[]) => Macro[]) => void;
  setVoiceCommands: (updater: (prev: VoiceCommand[]) => VoiceCommand[]) => void;
  setAutomations: (updater: (prev: Automation[]) => Automation[]) => void;
  showToast: (message: string, type: "success" | "error" | "warning" | "info") => void;
}

function isStringValue(val: unknown): val is string {
  return typeof val === "string";
}

export function readEasySetupPositions(scope: string): Map<string, EasySetupNodePosition> {
  const result = new Map<string, EasySetupNodePosition>();

  if (typeof window === "undefined") return result;

  try {
    const raw = window.localStorage.getItem(`${STORAGE_KEYS.EASY_SETUP_LAYOUT}:${scope}`);

    if (!raw) return result;

    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed)) return result;

    for (const item of parsed) {
      if (!Array.isArray(item) || item.length !== 3) continue;

      const [id, x, y] = item;

      if (isStringValue(id) && Number.isFinite(x) && Number.isFinite(y)) {
        result.set(id, { x: Number(x), y: Number(y) });
      }
    }
  } catch {
    return result;
  }

  return result;
}

export function writeEasySetupPositions(
  scope: string,
  positions: ReadonlyMap<string, EasySetupNodePosition>,
): void {
  if (typeof window === "undefined") return;

  try {
    const entries: Array<[string, number, number]> = [];

    for (const [id, pos] of positions.entries()) {
      entries.push([id, Math.round(pos.x), Math.round(pos.y)]);
    }

    window.localStorage.setItem(
      `${STORAGE_KEYS.EASY_SETUP_LAYOUT}:${scope}`,
      JSON.stringify(entries),
    );
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export function clearEasySetupPositions(scope: string): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(`${STORAGE_KEYS.EASY_SETUP_LAYOUT}:${scope}`);
  } catch {
    // Ignore storage errors cleanly.
  }
}

export function connectEasySetupNodes(
  source: EasySetupNode,
  target: EasySetupNode,
  deps: EasySetupMutationDeps,
): boolean {
  if (source.kind === "macro" && target.kind === "segment_output" && target.pin) {
    const targetSeg = deps.segments.find((s) => s.id === target.entityId);
    const isAnalog = Boolean(targetSeg && isAnalogOutputSegment(targetSeg));

    const res = clampPwmResolution(deps.pinsPwmResolution[target.pin] ?? targetSeg?.pwmResolution);

    const cleanPin = target.pin.trim();

    deps.setMacros((prev) =>
      prev.map((macro) => {
        if (macro.id !== source.entityId) return macro;

        if (macro.actions.some((a) => a.actionKind !== "http" && a.targetPin.trim() === cleanPin)) {
          return macro;
        }

        return {
          ...macro,
          actions: [
            ...macro.actions,
            {
              actionKind: "segment",
              targetPin: cleanPin,
              actionOn: true,
              ...(isAnalog ? { analogMode: "set" as const } : {}),
              targetValue: isAnalog ? percentToAnalogDuty(80, res) : null,
            },
          ],
        };
      }),
    );
    deps.showToast(`خروجی «${target.title}» به دکمهٔ «${source.title}» متصل شد.`, "success");

    return true;
  }

  if (source.kind === "voice") {
    if (target.kind === "macro") {
      deps.setVoiceCommands((prev) =>
        prev.map((cmd) => {
          if (cmd.id !== source.entityId) return cmd;

          if (cmd.actions.some((a) => a.targetMacro === target.entityId)) return cmd;

          return {
            ...cmd,
            actions: [...cmd.actions, { targetMacro: target.entityId }],
          };
        }),
      );
      deps.showToast(`دکمهٔ «${target.title}» به فرمان صوتی متصل شد.`, "success");

      return true;
    }

    if (target.kind === "segment_output" && target.pin) {
      const cleanPin = target.pin.trim();

      deps.setVoiceCommands((prev) =>
        prev.map((cmd) => {
          if (cmd.id !== source.entityId) return cmd;

          if (cmd.actions.some((a) => a.targetPin?.trim() === cleanPin)) return cmd;

          return {
            ...cmd,
            actions: [...cmd.actions, { targetPin: cleanPin, actionOn: true }],
          };
        }),
      );
      deps.showToast(`خروجی «${target.title}» به فرمان صوتی متصل شد.`, "success");

      return true;
    }
  }

  if (source.kind === "lighting" && target.kind === "segment_output") {
    const targetSeg = deps.segments.find((s) => s.id === target.entityId);

    if (!isLightingOutputSegment(targetSeg)) {
      deps.showToast("این قطعه خروجی روشنایی نیست.", "warning");

      return false;
    }

    const currentIds = deps.flasher.config.selectedSegmentIds;

    if (!currentIds.includes(target.entityId)) {
      updateFlasherConfig({ selectedSegmentIds: [...currentIds, target.entityId] });
      deps.showToast(`«${target.title}» به گروه رقص نور اضافه شد.`, "success");
    }

    return true;
  }

  if (source.kind === "automation") {
    if (target.kind === "macro") {
      deps.setAutomations((prev) =>
        prev.map((auto) => {
          if (auto.id !== source.entityId) return auto;

          if (auto.actions.some((a) => a.targetMacro === target.entityId)) return auto;

          return { ...auto, actions: [...auto.actions, { targetMacro: target.entityId }] };
        }),
      );
      deps.showToast(`دکمهٔ «${target.title}» به اتوماسیون متصل شد.`, "success");

      return true;
    }

    if (target.kind === "segment_output" && target.pin) {
      const cleanPin = target.pin.trim();

      deps.setAutomations((prev) =>
        prev.map((auto) => {
          if (auto.id !== source.entityId) return auto;

          if (auto.actions.some((a) => a.targetPin?.trim() === cleanPin)) return auto;

          return {
            ...auto,
            actions: [...auto.actions, { targetPin: cleanPin, actionOn: true }],
          };
        }),
      );
      deps.showToast(`خروجی «${target.title}» به اتوماسیون متصل شد.`, "success");

      return true;
    }
  }

  if (target.kind === "custom_group") {
    const group = (deps.customGroups ?? []).find((g) => g.id === target.entityId);
    if (!group) return false;

    const summary = summarizeCustomGroup(group, deps.segments, new Map());
    if (summary.memberSegments.length === 0) {
      deps.showToast("این گره گروهی هنوز عضوی ندارد.", "warning");
      return false;
    }

    if (source.kind === "macro") {
      deps.setMacros((prev) =>
        prev.map((macro) => {
          if (macro.id !== source.entityId) return macro;
          const existingPins = new Set(
            macro.actions.filter((a) => a.actionKind !== "http").map((a) => a.targetPin.trim()),
          );
          const additions = summary.memberSegments
            .filter((seg) => !existingPins.has(seg.pin.trim()))
            .map((seg) => {
              const isAnalog = isAnalogOutputSegment(seg);
              const res = clampPwmResolution(deps.pinsPwmResolution[seg.pin] ?? seg.pwmResolution);
              return {
                actionKind: "segment" as const,
                targetPin: seg.pin.trim(),
                actionOn: true,
                ...(isAnalog ? { analogMode: "set" as const } : {}),
                targetValue: isAnalog ? percentToAnalogDuty(80, res) : null,
              };
            });
          if (additions.length === 0) return macro;
          return { ...macro, actions: [...macro.actions, ...additions] };
        }),
      );
      deps.showToast(
        `${summary.memberCount} خروجی گروه «${group.title}» به دکمهٔ «${source.title}» متصل شد.`,
        "success",
      );
      return true;
    }

    if (source.kind === "voice") {
      deps.setVoiceCommands((prev) =>
        prev.map((cmd) => {
          if (cmd.id !== source.entityId) return cmd;
          const existingPins = new Set(cmd.actions.map((a) => a.targetPin?.trim()).filter(Boolean));
          const additions = summary.memberSegments
            .filter((seg) => !existingPins.has(seg.pin.trim()))
            .map((seg) => ({ targetPin: seg.pin.trim(), actionOn: true }));
          if (additions.length === 0) return cmd;
          return { ...cmd, actions: [...cmd.actions, ...additions] };
        }),
      );
      deps.showToast(
        `${summary.memberCount} خروجی گروه «${group.title}» به فرمان صوتی متصل شد.`,
        "success",
      );
      return true;
    }

    if (source.kind === "automation") {
      deps.setAutomations((prev) =>
        prev.map((auto) => {
          if (auto.id !== source.entityId) return auto;
          const existingPins = new Set(
            auto.actions.map((a) => a.targetPin?.trim()).filter(Boolean),
          );
          const additions = summary.memberSegments
            .filter((seg) => !existingPins.has(seg.pin.trim()))
            .map((seg) => ({ targetPin: seg.pin.trim(), actionOn: true }));
          if (additions.length === 0) return auto;
          return { ...auto, actions: [...auto.actions, ...additions] };
        }),
      );
      deps.showToast(
        `${summary.memberCount} خروجی گروه «${group.title}» به اتوماسیون متصل شد.`,
        "success",
      );
      return true;
    }

    if (source.kind === "lighting") {
      const lightingIds = summary.memberSegments
        .filter((seg) => isLightingOutputSegment(seg))
        .map((seg) => seg.id);
      if (lightingIds.length === 0) {
        deps.showToast("این گروه خروجی روشنایی ندارد.", "warning");
        return false;
      }
      const nextIds = Array.from(
        new Set([...deps.flasher.config.selectedSegmentIds, ...lightingIds]),
      );
      updateFlasherConfig({ selectedSegmentIds: nextIds });
      deps.showToast(
        `${lightingIds.length} چراغ گروه «${group.title}» به رقص نور اضافه شد.`,
        "success",
      );
      return true;
    }
  }

  return false;
}

export function disconnectEasySetupEdge(edge: EasySetupEdge, deps: EasySetupMutationDeps): void {
  if (!edge.deletable) return;

  switch (edge.bindingKind) {
    case "macro_segment":
      deps.setMacros((prev) =>
        prev.map((macro) =>
          macro.id === edge.sourceEntityId && edge.actionIndex !== undefined
            ? {
                ...macro,
                actions: macro.actions.filter((_, idx) => idx !== edge.actionIndex),
              }
            : macro,
        ),
      );
      break;

    case "voice_segment":
    case "voice_macro":
      deps.setVoiceCommands((prev) =>
        prev.map((cmd) =>
          cmd.id === edge.sourceEntityId && edge.actionIndex !== undefined
            ? {
                ...cmd,
                actions: cmd.actions.filter((_, idx) => idx !== edge.actionIndex),
              }
            : cmd,
        ),
      );
      break;

    case "lighting_segment":
      updateFlasherConfig({
        selectedSegmentIds: deps.flasher.config.selectedSegmentIds.filter(
          (id) => id !== edge.targetEntityId,
        ),
      });
      break;

    case "automation_segment":
    case "automation_macro":
      deps.setAutomations((prev) =>
        prev.map((auto) =>
          auto.id === edge.sourceEntityId && edge.actionIndex !== undefined
            ? {
                ...auto,
                actions: auto.actions.filter((_, idx) => idx !== edge.actionIndex),
              }
            : auto,
        ),
      );
      break;

    default:
      return;
  }

  deps.showToast("اتصال قطع شد.", "info");
}
