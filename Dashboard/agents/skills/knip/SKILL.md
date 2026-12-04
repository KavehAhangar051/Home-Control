---
name: knip
description: Run the repository's pinned Knip audit to identify unused files, dependencies, exports, and dependency cycles without hiding valid entry points.
---

# Knip audit

Use Knip to identify dead code only after confirming that its entry points and project scope match the repository. Knip is an analyzer, not permission to delete every reported path.

## Home-Control Dashboard workflow

1. Read `AGENTS.md`, `VERSIONING.md` when release scope is relevant, and inspect `package.json`, `knip.json`, `.gitignore`, and `.github/workflows/knip-audit.yml`.
2. Do not install Knip, add a second configuration, or change its pinned version. CI pins Knip `6.50.0`; use the repository's `tools/r` wrapper for shell commands.
3. Run the same three reports as CI:

   ```sh
   bun run r -- bunx --bun knip@6.50.0 --cache --treat-config-hints-as-errors --treat-tag-hints-as-errors
   bun run r -- bunx --bun knip@6.50.0 --production --exclude exports,types --cache --treat-config-hints-as-errors --treat-tag-hints-as-errors
   bun run r -- bunx --bun knip@6.50.0 --cycles --reporter cycles --cache --treat-config-hints-as-errors --treat-tag-hints-as-errors
   ```

4. Review configuration hints before findings. Preserve the repository's modeled entry points, including scripts, CI-invoked tools, service worker, and vendored plugin assets. Knip's script parser can discover package scripts and CI workflow commands; still inspect external invocation and dynamic loading before deletion.
5. Treat the default report and `--production` as complementary. Production mode narrows the scan to shipped source; it does not replace the full tooling/test audit.
6. Investigate cycles as architecture findings. Do not suppress them or add broad `ignore` patterns to make reports pass.
7. Before removing a file, dependency, or export, verify it is not a public API, CLI entry, workflow target, generated input, dynamic import, vendored skill/tool, or externally consumed artifact. Do not run `--fix` or `--allow-remove-files` as a substitute for review.
8. After a coherent cleanup batch, rerun all three reports and the repository's required lint, format, and typecheck gates. Report unverified checks explicitly.

## Configuration principles

- Keep `entry` and `project` patterns accurate and minimal; explicit values replace defaults.
- Prefer precise project boundaries and production mode over broad ignore patterns.
- Knip respects `.gitignore`; avoid redundant generated/dependency exclusions.
- Enable the appropriate plugin for framework/config entry points rather than listing arbitrary config files as entries.
- Preserve TypeScript path alias semantics.
- Use exact issue-specific ignore options only when the underlying file is intentionally exceptional.

## References

- [Knip configuration](https://knip.dev/overview/configuration)
- [Configuring project files](https://knip.dev/guides/configuring-project-files)
- [Entry files](https://knip.dev/explanations/entry-files)
- [Production mode](https://knip.dev/features/production-mode)
- [Handling reported issues](https://knip.dev/guides/handling-issues)
