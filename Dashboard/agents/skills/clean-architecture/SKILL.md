---
name: clean-architecture
description: Apply Robert C. Martin-inspired architecture rules when separating business policy from frameworks, databases, UI, or infrastructure details.
license: MIT
---

# Clean Architecture Skill

Use this skill when a task involves architectural boundaries, dependency direction, use cases, entities, interface adapters, framework isolation, or technology churn.

Before making design or code decisions, read and apply [clean-architecture.md](clean-architecture.md). Use [clean-architecture.md](clean-architecture.md) only as a deeper reference when the mini rules are not enough for the current architectural tradeoff.


## Home-Control Dashboard Add Segment overlay

This task is presentation-only. Do not move hardware validation, ESP32 pin policy, auxiliary-board capacity, ADC normalization, segment creation, persistence, or store actions into UI components. `useAddSegmentForm` remains the boundary owner; UI receives typed values and callbacks. Do not change service contracts, MQTT, payload signatures, or persistence. Container queries and modal/focus behavior are presentation concerns and must not introduce new domain dependencies.
