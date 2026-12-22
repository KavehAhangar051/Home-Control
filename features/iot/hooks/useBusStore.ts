import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type {
  BusCodeItem,
  BusConfigItem,
  BusRuleItem,
} from "@/features/iot/services/mqtt/busPublishers";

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
  nextRuleId: () => number;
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
      nextRuleId: () =>
        findNextFreeId(
          get().rules.map((r) => r.ruleId),
          32,
        ),
    }),
    {
      name: "achaemenid_bus_config_v1",
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
