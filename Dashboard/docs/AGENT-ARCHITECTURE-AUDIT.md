# Agent Architecture Audit

**Date:** 2026-12-02  
**Repository:** `KavehAhangar051/Home-Control-Dashboard`  
**Branch audited:** `main`  
**Skill:** `agents/skills/agent-architecture-audit/SKILL.md`  
**Result:** Not an agent/LLM application; the 12-layer agent stack is not present in this repository.

## Executive verdict

`Home-Control-Dashboard` is a statically exported Next.js/React IoT control dashboard. Its documented runtime communicates directly with ESP32 devices through MQTT/WebSocket and synchronizes configuration with a user-configured Cloudflare Worker. The inspected dependency manifest contains no LLM SDK, agent framework, vector database, embedding client, or agent runtime. Targeted source searches for tool-call, LLM invocation, prompt assembly, and agent-memory patterns returned no matches.

**Overall agent-stack health: NOT APPLICABLE.** This is not a passing agent security assessment: there is no agent stack to certify. The available evidence supports a scope exclusion, not a claim that every possible runtime behavior has been exhaustively tested.

No application code, device protocol, MQTT payload, Worker contract, persistence behavior, or hardware logic was changed. Adding agent infrastructure or artificial tool/memory layers merely to exercise this skill would increase risk and violate the product's architecture.

## Scope and evidence

Inspected on `main`:

- `AGENTS.md`, `agents/skills/SKILLS-GUIDE.md`, and this skill.
- `ARCHITECTURE.md`, `README.md`, `package.json`, and `next.config.ts`.
- `features/iot/hooks/useIoTStore.ts` — Zustand composition and state bridge registration.
- `features/iot/services/storeBridge.ts` — service-to-store dependency inversion boundary and safe no-op fallback.
- `features/iot/services/mqtt/client.ts` and `features/iot/services/mqtt/init.ts` — MQTT configuration, command publishing, connection generation, bounded telemetry queue and message handling.
- `features/iot/services/cloudflare/config.ts` — Worker URL normalization and local configuration persistence.
- `public/sw.js` — cache boundaries and explicit bypass of API, MQTT, WebSocket and cross-origin traffic.
- `components/RuntimeDiagnosticsBootstrap.tsx`, `app/error.tsx`, and `app/global-error.tsx` — startup diagnostics and React route/root error rendering.

The dependency manifest lists Next.js, React, Zustand, MQTT.js, Capacitor and UI/rendering packages; it does not list an LLM provider SDK or agent runtime. The static-export architecture also explicitly rules out assuming server-side routes or private server-side persistence.

## Twelve-layer applicability matrix

| # | Layer | Applicability | Evidence-based assessment |
|---|---|---|---|
| 1 | System prompt | Not present | No model prompt assembly or system-prompt configuration was found in the inspected application architecture or dependency manifest. |
| 2 | Session history | Not present | No model conversation/session transcript pipeline was identified. UI state and device configuration are not LLM conversation history. |
| 3 | Long-term memory | Not present | No agent memory admission or retrieval subsystem was identified. Browser preferences and cached device configuration are application persistence, not agent memory. |
| 4 | Distillation | Not present | No LLM summarization, context compression, or distillation pipeline was identified. |
| 5 | Active recall | Not present | No embedding/vector retrieval or agent recall loop was identified. |
| 6 | Tool selection | Not present | No model-driven tool registry, tool schema, or tool-routing loop was identified. MQTT commands are explicit application actions, not LLM-selected tools. |
| 7 | Tool execution | Not present as an agent layer | The application has ordinary MQTT/WebSocket command execution. It is initiated by application code and is not dispatched from model tool calls. |
| 8 | Tool interpretation | Not present as an agent layer | MQTT messages are parsed by application protocol handlers; no model-produced tool results are interpreted by an agent. |
| 9 | Answer shaping | Not present as an agent layer | No model answer envelope, post-generation rewrite, or secondary answer-shaping stage was identified. |
| 10 | Platform rendering | Applicable only as ordinary UI rendering | React route and global error boundaries exist; opt-in diagnostics capture runtime errors before hydration. No agent response transport or rendering pipeline exists to compare. |
| 11 | Hidden repair loops | Not present | No hidden LLM retry, repair prompt, fallback model, or secondary agent pass was identified. MQTT/network reconnect and Worker circuit-breaker behavior are transport resilience mechanisms, not agent repair loops. |
| 12 | Persistence | Applicable to application state, not agent state | Zustand, browser storage, Cloudflare configuration synchronization and Service Worker caches exist. No agent-run state, prompt cache, vector memory, or persisted model response artifacts were identified. |

