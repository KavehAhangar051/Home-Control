# Architecture index

`ARCHITECTURE.md` is large (about 260 KB) and must never be read in full. Find the section you need here, then open only that section.

```bash
grep -n '^## ' ARCHITECTURE.md                 # list all sections with line numbers
grep -n -i '<keyword>' ARCHITECTURE.md         # find a topic
sed -n '<start>,<end>p' ARCHITECTURE.md        # read one section by line range
```

Sections are partly chronological and some numbers repeat or are skipped (for example two sections start with `## 9.` and there is no `## 33.`). Refer to sections by title, not number. When implementation and this document disagree, trust the source and update the section.

Each heading below is the exact `##` title in `ARCHITECTURE.md`.

## Core map (start here)

- [Current architecture overview](OVERVIEW.md) — system boundaries, ownership and data flow.
- [Native/OTA release operations](../native/RELEASE-OPERATIONS.md) — tag, build, published Release and recovery.
- [Security threat model](../security/THREAT-MODEL.md) — assets, principals, trust boundaries and residual validation.

- Current module inventory (6 December 2026)
- 1. Project purpose
- 2. Technology stack
- 3. Repository map
- 4. Application entry and shared UI
- Local user profile widget and browser-only persistence
- Android launcher icon selection and legacy daily-icon compatibility — packaged alternate launcher icons, native persistence, and backward-compatible pinned shortcuts and the animated home-screen widget.
- 5. Feature boundaries
- 6. Device communication and security boundaries
- [Multi-user Auth, RBAC & Home-Control-DB Sync](../DB-AUTH-RBAC-SYNC.md) (9 December 2026) — `features/auth` (`UsersManagementWorkspace` orchestrates focused account, permissions, and audit views), `lib/authSessionBridge.ts`
- Cloudflare Dashboard configuration synchronization (8 December 2026)
- 7. State, data flow, and UI behavior
- 8. Styling and design-system conventions
- Heading roles and the type ladder (`heading-page` … `heading-subgroup`, audited by `tests/heading-hierarchy.test.mjs`)
- 9. Static export and deployment
- 10. Environment and generated files
- 11. Developer workflow
- 12. Safe change procedure for coding agents (AI-First Engineering)

## Android, Capacitor, OTA and releases

- [BLE local transport](../BLE-TRANSPORT.md) (9 December 2026)

- Capacitor version policy (3 December 2026)
- Android Release R8 optimization (3 December 2026)
- Android and OTA releases (2 December 2026)
- Mobile Chrome Runtime Diagnostics (2 December 2026)
- Android WebView profiling workflow (4 December 2026)
- Android Native WebView startup (2 December 2026)
- Native WebView runtime overhead (2 December 2026)
- Android Chrome black-screen mitigation (2 December 2026)
- 9. Android native development and distribution
- 32. First-Run Cookie & Browser Permissions Coordinator (22 November 2026)
- Service Worker Cache Boundaries & Mobile Macro Imports (1 December 2026)
- GitHub Automation, Provenance & Static Export (1 December 2026)
- AI-assisted GitHub Actions Failure Review (8 December 2026)
- Permissions Onboarding Mobile Layout (2 December 2026)
- Mobile PWA updates
- Android Chrome compatibility rendering mode (2 December 2026)
- Native page visibility for compositor-driven animation loops (3 December 2026)
- Capacitor System Bars and Android safe areas (4 December 2026)
- Capacitor and Android capability audit (4 December 2026)
- Capacitor platform runtime boundary (8 December 2026)
- Android process ABI diagnostics
- Android installer guidance
- OTA Delta delivery (4 December 2026)
- Android local Vosk speech model management and recognition (8 December 2026)
- Native microphone permission lifecycle (6 December 2026)
- Permission status probe scheduling (6 December 2026)

## Rendering, 60 FPS and motion

