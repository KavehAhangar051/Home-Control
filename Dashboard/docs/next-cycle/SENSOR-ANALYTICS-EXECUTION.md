# Sensor analytics execution plan

**Workstream:** 3 of 5  
**Status:** Specified, not implemented  
**Existing implementation:** `features/iot/components/analytics/`  
**Existing tests:** `tests/sensor-analytics.test.mjs`  
**Related specification:** `docs/ANALOG_INTERPRETATION_SPEC.md`

## Current baseline

The analytics feature already records sensor history in browser storage and derives statistics for a selected range.

| Fact | Value |
|---|---|
| Storage key | `home-control:sensor-analytics:v1` |
| Update event | `home-control:sensor-analytics:updated` |
| Retention | 24 hours |
| Maximum points per sensor | 2880 |
| Range options | 1 hour, 6 hours, 24 hours |
| Value source | Live pin value, falling back to the segment analog value |
| Display conversion | Through the analog interpretation normalizer |

This workstream builds on that baseline. It does not replace the storage format and it does not change retention.

## Purpose

Make the recorded history answer the three questions a home user actually asks: Is this reading current? Is it normal? Is it moving in a direction I should care about?

## Scope

In scope:

1. A per-sensor summary block with current value, 24-hour minimum, maximum and average, and last update time.
2. An explicit freshness state, so a frozen sensor is never mistaken for a stable one.
3. A trend statement over the selected range, expressed in the sensor's own display unit.
4. User-defined low and high thresholds per sensor, with a visible breach state.
5. CSV export of a single sensor's recorded history.

Out of scope:

- Server-side or cloud-side history. Storage stays browser-local.
- Retention beyond 24 hours or a larger point budget. Both are deliberate memory bounds.
- Anomaly detection, forecasting or any statistical model beyond the listed aggregates.
- Comparison charts across multiple sensors. Revisit only after the single-sensor summary proves useful.
- Push notifications for threshold breaches. The breach is a visible state in this cycle, not an alert channel.

## Task 1 — Per-sensor summary block

**Required behavior.**

- For every sensor with at least one recorded point, show current value, range minimum, range maximum, range average, and the time of the last sample.
- All five values respect the sensor's analog interpretation and unit; no raw ADC counts are shown where a display unit exists.
- Averages are computed over recorded samples only. Do not interpolate across gaps and do not assume a uniform sampling interval.
- A sensor with a single sample shows that value for current, minimum, maximum and average, and is not treated as an error.
- Numbers are formatted with the existing Persian numeral formatting used elsewhere in the dashboard.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| Empty history | Summary block renders an explicit empty state, no `NaN`, no zeros |
| One sample | All aggregates equal that sample |
| Range switch 1h to 24h | Aggregates recompute from the same stored series |
| Unit change in interpretation | Summary follows the new unit immediately |

## Task 2 — Freshness state

**Problem.** A sensor whose last sample is two hours old currently looks identical to one updating every few seconds.

**Required behavior.**

Three states, derived from the age of the newest sample:

| State | Condition | Meaning |
|---|---|---|
| Live | Newest sample within 2 minutes | Reading is current |
| Stale | Newest sample between 2 and 15 minutes old | Reading may be outdated |
| Lost | Newest sample older than 15 minutes, or no samples | Not receiving data |

- The thresholds are module constants, defined once and exported for tests.
- Freshness is computed from sample age only. It is not derived from transport state, because a connected transport with a silent sensor is still a lost sensor.
- The state must be conveyed by text or icon as well as color, so it is not color-only information.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| Sample 30 seconds old | Live |
| Sample 5 minutes old | Stale |
| Sample 1 hour old | Lost |
| No samples at all | Lost, with the empty-state wording |

## Task 3 — Trend statement

**Required behavior.**

- Compare the first and last samples within the selected range and state the signed change in the display unit.
- Classify as rising, falling, or steady. Steady means the absolute change is below a per-sensor significance threshold.
- The default significance threshold is 1 percent of the sensor's configured display span, with a sane floor so near-zero spans do not produce noise.
- If the range contains fewer than two samples, show "insufficient data" rather than a fabricated trend.
- The statement is a single short sentence in the dashboard's existing tone.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| Two samples, clear increase | Rising, with the correct signed delta |
| Flat series with sensor noise | Steady |
| One sample in range | Insufficient data |
| Range with a long gap | Trend computed from first and last samples present, not from assumed continuity |

## Task 4 — Per-sensor thresholds

**Required behavior.**

- Optional low and high thresholds per sensor, stored under a separate key: `home-control:sensor-thresholds:v1`. Do not extend the history record format.
- Validation: low must be below high; both must sit inside the sensor's interpreted display range; invalid input is rejected with inline feedback rather than being silently clamped.
- When the current value breaches a threshold, the summary block shows a breach state naming which bound was crossed.
- Thresholds are optional. A sensor without thresholds behaves exactly as before.
- Input uses the dashboard's own numeric input primitives. No raw browser controls.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| Low set above high | Rejected with a clear message |
| Value below low | Breach state names the low bound |
| Threshold cleared | Breach state disappears |
| Storage read failure | Falls back to no thresholds, logs a scoped diagnostic, never throws |

## Task 5 — CSV export

**Required behavior.**

- Export one sensor's recorded history for the selected range.
- Columns, in this order: `timestamp_iso`, `epoch_ms`, `raw_value`, `display_value`, `unit`.
- The file is generated entirely in the browser. No upload, no network call.
- Filename pattern: `sensor-<sensorId>-<rangeId>-<YYYYMMDD-HHmm>.csv`.
- Values are escaped correctly; a sensor title containing a comma or a quote must not corrupt the file.
- Export of an empty range produces a header-only file rather than an error.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| Export 24h range | Row count equals the sample count in that range |
| Title with comma and quote | Correctly escaped, parses cleanly in a spreadsheet |
| Empty range | Header-only file |
| Android WebView | Download completes through the existing native file path |

## Expected file targets

| Change | File |
|---|---|
| Extend aggregates, freshness, trend | `features/iot/components/analytics/sensorAnalytics.ts` |
| Summary presentation | New `features/iot/components/analytics/SensorSummaryCard.tsx` |
| Threshold storage and validation | New `features/iot/components/analytics/sensorThresholds.ts` |
| Threshold editing UI | New `features/iot/components/analytics/SensorThresholdEditor.tsx` |
| CSV serialization | New `features/iot/components/analytics/sensorCsv.ts` |
| Workspace composition | `features/iot/components/analytics/SensorAnalyticsWorkspace.tsx` |

Keep `sensorAnalytics.ts` pure and free of React. If it approaches 300 lines, split the aggregate helpers into a sibling module rather than letting it grow.

## Test expectations

Extend `tests/sensor-analytics.test.mjs`:

1. Aggregates over an empty series, a one-sample series and a gapped series.
2. Freshness boundaries at exactly 2 minutes and exactly 15 minutes.
3. Trend classification including the steady band and the insufficient-data case.
4. Threshold validation rejecting inverted and out-of-range bounds.
5. CSV escaping for commas, quotes and newlines inside a sensor title.
6. CSV row count matching the filtered range.

## Definition of done

- Each sensor card answers current, 24-hour minimum, maximum, average, freshness and trend without opening a chart.
- Thresholds persist across reload and degrade safely when storage is unavailable.
- CSV export verified on desktop browser and Android native.
- `bun run check` passes.
- One dated `ARCHITECTURE.md` section records the storage keys, the freshness thresholds and the trend rule, and `docs/architecture/INDEX.md` lists it.
