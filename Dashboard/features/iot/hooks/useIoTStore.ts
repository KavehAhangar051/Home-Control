"use client";

import { subscribeActiveAuthUserSnapshot } from "@/lib/authSessionBridge";
import { hydrateVoiceScope, readVoiceJournal, voiceScope } from "../services/voiceCommandJournal";
import { subscribeCloudflareWorkerUrl } from "../services/cloudflare/config";
import { create, type StateCreator } from "zustand";
import { devtools, subscribeWithSelector } from "zustand/middleware";
import { registerIoTStoreBridge } from "@/features/iot/services/storeBridge";
import { createAestheticSlice } from "./store/slices/createAestheticSlice";
import { createConfigSlice } from "./store/slices/createConfigSlice";
import { createGroupsSlice } from "./store/slices/createGroupsSlice";
import { createMenuSlice } from "./store/slices/createMenuSlice";
import { createSegmentsSlice } from "./store/slices/createSegmentsSlice";
import { createSyncSlice } from "./store/slices/createSyncSlice";
import { createSystemSlice } from "./store/slices/createSystemSlice";
import { createUiSlice, readSavedDisplayMode } from "./store/slices/createUiSlice";
import type { IoTStoreState } from "./store/types";
import { usePreferencesStore } from "./usePreferencesStore";

const createIoTStoreState: StateCreator<IoTStoreState, [], []> = (...a) => ({
  ...createSegmentsSlice(...a),
  ...createGroupsSlice(...a),
  ...createSyncSlice(...a),
  ...createSystemSlice(...a),
  ...createUiSlice(...a),
  ...createConfigSlice(...a),
  ...createMenuSlice(...a),
  ...createAestheticSlice(...a),
});

const iotStoreCreator = subscribeWithSelector(createIoTStoreState);

export const useIoTStore =
  process.env.NODE_ENV === "development"
    ? create<IoTStoreState>()(
        devtools(iotStoreCreator, {
          name: "HomeControlIoTStore",
          enabled: true,
        }),
      )
    : create<IoTStoreState>()(iotStoreCreator);

let currentVoiceScope = voiceScope();

function hydrateScopedVoiceCommands() {
  const scope = voiceScope();

  if (scope === currentVoiceScope) return;
  const voiceCommands = hydrateVoiceScope(currentVoiceScope, useIoTStore.getState().voiceCommands);
  currentVoiceScope = scope;
  useIoTStore.setState({ voiceCommands });
}

/** An empty hardware fallback is not a voice edit or an acknowledgement of pending IDs. */
export function resetOfflineWorkspace() {
  const journal = readVoiceJournal();
  useIoTStore.setState({
    segments: [],
    compositeDevices: [],
    ...(journal && { voiceCommands: journal.commands }),
  });
}

subscribeActiveAuthUserSnapshot(hydrateScopedVoiceCommands);

subscribeCloudflareWorkerUrl(hydrateScopedVoiceCommands);

/**
 * Personal presentation settings are persisted in the dedicated browser-local
 * preferences store. Keep the live IoT store as the UI-facing API so existing
 * components and actions do not need to know where those settings are stored.
 */
const selectPersonalDashboardPreferences = (state: IoTStoreState) => ({
  groupsOrder: state.groupsOrder,
  segmentOrderByGroup: state.segmentOrderByGroup,
  groupConfigs: state.groupConfigs,
  groupsCols: state.groupsCols,
  workspaceDisplayMode: state.workspaceDisplayMode,
  isDark: state.isDark,
  accent3: state.accent3,
  accent4: state.accent4,
  darkBlackness: state.darkBlackness,
  lightWhiteness: state.lightWhiteness,
  animationsEnabled: state.animationsEnabled,
  headerTitle: state.headerTitle,
  selectedFont: state.selectedFont,
  isSidebarCollapsed: state.isSidebarCollapsed,
  manualSaveMode: state.manualSaveMode,
});

let isApplyingPreferencesSnapshot = false;

function applyPreferencesSnapshotToIoTStore(savedPreferences: {
  groupsOrder: string[];
  segmentOrderByGroup: Record<string, string[]>;
  groupConfigs: Record<string, { maxCols: number; icon?: string }>;
  groupsCols: number;
  workspaceDisplayMode?: IoTStoreState["workspaceDisplayMode"];
  isDark: boolean;
  accent3: string;
  accent4: string;
  darkBlackness: number;
  lightWhiteness: number;
  animationsEnabled: boolean;
  headerTitle: string;
  selectedFont: IoTStoreState["selectedFont"];
  isSidebarCollapsed: boolean;
  manualSaveMode: boolean;
}): void {
  isApplyingPreferencesSnapshot = true;

  try {
    useIoTStore.setState({
      groupsOrder: savedPreferences.groupsOrder,
      segmentOrderByGroup: savedPreferences.segmentOrderByGroup,
      groupConfigs: savedPreferences.groupConfigs,
      groupsCols: savedPreferences.groupsCols,
      workspaceDisplayMode: savedPreferences.workspaceDisplayMode ?? readSavedDisplayMode(),
      isDark: savedPreferences.isDark,
      accent3: savedPreferences.accent3,
      accent4: savedPreferences.accent4,
      darkBlackness: savedPreferences.darkBlackness,
      lightWhiteness: savedPreferences.lightWhiteness,
      animationsEnabled: savedPreferences.animationsEnabled,
      headerTitle: savedPreferences.headerTitle,
      selectedFont: savedPreferences.selectedFont,
      isSidebarCollapsed: savedPreferences.isSidebarCollapsed,
      manualSaveMode: savedPreferences.manualSaveMode,
    });
  } finally {
    isApplyingPreferencesSnapshot = false;
  }
}

applyPreferencesSnapshotToIoTStore(usePreferencesStore.getState());

usePreferencesStore.persist.onFinishHydration((hydratedPreferences) => {
  applyPreferencesSnapshotToIoTStore(hydratedPreferences);
});

useIoTStore.subscribe((state, previousState) => {
  if (isApplyingPreferencesSnapshot) return;

  const preferencesChanged =
    state.groupsOrder !== previousState.groupsOrder ||
    state.segmentOrderByGroup !== previousState.segmentOrderByGroup ||
    state.groupConfigs !== previousState.groupConfigs ||
    state.groupsCols !== previousState.groupsCols ||
    state.workspaceDisplayMode !== previousState.workspaceDisplayMode ||
    state.isDark !== previousState.isDark ||
    state.accent3 !== previousState.accent3 ||
    state.accent4 !== previousState.accent4 ||
    state.darkBlackness !== previousState.darkBlackness ||
    state.lightWhiteness !== previousState.lightWhiteness ||
    state.animationsEnabled !== previousState.animationsEnabled ||
    state.headerTitle !== previousState.headerTitle ||
    state.selectedFont !== previousState.selectedFont ||
    state.isSidebarCollapsed !== previousState.isSidebarCollapsed ||
    state.manualSaveMode !== previousState.manualSaveMode;

  if (!preferencesChanged) return;

  usePreferencesStore.setState({
    ...selectPersonalDashboardPreferences(state),
    hasMigratedLegacyDashboardSettings: true,
  });
});

registerIoTStoreBridge(() => useIoTStore.getState());
