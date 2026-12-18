# AI Hardware Action Boundary

This specification governs client-side actions involving smart-home hardware, ESP32 bridges and physical actuators in Home-Control-Dashboard.

## Action tiers

| Tier | Examples | Required behavior |
| :--- | :--- | :--- |
| 0 — Read & inspect | Sensors, logs, protocol documentation | Allowed autonomously |
| 1 — Simulation | Mock transports, dry runs and tests | Allowed without live endpoints |
| 2 — Configuration | Rules, routing, firmware or deployment | Explicit confirmation before live changes |
| 3 — Physical actuation | Relays, locks, HVAC, covers, lighting | Autonomous origins and sensitive controls require explicit confirmation, payload bounds and cooldown before transmission |

The intended application guardrail must bind the command, its destination, origin and values to a one-use approval and one-use transport authorization. Voice, AI agents, scenes and workflows are autonomous origins. Ordinary direct UI controls may send without a separate modal when the action is not designated sensitive and all other checks pass. A known explicit fault must not be ignored. Tests and previews must not use production devices or credentials.

## Physical safety limitation

**Verified remote hardware health and interlock status: not provided by current client protocols.** Client telemetry is advisory only; it does not prove physical safety, actual device state or actuation. Confirmation and client-side bounds are not a substitute for a physical ESP32 interlock, suitable device-side safeguards or broker ACLs. This application-level guardrail does not isolate same-realm injected JavaScript, which can call or bypass application APIs. Do not use it as a safety-rated system.

## Current implementation status

The experimental approval, queue and guard primitives do not yet enforce this policy on production actuator transports. Raw writers remain reachable, origin is not preserved end to end, and no production dispatch opens the confirmation queue. Do not claim these requirements are satisfied until the actual transports are wired and independently tested. See [IoT safety contracts](iot-safety-contracts.md) for the current inventory and gaps.
