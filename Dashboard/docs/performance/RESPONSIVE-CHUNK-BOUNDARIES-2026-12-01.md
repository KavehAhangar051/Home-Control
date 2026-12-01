# Responsive Client Chunk Boundaries — 1 December 2026

## Scope and comparison

- Baseline source commit: `26d291fccf845965664318efae7f00afb26c0e0d`
- Optimized source commit: `5251754e0a167b58220193e96a401373decb9c30`
- Evidence: GitHub Actions Bundle Analysis artifact `15514826456` for the optimized commit, compared with the baseline artifact for `26d291f`.
- Measurement is the Turbopack client module/chunk graph for the dashboard route. It is not a browser network trace, LCP measurement, or battery benchmark.

## Results

The synchronous client dependency closure rooted at `DashboardContainer.tsx` changed from **795 to 766 project modules** (29 fewer in the initial synchronous graph).

The baseline client output contained **64,501 raw bytes / 28,151 compressed bytes** belonging to modules that are no longer in that synchronous closure. They are now separated behind viewport- or interaction-specific dynamic entries.

| Deferred entry | Raw chunk parts | Compressed chunk parts | When it is requested |
|---|---:|---:|---|
| Desktop `DashboardHeader` / `MasterHeader` | 33,574 B | 15,718 B | Desktop viewport, 768px and wider |
| Mobile `MobileDockNav` | 37,090 B | 15,573 B | Mobile viewport, below 768px, after hydration |
| Mobile `MobileDockMacrosPanel` | 3,780 B | 1,473 B | Only after opening the custom-macros tab |

Chunk sizes are sums of the corresponding `[client-fs]` part records and can include shared module dependencies. They must not be added together as a claim of per-device savings: each device receives only the matching responsive entry, and the macro panel remains interaction-deferred.

## Preserved behavior

- Desktop navigation, collapse state, menu actions, clock, and voice controls remain in the original `DashboardHeader` / `MasterHeader`.
- Mobile navigation retains its existing tabs, gesture behavior, voice push-to-talk, haptics, and macro execution.
- Macro filtering, icon rendering, macro execution callbacks, and navigation to macro settings retain their existing behavior.
- MQTT, ESP32 commands, Cloudflare Worker synchronization, persisted configuration, OTA format, and native plugin behavior are unchanged.

## Follow-up validation

1. Inspect actual script requests in desktop Chrome and mobile Safari/Chrome after hydration.
2. Confirm no desktop sidebar chunk is requested below 768px and no mobile dock chunk is requested at or above 768px.
3. Open the mobile macro tab and confirm the macro panel chunk is requested only then.
4. Record LCP, INP, long tasks, and frame stability on representative devices before setting numeric performance budgets.
