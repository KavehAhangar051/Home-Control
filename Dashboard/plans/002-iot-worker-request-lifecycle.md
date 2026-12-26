# Plan 002: Bound IoT worker request lifetimes

> **Executor instructions:** Implement a bounded request lifecycle for the shared IoT Web Worker. Preserve existing synchronous fallbacks and request/response kinds. Use fake workers and timers only.
>
> **Drift check (run first):** git diff --stat d6929de..HEAD -- features/iot/workers/iotWorkerClient.ts features/iot/workers/iotCompute.protocol.ts features/iot/workers/iotCompute.worker.ts tests/iot-worker-lifecycle.test.mjs
>
> If an in-scope file changed after the baseline, inspect the live implementation and update the design before proceeding.

## Status

- **Priority:** P1
- **Effort:** M
- **Risk:** MED — a timeout intentionally terminates the shared worker and invokes existing fallbacks on the main thread; choose conservative deadlines and test concurrent requests.
- **Depends on:** none
- **Category:** reliability
- **Planned at:** commit d6929de, 2026-12-14

## Why this matters

The IoT worker client stores every in-flight request in a module-level Map and resolves requests only when a matching worker response arrives, postMessage throws, or the worker emits an error/messageerror event. There is no request deadline. If a worker task stalls without raising a worker error, promises remain pending and the registry retains their resolver closures indefinitely; MQTT parsing, macro evaluation, analytics, CSV, or spatial-texture callers can remain stuck. The worker already defines per-operation fallback functions, so the missing piece is a bounded lifecycle that uses those fallbacks after a timeout.

## Current state

- **features/iot/workers/iotWorkerClient.ts:69-72** owns the shared worker and pending registry.
- **iotWorkerClient.ts:115-188** resolves matching responses and removes the pending entry, but there is no timeout cleanup.
- **iotWorkerClient.ts:216-229** terminates and falls back only on worker error/messageerror.
- Every public request method adds a PendingResolver and posts a message. For example, parseMqttStatusInWorker registers the resolver at lines 277-282 and posts at lines 284-289.
- **features/iot/workers/iotCompute.worker.ts:92-135** handles async spatial texture and sensor analytics work with local catch/fallback responses.

### Current registry excerpt — iotWorkerClient.ts:69-72

~~~ts
let sharedWorker: Worker | null = null;
let workerDisabled = false;
let nextRequestId = 1;
const pendingRequests = new Map<number, PendingResolver>();
~~~

### Current failure handling excerpt — iotWorkerClient.ts:216-229

~~~ts
worker.onmessage = handleWorkerMessage;
worker.onerror = () => {
  workerDisabled = true;
  sharedWorker = null;
  worker.terminate();
  resolveAllPendingWithFallback();
};
worker.onmessageerror = () => {
  workerDisabled = true;
  sharedWorker = null;
  worker.terminate();
  resolveAllPendingWithFallback();
};
~~~

### Current request registration excerpt — iotWorkerClient.ts:277-289

~~~ts
return new Promise<ParsedMqttStatusMessage>((resolve) => {
  pendingRequests.set(id, {
    kind: "parse_mqtt_status",
    resolve,
    fallback: () => parseMqttStatusMessage(payload),
  });
  try {
    const message: IotComputeWorkerRequest = { id, kind: "parse_mqtt_status", payload: copy };
    worker.postMessage(message, [copy.buffer]);
  } catch {
    pendingRequests.delete(id);
    resolve(parseMqttStatusMessage(payload));
  }
});
~~~

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Focused regression | node --import ./tests/ts-loader.mjs --test tests/iot-worker-lifecycle.test.mjs | All new lifecycle tests pass |
| Typecheck | bun run typecheck | Exit 0 |
| Biome lint | bun run lint | Exit 0 |
| Oxlint | bun run lint:ox | Exit 0, no warnings |
| Formatting | bun run format:check | Exit 0 |
| Full tests | bun run test | All test files pass |

Do not install packages.

## Scope

**In scope — only these files may be changed or created:**

- features/iot/workers/iotWorkerClient.ts
- features/iot/workers/workerRequestRegistry.ts (optional new pure helper if it materially improves testability)
- tests/iot-worker-lifecycle.test.mjs (new)

**Out of scope — do not modify:**

