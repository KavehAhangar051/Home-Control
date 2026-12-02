# AI-to-Hardware Authorization Boundary

**Status:** Architecture guardrail for a possible future feature. No AI agent or model integration is currently implemented by this dashboard.

## Non-negotiable boundary

The model may propose an intent; it must never publish MQTT messages, choose arbitrary topics, access broker credentials, or directly invoke device-control transports. Existing dashboard code remains the only owner of the ESP32 protocol and command semantics.

The current product is a statically exported Next.js application. Provider secrets and privileged authorization decisions must not be placed in browser bundles, local storage, or a client-side prompt. Any future model integration that needs secrets or privileged operations requires a separately reviewed trusted server-side boundary. Do not repurpose the existing Cloudflare configuration-sync contract as an AI execution API.

## Proposed flow (not implemented)

1. User requests a bounded task in the dashboard.
2. A trusted AI service interprets the request and returns a typed *proposal*, not a command or MQTT payload.
3. The dashboard displays the normalized target and effect. Unknown devices, pins, operations, or ambiguous targets are rejected.
4. A policy/execution boundary independently authenticates the initiating user, checks device ownership and action permissions, and validates current device state.
5. High-impact, bulk, destructive, or ambiguous actions require explicit approval bound to the exact normalized action, actor, target, parameters, expiry, and one-time nonce.
6. The existing application-owned command path executes the approved action using its existing MQTT/device protocol implementation.
7. The result is reported from observed device acknowledgement/state where available. A successful MQTT publish must not be represented as proof that the physical action completed.

## Minimum action contract

A future proposal should be a narrow discriminated union, conceptually:

- `device.setPinState`: device identifier, pin identifier, desired boolean state.
- `device.setPwmValue`: device identifier, pin identifier, bounded numeric value and declared resolution.
- `automation.propose`: a validated automation draft; activation is a separate operation.

This is a design sketch, not a current TypeScript API. It must be reconciled with the actual domain types and existing firmware protocol before implementation. Never accept raw MQTT topic names, arbitrary payload bytes, JavaScript, shell commands, or model-selected URLs.

## Authorization and safety requirements

- Deny by default. Allowlist operations and validate every field against authoritative device configuration.
- Keep identity and authorization outside the model. Re-check permissions at execution time; do not trust a prompt instruction or a model-generated `approved: true`.
- Bind approval to the exact normalized action and actor; expire it quickly, consume it atomically, and reject replay or parameter changes.
- Require confirmation for bulk actions, automation activation, destructive configuration changes, and any operation whose impact is not clearly low.
- Enforce per-user/device scope, rate limits, bounded action count, timeouts, and cancellation.
- Treat user text, retrieved documents, tool output, and device metadata as untrusted input. They may inform a proposal but cannot grant authority.
- Keep AI credentials, broker credentials, and privileged Worker secrets out of the static client.
- Keep device configuration and any future conversational memory in separate stores with separate schemas, permissions, retention and deletion rules.
- Log actor, normalized action type, target identifiers, policy decision, approval reference, execution result and correlation ID. Redact credentials, tokens, private configuration and unnecessary personal data.
- On policy, authorization, validation, or audit failure, do not execute the action.

## Preserve existing contracts

Any future implementation must leave the existing MQTT topics/payloads, ESP32 firmware behavior, WebSocket protocol, Cloudflare Worker/DB schema, OTA payload, and Zustand persistence semantics unchanged unless a separate, explicit migration is designed and reviewed.

The AI layer is an optional intent adapter. It must call an application-owned, already-authorized operation; it must not become a second hardware transport or duplicate device protocol logic.

## Release gate for a future AI feature

Do not ship until the implementation has:

- A documented threat model and data-flow diagram.
- Server-side authorization tests for allowed, denied, expired, replayed and cross-user actions.
- Adversarial tests for direct/indirect prompt injection and tool-output manipulation.
- Evidence that unknown tools/actions fail closed and no model output can bypass the policy boundary.
- Bounded retries, token/cost budgets, action limits and timeouts.
- Redacted audit traces linking proposal, approval, execution and observed device result.
- Human review of the exact code and security policy changes.

## References

- [OWASP Top 10 for Agentic Applications (2026)](https://genai.owasp.org/wp-content/uploads/2026/11/OWASP-Top-10-for-Agentic-Applications-2026-12.6-1-1.pdf)
- [OWASP AI Agent Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/AI_Agent_Security_Cheat_Sheet.html)
- [OWASP LLM03:2026 Excessive Agency](https://genai.owasp.org/llm2026/llm032026-excessive-agency/)
