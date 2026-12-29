/**
 * @file features/iot/services/mqtt/messageParser/messageParserTypes.ts
 * @description Shared types for parsed MQTT status, state and bus-sync payloads.
 */

import type { JsonValue } from "@/lib/json";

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
