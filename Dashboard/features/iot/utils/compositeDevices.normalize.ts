import type {
  CompositeDevice,
  RgbControllerCompositeDevice,
  SmartDoorCompositeDevice,
  ThermostatCompositeDevice,
  ThermostatMode,
  ThermostatOutputBinding,
} from "@/features/iot/services/config/types";
import {
  isJsonBoolean,
  isJsonNumber,
  isJsonObject,
  isJsonString,
  type JsonValue,
} from "@/lib/json";
import {
  DEFAULT_RGB_HEX,
  DEFAULT_THERMOSTAT_HYSTERESIS_C,
  DEFAULT_THERMOSTAT_TARGET_C,
  HEX_COLOR_RE,
  MAX_COMPOSITE_DEVICES,
  MAX_COMPOSITE_TITLE_LENGTH,
  MAX_CUSTOM_BUNDLE_MEMBERS,
  MAX_THERMOSTAT_HYSTERESIS_C,
  MAX_THERMOSTAT_OUTPUTS,
  MAX_THERMOSTAT_TARGET_C,
  MIN_THERMOSTAT_HYSTERESIS_C,
  MIN_THERMOSTAT_TARGET_C,
} from "./compositeDevices.constants";
import { getCompositeDeviceKindMeta } from "./compositeDevices.meta";

/** Clamps thermostat setpoint to `5..45°C` rounded to the nearest `0.5°C`. */
export function clampThermostatTargetC(value?: number | null): number {
  if (value === undefined || value === null || !Number.isFinite(value)) {
    return DEFAULT_THERMOSTAT_TARGET_C;
  }

  const clamped = Math.min(MAX_THERMOSTAT_TARGET_C, Math.max(MIN_THERMOSTAT_TARGET_C, value));

  return Math.round(clamped * 2) / 2;
}

/** Clamps thermostat hysteresis deadband to `0.5..5°C` rounded to the nearest `0.5°C`. */
function clampThermostatHysteresisC(value?: number | null): number {
  if (value === undefined || value === null || !Number.isFinite(value)) {
    return DEFAULT_THERMOSTAT_HYSTERESIS_C;
  }

  const clamped = Math.min(
    MAX_THERMOSTAT_HYSTERESIS_C,
    Math.max(MIN_THERMOSTAT_HYSTERESIS_C, value),
  );

  return Math.round(clamped * 2) / 2;
}

/** Normalizes a `#RRGGBB` color string into uppercase `#RRGGBB`, or returns `fallback`. */
export function normalizeHexColor(raw?: string | null, fallback = DEFAULT_RGB_HEX): string {
  if (!isJsonString(raw)) return fallback;

  const trimmed = raw.trim();

  if (!HEX_COLOR_RE.test(trimmed)) return fallback;

  const bare = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;

  return `#${bare.toUpperCase()}`;
}

export function resolveCompositeGroupName(raw?: string | null): string {
  const trimmed = isJsonString(raw) ? raw.trim() : "";

  return trimmed.length > 0 ? trimmed : "Test";
}

function normalizeThermostatMode(raw?: string | null): ThermostatMode {
  if (raw === "heat" || raw === "cool" || raw === "off" || raw === "auto") {
    return raw;
  }

  return "auto";
}

function normalizeThermostatOutputs(
  rawOutputs: JsonValue | readonly ThermostatOutputBinding[] | undefined,
): ThermostatOutputBinding[] {
  if (!Array.isArray(rawOutputs)) return [];

  const seen = new Set<string>();
  const out: ThermostatOutputBinding[] = [];

  for (let i = 0; i < rawOutputs.length && out.length < MAX_THERMOSTAT_OUTPUTS; i++) {
    const item = rawOutputs[i];

    if (!isJsonObject(item) || !isJsonString(item["segmentId"])) continue;

    const segmentId = item["segmentId"].trim();

    if (!segmentId || seen.has(segmentId)) continue;

    seen.add(segmentId);
    out.push({
      segmentId,
      role: item["role"] === "cooling" ? "cooling" : "heating",
    });
  }

  return out;
}

