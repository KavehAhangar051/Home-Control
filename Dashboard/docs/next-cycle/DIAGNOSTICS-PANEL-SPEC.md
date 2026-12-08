# In-app diagnostics panel specification

**Workstream:** 2 of 5  
**Status:** Specified, not implemented  
**Related architecture sections:** "Mobile Chrome Runtime Diagnostics", "Browser performance diagnostics accuracy", "Android process ABI diagnostics"

## Purpose

In this system a failure can originate in the ESP32 firmware, the local WebSocket, the MQTT broker, the Cloudflare Worker, the browser or WebView runtime, or the user's network. Today, attributing a fault requires a developer console and knowledge of the codebase. The diagnostics panel moves that attribution into the product so a user can answer one question without help: **where did it break?**

## Design constraints

1. **Read-only by default.** The panel reports state. The only actions permitted are the four explicitly listed below.
2. **No new data sources.** Every value is read from an existing store, bridge or service. If a value is not already available, it is out of scope for this workstream.
3. **No secret exposure.** Credentials are never rendered, never copied, never exported.
4. **Honest labels.** A transport that accepted a send is reported as "sent", never as "delivered" or "applied". This mirrors the `IDeviceSyncPort` contract: a true result means transport acceptance, not an MQTT PUBACK and not proof of physical actuation.
5. **Cheap when closed.** The panel subscribes to nothing while it is not mounted, and is lazily loaded like the other settings panels.

## Information architecture

The panel is one settings surface with five groups.

### Group 1 — Versions and build

| Row | Source | Notes |
|---|---|---|
| Dashboard version | `version.json.dashboard` via the existing version metadata | Must equal `package.json.version` |
| Native version | `version.json.native` | Shown only in the Android native runtime |
| Android version code | `version.json.androidVersionCode` | Not user-facing as a product version; labelled as a build counter |
| Active OTA bundle | Capacitor updater bridge | Shows the currently applied bundle identifier |
| Runtime | Derived | One of: browser, installed PWA, Android native |

### Group 2 — Transport and device

| Row | Expected value | Attribution meaning |
|---|---|---|
| Active transport | Local WebSocket, MQTT, or none | Local WebSocket takes priority when connected |
| Local WebSocket state | Connected / connecting / disconnected, with the resolved host | Host comes from the existing discovery candidates |
| MQTT connection state | Connected / disconnected | Broker reachability, independent of device presence |
| MQTT device presence | Online / offline / unknown | Device-side status, not broker status |
| Broker endpoint | Masked | Scheme and host only; never credentials |
| Base topic | Shown | Needed to diagnose topic mismatches |
| Last inbound frame | Relative time | "No frames for 4 minutes" is the key failure signal |
| Last outbound command | Relative time plus accepted or rejected | Labelled as transport acceptance only |
| Reconnect attempts | Count since load | Exposes a flapping link |

The transport group must make the isolation rule visible: when Local WebSocket is connected, MQTT offline status does not mean the device is unreachable. State this in one line of UI copy rather than leaving the user to infer it.

### Group 3 — Cloud configuration sync

| Row | Source |
|---|---|
| Cloudflare sync enabled | Configuration slice |
| Worker endpoint | Masked |
| Last sync result | Remote applied / cache recovered / empty fallback / failed |
| Last successful sync | Relative time |
| Local cache | Present or absent, with age |

These map directly to the existing sync coordinator outcomes. Do not invent new result names.

### Group 4 — Runtime and capabilities

| Row | Notes |
|---|---|
| Performance tier | Full or lite, read from the same resolved value as the tier attribute |
| Animations preference | User setting state |
| Reduced motion | OS-level preference |
| Notification permission | Existing permission probe |
| Microphone permission | Existing permission probe |
| Wake lock | Active or inactive |
| Install state | Installed PWA, browser tab, or native |
| Storage availability | Whether browser persistence is writable |

On the Android native runtime the panel links to the existing hardware card rather than duplicating its rows. Device model, ABI list, WebView engine and memory stay in `AndroidDeviceInfoCard`.

### Group 5 — Recent faults

