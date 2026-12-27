---
paths:
  - "features/**"
  - "lib/**"
  - "rust/**"
  - "assemblyscript/**"
---

# Hardware & Live-Action Safety Boundary

Read [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](../../docs/AI-HARDWARE-ACTION-BOUNDARY.md) and [`.ai-architect/architecture-contract.yaml`](../../.ai-architect/architecture-contract.yaml) before changing device-control or protocol behavior:

- A **Worker or broker acknowledgement does not prove physical actuation** — never report or imply a device acted physically without real device-side confirmation.
- Prefer **simulations and read-only inspection**; never use live devices, brokers, or production credentials in tests or checks.
- Preserve existing device protocols and user data unless a task explicitly requires a compatible migration.
