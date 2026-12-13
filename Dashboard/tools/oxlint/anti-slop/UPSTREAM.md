# Anti-Slop Oxlint Plugin

## Active installation

- Generic plugin: `tools/oxlint/anti-slop/index.ts`
- Repository-owned skill bundle: `agents/skills/anti-slop/assets/anti-slop/`
- Installed source: `tools/oxlint/anti-slop/`
- The skill bundle and installed generic plugin source were byte-identical at the 2 December 2026 audit.
- Compatibility pair: `oxlint@1.96.0` and `@oxlint/plugins@1.96.0`, pinned exactly in `package.json` and `bun.lock`.
- `.oxlintrc.json` registers all 18 generic Anti-Slop rules at `error`, plus `oxc/no-accumulating-spread`.
- `anti-slop/no-runtime-typeof` keeps `error` severity and enables the rule's `allowInTypeGuards` option. Runtime checks are permitted only inside explicit type-predicate functions that establish a validated contract; unguarded `typeof` narrowing remains an error. Agent directories, generated output, dependencies, and the vendored plugin are ignored.
- The Effect source directory is retained but not registered. The root package manifest does not declare `effect` as a direct dependency, so the optional Effect rules remain disabled as required by the skill.

## Upstream provenance and merge baseline

The previous record claimed compatibility with Oxlint 1.94.0 and stated that there were no intentional deviations. The dependency pair has since moved from 1.95.0 to 1.96.0 (see the current snapshot below), and the previous record did not identify an immutable upstream source revision or preserve a pristine upstream snapshot. The original upstream baseline is therefore **unknown and not recoverable from the current repository history**; do not use the local skill bundle as if it were a pristine upstream base.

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


## Latest completed CI snapshot — 2 December 2026

