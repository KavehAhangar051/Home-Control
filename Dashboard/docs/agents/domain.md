# Domain documentation

This repository uses a single-context documentation layout.

## Sources of truth

- `CONTEXT.md`: domain vocabulary, core concepts, invariants, and business rules.
- `docs/adr/`: durable architectural decisions and their rationale.

## Consumer rules

- Read `CONTEXT.md` before domain modeling or changes that affect domain behavior.
- Read relevant ADRs before changing an area governed by an existing decision.
- Keep domain terms consistent with the glossary.
- Update the relevant context or ADR when a meaningful domain concept or architectural decision changes.
- Keep transient implementation details in code and technical documentation, not in the domain glossary.

## Feature public APIs

- Each feature exposes cross-feature dependencies through `features/<feature>/index.ts`; consumers must not import private implementation paths from another feature.
- These entry points are intentional public contracts, so Knip excludes their export/type surface from unused-export reporting. Internal implementation files remain subject to the normal Knip audit.
- The Oxlint cross-feature boundary rule remains enabled. Its exact-location legacy baseline is temporary debt, not permission to add new private imports; remove entries as consumers migrate.
