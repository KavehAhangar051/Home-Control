import type { AuxNodeConfig, CompositeDevice, Segment } from "@/features/iot/hooks/store/types";
import {
  analogInputRawToDisplayValue,
  clampAdcResolution,
  getAdcMaxValue,
  isAnalogInputSegment,
} from "@/features/iot/utils/analogInput";

export type CompositeMemberHealthStatus = "ok" | "missing" | "unconfigured" | "offline" | "invalid";

export type CompositeHealthTone = "ok" | "warning" | "error";

export interface CompositeMemberHealthItem {
  roleKey: string;
  roleLabel: string;
  segmentId: string;
  segmentTitle: string;
  pinLabel: string;
  status: CompositeMemberHealthStatus;
  tone: CompositeHealthTone;
  statusLabel: string;
  detail: string;
}

export interface CompositeDeviceHealthSummary {
  overallStatus: CompositeHealthTone;
  totalCount: number;
  healthyCount: number;
  unhealthyCount: number;
  needsReconfiguration: boolean;
  headline: string;
  members: CompositeMemberHealthItem[];
}

interface MemberSlotSpec {
  roleKey: string;
  roleLabel: string;
  segmentId: string;
  slotKind: "thermostat_sensor" | "door_sensor" | "output" | "rgb_channel" | "bundle_member";
}

function collectCompositeMemberSlots(
  device: CompositeDevice,
  segmentsById: ReadonlyMap<string, Segment>,
): MemberSlotSpec[] {
  if (device.kind === "thermostat") {
    const slots: MemberSlotSpec[] = [
      {
        roleKey: "sensor",
        roleLabel: "سنسور دما",
        segmentId: device.thermostat.sensorSegmentId,
        slotKind: "thermostat_sensor",
      },
    ];

    for (let i = 0; i < device.thermostat.outputs.length; i++) {
      const binding = device.thermostat.outputs[i];
      if (!binding) continue;

      slots.push({
        roleKey: `output-${i}-${binding.segmentId}`,
        roleLabel: binding.role === "heating" ? "خروجی گرمایش" : "خروجی سرمایش",
        segmentId: binding.segmentId,
        slotKind: "output",
      });
    }

    return slots;
  }

  if (device.kind === "smart_door") {
    const slots: MemberSlotSpec[] = [
      {
        roleKey: "sensor",
        roleLabel: "سنسور وضعیت در",
        segmentId: device.smartDoor.sensorSegmentId,
        slotKind: "door_sensor",
      },
      {
        roleKey: "control",
        roleLabel: "رله فرمان در",
        segmentId: device.smartDoor.controlSegmentId,
        slotKind: "output",
      },
    ];

    if (device.smartDoor.lockSegmentId) {
      slots.push({
        roleKey: "lock",
        roleLabel: "قفل برقی",
        segmentId: device.smartDoor.lockSegmentId,
        slotKind: "output",
      });
    }

    return slots;
  }

  if (device.kind === "rgb_controller") {
    const slots: MemberSlotSpec[] = [
      {
        roleKey: "red",
        roleLabel: "کانال قرمز",
        segmentId: device.rgbController.redSegmentId,
        slotKind: "rgb_channel",
      },
      {
        roleKey: "green",
        roleLabel: "کانال سبز",
        segmentId: device.rgbController.greenSegmentId,
        slotKind: "rgb_channel",
      },
      {
        roleKey: "blue",
        roleLabel: "کانال آبی",
        segmentId: device.rgbController.blueSegmentId,
        slotKind: "rgb_channel",
      },
    ];

    if (device.rgbController.whiteSegmentId) {
      slots.push({
        roleKey: "white",
        roleLabel: "کانال سفید",
        segmentId: device.rgbController.whiteSegmentId,
        slotKind: "rgb_channel",
      });
    }

    return slots;
  }

  return device.customBundle.memberSegmentIds.map((segId, index) => {
    const seg = segmentsById.get(segId);

    return {
      roleKey: `member-${index}-${segId}`,
      roleLabel: seg?.title.trim() || `عضو ${index + 1}`,
      segmentId: segId,
      slotKind: "bundle_member" as const,
    };
  });
}

function readThermostatCelsius(segment: Segment, raw: number): number {
  const resolution = clampAdcResolution(segment.adcResolution);

  const interpretation =
    segment.analogInterpretation?.model === "lm35"
      ? segment.analogInterpretation
      : {
          model: "lm35" as const,
          displayMode: "text" as const,
          gaugeTitle: "Cabin",
          gaugeUnit: "°C",
          gaugeDecimals: 1,
          gaugeStartAngle: 40,
          gaugeEndAngle: 320,
          gaugeTickCount: 60,
          gaugeRange: { min: 0, max: 100, cutoffs: [] },
          lm35Calibration: {
            rawAt0C: 0,
            rawAt100C: Math.max(1, Math.round((getAdcMaxValue(resolution) * 1000) / 3100)),
            points: [],
            applied: null,
          },
        };

  return analogInputRawToDisplayValue(raw, interpretation, resolution);
}

