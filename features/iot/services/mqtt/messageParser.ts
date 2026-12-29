import {
  isJsonBoolean,
  isJsonNumber,
  isJsonString,
  type JsonObject,
  type JsonValue,
} from "@/lib/json";
import { decodeV2UplinkFrame, isV2UplinkOpcode } from "./wireV2";

export type RawPinStateValue = boolean | number | string | null | undefined;

export interface ParsedStateSyncVirtualEntry {
  node: number;
  rpin: number;
}

export interface ParsedStateSyncNodeEntry {
  id: number;
  mac: string;
  cap: number;
  chip: number;
  name: string;
  online?: boolean;
}

export interface MqttStateSyncPayload {
  type?: string;
  command?: string;
  action?: string;
  nodeId?: number | string;
  mac?: string;
  cap?: number | string;
  chip?: number | string;
  id?: string | number;
  value?: RawPinStateValue;
  resolution?: RawPinStateValue;
  states?: Record<string, RawPinStateValue>;
  values?: Record<string, RawPinStateValue>;
  resolutions?: Record<string, RawPinStateValue>;
  ids?: Record<string, JsonValue>;
  timers?: Record<string, RawPinStateValue>;
  virtual?: Record<string, JsonValue>;
  nodes?: JsonValue[];
  buses?: JsonValue[];
  codes?: JsonValue[];
  rules?: JsonValue[];
  pin?: string | number;
  state?: RawPinStateValue;
  source?: string;
}

export type ParsedMqttStatusMessage =
  | { kind: "online"; ip?: string }
  | { kind: "offline" }
  | { kind: "ignored" }
  | { kind: "error"; error: unknown };

export interface ParsedBusSyncSnapshot {
  buses: Array<{ id: number; k: number; f: number; p: number[]; v: number }>;
  codes: Array<{
    id: number;
    b: number;
    d: number;
    e: number;
    f: number;
    a: number;
    r: number;
    l: number;
    m: number;
    h: string;
  }>;
  rules: Array<{
    id: number;
    b: number;
    c: number;
    f: number;
    k: number;
    t: number;
    v: number;
    d: number;
    cl: number;
    cc: number;
    cd?: Array<[number, number, number, number]>;
  }>;
}

export type ParsedMqttStateMessage =
  | {
      kind: "pin_update";
      pinId: string;
      state: boolean;
      source: "binary" | "json";
      value?: number;
      resolution?: number;
    }
  | {
      kind: "aux_node_ack";
      action: "upsert" | "delete";
      id: number;
      nodeId: number;
      mac?: string;
      cap?: number;
      chip?: number;
    }
  | {
      kind: "state_sync";
      states: Record<string, boolean>;
      timers: Record<string, number>;
      values?: Record<string, number>;
      resolutions?: Record<string, number>;
      ids?: Record<string, string>;
      virtual?: Record<string, ParsedStateSyncVirtualEntry>;
      nodes?: ParsedStateSyncNodeEntry[];
    }
  | {
      kind: "bus_sync";
      snapshot: ParsedBusSyncSnapshot;
    }
  | { kind: "ping" }
  | { kind: "ignored" }
  | { kind: "error"; error: unknown };

const textDecoder = new TextDecoder();

/**
 * State payloads have already passed through JSON.parse. Check only the record
 * shape here; every field consumed below keeps its own type and range guard.
 */
function isParsedJsonObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Pre-computed pin string table for 0..255 to avoid per-packet .toString() allocations on binary 0x06 frames
const PIN_ID_STRINGS: readonly string[] = (() => {
  const table: string[] = [];

  for (let i = 0; i < 256; i++) {
    table.push(String(i));
  }

  return table;
})();

export function toBooleanPinState(value: RawPinStateValue): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}

function resolveMqttPinId(rawPin: string | number): string {
  if (isJsonNumber(rawPin)) {
    return rawPin >= 0 && rawPin < 256 && (rawPin | 0) === rawPin
      ? (PIN_ID_STRINGS[rawPin] ?? String(rawPin))
      : String(rawPin);
  }

  return rawPin;
}

function parseOptionalNumericValue(raw: RawPinStateValue): number | undefined {
  if (!isJsonNumber(raw)) return undefined;

  if (raw <= 0) return 0;

  if (raw >= 4095) return 4095;

  const floored = raw | 0;

  return floored === raw ? raw : Math.round(raw);
}

function parseOptionalResolution(raw: RawPinStateValue): number | undefined {
  if (!isJsonNumber(raw) || raw < 8 || raw > 12) return undefined;

  const floored = raw | 0;

  return floored === raw ? raw : Math.round(raw);
}

function toFiniteNumber(raw: RawPinStateValue): number {
  return isJsonNumber(raw) ? raw : Number(raw);
}

/**
 * Pure parser for ESP32 MQTT LWT/Status topic payloads (`offline`, `OFFLINE`, or JSON status).
 */
