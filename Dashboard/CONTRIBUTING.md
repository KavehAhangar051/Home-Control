# Contributing to Home Control Dashboard

Thank you for improving Home Control Dashboard. Keep changes focused, preserve the device-control safety boundaries, and describe how each change was verified.

## Before you start

1. Read [AGENTS.md](AGENTS.md), the canonical repository policy.
2. Read [ARCHITECTURE.md](ARCHITECTURE.md) for module and runtime boundaries.
3. Read [VERSIONING.md](VERSIONING.md) before changing release metadata or workflows.
4. Search existing issues and pull requests before opening a duplicate.

## Development setup

Requirements:

- Node.js 20.9.0 or newer
- Bun compatible with the checked-in `bun.lock`
- A modern supported browser
- JDK 21 and Android SDK only when working on native Android packaging

```bash
git clone https://github.com/KavehAhangar051/Home-Control-Dashboard.git
cd Home-Control-Dashboard
bun install --frozen-lockfile
bun run dev
```

Do not commit dependencies, `.env.local`, credentials, keystores, generated `out/` or `.next/` output, temporary diagnostics, or a generated Android project.

## Branches and commits

- Start from the current `main` branch and create one focused branch.
- Use a descriptive name such as `fix/mqtt-reconnect` or `docs/android-installation`.
- Use Conventional Commits, for example `fix(iot): restore websocket reconnect backoff`.
- Do not mix unrelated refactors with a bug fix or feature.
- Never force-push over shared release history or reuse a published release tag.

## Engineering rules

- Keep transport, firmware, persistence, browser, and native Android responsibilities explicit.
- Use the dashboard UI primitives documented in [AGENTS.md](AGENTS.md); do not introduce raw browser controls where a project primitive exists.
- Preserve RTL behaviour and keyboard/screen-reader access.
- Treat MQTT, WebSocket, Worker, OTA, release-signing, and device-command changes as security-sensitive.
- Add tests for domain, protocol, synchronisation, or release logic when behaviour changes. Do not add pixel- or animation-only tests.
- Update `README.md`, `ARCHITECTURE.md`, `DESIGN.md`, or `docs/` in the same pull request when behaviour or contracts change.

## Required verification

Run the checks relevant to the change. For an ordinary source change, run all of these:

```bash
bun run format
bun run lint
bun run lint:ox
bun run typecheck
bun run test
bun run build
```

For documentation-only changes, validate links, commands, filenames, and statements against the repository. Explain any check that could not be run.

For Android packaging changes, also run the preparation/synchronisation path on a supported machine and state the JDK, Android SDK, and result. Never use or commit a production signing key locally for a pull request check.

## Pull requests

Complete the pull request template, including:

- what changed and why;
- affected area: Dashboard, Native Android, both, or documentation/internal only;
- user-visible and compatibility impact;
- commands and manual checks performed;
- screenshots or recordings for visible UI changes;
- security and release implications;
- documentation updated.

A maintainer may ask for a smaller pull request when review or rollback would otherwise be risky.

## Issues

Use the supplied forms:

- **Bug report** for reproducible dashboard or Android defects.
- **Connectivity/device issue** for MQTT, WebSocket, Worker, ESP32, or network failures.
- **Feature request** for a proposed capability or workflow.

Remove credentials, private endpoints, broker passwords, device identifiers, and household information from screenshots and logs.

## Releases

Dashboard and Native Android use independent Semantic Versioning tracks. Documentation-only, test-only, and internal CI changes do not require a product version bump. Do not edit `version.json`, `package.json.version`, tags, or release assets unless the pull request intentionally prepares an authorised release and follows [VERSIONING.md](VERSIONING.md).

## Security reports

Do not open a public issue for a vulnerability. Follow [SECURITY.md](SECURITY.md).

## Licence

By contributing, you agree that your contribution is licensed under the repository's [MIT License](LICENSE).