/**
 * Evaluates per-member connectivity, existence, configuration, and telemetry validity
 * across all four composite device kinds so hidden or broken sub-components are always clear.
 */
export function evaluateCompositeDeviceHealth(params: {
  device: CompositeDevice;
  segmentsById: ReadonlyMap<string, Segment>;
  pinsAnalogValue?: Readonly<Record<string, number>>;
  auxNodes?: readonly AuxNodeConfig[];
  hasReceivedMqttStatus?: boolean;
  isMqttDeviceOnline?: boolean;
  isLocalWebSocketConnected?: boolean;
}): CompositeDeviceHealthSummary {
  const {
    device,
    segmentsById,
    pinsAnalogValue = {},
    auxNodes = [],
    hasReceivedMqttStatus = false,
    isMqttDeviceOnline = false,
    isLocalWebSocketConnected = false,
  } = params;

  const slots = collectCompositeMemberSlots(device, segmentsById);
  const auxNodesById = new Map(auxNodes.map((node) => [node.nodeId, node]));
  const isHubOffline = hasReceivedMqttStatus && !isMqttDeviceOnline && !isLocalWebSocketConnected;
  const isHubConnected = isMqttDeviceOnline || isLocalWebSocketConnected;

  const members: CompositeMemberHealthItem[] = [];

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (!slot) continue;
    const seg = segmentsById.get(slot.segmentId);

    if (!seg) {
      members.push({
        roleKey: slot.roleKey,
        roleLabel: slot.roleLabel,
        segmentId: slot.segmentId,
        segmentTitle: "قطعه ناموجود",
        pinLabel: "",
        status: "missing",
        tone: "error",
        statusLabel: "یافت نشد",
        detail: "این قطعه حذف شده یا دیگر در سیستم تعریف نشده است.",
      });

      continue;
    }

    const segmentTitle = seg.title.trim() || slot.roleLabel;
    const pin = seg.pin?.trim() ?? "";

    if (!pin) {
      members.push({
        roleKey: slot.roleKey,
        roleLabel: slot.roleLabel,
        segmentId: seg.id,
        segmentTitle,
        pinLabel: "",
        status: "unconfigured",
        tone: "error",
        statusLabel: "بدون پین",
        detail: "پایه سخت‌افزاری برای این عضو مشخص نشده است.",
      });

      continue;
    }

    if (slot.slotKind === "thermostat_sensor" && !isAnalogInputSegment(seg)) {
      members.push({
        roleKey: slot.roleKey,
        roleLabel: slot.roleLabel,
        segmentId: seg.id,
        segmentTitle,
        pinLabel: `پین ${pin}`,
        status: "unconfigured",
        tone: "error",
        statusLabel: "نوع نامعتبر",
        detail: "سنسور ترموستات باید از نوع ورودی آنالوگ باشد.",
      });

      continue;
    }

    if (seg.isVirtual && seg.nodeId !== undefined) {
      const auxNode = auxNodesById.get(seg.nodeId);

      if (!auxNode || auxNode.online === false) {
        members.push({
          roleKey: slot.roleKey,
          roleLabel: slot.roleLabel,
          segmentId: seg.id,
          segmentTitle,
          pinLabel: `پین ${pin}`,
          status: "offline",
          tone: "warning",
          statusLabel: "نود آفلاین",
          detail: auxNode
            ? `ارتباط نود کمکی «${auxNode.name}» قطع است.`
            : `نود کمکی شماره ${seg.nodeId} متصل نیست.`,
        });

        continue;
      }
    }

    if (isAnalogInputSegment(seg)) {
      const raw = pinsAnalogValue[pin] ?? seg.analogValue;
      const resolution = clampAdcResolution(seg.adcResolution);
      const maxAdc = getAdcMaxValue(resolution);

      if (raw !== undefined) {
        if (!Number.isFinite(raw) || raw < 0 || raw > maxAdc) {
          members.push({
            roleKey: slot.roleKey,
            roleLabel: slot.roleLabel,
            segmentId: seg.id,
            segmentTitle,
            pinLabel: `پین ${pin}`,
            status: "invalid",
            tone: "error",
            statusLabel: "مقدار نامعتبر",
            detail: `مقدار دریافتی سنسور خارج از بازه مجاز (0 تا ${maxAdc}) است.`,
          });

          continue;
        }

        if (slot.slotKind === "thermostat_sensor") {
          const tempC = readThermostatCelsius(seg, raw);

          if (!Number.isFinite(tempC) || tempC < -40 || tempC > 150) {
            members.push({
              roleKey: slot.roleKey,
              roleLabel: slot.roleLabel,
              segmentId: seg.id,
              segmentTitle,
              pinLabel: `پین ${pin}`,
              status: "invalid",
              tone: "error",
              statusLabel: "دمای نامعتبر",
              detail: "دمای خوانده‌شده از سنسور قابل استناد نیست.",
            });

            continue;
          }

          if (isHubOffline && !seg.isVirtual) {
            members.push({
              roleKey: slot.roleKey,
              roleLabel: slot.roleLabel,
              segmentId: seg.id,
              segmentTitle,
              pinLabel: `پین ${pin}`,
              status: "offline",
              tone: "warning",
              statusLabel: "برد آفلاین",
              detail: "ارتباط با برد مرکزی برقرار نیست؛ آخرین داده ممکن است قدیمی باشد.",
            });

            continue;
          }

          members.push({
            roleKey: slot.roleKey,
            roleLabel: slot.roleLabel,
            segmentId: seg.id,
            segmentTitle,
            pinLabel: `پین ${pin}`,
            status: "ok",
            tone: "ok",
            statusLabel: "سالم",
            detail: `${(Math.round(tempC * 10) / 10).toFixed(1)}°C`,
          });

          continue;
        }
      } else if (isHubOffline && !seg.isVirtual) {
        members.push({
          roleKey: slot.roleKey,
          roleLabel: slot.roleLabel,
          segmentId: seg.id,
          segmentTitle,
          pinLabel: `پین ${pin}`,
          status: "offline",
          tone: "warning",
          statusLabel: "برد آفلاین",
          detail: "ارتباط با برد مرکزی برقرار نیست و خوانشی دریافت نشده است.",
        });

        continue;
      } else if (isHubConnected || seg.isVirtual) {
        members.push({
          roleKey: slot.roleKey,
          roleLabel: slot.roleLabel,
          segmentId: seg.id,
          segmentTitle,
          pinLabel: `پین ${pin}`,
          status: "invalid",
          tone: "error",
          statusLabel: "بدون خوانش",
          detail: "داده معتبری از این سنسور دریافت نشده است.",
        });

        continue;
      }
    }

    if (isHubOffline && !seg.isVirtual) {
      members.push({
        roleKey: slot.roleKey,
        roleLabel: slot.roleLabel,
        segmentId: seg.id,
        segmentTitle,
        pinLabel: `پین ${pin}`,
        status: "offline",
        tone: "warning",
        statusLabel: "برد آفلاین",
        detail: "ارتباط با برد مرکزی ESP32 قطع است.",
      });

      continue;
    }

    members.push({
      roleKey: slot.roleKey,
      roleLabel: slot.roleLabel,
      segmentId: seg.id,
      segmentTitle,
      pinLabel: `پین ${pin}`,
      status: "ok",
      tone: "ok",
      statusLabel: "سالم",
      detail: `پین ${pin}`,
    });
  }

  const unhealthyMembers = members.filter((member) => member.status !== "ok");
  const healthyCount = members.length - unhealthyMembers.length;
  const unhealthyCount = unhealthyMembers.length;
  const hasError = unhealthyMembers.some((member) => member.tone === "error");
  const hasWarning = unhealthyMembers.some((member) => member.tone === "warning");
  const overallStatus: CompositeHealthTone = hasError ? "error" : hasWarning ? "warning" : "ok";

  const needsReconfiguration = unhealthyMembers.some(
    (member) => member.status === "missing" || member.status === "unconfigured",
  );

  let headline: string;

  if (unhealthyCount === 0) {
    headline = `سلامت اعضا: ${healthyCount}/${members.length} سالم`;
  } else if (unhealthyCount === 1) {
    const fault = unhealthyMembers[0]!;

    headline =
      fault.status === "missing" || fault.roleLabel === fault.segmentTitle
        ? `مشکل در ${fault.roleLabel}: ${fault.statusLabel}`
        : `مشکل در ${fault.roleLabel} (${fault.segmentTitle}): ${fault.statusLabel}`;
  } else {
    headline = `${unhealthyCount} عضو نیاز به بررسی دارد`;
  }

  return {
    overallStatus,
    totalCount: members.length,
    healthyCount,
    unhealthyCount,
    needsReconfiguration,
    headline,
    members,
  };
}