## Findings (severity-ranked)

### No in-scope agent-architecture defects established

The audit found no evidence of an agent/LLM stack; therefore the skill's agent-specific failure patterns cannot be confirmed or assigned a meaningful severity. In particular, there is no evidence to support claims of prompt injection, memory contamination, tool-discipline failure, hidden LLM repair loops, or agent-output mutation.

### Adjacent application safeguards verified (not agent findings)

- **Service boundary:** `storeBridge.ts` keeps MQTT/local service adapters from importing UI hooks directly and provides a safe no-op snapshot when the store bridge is not registered.
- **MQTT command semantics:** `publishMqttCommand` checks client readiness and returns false when the client is absent or disconnected. A successful local publish is not proof that the physical device applied the command; the architecture documentation explicitly preserves this distinction.
- **Bounded telemetry processing:** `init.ts` coalesces pin state updates in a bounded queue (default maximum 256 pending pin updates) and batches them per animation frame.
- **Worker configuration boundary:** `config.ts` normalizes the configured URL, rejects unsupported protocols and embedded credentials, and tolerates restricted browser storage.
- **Cache boundary:** `sw.js` limits cache entry counts and deliberately bypasses API, Worker, MQTT, WebSocket and cross-origin traffic.
- **Failure visibility:** `RuntimeDiagnosticsBootstrap.tsx` provides opt-in startup/runtime diagnostics; `app/error.tsx` and `app/global-error.tsx` provide route and root recovery surfaces.

These observations are limited to the inspected source and are not a substitute for a dedicated MQTT, Cloudflare Worker, firmware-protocol, or application security audit.

## Ordered recommendations

1. **Do not add an agent stack to this dashboard solely to satisfy this audit.** Keep explicit user actions and application-owned routing for device commands.
2. **If an AI/agent feature is introduced, isolate it from direct hardware authority.** Require typed, schema-validated intent; explicit user confirmation for physical actions; and application-side authorization and device-state checks before publishing MQTT commands.
3. **If tools are introduced, enforce permissions in code.** Use an allowlisted registry, per-tool input validation, bounded execution/timeouts, and auditable outcomes. Never rely on prompt text as the security boundary.
4. **If conversational memory is introduced, separate it from device configuration.** Define source, consent, retention, deletion, correction precedence, tenant/user scope, and retrieval validation before enabling persistence.
5. **If model output is rendered, treat it as untrusted data.** Validate structured envelopes and render text safely; do not execute model-generated HTML, JavaScript, URLs, or commands.
6. **If retries or fallback models are introduced, make them explicit and bounded.** Record attempt count, selected provider/model, reason, timeout and final outcome; do not silently rewrite user-visible answers.
7. **For a future agent release, add trace-level evidence before claiming compliance.** Capture prompt/version identifiers, tool selection and execution records, memory reads/writes, model calls, transformations, persistence lifecycle and the exact user-visible output, with secrets and personal data redacted.

## Verification limits

This was a repository-source and architecture audit through the GitHub connector. No local checkout or runtime session traces were available, so lint, typecheck, tests, production build, live MQTT/Worker behavior, and browser rendering were not executed. Search-index results alone are not treated as proof of absence; the conclusion is corroborated by the documented product architecture and dependency manifest.

## References

- Project architecture: [ARCHITECTURE.md](../ARCHITECTURE.md)
- Project rules: [AGENTS.md](../AGENTS.md)
- Audit workflow: [agent-architecture-audit skill](../agents/skills/agent-architecture-audit/SKILL.md)
- [OWASP Top 10 for Large Language Model Applications](https://owasp.org/www-project-top-10-for-large-language-model-applications/)
- [OWASP Top 10 for Agentic Applications (2026)](https://genai.owasp.org/)

