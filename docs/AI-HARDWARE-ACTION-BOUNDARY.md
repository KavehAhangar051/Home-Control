# AI Hardware Action Boundary

This specification governs how AI/SI agents interact with smart-home hardware, microcontroller/ESP32 bridges, WebSocket/MQTT control channels, and physical actuators in **Home-Control-Dashboard**.

## 1. Action Tiers (Default: Safe / Non-Destructive)

| Tier | Examples | Default Agent Behavior |
| :--- | :--- | :--- |
| **Tier 0 — Read & Inspect** | Reading sensor states, logs, config schemas, protocol docs, or code | Allowed autonomously |
| **Tier 1 — Simulation & Dry-Run** | Local mock/simulated device state, unit tests, dry-run validation, code/config drafts | Allowed within test/dev boundaries |
| **Tier 2 — Configuration & Routing** | Changing automation rules, entity mappings, WebSocket/MQTT topic configs, or UI controls | Allowed in code/config with clear diff; require confirmation for live deployment/device push |
| **Tier 3 — Physical / High-Impact Actuation** | Switching mains/high-power loads, relays/contactors, locks, HVAC/safety interlocks, or live hardware commands | **Blocked by default** without explicit user confirmation and verified safe state |

## 2. Mandatory Guardrails
- **Explicit Confirmation for Live/Physical Impact:** Never emit live hardware control commands, firmware/config flashes to real devices, or high-impact state changes on behalf of the user without explicit confirmation.
- **Fail-Safe Defaults:** When target device state, feedback telemetry, or interlock safety is uncertain, fail safe (do not energize or actuate; surface the ambiguity and safe options).
- **No Hidden Side Effects:** Keep automated tests and UI previews isolated from live physical endpoints and real credentials/secrets.

## 3. Verification & Traceability
- Document any safety-relevant state machine, command validation, or permission check alongside unit/integration tests so hardware boundaries remain enforced as the codebase evolves.

### Implementation limitation

The current application does not yet enforce this policy at production actuator transports. Passive telemetry observations do not establish verified safe state or grant approval. Even when completed, an application-level guardrail cannot isolate same-realm injected JavaScript and is not a substitute for an ESP32 physical interlock or broker ACLs. The mandatory explicit confirmation and verified-safe-state requirements above remain unchanged; uncertainty does not create a manual override.

The experimental client-side payload/cooldown/confirmation primitive does not verify physical state, and production transports are not yet wired to it. Diagnostic telemetry is advisory and is not proof of safe state. The primitive's permissive manual-control mode therefore must not be interpreted as satisfying the verified-safe-state policy for AI or other high-impact actions.
