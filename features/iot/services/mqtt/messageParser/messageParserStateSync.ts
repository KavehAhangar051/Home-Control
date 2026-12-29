/**
 * @file features/iot/services/mqtt/messageParser/messageParserStateSync.ts
 * @description Normalizes JSON `state_sync` payload fields into validated maps.
 */

import { isJsonBoolean, isJsonNumber, isJsonString } from "@/lib/json";
import {
  isParsedJsonObject,
  toBooleanPinState,
  toFiniteNumber,
} from "./messageParserPrimitives";
import type {
  MqttStateSyncPayload,
  ParsedMqttStateMessage,
  ParsedStateSyncNodeEntry,
  ParsedStateSyncVirtualEntry,
} from "./messageParserTypes";

/** Normalizes the fields of a JSON `state_sync` message. */
export function parseStateSyncPayload(
  data: MqttStateSyncPayload,
): Extract<ParsedMqttStateMessage, { kind: "state_sync" }> {
  const normalizedStates: Record<string, boolean> = {};
  const normalizedTimers: Record<string, number> = {};
  const rawStates = data.states ?? {};
  const stateKeys = Object.keys(rawStates);

  for (let i = 0; i < stateKeys.length; i++) {
    const key = stateKeys[i];
    if (key === undefined) continue;
    normalizedStates[key] = toBooleanPinState(rawStates[key]);
    normalizedTimers[key] = 0;
  }

  // A state snapshot is authoritative: missing timer metadata means
  // that the pin has no restorable Dashboard auto-off countdown.
  const rawTimers = data.timers;

  if (rawTimers !== undefined && rawTimers !== null) {
    const timerKeys = Object.keys(rawTimers);

    for (let i = 0; i < timerKeys.length; i++) {
      const key = timerKeys[i];
      if (key === undefined) continue;
      const seconds = toFiniteNumber(rawTimers[key]);
      normalizedTimers[key] =
        normalizedStates[key] === true && Number.isFinite(seconds) && seconds > 0
          ? Math.ceil(seconds)
          : 0;
    }
  }

  let normalizedValues: Record<string, number> | undefined;
  const rawValues = data.values;

  if (rawValues && !Array.isArray(rawValues)) {
    normalizedValues = {};
    const valueKeys = Object.keys(rawValues);

    for (let i = 0; i < valueKeys.length; i++) {
      const key = valueKeys[i];
      if (key === undefined) continue;
      const num = toFiniteNumber(rawValues[key]);

      if (Number.isFinite(num)) {
        normalizedValues[key] =
          num <= 0 ? 0 : num >= 4095 ? 4095 : (num | 0) === num ? num : Math.round(num);
      }
    }
  }

  let normalizedResolutions: Record<string, number> | undefined;
  const rawResolutions = data.resolutions;

  if (rawResolutions && !Array.isArray(rawResolutions)) {
    normalizedResolutions = {};
    const resolutionKeys = Object.keys(rawResolutions);

    for (let i = 0; i < resolutionKeys.length; i++) {
      const key = resolutionKeys[i];
      if (key === undefined) continue;
      const res = toFiniteNumber(rawResolutions[key]);

      if (Number.isFinite(res) && res >= 8 && res <= 12) {
        normalizedResolutions[key] = (res | 0) === res ? res : Math.round(res);
      }
    }
  }

  let normalizedIds: Record<string, string> | undefined;
  const rawIds = data.ids;

  if (isParsedJsonObject(rawIds)) {
    normalizedIds = {};
    const idKeys = Object.keys(rawIds);

    for (let i = 0; i < idKeys.length; i++) {
      const key = idKeys[i];
      if (key === undefined) continue;
      const idVal = rawIds[key];

      if (isJsonString(idVal)) {
        const trimmed = idVal.trim();

        if (trimmed.length > 0 && trimmed.length <= 31) {
          normalizedIds[key] = trimmed;
        }
      }
    }
  }

  let normalizedVirtual: Record<string, ParsedStateSyncVirtualEntry> | undefined;
  const rawVirtual = data.virtual;

  if (isParsedJsonObject(rawVirtual)) {
    normalizedVirtual = {};
    const virtualKeys = Object.keys(rawVirtual);

    for (let i = 0; i < virtualKeys.length; i++) {
      const key = virtualKeys[i];
      if (key === undefined) continue;
      const rawEntry = rawVirtual[key];

      if (isParsedJsonObject(rawEntry)) {
        const node = isJsonNumber(rawEntry["node"]) ? rawEntry["node"] : Number(rawEntry["node"]);
        const rpin = isJsonNumber(rawEntry["rpin"]) ? rawEntry["rpin"] : Number(rawEntry["rpin"]);

        if (
          Number.isInteger(node) &&
          node >= 1 &&
          node <= 16 &&
          Number.isInteger(rpin) &&
          rpin >= 0 &&
          rpin <= 39
        ) {
          normalizedVirtual[key] = { node, rpin };
        }
      }
    }
  }

  let normalizedNodes: ParsedStateSyncNodeEntry[] | undefined;

  if (Array.isArray(data.nodes)) {
    const rawNodes = data.nodes;
    normalizedNodes = [];

    for (let i = 0; i < rawNodes.length; i++) {
      const rec = rawNodes[i];

      if (!isParsedJsonObject(rec)) continue;

      const id = isJsonNumber(rec["id"]) ? rec["id"] : Number(rec["id"]);

      if (!Number.isInteger(id) || id < 1 || id > 16) continue;

      const mac = isJsonString(rec["mac"]) ? rec["mac"].trim().toUpperCase() : "";

      if (mac.length === 0) continue;

      const cap = isJsonNumber(rec["cap"]) ? rec["cap"] : Number(rec["cap"]);
      const chip = isJsonNumber(rec["chip"]) ? rec["chip"] : Number(rec["chip"]);
      const name = isJsonString(rec["name"]) ? rec["name"].trim() : "";

      const normalizedNode: ParsedStateSyncNodeEntry = {
        id,
        mac,
        cap: Number.isInteger(cap) && cap >= 1 && cap <= 32 ? cap : 4,
        chip: Number.isInteger(chip) && chip >= 0 && chip <= 5 ? chip : 0,
        name,
      };

      if (isJsonBoolean(rec["online"])) {
        normalizedNode.online = rec["online"];
      }

      normalizedNodes.push(normalizedNode);
    }
  }

  const stateSync: Extract<ParsedMqttStateMessage, { kind: "state_sync" }> = {
    kind: "state_sync",
    states: normalizedStates,
    timers: normalizedTimers,
  };

  if (normalizedValues !== undefined) stateSync.values = normalizedValues;

  if (normalizedResolutions !== undefined) stateSync.resolutions = normalizedResolutions;

  if (normalizedIds !== undefined) stateSync.ids = normalizedIds;

  if (normalizedVirtual !== undefined) stateSync.virtual = normalizedVirtual;

  if (normalizedNodes !== undefined) stateSync.nodes = normalizedNodes;

  return stateSync;
}
