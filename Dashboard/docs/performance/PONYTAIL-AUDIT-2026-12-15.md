# Ponytail Audit — Whole-Repo Over-Engineering (2026-12-15)

Scope: whole tree at commit `07b4dca` (merge of PR #190) — 1,672 files / 184,746 lines.
Method: knip (default, `--production --exclude exports,types`, `--cycles`, JSON, `ignoreExportsUsedInFile:false`), `sha256` duplicate scan (>1.5 KB), import/export graph, per-symbol reference counts, barrel-export verification (static + dynamic imports), per-file line accounting. Entries below were re-verified against the tree at `07b4dca`.
Convention: tags `delete:` / `stdlib:` / `native:` / `yagni:` / `shrink:`, ranked biggest net cut first. One-shot — findings only, no fixes applied. Correctness, security, and performance are explicitly out of scope here (perf work is tracked in `docs/performance/RUNTIME-EFFICIENCY-ROADMAP.md`); deletion here means over-engineering.

Current knip gate status: `knip:check` exits 1 — 10 unused exports (7 editorial icons, `DEFAULT_USER_PROFILE`, `isDashboardFontLoaded`, `isDashboardFontPending`) + 1 unused file (`features/iot/components/styles/index.ts`). Zero unused deps, zero cycles (`.oxlintrc.json` ignores gauge + anti-slop; `@alias` blind spot adds 10 dead aliases).

---

## Ranked findings, biggest cut first

1. `delete:` Gauge dead code — 3,481 → ~1,520 lines (−1,960).
   Dead whole files: `needle.tsx` 218, `tooltip.tsx` 516, `linear.tsx` 105, `inset.tsx` 118, `control.tsx` 357 (`GaugeControl`, `GaugeControlSurface`, `useGaugeControlElement` — the index re-exports only `GaugeControl` + Props). Live-module fixpoint (simulated, verified against knip + importer scan): 563 declarations removed across the 11 remaining live modules (arcs −212, context −207, dot −77, gauge −91, math −213, scale −65, text −93, ticks −113, transition −157, use-animated-value −190, utils −53); 14 unused import names (9 blocks) caught in the live modules; `index.ts` 125 → 61 lines (−64); `gauge.tsx` −3 (compat wrapper lines). Live surface (3 importers: `SensorHeroGauge`, `custom-gauge`, `SensorAnalyticsWorkspace`): `Gauge`, `GaugeArc`, `GaugeDot`, `GaugeText`, `GaugeTicks`, `GaugeTrack`, `GaugeValue`, `GaugeZones`, `Zone`, `zoneColor`. `THIRD_PARTY_LICENSE.md` stays. [components/gauge]

2. `delete:` Editorial demo stack — ~1,440 lines.
   TS 782 (page 361 + `icons.tsx` 231 + `ui.tsx` 130 + `ScrollReveal.tsx` 60) + 653 CSS lines (`globals.css:1283–1935`, `.editorial` block) + DESIGN.md §4 (DESIGN.md:22–29, 8 lines). Unlinked: no route/sitemap/robots/test references it; the page imports 13 of 23 icons (7 dead exports, ~55 lines: `DropIcon`, `ChartIcon`, `DoorIcon`, `CommandIcon`, `SearchIcon`, `SunIcon`, `SettingsIcon`). Design-language demo — deletion is a product call, not a cleanup; reported with everything else. [app/editorial, components/editorial, app/globals.css, DESIGN.md]

3. `yagni:` Anti-slop vendored plugin duplicated — 2,589 lines byte-identical.
   27 files are byte-identical between the skill assets copy and the wired `tools/oxlint/anti-slop/` (≈2,589 lines); the assets dir totals 4,327 lines / 38 files (1,738 lines are local-only: `effect/` rules, `index.ts`, `shared/dictionary-types.ts`, `vendor/eslint-stylistic/UPSTREAM.md`, `padding-line-between-statements.ts`). The `install.mjs` fresh-install path copies the snapshot, so deleting it breaks the skill — restructure: keep the wired copy as the single source and derive the skill assets from it. [agents/skills/anti-slop/assets/anti-slop, tools/oxlint/anti-slop]

4. `native:` `cn()` hand-rolled Tailwind-class-conflict merger — ~480 lines.
   Token sets, conflict-group tables, `computeConflictGroup`/`getConflictGroup`/`mergeClassString`, the 768/1024 caches → `clsx` + `tailwind-merge` (~10 lines). Adds 2 deps (via Bun, per docs/DEPENDENCY-AUDIT-2026-11-18.md). Keep `focusRing` / `disabled` / `isFullWidthClassName` (not mergers). [lib/utils.ts:96–123, ~260–307, ~768, ~1024]

5. `delete:` perfume.js metrics layer — 363 lines + 1 dep.
   `lib/perfumeMonitor.ts` 331 + perfObserver 28 (import block 9–16, snapshot field 56–57, handle member 97, init 179/387, reset 531–537, probe 548–562) + `features/iot/components/spatial/SpatialWorkspace.tsx` 4 (import + `dashboard_spatial_init` mark). Nothing imports it outside `perfObserver`; no tests. Remove `perfume.js` from package.json (its nested `web-vitals@3.5.2` goes; direct `web-vitals@^4` in package.json:70 stays). Replacement: nothing. Keep web-vitals attribution registration (webVitalsMonitor.ts:215–229), longtask (471–486), LoAF (488–517). [lib/perfumeMonitor.ts, lib/perfObserver.ts, features/iot/components/spatial/SpatialWorkspace.tsx, package.json]

6. `delete:` Manual LCP/CLS/INP observer — 139 lines.
   Manual `observeLayoutShift`/`observeEventTiming` with snapshot fields, attribution interfaces, entry guards and idle logic — the same metrics web-vitals already collects. Cut: snapshot fields (28–37), attribution interface (64–69), types + guards (107–154), init fields (165–169), observer state (316–320), the two observers (389–469), reset hooks (542–545). Replacement: the already-registered web-vitals attribution only. [lib/perfObserver.ts:25–40, 64–69, 107–154, 165–169, 316–320, 389–469, 542–545]

7. `delete:` Feature barrels — 71 unused re-export names (~100 lines across the barrel files).
   Verified counts (static + dynamic imports, star-exports excluded): auth 37 of 51 (all crypto/permission internals + all 22 type-only exports + `ALL_WORKSPACE_ACCESS_VIEWS`, `createDefaultPermissionsForRole`, `isOwnerUser`, `normalizeUsername`, `canControlPinForUser`, `canExecuteMacroForUser`, `createOwnerPermissions`, `normalizeUserPermissions`, `validateUsername`, `LocalAuthVault`, `hashPassword`, `verifyPassword`, `generateSecureToken`, `sha256Hex`, `constantTimeEqualBytes`); dashboard 5 of 10 (`useDashboard`, `useDashboardStatus`, `DashboardActions`, `DashboardContextValue`, `DashboardState`); lighting 3 of 8 (`useLightingEngineSnapshot`, `startFlasher`, `updateFlasherConfig`); iot 14 of 66 (`ExecutionBoundaryKind`, `DailyIconDayAssignments`, `DailyIconKind`, `DecodedJson`, `isBoundedJsonString`, `isJsonBoolean`, `isJsonFiniteNumber`, `isJsonIntegerInRange`, `isJsonLiteralMember`, `isJsonRecord`, `JsonRecord`, `ConversationalStateClause`, `isHumanAddressedSpeech`, `VoskGrammarHintInput`); settings 12 of 12 (whole barrel dead — consumers import `@/features/settings/public/*`). Keep every re-export an outside importer uses; `no-cross-feature-private-imports` then gains nothing. [features/auth/index.ts, features/dashboard/index.ts, features/lighting/index.ts, features/iot/index.ts, features/settings/index.ts]

8. `shrink:` resilience `IntegrationName` — union of 4 members (`"cloudflare" | "archive" | "localWs" | "mqtt"`), only "cloudflare" used (tests pin it at safety-net.test.mjs:17,70,803–812, boundary-contracts.test.mjs:49). Narrow the union, drop the dead bucket branches (~35 lines). [lib/resilience.ts:234]

9. `yagni:` i18n abstraction — `useMessages` + label merging (66 lines: `labels` interface, `mergeEmojiPickerI18n`, the fallback `t()`); zero call sites pass `labels` (3 color-picker imports: GroupPersonalizationSection, SegmentPersonalizationSection, ColorsSection). Inline `colorPickerMessages` directly. [lib/i18n.tsx, components/motion/color-picker.tsx]

10. `yagni:` dynamicRetry wrapper — 37 lines; one caller (IoTWorkspace.tsx:9), 4 calls, zero options. Inline the one retry loop. [lib/dynamicRetry.ts]

11. `yagni:` capabilityProbe thin wrappers — 7 of 9 exports are one-line native narrows re-exported with wrapper types (`isCallable`, `hasInstanceOf`, `readPointerEvent`, `supportsImageBitmapDecoding`, `supportsElementAnimation`, `CallableCandidate`, `RefObjectCandidate`). 8 importers; inline the narrows at call sites. `scheduleIdleWork` is a real fallback — keep. ~60 lines. [lib/capabilityProbe.ts]

12. `yagni:` jsonBoundary duplicates lib/json.ts — 85 lines re-declaring the same JsonValue narrowing (`JsonRecord`/`JsonObject`, `isJsonRecord`/`isJsonObject`, `isJsonFiniteNumber`, `DecodedJson`) alongside lib/json.ts's 52. All 10 exports are used, but ~50 lines are same-name duplicates. Keep feature-specific decoders (`isJsonIntegerInRange`, `isJsonLiteralMember`, `isBoundedJsonString`), redirect shared helpers to `lib/json.ts`. [features/iot/services/jsonBoundary.ts, lib/json.ts]

13. `yagni:` featureFlags — 12-line module with three always-true flags (`configLocalCache`, `audioLocalCache`, `debugLogging`, `developerReset`). No toggle exists; tests pin only `configLocalCacheEnabled`. Inline `true` at the 4 call sites (WorkspaceSection:415/520, buildEspConfig:262, useCloudflareInit:257/291, configBackupService:130, AmbientManager:254, debug.ts:9). ~25 lines incl. test. [lib/featureFlags.ts]

---

## Tail / small cuts

- `delete:` dead `@alias` exports + dead exports — shell.tsx:67–83 (6 aliases ×3 lines: `House01Icon`, `Clock01Icon`, `Settings01Icon`, `Mic01Icon`, `Add01Icon`, `Cancel01Icon` = 18), useAchaemenidDnd.ts:215–216 (`useDashboardDnd`, 6), rulePublishers.ts:711–712 (`buildUpdateAnalogRangeRulesFrame`, 6), fonts.ts:295–299 (`isDashboardFontLoaded`, `isDashboardFontPending` = 7), usePreferencesStore.ts:71 (`DEFAULT_USER_PROFILE` = 8), `features/iot/components/styles/index.ts` unused file (5, knip's only unused file). ~50 lines total. [components/ui/hugeicons-groups/shell.tsx, features/iot/hooks/achaemenidState/useAchaemenidDnd.ts, features/iot/services/mqtt/rulePublishers.ts, lib/fonts.ts, features/iot/hooks/usePreferencesStore.ts, features/iot/components/styles/index.ts]
- `yagni:` duplicate clamp/record checks — sensorThresholds.ts local JsonValue/isFiniteNumber/readNullableNumber/isObject (~10), workflowSubflowHelpers.isObjectRecord (4), 6 in-file `clamp()` helpers (`kit.ts:274`, `resize-handle-element.ts:27`, `worm-dots-element.ts:53`, `color-picker.tsx:64`, `use-slider.ts:14`, plus canvas-geometry family). ~25 lines; one `clamp` + one record check in shared utils.
- `native:` 9 × `Math.random().toString(36)` id sites → `crypto.randomUUID()` (already in use elsewhere). ~9 lines. [auth useAuthStore.ts:177, workflowEngine.ts:62, usePreferencesStore.ts:470, compositeDevices.meta.ts:77, AnalogRangeRuleEditor.tsx:54/:233, MacroHttpActionFields.ts:59, WifiNetworksSection.tsx:127, use-cross-tab-sync.ts:93]
- `native:` `@types/three` is in dependencies (package.json:59) → move to devDependencies. [package.json]

---

## Not cut — explicitly

- `components/gauge/THIRD_PARTY_LICENSE.md` (MIT, © 2026 Thordur) — attribution stays.
- Gauge `.oxlintrc.json`/biome ignore arms and the license/copyright headers — vendored code stays as-is.
- Perfume removal keeps the maintained web-vitals registration and its attribution, longtask and LoAF — the hand-rolled observers are live and stay.
- The editorial route is a live design demo (DESIGN.md §4) — deletion is a product decision, not a cleanup; only the 7 dead icons qualify here.
- emoji-picker (3,015 lines) is not flagged — live, 2 importers (+test, +search helpers); editorial icons are the only dead exports in `components/reui/`.
- `echarts` (1 importer, `use-sensor-line-chart.ts`) and `three` (1 importer) stay — heavy but live; `@types/three` is the only dep-move item.
- motion/dissolve/audio engines, sliders, select-morph, text-shimmer, gpuDisplay, audio, dissolve/audio/shell: live (microinteractions verified).
- `useAchaemenidDnd`, `buildUpdateAnalogRangeRulesFrame` and other dead `@alias` exports are listed for deletion, not renamed — the canonical names stay.

## Net

net: -≈7,400 lines, -1 dep (`perfume.js`; optional +2 if `cn()` is merged via tailwind-merge/clsx; `@types/three` is a dep → devDependencies move, 0 net).

Estimate: gauge 1,960 + editorial 1,440 + anti-slop dedup 2,589 + cn 480 + perfume 363 + manual LCP/CLS/INP 139 + barrels 100 + resilience 35 + i18n 66 + dynamicRetry 37 + capabilityProbe 60 + jsonBoundary 50 + featureFlags 25 + tail ~88. Component estimates may collapse after import-graph re-verification — every line is re-verified against the tree before it is cut.
