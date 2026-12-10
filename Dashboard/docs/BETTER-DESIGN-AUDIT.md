# Better Design UI/UX baseline audit

**Scope:** Add Component wizard, Custom Buttons, Conditions & Inputs, and LM35/analog gauge surfaces.

**Baseline:** Dashboard `main` at `6157b14593e9cc713f16dbb9dd018062040ec208`.

**Review type:** Source and design-system audit. This is not a rendered visual approval.

## Executive result

The four requested areas already use a substantial shared design system and several accessible interaction primitives. The source review did not establish a confirmed HIGH-severity UI defect. The previously reported Add Component step-navigation problem has a corresponding source-level correction: the hardware step no longer blocks navigation to the naming step, while hardware validation remains at final submission.

The largest remaining opportunity is not a wholesale redesign or replacement component library. It is a focused, evidence-led refinement of hierarchy and density in the multi-action and analog-condition editors, followed by real viewport and interaction verification.

## Design-system inventory

Better Design extracted the existing CSS tokens from `app/globals.css` (135 tokens; dual light/dark themes). Keep this system; do not install a catalog theme over it.

| Area | Existing system |
|---|---|
| Theme | Light and dark themes with semantic aliases |
| Surfaces | `background`, `card`, `popover`, `secondary`, `muted`, plus dashboard aliases such as `bg-main`, `card-bg-solid`, `card-hover-bg` |
| Text | `foreground`, `text-primary`, `text-secondary`, `text-muted` |
| Actions and status | `primary`, dynamic `accent3` / `accent4`, `success`, `warning`, `destructive`, `info` |
| Borders and focus | `border`, `border-color`, `input`, `ring`, `ring-offset` |
| Typography | Dana/system sans stack, mono stack, seven fluid text steps |
| Spacing | Five fluid spacing steps and existing Tailwind spacing utilities |
| Shape | Base radius `0.5rem`, derived small/medium/large/xl radii |
| Motion | Shared easing curves, Motion primitives, `AutoHeight`, reduced-motion preference |
| Shared controls | Dashboard `Button`, `Input`, `Select`, `Checkbox`, `ProgressSteps`, official Gauge primitives |

### Non-negotiable design boundaries

- Preserve Persian RTL and existing semantic theme tokens.
- Use dashboard controls; do not introduce raw browser select/checkbox/time controls.
- Keep `AutoHeight`, the existing Motion stack and reduced-motion behavior for dynamic panels.
- Keep gauges on `@/components/gauge`; do not draw custom SVG gauge geometry.
- Visual settings must not change sensor calibration, ADC interpretation, GPIO validation, action semantics, persistence, MQTT/WebSocket payloads, Cloudflare synchronization or ESP32 behavior.

## Surface review

### 1. Add Component wizard

**Source reviewed**
- `features/iot/components/modules-drawer/components/AddSegmentForm.tsx`
- `features/iot/components/modules-drawer/components/AddSegmentFormActions.tsx`
- `features/iot/components/modules-drawer/components/AddSegmentTypeStep.tsx`
- `features/iot/components/modules-drawer/components/AddSegmentHardwareStep.tsx`
- `features/iot/components/modules-drawer/components/AddSegmentDetailsStep.tsx`
- `features/iot/components/modules-drawer/hooks/useAddSegmentForm.ts`

