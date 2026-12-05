import type { StateCreator } from "zustand";
import { scheduleIdleStorageWrite } from "@/lib/asyncScheduler";
import type { IoTStoreState, UiSlice, WorkspaceDisplayMode } from "../types";

export const DISPLAY_MODE_STORAGE_KEY = "workspace_display_mode";

export function readSavedDisplayMode(): WorkspaceDisplayMode {
  if (typeof window === "undefined") return "grid";

  try {
    const saved = window.localStorage.getItem(DISPLAY_MODE_STORAGE_KEY);

    if (saved === "trellis" || saved === "grid" || saved === "canvas" || saved === "spatial") {
      return saved;
    }
  } catch {
    // Ignore storage read failures in restricted contexts
  }

  return "grid";
}

export const createUiSlice: StateCreator<IoTStoreState, [], [], UiSlice> = (set, get) => ({
  workspaceDisplayMode: "grid",
  lowDataMode: false,
  toast: null,
  notificationLevel: "all",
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
    const level = get().notificationLevel;

    if (level === "errors" && type !== "error") return;

    if (level === "important" && type === "success") return;
    set({ toast: { message, type, action } });
  },

  setNotificationLevel: (notificationLevel) => set({ notificationLevel }),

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
      const host = ip.trim();

      if (host && host !== "0.0.0.0") {
        window.localStorage.setItem("home-control:local-ws-host", host);
      }
    } catch {
      // Local host persistence is optional; connection discovery still has mDNS/AP fallbacks.
    }
  },
  setHasReceivedMqttStatus: (received) => set({ hasReceivedMqttStatus: received }),
});
