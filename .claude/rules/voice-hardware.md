---
paths:
  - "Dashboard/features/iot/**"
  - "Dashboard/scripts/native/**"
  - "Hardware/**"
  - "protocol/**"
---

# Voice, native pipelines, and hardware boundary

- Canonical authority: `Dashboard/docs/AI-HARDWARE-ACTION-BOUNDARY.md` and `.ai-architect/architecture-contract.yaml`. Voice and AI origins are autonomous; live dispatch still requires the fail-closed safety gate and explicit opt-in.
- Never validate against live devices, production brokers, real relays/locks/HVAC, or production credentials. Use simulations, read-only inspection, and recorded actions.
- An acknowledgement or simulated transport result never proves physical actuation; report exactly what was verified.
- Wake/haptic/listening paths must stay async and non-blocking: emit lightweight detection signals first, let feedback run fire-and-forget, and never cancel or restart the active ASR session when acknowledging a wake phrase.
- Native Android Java sources under `Dashboard/scripts/native/*.mjs` are generated templates; edit the templates, not checked-out generated build output.
