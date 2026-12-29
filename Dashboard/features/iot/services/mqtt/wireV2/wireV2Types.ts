/**
 * @file features/iot/services/mqtt/wireV2/wireV2Types.ts
 * @description Wire v2 pin origin and decoded uplink types.
 */

export type V2PinOrigin = "local" | "dashboard" | "automation" | "physical_input" | "cloudflare";

export type DecodedV2Uplink =
  | {
      kind: "pin_update";
      pinId: string;
      state: boolean;
      origin: V2PinOrigin;
      value?: number;
      resolution?: number;
    }
  | {
      kind: "command_ack";
      pinId: string;
      ok: boolean;
      state: boolean;
      value?: number;
      resolution?: number;
    }
  | { kind: "lighting_effect"; pinId: string; active: boolean; effect: "blink" | "fade" }
  | {
      kind: "aux_node_ack";
      action: "upsert" | "delete";
      nodeId: number;
      ok: boolean;
      mac?: string;
      cap?: number;
      chip?: number;
    }
  | {
      kind: "state_sync";
      states: Record<string, boolean>;
      timers: Record<string, number>;
      values: Record<string, number>;
      resolutions: Record<string, number>;
      virtual: Record<string, { node: number; rpin: number }>;
      nodes: Array<{
        id: number;
        mac: string;
        cap: number;
        chip: number;
        name: string;
        online: boolean;
      }>;
    }
  | { kind: "ir_learned"; busId: number; encoding: 4 | 5; hex: string }
  | { kind: "pong" };