function normalizeStringIdList(
  raw: JsonValue | readonly string[] | undefined,
  maxCount: number,
): string[] {
  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  const out: string[] = [];

  for (let i = 0; i < raw.length && out.length < maxCount; i++) {
    const item = raw[i];

    if (!isJsonString(item)) continue;

    const id = item.trim();

    if (!id || seen.has(id)) continue;

    seen.add(id);
    out.push(id);
  }

  return out;
}

/**
 * Validates and normalizes an untrusted composite device record from Cloudflare KV,
 * local cache, or backup JSON into a canonical `CompositeDevice`, or returns `null`.
 */
export function normalizeCompositeDevice(
  raw: CompositeDevice | JsonValue | undefined,
): CompositeDevice | null {
  if (!isJsonObject(raw)) return null;

  const id = isJsonString(raw["id"]) ? raw["id"].trim() : "";
  const kind = raw["kind"];

  if (
    !id ||
    (kind !== "thermostat" &&
      kind !== "smart_door" &&
      kind !== "rgb_controller" &&
      kind !== "custom_bundle")
  ) {
    return null;
  }

  const meta = getCompositeDeviceKindMeta(kind);
  const rawTitle = isJsonString(raw["title"]) ? raw["title"].trim() : "";
  const title = (rawTitle || meta.defaultTitle).slice(0, MAX_COMPOSITE_TITLE_LENGTH);
  const group = resolveCompositeGroupName(isJsonString(raw["group"]) ? raw["group"] : undefined);
  const icon = isJsonString(raw["icon"]) && raw["icon"].trim() ? raw["icon"].trim() : undefined;

  const hideMemberSegments = isJsonBoolean(raw["hideMemberSegments"]) ? raw["hideMemberSegments"] : true;

  if (kind === "thermostat") {
    if (!isJsonObject(raw["thermostat"])) return null;

    const sensorSegmentId = isJsonString(raw["thermostat"]["sensorSegmentId"])
      ? raw["thermostat"]["sensorSegmentId"].trim()
      : "";

    const outputs = normalizeThermostatOutputs(raw["thermostat"]["outputs"]);

    if (!sensorSegmentId || outputs.length === 0) return null;

    const device: ThermostatCompositeDevice = {
      id,
      kind: "thermostat",
      title,
      group,
      hideMemberSegments,
      thermostat: {
        sensorSegmentId,
        outputs,
        targetTempC: clampThermostatTargetC(
          isJsonNumber(raw["thermostat"]["targetTempC"]) ? raw["thermostat"]["targetTempC"] : undefined,
        ),
        hysteresisC: clampThermostatHysteresisC(
          isJsonNumber(raw["thermostat"]["hysteresisC"]) ? raw["thermostat"]["hysteresisC"] : undefined,
        ),
        mode: normalizeThermostatMode(
          isJsonString(raw["thermostat"]["mode"]) ? raw["thermostat"]["mode"] : undefined,
        ),
        syncHardwareRules: isJsonBoolean(raw["thermostat"]["syncHardwareRules"])
          ? raw["thermostat"]["syncHardwareRules"]
          : true,
      },
    };

    if (icon) device.icon = icon;

    return device;
  }

  if (kind === "smart_door") {
    if (!isJsonObject(raw["smartDoor"])) return null;

    const sensorSegmentId = isJsonString(raw["smartDoor"]["sensorSegmentId"])
      ? raw["smartDoor"]["sensorSegmentId"].trim()
      : "";

    const controlSegmentId = isJsonString(raw["smartDoor"]["controlSegmentId"])
      ? raw["smartDoor"]["controlSegmentId"].trim()
      : "";

    if (!sensorSegmentId || !controlSegmentId) return null;

    const lockSegmentId =
      isJsonString(raw["smartDoor"]["lockSegmentId"]) && raw["smartDoor"]["lockSegmentId"].trim()
        ? raw["smartDoor"]["lockSegmentId"].trim()
        : undefined;

    const device: SmartDoorCompositeDevice = {
      id,
      kind: "smart_door",
      title,
      group,
      hideMemberSegments,
      smartDoor: {
        sensorSegmentId,
        controlSegmentId,
        activeMeansOpen: isJsonBoolean(raw["smartDoor"]["activeMeansOpen"])
          ? raw["smartDoor"]["activeMeansOpen"]
          : true,
        actionMode: raw["smartDoor"]["actionMode"] === "toggle" ? "toggle" : "pulse",
      },
    };

    if (lockSegmentId && lockSegmentId !== controlSegmentId) {
      device.smartDoor.lockSegmentId = lockSegmentId;
    }

    if (icon) device.icon = icon;

    return device;
  }

  if (kind === "rgb_controller") {
    if (!isJsonObject(raw["rgbController"])) return null;

    const redSegmentId = isJsonString(raw["rgbController"]["redSegmentId"])
      ? raw["rgbController"]["redSegmentId"].trim()
      : "";

    const greenSegmentId = isJsonString(raw["rgbController"]["greenSegmentId"])
      ? raw["rgbController"]["greenSegmentId"].trim()
      : "";

    const blueSegmentId = isJsonString(raw["rgbController"]["blueSegmentId"])
      ? raw["rgbController"]["blueSegmentId"].trim()
      : "";

    if (!redSegmentId || !greenSegmentId || !blueSegmentId) return null;

    if (
      redSegmentId === greenSegmentId ||
      redSegmentId === blueSegmentId ||
      greenSegmentId === blueSegmentId
    ) {
      return null;
    }

    const whiteSegmentId =
      isJsonString(raw["rgbController"]["whiteSegmentId"]) && raw["rgbController"]["whiteSegmentId"].trim()
        ? raw["rgbController"]["whiteSegmentId"].trim()
        : undefined;

    const device: RgbControllerCompositeDevice = {
      id,
      kind: "rgb_controller",
      title,
      group,
      hideMemberSegments,
      rgbController: {
        redSegmentId,
        greenSegmentId,
        blueSegmentId,
        lastNonZeroHex: normalizeHexColor(
          isJsonString(raw["rgbController"]["lastNonZeroHex"])
            ? raw["rgbController"]["lastNonZeroHex"]
            : undefined,
          DEFAULT_RGB_HEX,
        ),
      },
    };

    if (
      whiteSegmentId &&
      whiteSegmentId !== redSegmentId &&
      whiteSegmentId !== greenSegmentId &&
      whiteSegmentId !== blueSegmentId
    ) {
      device.rgbController.whiteSegmentId = whiteSegmentId;
    }

    if (icon) device.icon = icon;

    return device;
  }

  if (!isJsonObject(raw["customBundle"])) return null;

  const memberSegmentIds = normalizeStringIdList(
    raw["customBundle"]["memberSegmentIds"],
    MAX_CUSTOM_BUNDLE_MEMBERS,
  );

  if (memberSegmentIds.length < 2) return null;

  const device: CompositeDevice = {
    id,
    kind: "custom_bundle",
    title,
    group,
    hideMemberSegments,
    customBundle: {
      memberSegmentIds,
    },
  };

  if (icon) device.icon = icon;

  return device;
}

/** Normalizes and deduplicates an array of composite devices. */
export function normalizeCompositeDeviceList(
  rawList?: ReadonlyArray<CompositeDevice | JsonValue> | null,
): CompositeDevice[] {
  if (!Array.isArray(rawList) || rawList.length === 0) return [];

  const seenIds = new Set<string>();
  const normalized: CompositeDevice[] = [];

  for (let i = 0; i < rawList.length && normalized.length < MAX_COMPOSITE_DEVICES; i++) {
    const clean = normalizeCompositeDevice(rawList[i]);

    if (!clean || seenIds.has(clean.id)) continue;

    seenIds.add(clean.id);
    normalized.push(clean);
  }

  return normalized;
}
