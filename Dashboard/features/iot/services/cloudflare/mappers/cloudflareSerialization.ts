/**
 * @file features/iot/services/cloudflare/mappers/cloudflareSerialization.ts
 * @description Serializes and deserializes the full ESP config for Cloudflare.
 */

import type {
  Segment,
} from "@/features/iot/hooks/store/types";
import type {
  EspConfig,
} from "@/features/iot/services/config/types";
import {
  normalizeCompositeDeviceList,
} from "@/features/iot/utils/compositeDevices";
import {
  normalizeMacroRecord,
} from "@/features/iot/utils/macroEngine";
import {
  CANONICAL_CONFIG_VERSION,
  createDefaultDeviceInfo,
} from "../../config/defaults";
import {
  getCloudflareWorkerUrl,
} from "../config";
import {
  isSegmentRuleActive,
} from "../segmentRules";
import type {
  CloudflareSerializedConfig,
  CloudflareRawPayload,
} from "./cloudflareMapperTypes";
import {
  normalizeAuxNodesList,
  normalizeHwModulesList,
  buildNormalizedPreferences,
  buildNormalizedLayout,
  normalizeAutomationRecord,
} from "./cloudflareMapperHelpers";
import {
  normalizeSegmentRecord,
} from "./cloudflareSegmentMapper";

export function serializeToCloudflare(config: Partial<EspConfig>): CloudflareSerializedConfig {
  const srcSegments = config.segments;
  const segLen = srcSegments ? srcSegments.length : 0;
  const segmentsDefinition: Segment[] = [];

  for (let i = 0; i < segLen; i++) {
    const seg = srcSegments?.[i];
    if (!seg) continue;
    const normalized = normalizeSegmentRecord(seg);

    if (normalized.rule) {
      normalized.rule.active = isSegmentRuleActive(normalized.rule);
    }

    segmentsDefinition.push(normalized);
  }

  const srcAutos = config.automations;
  const autoLen = srcAutos ? srcAutos.length : 0;
  const automations: NonNullable<EspConfig["automations"]>[number][] = [];

  for (let i = 0; i < autoLen; i++) {
    const auto = srcAutos?.[i];
    if (!auto) continue;
    automations.push(normalizeAutomationRecord(auto));
  }

  const srcMacros = config.macros;
  const macroLen = srcMacros ? srcMacros.length : 0;
  const macros: NonNullable<EspConfig["macros"]>[number][] = [];

  for (let i = 0; i < macroLen; i++) {
    const macro = srcMacros?.[i];
    if (!macro) continue;
    macros.push(normalizeMacroRecord(macro));
  }

  return {
    version: config.version || CANONICAL_CONFIG_VERSION,
    device: config.device || createDefaultDeviceInfo(),
    preferences: buildNormalizedPreferences(config.preferences),
    layout: buildNormalizedLayout(config.layout),
    segments_definition: segmentsDefinition,
    automations,
    macros,
    voiceCommands: config.voiceCommands || [],
    auxNodes: normalizeAuxNodesList(config.auxNodes),
    hwModules: normalizeHwModulesList(config.hwModules),
    compositeDevices: normalizeCompositeDeviceList(config.compositeDevices),
    ...(config.mqtt !== undefined ? { mqtt: config.mqtt } : {}),
    ...(config.wifi !== undefined ? { wifi: config.wifi } : {}),
    worker_url: config.worker_url || getCloudflareWorkerUrl(),
  };
}

/**
 * Maps the Cloudflare config structure back to our native dashboard format,
 * normalizing legacy automation and segment rule schemas at the boundary.
 */
export function deserializeFromCloudflare(cfData: CloudflareRawPayload): EspConfig {
  const rawSegments = cfData.segments_definition || cfData.segments;
  const segLen = rawSegments ? rawSegments.length : 0;
  const segments: Segment[] = [];

  for (let i = 0; i < segLen; i++) {
    const seg = rawSegments?.[i];
    if (!seg) continue;
    segments.push(normalizeSegmentRecord(seg));
  }

  const srcAutos = cfData.automations;
  const autoLen = srcAutos ? srcAutos.length : 0;
  const automations: NonNullable<EspConfig["automations"]>[number][] = [];

  for (let i = 0; i < autoLen; i++) {
    const auto = srcAutos?.[i];
    if (!auto) continue;
    automations.push(normalizeAutomationRecord(auto));
  }

  const srcMacros = cfData.macros;
  const macroLen = srcMacros ? srcMacros.length : 0;
  const macros: NonNullable<EspConfig["macros"]>[number][] = [];

  for (let i = 0; i < macroLen; i++) {
    const macro = srcMacros?.[i];
    if (!macro) continue;
    macros.push(normalizeMacroRecord(macro));
  }

  return {
    version: cfData.version || CANONICAL_CONFIG_VERSION,
    device: cfData.device || createDefaultDeviceInfo(),
    preferences: buildNormalizedPreferences(cfData.preferences),
    layout: buildNormalizedLayout(cfData.layout),
    segments,
    automations,
    macros,
    voiceCommands: cfData.voiceCommands || [],
    auxNodes: normalizeAuxNodesList(cfData.auxNodes),
    hwModules: normalizeHwModulesList(cfData.hwModules),
    compositeDevices: normalizeCompositeDeviceList(cfData.compositeDevices),
    ...(cfData.mqtt !== undefined ? { mqtt: cfData.mqtt } : {}),
    ...(cfData.wifi !== undefined ? { wifi: cfData.wifi } : {}),
    ...(cfData.worker_url ? { worker_url: cfData.worker_url } : {}),
  };
}
