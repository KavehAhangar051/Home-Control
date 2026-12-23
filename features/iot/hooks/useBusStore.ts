import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  BUS_ID_PIN_TRIGGER,
  BUS_RULE_FLAG_TRIGGER_ANY,
  BUS_RULE_FLAG_TRIGGER_HIGH,
  type BusCodeItem,
  type BusConfigItem,
  type BusRuleItem,
  toBusCodeDirection,
  toBusCodeEncoding,
  toBusKind,
  toBusMatchMode,
  toBusRuleActionKind,
  toUartFrameMode,
} from "@/features/iot/services/mqtt/busFrames";
import type { ParsedBusSyncSnapshot } from "@/features/iot/services/mqtt/messageParser";

interface BusStoreState {
  buses: BusConfigItem[];
  codes: BusCodeItem[];
  rules: BusRuleItem[];
  upsertBusLocal: (bus: BusConfigItem) => void;
  deleteBusLocal: (busId: number, cascade: boolean) => void;
  upsertCodeLocal: (code: BusCodeItem) => void;
  deleteCodeLocal: (codeId: number) => void;
  upsertRuleLocal: (rule: BusRuleItem) => void;
  deleteRuleLocal: (ruleId: number) => void;
  nextBusId: () => number;
  nextCodeId: () => number;
  nextCodeIds: (count: number) => number[];
  nextRuleId: () => number;
  applyBusSyncSnapshot: (snapshot: ParsedBusSyncSnapshot) => void;
}

function hexToAsciiOrHex(hex: string, encoding: number): string {
  if (!hex) return "";

  if (encoding !== 1) {
    return hex.match(/.{1,2}/g)?.join(" ") ?? hex;
  }

  let out = "";

  for (let i = 0; i + 1 < hex.length; i += 2) {
    const byte = Number.parseInt(hex.slice(i, i + 2), 16);

    if (byte === 0x0d) out += "\\r";
    else if (byte === 0x0a) out += "\\n";
    else if (byte === 0x09) out += "\\t";
    else if (byte >= 0x20 && byte <= 0x7e) out += String.fromCharCode(byte);
    else out += `\\x${hex.slice(i, i + 2)}`;
  }

  return out;
}

function findNextFreeId(used: readonly number[], maxCount: number): number {
  const taken = new Set(used);

  for (let id = 0; id < maxCount; id++) {
    if (!taken.has(id)) return id;
  }

  return -1;
}

