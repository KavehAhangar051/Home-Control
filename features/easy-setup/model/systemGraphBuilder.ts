import {
  analogDutyToPercent,
  clampAdcResolution,
  clampPwmResolution,
  formatSegmentPinLabel,
  getAdcMaxValue,
  getCompositeDeviceMemberIds,
  isAnalogInputSegment,
  isAnalogOutputSegment,
  isLightingOutputSegment,
  isReadOnlyInputSegment,
} from "@/features/iot";
import { FLASHER_EFFECT_META } from "@/features/lighting";
import { normalizePersianSearch } from "@/lib/persianText";
import type {
  BuildEasySetupGraphInput,
  ConnectPortsDecision,
  EasySetupCanvasLens,
  EasySetupEdge,
  EasySetupGraph,
  EasySetupNode,
  EasySetupNodePosition,
} from "./easySetupTypes";
import { summarizeCustomGroup } from "./easySetupWorkspaceMeta";

const NODE_WIDTH = 264;
const COMPACT_HEIGHT = 116;
const TALL_HEIGHT = 136;
const ROW_GAP = 24;
const START_Y = 36;

export const LIGHTING_STUDIO_NODE_ID = "lighting:studio";
export const SYSTEM_SETTINGS_NODE_ID = "system:settings";

function resolvePos(
  id: string,
  defaultX: number,
  defaultY: number,
  savedPositions: ReadonlyMap<string, EasySetupNodePosition>,
): EasySetupNodePosition {
  const saved = savedPositions.get(id);

  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    return saved;
  }

  return { x: defaultX, y: defaultY };
}

function includesNodeInLens(node: EasySetupNode, lens: EasySetupCanvasLens): boolean {
  switch (lens) {
    case "all":
      return true;
    case "segments":
      return (
        node.kind === "segment_input" ||
        node.kind === "segment_output" ||
        node.kind === "custom_group" ||
        node.kind === "aux_node" ||
        node.kind === "hw_module" ||
        node.kind === "composite_device"
      );
    case "macros":
      return (
        node.kind === "macro" || node.kind === "segment_output" || node.kind === "custom_group"
      );
    case "voice":
      return (
        node.kind === "voice" ||
        node.kind === "macro" ||
        node.kind === "segment_output" ||
        node.kind === "custom_group"
      );
    case "lighting":
      return (
        node.kind === "lighting" ||
        ((node.kind === "segment_output" || node.kind === "custom_group") &&
          Boolean(node.isLighting))
      );
    case "system":
      return (
        node.kind === "system_settings" || node.kind === "automation" || node.kind === "aux_node"
      );
  }
}

export function canConnectEasySetupPorts(
  source: EasySetupNode | undefined,
  target: EasySetupNode | undefined,
): ConnectPortsDecision {
  if (!source || !target) {
    return { ok: false, reason: "گره مبدأ یا مقصد پیدا نشد." };
  }

  if (source.id === target.id) {
    return { ok: false, reason: "نمی‌توانی گره را به خودش وصل کنی." };
  }

  if (!source.hasOutPort || !target.hasInPort) {
    return { ok: false, reason: "این دو پورت را نمی‌توان مستقیم وصل کرد." };
  }

  if (
    source.kind === "macro" &&
    (target.kind === "segment_output" || target.kind === "custom_group")
  ) {
    return { ok: true };
  }

  if (
    source.kind === "voice" &&
    (target.kind === "segment_output" || target.kind === "custom_group" || target.kind === "macro")
  ) {
    return { ok: true };
  }

  if (source.kind === "lighting") {
    if ((target.kind === "segment_output" || target.kind === "custom_group") && target.isLighting) {
      return { ok: true };
    }

    return { ok: false, reason: "رقص نور فقط به خروجی‌ها و گروه‌های روشنایی وصل می‌شود." };
  }

  if (
    source.kind === "automation" &&
    (target.kind === "segment_output" || target.kind === "custom_group" || target.kind === "macro")
  ) {
    return { ok: true };
  }

  return { ok: false, reason: "این نوع اتصال ممکن نیست." };
}