- A bounded ring buffer of the most recent 50 scoped diagnostic events.
- Each entry carries a timestamp, a scope such as `mqtt`, `local-ws`, `cloudflare`, `ota`, or `storage`, a severity, and a short message.
- The buffer is memory-only. It is not persisted and it is not transmitted.
- It is fed by the existing scoped diagnostic logging, not by a new logging layer.

## Permitted actions

Exactly four, no more:

1. **Copy diagnostics report.** Produces the masked text report defined below.
2. **Re-test transports.** Triggers one connection probe for the active transports and refreshes the group.
3. **Request device state sync.** Sends the existing sync request frame and reports whether the send was accepted.
4. **Clear recent faults.** Empties the in-memory ring buffer only.

Explicitly not included in this workstream: resetting local configuration, wiping storage, editing broker settings, forcing an OTA install. Destructive operations stay in their existing owned surfaces.

## Report format

The copy action produces plain text, in English, suitable for pasting into an issue:

```text
Home Control Dashboard diagnostics
Generated: <ISO 8601 UTC>
Runtime: <browser | pwa | android-native>
Dashboard: <x.y.z>  Native: <x.y.z>  VersionCode: <n>
OTA bundle: <id or builtin>

Transport
  Active: <local-ws | mqtt | none>
  Local WS: <state> host=<host>
  MQTT: <state> presence=<online|offline|unknown>
  Broker: <scheme>://<host> topic=<base topic>
  Last inbound: <seconds>s ago
  Last outbound: <seconds>s ago (<accepted|rejected>)
  Reconnects: <n>

Cloud sync
  Enabled: <yes|no>
  Worker: <scheme>://<host>
  Last result: <result>  Last success: <seconds>s ago
  Local cache: <present|absent> age=<seconds>s

Runtime
  Perf tier: <full|lite>  Animations: <on|off>  Reduced motion: <yes|no>
  Notifications: <state>  Microphone: <state>  Wake lock: <state>
  Storage writable: <yes|no>

Recent faults (<n>)
  <timestamp> [<scope>] <severity>: <message>
```

Masking rules, enforced by a pure function with its own tests:

- Usernames, passwords and tokens are removed entirely, not partially masked.
- Query strings are stripped from all endpoints.
- Private IPv4 addresses may be shown in full; they aid local diagnosis and carry no remote risk.
- Public hostnames are shown without credentials and without paths beyond the first segment.

## Placement

- A new lazily loaded settings section, consistent with the existing lazy settings panel boundaries.
- Reachable from the stability settings area, where the hardware and permission cards already live.
- Not reachable from the main dashboard surface. This is a support tool, not a primary workspace.

## Expected file targets

```text
features/settings/components/diagnostics-section/DiagnosticsSection.tsx
features/settings/components/diagnostics-section/TransportDiagnosticsCard.tsx
features/settings/components/diagnostics-section/CloudSyncDiagnosticsCard.tsx
features/settings/components/diagnostics-section/RuntimeDiagnosticsCard.tsx
features/settings/components/diagnostics-section/RecentFaultsCard.tsx
features/settings/components/diagnostics-section/diagnosticsReport.ts
features/settings/components/diagnostics-section/diagnosticsSources.ts
features/settings/components/diagnostics-section/types.ts
```

`diagnosticsReport.ts` must be a pure, dependency-injected module with no React and no direct browser globals, so it is testable under Node. `diagnosticsSources.ts` is the only module permitted to read from stores and bridges.

## Test expectations

New file `tests/diagnostics-report.test.mjs`:

1. Credentials in a broker URL never appear in the generated report.
2. Query strings are stripped from Worker and broker endpoints.
3. A private IPv4 host is preserved.
4. The fault buffer is bounded at 50 entries and evicts the oldest first.
5. Missing optional values render as `unknown` rather than throwing or printing `undefined`.
6. Transport acceptance is labelled as accepted, never as delivered.

## Definition of done

- The panel renders in all three runtimes with no crash when values are unavailable.
- The report contains no credential under any tested configuration.
- No measurable subscription cost while the panel is closed.
- `bun run check` passes.
- One dated `ARCHITECTURE.md` section records the panel's data sources and its honesty rules, and `docs/architecture/INDEX.md` lists it.