**Positive evidence**
- A three-step `ProgressSteps` indicator exposes the current step and only permits navigation to unlocked steps (`AddSegmentForm.tsx:208-222), `AddSegmentForm.tsx:140-152`).
- The hardware step is demand-loaded and has a loading fallback (`AddSegmentForm.tsx:23-34`, `AddSegmentForm.tsx:256-300)).
- Draft values live in the form hook rather than inside the individual step components.
- Navigation from hardware configuration to naming does not require a valid GPIO/output category; final submission still validates hardware and returns the user to the hardware step on error (`useAddSegmentForm.ts:386-431`, `useAddSegmentForm.ts:433-446)).
- Step changes preserve the same hook-owned state; the form already uses `AutoHeight`, Motion, RTL-aware layout and reduced-motion handling.

**Priority for the next implementation pass**
- Implemented a bounded internal scroll region for step content; progress and navigation remain outside the scrolling area.
- Added focus transfer to the newly mounted step after its presence transition, scroll reset, and direct focus to the relevant hardware field when final validation returns the user to step 1.
- Rendered checks at narrow widths, 200% zoom, both themes, keyboard-only navigation and mobile virtual-keyboard conditions remain not verified.
- Review the form title in its actual drawer/dialog parent before changing heading semantics; an isolated component source check cannot establish whether the composed screen lacks a title.

**Status:** Source structure reviewed; rendered behavior not verified.

### 2. Custom Buttons

**Source reviewed**
- `features/settings/components/macros-section/MacrosSection.tsx`
- `features/settings/components/macros-section/MacroActionCard.tsx`
- `features/settings/components/macros-section/MacroConditionEditor.tsx`
- `features/settings/components/macros-section/MacroAnalogActionFields.tsx`
- `features/settings/components/macros-section/MacroHttpActionFields.tsx`

**Positive evidence**
- The editor separates the button identity, action sequence, validation feedback and save/cancel actions (`MacrosSection.tsx:203-332)).
- Actions have explicit sequence numbers and operation-type tabs for GPIO control versus HTTP/HTTPS (`MacroActionCard.tsx:142-196)).
- The editor now exposes an ordered list with explicit move-up/down controls, 44px mobile targets, disabled boundary states, and a persistent polite announcement after reordering. The action object and draft identity remain stable while its position changes.
- HTTP actions remain available when there are no output segments (`MacrosSection.tsx:182-189)).
- The selected on/off state is distinguished through the selected button variant, rather than requiring color-only interpretation (`MacroActionCard.tsx:236-260)).
- Empty states provide a clear next action.

**Completed in phase 4**
- Operation sequence is now a semantic ordered list. Users can move any action one position up or down with explicit buttons; boundary buttons are disabled, and the new position is announced to assistive technology.
- Each action retains its existing draft object and ID during reordering. Save continues to serialize the reordered array through the existing macro record and Cloudflare mapping paths.
- The sequence uses separators within the existing inline editor surface; no nested card system, drag-only gesture, new dependency or hardware behavior was introduced.
- The saved-button quick-run menu now says «عملیات» rather than implying every command runs simultaneously.

**Status:** Source and text comprehension reviewed; rendered density, keyboard runtime and touch behavior need inspection.

### 3. Conditions and Inputs

**Source reviewed**
- `features/settings/components/conditions-section/ConditionsSection.tsx`
- `features/settings/components/conditions-section/ConditionSegment.tsx`
- `features/settings/components/conditions-section/ConditionSegmentFilters.tsx`
- `features/settings/components/conditions-section/ConditionActionsList.tsx`
- `features/settings/components/conditions-section/ConditionActionItem.tsx`
- `features/settings/components/conditions-section/AnalogRangeRuleCard.tsx`
- `features/settings/components/conditions-section/AnalogRangeRuleEditor.tsx`

**Positive evidence**
- Search/filter results have an explicit empty state and a reset action (`ConditionsSection.tsx:92-111)).
- Each input is identified by title, input type/model and GPIO (`ConditionSegment.tsx:42-64)).
- Analog and digital rule editors are separated at the component boundary (`ConditionSegment.tsx:68-100)).
- Analog rules expose live readings, thresholds, range status and enter/exit action counts; editable values retain labels and validation descriptions (`AnalogRangeRuleEditor.tsx`, `AnalogRangeRuleCard.tsx`).
- Saving remains explicit through the existing «ثبت و ارسال» action.

