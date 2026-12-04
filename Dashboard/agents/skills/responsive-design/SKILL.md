---
name: responsive-design
description: Implement and audit modern responsive layouts using mobile-first CSS Grid/Flexbox, container queries, fluid sizing, logical RTL properties, and accessible reflow. Use for adaptive interfaces and component-level responsiveness.
---

# Responsive Design

Design from the smallest usable container outward. Breakpoints should respond to available content width, not device labels. Preserve the product’s established layout and interaction model; do not introduce new navigation or page patterns when only a component needs adaptation.

## When to use

- Mobile-first or narrow-container form layouts
- Responsive cards, pickers, dialogs, side rails, and action rows
- Container queries and component-level breakpoints
- Fluid typography/spacing and safe-area handling
- Reflow, zoom, and touch-target audits
- Responsive performance and off-screen content loading

## Required review sequence

1. Map constraints: inspect the owning container, parent grid/flex rules, drawer width, RTL direction, sticky regions, and existing breakpoints.
2. Find content breakpoints: identify the width at which labels wrap, cards become cramped, or actions stop fitting. Use container queries where the component’s parent—not the viewport—determines available space.
3. Start narrow: one-column choices, stacked actions, and scroll-safe dialog content by default; add columns only when each option remains readable and touchable.
4. Protect intrinsic sizing: use min-width: 0, minmax(0, 1fr), min-height: 0, flex-wrap, and overflow rules intentionally. Avoid fixed heights for translated or user-generated text.
5. Use logical properties: prefer padding-inline, margin-inline, inset-inline, border-inline, text-align: start, and gap so RTL/LTR behavior stays correct.
6. Respect the viewport: use dvh/svh for mobile viewport changes where appropriate; account for env(safe-area-inset-*); keep modal content internally scrollable and background scroll locked.
7. Verify reflow: test 320 CSS px width, 200% zoom, long Persian labels, long technical identifiers, keyboard focus, and dynamic validation messages.
8. Optimize only off-screen work: lazy-load heavy picker content and defer non-visible icon categories; do not lazy-load primary form controls or the LCP-critical interface.

## Responsive patterns

### Grid choices
- Use one column when the container is narrow; switch to two columns at a content breakpoint (not automatically at sm).
- Prefer grid-template-columns: repeat(2, minmax(0, 1fr)) or Tailwind equivalents to prevent intrinsic overflow.
- Keep option cards equal in visual hierarchy and preserve a visible selected state.

### Forms and actions
- Inputs should fill their available column and remain at least 44px high for primary touch use in this project.
- Stack paired fields and footer actions when labels or buttons would compress.
- Keep validation copy in a reserved, nearby region where practical; never hide errors behind hover.
- Do not use browser-native datalist or select UI when the project provides a themed, accessible control.

### Dialogs and sheets
- Constrain height with min()/max() against dvh; use internal overflow-y: auto and overscroll-contain.
- Include safe-area padding, a visible close control, focus containment, background inertness, and focus restoration.
- Do not allow the keyboard to obscure the active input or action.

### Performance
- Avoid animating width, height, top, or left for frequent updates; prefer transform and opacity.
- Avoid eager loading every off-screen icon or picker dependency on hover/focus.
- Use IntersectionObserver for non-critical off-screen sections only when the scroll root and remount lifecycle are handled.
- Avoid content-visibility where it would interfere with focus, accessibility, or intrinsic layout sizing.

## Verification checklist

- [ ] 320px reflow and 200% zoom
- [ ] No unintended horizontal scroll
- [ ] RTL and mixed LTR technical values remain aligned
- [ ] Long Persian labels and errors wrap without clipping
- [ ] Controls meet 44px project target where appropriate
- [ ] Focus rings are visible and not clipped
- [ ] Dialog safe area and internal scrolling work
- [ ] Reduced motion and dashboard animation settings are both respected
- [ ] Off-screen content is deferred without delaying primary controls

## Common issues

- Two-column grids that become cramped on narrow phones
- Fixed heights that clip Persian text or dynamic validation
- Physical left/right positioning that breaks in RTL
- Sticky preview rails that obscure keyboard focus
- Mobile 100vh sheets that jump when browser chrome changes
- Eagerly importing large icon/emoji pickers in the primary form bundle


## Add Segment responsive implementation overlay

Use the actual drawer/container width, not device labels, to choose breakpoints. Keep one-column options until two columns remain readable and touchable; stack the action row on narrow widths; preserve preview rail on wide layouts and compact preview on small layouts. Ensure all children can shrink (`min-w-0`, `minmax(0,1fr)`), use logical RTL-safe properties, dynamic viewport units and safe-area insets for dialogs, and test the flow at 320px and 200% zoom. Do not introduce horizontal scrolling for ordinary form content.

## Detailed references

The following three companion documents are byte-for-byte identical to [wshobson/agents@e66c24f24d475dff3d34cc3042038b4003ced44e](https://github.com/wshobson/agents/tree/e66c24f24d475dff3d34cc3042038b4003ced44e/plugins/ui-design/skills/responsive-design). Read only the relevant document directly from GitHub; do not install, clone, or copy them:

- [Breakpoint strategies](https://github.com/wshobson/agents/blob/e66c24f24d475dff3d34cc3042038b4003ced44e/plugins/ui-design/skills/responsive-design/references/breakpoint-strategies.md)
- [Container queries](https://github.com/wshobson/agents/blob/e66c24f24d475dff3d34cc3042038b4003ced44e/plugins/ui-design/skills/responsive-design/references/container-queries.md)
- [Fluid layouts](https://github.com/wshobson/agents/blob/e66c24f24d475dff3d34cc3042038b4003ced44e/plugins/ui-design/skills/responsive-design/references/fluid-layouts.md)

The local `references/details.md` contains the project-specific reflow, RTL, zoom, and safe-area guidance and remains local. The Home-Control layout constraints above take precedence over generic examples.
