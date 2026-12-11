"use client";

import { create } from "zustand";
import { subscribeWithSelector } from "zustand/middleware";
import { REFRESH_CLOUDFLARE_CONFIG_EVENT, useIoTStore } from "@/features/iot";
import {
  type BridgeAuthUserSnapshot,
  registerAuthAuditReporter,
  registerAuthSessionExpiredHandler,
  setActiveAuthBackend,
  setActiveAuthUserSnapshot,
  setAuthBearerToken,
} from "@/lib/authSessionBridge";
import { hydrateLocalStorageVault, removeKv } from "@/lib/localDb/indexedKv";
import {
  bootstrapOwnerAccount,
  changeOwnAccountPassword,
  clearAuthBackendCache,
  createUserAccount,
  deleteUserAccount,
  fetchAllUsers,
  fetchAuthAuditLogs,
  loginAccount,
  logoutAccount,
  probeAuthStatus,
  recordLocalAuditActivity,
  resetUserAccountPassword,
  updateOwnAccountProfile,
  updateUserAccount,
} from "../services/authClient";
import type {
  AuditLogEntry,
  AuthActionResult,
  AuthSession,
  AuthStatusSnapshot,
  AuthUser,
  BootstrapOwnerInput,
  CreateUserInput,
  LoginInput,
  UpdateOwnProfileInput,
  UpdateUserInput,
} from "../types";

export interface AuthStoreState {
  status: AuthStatusSnapshot | null;
  session: AuthSession | null;
  users: AuthUser[];
  auditLogs: AuditLogEntry[];
  isCheckingStatus: boolean;
  isSubmitting: boolean;
  isLoadingUsers: boolean;
  isLoadingAudit: boolean;
  authError: string | null;

  initializeAuthStatus: () => Promise<void>;
  refreshAfterWorkerChange: (workerUrl?: string) => Promise<void>;
  bootstrapOwner: (input: BootstrapOwnerInput) => Promise<AuthActionResult<AuthSession>>;
  login: (input: LoginInput) => Promise<AuthActionResult<AuthSession>>;
  logout: () => Promise<void>;
  clearAuthError: () => void;

  loadUsers: () => Promise<AuthActionResult<AuthUser[]>>;
  createUser: (input: CreateUserInput) => Promise<AuthActionResult<AuthUser>>;
  updateUser: (userId: string, input: UpdateUserInput) => Promise<AuthActionResult<AuthUser>>;
  deleteUser: (userId: string) => Promise<AuthActionResult<void>>;
  resetUserPassword: (userId: string, newPassword: string) => Promise<AuthActionResult<void>>;
  changeOwnPassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<AuthActionResult<void>>;
  updateOwnProfile: (input: UpdateOwnProfileInput) => Promise<AuthActionResult<AuthUser>>;
  loadAuditLogs: () => Promise<AuthActionResult<AuditLogEntry[]>>;
}

function toBridgeSnapshot(user: AuthUser): BridgeAuthUserSnapshot {
  return {
    id: user.id,
    username: user.username,
    displayName: user.profile.displayName,
    role: user.role,
    status: user.status,
    permissions: {
      allowedViews: [...user.permissions.allowedViews],
      deviceAccess: {
        mode: user.permissions.deviceAccess.mode,
        groups: [...user.permissions.deviceAccess.groups],
        segmentIds: [...user.permissions.deviceAccess.segmentIds],
        compositeDeviceIds: [...user.permissions.deviceAccess.compositeDeviceIds],
      },
      canControlOutputs: user.permissions.canControlOutputs,
      canExecuteMacros: user.permissions.canExecuteMacros,
      canUseVoiceCommands: user.permissions.canUseVoiceCommands,
      canEditHardwareConfig: user.permissions.canEditHardwareConfig,
    },
  };
}

function syncSessionToBridge(session: AuthSession | null): void {
  if (!session) {
    setAuthBearerToken(null);
    setActiveAuthBackend(null);
    setActiveAuthUserSnapshot(null);

    return;
  }

  setAuthBearerToken(session.accessToken);
  setActiveAuthBackend(session.backend);
  setActiveAuthUserSnapshot(toBridgeSnapshot(session.user));
}

function clearProtectedWorkspaceRuntime(): void {
  if (typeof window !== "undefined") {
    void removeKv("cached_esp_config");
  }

  useIoTStore.setState({
    segments: [],
    compositeDevices: [],
    auxNodes: [],
    automations: [],
    macros: [],
    voiceCommands: [],
    wifiNetworks: [],
    wifiNetworksConfigured: false,
    wifiApConfig: null,
    mqttConfig: null,
    pinsState: {},
    pinsAnalogValue: {},
    pinsLastNonZeroValue: {},
    pinsPwmResolution: {},
    autoOffRemaining: {},
    selectedGroupFilter: null,
    activeWorkspaceView: "home",
    isMenuOpen: false,
    isEspDrawerOpen: false,
    isAutomationsMenuOpen: false,
  });
}

registerAuthAuditReporter((event) => {
  void recordLocalAuditActivity(event.action, event.target, event.allowed, event.detail);
});

function triggerCloudflareConfigRefresh(): void {
  if (typeof window === "undefined") return;

  window.dispatchEvent(new CustomEvent(REFRESH_CLOUDFLARE_CONFIG_EVENT));
}

