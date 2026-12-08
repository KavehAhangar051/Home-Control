# Legacy contract reconciliation

**Workstream:** 5 of 5  
**Status:** Process defined, decisions pending  
**Debt source:** `docs/TECH-DEBT.md`, row "Ten existing domain/protocol regression assertions remain out of sync"  
**Catalogue source:** `docs/TESTING.md`

## Problem statement

The 4 December 2026 CI run reported 139 tests across 34 suites, with 129 passing and the same 10 legacy assertions failing. That row is marked P0 and High risk, and it is the single most corrosive item in the ledger: with a known-failing baseline, no later run can distinguish a new regression from accepted noise.

The failures are concentrated in four suites:

- `tests/domain-contracts.test.mjs`
- `tests/legacy-seams.test.mjs`
- `tests/safety-net.test.mjs`
- `tests/swr-sync.test.mjs`

## Governing principle

Current firmware and Worker behavior is the reference. The question for each assertion is not "how do we make this green" but "which side is wrong".

Three rules apply without exception:

1. **Never weaken an implementation to satisfy a test.** If the implementation is correct, the test is updated.
2. **Never delete a failing assertion to reach a green run.** Deletion is a decision that must be justified and recorded here.
3. **Never change firmware or Worker protocol behavior inside this workstream.** Protocol changes are a separate, owner-approved decision.

## Decision taxonomy

Every one of the 10 assertions receives exactly one of these four decisions.

| Decision | Meaning | Required action |
|---|---|---|
| `contract-valid` | The test is right, the implementation drifted | Fix the implementation, keep the assertion unchanged |
| `contract-obsolete` | Behavior changed deliberately, the test was not updated | Update the assertion, cite the change that justified it |
| `contract-deprecated` | The behavior no longer exists | Remove the assertion, record what replaced its coverage |
| `contract-unclear` | Intended behavior is genuinely undecided | Escalate to the owner; no code change until decided |

`contract-unclear` is a holding state, not an outcome. No assertion may remain in it at the end of the workstream.

## Reconciliation procedure

For each failing assertion, in order:

1. Run the single suite in isolation and capture the exact failure output.
2. Identify the production module the assertion covers.
3. Determine, from the protocol and architecture documentation, what the behavior is supposed to be.
4. Determine, from the source, what the behavior actually is.
5. Decide which side is wrong, using the taxonomy above.
6. Record the row in the register below.
7. Apply the action in a commit that touches only that concern.

One assertion per commit. A commit that reconciles several assertions at once makes bisecting a later regression impossible.

## Decision register

Fill one row per failing assertion. Leaving a cell empty is not acceptable at review time.

| # | Suite | Assertion | Observed behavior | Documented expected behavior | Decision | Action taken | Commit |
|---|---|---|---|---|---|---|---|
| 1 | | | | | | | |
| 2 | | | | | | | |
| 3 | | | | | | | |
| 4 | | | | | | | |
| 5 | | | | | | | |
| 6 | | | | | | | |
| 7 | | | | | | | |
| 8 | | | | | | | |
| 9 | | | | | | | |
| 10 | | | | | | | |

## Areas under reconciliation

The catalogued drift spans five behavioral areas. Record which area each assertion belongs to, since several assertions may share a single root cause.

| Area | What must be preserved |
|---|---|
| Configuration defaults and schema | The single canonical defaults module remains the only source; do not reintroduce duplicated schema versions |
| MQTT settings, publishing and queueing | Settings priority of store config over local storage over defaults; bounded pending updates; frame coalescing |
| Local WebSocket discovery | Candidate ordering, handshake sequence, jittered reconnect, and cleanup that does not schedule a further reconnect |
| Store hydration | Live device state is never overwritten by a stale cloud snapshot |
| SWR synchronization | Sync outcome names stay exactly as the coordinator defines them |

## Transport isolation invariant

One invariant is covered by multiple assertions and must survive reconciliation unchanged:

> While the Local WebSocket transport is connected, an MQTT offline status must not mark the device unreachable, and stale MQTT pin updates must not be applied.

If an assertion appears to contradict this invariant, the assertion is wrong. The invariant is not negotiable within this workstream.

## Dispatch semantics invariant

Equally binding, and already documented in `docs/TESTING.md` and `features/iot/services/ports.ts`:

> A true result from a normal `IDeviceSyncPort` call means local transport acceptance only. It is not an MQTT PUBACK and it is not proof of physical actuation. With `preventMqtt`, true means the applicable Worker write was acknowledged.

Any assertion that treats transport acceptance as delivery confirmation is `contract-obsolete` by definition.

## Prohibited shortcuts

- Skipping, commenting out or conditionally disabling an assertion to reach a green run.
- Loosening an assertion to a weaker form that would also pass if the behavior were broken.
- Adding a tolerance window to hide a deterministic mismatch.
- Introducing tests for UI toast appearance or other presentational details, which remain explicitly out of scope.
- Adding new domain or protocol tests without the existing owner approval.

## Exit criteria

1. All 10 rows in the register are complete, with a decision and a commit reference.
2. No assertion remains in `contract-unclear`.
3. The full suite runs with zero unexplained failures, or every remaining failure has a register row explaining why it is expected and when it will be resolved.
4. `docs/TECH-DEBT.md` updates the P0 row with the outcome and the evidence, not with an intention.
5. `docs/TESTING.md` is updated so its catalogue matches the reconciled state.
6. Any behavior clarified during reconciliation is recorded in the relevant `ARCHITECTURE.md` section.

## Why this runs first

Workstreams 1 through 4 all add or change behavior covered by these suites. Reconciling the baseline first means every failure after this point is a real signal. Reconciling it last means four cycles of ambiguous results.
