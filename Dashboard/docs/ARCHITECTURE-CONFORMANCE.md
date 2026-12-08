# Architecture Conformance Review

**Date:** 8 December 2026  
**Repository:** `KavehAhangar051/Home-Control-Dashboard`  
**Reviewed branch:** `main`  
**Reviewed commit:** `a6fa7f31d13c5459e1824cd79743a859db6d1db0`  
**Decision:** [ADR-001](../.ai-architect/decisions/ADR-001-modular-monolith.md)  
**Contract:** [architecture-contract.yaml](../.ai-architect/architecture-contract.yaml), revision 1

## Executive result

**No confirmed architecture violations were established in the inspected source paths.** The current code already contains meaningful feature ownership, a device-synchronization port, transport adapters, and a narrow bridge between IoT services and React/Zustand state.

One low-severity possible drift remains: the broad `useDashboard()` compatibility hook exposes combined dashboard state and actions even though narrower `useDashboardActions()` and `useDashboardStatus()` hooks exist. The narrower hooks and their subscription intent are already implemented and documented. New call sites should prefer the narrow hooks; this review does not justify deleting the compatibility hook.

No application code was changed as part of this review. A broad rewrite would not be justified by the evidence collected.

## Review scope and method

The review compared ADR-001 and contract revision 1 against representative current-main source and architecture documentation.

Inspected:

- `AGENTS.md`, `VERSIONING.md`, `docs/architecture/INDEX.md`, and the relevant sections of `ARCHITECTURE.md`.
- `next.config.ts` — static export selection for GitHub Pages and Capacitor.
- `features/iot/services/ports.ts` — `IDeviceSyncPort` and its operation contracts.
- `features/iot/services/deviceGatewayAdapter.ts` — `LiveDeviceSyncAdapter`, injected transport dependencies, Local WebSocket/MQTT dispatch, and Cloudflare persistence coordination.
- `features/iot/services/storeBridge.ts` — `registerIoTStoreBridge` and `getIoTStoreSnapshot`.
- `features/dashboard/context/DashboardContext.tsx` and `features/iot/hooks/useAchaemenidState.ts` — composition and dashboard state/action/status access.
- `features/iot/services/configBackupService.ts` and `features/settings/components/stability-section/BackupRestoreSection.tsx` — backup/restore orchestration and its UI caller.
- `features/iot/components/workflows/workflowStorage.ts` — browser-local workflow persistence.
- `docs/ANDROID-VOSK-SPEECH-MODELS.md` — Android model ownership and Native integration constraints.

Graphify was used to discover candidate dependencies and linked tests. Its index represented commit `159d11f768e8f6817da6aa5489dfeb1fc22ddb5f`, which predates the reviewed commit. It was therefore used only as a discovery aid; relevant findings were checked against current-main source files.

## Claim ledger

| Classification | Observation | Evidence and consequence |
|---|---|---|
| Confirmed fact | The repository is a feature-oriented static frontend, not an internally distributed service fleet. | `features/`, `app/`, and `next.config.ts` show feature ownership and static export selection. Keep the modular monolith. |
| Confirmed fact | Device synchronization has an explicit caller-facing port. | `ports.ts` defines `IDeviceSyncPort`; `deviceGatewayAdapter.ts` provides the live implementation and injected dependencies. |
| Confirmed fact | IoT transport services have a store bridge rather than requiring direct React hook imports. | `storeBridge.ts` exposes a registered snapshot provider with a no-op fallback for isolated contexts. |
| Confirmed fact | The dashboard has narrower state and action subscriptions. | `DashboardContext.tsx` exposes `useDashboardActions()` and `useDashboardStatus()`; the existing architecture notes record their subscription purpose. |
| Confirmed fact | Backup/restore spans several dashboard-owned data stores and storage formats. | `configBackupService.ts` owns bundle creation, parsing, and restoration; `BackupRestoreSection.tsx` is the UI entry point. |
| Static indication | The combined dashboard context remains a broad compatibility interface. | `useDashboard()` returns the combined context value while narrow hooks are also available. Prefer the narrow hooks for new call sites. |
| Assumption | The existing feature structure and static deployment model remain the intended product shape. | Consistent with ADR-001 and current repository configuration; revisit only if separate deployment or ownership becomes a real requirement. |
| Unverified possibility | Every cross-feature import in the complete repository conforms to the contract. | No current local checkout or deterministic full dependency-policy scan was available for this review. Do not treat this as verified. |

## Findings

### F-001 — No confirmed violation in the inspected device-sync seam

**Classification:** Acceptable conformance  
**Severity:** Info  
**Confidence:** High for the inspected files

`IDeviceSyncPort` is the small interface presented to synchronization callers. `LiveDeviceSyncAdapter` contains the concrete transport and persistence orchestration. Its injected dependencies make the integration paths substitutable without leaking MQTT or Local WebSocket choices into callers. `storeBridge.ts` keeps service code away from direct React/Zustand hook imports.

