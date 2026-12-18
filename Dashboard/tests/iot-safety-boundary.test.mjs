import assert from "node:assert/strict";
import { test } from "node:test";
import { createMirrorIotContract } from "../lib/iot/safety-boundary/fire-iot-contract.ts";
import { BoundedTelemetryRing } from "../lib/iot/safety-boundary/telemetry-ring.ts";
import { HardwareActionBoundary } from "../lib/iot/safety-boundary/hardware-action-guard.ts";

const input = (category, extra = {}) => ({ deviceId: "gpio:1", transport: "mqtt", category, origin: "ui", nowMs: 1000, ...extra });
test("cooldown commits only allowed commands and rejects clock rollback", () => {
  const guard = new HardwareActionBoundary();
  assert.equal(guard.evaluateAndCommit(input("relay", { state: "on" })).allowed, true);
  const early = guard.evaluateAndCommit(input("relay", { state: "off", nowMs: 1100 }));
  assert.equal(early.reason, "cooldown_active"); assert.equal(early.cooldownRemainingMs, 250);
  assert.equal(guard.evaluateAndCommit(input("relay", { state: "off", nowMs: 999 })).reason, "clock_moved_backwards");
  assert.equal(guard.evaluateAndCommit(input("relay", { state: "off", nowMs: 1350 })).allowed, true);
  assert.deepEqual(guard.getAuditLog().map((item) => item.slot), [0, 1, 2, 3]);
});
test("autonomous origins cannot bypass confirmation by policy", () => {
  for (const category of ["relay", "lock", "cover", "ble_raw"]) {
    const guard = new HardwareActionBoundary();
    const verdict = guard.evaluateAndCommit(input(category, { origin: "voice", policy: { confirmOnAutonomousOrigin: false } }));
    assert.equal(verdict.reason, "requires_explicit_user_confirmation");
    assert.equal(verdict.requiresUserConfirmation, true);
  }
  const guard = new HardwareActionBoundary();
  assert.equal(guard.evaluateAndCommit(input("lock", { state: "lock", origin: "ai_agent", userConfirmed: true })).allowed, true);
});
test("bounds validate thermostat and dimmer before committing", () => {
  const guard = new HardwareActionBoundary();
  for (const value of [99, 5, NaN, Infinity]) assert.equal(guard.evaluateAndCommit(input("thermostat", { targetTempC: value })).allowed, false);
  assert.equal(guard.evaluateAndCommit(input("thermostat", { targetTempC: 22.5 })).sanitized.targetDeciC, 225);
  const dimmer = new HardwareActionBoundary();
  for (const value of [-1, 101, NaN]) assert.equal(dimmer.evaluateAndCommit(input("dimmer", { brightnessPercent: value })).allowed, false);
  assert.equal(dimmer.evaluateAndCommit(input("dimmer", { brightnessPercent: 50, policy: { invertPwm: true } })).sanitized.pwmByte, 128);
});
test("BLE payload and ring enforce bounds", () => {
  const guard = new HardwareActionBoundary();
  for (const bytes of [[256], [-1], [12.5], []]) assert.equal(guard.evaluateAndCommit(input("ble_raw", { bleBytes: bytes })).reason, "invalid_ble_payload");
  assert.deepEqual(Array.from(guard.evaluateAndCommit(input("ble_raw", { bleBytes: [0, 128, 255] })).sanitized.bleBytes), [0, 128, 255]);
  const ring = new BoundedTelemetryRing(8);
  for (let i = 0; i < 20; i++) ring.push(i);
  assert.equal(ring.size(), 8); assert.deepEqual(ring.toOrderedArray(), [12, 13, 14, 15, 16, 17, 18, 19]);
});
test("scalar preconditions and contract faults fail closed", () => {
  const contract = createMirrorIotContract();
  assert.throws(() => contract.nextTelemetrySlot(8n, 8n), RangeError);
  assert.throws(() => contract.invertPwmByte(256n), RangeError);
  assert.throws(() => contract.assertCooldownReady(2n, 1n, 0n), RangeError);
  const faulty = { ...contract, nextTelemetrySlot: () => { throw new RangeError("trap"); } };
  const guard = new HardwareActionBoundary({ contract: faulty });
  assert.equal(guard.evaluateAndCommit(input("relay", { state: "on" })).reason, "contract_violation");
});
