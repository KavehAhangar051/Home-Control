"use client";

import * as v from "valibot";
import { create } from "zustand";
import { subscribeWithSelector } from "zustand/middleware";
import {
  buildEspConfig,
  getCloudflareWorkerUrl,
  REFRESH_CLOUDFLARE_CONFIG_EVENT,
  subscribeCloudflareWorkerUrl,
  syncCloudflareWorkerUrlFromStorage,
  useIoTStore,
} from "@/features/iot";
import {
  type BridgeAuthUserSnapshot,
  notifyAuthSessionExpired,
  registerAuthAuditReporter,
  registerAuthSessionExpiredHandler,
  setActiveAuthBackend,
  setActiveAuthUserSnapshot,
  setAuthBearerToken,
} from "@/lib/authSessionBridge";
import { cancelIdleStorageWrite } from "@/lib/asyncScheduler";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { hydrateLocalStorageVault, removeKv } from "@/lib/localDb/indexedKv";
import {
  changeOwnAccountPassword,
  clearAuthBackendCache,
  clearLocalOnlyAuthMode,
  createUserAccount,
  deleteUserAccount,
  fetchAllUsers,
  fetchAuthAuditLogs,
  getInstantLocalFallbackStatus,
  logoutAccount,
  probeAuthStatus,
  quickStartLocalAccount,
  recordLocalAuditActivity,
  resetUserAccountPassword,
  restoreAuthSession,
  restoreLocalOnlyAuthMode,
  signInAccount,
  type AccountUpdate,
  updateUserAccount,
} from "../services/authClient";
import { stagePendingLocalMigrationConfig } from "../services/localMigrationConfig";
import { createDeviceGuestSession } from "../services/deviceGuestSession";
import { readTabSession, saveTabSession, sealTabSession } from "../services/tabSession";
import type {
  AuditLogEntry,
  AuthActionResult,
  AuthSession,
  AuthStatusSnapshot,
  AuthUser,
  BootstrapOwnerInput,
  CreateUserInput,
  LoginInput,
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
  switchToCloudflareAuth: () => Promise<void>;
  continueLocalNow: () => Promise<void>;
  enterDeviceGuestMode: () => Promise<AuthActionResult<AuthSession>>;
  quickStartLocal: (workspaceName?: string) => Promise<AuthActionResult<AuthSession>>;
  signIn: typeof signIn;
  logout: () => Promise<void>;
  clearAuthError: () => void;

  loadUsers: () => Promise<AuthActionResult<AuthUser[]>>;
  createUser: (input: CreateUserInput) => Promise<AuthActionResult<AuthUser>>;
  updateUser: (change: AccountUpdate) => Promise<AuthActionResult<AuthUser>>;
  deleteUser: (userId: string) => Promise<AuthActionResult<void>>;
  resetUserPassword: (userId: string, newPassword: string) => Promise<AuthActionResult<void>>;
  changeOwnPassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<AuthActionResult<void>>;
  loadAuditLogs: () => Promise<AuthActionResult<AuditLogEntry[]>>;
}

