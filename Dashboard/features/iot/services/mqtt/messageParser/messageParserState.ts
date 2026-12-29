/**
 * @file features/iot/services/mqtt/messageParser/messageParserState.ts
 * @description Pure parser for ESP32 MQTT state payloads (v2 binary fast path
 * and JSON events).
 */

import { isJsonNumber, isJsonString } from "@/lib/json";
import { decodeV2UplinkFrame, isV2UplinkOpcode } from "../wireV2";
import {
  isParsedJsonObject,
  parseOptionalNumericValue,
  parseOptionalResolution,
  resolveMqttPinId,
  textDecoder,
  toBooleanPinState,
} from "./messageParserPrimitives";
import { parseBusSyncSnapshot } from "./messageParserBusSync";
import { parseStateSyncPayload } from "./messageParserStateSync";
import type { MqttStateSyncPayload, ParsedMqttStateMessage } from "./messageParserTypes";

export function parseMqttStateMessage(payload: Uint8Array): ParsedMqttStateMessage {
  if (payload.length === 0) {
    return { kind: "ignored" };
  }

  try {
    const cmdType = payload[0]!;

    // Fast path: Achaemenid Wire v2 binary uplink (0x90..0x96) — zero TextDecoder / JSON.parse
    if (isV2UplinkOpcode(cmdType)) {
      const frame = decodeV2UplinkFrame(payload);

      if (!frame) return { kind: "ignored" };

      if (frame.kind === "pin_update") {
        return {
          kind: "pin_update",
          pinId: frame.pinId,
          state: frame.state,
          source: "binary",
          ...(frame.value !== undefined ? { value: frame.value } : {}),
          ...(frame.resolution !== undefined ? { resolution: frame.resolution } : {}),
        };
      }

      if (frame.kind === "state_sync") {
        return {
          kind: "state_sync",
          states: frame.states,
          timers: frame.timers,
          values: frame.values,
          resolutions: frame.resolutions,
          virtual: frame.virtual,
          nodes: frame.nodes,
        };
      }

      if (frame.kind === "aux_node_ack") {
        return {
          kind: "aux_node_ack",
          action: frame.action,
          id: frame.nodeId,
          nodeId: frame.nodeId,
          ...(frame.mac !== undefined ? { mac: frame.mac } : {}),
          ...(frame.cap !== undefined ? { cap: frame.cap } : {}),
          ...(frame.chip !== undefined ? { chip: frame.chip } : {}),
        };
      }

      if (frame.kind === "pong") {
        return { kind: "ping" };
      }

      return { kind: "ignored" };
    }

    // Legacy binary 0x06 frames have no origin metadata.
    // Ignore them to prevent stale output states overwriting the current UI.
    if (cmdType === 123) {
      const parsed: unknown = JSON.parse(textDecoder.decode(payload));

      if (!isParsedJsonObject(parsed)) return { kind: "ignored" };

      // SAFETY: The record shape is established here; each consumed field has its own guard below.
      const data = parsed as MqttStateSyncPayload;
      const msgType = data.type;

      if (
        msgType === "pin_update" &&
        data.pin !== undefined &&
        (data.state !== undefined || data.value !== undefined)
      ) {
        const pinId = resolveMqttPinId(data.pin);
        const parsedNumericValue = parseOptionalNumericValue(data.value);
        const parsedResolution = parseOptionalResolution(data.resolution);

        const resolvedState =
          data.state !== undefined
            ? toBooleanPinState(data.state)
            : parsedNumericValue !== undefined
              ? parsedNumericValue > 0
              : false;

        return {
          kind: "pin_update",
          pinId,
          state: resolvedState,
          source: "json",
          ...(parsedNumericValue !== undefined ? { value: parsedNumericValue } : {}),
          ...(parsedResolution !== undefined ? { resolution: parsedResolution } : {}),
        };
      }

      if (msgType === "state_sync" && data.states && !Array.isArray(data.states)) {
        return parseStateSyncPayload(data);
      }

      if (msgType === "bus_sync") {
        return { kind: "bus_sync", snapshot: parseBusSyncSnapshot(data) };
      }
      if (
        msgType === "aux_node_ack" &&
        (data.action === "upsert" || data.action === "delete") &&
        (data.id !== undefined || data.nodeId !== undefined)
      ) {
        const rawNodeId = data.id ?? data.nodeId;
        const parsedNodeId = isJsonNumber(rawNodeId) ? rawNodeId : Number(rawNodeId);

        if (Number.isInteger(parsedNodeId) && parsedNodeId >= 0 && parsedNodeId <= 16) {
          const parsedCap = isJsonNumber(data.cap) ? data.cap : Number(data.cap);
          const parsedChip = isJsonNumber(data.chip) ? data.chip : Number(data.chip);

          const acknowledgement: Extract<ParsedMqttStateMessage, { kind: "aux_node_ack" }> = {
            kind: "aux_node_ack",
            action: data.action,
            id: parsedNodeId,
            nodeId: parsedNodeId,
          };

          if (isJsonString(data.mac) && data.mac.trim().length > 0) {
            acknowledgement.mac = data.mac.trim().toUpperCase();
          }

          if (Number.isInteger(parsedCap) && parsedCap >= 1 && parsedCap <= 32) {
            acknowledgement.cap = parsedCap;
          }

          if (Number.isInteger(parsedChip) && parsedChip >= 0 && parsedChip <= 5) {
            acknowledgement.chip = parsedChip;
          }

          return acknowledgement;
        }
      }

      if (data.command === "ping") {
        return { kind: "ping" };
      }

      if (data.id !== undefined && data.value !== undefined) {
        const pinId = resolveMqttPinId(data.id);

        return {
          kind: "pin_update",
          pinId,
          state: toBooleanPinState(data.value),
          source: "json",
        };
      }
    }

    return { kind: "ignored" };
  } catch (error) {
    return { kind: "error", error };
  }
}
