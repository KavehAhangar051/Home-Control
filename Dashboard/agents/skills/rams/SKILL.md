---
name: rams
description: Run accessibility and visual design review on components. Use when reviewing UI code for WCAG 2.2 compliance, responsive behavior, and visual design issues.
---

# Rams Design Review

Review the requested component or explicitly scoped feature. Read its implementation, owning styles, design-system guidance, and relevant interaction primitives before reporting. Follow the project AGENTS.md and DESIGN.md before generic recommendations.

## Mode

When the user names files or a feature, review that exact scope. Do not ask them to repeat an already specified scope.

## 1. Accessibility Review (WCAG 2.2)

### Critical — must fix

| Check | WCAG | What to look for |
|---|---|---|
| Missing accessible name | 4.1.2 | Icon-only controls without an accessible name; unlabeled inputs |
| Non-semantic interaction | 2.1.1 | Clickable div/span, pointer-only actions, controls without keyboard support |
| Keyboard trap / escape failure | 2.1.2 | Dialogs that cannot be exited, focus escaping modal surfaces |
| Focus not visible | 2.4.7 | Removed outline without a visible, sufficiently distinct replacement |
| Error not identified | 3.3.1 | Invalid fields or form errors conveyed only by color |
| Contrast failure | 1.4.3 / 1.4.11 | Text below 4.5:1 (normal) / 3:1 (large); essential control boundaries and states below 3:1 |

### Serious — should fix

| Check | WCAG | What to look for |
|---|---|---|
| Focus obscured | 2.4.11 | Focused controls fully hidden by sticky headers, drawers, or overlays |
| Target size | 2.5.8 | Pointer targets below 24×24 CSS px without an allowed exception or adequate spacing |
| Dragging alternative | 2.5.7 | Drag-only interactions without a single-pointer alternative |
| Redundant entry | 3.3.7 | Asking users to re-enter information already supplied in the same process |
| Labels and instructions | 3.3.2 | Missing units, format hints, constraints, or persistent labels |
| Status announcements | 4.1.3 | Dynamic success, error, and progress changes not exposed to assistive technology |

### Project-level target-size baseline

WCAG 2.2 AA sets a 24×24 CSS-pixel minimum with defined exceptions. This project intentionally targets 44×44 CSS px for primary touch controls, icon buttons, and frequently used actions. Do not reduce the project baseline merely because the WCAG minimum is smaller.

### Responsive and motion checks

- Reflow at 320 CSS px without two-dimensional scrolling for ordinary form content; verify 200% zoom.
- Check keyboard navigation, logical focus order, visible focus, and no focus loss after dialogs close.
- Use native radio groups for mutually exclusive choices; ensure arrow-key navigation works.
- Associate field errors using aria-invalid and aria-describedby; focus the first invalid field when advancing.
- Provide text or icons in addition to color for selected, disabled, warning, and error states.
- Respect prefers-reduced-motion and the application’s own animation setting. Never make motion, sound, or haptics necessary to understand an action.
- Ensure modals label themselves, contain focus, make background content inert, prevent background scrolling, and restore focus after exit.

## 2. Visual Design Review

### Layout & spacing
- Content-driven breakpoints, consistent spacing, logical RTL properties, no clipped controls, no horizontal overflow.
- Narrow-screen stacking, readable option cards, stable form action placement, safe-area padding.
- Avoid fixed heights for content that can wrap; use min-width: 0 and content-aware sizing.

### Typography
- Consistent font family, weight, scale, and line height.
- Persian/RTL punctuation, numerals, mixed LTR technical values, and monospace pin/unit alignment.
- Labels remain visually distinct from helper copy; avoid low-contrast or excessively small primary text.

### Color & surfaces
- Use project semantic tokens and preserve both dark/light contrast.
- Check text, borders, focus rings, disabled states, warning surfaces, and selected states independently.
- Avoid adding shadows, gradients, or decorative surfaces that conflict with the existing design system.

### Components
- Verify idle, hover, focus-visible, pressed, selected, disabled, pending, invalid, and success states.
- Check tooltip keyboard behavior, modal dismissal, radio semantics, and touch target sizes.
- Prefer transforms/opacity for animated visual feedback; avoid layout-property animation on frequent updates.

## Output Format

For each finding include severity, exact file/line, user impact, WCAG criterion where applicable, and a concrete fix. Separate source-level potential risks from measured failures. Do not invent contrast ratios, performance measurements, or device test results.

## Guidelines

1. Read the scoped files and relevant design docs before assessing.
2. Review one interaction path at a time: keyboard, pointer, touch, screen reader, narrow viewport, reduced motion.
3. Preserve the existing visual language and application behavior.
4. Fix critical accessibility issues before visual polish.
5. Re-check the changed implementation after fixes; do not report an issue as resolved without verifying the source.


## Add Segment project-specific checks

Use the complete Add Segment flow as the review target. In addition to WCAG 2.2 AA, enforce the dashboard's preferred 44px touch targets, Persian/RTL and mixed-direction GPIO text, 320px reflow, 200% zoom, dark/light token contrast, and both motion preferences. Check actual native radio-group semantics, field-associated validation, disabled-pin explanations, modal inertness/scroll lock/focus restoration, and that removed preview UI is not reintroduced as redundant instructional copy. Do not review unrelated automation or runtime control surfaces.
