import assert from "node:assert/strict";
import { test } from "node:test";
import { createDeviceGuestSession } from "../features/auth/services/deviceGuestSession.ts";

test("creates an ephemeral device guest without an account credential or server token", () => {
  const session = createDeviceGuestSession(1_800_000_000_000);

  assert.equal(session.deviceGuest, true);
  assert.equal(session.backend, "local");
  assert.equal(session.localOnly, true);
  assert.equal(session.accessToken, "");
  assert.equal(session.expiresAt, Number.MAX_SAFE_INTEGER);
  assert.equal(session.user.id, "device-guest");
  assert.equal(session.user.username, "offline-guest");
  assert.equal(session.user.role, "member");
  assert.equal(session.user.status, "active");
  assert.deepEqual(session.user.permissions.allowedViews, [
    "home",
    "easy_setup",
    "analytics",
    "modules",
    "lighting",
    "automations",
    "settings",
  ]);
  assert.equal(session.user.permissions.deviceAccess.mode, "all");
  assert.equal(session.user.permissions.canControlOutputs, true);
  assert.equal(session.user.permissions.canExecuteMacros, true);
  // On-device voice runs without an account, which is why the guest carries it (see device-guest-offline).
  assert.equal(session.user.permissions.canUseVoiceCommands, true);
  assert.equal(session.user.permissions.canEditHardwareConfig, true);
});