export function buildEasySetupGraph(input: BuildEasySetupGraphInput): EasySetupGraph {
  const allNodes: EasySetupNode[] = [];
  const rawEdges: EasySetupEdge[] = [];

  const segmentByPin = new Map<string, string>();
  const segmentIdToNodeId = new Map<string, string>();

  const activeSegments = input.segments.filter((s) => s.type !== "placeholder");
  const inputSegments = activeSegments.filter(isReadOnlyInputSegment);
  const outputSegments = activeSegments.filter((s) => !isReadOnlyInputSegment(s));

  let colRightY = START_Y;
  let colMiddleY = START_Y;
  let colLeftY = START_Y;

  const colRightX = 760;
  const colMiddleX = 410;
  const colLeftX = 48;

  for (const macro of input.macros) {
    const id = `macro:${macro.id}`;
    const pos = resolvePos(id, colRightX, colRightY, input.savedPositions);
    colRightY += COMPACT_HEIGHT + ROW_GAP;

    allNodes.push({
      id,
      kind: "macro",
      entityId: macro.id,
      title: macro.title,
      subtitle: macro.actions.length > 0 ? `${macro.actions.length} عملیات` : "بدون عملیات",
      code: "دکمه",
      ...(macro.icon ? { icon: macro.icon } : {}),
      tone: "accent",
      active: false,
      hasInPort: true,
      hasOutPort: true,
      inPortLabel: "ورود",
      outPortLabel: "اجرا",
      x: pos.x,
      y: pos.y,
      width: NODE_WIDTH,
      height: COMPACT_HEIGHT,
      actionCount: macro.actions.length,
    });
  }

  for (const voice of input.voiceCommands) {
    const id = `voice:${voice.id}`;
    const pos = resolvePos(id, colRightX, colRightY, input.savedPositions);
    colRightY += COMPACT_HEIGHT + ROW_GAP;

    allNodes.push({
      id,
      kind: "voice",
      entityId: voice.id,
      title: `«${voice.phrase}»`,
      subtitle: `${voice.matchingMode === "exact" ? "تطابق دقیق" : "تطابق معنایی"} · ${voice.actions.length > 0 ? `${voice.actions.length} عملیات` : "بدون عملیات"}`,
      code: "صدا",
      tone: "success",
      active: false,
      hasInPort: false,
      hasOutPort: true,
      outPortLabel: "فرمان",
      x: pos.x,
      y: pos.y,
      width: NODE_WIDTH,
      height: COMPACT_HEIGHT,
      actionCount: voice.actions.length,
    });
  }

  for (const automation of input.automations) {
    const id = `automation:${automation.id}`;
    const pos = resolvePos(id, colRightX, colRightY, input.savedPositions);
    colRightY += COMPACT_HEIGHT + ROW_GAP;

    allNodes.push({
      id,
      kind: "automation",
      entityId: automation.id,
      title: automation.title,
      subtitle: `ساعت ${automation.time} · ${automation.actions.length > 0 ? `${automation.actions.length} عملیات` : "بدون عملیات"}`,
      code: "زمان",
      tone: automation.enabled ? "success" : "neutral",
      active: automation.enabled,
      hasInPort: false,
      hasOutPort: true,
      outPortLabel: "اجرا",
      x: pos.x,
      y: pos.y,
      width: NODE_WIDTH,
      height: COMPACT_HEIGHT,
      actionCount: automation.actions.length,
    });
  }

  const sysPos = resolvePos(SYSTEM_SETTINGS_NODE_ID, colRightX, colRightY, input.savedPositions);

  allNodes.push({
    id: SYSTEM_SETTINGS_NODE_ID,
    kind: "system_settings",
    entityId: "system",
    title: "تنظیمات سیستم",
    subtitle: "عنوان، تم، نمایش و همگام‌سازی",
    code: "سیستم",
    tone: "neutral",
    active: false,
    hasInPort: false,
    hasOutPort: false,
    x: sysPos.x,
    y: sysPos.y,
    width: NODE_WIDTH,
    height: COMPACT_HEIGHT,
  });

  // Middle column: Lighting Studio, Input Segments, Composite Devices
  const lightingMeta = FLASHER_EFFECT_META.find((e) => e.id === input.flasher.config.effectId);
  const lightingPos = resolvePos(
    LIGHTING_STUDIO_NODE_ID,
    colMiddleX,
    colMiddleY,
    input.savedPositions,
  );
  colMiddleY += TALL_HEIGHT + ROW_GAP;

  allNodes.push({
    id: LIGHTING_STUDIO_NODE_ID,
    kind: "lighting",
    entityId: "lighting",
    title: "استودیوی رقص نور",
    subtitle: `${lightingMeta?.title ?? input.flasher.config.effectId} · ${input.flasher.config.minPercent}–${input.flasher.config.maxPercent}%`,
    code: input.flasher.isRunning ? "در حال پخش" : "افکت",
    tone: input.flasher.isRunning ? "success" : "warning",
    active: input.flasher.isRunning,
    hasInPort: false,
    hasOutPort: true,
    outPortLabel: "چراغ‌ها",
    x: lightingPos.x,
    y: lightingPos.y,
    width: NODE_WIDTH,
    height: TALL_HEIGHT,
    actionCount: input.flasher.config.selectedSegmentIds.length,
  });

  for (const seg of inputSegments) {
    const id = `segment:${seg.id}`;
    segmentByPin.set(seg.pin.trim(), id);
    segmentIdToNodeId.set(seg.id, id);

    const isAnalog = isAnalogInputSegment(seg);
    const livePinOn = input.pinsState.get(seg.pin) ?? Boolean(seg.state);
    const liveAnalog = input.pinsAnalog.get(seg.pin) ?? seg.analogValue ?? 0;
    const maxAdc = getAdcMaxValue(clampAdcResolution(seg.adcResolution));
    const rangeCount = seg.rule?.analogRanges?.length ?? 0;

    const ruleCount = isAnalog
      ? rangeCount
      : (seg.rule?.highActions?.length ?? 0) + (seg.rule?.lowActions?.length ?? 0);

    const pos = resolvePos(id, colMiddleX, colMiddleY, input.savedPositions);
    colMiddleY += TALL_HEIGHT + ROW_GAP;

    allNodes.push({
      id,
      kind: "segment_input",
      entityId: seg.id,
      title: seg.title,
      subtitle: isAnalog
        ? `${formatSegmentPinLabel(seg)} · ${liveAnalog}/${maxAdc} · ${rangeCount > 0 ? `${rangeCount} بازه` : "بدون بازه"}`
        : `${formatSegmentPinLabel(seg)} · ${ruleCount > 0 ? `${ruleCount} شرط برد` : "بدون شرط"}`,
      code: isAnalog ? "آنالوگ" : "دیجیتال",
      tone: livePinOn ? "success" : "accent",
      active: livePinOn,
      hasInPort: false,
      hasOutPort: true,
      outPortLabel: "شرط برد",
      x: pos.x,
      y: pos.y,
      width: NODE_WIDTH,
      height: TALL_HEIGHT,
      pin: seg.pin,
      isAnalog,
      actionCount: ruleCount,
    });
  }

  for (const device of input.compositeDevices) {
    const id = `composite:${device.id}`;
    const pos = resolvePos(id, colMiddleX, colMiddleY, input.savedPositions);
    colMiddleY += COMPACT_HEIGHT + ROW_GAP;

    allNodes.push({
      id,
      kind: "composite_device",
      entityId: device.id,
      title: device.title,
      subtitle: `گروه ${device.group || "عمومی"}`,
      code: "ترکیبی",
      tone: "accent",
      active: false,
      hasInPort: false,
      hasOutPort: true,
      outPortLabel: "اعضا",
      x: pos.x,
      y: pos.y,
      width: NODE_WIDTH,
      height: COMPACT_HEIGHT,
    });
  }

  for (const group of input.customGroups ?? []) {
    const id = `cgroup:${group.id}`;
    const summary = summarizeCustomGroup(group, input.segments, input.pinsState);
    const pos = resolvePos(id, colMiddleX, colMiddleY, input.savedPositions);
    colMiddleY += TALL_HEIGHT + ROW_GAP;

    const kindLabel =
      summary.memberCount === 0 ? "خالی" : summary.allDigital ? "دیجیتال" : "ترکیبی";

    allNodes.push({
      id,
      kind: "custom_group",
      entityId: group.id,
      title: group.title,
      subtitle:
        summary.memberCount > 0
          ? `${summary.memberCount} خروجی · ${summary.activeCount} روشن`
          : "بدون خروجی",
      code: kindLabel,
      tone: summary.activeCount > 0 ? "success" : "warning",
      active: summary.activeCount > 0,
      hasInPort: true,
      hasOutPort: true,
      inPortLabel: "فرمان",
      outPortLabel: "اعضا",
      x: pos.x,
      y: pos.y,
      width: NODE_WIDTH,
      height: TALL_HEIGHT,
      isLighting: summary.hasAnyLighting,
      allDigital: summary.allDigital,
      memberCount: summary.memberCount,
      memberActiveCount: summary.activeCount,
      groupColor: group.color,
    });
  }

  // Left column: Output Segments, Aux Nodes, HW Modules
  for (const seg of outputSegments) {
    const id = `segment:${seg.id}`;
    segmentByPin.set(seg.pin.trim(), id);
    segmentIdToNodeId.set(seg.id, id);

    const isAnalog = isAnalogOutputSegment(seg);
    const isLight = isLightingOutputSegment(seg);
    const isPinOn = input.pinsState.get(seg.pin) ?? Boolean(seg.state);
    const analogVal = input.pinsAnalog.get(seg.pin) ?? seg.analogValue ?? 0;
    const analogPercent = isAnalog
      ? Math.round(analogDutyToPercent(analogVal, clampPwmResolution(seg.pwmResolution)))
      : 0;

    const pos = resolvePos(id, colLeftX, colLeftY, input.savedPositions);
    colLeftY += TALL_HEIGHT + ROW_GAP;

    allNodes.push({
      id,
      kind: "segment_output",
      entityId: seg.id,
      title: seg.title,
      subtitle: `${formatSegmentPinLabel(seg)}${isAnalog ? ` · ${analogPercent}%` : ""}`,
      code: isLight ? "نور" : isAnalog ? "PWM" : "خروجی",
      tone: isPinOn ? "success" : "neutral",
      active: isPinOn,
      hasInPort: true,
      hasOutPort: false,
      inPortLabel: "فرمان",
      x: pos.x,
      y: pos.y,
      width: NODE_WIDTH,
      height: TALL_HEIGHT,
      pin: seg.pin,
      isAnalog,
      isLighting: isLight,
    });
  }

  for (const aux of input.auxNodes) {
    const id = `aux:${aux.nodeId}`;
    const pos = resolvePos(id, colLeftX, colLeftY, input.savedPositions);
    colLeftY += COMPACT_HEIGHT + ROW_GAP;

    allNodes.push({
      id,
      kind: "aux_node",
      entityId: String(aux.nodeId),
      title: aux.name,
      subtitle: `${aux.mac} · ${aux.online ? "آنلاین" : "آفلاین"}`,
      code: `ESP#${aux.nodeId}`,
      tone: aux.online ? "success" : "warning",
      active: Boolean(aux.online),
      hasInPort: false,
      hasOutPort: true,
      outPortLabel: "مجازی",
      x: pos.x,
      y: pos.y,
      width: NODE_WIDTH,
      height: COMPACT_HEIGHT,
    });
  }

  for (const hw of input.hwModules) {
    const id = `hw:${hw.id}`;
    const pos = resolvePos(id, colLeftX, colLeftY, input.savedPositions);
    colLeftY += COMPACT_HEIGHT + ROW_GAP;

    allNodes.push({
      id,
      kind: "hw_module",
      entityId: hw.id,
      title: hw.title,
      subtitle: `${hw.channelCount} کانال · ${hw.chipCount} تراشه`,
      code: `MOD#${hw.moduleId}`,
      tone: "accent",
      active: true,
      hasInPort: false,
      hasOutPort: true,
      outPortLabel: "کانال",
      x: pos.x,
      y: pos.y,
      width: NODE_WIDTH,
      height: COMPACT_HEIGHT,
    });
  }

  // Edges: Macros -> Output Segments
  for (const macro of input.macros) {
    macro.actions.forEach((act, idx) => {
      if (act.actionKind === "http") return;

      const targetId = segmentByPin.get(act.targetPin.trim());

      if (!targetId) return;

      rawEdges.push({
        id: `e:macro:${macro.id}:${idx}:${targetId}`,
        sourceNodeId: `macro:${macro.id}`,
        targetNodeId: targetId,
        bindingKind: "macro_segment",
        label: act.actionOn ? "روشن" : "خاموش",
        active: false,
        deletable: true,
        sourceEntityId: macro.id,
        targetEntityId: act.targetPin.trim(),
        actionIndex: idx,
      });
    });
  }

  // Edges: Voice -> Segments / Macros
  for (const voice of input.voiceCommands) {
    voice.actions.forEach((act, idx) => {
      if (act.targetMacro) {
        const macroTargetId = `macro:${act.targetMacro}`;

        rawEdges.push({
          id: `e:voice:${voice.id}:m:${idx}:${macroTargetId}`,
          sourceNodeId: `voice:${voice.id}`,
          targetNodeId: macroTargetId,
          bindingKind: "voice_macro",
          label: "دکمه",
          active: false,
          deletable: true,
          sourceEntityId: voice.id,
          targetEntityId: act.targetMacro,
          actionIndex: idx,
        });

        return;
      }

      if (act.targetPin) {
        const segTargetId = segmentByPin.get(act.targetPin.trim());

        if (!segTargetId) return;

        rawEdges.push({
          id: `e:voice:${voice.id}:p:${idx}:${segTargetId}`,
          sourceNodeId: `voice:${voice.id}`,
          targetNodeId: segTargetId,
          bindingKind: "voice_segment",
          label: act.actionOn === false ? "خاموش" : "روشن",
          active: false,
          deletable: true,
          sourceEntityId: voice.id,
          targetEntityId: act.targetPin.trim(),
          actionIndex: idx,
        });
      }
    });
  }

  // Edges: Lighting Studio -> Lighting Segments
  for (const segId of input.flasher.config.selectedSegmentIds) {
    const targetNodeId = segmentIdToNodeId.get(segId);

    if (!targetNodeId) continue;

    rawEdges.push({
      id: `e:lighting:${segId}`,
      sourceNodeId: LIGHTING_STUDIO_NODE_ID,
      targetNodeId,
      bindingKind: "lighting_segment",
      label: input.flasher.isRunning ? "در حال پخش" : "افکت",
      active: input.flasher.isRunning,
      deletable: true,
      sourceEntityId: "lighting",
      targetEntityId: segId,
    });
  }

  // Edges: Automations -> Segments / Macros
  for (const automation of input.automations) {
    automation.actions.forEach((act, idx) => {
      if (act.targetMacro) {
        rawEdges.push({
          id: `e:auto:${automation.id}:m:${idx}`,
          sourceNodeId: `automation:${automation.id}`,
          targetNodeId: `macro:${act.targetMacro}`,
          bindingKind: "automation_macro",
          label: "دکمه",
          active: automation.enabled,
          deletable: true,
          sourceEntityId: automation.id,
          targetEntityId: act.targetMacro,
          actionIndex: idx,
        });

        return;
      }

      if (act.targetPin) {
        const targetId = segmentByPin.get(act.targetPin.trim());

        if (!targetId) return;

        rawEdges.push({
          id: `e:auto:${automation.id}:p:${idx}`,
          sourceNodeId: `automation:${automation.id}`,
          targetNodeId: targetId,
          bindingKind: "automation_segment",
          label: act.actionOn === false ? "خاموش" : "روشن",
          active: automation.enabled,
          deletable: true,
          sourceEntityId: automation.id,
          targetEntityId: act.targetPin.trim(),
          actionIndex: idx,
        });
      }
    });
  }

  // Edges: Board Input Rules -> Target Outputs
  for (const seg of inputSegments) {
    const sourceNodeId = `segment:${seg.id}`;
    const targetPins = new Set<string>();

    for (const act of seg.rule?.highActions ?? []) {
      if (act.actionKind !== "http" && act.targetPin.trim()) targetPins.add(act.targetPin.trim());
    }

    for (const act of seg.rule?.lowActions ?? []) {
      if (act.actionKind !== "http" && act.targetPin.trim()) targetPins.add(act.targetPin.trim());
    }

    for (const range of seg.rule?.analogRanges ?? []) {
      for (const act of range.onEnterActions ?? []) {
        if (act.actionKind !== "http" && act.targetPin.trim()) targetPins.add(act.targetPin.trim());
      }

      for (const act of range.onExitActions ?? []) {
        if (act.actionKind !== "http" && act.targetPin.trim()) targetPins.add(act.targetPin.trim());
      }

      for (const prop of range.proportionalActions ?? []) {
        if (prop.targetPin.trim()) targetPins.add(prop.targetPin.trim());
      }
    }

    for (const pin of targetPins) {
      const targetNodeId = segmentByPin.get(pin);

      if (!targetNodeId || targetNodeId === sourceNodeId) continue;

      rawEdges.push({
        id: `e:board:${seg.id}:${pin}`,
        sourceNodeId,
        targetNodeId,
        bindingKind: "board_rule",
        label: "شرط برد",
        active: true,
        deletable: false,
        sourceEntityId: seg.id,
        targetEntityId: pin,
      });
    }
  }

  // Edges: Infrastructure links (Aux, HwModule, Composite -> Segments)
  for (const seg of activeSegments) {
    const segNodeId = `segment:${seg.id}`;

    if (seg.isVirtual && seg.nodeId !== undefined) {
      rawEdges.push({
        id: `e:aux:${seg.nodeId}:${seg.id}`,
        sourceNodeId: `aux:${seg.nodeId}`,
        targetNodeId: segNodeId,
        bindingKind: "aux_segment",
        active: false,
        deletable: false,
        sourceEntityId: String(seg.nodeId),
        targetEntityId: seg.id,
      });
    }

    if (seg.moduleId !== undefined) {
      const matchedHw = input.hwModules.find((m) => m.moduleId === seg.moduleId);

      if (matchedHw) {
        rawEdges.push({
          id: `e:hw:${matchedHw.id}:${seg.id}`,
          sourceNodeId: `hw:${matchedHw.id}`,
          targetNodeId: segNodeId,
          bindingKind: "hw_segment",
          active: false,
          deletable: false,
          sourceEntityId: matchedHw.id,
          targetEntityId: seg.id,
        });
      }
    }
  }

  for (const device of input.compositeDevices) {
    const memberIds = getCompositeDeviceMemberIds(device);

    for (const memberId of memberIds) {
      const targetNodeId = segmentIdToNodeId.get(memberId);

      if (!targetNodeId) continue;

      rawEdges.push({
        id: `e:comp:${device.id}:${memberId}`,
        sourceNodeId: `composite:${device.id}`,
        targetNodeId,
        bindingKind: "composite_segment",
        active: false,
        deletable: false,
        sourceEntityId: device.id,
        targetEntityId: memberId,
      });
    }
  }

  for (const group of input.customGroups ?? []) {
    const summary = summarizeCustomGroup(group, input.segments, input.pinsState);
    for (const seg of summary.memberSegments) {
      const targetNodeId = segmentIdToNodeId.get(seg.id);
      if (!targetNodeId) continue;

      const isOn = input.pinsState.get(seg.pin) ?? Boolean(seg.state);
      rawEdges.push({
        id: `e:cgroup:${group.id}:${seg.id}`,
        sourceNodeId: `cgroup:${group.id}`,
        targetNodeId,
        bindingKind: "custom_group_segment",
        active: isOn,
        deletable: false,
        sourceEntityId: group.id,
        targetEntityId: seg.id,
      });
    }
  }

  const trimmedQuery = normalizePersianSearch(input.searchQuery ?? "");

  const lensNodes: EasySetupNode[] = [];

  for (const node of allNodes) {
    if (!includesNodeInLens(node, input.lens)) continue;

    if (
      trimmedQuery &&
      !normalizePersianSearch(node.title).includes(trimmedQuery) &&
      !normalizePersianSearch(node.subtitle).includes(trimmedQuery) &&
      !normalizePersianSearch(node.code).includes(trimmedQuery)
    ) {
      continue;
    }

    lensNodes.push(node);
  }

  const visibleIds = new Set(lensNodes.map((n) => n.id));

  const visibleEdges = rawEdges.filter(
    (edge) => visibleIds.has(edge.sourceNodeId) && visibleIds.has(edge.targetNodeId),
  );

  // Re-pack nodes cleanly into non-overlapping columns when viewing a filtered lens
  if (input.lens !== "all" || trimmedQuery) {
    const colOffsets = new Map<number, number>();

    for (const node of lensNodes) {
      if (input.savedPositions.has(node.id)) continue;

      const colKey = Math.round(node.x / 100);
      const nextY = colOffsets.get(colKey) ?? START_Y;
      node.y = nextY;
      colOffsets.set(colKey, nextY + node.height + ROW_GAP);
    }
  }

  return { nodes: lensNodes, edges: visibleEdges };
}