export function parseMqttStatusMessage(payload: Uint8Array): ParsedMqttStatusMessage {
  if (payload.length === 0) {
    return { kind: "ignored" };
  }

  const strPayload = textDecoder.decode(payload).trim();

  if (strPayload === "offline" || strPayload === "OFFLINE") {
    return { kind: "offline" };
  }

  if (strPayload.charCodeAt(0) === 123) {
    try {
      const parsed: unknown = JSON.parse(strPayload);

      if (!isParsedJsonObject(parsed)) return { kind: "ignored" };

      const status = parsed["status"];
      const ip = parsed["ip"];

      if (status === "online") {
        const ipText = isJsonString(ip) ? ip : "";

        return {
          kind: "online",
          ...(ipText.length > 0 ? { ip: ipText } : {}),
        };
      }

      if (status === "offline") {
        return { kind: "offline" };
      }
    } catch (error) {
      return { kind: "error", error };
    }
  }

  return { kind: "ignored" };
}

/**
 * Pure parser for ESP32 MQTT State topic payloads (JSON events).
 */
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
        const normalizedStates: Record<string, boolean> = {};
        const normalizedTimers: Record<string, number> = {};
        const rawStates = data.states;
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

      if (msgType === "bus_sync") {
        const rawBuses = Array.isArray(data.buses) ? data.buses : [];
        const rawCodes = Array.isArray(data.codes) ? data.codes : [];
        const rawRules = Array.isArray(data.rules) ? data.rules : [];

        const buses: ParsedBusSyncSnapshot["buses"] = [];

        for (const item of rawBuses) {
          if (!isParsedJsonObject(item)) continue;

          if (
            !isJsonNumber(item["id"]) ||
            !isJsonNumber(item["k"]) ||
            !isJsonNumber(item["f"]) ||
            !isJsonNumber(item["v"])
          ) {
            continue;
          }

          const pins = Array.isArray(item["p"])
            ? item["p"].slice(0, 4).map((val) => (isJsonNumber(val) ? val : -1))
            : [-1, -1, -1, -1];

          buses.push({ id: item["id"], k: item["k"], f: item["f"], p: pins, v: item["v"] });
        }

        const codes: ParsedBusSyncSnapshot["codes"] = [];

        for (const item of rawCodes) {
          if (!isParsedJsonObject(item)) continue;

          if (
            !isJsonNumber(item["id"]) ||
            !isJsonNumber(item["b"]) ||
            !isJsonNumber(item["d"]) ||
            !isJsonNumber(item["e"])
          ) {
            continue;
          }

          codes.push({
            id: item["id"],
            b: item["b"],
            d: item["d"],
            e: item["e"],
            f: isJsonNumber(item["f"]) ? item["f"] : 1,
            a: isJsonNumber(item["a"]) ? item["a"] : 0,
            r: isJsonNumber(item["r"]) ? item["r"] : 0,
            l: isJsonNumber(item["l"]) ? item["l"] : 0,
            m: isJsonNumber(item["m"]) ? item["m"] : 0,
            h: isJsonString(item["h"]) ? item["h"] : "",
          });
        }

        const rules: ParsedBusSyncSnapshot["rules"] = [];

        for (const item of rawRules) {
          if (!isParsedJsonObject(item)) continue;

          if (!isJsonNumber(item["id"]) || !isJsonNumber(item["b"]) || !isJsonNumber(item["c"])) continue;

          const cd: Array<[number, number, number, number]> = [];

          if (Array.isArray(item["cd"])) {
            for (const rawCond of item["cd"]) {
              if (
                Array.isArray(rawCond) &&
                rawCond.length >= 4 &&
                isJsonNumber(rawCond[0]) &&
                isJsonNumber(rawCond[1]) &&
                isJsonNumber(rawCond[2]) &&
                isJsonNumber(rawCond[3])
              ) {
                cd.push([rawCond[0], rawCond[1], rawCond[2], rawCond[3]]);
              }
            }
          }

          const ruleEntry: ParsedBusSyncSnapshot["rules"][number] = {
            id: item["id"],
            b: item["b"],
            c: item["c"],
            f: isJsonNumber(item["f"]) ? item["f"] : 1,
            k: isJsonNumber(item["k"]) ? item["k"] : 0,
            t: isJsonNumber(item["t"]) ? item["t"] : 0,
            v: isJsonNumber(item["v"]) ? item["v"] : 0,
            d: isJsonNumber(item["d"]) ? item["d"] : 0,
            cl: isJsonNumber(item["cl"]) ? item["cl"] : 0,
            cc: isJsonNumber(item["cc"]) ? item["cc"] : cd.length,
          };

          if (cd.length > 0) {
            ruleEntry.cd = cd;
          }

          rules.push(ruleEntry);
        }

        return { kind: "bus_sync", snapshot: { buses, codes, rules } };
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