**Priority for the next implementation pass**
- Improve the visual distinction between digital high/low actions and analog range rules without hiding values, AND/OR logic, hysteresis or enter/exit actions.
- Review the long analog rule card at 320px and 200% zoom; verify all inputs and action controls remain reachable.
- Keep live ADC/voltage diagnostics secondary to the interpreted sensor value.

**Status:** Source structure reviewed; rendered density, filter behavior and keyboard walkthrough not verified.

### 4. LM35 and analog gauges

**Source reviewed**
- `features/iot/components/sortable-segment-card/components/custom-gauge.tsx`
- `features/iot/components/sortable-segment-card/components/TemperatureGauge.tsx`
- `features/iot/components/modules-drawer/components/AnalogInputSettingsPanel.tsx`

**Positive evidence**
- The gauge uses the official `Gauge`, `GaugeTrack`, `GaugeZones`, `GaugeArc`, `GaugeTicks`, `GaugeDot`, `GaugeValue` and `GaugeText` primitives (`custom-gauge.tsx:1-11)).
- Title, unit, decimals, display range, sweep angles, tick count and cutoffs are passed as configuration (`custom-gauge.tsx:14-31`, `TemperatureGauge.tsx:12-30)).
- LM35 gauge presentation fields are exposed in the analog-input settings panel and are shown only for the LM35 gauge mode (`AnalogInputSettingsPanel.tsx:151-289)).
- Reduced-motion handling is applied before the gauge animation is enabled (`TemperatureGauge.tsx:35-37)).

**Priority for the next implementation pass**
- Inspect the gauge inside the actual segment card at compact, ultra-compact and normal card sizes, in both themes.
- Check whether title, value, unit, alert state and refresh action remain legible without competing with each other.
- Keep presentation configuration separate from ADC calibration and sensor conversion.

**Status:** Source structure reviewed; visual rendering and assistive-technology announcement not verified.

## Better Design tool results and interpretation

The text-only comprehension checks were run on isolated component files. They flagged missing titles because the parent screen composition was not supplied; the macro action check also treated mutually exclusive selected variants as two simultaneous filled actions. Those findings are **not accepted as defects** without the full composed screen. Re-run comprehension checks on the actual composed views during implementation.

The source review therefore records no confirmed HIGH finding from those checks. Do not remove useful empty-state recovery text or hardware identifiers merely to satisfy a component-only word-count heuristic.

## External review criteria

