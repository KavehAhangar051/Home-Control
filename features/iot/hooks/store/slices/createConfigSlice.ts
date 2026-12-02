import type { StateCreator } from "zustand";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import {
  normalizeSegmentRecord,
  resolveSegmentGroup,
} from "@/features/iot/services/cloudflare/mappers";
import {
  clampAdcResolution,
  clampAdcValue,
  isAnalogInputSegment,
} from "@/features/iot/utils/analogInput";
import {
  clampAnalogValue,
  clampPwmResolution,
  getAnalogMaxDuty,
  isAnalogOutputSegment,
} from "@/features/iot/utils/analogOutput";
import type { ConfigSlice, IoTStoreState } from "../types";

export const createConfigSlice: StateCreator<IoTStoreState, [], [], ConfigSlice> = (set, get) => ({
  auxNodes: [],

  setAuxNodes: (nodes) =>
    set((state) => ({
      auxNodes: typeof nodes === "function" ? nodes(state.auxNodes) : nodes,
    })),

  upsertAuxNode: (node) =>
    set((state) => {
      const exists = state.auxNodes.some((n) => n.nodeId === node.nodeId);

      return {
        auxNodes: exists
          ? state.auxNodes.map((n) => (n.nodeId === node.nodeId ? node : n))
          : [...state.auxNodes, node],
      };
    }),

  removeAuxNode: (nodeId) =>
    set((state) => ({
      auxNodes: state.auxNodes.filter((n) => n.nodeId !== nodeId),
    })),

  updateAuxNodesOnlineStatus: (nodes) =>
    set((state) => {
      if (state.auxNodes.length === 0 || nodes.length === 0) return state;

      const statusById = new Map<number, boolean>();

      for (let i = 0; i < nodes.length; i++) {
        const entry = nodes[i];

        if (typeof entry.online === "boolean") {
          statusById.set(entry.id, entry.online);
        }
      }

      if (statusById.size === 0) return state;

      let changed = false;

      const next = state.auxNodes.map((node) => {
        const nextOnline = statusById.get(node.nodeId);

        if (nextOnline !== undefined && node.online !== nextOnline) {
          changed = true;

          return { ...node, online: nextOnline };
        }

        return node;
      });

      return changed ? { auxNodes: next } : state;
    }),

  applyEspConfig: (config) => {
    if (!config) return;

    const normalizedSegments = (config.segments || []).map(normalizeSegmentRecord);
    const normalizedAuxNodes = Array.isArray(config.auxNodes) ? config.auxNodes : [];

    // Preserve the server segment order as this browser's initial personal
    // ordering and collect every active group referenced by synced segments/aux nodes.
    const legacySegmentOrderByGroup: Record<string, string[]> = {};
    const incomingGroups: string[] = [];
    const incomingGroupSet = new Set<string>();

    const recordIncomingGroup = (rawGroup?: string | null) => {
      const group = resolveSegmentGroup(rawGroup);

      if (!incomingGroupSet.has(group)) {
        incomingGroupSet.add(group);
        incomingGroups.push(group);
      }

      return group;
    };

    for (const segment of normalizedSegments) {
      const group = recordIncomingGroup(segment.group);

      if (!legacySegmentOrderByGroup[group]) {
        legacySegmentOrderByGroup[group] = [];
      }

      legacySegmentOrderByGroup[group].push(segment.id);
    }

    for (const node of normalizedAuxNodes) {
      if (node.groupName?.trim()) {
        recordIncomingGroup(node.groupName);
      }
    }

    const explicitLayoutGroups = Array.isArray(config.layout?.groups_order)
      ? config.layout.groups_order
          .map((g) => (typeof g === "string" ? g.trim() : ""))
          .filter((g) => g.length > 0)
      : [];

    const validGroupSet = new Set<string>([...incomingGroups, ...explicitLayoutGroups]);

    // One-time migration: preserve the old shared layout/appearance as this
    // browser's initial personal defaults. After this, remote config never
    // overwrites a user's local presentation preferences, while groupsOrder
    // stays reconciled with groups present in synced segments.
    const savedPreferences = usePreferencesStore.getState();

    const preferredGroupsOrder = savedPreferences.hasMigratedLegacyDashboardSettings
      ? get().groupsOrder
      : explicitLayoutGroups.length > 0
        ? explicitLayoutGroups
        : savedPreferences.groupsOrder;

    const reconciledGroupsOrder: string[] = [];
    const seenGroups = new Set<string>();

    const pushGroup = (group: string) => {
      if (!seenGroups.has(group)) {
        seenGroups.add(group);
        reconciledGroupsOrder.push(group);
      }
    };

    for (const group of preferredGroupsOrder) {
      if (validGroupSet.has(group)) {
        pushGroup(group);
      }
    }

    for (const group of explicitLayoutGroups) {
      pushGroup(group);
    }

    for (const group of incomingGroups) {
      pushGroup(group);
    }

    const migratedPersonalSettings = savedPreferences.hasMigratedLegacyDashboardSettings
      ? null
      : {
          groupsOrder: reconciledGroupsOrder,
          segmentOrderByGroup:
            Object.keys(legacySegmentOrderByGroup).length > 0
              ? legacySegmentOrderByGroup
              : savedPreferences.segmentOrderByGroup,
          groupConfigs:
            config.layout?.group_configs && typeof config.layout.group_configs === "object"
              ? config.layout.group_configs
              : savedPreferences.groupConfigs,
          groupsCols:
            typeof config.layout?.groups_cols === "number"
              ? config.layout.groups_cols
              : savedPreferences.groupsCols,
          isDark: config.preferences?.theme_mode
            ? config.preferences.theme_mode !== "light"
            : savedPreferences.isDark,
          accent3: config.preferences?.accent_color_3 || savedPreferences.accent3,
          accent4: config.preferences?.accent_color_4 || savedPreferences.accent4,
          darkBlackness:
            typeof config.preferences?.dark_blackness === "number" &&
            Number.isFinite(config.preferences.dark_blackness)
              ? Math.min(100, Math.max(0, Math.round(config.preferences.dark_blackness)))
              : savedPreferences.darkBlackness,
          lightWhiteness:
            typeof config.preferences?.light_whiteness === "number" &&
            Number.isFinite(config.preferences.light_whiteness)
              ? Math.min(100, Math.max(0, Math.round(config.preferences.light_whiteness)))
              : savedPreferences.lightWhiteness,
          animationsEnabled:
            typeof config.preferences?.animations_enabled === "boolean"
              ? config.preferences.animations_enabled
              : savedPreferences.animationsEnabled,
          animationsFps:
            typeof config.preferences?.animations_fps === "number"
              ? config.preferences.animations_fps
              : savedPreferences.animationsFps,
          headerTitle: config.preferences?.header_title || savedPreferences.headerTitle,
          manualSaveMode:
            typeof config.preferences?.manual_save_mode === "boolean"
              ? config.preferences.manual_save_mode
              : savedPreferences.manualSaveMode,
        };

    if (migratedPersonalSettings) {
      usePreferencesStore.setState({
        ...migratedPersonalSettings,
        hasMigratedLegacyDashboardSettings: true,
      });
    }

    const importedPins: Record<string, boolean> = {};
    const importedAnalogValues: Record<string, number> = {};
    const importedLastNonZero: Record<string, number> = {};
    const importedResolutions: Record<string, number> = {};

    for (let i = 0; i < normalizedSegments.length; i++) {
      const seg = normalizedSegments[i];

      if (!seg.pin) continue;

      if (isAnalogOutputSegment(seg)) {
        const res = clampPwmResolution(seg.pwmResolution);
        const maxDuty = getAnalogMaxDuty(res);
        importedResolutions[seg.pin] = res;

        if (seg.analogValue !== undefined) {
          const duty = clampAnalogValue(seg.analogValue, res);
          importedAnalogValues[seg.pin] = duty;
          importedPins[seg.pin] = seg.state !== undefined ? seg.state : duty > 0;

          if (duty > 0) {
            importedLastNonZero[seg.pin] = duty;
          }
        } else if (seg.state !== undefined) {
          importedPins[seg.pin] = seg.state;
        }

        if (seg.lastNonZeroValue !== undefined && seg.lastNonZeroValue > 0) {
          importedLastNonZero[seg.pin] = Math.max(1, clampAnalogValue(seg.lastNonZeroValue, res));
        } else if (importedLastNonZero[seg.pin] === undefined) {
          importedLastNonZero[seg.pin] = maxDuty;
        }
      } else if (isAnalogInputSegment(seg)) {
        const res = clampAdcResolution(seg.adcResolution);
        importedResolutions[seg.pin] = res;

        if (seg.analogValue !== undefined) {
          importedAnalogValues[seg.pin] = clampAdcValue(seg.analogValue, res);
        }

        if (seg.state !== undefined) {
          importedPins[seg.pin] = seg.state;
        }
      } else if (seg.state !== undefined) {
        importedPins[seg.pin] = seg.state;
      }
    }

    set((state) => {
      const mergedPinsState = { ...state.pinsState };
      let hasSeededPin = false;

      for (const [pin, kvValue] of Object.entries(importedPins)) {
        // ESP32 RAM is live SSOT; seed from KV only if live pin state is not yet populated
        if (mergedPinsState[pin] === undefined) {
          mergedPinsState[pin] = kvValue;
          hasSeededPin = true;
        }
      }

      const mergedAnalog = { ...state.pinsAnalogValue };
      let hasSeededAnalog = false;

      for (const [pin, kvAnalog] of Object.entries(importedAnalogValues)) {
        if (mergedAnalog[pin] === undefined) {
          mergedAnalog[pin] = kvAnalog;
          hasSeededAnalog = true;
        }
      }

      const mergedLastNonZero = { ...state.pinsLastNonZeroValue };
      let hasSeededLastNonZero = false;

      for (const [pin, kvLast] of Object.entries(importedLastNonZero)) {
        if (mergedLastNonZero[pin] === undefined) {
          mergedLastNonZero[pin] = kvLast;
          hasSeededLastNonZero = true;
        }
      }

      const mergedResolutions = { ...state.pinsPwmResolution };
      let hasSeededResolutions = false;

      for (const [pin, kvRes] of Object.entries(importedResolutions)) {
        if (mergedResolutions[pin] === undefined) {
          mergedResolutions[pin] = kvRes;
          hasSeededResolutions = true;
        }
      }

      const nextSelectedGroupFilter =
        state.selectedGroupFilter && !seenGroups.has(state.selectedGroupFilter)
          ? null
          : state.selectedGroupFilter;

      return {
        segments: normalizedSegments,
        auxNodes: normalizedAuxNodes,
        ...migratedPersonalSettings,
        groupsOrder: reconciledGroupsOrder,
        selectedGroupFilter: nextSelectedGroupFilter,
        automations: config.automations || [],
        macros: config.macros || [],
        voiceCommands: config.voiceCommands || [],
        wifiNetworks: config.wifi?.networks ?? state.wifiNetworks,
        wifiNetworksConfigured: Array.isArray(config.wifi?.networks)
          ? true
          : state.wifiNetworksConfigured,
        wifiApConfig: config.wifi?.access_point ?? state.wifiApConfig,
        unsavedChangesCount: 0,
        pinsState: hasSeededPin ? mergedPinsState : state.pinsState,
        pinsAnalogValue: hasSeededAnalog ? mergedAnalog : state.pinsAnalogValue,
        pinsLastNonZeroValue: hasSeededLastNonZero ? mergedLastNonZero : state.pinsLastNonZeroValue,
        pinsPwmResolution: hasSeededResolutions ? mergedResolutions : state.pinsPwmResolution,
      };
    });

    if (config.mqtt && typeof window !== "undefined") {
      const currentMqtt = get().mqttConfig;
      set({ mqttConfig: config.mqtt });

      const changed =
        !currentMqtt ||
        currentMqtt.broker_ws_url !== config.mqtt.broker_ws_url ||
        currentMqtt.base_topic !== config.mqtt.base_topic ||
        currentMqtt.qos !== config.mqtt.qos ||
        currentMqtt.broker_host !== config.mqtt.broker_host ||
        currentMqtt.broker_port !== config.mqtt.broker_port ||
        currentMqtt.username !== config.mqtt.username ||
        currentMqtt.password !== config.mqtt.password;

      if (changed) {
        import("@/features/iot/services/mqttService")
          .then((m) => {
            if (m.reconnectMqtt) m.reconnectMqtt();
          })
          .catch((e) => console.error("Failed to load mqttService for reconnect:", e));
      }
    }
  },
});
