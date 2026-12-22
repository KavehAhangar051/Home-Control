import assert from "node:assert/strict";
import { test } from "node:test";
import { createDeviceGuestSession } from "../features/auth/services/deviceGuestSession.ts";
import {
  canBridgeUserEditHardwareConfig,
  canBridgeUserUseVoice,
  canBridgeUserControlPin,
} from "../lib/authSessionBridge.ts";

test("first-run offline guest can use local voice, edit segments, and control device pins", () => {
  const guest = createDeviceGuestSession().user;
  assert.equal(guest.permissions.canUseVoiceCommands, true);
  assert.equal(guest.permissions.canEditHardwareConfig, true);
  assert.equal(guest.permissions.canControlOutputs, true);
  assert.equal(canBridgeUserUseVoice(guest), true);
  assert.equal(canBridgeUserEditHardwareConfig(guest), true);
  assert.equal(canBridgeUserControlPin(
    guest,
    "16",
    [{ id: "gpio_16", pin: "16", group: "آزمایش", type: "digital_output" }],
    [],
  ), true);
});
