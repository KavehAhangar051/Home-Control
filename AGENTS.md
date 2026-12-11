# Cloudflare Workers

STOP. Your knowledge of Cloudflare Workers APIs and limits may be outdated. Always retrieve current documentation before any Workers, KV, R2, D1, Durable Objects, Queues, Vectorize, AI, or Agents SDK task.

## Docs

- https://developers.cloudflare.com/workers/
- MCP: `https://docs.mcp.cloudflare.com/mcp`

For all limits and quotas, retrieve from the product's `/platform/limits/` page. eg. `/workers/platform/limits`

## Commands

| Command | Purpose |
|---------|---------|
| `npx wrangler dev` | Local development |
| `npx wrangler deploy` | Deploy to Cloudflare |
| `npx wrangler types` | Generate TypeScript types |

Run `wrangler types` after changing bindings in wrangler.jsonc.

## Node.js Compatibility

https://developers.cloudflare.com/workers/runtime-apis/nodejs/

## Errors

- **Error 1102** (CPU/Memory exceeded): Retrieve limits from `/workers/platform/limits/`
- **All errors**: https://developers.cloudflare.com/workers/observability/errors/

## Product Docs

Retrieve API references and limits from:
`/kv/` · `/r2/` · `/d1/` · `/durable-objects/` · `/queues/` · `/vectorize/` · `/workers-ai/` · `/agents/`

## Best Practices (conditional)

If the application uses Durable Objects or Workflows, refer to the relevant best practices:

- Durable Objects: https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/
- Workflows: https://developers.cloudflare.com/workflows/build/rules-of-workflows/


## Cross-repository development

- `Database/` in the parent `Home-Control` repository and this repository are synchronized bidirectionally through Git subtree history.
- A change committed to `main` in either repository is propagated automatically. Do not manually copy the same change into both repositories.
- Read the parent repository's `SYNC_ARCHITECTURE.md` before modifying synchronization. Never resolve conflicts by blindly selecting the parent or child version.
- Use Conventional Commits and group related changes into meaningful commits. Retrieve current Cloudflare documentation before changing Workers, D1, KV, R2, Durable Objects, Queues, Vectorize, or Agents APIs.
- Do not use `git pull`, force-push, rewrite history, or work outside `main`.

## Mandatory AI workflow: read, classify, implement, verify, synchronize
Before any task, read this file first. If working in the parent repository, also read its root AGENTS.md and SYNC_ARCHITECTURE.md. Retrieve current official Cloudflare documentation before changing Workers, D1, KV, R2, Durable Objects, Queues, Vectorize, AI, or Agents APIs.
### Change and release classification
- Identify whether the change affects Database/Cloudflare runtime behavior, Dashboard runtime behavior, Android Native code, Hardware protocol, or multiple modules.
- This repository currently has no independent SemVer release track or tag-triggered Database deployment contract documented here. Do not invent Database version fields or release tags.
- A Database-only change must be committed to main, validated with relevant tests/type checks and Cloudflare tooling, and synchronized to Home-Control/Database. Do not claim synchronization itself deploys a Worker.
- If a Database change requires a Dashboard schema/client change or Native/Hardware compatibility change, classify all affected modules. Read the Dashboard repository's VERSIONING.md before deciding whether Dashboard OTA or Android Native releases are required.
- Documentation-only, test-only, CI-only, and tooling-only changes that do not alter a shipped runtime artifact do not require a product release.
### Authorization and completion
- A user request to implement/fix and complete the work authorizes the required commit, synchronization, and any explicitly defined downstream product release, unless the user asks for analysis/planning only, code-only/no-publish, or explicitly says not to publish.
- Do not ask for a second confirmation for routine steps already authorized. Do not create Database tags or claim a deployment pipeline exists when none is defined.
- Work only on main; never use git pull, force-push, rewrite history, or delete tags.
- Do not edit both parent and child copies independently. Commit one authoritative change, wait for subtree synchronization, and verify the same content exists in both repositories.
- Run relevant tests, type checks, wrangler types when bindings change, and appropriate deployment validation. Deploy only when user request and documented deployment procedure authorize it.
- Group related changes into meaningful Conventional Commits. Report changed modules, synchronization result, validation results, and any required Dashboard/Native release action.

## راهنمای ابزارهای Si Agent Coder
برای کارهای ابزارمحور از Graphify، Context7، CodSpeed، Exa و Agentic Atlas، راهنمای [docs/SI-AGENT-CODER-TOOLS.md](docs/SI-AGENT-CODER-TOOLS.md) را دنبال کن. این سند مکمل AGENTS.md است و جایگزین الزام مستندات جاری Cloudflare نیست.
