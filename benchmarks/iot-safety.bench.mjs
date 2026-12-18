import { performance } from "node:perf_hooks";
import { HardwareActionBoundary } from "../lib/iot/safety-boundary/hardware-action-guard.ts";
import { BoundedTelemetryRing } from "../lib/iot/safety-boundary/telemetry-ring.ts";
for (const count of [1000, 10000]) {
  const guard = new HardwareActionBoundary();
  const ring = new BoundedTelemetryRing(256);
  const input = { deviceId: "gpio:1", transport: "mqtt", category: "relay", origin: "ui", nowMs: 0, state: "on" };
  let start = performance.now();
  for (let i = 0; i < count; i++) { input.nowMs = i * 350; guard.evaluateAndCommit(input); }
  const guardMs = (performance.now() - start) / count;
  start = performance.now();
  for (let i = 0; i < count; i++) ring.push(i);
  console.log(`${count}: guard ${guardMs.toFixed(4)} ms/call; ring ${((performance.now() - start) / count).toFixed(4)} ms/push`);
}
