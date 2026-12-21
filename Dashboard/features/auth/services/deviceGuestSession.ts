import type { AuthSession } from "../types";

/**
 * Builds the in-memory principal used while a first-run device workspace is open.
 * It is intentionally not written to the auth vault or tab-session store.
 */
export function createDeviceGuestSession(now = Date.now()): AuthSession {
  return {
    accessToken: "",
    expiresAt: Number.MAX_SAFE_INTEGER,
    backend: "local",
    localOnly: true,
    deviceGuest: true,
    user: {
      id: "device-guest",
      username: "offline-guest",
      role: "member",
      status: "active",
      profile: {
        firstName: "",
        lastName: "",
        displayName: "مهمان محلی",
        age: null,
        gender: "prefer-not-to-say",
        avatarDataUrl: null,
      },
      permissions: {
        allowedViews: [
          "home",
          "easy_setup",
          "analytics",
          "modules",
          "lighting",
          "automations",
          "settings",
        ],
        deviceAccess: {
          mode: "all",
          groups: [],
          segmentIds: [],
          compositeDeviceIds: [],
        },
        canControlOutputs: true,
        canExecuteMacros: true,
        canUseVoiceCommands: false,
        canEditHardwareConfig: true,
      },
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    },
  };
}
