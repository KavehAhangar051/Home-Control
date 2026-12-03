---
name: security-audit
description: Security guidance and vulnerability review for codebases, APIs, services, CLI tools, libraries, and daemons. Use for security questions, focused reviews, vulnerability research, security audits, or pen tests. Run the complete workflow only for explicit codebase audit or pen-test requests, full/comprehensive/end-to-end reviews, or requested report artifacts.
metadata:
  upstream: "cloudflare/security-audit-skill"
  upstream_commit: "c1c8a8c1471069fb0e188eeaff69b8e8db6564a8"
---

# Security Audit — remote methodology

**Source:** [cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill/tree/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit)

Do not install, clone, vendor, or copy the upstream skill. Read the pinned files directly from GitHub, on demand. The companion methodology files are intentionally not stored in this repository.

## Required reading

1. Always read the upstream [`SKILL.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/SKILL.md) first. It defines the operating modes, evidence bar, execution safety, and complete workflow.
2. For a focused question, read only the relevant sections/files from the list below.
3. For a full audit, additionally read [`RECONNAISSANCE.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/RECONNAISSANCE.md), [`HUNTING.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/HUNTING.md), [`ATTACK-CLASSES.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/ATTACK-CLASSES.md), and [`VALIDATION-AND-REPORTING.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/VALIDATION-AND-REPORTING.md). Select only the companion attack-class files that match the actual target surfaces; do not load every companion by default.
4. Read the upstream [`README.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/README.md) only when understanding the upstream file layout or methodology provenance is necessary.

## Upstream file map

- [`SKILL.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/SKILL.md) — Core principles, operating modes, safety boundaries, and full-audit workflow.
- [`RECONNAISSANCE.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/RECONNAISSANCE.md) — Phase 1: architecture, principals, trust boundaries, entry surfaces, and coverage planning.
- [`HUNTING.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/HUNTING.md) — Phase 2: coverage-led hunting, agent isolation, evidence collection, and validation discipline.
- [`ATTACK-CLASSES.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/ATTACK-CLASSES.md) — Core attack classes; load only blocks relevant to the target boundary.
- [`AI-AND-LLM.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/AI-AND-LLM.md) — LLM, prompt-injection, model/tool, and agent-specific attack classes.
- [`CLIENT-SIDE.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/CLIENT-SIDE.md) — Browser, DOM, messaging, and client-side attack classes.
- [`CLOUD-AND-DEPLOYMENT.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/CLOUD-AND-DEPLOYMENT.md) — IAM, cloud, infrastructure, container, and serverless attack classes.
- [`DATA-ISOLATION-AND-LIFECYCLE.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/DATA-ISOLATION-AND-LIFECYCLE.md) — Tenant isolation, cache, search, export, backup, migration, and deletion.
- [`DESKTOP-MOBILE-AND-LOCAL-IPC.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/DESKTOP-MOBILE-AND-LOCAL-IPC.md) — Native apps, deep links, WebViews, exported components, and local IPC.
- [`MEMORY-SAFETY-AND-BINARY.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/MEMORY-SAFETY-AND-BINARY.md) — Native memory safety, binary parsing, and kernel attack classes.
- [`PROTOCOLS-RPC-AND-MESSAGING.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/PROTOCOLS-RPC-AND-MESSAGING.md) — RPC, serialization, queues, brokers, webhooks, and streaming protocols.
- [`RESOURCE-EXHAUSTION-AND-AVAILABILITY.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/RESOURCE-EXHAUSTION-AND-AVAILABILITY.md) — Resource limits, quotas, queues, worker exhaustion, and availability.
- [`SUPPLY-CHAIN-AND-RELEASE.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/SUPPLY-CHAIN-AND-RELEASE.md) — Dependencies, CI, signing, update channels, plugins, and release authority.
- [`VALIDATION-AND-REPORTING.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/VALIDATION-AND-REPORTING.md) — Phases 3–6: candidate validation, record verification, and reporting.
- [`WEB-PROTOCOL-AND-AUTH.md`](https://github.com/cloudflare/security-audit-skill/blob/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8/skills/security-audit/WEB-PROTOCOL-AND-AUTH.md) — HTTP framing, caching, authentication, and protocol boundaries.

## Home-Control Dashboard overrides

- Read the repository `AGENTS.md` and relevant architecture documentation before any source audit. Those project rules take precedence over generic upstream guidance.
- Preserve ESP32/device behavior, MQTT messages, payloads, GPIO constraints, Cloudflare Worker/DB contracts, persistence, authentication, and OTA/release behavior.
- Never probe live devices, deployed endpoints, production accounts, brokers, databases, cloud services, or shared infrastructure. Use source inspection and dummy/local fixtures only.
- Do not execute target-controlled code unless every OS-enforced sandbox requirement in the upstream `SKILL.md` is available. If it is not, report the exact blocker as `needs_validation`; do not improvise a weaker sandbox.
- Playwright and `playwright-cli` are prohibited by the repository `AGENTS.md`.
- Do not add tests or modify application code during a skill-maintenance task. For ordinary development, follow the repository's explicit testing policy.

## Local validation contract — authoritative

The following files intentionally remain local because they differ from upstream and contain project-specific validation hardening:

- `report-schema.json` — authoritative local schema for audit findings; do not substitute the upstream schema.
- `validate-findings.cjs` and `validate-coverage-ledger.cjs` — authoritative local validators.
- `validate-findings.test.cjs` and `validate-coverage-ledger.test.cjs` — local validator maintenance tests.

Run validators from the repository root when producing audit artifacts:

```bash
node agents/skills/security-audit/validate-coverage-ledger.cjs <path-to-coverage-ledger.json>
node agents/skills/security-audit/validate-findings.cjs <path-to-findings.json>
```

Do not overwrite or replace these local files with upstream versions. If the pinned upstream methodology is unavailable, stop and report the access issue rather than falling back to an incomplete local copy.
