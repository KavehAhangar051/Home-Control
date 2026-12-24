# SI/AI Agent Coder README — Home-Control-Dashboard

Start here if you are an SI/AI coding agent. This guide shows the shortest safe path to inspect, change, verify, and deliver work in this repository. It complements [`AGENTS.md`](../AGENTS.md); it does not replace it.

## 1. Read order (do this first)

Read these before you inspect or edit code:

1. [`AGENTS.md`](../AGENTS.md) — canonical engineering, Git, and verification policy.
2. [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](../docs/AI-HARDWARE-ACTION-BOUNDARY.md) — required before any device, protocol, relay, lock, HVAC, or live-action change.
3. [`.ai-architect/architecture-contract.yaml`](../.ai-architect/architecture-contract.yaml) — module boundaries and invariants.
4. [`docs/architecture/OVERVIEW.md`](../docs/architecture/OVERVIEW.md) — current system boundaries and data flow.
5. [`docs/architecture/INDEX.md`](../docs/architecture/INDEX.md) — index for `ARCHITECTURE.md`. Never read `ARCHITECTURE.md` in full (about 260 KB); open only the needed section.
6. [`agents/skills/SKILLS-GUIDE.md`](skills/SKILLS-GUIDE.md) — load only the skill(s) that match the task.

If an adapter file (`CLAUDE.md`, `.github/copilot-instructions.md`) conflicts with `AGENTS.md`, follow `AGENTS.md`.

## 2. What this project is

**Home-Control-Dashboard** is a Persian RTL smart-home dashboard for the web (PWA / static export) and Capacitor Android/iOS. It is a client application. Device firmware, brokers, and external services are separate systems.

