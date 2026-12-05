import type { StateCreator } from "zustand";
import { scheduleIdleStorageWrite } from "@/lib/asyncScheduler";
import type { IoTStoreState, UiSlice, UiToastType, WorkspaceDisplayMode } from "../types";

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

export const createUiSlice: StateCreator<IoTStoreState, [], [], UiSlice> = (set, get) => {
  let nextToastId = 0;
  const recentToastAt = new Map<string, number>();
  const maxPendingToasts = 12;

  const getToastPriority = (type: UiToastType): number => {
    if (type === "error") return 3;

    if (type === "warning") return 2;

    if (type === "info") return 1;

    return 0;
  };

  return {
    workspaceDisplayMode: "grid",
    lowDataMode: false,
    toastQueue: [],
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

      const normalizedMessage = message.trim();

      if (!normalizedMessage) return;

      const now = Date.now();
      const key = `${type}\u0000${normalizedMessage}`;
      const cooldownMs = type === "error" ? 5000 : type === "warning" ? 3000 : 1800;
      const previousAt = recentToastAt.get(key);

      if (!action) {
        if (previousAt !== undefined && now - previousAt < cooldownMs) return;

        recentToastAt.set(key, now);
      }

      if (recentToastAt.size > 80) {
        for (const [recentKey, timestamp] of recentToastAt) {
          if (now - timestamp > 15000) recentToastAt.delete(recentKey);
        }

        if (recentToastAt.size > 80) {
          const oldestKey = recentToastAt.keys().next().value;

          if (oldestKey !== undefined) recentToastAt.delete(oldestKey);
        }
      }

      const entry = { id: ++nextToastId, message: normalizedMessage, type, action };

      set((state) => {
        let queue = state.toastQueue;

        if (queue.length >= maxPendingToasts) {
          const lowestPriority = Math.min(...queue.map((item) => getToastPriority(item.type)));

          const discardIndex =
            lowestPriority < getToastPriority(type)
              ? queue.findIndex((item) => getToastPriority(item.type) === lowestPriority)
              : -1;

          if (discardIndex >= 0) {
            queue = [...queue.slice(0, discardIndex), ...queue.slice(discardIndex + 1)];
          } else if (type === "error") {
            queue = queue.slice(1);
          } else {
            return state;
          }
        }

        return { toastQueue: [...queue, entry] };
      });
    },

    setNotificationLevel: (notificationLevel) => set({ notificationLevel }),

    clearToast: () => {
      set((state) =>
        state.toastQueue.length === 0 ? state : { toastQueue: state.toastQueue.slice(1) },
      );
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
  };
};
