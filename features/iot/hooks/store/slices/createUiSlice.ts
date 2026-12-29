import type { StateCreator } from "zustand";
import { scheduleIdleStorageWrite } from "@/lib/asyncScheduler";
import { parseStoredLocalWsHost, STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { readKvSync, writeKvSync } from "@/lib/localDb/indexedKv";
import type { IoTStoreState, UiSlice, WorkspaceDisplayMode } from "../types";

export const DISPLAY_MODE_STORAGE_KEY = STORAGE_KEYS.DISPLAY_MODE;

export function readSavedDisplayMode(): WorkspaceDisplayMode {
  if (typeof window === "undefined") return "grid";

  try {
    const saved = readKvSync(DISPLAY_MODE_STORAGE_KEY);

    if (saved === "trellis" || saved === "grid" || saved === "canvas" || saved === "spatial") {
      return saved;
    }
  } catch {
    // Ignore storage read failures in restricted contexts
  }

  return "grid";
}

export const createUiSlice: StateCreator<IoTStoreState, [], [], UiSlice> = (set) => ({
  workspaceDisplayMode: "grid",
  lowDataMode: false,
  toast: null,
  selectedGroupFilter: null,
  isPageVisible: true,
  isListening: false,
  voiceTranscript: "",
  activeSegmentId: null,
  activeGroupId: null,
  isLocal: false,
  isLocalWebSocketConnected: false,
  isMqttDeviceOnline: false,
  localIp: null,
  hasReceivedMqttStatus: false,

  setWorkspaceDisplayMode: (mode) => {
    set({ workspaceDisplayMode: mode });
    scheduleIdleStorageWrite(DISPLAY_MODE_STORAGE_KEY, () => mode);
  },

  setLowDataMode: (enabled) => {
    set({ lowDataMode: enabled });
  },

  showToast: (message, type, action) => {
    set({ toast: { message, type, ...(action !== undefined ? { action } : {}) } });
  },

  clearToast: () => {
    set({ toast: null });
  },

  setSelectedGroupFilter: (group) => {
    set({ selectedGroupFilter: group });
  },

  setIsPageVisible: (visible) => {
    set({ isPageVisible: visible });
  },

  setIsListening: (b) => set({ isListening: b }),

  setVoiceTranscript: (t) => set({ voiceTranscript: t }),

  setActiveSegmentId: (id) => set({ activeSegmentId: id }),
  setActiveGroupId: (id) => set({ activeGroupId: id }),
  setIsLocal: (local) => set({ isLocal: local }),
  setIsLocalWebSocketConnected: (connected) => set({ isLocalWebSocketConnected: connected }),
  setIsMqttDeviceOnline: (online) => set({ isMqttDeviceOnline: online }),
  setLocalIp: (ip) => {
    set({ localIp: ip });

    if (!ip || typeof window === "undefined") return;

    try {
      const host = parseStoredLocalWsHost(ip);

      if (host) {
        void writeKvSync(STORAGE_KEYS.LOCAL_WS_HOST, host);
      }
    } catch {
      // Local host persistence is optional; connection discovery still has mDNS/AP fallbacks.
    }
  },
  setHasReceivedMqttStatus: (received) => set({ hasReceivedMqttStatus: received }),
});