- WCAG 2.2 AA defines a 24×24 CSS-pixel minimum pointer target subject to its documented exceptions; larger targets remain a useful touch-design heuristic. See [WCAG 2.2](https://www.w3.org/TR/WCAG22/).
- WCAG 3.3.1 requires detected input errors to identify the affected item and describe the error in text. See [Understanding Error Identification](https://www.w3.org/WAI/WCAG22/Understanding/error-identification).
- Nielsen Norman Group recommends clear step labels/current-step indication for wizards and notes that wizard suitability depends on task frequency and user familiarity. See [Wizards: Definition and Design Recommendations](https://www.nngroup.com/articles/wizards/).

## Verification coverage

| Check | Result |
|---|---|
| Source review of listed components | Completed |
| Better Design token extraction | Completed (135 tokens, dual theme) |
| Better Design UI/UX principles and review rules | Consulted |
| Text-only comprehension checks | Completed; component-only false positives excluded |
| Rendered screenshots at mobile/tablet/desktop | Not verified |
| 320px overflow and 200% zoom | Not verified |
| Keyboard-only walkthrough | Not verified |
| Screen-reader walkthrough | Not verified |
| Light/dark contrast measurement on rendered pairs | Not verified |
| Browser/Android WebView behavior | Not verified |

## Recommended implementation order

1. Add Component wizard: verify the previously reported navigation/scroll issue in the actual drawer, then fix only reproducible interaction defects.
2. Custom Buttons: improve sequence/action hierarchy for multiple GPIO, analog, HTTP and conditional actions.
3. Conditions & Inputs: simplify analog rule density and clarify digital/analog rule grouping.
4. LM35: refine compact-card hierarchy and gauge configuration presentation.

No product behavior, device contract or release metadata was changed by this audit.


## Phase 3 implementation — Add Component wizard

**Commit scope:** Dashboard UI only; no Native or device/backend contract changes.

### Changes

- ~~The wizard card is now a bounded flex column sized against the dynamic viewport. Its progress/header and action footer stay visible while the active step content scrolls independently.~~
  **Superseded (10 December 2026):** the bounded inner step viewport was removed. On the Modules page the surrounding workspace is already the page's scroll owner, so a fixed `88dvh` card plus an inner `overflow-y-auto` region produced a "box inside a box" that scrolled on almost every step and could not be reached with ordinary page scrolling. The card is now normal height and the single scroll owner is the workspace container; step changes scroll the wizard root into view with `scroll-mt-24` clearance instead of resetting an inner scroller.
- ~~The step viewport uses vertical overflow with `overscroll-contain`, preventing scroll gestures at its boundaries from chaining to the surrounding page.~~ There is no inner step viewport any more, so there is no scroll-chain boundary to contain.
- Every step frame exposes a named group and receives programmatic focus only after the keyed step has mounted (including the presence transition). The scroll region returns to its top when the step changes.
- Hardware validation focus is resolved inside the mounted step frame, so a lazy-loaded hardware step does not race the parent effect. A field-specific error target receives focus; otherwise the step group does.
- The existing hook-owned draft state, navigation unlock rules, lazy loading, hardware validation and final submission flow remain intact.

### Verification

| Check | Result |
|---|---|
| Source-level review of wizard, step frame, action footer and validation flow | Completed |
| Better Design multi-step form/dialog principles | Consulted |
| WCAG 2.2 reflow, focus visibility and pointer target criteria | Consulted |
| Local lint/typecheck | Not run (remote GitHub-only editing session) |
| Browser runtime, keyboard, screen-reader and virtual-keyboard walkthrough | Not verified |
| 320px, 200% zoom and rendered desktop/mobile screenshots | Not verified |

The text-only comprehension check counted actions across all three sequential steps as if they appeared simultaneously; that finding is not applicable to this wizard's step-by-step UI. This implementation addresses source-level scroll ownership and focus lifecycle gaps, but does not claim the reported browser freeze or step-three issue is runtime-verified as fixed.


## Phase 4 implementation — Custom Buttons

**Commit scope:** Dashboard UI and macro-editor interaction only. Native, ESP32, MQTT/WebSocket payloads, Cloudflare schema and macro evaluation semantics are unchanged.

### Changes

- Replaced the implicit, separator-only action sequence with a semantic ordered list.
- Added explicit move-up and move-down controls to every action. Controls are keyboard-operable, expose Persian accessible names, use 44px mobile hit areas, and disable at list boundaries.
- Kept the original action object and stable `draftId` while moving it, preserving HTTP headers/body, GPIO target, analog settings, conditions and in-progress field state.
- Added a pre-mounted polite status region that announces the old and new positions after a move.
- Clarified that list order is used during evaluation. The engine still batches digital/analog dispatch as before; the UI does not imply serial hardware execution.
- Corrected the quick-run menu's «فرمان هم‌زمان» copy to the accurate «عملیات» label.

### Verification

| Check | Result |
|---|---|
| Macro engine order and duplicate-target resolution source review | Completed |
| Better Design comprehension: saved list, editor and action sequence | Pass (3 scoped states) |
| Better Design screen-structure review | Pass; generic Card intentionally not used to avoid nested card surfaces required to be absent by DESIGN.md |
| Local lint/typecheck/version validation | Not run (remote GitHub-only editing session) |
| Rendered 320px/desktop, 200% zoom, both themes and keyboard/touch walkthrough | Not verified |
| Screen-reader announcement runtime | Not verified |

No claim of visual or browser-runtime approval is made.
