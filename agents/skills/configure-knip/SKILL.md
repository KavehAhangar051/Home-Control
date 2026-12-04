---
name: configure-knip
description: Set up and optimize Knip configuration to find unused files, dependencies, exports, and dependency cycles in JavaScript or TypeScript projects.
---

# Configure Knip

Configure Knip against the repository's real entry points before treating findings as dead code. Prefer precise project/entry patterns and explicit plugin settings over broad ignores.

## Workflow

1. Inspect the package manager, framework, package scripts, lockfile, and existing Knip configuration.
2. Read the current Knip configuration documentation: https://knip.dev/overview/configuration
3. Run Knip and review configuration hints before changing reported issues.
4. Correct entry points, project patterns, path aliases, and framework plugin settings. Do not hide findings with broad `ignore` patterns.
5. Run the full and production reports. Resolve actual unused files/dependencies/exports only after checking dynamic imports, generated entry points, CLI usage, and public APIs.
6. Run the cycle report separately and investigate architectural cycles rather than suppressing them.
7. Re-run every affected report after changes and verify the final diff.

## Configuration principles

- Prefer the smallest accurate `project` and `entry` patterns.
- Knip respects `.gitignore`; avoid redundant ignores for generated/dependency directories.
- Do not add config files as entries merely to silence reports; enable the relevant Knip plugin when appropriate.
- Resolve aliases using the same path mapping as TypeScript.
- Use `ignoreExportsUsedInFile` only for the specific same-file type cases it is intended to cover.
- Use `--production` to separate shipped-code findings from test/config/tooling findings.
- Treat dynamically imported route/feature modules and externally invoked scripts as potential entry points until their loading path is verified.
- Never run `--fix --allow-remove-files` before manually reviewing every candidate.

## Home-Control Dashboard workflow

This repository already has a maintained `knip.json` and a CI audit. Do not install `@knip/mcp`, add a second Knip configuration, or add Knip as a permanent dependency just to run the audit.

The authoritative CI version is pinned to Knip `6.50.0` in `.github/workflows/knip-audit.yml`. Use the repository wrapper for local shell commands, as required by `AGENTS.md`:

```sh
bun run r -- bunx --bun knip@6.50.0 --cache --treat-config-hints-as-errors --treat-tag-hints-as-errors
bun run r -- bunx --bun knip@6.50.0 --production --exclude exports,types --cache --treat-config-hints-as-errors --treat-tag-hints-as-errors
bun run r -- bunx --bun knip@6.50.0 --cycles --reporter cycles --cache --treat-config-hints-as-errors --treat-tag-hints-as-errors
```

The existing configuration deliberately includes application source, tests, scripts, and tools, and explicitly models the service worker and vendored Oxlint plugin entry points. Preserve these boundaries unless repository evidence proves they are wrong. The CI workflow is the final source of truth for the audit commands; inspect it before changing the version or flags.

For cleanup, group safe changes into a coherent batch, then rerun all three reports. Do not delete skills, scripts, tooling, or public API exports solely because application imports do not reference them.

[Knip documentation](https://knip.dev/)