export const useAuthStore = create<AuthStoreState>()(
  subscribeWithSelector((set, get) => ({
    status: null,
    session: null,
    users: [],
    auditLogs: [],
    isCheckingStatus: true,
    isSubmitting: false,
    isLoadingUsers: false,
    isLoadingAudit: false,
    authError: null,

    clearAuthError: () => set({ authError: null }),

    initializeAuthStatus: async () => {
      set({ isCheckingStatus: true, authError: null });
      await hydrateLocalStorageVault();
      const result = await probeAuthStatus();

      if (!result.ok || !result.data) {
        set({
          isCheckingStatus: false,
          authError: result.error || "بررسی وضعیت ورود ناموفق بود.",
        });

        return;
      }

      set({
        status: result.data.status,
        isCheckingStatus: false,
      });
    },

    refreshAfterWorkerChange: async (workerUrl) => {
      clearAuthBackendCache(workerUrl);
      await get().initializeAuthStatus();
    },

    bootstrapOwner: async (input) => {
      set({ isSubmitting: true, authError: null });
      const result = await bootstrapOwnerAccount(input);

      if (!result.ok || !result.data) {
        set({
          isSubmitting: false,
          authError: result.error || "ثبت حساب رئیس سامانه ناموفق بود.",
        });

        return result;
      }

      syncSessionToBridge(result.data);
      set({
        session: result.data,
        status: {
          authEnabled: true,
          initialized: true,
          workspaceName: input.workspaceName.trim() || "خانه هوشمند",
          requiresSetupKey: false,
          backend: result.data.backend,
        },
        users: [result.data.user],
        isSubmitting: false,
        authError: null,
      });

      triggerCloudflareConfigRefresh();

      return result;
    },

    login: async (input) => {
      set({ isSubmitting: true, authError: null });
      const result = await loginAccount(input);

      if (!result.ok || !result.data) {
        set({
          isSubmitting: false,
          authError: result.error || "ورود ناموفق بود.",
        });

        return result;
      }

      syncSessionToBridge(result.data);
      set({
        session: result.data,
        isSubmitting: false,
        authError: null,
      });

      triggerCloudflareConfigRefresh();

      return result;
    },

    logout: async () => {
      await logoutAccount();
      syncSessionToBridge(null);
      clearProtectedWorkspaceRuntime();
      set({
        session: null,
        users: [],
        auditLogs: [],
        authError: null,
      });
    },

    loadUsers: async () => {
      set({ isLoadingUsers: true });
      const result = await fetchAllUsers();

      if (result.ok && result.data) {
        set({ users: result.data, isLoadingUsers: false });
      } else {
        set({ isLoadingUsers: false });
      }

      return result;
    },

    createUser: async (input) => {
      const result = await createUserAccount(input);

      if (result.ok && result.data) {
        const created = result.data;
        set((state) => ({ users: [...state.users, created] }));
      }

      return result;
    },

    updateUser: async (userId, input) => {
      const result = await updateUserAccount(userId, input);

      if (result.ok && result.data) {
        const updated = result.data;
        set((state) => {
          const nextUsers = state.users.map((item) => (item.id === userId ? updated : item));

          if (state.session && state.session.user.id === userId) {
            const nextSession: AuthSession = { ...state.session, user: updated };
            syncSessionToBridge(nextSession);

            return { users: nextUsers, session: nextSession };
          }

          return { users: nextUsers };
        });
      }

      return result;
    },

    deleteUser: async (userId) => {
      const result = await deleteUserAccount(userId);

      if (result.ok) {
        set((state) => ({
          users: state.users.filter((item) => item.id !== userId),
        }));
      }

      return result;
    },

    resetUserPassword: async (userId, newPassword) => {
      return resetUserAccountPassword(userId, newPassword);
    },

    changeOwnPassword: async (currentPassword, newPassword) => {
      return changeOwnAccountPassword(currentPassword, newPassword);
    },

    updateOwnProfile: async (input) => {
      const result = await updateOwnAccountProfile(input);

      if (result.ok && result.data) {
        const updated = result.data;
        set((state) => {
          const nextUsers = state.users.map((item) => (item.id === updated.id ? updated : item));

          if (state.session) {
            const nextSession: AuthSession = { ...state.session, user: updated };
            syncSessionToBridge(nextSession);

            return { users: nextUsers, session: nextSession };
          }

          return { users: nextUsers };
        });
      }

      return result;
    },

    loadAuditLogs: async () => {
      set({ isLoadingAudit: true });
      const result = await fetchAuthAuditLogs();

      if (result.ok && result.data) {
        set({ auditLogs: result.data, isLoadingAudit: false });
      } else {
        set({ isLoadingAudit: false });
      }

      return result;
    },
  })),
);

registerAuthSessionExpiredHandler(() => {
  if (!useAuthStore.getState().session) return;

  syncSessionToBridge(null);
  clearProtectedWorkspaceRuntime();
  useAuthStore.setState({
    session: null,
    users: [],
    auditLogs: [],
    authError: "نشست کاربری منقضی شده یا نامعتبر است؛ لطفاً دوباره وارد شوید.",
  });
});
