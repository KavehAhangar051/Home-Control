import {
  readVoiceJournal,
  saveVoiceEdits,
  voiceScope,
} from "../../../services/voiceCommandJournal";
import type { StateCreator } from "zustand";
import type { IoTStoreState, SystemSlice } from "../types";

export const createSystemSlice: StateCreator<IoTStoreState, [], [], SystemSlice> = (set) => ({
  automations: [],
  macros: [],
  voiceCommands: readVoiceJournal()?.commands ?? [],
  wifiNetworks: [],
  wifiNetworksConfigured: false,
  wifiApConfig: null,
  mqttConfig: null,

  setAutomations: (automations) => {
    set((state) => {
      const next = automations instanceof Function ? automations(state.automations) : automations;

      return { automations: next };
    });
  },

  setMacros: (macros) => {
    set((state) => {
      const next = macros instanceof Function ? macros(state.macros) : macros;

      return { macros: next };
    });
  },

  setVoiceCommands: (voiceCommands) => {
    set((state) => {
      const next =
        voiceCommands instanceof Function ? voiceCommands(state.voiceCommands) : voiceCommands;

      if (voiceScope() && !saveVoiceEdits(state.voiceCommands, next)) {
        state.showToast("ذخیرهٔ محلی فرمان‌ها ممکن نشد؛ قبل از خروج همگام‌سازی کنید.", "error");
      }

      return { voiceCommands: next };
    });
  },

  setWifiNetworks: (networks) => {
    set((state) => {
      const next = networks instanceof Function ? networks(state.wifiNetworks) : networks;

      return { wifiNetworks: next, wifiNetworksConfigured: true };
    });
  },

  setWifiApConfig: (config) => set({ wifiApConfig: config }),
  setMqttConfig: (config) => set({ mqttConfig: config }),
});
