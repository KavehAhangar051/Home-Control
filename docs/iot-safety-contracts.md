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
requires a command-bound confirmation flow, atomic batch handling and explicit origin
propagation across every dispatch path. Verified remote hardware health and interlock status are **not provided by current client protocols**.

## Experimental client-side guard and confirmation queue

The isolated guard uses a deterministic target key (explicit key, device ID, or transport plus endpoint), a bounded per-target cooldown and command-bound one-use approval/envelopes. Non-UI origins and lock, cover and thermostat commands require approval; ordinary UI relay, dimmer and BLE commands do not. Known explicit faults still block. Missing, stale or offline diagnostic telemetry is advisory rather than a prerequisite. This does **not** establish verified safe state, interlock status, device identity or actual human intent. It does not enforce the mandatory high-impact agent policy at production writers. High-risk relay loads cannot currently be identified from their GPIO command alone.

A bounded expiring FIFO and Persian dialog can collect a one-use proof, but **no production dispatch enqueues a challenge or consumes an envelope**. The app-level queue is not an isolation boundary; same-realm code can invoke authorization or bypass it. The [Web Bluetooth specification](https://bluetooth.spec.whatwg.org/) likewise warns that site compromise or XSS can grant malicious code device access. The caller-supplied clock on this experimental API is only suitable for controlled testing; real dispatch must source its own time.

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
  `components/MasterHeader/VoiceCommandButton/`; **native background voice also sends directly** in `scripts/native/closed-voice-dispatch.mjs` via a Java WebSocket, without entering this JavaScript guard or confirmation queue. Workflow automation routes through
  `features/iot/components/workflows/useWorkflowRuntime.ts`. Direct controls include
  `usePinOperations.ts` and composite thermostat, door and RGB cards.
- Connection setup sends read-only hello, ping and state requests. Distinguishing
  these from actuation and live configuration requires protocol-aware mediation.

Store `pinsState` can be optimistic or hydrated from persistence; hub connectivity and
auxiliary-node online flags do not prove fresh actuator feedback or interlock safety.
Integration needs a real interactive command-bound approval, atomic batch handling and origin propagation. Hardware interlocks and broker ACLs must provide independent physical and access safeguards; client telemetry does not establish them.
Until then, do not claim live transport enforcement or treat these objects as proof
of physical state or user consent. The bounded audit ring is not yet a live stream.

### Step 2C partial observation work — not enforcement

The bounded passive `device-telemetry-tracker.ts` records receipt-time, transport-scoped GPIO observations from non-retained MQTT live updates/snapshots, ESP32 WebSocket live updates/snapshots, and BLE state snapshots. MQTT asynchronous parsing preserves receipt time, rejects older/equal-time observations, and discards telemetry after connection invalidation. Disconnect/offline clears the relevant transport. BLE command acknowledgements are not used as observations. Persisted or optimistic store values are not imported into this tracker.

These entries are **not verified safe state**: `gpio:<pin>` is not a unique physical device identity, the active transport is not authenticated by this tracker, upstream parsers may normalize malformed values, and the protocol does not establish fault-free state or authoritative reachability. State snapshots can themselves be delayed or replayed upstream. The tracker is not connected to the guard or used for authorization. A complete per-device fault/reachability model, safe cross-transport identity, store reconciliation, guarded dispatch, origin propagation and transport integration tests remain unimplemented. The experimental queue and modal are not connected to production writers. Every production actuator writer remains unguarded; do not use this as evidence of zero bypasses.

This is an application-level guardrail, not isolation from injected JavaScript in the same realm; such code can call or bypass application APIs. It is not a substitute for an ESP32 physical interlock or broker ACLs.

### Step 2D wiring status

| Path | Actual guard / envelope enforcement |
| --- | --- |
| MQTT publishing, including pin, analog, batch, effects and config | None |
| ESP32 WebSocket JSON and binary | None |
| BLE JSON, binary and GATT characteristic | None |
| Direct lighting and lighting effects | None |
| Voice | None; WebView pin callbacks carry voice origin, native background is excluded |
| Scenes | None; shared scene callbacks carry scene origin |
| Workflows | None; shared workflow callbacks carry workflow origin |

Presence, sync/get-state, subscriptions and ping are intended control-plane exclusions, but there is not yet a complete protocol-aware classifier. Atomic batches and transport fallback need one authorization per actual send without allowing double-send or partial application. Some lighting paths use 0–4095 duty values; the experimental guard now models 8- and 12-bit PWM but production lighting still bypasses it. The experimental group guard models bounded relay and 8-/12-bit PWM actions atomically per group key; it is not connected to a production group send. `LiveDeviceSyncAdapter` now starts cloud persistence only after its ordinary transport send is accepted, and does not try another transport after an ambiguous BLE/WS write; explicit persistence-only operations still persist without a send. This is not approval or proof of device actuation. Some other optimistic Zustand updates, other persistence paths, and all raw writers still need authorization ordering. **Do not interpret the modal or proof tests as transport integration.**


### Step 2E partial progress

The experimental guard rejects missing or invalid origin values and validates mixed relay/PWM groups, and production voice, scene and workflow commands do not enqueue confirmations. The later Step A below threads origin through shared pin callbacks. `tests/iot-transport-wiring.test.mjs` tests the actual gateway adapter's limited persistence and fallback behavior using mock transports; it does not demonstrate guarded writes or the other requested paths. Native background voice can send even when the JavaScript UI is not running and needs its own mediated confirmation design. MQTT QoS 1 can redeliver messages; a local one-use envelope cannot guarantee exactly-once device actuation.


### Native Background Paths (Unguarded by WebView Boundary — Requires Native Follow-up)

`scripts/native/closed-voice-dispatch.mjs` generates Android background code that can send physical commands directly over a Java WebSocket while the WebView is absent. This native path is explicitly outside the scope of the current WebView/TypeScript work, is not guarded by its WeakMap envelope or modal, and needs a separate native follow-up. Do not treat native background voice as covered.

### Step 2F partial WebView work

The shared single, analog and batch pin operations now apply their local requested-state updates optimistically on the press and reconcile when the gateway reports send acceptance: a failed dispatch rolls each pin back to the value its UI showed before the in-flight optimistic streak began, and an observed device state always wins over a pending rollback. A bounded per-pin attempt registry ignores older completions and preserves intervening observed state. Persistence-only requests do not mark actuator state as applied. For mixed batches, if any send fails, the batch's optimistic update is rolled back; the physical sends are still separate and may partially complete. Acceptance is **not** device acknowledgement, user confirmation or proof of physical state. Other WebView paths, including direct lighting, may still update optimistically.

`LiveDeviceSyncAdapter` rejects non-finite or out-of-range raw PWM values, malformed pin IDs and timers, duplicate group pins and batches above the protocol maximum before its transport/persistence writes. This is **not** an authorization gate: it does not enqueue a confirmation, and other raw MQTT, WebSocket and BLE writers bypass it. In-app voice, scene, workflow and AI dispatch remain unguarded. The tests exercise this partial adapter and state ordering with mocks; they do not prove all-path coverage.

### Step A — origin metadata and isolated primitive fixes (not enforcement)

The shared pin callbacks and `LiveDeviceSyncAdapter` require explicit command origin
metadata. WebView voice parsing passes `voice`, lighting scenes and macro dispatch pass
`scene`, workflow actions pass `workflow`, and direct controls pass `ui`. Reactive
thermostat commands use `automation`. The tag is carried into the shared gateway and
its pin dispatch paths; it is **not sent on the existing device protocol** and is not
proof of user intent. The low-level generic raw transport writers and other configuration
paths are not comprehensively origin-tagged; native `ClosedVoiceDispatch` remains
outside this WebView work. Missing TypeScript metadata in untyped JavaScript is not
blocked at runtime in this step.

The isolated guard binds single-command timers to confirmation digests and sanitized
envelopes. It preflights cooldowns for every mixed-group member before committing any
member; each group member target must use exactly the same canonical cooldown key as
single commands. Caller-selected keys do not establish physical identity. These are
unit-tested primitives, not production authorization.

**MQTT, WebSocket, BLE and raw writers outside the gateway remain UNGUARDED until
Step B.** No production transport is Envelope-Gated; mixed production sends can still
partially execute. The confirmation modal is not wired. Same-realm JavaScript can
bypass client guardrails; independent ESP32 physical interlocks and broker ACLs remain
necessary. Remote hardware health and interlock proof are not provided by current
client protocols. Origin tags alone do not make actuation safe.
