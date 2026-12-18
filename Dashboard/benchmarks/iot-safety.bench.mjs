import { performance } from "node:perf_hooks";
import { HardwareActionBoundary } from "../lib/iot/safety-boundary/hardware-action-guard.ts";
import { BoundedTelemetryRing } from "../lib/iot/safety-boundary/telemetry-ring.ts";
import { issueConfirmationChallenge, authorizeChallengeFromUI } from "../lib/iot/safety-boundary/confirmation-challenges.ts";
for (const count of [1000, 10000]) {
  const guard = new HardwareActionBoundary();
  const ring = new BoundedTelemetryRing(256);
  const input = { deviceId: "gpio:1", transport: "mqtt", category: "relay", origin: "ui", nowMs: 1000, state: "on", deviceState: { reachable: true, lastSeenMs: 1000 } };
  let start = performance.now();
  for (let i = 0; i < count; i++) {
    input.nowMs = 1000 + i * 350; input.deviceState.lastSeenMs = input.nowMs;
    const challenge = issueConfirmationChallenge(input);
    input.approvalProof = authorizeChallengeFromUI(challenge.challengeId, challenge.commandDigest);
    guard.evaluateAndCommit(input);
  }
  const guardMs = (performance.now() - start) / count;
  start = performance.now();
  for (let i = 0; i < count; i++) ring.push(i);
  console.log(`${count}: approval + guard ${guardMs.toFixed(4)} ms/call; ring ${((performance.now() - start) / count).toFixed(4)} ms/push`);
}