Stack: **Next.js (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS 4**, **Zustand**, **Capacitor 8**, optional **Rust / AssemblyScript** WebAssembly.

| Path | Responsibility |
| --- | --- |
| `app/` | Next.js routes, root layout, metadata, global styles |
| `features/` | Auth, dashboard, IoT, lighting, settings domains |
| `components/` | Shared UI, motion, charts, visual primitives |
| `lib/` | Shared hooks, persistence, platform bridges, audio, utilities |
| `tests/` | Node regression tests and contract checks |
| `docs/` | Protocols, safety, architecture, operations, testing guides |
| `docs/agents/` | Agent domain, issue, and triage guides |
| `agents/skills/` | On-demand task skills |
| `scripts/`, `tools/` | Build, validation, maintenance utilities |
| `rust/`, `assemblyscript/` | Optional native and WebAssembly compute |

## 3. Where common changes belong

| Task | Start here | Read first |
| --- | --- | --- |
| UI, layout, motion, RTL, accessibility | `components/`, `features/<domain>/components/` | [`DESIGN.md`](../DESIGN.md), [`docs/BETTER-DESIGN-WORKFLOW.md`](../docs/BETTER-DESIGN-WORKFLOW.md) |
| Device commands, pins, rules, protocols | `features/iot/` services and device utilities | [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](../docs/AI-HARDWARE-ACTION-BOUNDARY.md), protocol docs in `docs/` |
| Auth, RBAC, sync, local persistence | `features/auth/`, `lib/authSessionBridge.ts`, `lib/localDb/` | [`docs/DB-AUTH-RBAC-SYNC.md`](../docs/DB-AUTH-RBAC-SYNC.md), [`docs/OFFLINE-FIRST-AUTH.md`](../docs/OFFLINE-FIRST-AUTH.md) |
| Capacitor, BLE, Android/iOS permissions | `lib/capacitor/`, `lib/permissions.ts`, `scripts/prepare-*.mjs` | [`docs/BLE-TRANSPORT.md`](../docs/BLE-TRANSPORT.md), [`docs/ANDROID-INSTALLATION.md`](../docs/ANDROID-INSTALLATION.md) |
| Persian offline voice on Android | `features/iot/` voice modules and Android preparation templates | [`docs/VOICE-AI-GUIDE.md`](../docs/VOICE-AI-GUIDE.md), [`docs/ANDROID-VOSK-SPEECH-MODELS.md`](../docs/ANDROID-VOSK-SPEECH-MODELS.md) |
| Tests, build, lint, documentation checks | `tests/`, `scripts/`, `tools/`, `package.json` | [`docs/TESTING.md`](../docs/TESTING.md) |
| Shared runtime helpers | `lib/` only when multiple domains need the helper | [`.ai-architect/architecture-contract.yaml`](../.ai-architect/architecture-contract.yaml) |

## 4. Non-negotiable rules

- **Safety first.** Never bypass `docs/AI-HARDWARE-ACTION-BOUNDARY.md`. An acknowledgement does not prove physical actuation. Do not claim hardware safety is guaranteed.
- **Do not touch live devices.** Tests, previews, and checks must not use production credentials, live MQTT brokers, real relays/locks/HVAC, or production endpoints.
- **Preserve contracts.** Keep MQTT, WebSocket, BLE, ESP32 payloads, persisted schemas, Cloudflare API contracts, and firmware compatibility unchanged unless the task explicitly changes them.
- **Respect the UI.** Keep Persian RTL, keyboard access, focus, touch targets, and reduced-motion support. Do not remove or weaken UI motion when the user's animation setting enables it.
- **Keep boundaries.** Presentation stays in `components/` and `app/`. Device protocols, state, and actions stay in feature/domain services. Use `lib/` only for genuinely shared runtime helpers. Do not import another feature's private files.
- **No secrets.** Never commit credentials, tokens, signing keys, `.env` files, generated build output, or hardware dumps. `.env.example` holds names and safe defaults only.
- **Trust current sources.** Historical plans, audits, and reports are not authoritative unless their status says current. When code and docs disagree, the code wins and the doc must be corrected.
- **Keep diffs scoped.** Do the task and nothing more. Do not refactor unrelated code. Match nearby conventions.
- **Release boundary.** The mobile updater uses **published GitHub Releases**, not tags, drafts, or workflow artifacts. Do not create or move product tags manually. See [`VERSIONING.md`](../VERSIONING.md) and [`docs/native/RELEASE-OPERATIONS.md`](../docs/native/RELEASE-OPERATIONS.md).

## 5. Standard workflow

1. **Sync.** Fetch and align with the latest `main` before editing.
2. **Inspect.** Read the smallest set of files that covers the task. Use the docs in section 1 and the architecture index.
3. **Pick skills.** Read only the 1–3 skills in `agents/skills/` that fit the task (for example UI, accessibility, testing, refactoring, or review).
4. **Plan.** State the change, the files involved, and the checks you will run.
5. **Edit.** Make a focused change that follows the repository boundaries.
6. **Verify.** Run the narrowest checks first, then broaden as needed (section 6).
7. **Report.** Use the format in section 8. Include exact commands, pass/fail results, and skipped checks.
8. **Deliver.** Work on the assigned branch. Commit only when the user asks. Push only the assigned branch. Open a PR to `main` when direct `main` work is unavailable. Review and merge only when authorized.

## 6. Verification

Install from the committed Bun lockfile first:

```sh
bun ci
```

Then run the narrowest relevant checks:

| Command | Scope |
| --- | --- |
| `bun run typecheck` | TypeScript, no emit |
| `bun run lint` | Biome lint over `app`, `components`, `features`, `lib` |
| `bun run lint:ox` | Oxlint rules, including architecture and anti-slop rules |
| `bun run format:check` | Repository formatting contract |
| `bun run test` | Node regression tests in `tests/*.test.mjs` |
| `bun run docs:check` | Canonical doc links and release contracts |
| `bun run build` | Production build, including WASM and export steps |

Focused commands:

```sh
# Run one regression test file
node --import ./tests/ts-loader.mjs --test tests/<name>.test.mjs

# Check documentation links and release contracts
bun run docs:check
```

Notes:

- Use `bun ci` for installs; do not run `npm install` or mix package managers.
- `bun run build` is for release or deployment-impacting changes.
- `bun run verify:ci` runs the broad CI suite, including dependency and cycle checks. Read `package.json` first because aggregate scope can change.
- Never report a skipped, unavailable, or aborted check as a pass.
- For visible UI changes, also check RTL, keyboard, responsive layout, and reduced motion. Say clearly what you did not view or could not test.

## 7. Documentation map

| Document | Use it for |
| --- | --- |
| [`AGENTS.md`](../AGENTS.md) | Canonical agent policy |
| [`docs/AGENT-INSTRUCTIONS.md`](../docs/AGENT-INSTRUCTIONS.md) | Which agent-facing file is canonical and how adapters relate |
| [`docs/SI-AGENT-CODER-TOOLS.md`](../docs/SI-AGENT-CODER-TOOLS.md) | Tool selection and shell rules |
| [`docs/AGENT-BASH-ENVIRONMENT.md`](../docs/AGENT-BASH-ENVIRONMENT.md) | Shell safety rules |
| [`docs/agents/domain.md`](../docs/agents/domain.md) | Domain boundaries by area |
| [`docs/agents/issue-tracker.md`](../docs/agents/issue-tracker.md) | Issue workflow |
| [`docs/agents/triage-labels.md`](../docs/agents/triage-labels.md) | Issue classification |
| [`docs/TESTING.md`](../docs/TESTING.md) | Verification detail and safety |
| [`docs/architecture/OVERVIEW.md`](../docs/architecture/OVERVIEW.md) | Concise current architecture |
| [`docs/BLE-TRANSPORT.md`](../docs/BLE-TRANSPORT.md) | BLE protocol and permissions |
| [`docs/OFFLINE-FIRST-AUTH.md`](../docs/OFFLINE-FIRST-AUTH.md) | Offline auth and migration boundary |
| [`docs/VOICE-AI-GUIDE.md`](../docs/VOICE-AI-GUIDE.md) | Persian offline voice behavior and troubleshooting |
| [`DESIGN.md`](../DESIGN.md) | UI, motion, RTL, and signing policy |
| [`CONTRIBUTING.md`](../CONTRIBUTING.md) | Contribution and PR workflow |
| [`SECURITY.md`](../SECURITY.md) | Vulnerability reporting and credential handling |
| [`docs/BETTER-DESIGN-WORKFLOW.md`](../docs/BETTER-DESIGN-WORKFLOW.md) | UI/UX change workflow |
| [`docs/BETTER-DESIGN-AUDIT.md`](../docs/BETTER-DESIGN-AUDIT.md) | UI/UX audit workflow |

## 8. Report format

When you finish, report only what you observed:

- What you changed and where.
- Commands you ran, with exact pass/fail results.
- What failed and why, or what you could not check.
- Anything the user should review or test manually (especially UI and hardware behavior).

Do not open with "Fixed" or "Done". Say what you changed and what you verified. Do not claim behavior you did not observe.

## 9. Stop and ask

Ask the user before you continue if:

- The request needs a Git action that was not authorized (push, merge, release, tag).
- A change affects live hardware, device protocols, signing, or release channels and the intent is unclear.
- Inputs conflict, or required context is missing and cannot be found in the repository.
- You need a credential or environment value that is not present. Never guess it or place it in a file.

## 10. Common mistakes to avoid

- **Reading `ARCHITECTURE.md` in full.** Use `docs/architecture/INDEX.md` and open only the relevant section.
- **Putting protocol or hardware logic in UI components.** Move it to the owning feature/domain service.
- **Using live endpoints in tests.** Use simulations, mocks, and read-only inspection instead.
- **Treating old plans or audits as current.** Check their status, and trust source code when docs disagree.
- **Claiming success without evidence.** If a check was skipped, say so. If you did not view a UI change, say you did not view it.
- **Bumping versions or creating tags unasked.** Release state is managed by automation and explicit release tasks.
- **Committing generated or temporary files.** Keep `.next`, `out`, build caches, logs, and local environment files out of commits.

## 11. Definition of done

- The change solves the requested task and stays scoped.
- Module and ownership boundaries are preserved.
- Relevant checks ran; exact results and skipped checks are reported.
- Behavior or contract changes are reflected in the maintained docs.
- No secrets, logs, temporary files, or build output are included.
- The commit or PR contains only the intended files.
- For UI changes, you state what you verified and what remains for manual review.

## 12. Further reading

- [`agents/skills/subagent-driven-development/PROMPT-QUALITY.md`](skills/subagent-driven-development/PROMPT-QUALITY.md) — maintained example for agent-facing prompt templates.
- [`docs/agents/`](../docs/agents/) — focused agent guides.
- [`docs/architecture/OVERVIEW.md`](../docs/architecture/OVERVIEW.md) — concise architecture entry point.
