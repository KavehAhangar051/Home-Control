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

- Each feature exposes its stable, synchronous cross-feature API through `features/<feature>/index.ts`. Consumers must not import private implementation paths from another feature.
- Demand-loaded modules use one-module facades under `features/<feature>/public/<Module>.tsx` (or `.ts` for non-UI modules). Each facade re-exports exactly one implementation module, giving callers an explicit public path without merging unrelated lazy chunks into a feature-wide barrel.
- Keep `next/dynamic` and `React.lazy` imports as explicit string literals at module scope; do not replace them with computed paths or a shared lazy barrel. The public facade is the contract; its implementation target remains private to the owning feature.
- Add a public facade only when a real cross-feature consumer needs it. Do not turn the `public/` directory into a second catch-all barrel.
- These entry points are intentional public contracts, so Knip excludes their export/type surface from unused-export reporting. Internal implementation files remain subject to the normal Knip audit.
- The Oxlint cross-feature boundary rule remains enabled with no legacy location exceptions.
