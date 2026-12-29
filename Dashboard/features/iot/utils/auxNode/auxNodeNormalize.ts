/**
 * @file features/iot/utils/auxNode/auxNodeNormalize.ts
 * @description Sanitizes untrusted auxiliary ESP node records into valid
 * AuxNodeConfig values.
 */

import type { AuxNodeConfig } from "@/features/iot/services/config/types";
import { isJsonBoolean, isJsonNumber, isJsonString, type JsonObject } from "@/lib/json";
import {
  AUX_NODE_NAME_MAX_BYTES,
  MAX_AUX_NODES,
  MAX_AUX_PIN_CAPACITY,
  resolveAuxChipType,
} from "./auxNodeMeta";
import { parseAndValidateMac, truncateUtf8String } from "./auxNodeValidation";

export function normalizeAuxNodeRecord(
  raw: Partial<AuxNodeConfig> | JsonObject,
): AuxNodeConfig | null {
  const nodeId = Number(raw.nodeId);

  if (!Number.isInteger(nodeId) || nodeId < 1 || nodeId > MAX_AUX_NODES) {
    return null;
  }

  const mac = isJsonString(raw.mac) ? raw.mac : "";
  const macRes = mac ? parseAndValidateMac(mac) : null;

  if (!macRes?.ok) {
    return null;
  }

  const rawCap = Number(raw.pinCapacity);

  const pinCapacity = Number.isFinite(rawCap)
    ? Math.min(MAX_AUX_PIN_CAPACITY, Math.max(1, Math.round(rawCap)))
    : 4;

  const chipTypeValue =
    isJsonString(raw.chipType) || isJsonNumber(raw.chipType) ? raw.chipType : undefined;

  const chipType = resolveAuxChipType(chipTypeValue);

  const name = truncateUtf8String(
    (isJsonString(raw.name) ? raw.name.trim() : "") || `برد کمکی ${nodeId}`,
    AUX_NODE_NAME_MAX_BYTES,
  );

  const groupName = (isJsonString(raw.groupName) ? raw.groupName.trim() : "") || name;

  const normalizedNode: AuxNodeConfig = {
    nodeId,
    name,
    mac: macRes.formatted,
    pinCapacity,
    chipType,
    groupName,
  };

  if (isJsonBoolean(raw.online)) normalizedNode.online = raw.online;

  return normalizedNode;
}