The latest completed compatibility run before the current unverified edits is [run 46922050476](https://github.com/KavehAhangar051/Home-Control-Dashboard/actions/runs/46922050476), on ancestor commit `24724f4e54fd7fe7a33f40643a5c4b62cfc85aa0`.

- Biome lint passed.
- All 18 generic RuleTester suites passed under Node.js 24.
- TypeScript typecheck passed.
- Oxlint examined 538 files and reported **81 errors and 7 warnings**. The step remains diagnostic-only with `continue-on-error`; this is not a passing application baseline.
- Error breakdown: 29 runtime-`typeof`; 50 missing assertion-safety justifications; 1 native accumulating-spread; and 1 readable-spacing finding.
- The changed-file formatting check failed on a line wrap in `features/settings/components/ota-section/AndroidDownloadCard.tsx`; that format-only issue is included in the current cleanup commit.
- Existing domain/protocol tests were skipped because the formatting step failed.

The current `main` head contains additional targeted cleanup after this run, including JSON-boundary validation, explicit optional-field assignments, browser capability checks, type-guard helpers, DOM event narrowing, and safety justifications. Those edits must be verified by the next compatibility run before their results are considered complete. The cleanup changes are on `main` through code commit `1019100f8b8a3d4c44e575315471f1a7be70e056`; this documentation update follows that commit. A fresh compatibility run must target current `main` or a descendant before this snapshot is superseded.

The upstream production implementation was not wholesale copied: no pristine common base is recoverable, and local semantic adaptations remain project-owned. The 18 RuleTester suites validate the local generic rule implementations against the pinned upstream test cases; they do not imply application cleanup is complete. Do not lower severities, suppress remaining findings, or claim completion until the latest run has been reviewed.


## Latest completed CI snapshot — 2 December 2026

[Run 46922690489](https://github.com/KavehAhangar051/Home-Control-Dashboard/actions/runs/46922690489) checked ancestor commit `72de43683c6759b1871d9823026dae61544e09ed`.

- Biome lint and all 18 generic RuleTester suites passed.
- Oxlint reported **55 errors and 8 warnings** across 538 files: 50 assertion-safety findings, 3 runtime-`typeof` findings, 1 accumulating-spread finding, and 1 readable-spacing finding.
- Typecheck failed on a missing `createToast` export and a non-boolean return from `isWebShareSupported`. Both have been corrected on the current branch.
- Formatting and existing domain/protocol tests were skipped after typecheck failed.

Since that run, the current branch has also replaced most remaining runtime narrowing with domain validators/type guards, removed or justified assertion sites in the UI/Dissolve layers, fixed the known spacing and accumulating-spread findings, and corrected the two typecheck failures. These edits are on `main` through `1019100f8b8a3d4c44e575315471f1a7be70e056`; no completed compatibility run has verified that exact head yet. Do not infer that the remaining assertion-safety findings are all resolved until Oxlint is rerun and reviewed.

The diagnostic step remains `continue-on-error` by design while cleanup proceeds. Do not lower severities or suppress findings to obtain a green workflow. Completion requires a fresh run on the current head with typecheck, formatting, RuleTester, and the existing domain/protocol tests all completing successfully, plus a reviewed Oxlint report.

## Current snapshot — 13 December 2026

This supersedes every earlier snapshot above. All figures below are from local runs on the branch
that introduced them, executed through the repository's Bun tooling.

- Dependency pair: `oxlint@1.96.0` and `@oxlint/plugins@1.96.0` (exact pins, installed versions
  confirmed identical). `.oxlintrc.json` is unchanged: all 18 generic rules at `error` plus
  `oxc/no-accumulating-spread`, `allowInTypeGuards: true` for `no-runtime-typeof`, no new
  `ignorePatterns`, no lowered severities.
- `bun run lint:ox` over `app components features lib`: **791 files, 0 errors, 0 warnings.**
  That is the gate condition for the CI change below.
- `bun run typecheck` (`tsc --noEmit`): clean.
- `bun run format:check`: passes (changed-file Biome `ci` check over 152 files, no fixes needed).
- `bun run test:anti-slop` (19 RuleTester suites via `tools/oxlint/anti-slop/tests/run.ts`):
  exit 0. The suites run under Node.js, not Bun: Bun 1.4.4 aborts `RuleTester` with
  "`RuleTester` is not supported on 32-bit or big-endian systems, versions of NodeJS prior to
  v22.0.0, ..." because Bun is not a supported runtime for oxlint's raw transfer. Node.js
  v22.22.3 with `--experimental-strip-types` runs them silently to completion; the runner is
  proved live (a deliberately failing probe case exits 1 and prints the mismatch).
- The domain/protocol suite (`node --test tests/*.test.mjs`): 317 passing, 0 failing.
- Equilibrium check: `oxlint --fix` over the same paths reports 0 diagnostics and a following
  `biome format --write` reports "No fixes applied", so a second fix/format pass changes nothing.
- CI: the Oxlint step in `.github/workflows/quality-validation.yml` and
  `.github/workflows/deploy-pages.yml` is now blocking (`continue-on-error` removed) and renamed
  "Enforce Oxlint (Anti-Slop) diagnostics", since the 0/0 condition is met.

### How the remaining findings were resolved

No finding was silenced. The last 82 diagnostics after the readability-autofix pass were resolved
by introducing real contracts and moving narrowing to explicit predicates:

- **Browser/platform capability probes** now live in `lib/capabilityProbe.ts`
  (`isCallable`, `hasInstanceOf`, `readPointerEvent`, `scheduleIdleWork`,
  `supportsImageBitmapDecoding`, `supportsElementAnimation`). Idle-callback scheduling that was
  duplicated in the dissolve layer, the workspace preloader and the canvas culler is one helper,
  and `typeof` no longer appears outside a named predicate.
- **Reasoning about WebAssembly module contracts**: `wireParticles.worker.ts` and
  `sensorStatsWasm.ts` decode the instantiated export map member by member instead of asserting
  it into a module type.
- **JSON/persisted-state boundaries**: the Zustand preferences migration
  (`usePreferencesStore.ts`) reads its stored snapshot field by field through
  `PersistedPreferencesSnapshot`, `readStoredUserProfile`, `readStoredAge`, `readStoredGender`
  and `readStoredAvatar`; the unsafe cast and three `typeof` probes are gone.
- **React child/ref narrowing** in `components/ui/select.tsx`, `components/motion/select-morph-item.tsx`
  and `components/motion/select-morph-parts.tsx` uses `isValidElement`/`isCallable` predicates, and
  the synthetic change event is built by one documented factory.
- **Domain predicates** replaced casts in `dashboard-themes.ts` (`isDashboardThemeId`),
  `hwModuleUtils.ts` (`isHwModuleKind`, used by the module form's select), `analogInput.ts`
  (`isHoldRepeatTrigger` now a predicate, so the non-null assertion is gone) and
  `automationSchedule.ts` (`isPendingTimerTimestamp`, shared by the automation list and form).
- **Named owner contracts** replaced open dictionaries: `RequestHeaders`/`Headers` in the auth and
  Cloudflare clients, `RemoveHwModuleInput`/`RemoveHwModulePlan` in the hardware planner,
  `SetPinAnalogOptions` published through `features/iot/public/pinOperations.ts`,
  `ModuleNamespace` in the workspace preloader, and `UsersManagementWorkspaceProps` for the
  users-management lazy import.
- The emoji search cache stores matched *indices* instead of casting its generic result list, so
  narrowing between keystrokes stays type-safe for any item type.
