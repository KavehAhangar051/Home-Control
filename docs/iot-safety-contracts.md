# IoT safety primitives (not yet a transport authorization boundary)

`fire/iot_safety.fire` specifies scalar bounds for ring slots, PWM, temperature and
cooldown. `lib/iot/safety-boundary/` mirrors those checks and provides a bounded audit
ring. Fire and Z3 are optional; without them the TypeScript mirror is active and no
formal verification of these sources has been performed. The experimental Fire
compiler is not itself verified. See the [hardware action boundary](AI-HARDWARE-ACTION-BOUNDARY.md).

**These primitives do not yet guard MQTT, WebSocket, BLE, lighting, automation, or
voice dispatch.** A boolean confirmation supplied by a caller does not establish
user intent, identity, current physical state, interlocks, or a device acknowledgement.
Do not treat the library as a safety interlock or claim complete transport coverage.
The application uses several bypass paths and different PWM resolutions; integration
requires a command-bound confirmation flow, atomic batch handling, fresh device and
interlock evidence, and explicit origin propagation across every dispatch path.

## Experimental one-shot approval and snapshot checks

The isolated guard now requires an object-identity proof registered in a private
WeakSet, binds it to an exact command tuple, consumes it once, and checks a supplied
snapshot for faults, reachability, future timestamps and staleness. An authorized
one-use envelope is held in a private WeakMap; mutable byte payloads are copied.
These checks are local primitives only: the snapshot and command time are supplied
by the caller, and the exposed UI authorization function cannot prove that a human
pressed a button. Any script with the same JavaScript authority can call it or access
transports directly. WeakSet identity is not isolation from same-realm code. See the
[W3C secure web workshop](https://www.w3.org/2023/03/secure-the-web-forward/report.html).

### Dispatch inventory and remaining work

No production transport has been connected to these primitives. Known write paths:

- `features/iot/services/mqtt/client.ts` publishes binary commands, while
  `mqtt/init.ts` also publishes presence and sync frames directly. Pin, segment and
  rule publishers construct physical or configuration frames.
- `features/iot/services/deviceGatewayAdapter.ts` sends JSON via WebSocket or BLE,
  falls back to MQTT, and separately persists changes through Cloudflare.
- `features/iot/services/mqtt/segmentFrameUtils.ts` routes binary frames through
  BLE, WebSocket and MQTT; `localWs/client.ts` and `ble/client.ts` expose raw writers.
- `features/lighting/hardwareDispatch.ts` writes directly to WebSocket or MQTT.
  Voice routes through `useAlwaysOnVoiceBridge.ts` and
  `components/MasterHeader/VoiceCommandButton/`; workflow automation routes through
  `features/iot/components/workflows/useWorkflowRuntime.ts`. Direct controls include
  `usePinOperations.ts` and composite thermostat, door and RGB cards.
- Connection setup sends read-only hello, ping and state requests. Distinguishing
  these from actuation and live configuration requires protocol-aware mediation.

Store `pinsState` can be optimistic or hydrated from persistence; hub connectivity and
auxiliary-node online flags do not prove fresh actuator feedback or interlock safety.
Integration needs trustworthy per-device feedback, fresh interlock evidence, a real
interactive command-bound approval, atomic batch handling and origin propagation.
Until then, do not claim live transport enforcement or treat these objects as proof
of physical state or user consent. The bounded audit ring is not yet a live stream.

### Step 2C partial observation work — not enforcement

The bounded passive `device-telemetry-tracker.ts` records receipt-time, transport-scoped GPIO observations from non-retained MQTT live updates/snapshots, ESP32 WebSocket live updates/snapshots, and BLE state snapshots. MQTT asynchronous parsing preserves receipt time, rejects older/equal-time observations, and discards telemetry after connection invalidation. Disconnect/offline clears the relevant transport. BLE command acknowledgements are not used as observations. Persisted or optimistic store values are not imported into this tracker.

These entries are **not verified safe state**: `gpio:<pin>` is not a unique physical device identity, the active transport is not authenticated by this tracker, upstream parsers may normalize malformed values, and the protocol does not establish fault-free state or authoritative reachability. State snapshots can themselves be delayed or replayed upstream. The tracker is not connected to the guard or used for authorization. A complete per-device fault/reachability model, safe cross-transport identity, store reconciliation, guarded dispatch, origins, confirmation queue and modal remain unimplemented. Every production actuator writer remains unguarded; do not use this as evidence of zero bypasses.

This is an application-level guardrail, not isolation from injected JavaScript in the same realm; such code can call or bypass application APIs. It is not a substitute for an ESP32 physical interlock or broker ACLs.
