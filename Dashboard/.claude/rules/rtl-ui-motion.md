---
paths:
  - "app/**"
  - "components/**"
  - "features/**"
  - "styles/**"
---

# Persian RTL UI, Accessibility, and Motion

When editing UI, routes, components, or styles, follow [`DESIGN.md`](../../DESIGN.md) and [`AGENTS.md`](../../AGENTS.md):

- Preserve **Persian RTL** layout direction, logical CSS properties, and responsive sizing.
- Maintain **keyboard navigation** and accessibility semantics.
- Respect **reduced-motion** preferences, and do not remove or weaken UI motion when the user's animation setting enables it.
- Keep presentation in `components/` and route composition in `app/`; keep device protocols, state, and actions in feature/domain services.