- Dissolve graphics resource lifecycle (2 December 2026)
- 15. 60 FPS rendering, adaptive tiering, and animation quality
- 16. Instant boot, subscription isolation, and icon splitting (18 November 2026)
- 17. Mobile floating Dock navigation, header macro selector & UI polish (19 November 2026)
- 20. Canvas Sheet Kinetic & Spatial Motion + 60 FPS Compositor Pipeline (`sheetViewportAnimator.ts`, 20–22 November 2026)
- 22. Adaptive beUI Motion Slider Suite & Settings Switcher (19 November 2026)
- 23. 60 FPS Main-Thread, Subscription, Async/Idle & Compositor Pipeline (19 November 2026)
- 28. Dashboard-Wide Compositor-Oriented Rendering Optimizations (20 November 2026)
- 29. WebGL 2 3D LUT rendering foundation (20 November 2026)
- 50. Zero Browser-Default Controls, Themed Tooltips & Official Dissolve Core Lessons (29 November 2026)
- Dissolve Runtime Code Splitting (1 December 2026)
- Mobile Dock First-Paint Continuity (1 December 2026)
- 3D Spatial View Display Mode (`spatial`) (1 December 2026)
- Dashboard motion preference (2 December 2026)
- Idle compositor-hint release (3 December 2026)
- Spatial group selector reuse (4 December 2026)
- Spatial and Trellis indexed segment lookup (4 December 2026)
- Spatial WebGL interaction hot-path optimization (4 December 2026)
- BeUI Morph Select shared-surface interaction (10 December 2026)
- Motion layout measurement gating (5 December 2026)
- Action icon and modal motion efficiency (5 December 2026)
- Motion render stability and transition geometry (5 December 2026)
- Center Morph overlay selection (5 December 2026)
- Mobile Dock layout-motion rendering (5 December 2026)
- Spatial renderer shader preparation (5 December 2026)
- Decorative animation layer allocation (5 December 2026)
- Mobile Dock first-open scheduling and panel scale correction (6 December 2026)
- Mobile WebView Canvas Sheet, Dock & notification frame-pacing (8 December 2026)
- Bundle Footprint Reduction & Sustained 60 FPS Runtime Pass (8 December 2026)
- Core Engine Hot-Path Optimization Pass (8 December 2026)
- 60 FPS UI, Compositor Motion, Spatial 3D & UX Optimization Pass (8 December 2026)

## Canvas, Spatial, Trellis and Workflows

- Infinite Canvas viewport ownership (5 December 2026)
- Canvas text rasterization and viewport transforms (6 December 2026)
- Canvas node interaction frame ownership (6 December 2026)
- Free Canvas spatial culling and frame-budget optimization (11 December 2026)
- Free Canvas camera-motion frame pacing and compositor stability (11 December 2026)
- Free Canvas idle-scheduled culling and low-latency pointer input (11 December 2026)
- 37. Workflow-Tailored Forms, Official `dissolve-ui` `ProgressSteps` & Copy De-Slopping (23 November 2026)
- 40. Workflow Magnetic-Port Validation Hot Path (29 November 2026)
- 42. Lazy Magnetic-Port Graph Indexing (29 November 2026)
- 43. Canvas Wire Geometry Pair Cache (29 November 2026)
- 44. Skip Pin-State Subscriptions for Unbound Canvas Wires (29 November 2026)
- 45. Reuse Immutable Bezier Curve Input for Particle Keyframes (29 November 2026)
- 46. Consolidate Canvas Wire Pin-State Subscription (29 November 2026)
- 47. Consolidate Canvas Group Store Selectors (29 November 2026)
- 48. Single-Pass Canvas Wire Element Assembly (29 November 2026)
- 49. Coalesce Canvas Viewport Measurement and Reuse Touch Iterators (29 November 2026)
- Zustand selector memoization for Grid and Trellis (4 December 2026)
- Canvas drag-path derivation reuse (4 December 2026)
- Canvas cascade-drag group lookup (4 December 2026)
- Free Canvas compact segment presentation (4 December 2026)
- Canvas touch-scroll scheduling (5 December 2026)
- Free Canvas worker geometry, viewport culling and Rust/WASM compute boundary (11 December 2026)
- Gesture-scoped workflow connection validation (5 December 2026)

## ESP32 protocol, segments and rules

