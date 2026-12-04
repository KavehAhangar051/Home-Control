---
name: working-effectively-with-legacy-code
description: Apply Michael Feathers-inspired legacy-code rules when changing hard-to-test code safely with characterization tests, seams, sprout methods, or wrap methods.
license: MIT
---

# Working Effectively with Legacy Code Skill

Use this skill when a task involves risky legacy changes, missing tests, characterization tests, seams, dependency breaking, sprout method, wrap method, or incremental risk reduction.

Before making design or code decisions, read and apply [working-effectively-with-legacy-code.md](working-effectively-with-legacy-code.md).


## Home-Control Dashboard policy override

Follow `AGENTS.md` and `docs/TESTING.md` first. Do not create characterization tests, temporary tests, UI tests, or other new tests unless the project owner explicitly requests tests for critical domain/protocol logic. Prefer existing regression coverage, source tracing, narrow code inspection, and the repository's required lint/format/typecheck gates. Never use Playwright. Preserve ESP32 wire behavior, MQTT/WebSocket contracts, Cloudflare Worker and database contracts, and static-export constraints.
