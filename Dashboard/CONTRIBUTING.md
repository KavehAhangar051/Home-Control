# Contributing to Home Control Dashboard

Thank you for improving Home Control Dashboard. Keep changes focused, preserve device-control safety boundaries, and report exactly what was verified.

## Before you start

1. Read [AGENTS.md](AGENTS.md), the canonical repository policy.
2. Read [Architecture overview](docs/architecture/OVERVIEW.md), then the relevant section of [ARCHITECTURE.md](ARCHITECTURE.md).
3. Read [VERSIONING.md](VERSIONING.md) before changing release metadata or workflows.
4. Read [Native release operations](docs/native/RELEASE-OPERATIONS.md) before touching release automation.
5. Search existing issues and repository history before duplicating work.

## Development setup

Requirements: Node.js 22 (current CI baseline), Bun compatible with `bun.lock`, a supported browser, and JDK 21/Android SDK only for Native packaging.

```bash
git clone https://github.com/KavehAhangar051/Home-Control-Dashboard.git
cd Home-Control-Dashboard
bun install --frozen-lockfile
bun run dev
```

Do not commit dependencies, `.env.local`, credentials, keystores, generated `out/` or `.next/` output, temporary diagnostics, or generated Android projects.

## Branch and commit policy

- Work directly on `main`. Do not create branches, worktrees, or pull requests.
- Do not run `git pull`, force-push, rewrite history, or delete/reuse release tags.
- Use Conventional Commits, for example `fix(iot): restore websocket reconnect backoff`.
- Group related changes into meaningful commits; do not split a coherent task into one-line commits.

## Engineering rules

- Keep transport, firmware, persistence, browser, Cloudflare, and Native Android responsibilities explicit.
- Use dashboard UI primitives documented in [AGENTS.md](AGENTS.md).
- Preserve RTL, keyboard/screen-reader access, and reduced-motion preferences.
- Treat MQTT, WebSocket, Worker, database, OTA, release-signing, and device-command changes as security-sensitive.
- Add tests for domain, protocol, synchronization, and release logic when behavior changes. Do not add pixel- or animation-only tests; browser E2E tooling remains governed by AGENTS.md.
- Update relevant architecture, design, security, or user documentation in the same change.

## Verification

Checks are diagnostic and change-specific; they are **not commit or push prerequisites**. Run practical checks when the environment supports them and report the actual result.

```bash
bun run format:check
bun run lint
bun run lint:ox
bun run typecheck
bun run test
bun run version:check
bun run version:history -- dashboard-vX.Y.Z
bun run docs:check
```

- `bun run format` modifies files; it is not a read-only verification command.
- `bun run verify:ci`, `bun run check`, and production Build commands are optional. A skipped, unavailable, or failing optional command does not by itself block a completed commit/push.
- Build is useful for static export or Android packaging validation, but never a mandatory commit gate.
- For Native packaging, report JDK, Android SDK, signing-certificate check, and physical-device test status. Never use or commit a production signing key locally.

## Versioning and automatic releases

Dashboard/OTA and Native Android have independent SemVer tracks. Documentation-only, test-only, and internal tooling changes do not require a product version bump.

For shipped runtime changes:

1. Classify impact as Dashboard, Native, or both.
2. Update only affected fields in `version.json`; keep `package.json.version` equal to `version.json.dashboard`.
3. Commit and push the complete change to `main`.
4. The parent repository's synchronization workflow creates the matching immutable product tag in this repository.
5. Tag-triggered workflows build, create the GitHub Release, attach verified assets, check SHA-256/provenance, and publish it. The updater needs a **published Release with required assets**; a tag or draft alone is insufficient.

Do not manually create duplicate tags or Releases. Read [VERSIONING.md](VERSIONING.md) and [Native release operations](docs/native/RELEASE-OPERATIONS.md) for the lifecycle and recovery paths. Do not wait for Actions during ordinary implementation; report tag, Release, and artifact status as unverified unless observed.

## Issues

Use the supplied forms for reproducible bugs, connectivity/device issues, and feature requests. Remove credentials, private endpoints, broker passwords, device identifiers, and household information from screenshots and logs.

## Security reports

Do not open a public issue with vulnerability details. Follow [SECURITY.md](SECURITY.md).

## Licence

By contributing, you agree that your contribution is licensed under the repository's [MIT License](LICENSE).
