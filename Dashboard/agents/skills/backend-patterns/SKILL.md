---
name: backend-patterns
description: Backend architecture patterns, API design, data access, reliability, and server-side best practices. Use when building or reviewing a real backend, API, database integration, or edge-worker service; adapt every pattern to the repository's actual runtime and contracts.
metadata:
  origin: ECC
---

# Backend Development Patterns

Use this skill when a task involves API design, repository/service boundaries, database access, caching, background processing, authentication, rate limiting, error handling, or server-side observability.

## Progressive disclosure

Read [references/backend-patterns-catalog.md](references/backend-patterns-catalog.md) only when a generic implementation pattern or example is needed. Its code samples are illustrative, not drop-in implementations.

## When to activate

- Designing or reviewing REST/GraphQL/HTTP APIs and request validation
- Separating business logic from persistence and transport
- Diagnosing query efficiency, N+1 access, transactions, or consistency
- Designing safe retries, timeouts, idempotency, rate limits, and background work
- Reviewing authentication, authorization, error handling, logging, or monitoring

## Home-Control Dashboard architecture override

The dashboard repository is a **static-export Next.js browser application**, not a conventional Next.js server application. Read `ARCHITECTURE.md` before applying backend patterns. Device communication is initiated from the browser through MQTT over WebSocket and the local WebSocket transport; Cloudflare Worker and database behavior is governed by the companion backend repositories and the integrated architecture documentation.

- Treat the examples above (Express, Next.js API routes, Supabase, PostgreSQL, Redis, JWT, market entities, and in-memory queues) as generic illustrations only. They are not project dependencies or implementation instructions.
- Do not add `app/api/*`, server-only assumptions, new backend services, storage providers, authentication systems, or cache layers to the dashboard without explicit architectural authorization.
- For Worker/DB changes, inspect the actual companion repository and current contracts first. Never infer schema, endpoint, auth, retry, transaction, or payload details from these examples.
- Preserve ESP32 command formats, GPIO validation, MQTT topics, WebSocket messages, Cloudflare Worker request/response shapes, persistence semantics, and failure handling exactly unless the user explicitly requests a contract change.
- Prefer the smallest compatible change and report which repository owns the implementation; do not pretend a dashboard-only edit changes Worker or database behavior.