- features/iot/workers/iotCompute.protocol.ts request/response kinds or payload shapes
- features/iot/workers/iotCompute.worker.ts computation semantics
- features/iot/services/mqtt/**, MQTT topics, QoS, packet formats, or ESP32 binary/JSON protocols
- Local WebSocket, Cloudflare Worker, database, auth, hardware dispatch, Rust, or AssemblyScript behavior
- Any UI redesign or static-export/Capacitor configuration

## Git workflow

- Work directly on main. Do not create branches, isolated git worktrees, or pull requests.
- Commit and push directly to main after the complete plan and all verification gates pass.
- Suggested commit message: fix(iot): bound worker request lifetimes
- Preserve all repository execution constraints in plans/README.md. Do not add build or verify:ci as a required commit check.

## Steps

### Step 1 — Centralize request registration and cleanup

1. Add one helper that registers a PendingResolver, stores its timeout handle, and posts the request only after registration is complete.
2. Clear the timeout whenever a valid response is consumed, a postMessage call throws, or the worker is disabled.
3. Make resolveAllPendingWithFallback clear every stored timeout before resolving any fallback. Ensure each request resolves exactly once.
4. Keep the current typed PendingResolver discriminated union and kind matching. Do not cast away request-kind checks.
5. Verification: focused tests prove successful response removes the registry entry and clears its timer; postMessage failure also removes the entry and resolves through the current fallback.

### Step 2 — Add conservative operation deadlines and worker recovery

1. Define explicit deadlines by request kind. Use short but conservative limits for MQTT frame parsing and macro evaluation, a longer limit for analytics/CSV, and the longest limit for spatial texture generation. Keep the maximum deadline at or below 30 seconds unless a measured test demonstrates a valid need.
2. On a request timeout, mark the shared worker disabled, detach it from sharedWorker, terminate it, and resolve all outstanding requests through their existing fallback callbacks.
3. Ignore any late response after timeout; the worker should already be terminated and the request registry should no longer contain the ID.
4. Ensure a later request in the same page uses the existing synchronous fallback path after workerDisabled becomes true. Do not repeatedly construct a replacement worker after a timeout.
5. Keep worker error and messageerror handling on the same single recovery path so timeout, error, and messageerror cannot race into duplicate resolution.
6. Verification: a fake worker that never responds causes all pending promises to settle through fallback within the configured deadline; the registry returns to size zero and the worker is terminated exactly once.

### Step 3 — Add deterministic lifecycle tests

Create tests/iot-worker-lifecycle.test.mjs using node:test and injected fake Worker/timer dependencies. Follow tests/worker-offscreen-offload.test.mjs for worker isolation and tests/mqtt-resilience.test.mjs for deterministic timing/fallback assertions.

Cover at least:

- Successful matching response clears the timeout and pending entry.
- Wrong response kind follows the existing fallback path and clears the entry.
- postMessage throwing resolves through fallback and leaves no pending entry.
- Worker error resolves all concurrent pending requests and clears every timer.
- messageerror resolves all concurrent pending requests and clears every timer.
- A worker that remains silent past the deadline is terminated and all requests settle.
- A late response after timeout cannot resolve a request twice or mutate caller state.
- Concurrent requests of different kinds all resolve exactly once when one timeout disables the shared worker.
- Subsequent requests use the synchronous fallback because the worker is disabled.

No test may instantiate a real browser worker or contact a device, broker, Worker endpoint, or storage service.

### Step 4 — Verify

Run, in order:

1. node --import ./tests/ts-loader.mjs --test tests/iot-worker-lifecycle.test.mjs
2. bun run typecheck
3. bun run lint
4. bun run lint:ox
5. bun run format:check
6. bun run test

Expected: all commands exit 0 and all new worker lifecycle cases pass.

## Done criteria

- [ ] Every worker request has a finite, documented deadline.
- [ ] A timeout terminates the stalled worker and resolves all outstanding requests exactly once through existing fallbacks.
- [ ] Successful responses, postMessage errors, worker errors, message errors, and timeouts all clear registry entries and timers.
- [ ] No request remains pending after the timeout path completes.
- [ ] Late responses are ignored.
- [ ] Existing request/response discriminants and payloads are unchanged.
- [ ] New tests cover success, every failure path, concurrent requests, and late responses.
- [ ] All six verification commands exit 0.
- [ ] No file outside the in-scope list is changed.
- [ ] Update the status row in plans/README.md after execution.

## STOP conditions

Stop and report if:

- A request kind legitimately requires an operation deadline longer than 30 seconds and no measured evidence supports a safe bound.
- The only workable timeout design requires changing the worker protocol or MQTT/ESP32 wire format.
- A fallback cannot be called safely after worker termination or would require new live network access.
- Existing callers depend on requests remaining pending indefinitely.
- Tests require a real Worker, browser, or live IoT transport.

## Maintenance notes

- New worker request kinds must define a deadline and fallback in the same change.
- Keep all worker failure modes routed through one idempotent cleanup function.
- Review the main-thread cost of fallbacks when changing analytics or spatial-texture workloads.
- Revisit deadlines after collecting real-device/browser timing evidence; do not lower them based only on synthetic microbenchmarks.
