# Anti-Slop Oxlint Plugin

## Active installation

- Generic plugin: `tools/oxlint/anti-slop/index.ts`
- Repository-owned skill bundle: `agents/skills/anti-slop/assets/anti-slop/`
- Installed source: `tools/oxlint/anti-slop/`
- The skill bundle and installed generic plugin source were byte-identical at the 2 December 2026 audit.
- Compatibility pair: `oxlint@1.95.0` and `@oxlint/plugins@1.95.0`, pinned exactly in `package.json` and `bun.lock`.
- `.oxlintrc.json` registers all 18 generic Anti-Slop rules at `error`, plus `oxc/no-accumulating-spread`.
- `anti-slop/no-runtime-typeof` keeps `error` severity and enables the rule's `allowInTypeGuards` option. Runtime checks are permitted only inside explicit type-predicate functions that establish a validated contract; unguarded `typeof` narrowing remains an error. Agent directories, generated output, dependencies, and the vendored plugin are ignored.
- The Effect source directory is retained but not registered. The root package manifest does not declare `effect` as a direct dependency, so the optional Effect rules remain disabled as required by the skill.

## Upstream provenance and merge baseline

The previous record claimed compatibility with Oxlint 1.94.0 and stated that there were no intentional deviations. The dependency pair is now 1.95.0, and the previous record did not identify an immutable upstream source revision or preserve a pristine upstream snapshot. The original upstream baseline is therefore **unknown and not recoverable from the current repository history**; do not use the local skill bundle as if it were a pristine upstream base.

The current upstream reference reviewed for this audit is [`dmmulroy/anti-slop@63dbb09f73438e550a6991dc6d778f979ffbf183`](https://github.com/dmmulroy/anti-slop/commit/63dbb09f73438e550a6991dc6d778f979ffbf183), dated 20 November 2026. Its README explicitly recommends `cloudflare/oxlint-config` for new adoption because it incorporates most Anti-Slop rules and is more actively maintained. This repository retains its existing Anti-Slop fork because it is explicitly requested and contains project-specific adaptations; no migration or wholesale upstream replacement was performed.

Because no common base can be verified, the update followed the skill's conservative no-base policy: preserve local code, inspect representative upstream differences, and do not overwrite code whose local intent cannot be established. The current upstream snapshot is a comparison reference, not a claim that the installed files are byte-for-byte upstream.

## Reviewed local adaptations

- `shared/dictionary-types.ts` includes project-specific recognition of effectively empty optional-`never` members and related dictionary/type-alias handling.
- `rules/no-reduce-accumulator-copy.ts` includes immutable local accumulator-alias tracking and checks for modern array-copy methods in addition to the basic copy patterns.
- `vendor/eslint-stylistic/` adapts the upstream spacing engine to Oxlint's public ESTree/source-code APIs and the repository's TypeScript safety settings. Its exact source commit, MIT license, and adaptations are recorded in the nested `vendor/eslint-stylistic/UPSTREAM.md`.
- The remaining differences are retained as project-owned code pending a recoverable baseline and focused review. No claim of complete upstream parity is made.

## Verification baseline — 2 December 2026

The latest pre-remediation compatibility run was [run 46908726020](https://github.com/KavehAhangar051/Home-Control-Dashboard/actions/runs/46908726020), on commit `156474f8bf65fc4fcc30c2ca8340c915aa587711`.

- Biome lint and TypeScript typecheck completed successfully. The latest changed-file Biome formatting verification failed on that commit; this is separate from the Anti-Slop diagnostic count.
- Oxlint examined 537 files and reported **2,939 errors and 4 warnings across 191 files**. The workflow currently marks the Oxlint step `continue-on-error`, so its green conclusion does not mean Anti-Slop passed.
- Diagnostic breakdown: 2,491 readable-spacing findings; 156 runtime-`typeof` findings; 128 missing assertion-safety justifications; 61 known-value-widening findings; 38 conditional-empty-object-spread findings; 24 unknown-parameter findings; 25 symbol-name findings; 8 unsafe-dictionary findings; 3 array filter/map findings; 2 unknown-return findings; 2 chained-assertion findings; and 1 native accumulating-spread finding.
- The generic plugin now has 18 RuleTester suites, ported from `dmmulroy/anti-slop@63dbb09f73438e550a6991dc6d778f979ffbf183` into `tools/oxlint/anti-slop/rules/*.test.ts`. They cover every registered generic rule; optional Effect tests remain excluded because the Effect plugin is not registered. The test entry point is `tools/oxlint/anti-slop/tests/run.ts` and the root command is `bun run test:anti-slop`.
- Oxlint's `RuleTester` requires Node.js with raw-transfer support; Bun 1.4.4 fails at runtime. CI therefore installs Node.js 24 and invokes the test command through the repository `r` wrapper. The RuleTester suite passed in [compatibility run 46919360649](https://github.com/KavehAhangar051/Home-Control-Dashboard/actions/runs/46919360649), commit `9a2ab0beb58224af7902923398589d310f1a0941`.

Do not lower rule severity, suppress the baseline, or claim completion until the application findings have been reviewed and resolved. Run the repository's Bun commands through the `r` wrapper as required by `AGENTS.md`; after any readability autofix, run Biome formatting and repeat Oxlint to verify stability.


## Current verification snapshot — 2 December 2026

The latest compatibility run with the RuleTester suite is [run 46919360649](https://github.com/KavehAhangar051/Home-Control-Dashboard/actions/runs/46919360649), on commit `9a2ab0beb58224af7902923398589d310f1a0941`.

- Biome lint passed.
- All 18 generic RuleTester suites passed under Node.js 24.
- Oxlint examined 538 files and reported **208 errors and 7 warnings**. Its CI step remains diagnostic-only with `continue-on-error`; this is not a passing application baseline.
- Error breakdown: 74 runtime-`typeof`; 67 missing assertion-safety justifications; 38 conditional-empty-object-spread; 25 symbol-name findings; 3 array filter/map; and 1 accumulating-spread.
- TypeScript typecheck failed at `features/iot/services/cloudflare/mappers.ts:453` because `isJsonObject` is not defined. This is outside the vendored plugin and was not modified as part of this Anti-Slop pass.
- Formatting verification and the diagnostic domain/protocol test step were skipped by the workflow after the typecheck failure.

The upstream production implementation was not wholesale copied: no pristine common base is recoverable, and local semantic adaptations remain project-owned. The added RuleTester coverage validates the current local implementations against upstream generic behavior; any test that codifies a deliberate local deviation must be adjusted only with a focused explanation and regression case. Do not lower severities, suppress the remaining baseline, or claim application cleanup is complete.
