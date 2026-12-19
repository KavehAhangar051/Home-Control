import type { StateCreator } from "zustand";
import {
  canBridgeUserEditHardwareConfig,
  canBridgeUserView,
  getActiveAuthUserSnapshot,
  reportAuthAuditEvent,
} from "@/lib/authSessionBridge";
import type { IoTStoreState, MenuSlice } from "../types";

export const createMenuSlice: StateCreator<IoTStoreState, [], [], MenuSlice> = (set, get) => ({
  activeWorkspaceView: "home",
  setActiveWorkspaceView: (view) => {
    const bridgeUser = getActiveAuthUserSnapshot();

    if (!canBridgeUserView(bridgeUser, view)) {
      reportAuthAuditEvent({
        action: "access.denied",
        target: `view:${view}`,
        allowed: false,
        detail: "تلاش برای ورود به بخش بدون مجوز در داشبورد",
      });
      get().showToast("مجوز دسترسی به این بخش را نداری.", "error");
      set({
        activeWorkspaceView: "home",
        isAutomationsMenuOpen: false,
        isMenuOpen: false,
        openSegmentMenuId: null,
      });

      return;
    }

    set({
      activeWorkspaceView: view,
      isAutomationsMenuOpen: false,
      isMenuOpen: false,
      openSegmentMenuId: null,
    });
  },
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
  activeEasySetupTab: "all",
  openSegmentMenuId: null,

  setIsMenuOpen: (o) => set({ isMenuOpen: o }),
  setIsEspDrawerOpen: (o) => set({ isEspDrawerOpen: o }),
  setIsAutomationsMenuOpen: (o) => set({ isAutomationsMenuOpen: o }),
  openAuxNodeModal: (editingNodeId = null) => {
    const bridgeUser = getActiveAuthUserSnapshot();

    if (!canBridgeUserEditHardwareConfig(bridgeUser)) {
      reportAuthAuditEvent({
        action: "access.denied",
        target: "aux_node_modal",
        allowed: false,
        detail: "تلاش برای باز کردن ویرایشگر برد کمکی بدون مجوز پیکربندی",
      });
      get().showToast("مجوز ویرایش پیکربندی سخت‌افزار را نداری.", "error");

      return;
    }

    set({
      isAuxNodeModalOpen: true,
      editingAuxNodeId: editingNodeId ?? null,
    });
  },
  closeAuxNodeModal: () =>
    set({
      isAuxNodeModalOpen: false,
      editingAuxNodeId: null,
    }),
  openCompositeDeviceEditor: (options) => {
    const bridgeUser = getActiveAuthUserSnapshot();

    if (!canBridgeUserEditHardwareConfig(bridgeUser)) {
      reportAuthAuditEvent({
        action: "access.denied",
        target: "composite_device_editor",
        allowed: false,
        detail: "تلاش برای باز کردن ویرایشگر تجهیز ترکیبی بدون مجوز پیکربندی",
      });
      get().showToast("مجوز ویرایش پیکربندی سخت‌افزار را نداری.", "error");

      return;
    }

    set({
      editingCompositeDeviceId: options?.deviceId ?? null,
      compositeDraftGroup: options?.group ?? null,
      activeModulesTab: "devices",
      activeWorkspaceView: "modules",
      isAutomationsMenuOpen: false,
      isMenuOpen: false,
      openSegmentMenuId: null,
    });
  },
  clearCompositeDeviceEditor: () =>
    set({
      editingCompositeDeviceId: null,
      compositeDraftGroup: null,
    }),
  setActiveSettingsTab: (t) => set({ activeSettingsTab: t === "voice-commands" ? "voice" : t }),
  setActiveEasySetupTab: (activeEasySetupTab) => set({ activeEasySetupTab }),
  setActiveModulesTab: (activeModulesTab) => set({ activeModulesTab }),
  setActiveLightingTab: (activeLightingTab) => set({ activeLightingTab }),
  setActiveAutomationsTab: (activeAutomationsTab) => set({ activeAutomationsTab }),
  setOpenSegmentMenuId: (id) => set({ openSegmentMenuId: id }),
});
