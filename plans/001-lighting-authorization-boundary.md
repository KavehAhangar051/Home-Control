# Plan 001: Enforce authorization at the lighting dispatch boundary

> **Executor instructions:** Follow this plan step by step. Use fake transports and deterministic tests only; never connect to or actuate a real device. Stop on any condition listed under STOP conditions.
>
> **Drift check (run first):** git diff --stat d6929de..HEAD -- features/lighting/hardwareDispatch.ts features/lighting/lightingEngine.ts features/lighting/components/FlasherStudioPanel.tsx features/lighting/components/LightingDevicesPanel.tsx tests/lighting-authorization.test.mjs
>
> If any listed file changed after the planned baseline, inspect the live implementation and reconcile every excerpt before editing. A mismatch is a STOP condition.

## Status

- **Priority:** P0
- **Effort:** M
- **Risk:** MED — filtering commands and stopping a running effect can change which selected outputs are driven; test owner, member, partial-access, and revoked-session behavior before release.
- **Depends on:** none
- **Category:** security
- **Planned at:** commit d6929de, 2026-12-14

## Why this matters

The normal pin-control path checks the active user's output permission and per-device access before dispatch. The lighting engine bypasses that path: it sends Local WebSocket and MQTT commands through dispatchLightingFrame without checking the current user snapshot. A user who can view the lighting workspace but cannot control outputs can therefore invoke a lighting effect that changes physical outputs. The engine is a module-level singleton with its own timers, so authorization must also be rechecked while an effect is running and after a session expires or permissions change.

## Current state

- **features/lighting/hardwareDispatch.ts** is the shared dispatch boundary for lighting effects. It updates the Zustand pin state, sends digital batches over Local WebSocket or MQTT, and sends analog output commands over the same transports.
- **features/lighting/lightingEngine.ts** invokes the dispatcher on every effect tick and again when stop behavior is off or restore.
- **features/lighting/components/FlasherStudioPanel.tsx:215-224** calls startFlasher directly. **LightingDevicesPanel.tsx:99-110** calls toggleSingleSegmentFlasher directly.
- **features/iot/hooks/achaemenidState/usePinOperations.ts:151-164** is the established authorization pattern for ordinary pin control.
- **lib/authSessionBridge.ts:327-340** is the shared per-pin authorization helper. Preserve its current null-user behavior for other callers; the lighting dispatch boundary must explicitly require a live session snapshot because the dashboard itself is rendered only after authentication.
- **features/dashboard/components/layout/DashboardContainer.tsx:171-177** replaces the authenticated dashboard with AuthGate when session is absent. The lighting engine is a module-level singleton, so hiding/unmounting the workspace does not itself prove that its timers have stopped.

### Current dispatch excerpt — features/lighting/hardwareDispatch.ts:51-59, 95-118

~~~ts
export function dispatchLightingFrame(
  entries: LightingFrameEntry[],
  previousAnalogDuty: Map<string, number>,
  previousDigitalState: Map<string, boolean>,
): void {
  if (entries.length === 0) return;

  const store = useIoTStore.getState();
  const stateUpdates: Record<string, boolean> = {};
  const analogUpdates: Record<string, number> = {};
  const digitalActions: Array<{ pin: string; state: boolean }> = [];
  const analogActions: Array<{ pin: string; value: number }> = [];
  // ...
  store.setPinsStateAndAnalogValues(stateUpdates, analogUpdates);

  if (digitalActions.length > 0) {
    const sentViaWs = dispatchLocalWsJson({
      command: "batch_state",
      actions: digitalActions.map((action) => ({ pin: action.pin, state: action.state })),
    });
    if (!sentViaWs) publishBatchPinCommand(digitalActions);
  }

  for (const analogAction of analogActions) {
    const sentViaWs = dispatchLocalWsJson({
      command: "set_state",
      pin: Number(analogAction.pin) | 0,
      value: analogAction.value,
    });
    if (!sentViaWs) publishAnalogOutputCommand(analogAction.pin, analogAction.value);
  }
}
~~~

### Existing authorization excerpt — lib/authSessionBridge.ts:327-340

