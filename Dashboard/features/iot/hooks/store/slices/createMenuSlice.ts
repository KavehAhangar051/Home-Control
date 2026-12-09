import type { StateCreator } from "zustand";
import type { IoTStoreState, MenuSlice } from "../types";

export const createMenuSlice: StateCreator<IoTStoreState, [], [], MenuSlice> = (set) => ({
  activeWorkspaceView: "home",
  setActiveWorkspaceView: (view) =>
    set({
      activeWorkspaceView: view,
      isAutomationsMenuOpen: false,
      isMenuOpen: false,
      openSegmentMenuId: null,
    }),
  isMenuOpen: false,
  isEspDrawerOpen: false,
  isAutomationsMenuOpen: false,
  isAuxNodeModalOpen: false,
  editingAuxNodeId: null,
  editingCompositeDeviceId: null,
  compositeDraftGroup: null,
  activeSettingsTab: "layout",
  activeModulesTab: "add",
  activeLightingTab: "flasher",
  activeAutomationsTab: "create",
  openSegmentMenuId: null,

  setIsMenuOpen: (o) => set({ isMenuOpen: o }),
  setIsEspDrawerOpen: (o) => set({ isEspDrawerOpen: o }),
  setIsAutomationsMenuOpen: (o) => set({ isAutomationsMenuOpen: o }),
  openAuxNodeModal: (editingNodeId = null) =>
    set({
      isAuxNodeModalOpen: true,
      editingAuxNodeId: editingNodeId ?? null,
    }),
  closeAuxNodeModal: () =>
    set({
      isAuxNodeModalOpen: false,
      editingAuxNodeId: null,
    }),
  openCompositeDeviceEditor: (options) =>
    set({
      editingCompositeDeviceId: options?.deviceId ?? null,
      compositeDraftGroup: options?.group ?? null,
      activeModulesTab: "devices",
      activeWorkspaceView: "modules",
      isAutomationsMenuOpen: false,
      isMenuOpen: false,
      openSegmentMenuId: null,
    }),
  clearCompositeDeviceEditor: () =>
    set({
      editingCompositeDeviceId: null,
      compositeDraftGroup: null,
    }),
  setActiveSettingsTab: (t) => set({ activeSettingsTab: t === "voice-commands" ? "voice" : t }),
  setActiveModulesTab: (activeModulesTab) => set({ activeModulesTab }),
  setActiveLightingTab: (activeLightingTab) => set({ activeLightingTab }),
  setActiveAutomationsTab: (activeAutomationsTab) => set({ activeAutomationsTab }),
  setOpenSegmentMenuId: (id) => set({ openSegmentMenuId: id }),
});