This is the selective use of Hexagonal Architecture described by ADR-001. No additional generic transport framework or parallel device-sync abstraction is justified.

### F-002 — Dashboard backup/restore is broad but remains a cohesive deep module

**Classification:** Acceptable deviation  
**Severity:** Info  
**Confidence:** Moderate to high for the inspected files

`configBackupService.ts` coordinates a single user-visible use case: exporting and restoring a complete dashboard backup. It owns versioned payload parsing, validation, snapshot construction, and restoration across ESP configuration, personal preferences, workflow state, and workspace layouts. Its public operations are substantially narrower than its internal implementation, and the settings UI delegates the work to it.

The module's wide set of internal dependencies is therefore not, by itself, evidence of a shallow module or a contract violation. Do not split it merely to reduce file size. Revisit only if a workspace format changes independently often enough that its validation and restore rules become difficult to change locally.

### F-003 — Prefer narrow dashboard context subscriptions for new call sites

**Classification:** Possible drift  
**Severity:** Low  
**Confidence:** Moderate

`DashboardContext.tsx` preserves a combined `useDashboard()` compatibility interface while also exposing `useDashboardActions()` and `useDashboardStatus()`. The latter hooks let consumers subscribe only to the action or readiness surface they need; the existing architecture documentation records that purpose.

The broad hook is not a confirmed violation: it may be needed by existing consumers, and the review did not establish that its removal is safe. For new code, choose the narrowest hook. Only consider removing or splitting the compatibility surface after a current-main caller inventory proves it unused or identifies a concrete subscription problem.

### F-004 — Static-export deployment remains an architectural constraint

**Classification:** Confirmed fact / required practice  
**Severity:** Medium if violated  
**Confidence:** High for the inspected configuration

`next.config.ts` selects `output: "export"` for GitHub Pages and Capacitor builds. Those delivery modes must not rely on request-time Next.js server features or server-only persistence. The official Next.js static export guide documents the supported deployment model and features that require a server: [Next.js Static Exports](https://nextjs.org/docs/app/guides/static-exports).

## Data ownership observations

The inspected code and project documentation retain distinct owners:

- **Live IoT state:** client-side IoT store, updated by device events and local optimistic actions.
- **Shared durable configuration:** Cloudflare Worker persistence boundary; a positive Worker acknowledgement proves persistence, not physical actuation.
- **Personal browser preferences:** `usePreferencesStore` and browser-local storage; these are not shared Worker state by default.
- **Workflow/workspace presentation data:** dedicated local-storage modules such as `workflowStorage.ts`, Canvas, Trellis, and Spatial storage.
- **Android Vosk models:** app-private Native storage through Capacitor; archives are user-imported and are not part of the static web bundle.

A successful command dispatch, a persistence acknowledgement, and an observed physical device state must continue to be treated as separate outcomes.

## Prioritized next actions

1. **Keep the accepted architecture and contract as the source of truth.** No confirmed issue requires a new ADR or architectural rewrite.
2. **Use narrow context hooks in new code.** Preserve `useDashboard()` for compatibility until current usage is known.
3. **Keep the backup/restore module cohesive.** Split only when a concrete change demonstrates that workspace-specific rules cannot remain local inside its existing implementation.
4. **Consider an automated cross-feature import rule only after a deterministic dependency map is available.** Do not add a new dependency or a generic enforcement framework solely to create a green architecture badge.
5. **Review external systems separately.** Firmware, Cloudflare Worker behavior, and Native runtime code were outside this Dashboard-only review.

## Limitations

- This was a bounded source and architecture-document review through GitHub, not a local working-tree session.
- The full repository-wide dependency graph was not deterministically checked. Dynamic imports, generated sources, reflection, and omitted files may change effective dependencies.
- The Graphify index was stale relative to the reviewed commit and was used only to discover candidate files. The cited source paths were read directly from current `main`.
- No lint, typecheck, regression suite, production build, Android build, live MQTT/Worker session, browser session, or physical-device test was run.
- Firmware, Cloudflare Worker source, and Android implementation code were not audited here.

Accordingly, this report is **not a certification** of the whole system. It records the current evidence and the limits of the review.

## References

- [ADR-001](../.ai-architect/decisions/ADR-001-modular-monolith.md)
- [Architecture contract](../.ai-architect/architecture-contract.yaml)
- [Project context](../.ai-architect/project-context.md)
- [Implementation plan](../.ai-architect/implementation-plan.md)
- [Next.js Static Exports](https://nextjs.org/docs/app/guides/static-exports)
- [AWS Prescriptive Guidance: ADR process](https://docs.aws.amazon.com/prescriptive-guidance/latest/architectural-decision-records/adr-process.html)