~~~ts
export function canBridgeUserControlPin(
  user: BridgeAuthUserSnapshot | null,
  pin: string,
  segments: readonly BridgeSegmentLike[],
  compositeDevices: readonly BridgeCompositeDeviceLike[],
): boolean {
  if (!user) return true;
  if (user.status !== "active") return false;
  if (user.role === "owner") return true;
  if (!user.permissions.canControlOutputs) return false;
~~~

The null-user allowance is an existing shared-helper convention. Do not globally change it as part of this plan. The lighting dispatcher must deny when getActiveAuthUserSnapshot() returns null, then apply canBridgeUserControlPin to each target.

### Established authorization gate excerpt — usePinOperations.ts:151-153

~~~ts
const bridgeUser = getActiveAuthUserSnapshot();

if (!canBridgeUserControlPin(bridgeUser, pin, store.segments, store.compositeDevices)) {
~~~ 

The existing caller then records an access.denied audit event, displays a denial toast, and returns false. The excerpt above is the exact authorization gate; the lighting path must apply the same helper before any state mutation or transport send.

### Engine dispatch sites

- lightingEngine.ts:398-407 builds and dispatches each frame.
- lightingEngine.ts:524-562 starts an effect and schedules its timers.
- lightingEngine.ts:565-618 stops the effect and may dispatch off/restore entries, then persists settled output state.
- lightingEngine.ts:672-678 exports the singleton engine methods.

The stop path is part of the same authorization boundary. Do not let a stop behavior or Cloudflare persistence path bypass the new checks.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Focused regression | node --import ./tests/ts-loader.mjs --test tests/lighting-authorization.test.mjs | All new lighting authorization tests pass |
| Typecheck | bun run typecheck | Exit 0, no TypeScript errors |
| Biome lint | bun run lint | Exit 0 |
| Oxlint | bun run lint:ox | Exit 0, no warnings |
| Formatting | bun run format:check | Exit 0, no formatting differences |
| Full tests | bun run test | All test files pass |

Do not install packages. Do not run a command that opens a live hardware connection.

## Scope

**In scope — only these files may be changed or created:**

- features/lighting/hardwareDispatch.ts
- features/lighting/lightingEngine.ts
- features/lighting/components/FlasherStudioPanel.tsx (only if needed to expose a clear denied/partial-access state)
- features/lighting/components/LightingDevicesPanel.tsx (only if needed to expose a clear denied/partial-access state)
- tests/lighting-authorization.test.mjs (new)

**Out of scope — do not modify:**

- lib/authSessionBridge.ts shared null-user policy or permission schema
- features/iot/hooks/achaemenidState/usePinOperations.ts ordinary pin-control implementation
- features/iot/services/mqtt/**, features/iot/services/localWs/**, generated protocol definitions, firmware, ESP32 binary/JSON payloads
- Cloudflare Worker code, database schema, MQTT topic naming, Local WebSocket message shapes
- Next config, static export, Capacitor, unrelated lighting UI, global CSS, Persian copy outside the necessary denial message

## Git workflow

- Work directly on main. Do not create a branch, isolated git worktree, or pull request.
- Commit and push directly to main after this complete plan is implemented and all verification gates pass.
- Suggested commit message: fix(lighting): enforce output permissions for effects
- Preserve all repository execution constraints in plans/README.md. Do not add build or verify:ci as a required commit check.

## Steps

### Step 1 — Add a single authorization decision at the lighting dispatch boundary

1. Import getActiveAuthUserSnapshot, canBridgeUserControlPin, and reportAuthAuditEvent from the existing auth bridge.
2. Require a non-null active user snapshot before any lighting frame is allowed. A null snapshot must deny dispatch; do not rely on canBridgeUserControlPin(null), because that helper intentionally returns true for other contexts.
3. For every LightingFrameEntry, verify the pin exists and canBridgeUserControlPin(user, pin, store.segments, store.compositeDevices) returns true. Build the permitted entries first.
4. Do not update Zustand, previousAnalogDuty, previousDigitalState, send Local WebSocket frames, publish MQTT commands, or persist Cloudflare state for denied entries.
5. Preserve partial-access semantics consistent with executeBatchPinUpdate: authorized entries may proceed, denied entries are skipped. If every entry is denied, return an explicit denied/empty result to the engine.
6. Emit a deduplicated access.denied audit event and one user-facing warning per denied operation/effect, not one log/toast per animation frame.
7. Verification: run the focused regression test command. Expected: owner and authorized-member entries dispatch; denied and null-session entries produce no state mutation and no transport call.

### Step 2 — Make the engine stop safely when authorization disappears

1. Update dispatchLightingFrame's return contract so the engine can distinguish an accepted frame from a frame where every target was denied.
2. In executeTick, re-check authorization on every frame through the dispatch boundary. If no selected target remains authorized, clear timers and visibility listeners and mark the effect stopped without dispatching a second off/restore command.
3. Ensure start() does not start a timer when no selected target is authorized. For partial access, keep only the authorized target set and make the partial result visible to the user.
4. Ensure stop("off") and stop("restore") route through the same authorization boundary. If the session has expired or permission was revoked, do not send those commands.
5. Skip persistSettledLightingOutputs when the active session is absent or no affected target is authorized. Never write a denied output state to Cloudflare as though it were an authorized settled command.
6. Keep existing stop behavior for an authorized user unchanged.
7. Verification: focused tests must prove that permission revocation between ticks stops the effect, no later WebSocket/MQTT command is emitted, and no unauthorized Cloudflare persistence occurs.

### Step 3 — Add deterministic authorization regression tests

Create tests/lighting-authorization.test.mjs using the existing Node test style and fake transports. Follow tests/auth-rbac.test.mjs for user snapshots and permission fixtures; follow tests/mqtt-resilience.test.mjs or tests/mqtt-state-sync.test.mjs for injected transport assertions.

Cover at least:

- Owner with active status can start an effect and dispatch digital and analog frames.
- Active member with canControlOutputs=true and access to the target segment can dispatch.
- Active member with canControlOutputs=false is denied.
- Member without access to a target segment is denied for that segment; an authorized sibling segment remains eligible.
- Inactive member is denied.
- Missing/null session snapshot is denied by the lighting boundary.
- Permission/session revocation while an effect is running prevents every subsequent frame and clears timers/listeners.
- stop behavior off and restore cannot bypass authorization.
- Denied entries do not mutate optimistic pin state, previous-duty/state maps, or Cloudflare persistence.
- Audit reporting is deduplicated across repeated animation ticks.

Tests must use fake Local WebSocket/MQTT/Cloudflare adapters only. No real broker, Worker, ESP32, relay, lock, or actuator may be contacted.

### Step 4 — Verify the complete change

Run, in order:

1. node --import ./tests/ts-loader.mjs --test tests/lighting-authorization.test.mjs
2. bun run typecheck
3. bun run lint
4. bun run lint:ox
5. bun run format:check
6. bun run test

Expected: every command exits 0; all existing tests remain green and the new authorization cases pass.

## Done criteria

- [ ] Lighting frame dispatch requires a non-null active session and per-pin canBridgeUserControlPin authorization.
- [ ] Denied entries cause no optimistic state mutation, Local WebSocket send, MQTT publish, or Cloudflare persistence.
- [ ] Flasher start, per-frame tick, stop-off, and stop-restore all pass through the same authorization boundary.
- [ ] Session expiry or permission revocation stops the timer and prevents future commands.
- [ ] Partial access behavior is deterministic and visible; no silent all-denied run remains marked active.
- [ ] New tests cover owner, authorized member, denied member, segment allowlist, inactive/null session, revocation, and stop behavior.
- [ ] All six verification commands exit 0.
- [ ] No file outside the in-scope list is changed.
- [ ] Update the status row in plans/README.md after execution.

## STOP conditions

Stop and report without improvising if:

- The current lighting engine no longer dispatches through hardwareDispatch.ts.
- The active auth snapshot cannot be read synchronously at the dispatch boundary.
- A correct fix requires changing the shared null-user behavior in authSessionBridge.ts or the permission schema.
- Existing stop behavior relies on unauthorized users being able to actuate an output; do not invent an exception for off/restore.
- A safe test requires a live device, real MQTT broker, Cloudflare Worker, or physical output.
- The required test seam cannot isolate transports without changing protocol contracts.

## Maintenance notes

- Any new effect, lighting preset, or future animation must use dispatchLightingFrame; do not introduce a second direct MQTT/Local WebSocket path.
- Keep authorization checks adjacent to the final physical-command boundary, not only in UI button disabled states.
- Keep audit events deduplicated; a frame-rate loop must not generate frame-rate security logs.
- Revisit the tests whenever role permissions, device visibility, composite devices, or the lighting engine's stop semantics change.