export const useBusStore = create<BusStoreState>()(
  persist(
    (set, get) => ({
      buses: [],
      codes: [],
      rules: [],

      upsertBusLocal: (bus) =>
        set((state) => {
          const exists = state.buses.some((item) => item.busId === bus.busId);

          return {
            buses: exists
              ? state.buses.map((item) => (item.busId === bus.busId ? bus : item))
              : [...state.buses, bus],
          };
        }),

      deleteBusLocal: (busId, cascade) =>
        set((state) => ({
          buses: state.buses.filter((item) => item.busId !== busId),
          codes: cascade ? state.codes.filter((item) => item.busId !== busId) : state.codes,
          rules: cascade ? state.rules.filter((item) => item.busId !== busId) : state.rules,
        })),

      upsertCodeLocal: (code) =>
        set((state) => {
          const exists = state.codes.some((item) => item.codeId === code.codeId);

          return {
            codes: exists
              ? state.codes.map((item) => (item.codeId === code.codeId ? code : item))
              : [...state.codes, code],
          };
        }),

      deleteCodeLocal: (codeId) =>
        set((state) => ({
          codes: state.codes.filter((item) => item.codeId !== codeId),
          rules: state.rules.filter((item) => item.codeId !== codeId),
        })),

      upsertRuleLocal: (rule) =>
        set((state) => {
          const exists = state.rules.some((item) => item.ruleId === rule.ruleId);

          return {
            rules: exists
              ? state.rules.map((item) => (item.ruleId === rule.ruleId ? rule : item))
              : [...state.rules, rule],
          };
        }),

      deleteRuleLocal: (ruleId) =>
        set((state) => ({
          rules: state.rules.filter((item) => item.ruleId !== ruleId),
        })),

      nextBusId: () =>
        findNextFreeId(
          get().buses.map((b) => b.busId),
          6,
        ),
      nextCodeId: () =>
        findNextFreeId(
          get().codes.map((c) => c.codeId),
          32,
        ),
      nextCodeIds: (count) => {
        const taken = new Set(get().codes.map((c) => c.codeId));
        const ids: number[] = [];

        for (let id = 0; id < 32 && ids.length < count; id++) {
          if (!taken.has(id)) {
            taken.add(id);
            ids.push(id);
          }
        }

        while (ids.length < count) ids.push(-1);

        return ids;
      },
      nextRuleId: () =>
        findNextFreeId(
          get().rules.map((r) => r.ruleId),
          32,
        ),

      applyBusSyncSnapshot: (snapshot) =>
        set((state) => {
          const prevBusLabels = new Map(state.buses.map((b) => [b.busId, b.label]));
          const prevCodeLabels = new Map(state.codes.map((c) => [c.codeId, c.label]));
          const prevRuleLabels = new Map(state.rules.map((r) => [r.ruleId, r.label]));

          const buses: BusConfigItem[] = snapshot.buses.map((b) => {
            const kind = toBusKind(String(b.k));

            return {
              busId: b.id,
              label:
                prevBusLabels.get(b.id) ??
                `${kind === 0 ? "UART" : kind === 1 ? "I2C" : kind === 3 ? "IR" : "SPI"} #${b.id}`,
              kind,
              enabled: (b.f & 0x01) !== 0,
              uartFrameMode: toUartFrameMode(String((b.f >> 1) & 0x03)),
              pins: [b.p[0] ?? -1, b.p[1] ?? -1, b.p[2] ?? -1, b.p[3] ?? -1],
              param: b.v,
            };
          });

          const codes: BusCodeItem[] = snapshot.codes.map((c) => ({
            codeId: c.id,
            busId: c.b,
            label: prevCodeLabels.get(c.id) ?? `کد #${c.id}`,
            direction: toBusCodeDirection(String(c.d)),
            encoding: toBusCodeEncoding(String(c.e)),
            enabled: (c.f & 0x01) !== 0,
            matchMode: toBusMatchMode(String((c.f >> 1) & 0x03)),
            targetAddr: c.a,
            regAddr: c.r,
            readLen: c.l,
            pollIntervalMs: c.m,
            payloadText: hexToAsciiOrHex(c.h, c.e),
          }));

          const rules: BusRuleItem[] = snapshot.rules.map((r) => {
            const rule: BusRuleItem = {
              ruleId: r.id,
              label: prevRuleLabels.get(r.id) ?? `قانون #${r.id}`,
              busId: r.b,
              codeId: r.c,
              enabled: (r.f & 0x01) !== 0,
              actionKind: toBusRuleActionKind(String(r.k)),
              targetId: r.t,
              actionParam: r.v,
              delaySec: r.d,
              logicOr: r.cl !== 0,
              conditions: (r.cd ?? []).map(([sourcePin, op, value, maxValue]) => ({
                sourcePin,
                op,
                value,
                maxValue,
              })),
            };

            if (r.b === BUS_ID_PIN_TRIGGER) {
              rule.triggerMode =
                (r.f & BUS_RULE_FLAG_TRIGGER_ANY) !== 0
                  ? "any"
                  : (r.f & BUS_RULE_FLAG_TRIGGER_HIGH) !== 0
                    ? "high"
                    : "low";
            }

            return rule;
          });

          return { buses, codes, rules };
        }),
    }),
    {
      name: "achaemenid_bus_config_v1",
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