function toBridgeSnapshot(user: AuthUser, deviceGuest = false): BridgeAuthUserSnapshot {
  return {
    id: user.id,
    username: user.username,
    displayName: user.profile.displayName,
    role: deviceGuest ? "guest" : user.role,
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

let expiryTimer: number | undefined;

function scheduleExpiry(expiresAt: number): void {
  const delay = Math.min(expiresAt - Date.now(), 2_147_483_647);
  expiryTimer = window.setTimeout(() => {
    if (Date.now() >= expiresAt) notifyAuthSessionExpired();
    else scheduleExpiry(expiresAt);
  }, delay);
}

function syncSessionToBridge(session: AuthSession | null): void {
  if (globalThis.window) {
    window.clearTimeout(expiryTimer);

    if (session && !session.deviceGuest) scheduleExpiry(session.expiresAt);
  }

  if (!session) {
    setAuthBearerToken(null);
    setActiveAuthBackend(null);
    setActiveAuthUserSnapshot(null);

    return;
  }

  setAuthBearerToken(session.deviceGuest ? null : session.accessToken);
  setActiveAuthBackend(session.backend);

  const bridgeSnapshot = toBridgeSnapshot(session.user, session.deviceGuest === true);

  if (!session.deviceGuest) {
    bridgeSnapshot.expiresAt = session.expiresAt;
  }

  bridgeSnapshot.localOnly = session.localOnly === true;
  setActiveAuthUserSnapshot(bridgeSnapshot);
}

function clearProtectedWorkspaceRuntime(): Promise<void> {
  let cacheRemoval = Promise.resolve();

  if (typeof window !== "undefined") {
    cancelIdleStorageWrite(STORAGE_KEYS.CACHED_ESP_CONFIG);
    cacheRemoval = removeKv(STORAGE_KEYS.CACHED_ESP_CONFIG).catch(() => undefined);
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

  return cacheRemoval;
}

registerAuthAuditReporter((event) => {
  void recordLocalAuditActivity(event.action, event.target, event.allowed, event.detail);
});

function triggerCloudflareConfigRefresh(): void {
  if (typeof window === "undefined") return;

  window.dispatchEvent(new CustomEvent(REFRESH_CLOUDFLARE_CONFIG_EVENT));
}

const AUTH_SYNC_CHANNEL_NAME = "home-control-auth-sync-v1";

const AUTH_SYNC_SENDER_ID = globalThis.crypto?.randomUUID
  ? globalThis.crypto.randomUUID()
  : `tab-${Math.random().toString(36).slice(2)}`;

const authSyncPayloadSchema = v.object({
  type: v.picklist(["auth-logout", "auth-signed-in", "auth-guest-exit"]),
  senderId: v.pipe(v.string(), v.nonEmpty()),
});

type AuthSyncBroadcastPayload = v.InferOutput<typeof authSyncPayloadSchema>;

let authSyncChannel: BroadcastChannel | null = null;

function getAuthSyncChannel(): BroadcastChannel | null {
  if (authSyncChannel) return authSyncChannel;

  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }

  try {
    authSyncChannel = new BroadcastChannel(AUTH_SYNC_CHANNEL_NAME);
    authSyncChannel.onmessage = (event: MessageEvent<AuthSyncBroadcastPayload | null>) => {
      const parsed = v.safeParse(authSyncPayloadSchema, event.data);

      if (!parsed.success || parsed.output.senderId === AUTH_SYNC_SENDER_ID) {
        return;
      }

      if (parsed.output.type === "auth-logout") {
        const state = useAuthStore.getState();

        if (state.session?.deviceGuest) {
          void endDeviceGuestSession(false).then(() =>
            useAuthStore.getState().initializeAuthStatus(),
          );
        } else {
          endSession(null, false);
        }

        return;
      }

      if (parsed.output.type === "auth-guest-exit") {
        if (useAuthStore.getState().session?.deviceGuest) {
          void endDeviceGuestSession(false).then(() =>
            useAuthStore.getState().initializeAuthStatus(),
          );
        }

        return;
      }

      if (parsed.output.type === "auth-signed-in") {
        const state = useAuthStore.getState();

        if (state.session?.deviceGuest) {
          void endDeviceGuestSession(false).then(() =>
            useAuthStore.getState().initializeAuthStatus(),
          );
        } else if (!state.session && !state.isSubmitting) {
          void state.initializeAuthStatus();
        }
      }
    };

    return authSyncChannel;
  } catch {
    return null;
  }
}

function postAuthSyncMessage(type: "auth-logout" | "auth-signed-in" | "auth-guest-exit"): void {
  try {
    const payload: AuthSyncBroadcastPayload = {
      type,
      senderId: AUTH_SYNC_SENDER_ID,
    };

    getAuthSyncChannel()?.postMessage(payload);
  } catch {
    // Ignore BroadcastChannel errors in restricted WebViews.
  }
}

// A slower boot, sign-in or Worker response must not undo logout or a more recent operation.
let authRevision = 0;
let hasHydratedInitialWorkerUrl = false;
let sessionRestoreRetryCount = 0;

function endDeviceGuestSession(broadcast = true): Promise<void> {
  authRevision++;
  const clearingTicket = saveTabSession(null);
  syncSessionToBridge(null);
  useAuthStore.setState({
    session: null,
    users: [],
    auditLogs: [],
    status: null,
    isCheckingStatus: true,
    isSubmitting: false,
    authError: null,
  });

  // Keep the device-local dashboard data intact when a guest leaves.
  if (broadcast) postAuthSyncMessage("auth-guest-exit");

  return clearingTicket.then(() => undefined);
}

function endSession(authError: string | null, broadcast = true): Promise<void> {
  authRevision++;
  const clearingTicket = broadcast ? saveTabSession(null) : Promise.resolve();
  syncSessionToBridge(null);
  const clearingWorkspace = clearProtectedWorkspaceRuntime();
  useAuthStore.setState({
    session: null,
    users: [],
    auditLogs: [],
    isCheckingStatus: false,
    isSubmitting: false,
    authError,
  });

  if (broadcast) {
    postAuthSyncMessage("auth-logout");
  }

  return Promise.all([clearingTicket, clearingWorkspace]).then(() => undefined);
}

async function signIn(
  input: LoginInput | BootstrapOwnerInput,
): Promise<AuthActionResult<AuthSession>> {
  const revision = ++authRevision;
  const workerUrl = getCloudflareWorkerUrl();
  useAuthStore.setState({ isSubmitting: true, authError: null });
  const result = await signInAccount(input);
  const session = result.data;
  const sealed = result.ok && session ? await sealTabSession(session, workerUrl) : null;

  if (revision !== authRevision) return { ok: false };

  if (!result.ok || !session || session.expiresAt <= Date.now()) {
    const error = result.error || "ورود ناموفق بود.";
    useAuthStore.setState({ isSubmitting: false, authError: error });

    return { ...result, ok: false, error };
  }

  await saveTabSession(sealed);

  if (revision !== authRevision) return { ok: false };

  syncSessionToBridge(session);

  if ("workspaceName" in input) {
    useAuthStore.setState({
      status: {
        authEnabled: true,
        initialized: true,
        workspaceName: input.workspaceName.trim() || "خانه هوشمند",
        requiresSetupKey: false,
        backend: session.backend,
        ...(session.localOnly !== undefined ? { localOnly: session.localOnly } : {}),
      },
      users: [session.user],
    });
  }

  const previousStatus = useAuthStore.getState().status;

  if (
    !("workspaceName" in input) &&
    session.backend === "cloudflare" &&
    previousStatus?.backend !== "cloudflare"
  ) {
    useAuthStore.setState({
      status: {
        authEnabled: true,
        initialized: true,
        workspaceName: previousStatus?.workspaceName || "خانه هوشمند",
        requiresSetupKey: false,
        backend: "cloudflare",
      },
    });
  }

  sessionRestoreRetryCount = 0;
  useAuthStore.setState({ session, isSubmitting: false, authError: null });
  postAuthSyncMessage("auth-signed-in");
  triggerCloudflareConfigRefresh();

  return result;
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
      if (get().session || get().isSubmitting) return;

      getAuthSyncChannel();
      const revision = ++authRevision;
      set({ isCheckingStatus: true, authError: null });
      // Guard against stalled IndexedDB/WebView storage or captive-portal hangs.
      const guardTimer = globalThis.setTimeout(() => {
        if (revision === authRevision && useAuthStore.getState().isCheckingStatus) {
          set({
            status: getInstantLocalFallbackStatus(
              globalThis.navigator?.onLine === false ? "offline" : "timeout",
            ),
            isCheckingStatus: false,
            authError: null,
          });
        }
      }, 30000);

      await hydrateLocalStorageVault();

      if (revision !== authRevision) {
        globalThis.clearTimeout(guardTimer);
        return;
      }

      // Synchronous URL reads at module load can precede IndexedDB hydration on a cold boot.
      const workerUrl = syncCloudflareWorkerUrlFromStorage();
      hasHydratedInitialWorkerUrl = true;
      const [result, ticket] = await Promise.all([probeAuthStatus(), readTabSession(workerUrl)]);
      globalThis.clearTimeout(guardTimer);

      if (revision !== authRevision) return;

      // A null ticket can mean temporary WebView IndexedDB/Crypto unavailability, not that
      // the persisted session is absent. Do not erase the only recoverable login ticket here;
      // readTabSession intentionally treats storage failures as an unreadable ticket.
      if (!result.ok || !result.data) {
        set({
          isCheckingStatus: false,
          authError: result.error || "بررسی وضعیت ورود ناموفق بود.",
        });

        return;
      }

      const { status } = result.data;
      const restored = ticket ? await restoreAuthSession(ticket, status, workerUrl) : null;

      if (revision !== authRevision) return;

      if (restored === "unavailable") {
        set({
          status,
          isCheckingStatus: false,
          authError: status.offlineFallback
            ? null
            : "بررسی نشست ممکن نشد؛ اتصال سرور را دوباره بررسی کن.",
        });

        if (ticket && sessionRestoreRetryCount < 2) {
          sessionRestoreRetryCount += 1;
          globalThis.setTimeout(() => {
            const state = useAuthStore.getState();

            if (state.session || state.isSubmitting || state.isCheckingStatus) return;

            void state.initializeAuthStatus();
          }, 2500);
        }

        return;
      }

      if (ticket && !restored) {
        sessionRestoreRetryCount = 0;
        await saveTabSession(null);

        if (revision !== authRevision) return;
      }

      if (restored) {
        sessionRestoreRetryCount = 0;

        if (
          ticket &&
          restored.backend === ticket.backend &&
          (restored.expiresAt > ticket.expiresAt || restored.localOnly === true)
        ) {
          // Re-seal device-local sessions without Worker URL binding, including legacy tickets.
          const renewedSealed = await sealTabSession(restored, workerUrl);

          if (revision !== authRevision) return;

          if (renewedSealed) {
            await saveTabSession(renewedSealed);

            if (revision !== authRevision) return;
          }
        }

        syncSessionToBridge(restored);
      }

      const restoredCloudflareStatus =
        restored?.backend === "cloudflare" && status.backend !== "cloudflare"
          ? {
              authEnabled: true,
              initialized: true,
              workspaceName: status.workspaceName || "خانه هوشمند",
              requiresSetupKey: false,
              backend: "cloudflare" as const,
            }
          : null;

      if (restoredCloudflareStatus) clearAuthBackendCache(workerUrl);

      set({
        status: restoredCloudflareStatus ?? status,
        session: restored,
        isCheckingStatus: false,
      });

      if (restored) triggerCloudflareConfigRefresh();
    },

    refreshAfterWorkerChange: async (workerUrl) => {
      clearAuthBackendCache(workerUrl);
      set({ status: null });
      await get().initializeAuthStatus();
    },

    enterDeviceGuestMode: async () => {
      const currentStatus = get().status;

      if (!currentStatus || currentStatus.initialized || get().isCheckingStatus) {
        return {
          ok: false,
          error: "حالت مهمان فقط پیش از ساخت نخستین حساب این دستگاه در دسترس است.",
        };
      }

      const revision = ++authRevision;
      set({ isSubmitting: true, authError: null });

      // No vault record, password, or bearer ticket is created for a device guest.
      const session = createDeviceGuestSession();

      if (revision !== authRevision) return { ok: false };

      syncSessionToBridge(session);
      set({
        status: {
          authEnabled: false,
          initialized: false,
          workspaceName: currentStatus.workspaceName || "خانه هوشمند",
          requiresSetupKey: false,
          backend: "local",
          localOnly: true,
        },
        users: [],
        session,
        isCheckingStatus: false,
        isSubmitting: false,
        authError: null,
      });

      return { ok: true, data: session };
    },

    continueLocalNow: async () => {
      const currentStatus = get().status;

      if (!currentStatus || currentStatus.initialized || get().isCheckingStatus) {
        set({
          authError: "انتخاب حساب محلی فقط پیش از ساخت نخستین حساب این دستگاه ممکن است.",
        });

        return;
      }

      const revision = ++authRevision;
      set({ isSubmitting: true, authError: null });

      try {
        // Persist local-first before the next auth probe; otherwise a reachable Worker
        // would silently switch first-run registration back to the cloud account flow.
        await restoreLocalOnlyAuthMode();
      } catch {
        if (revision !== authRevision) return;

        set({
          isSubmitting: false,
          isCheckingStatus: false,
          authError: "فعال‌سازی حالت محلی روی این دستگاه ذخیره نشد؛ فضای ذخیره‌سازی را بررسی کن.",
        });

        return;
      }

      if (revision !== authRevision) return;

      set({
        status: getInstantLocalFallbackStatus("offline"),
        isCheckingStatus: false,
        isSubmitting: false,
        authError: null,
      });
    },

    quickStartLocal: async (workspaceName) => {
      const revision = ++authRevision;
      const workerUrl = getCloudflareWorkerUrl();
      set({ isSubmitting: true, authError: null });

      const result = await quickStartLocalAccount(workspaceName);
      const session = result.data;
      const sealed = result.ok && session ? await sealTabSession(session, workerUrl) : null;

      if (revision !== authRevision) return { ok: false };

      if (!result.ok || !session || session.expiresAt <= Date.now()) {
        const error = result.error || "شروع سریع محلی ناموفق بود.";
        set({ isSubmitting: false, authError: error });

        return { ...result, ok: false, error };
      }

      await saveTabSession(sealed);

      if (revision !== authRevision) return { ok: false };

      syncSessionToBridge(session);
      set({
        status: {
          authEnabled: true,
          initialized: true,
          workspaceName: workspaceName?.trim() || "خانه هوشمند",
          requiresSetupKey: false,
          backend: "local",
          localOnly: true,
        },
        users: [session.user],
        session,
        isSubmitting: false,
        isCheckingStatus: false,
        authError: null,
      });
      postAuthSyncMessage("auth-signed-in");
      triggerCloudflareConfigRefresh();

      return result;
    },

    switchToCloudflareAuth: async () => {
      const currentState = get();

      const wasLocalOnly =
        currentState.status?.localOnly === true || currentState.session?.localOnly === true;

      if (wasLocalOnly) {
        const snapshot = buildEspConfig(useIoTStore.getState());
        await stagePendingLocalMigrationConfig(
          snapshot,
          currentState.status?.workspaceName || "خانه هوشمند",
        );
      }

      try {
        const notifications = await import("./useBackgroundNotifications");
        await notifications.revokeCurrentDevicePushSubscription();
      } catch {
        // Sign-out must still complete if push cleanup is unavailable.
      }
      const revocation = logoutAccount();
      const clearingTicket = endSession(null);
      await Promise.all([revocation, clearingTicket]);
      await clearLocalOnlyAuthMode();
      await get().initializeAuthStatus();

      if (get().status?.localOnly) {
        if (wasLocalOnly) {
          await restoreLocalOnlyAuthMode();
        }

        set({
          authError:
            "پاسخ معتبر احراز هویت از Worker دریافت نشد؛ حساب و تنظیمات محلی روی این دستگاه حفظ شدند. اتصال یا نشانی Worker را بررسی و دوباره تلاش کن.",
        });
      }
    },

    signIn,

    logout: async () => {
      if (get().session?.deviceGuest) {
        await endDeviceGuestSession();
        await get().initializeAuthStatus();

        return;
      }

      // Remove this device's push subscription while the old bearer token is still valid.
      try {
        const notifications = await import("./useBackgroundNotifications");
        await notifications.revokeCurrentDevicePushSubscription();
      } catch {
        // Push cleanup must never block explicit sign-out.
      }
      // Capture the old token for revocation, but make a reload safe before waiting for the network.
      const revocation = logoutAccount();
      const clearingTicket = endSession(null);
      await Promise.all([revocation, clearingTicket]);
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

    updateUser: async (change) => {
      const result = await updateUserAccount(change);

      if (result.ok && result.data) {
        const updated = result.data;
        set((state) => {
          const userId = change.target === "profile" ? updated.id : change.userId;
          const nextUsers = state.users.map((item) => (item.id === userId ? updated : item));

          if (state.session && (change.target === "profile" || state.session.user.id === userId)) {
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

    resetUserPassword: resetUserAccountPassword,
    changeOwnPassword: changeOwnAccountPassword,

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
  if (useAuthStore.getState().session) {
    endSession("نشست کاربری منقضی شده یا نامعتبر است؛ دوباره وارد شو.");
  }
});

subscribeCloudflareWorkerUrl(() => {
  const state = useAuthStore.getState();

  // Ignore only the initial IndexedDB-to-memory hydration; later URL changes invalidate the gate.
  if (!hasHydratedInitialWorkerUrl) return;

  if (!state.session && !state.isSubmitting && !state.isCheckingStatus) return;

  // A device-local identity is not scoped to a Worker URL; changing that optional endpoint must
  // not sign it out or discard its on-device workspace.
  if (state.session?.backend === "local" && state.session.localOnly) return;

  endSession(null);
  void state.refreshAfterWorkerChange();
});
