# Sensor analytics implementation notes

**Workstream:** 3 of 5 (see `SENSOR-ANALYTICS-EXECUTION.md`)  
**Status:** Implemented on `main` (9 December 2026)  
**Code:** `features/iot/components/analytics/`  
**Tests:** `tests/sensor-analytics.test.mjs`

## What shipped

| Capability | Where | Notes |
|---|---|---|
| 24-hour summary card | `SensorSummaryCard.tsx` | Current value, 24h min, max, average, last update |
| Freshness state | `getSensorFreshness` in `sensorAnalytics.ts` | `live` up to 90 s, `stale` up to 5 min, `frozen` beyond, `empty` with no data |
| Trend statement | `getSensorTrend` in `sensorAnalytics.ts` | Direction, signed delta and rate per hour for the selected range, in the sensor's display unit |
| Threshold alerts | `sensorThresholds.ts`, `SensorThresholdEditor.tsx` | Optional min and max per sensor; summary card shows below, above or normal |
| CSV export | `sensorCsv.ts` | Selected sensor and range, ISO and epoch timestamps, unit column |

## Rules the implementation follows

- The history storage key `home-control:sensor-analytics:v1`, 24-hour retention, 2880-point cap and 30-second sampling are unchanged.
- Freshness is computed from the full retained history, not the selected range, so a sensor that stopped reporting is shown as `frozen`, never as `empty` or stable.
- Trend uses the first and last sample of the selected range. A net change smaller than 2% of the range's own value span is reported as flat, so sensor noise does not produce a trend sentence. At least three samples are required.
- Thresholds are stored only in the browser under `home-control:sensor-thresholds:v1` and broadcast with `home-control:sensor-thresholds:updated`. Inverted bounds are swapped, non-finite values are dropped, and clearing both bounds deletes the entry. Thresholds are display-only: they do not send commands, do not create automations and do not touch the device protocol.
- Bounds are inclusive: a value equal to min or max is `normal`.
- CSV export runs fully in the browser through a Blob download. Cells containing commas, quotes or line breaks are quoted per RFC 4180. Non-finite samples are skipped.

## Out of scope (unchanged from the execution plan)

- Push or system notifications when a threshold is crossed.
- Multi-sensor comparison charts.
- Any change to firmware, MQTT or WebSocket payloads.
- Syncing thresholds through Cloudflare configuration sync.

## Manual check list

1. Add an LM35 segment, keep the dashboard open for 2 minutes: freshness shows `زنده`.
2. Disconnect the device for 6 minutes: freshness shows `یخ‌زده` while the last value stays visible.
3. Set min 18 and max 30 °C, heat the sensor above 30: the summary badge turns amber with `بیشتر از حد مجاز`.
4. Choose the 6-hour range and press `خروجی CSV`: the file opens in a spreadsheet with seven columns.
5. Clear both threshold fields and save: the badge returns to `آستانه تنظیم نشده`.
