# Better Design workflow

## Purpose and authority

Better Design is the project's design-decision and review companion. It supplies relevant UI/UX principles and a structured review rubric; it is not a runtime dependency, a replacement for this repository's design system, or an automatic code editor.

The authority order is:

1. User requirements and the repository's `AGENTS.md`.
2. Product behavior, hardware/protocol contracts, and the existing `DESIGN.md` / architecture decisions.
3. Relevant Better Design principles and review rules.
4. Local implementation skills and engineering judgment.

A generic recommendation must never override an explicit product requirement or a documented hardware boundary.

## Workflow

### Before changing a screen

1. Resolve the scope to one complete screen or user journey. For large requests, start with the flow named by the request rather than claiming to have reviewed the whole app.
2. Read the owning component, its parent/container, related state owner, and the matching section in `DESIGN.md` and `ARCHITECTURE.md`.
3. Ask Better Design only for the relevant evidence:
   - `get_ui_principle` for visual hierarchy, layout, typography, color, depth, accessibility or motion.
   - `get_ux_principle` for forms, navigation, onboarding, multi-step flows, errors or interaction behavior.
   - `get_review_rules` for the affected review categories. Use app-wide scope only when the request is genuinely app-wide.
4. Write a compact design contract before editing: user task, primary action, required states, responsive behavior, and invariants that must not change.
5. Use local `better-interface`, `better-accessibility`, `better-layout`, `better-writing`, `better-typography`, `better-colors`, `better-ui`, and `better-motion` skills as relevant. Read each selected skill's own instructions.

### During implementation

- Use existing semantic tokens, shared controls, icon families, typography, RTL conventions, and motion primitives.
- Prefer clear hierarchy and purposeful density over decorative whitespace, nested cards, unnecessary gradients, or repeated labels.
- Every interactive state must remain understandable without relying on color or animation alone.
- Keep keyboard operation, visible focus, accessible names, field labels, inline error association, and touch targets intact.
- Preserve entered drafts when navigating multi-step flows. Show progress and make the current step available to assistive technology.
- Keep loading, empty, disabled, error, success, and selected states intentional.
- Do not add a dependency or invent a new component abstraction for a one-off visual change.

### After implementation

1. Review the changed code with Better Design's relevant review rules and the local domain skills.
2. Check the actual supported states and responsive constraints in source.
3. When a permitted rendered preview or real-device capture is available, inspect the shipped sizes and both themes. This repository prohibits Playwright; do not introduce it as a substitute.
4. Report separately:
   - confirmed code findings and fixes;
   - rendered states actually inspected;
   - checks that were unavailable or not performed.
5. Update `DESIGN.md` and the relevant architecture documentation when behavior, layout contracts, or reusable patterns change.

## Current baseline audit

See [docs/BETTER-DESIGN-AUDIT.md](BETTER-DESIGN-AUDIT.md) for the source-reviewed baseline, extracted token inventory, scoped findings, verification gaps and implementation order. Treat component-only comprehension warnings as hypotheses until the complete parent-composed screen is checked.

## Current product surfaces

### Add Component wizard

- Keep the three-step sequence focused: component type, hardware connection/configuration, then name and display group.
- Keep the stepper interactive only for unlocked steps and expose the current step semantically.
- Preserve draft state when moving backward or forward. Hardware validation remains mandatory at final submission, but incomplete GPIO or output-category fields must not trap the user before the naming step.
- Keep the hardware step demand-loaded and retain the existing `AutoHeight`, reduced-motion, RTL and focus behavior.
- Test the actual drawer/content width, not only viewport breakpoints. No critical action may be clipped by scrolling, zoom or the on-screen keyboard.

### Custom Buttons

- Keep the editor inline and centered on one primary editing surface.
- Present actions as a readable sequence with clear separation; avoid stacking bordered cards inside bordered cards.
- Keep GPIO actions and HTTP/HTTPS requests understandable as separate operation types. HTTP actions must remain available when no controllable output exists.
- Keep condition logic, analog modes, target selection, validation and saved macro behavior unchanged. Represent the editor actions as an ordered list; offer explicit keyboard/touch move-up/down controls and preserve each action object while reordering. Do not imply serial hardware execution when the engine batches dispatches.

### Conditions and inputs

- Keep each registered input identifiable by its name, type/model and GPIO. Search and filters must compose predictably and offer a clear recovery path when no results match.
- Keep digital active/inactive actions and analog range rules visually distinct without hiding editable values or important validation.
- Make AND/OR logic explicit, preserve action order and keep disabled rules readable and editable.
- Keep live readings and diagnostics legible, but do not let secondary ADC metadata compete with the current interpreted value.

### LM35 and analog gauges

- Use only the official gauge primitives from `@/components/gauge`; do not hand-draw gauge SVG paths.
- Keep gauge title, unit, precision, sweep, ticks and display range configurable where the existing domain model supports them.
- Keep presentation configuration separate from calibration, ADC conversion, firmware behavior and device payloads.

## Acceptance checklist

- [ ] The primary task and next action are obvious without repeated labels or helper text.
- [ ] No horizontal overflow or clipped critical controls at a 320 CSS-pixel viewport.
- [ ] Layout remains usable at desktop, tablet, mobile and 200% zoom.
- [ ] Persian RTL reading order and logical alignment remain correct.
- [ ] Light and dark themes retain readable semantic contrast.
- [ ] Keyboard users can reach and operate every control; focus is visible and never trapped unexpectedly.
- [ ] Form controls have persistent labels; errors identify the affected field and a recovery action.
- [ ] Touch targets meet the project's 44px convention where applicable.
- [ ] Color and motion are not the sole carriers of state.
- [ ] Reduced-motion preferences and the dashboard animation setting are both respected.
- [ ] Loading, empty, disabled, error, selected and success states are accounted for.
- [ ] Hardware validation, ESP32 behavior, MQTT/WebSocket payloads, Cloudflare persistence and stored records remain unchanged unless explicitly requested.

## Review verdicts

Use evidence-based findings with severity, affected file/component, observed behavior, and a concrete correction. Do not report a taste preference as a defect.

A source-only review may approve the inspected code against source-level rules, but it must not claim visual approval. If a rendered preview, a viewport, a theme, or an interaction could not be inspected, mark it **Not verified**. Never imply that an entire application was reviewed when the scope covered only one flow.
