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
