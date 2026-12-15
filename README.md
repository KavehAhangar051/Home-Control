# Home-Control-Dashboard

A Persian RTL smart-home dashboard for the web and Capacitor mobile apps. It connects to supported home devices through MQTT, local WebSocket, and configured service/platform bridges. The dashboard is a client application; device firmware and external services are separate systems.

## Stack and modules

| Area | Location |
| --- | --- |
| Next.js App Router, metadata, PWA | `app/` |
| Domain features: auth, dashboard, IoT, lighting, settings | `features/` |
| Shared UI and motion | `components/` |
| Persistence, hooks, and platform bridges | `lib/` |
| Rust/AssemblyScript compute | `rust/`, `assemblyscript/` |
| Tests and validation | `tests/`, `scripts/`, `tools/` |

Start with [`ARCHITECTURE.md`](ARCHITECTURE.md) for module boundaries and data flow, [`AGENTS.md`](AGENTS.md) for contributor/agent rules, and [`DESIGN.md`](DESIGN.md) for RTL and visual-system requirements. Hardware actions are governed by [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](docs/AI-HARDWARE-ACTION-BOUNDARY.md).

## Local development

Requirements: Node.js 24 (CI toolchain), Bun 1.4.4, and a supported browser. From the repository root:

```sh
bun ci
bun run dev
```

Open `http://localhost:3000`. The optional `.env.local` can be based on `.env.example`; never place secrets in browser-exposed `NEXT_PUBLIC_*` values. Set `NEXT_PUBLIC_SITE_URL` to the canonical public base URL where the app is served for non-default production hosting; include any deployment subpath and a trailing slash. The default production canonical URL is GitHub Pages.

## Checks and releases

Use `bun run typecheck`, `bun run lint`, `bun run lint:ox`, `bun run format:check`, `bun run test`, and `bun run docs:check` as appropriate; `bun run build` validates a production output. See [`docs/TESTING.md`](docs/TESTING.md) for check scope and [`docs/native/RELEASE-OPERATIONS.md`](docs/native/RELEASE-OPERATIONS.md) for native release operations.

The mobile updater consumes **published GitHub Releases**; tags, drafts, and workflow artifacts alone are not update channels. Android updates must retain the persistent signing identity documented in `DESIGN.md`.