- Segment card presentation and LM35 Gauge (5 December 2026)
- Mobile-first sensor analytics surface (10 December 2026)
- Voice command recognition and semantic matching (6 December 2026)
- [TinyASR Persian Android evaluation](../TINYASR-PERSIAN-ANDROID-RESEARCH.md) (21 December 2026) — model comparison, Native C API/JNI plan, battery/RAM strategy, licensing gate and device benchmark plan; research only, not an approved migration.
- 21. ESP32 Analog Output (`analog_output` / LEDC PWM) Support (19 November 2026)
- 26. ESP32 Analog Input (`analog_input` / ADC1) Support (20 November 2026)
- 30. Rule Engine V2 — Double Click & Analog Multi-Range Rules (21 November 2026)
- 31. Custom Buttons (Macros) — Analog PWM Actions & Client-Side Condition Engine (22 November 2026)
- 34. Wi-Fi Access Point Explicit Save (`WifiSection.tsx`, 22 November 2026)
- 35. Segment ID Sync & `DELETE_SEGMENT (0x03)` v2 Protocol (22 November 2026)
- 36. Auxiliary ESP Nodes & Virtual Segments — Phase 1 (23 November 2026)
- 38. ESP32 Rule Guard Conditions (`0x12`/`0x13`) & Multi-Condition Custom Buttons (26 November 2026)
- 39. Mobile-First Add Segment Top Layout & Categorized Icon Picker Sheet/Modal (27 November 2026)
- 41. MQTT Pending Pin Patch Reuse (29 November 2026)
- 51. Add Segment Wizard Composition and Demand-Loaded Icon Picker (2 December 2026)
- Analog input segment setup (3 December 2026)
- Analog input interpretation engine (3 December 2026)
- Digital input component-aware behavior (8 December 2026)
- Custom digital segment state labels (4 December 2026)
- Analog input range action batches
- LM35 Temperature Gauge presentation
- 52. Hardware Condition Action Parity with Custom Buttons (5 December 2026)
- LM35 temperature gauge (6 December 2026)
- Add Component wizard navigation and validation (6 December 2026)
- Composite Smart Devices (`compositeDevices`, 9 December 2026)

## Design system, color, copy and accessibility

- Personal preference synchronization (5 December 2026)
- Group-level segment personalization (8 December 2026)
- Per-segment appearance propagation across Grid, Canvas, Trellis and Spatial renderers (8 December 2026)
- Browser-local per-segment personalization (8 December 2026)
- Shared local personalization presets — titled reusable appearance and layout bundles backed by AuthDurableObject.
- Mobile auxiliary-board action placement (5 December 2026)
- Mobile toast stacking (6 December 2026)
- Browser performance diagnostics accuracy (5 December 2026)
- 19. Token Tooling (`rtk`)
- 24. Impeccable Design Audit, Accessibility, Touch & RTL Hardening (20 November 2026)
- 25. Dashboard Color Token & SSR Theme Unification (20 November 2026)
- 27. Dimensional Drawing Reference Suite & Concentric Radius Alignment (20 November 2026)
- Mobile Navigation and Macro Code Boundaries (1 December 2026)
- Dashboard Context Subscription Boundaries (1 December 2026)
- Isolated Desktop Macro Subscription (1 December 2026)
- Continuous Verification Gates (1 December 2026)
- Lazy activation of workspace tabs (4 December 2026)
- Lazy settings panels and Activity boundaries (4 December 2026)
- Optional animated fourth dashboard color (4 December 2026)
- Mobile dock render-path optimization (5 December 2026)
- CodSpeed interaction benchmark coverage (5 December 2026)

## Decisions, platform upgrades and misc

- Optimistic device command dispatch (6 December 2026)
- 13. Current engineering decisions and lessons (November 2026)
- 14. Modernization findings and current direction (18 November 2026)
- 18. Platform capability upgrades (19 November 2026)
- Responsive Desktop Sidebar Boundary (1 December 2026)
- Lookup-table assessment for the animated fourth accent (4 December 2026)
- Stable group-filter tab identity (5 December 2026)

- Modular Monolith and Selective Hexagonal Architecture (8 December 2026)
- Architecture Conformance Baseline (8 December 2026)
