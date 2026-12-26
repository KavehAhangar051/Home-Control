# Analog Input Interpretation Engine

## Scope

The dashboard owns sensor interpretation, calibration and presentation metadata for `analog_input` segments. ESP32 continues to sample and publish the same filtered raw ADC integer. Sensor models, calibration points and display preferences are not sent to firmware.

Supported models:

- `raw`: generic analog sensors and resistor inputs; display and conditions use ADC counts.
- `lm35`: temperature sensor; calibrated values use degrees Celsius.
- `ldr`: photoresistor; Lux is available only after a valid reference-meter calibration has been applied.

## LM35 temperature and send threshold

LM35 nominal transfer slope is 10mV/°C. The dashboard's initial ADC scale is an estimate based on the ESP32 ADC range, not a board-specific calibration. The user can calibrate on the actual board using reference temperatures.

The physical threshold shown in segment setup and settings is entered in °C. It is converted to raw ADC delta using the active LM35 calibration slope. Resolution changes and calibration updates preserve the configured physical delta as closely as the integer ADC threshold permits. The stored `adcDeltaThreshold` and the value sent to ESP32 remain integer ADC counts, so the firmware contract is unchanged.

## LDR calibration

An LDR does not measure Lux directly. Its resistance changes with illumination; the ESP32 reads the resulting voltage-divider ADC value. A reference lux meter is therefore required to assign physical Lux values.

The dashboard stores draft calibration points as pairs of `rawAdc` and `lux`. LDR response is nonlinear and varies between individual parts, so the curve is calibrated empirically rather than inferred from one generic resistor formula. At least two points are required. A calibration is valid only when ADC values are unique and Lux values follow one strictly monotonic direction across the points. Both voltage-divider orientations are supported. Up to 32 points may be recorded.

The applied curve uses piecewise-linear interpolation between the measured points. Values outside the calibrated ADC range are clamped to the nearest calibrated endpoint; the UI identifies that behavior. Editing draft points does not change live readings until the user applies a valid curve. Resetting calibration returns the segment to raw ADC display.

Before a valid curve is applied, the card and condition editors expose only raw ADC. After application, the display unit is `lx` and interpreted conditions can use the calibrated Lux range. The dashboard does not claim Lux accuracy beyond the reference meter, calibration quality or the measured range.

## Segment metadata

- `analogInputSource`: `sensor` or `resistor`.
- `analogInterpretation.model`: `raw`, `lm35` or `ldr`.
- `analogInterpretation.displayMode`: `text` or `gauge`.
- `analogInterpretation.lm35Calibration`: legacy two-point and optional fitted linear calibration.
- `analogInterpretation.ldrCalibration.points`: editable ADC/Lux reference pairs.
- `analogInterpretation.ldrCalibration.applied`: validated active interpolation curve, kept separate from draft points.

ADC resolution changes rescale all stored raw calibration points and applied models. Legacy segments without LDR metadata remain raw and are normalized without migration.

## Conditions and automations

- Analog range rules remain stored in raw ADC units to preserve the existing device and Cloudflare contract.
- The editor maps raw range boundaries to the configured physical unit and maps edited values back to ordered raw ADC boundaries. Both increasing and decreasing sensor transfer curves are supported.
- Hysteresis remains an ADC delta in storage and is converted to the displayed unit for editing.
- Macro conditions can use an interpreted unit only when the selected sensor has a valid interpretation model: °C for LM35 and lx for calibrated LDR. Uncalibrated LDR inputs remain ADC-only.
- Runtime macro evaluation uses the same forward conversion as the segment card. Validation uses the active model's actual min/max range.
- Existing `raw` and `percent` condition units retain their behavior.

## Presentation

The analog input card renders the interpreted value as text or a compact gauge. Raw ADC count and resolution remain available as secondary telemetry. LDR cards show ADC until calibration is applied; no placeholder or assumed Lux conversion is used.

One display model (`features/iot/components/analog-display`) feeds the dashboard card, the analytics overview tile, and the sensor detail view, built from the segment's own `analogInterpretation` (model, display mode, unit, decimals, range, angles, tick count) and its saved ADC resolution. Unit, range, decimals, and zone colours therefore cannot diverge between surfaces.

- Resistor inputs stay on the ADC scale everywhere, matching their `raw` interpretation and the firmware rules that decide them. No percent conversion is applied.
- `rule.analogRanges` are drawn as one monotonic zone ladder on the interpreted scale. Stretches that no rule covers, including a trailing stretch up to the gauge maximum, stay undrawn instead of inheriting a neighbouring colour. Overlaps resolve to the first rule by sorted minimum.
- The user's browser-saved warning band is drawn as threshold marks on the gauge and as dashed rules on the history chart; it never repaints the hardware rule zones.
- A missing reading renders as a dash with an unfilled track. Stored configuration values are never presented as live measurements, and empty history buckets render as gaps instead of zeros.

## Hardware compatibility

No Hardware or Database Worker protocol changes are required. ADC sampling, filtering, MQTT telemetry, delta-threshold fields and binary rule frames remain unchanged. LM35 Celsius thresholds are converted to raw ADC counts in the dashboard; LDR calibration is dashboard-only.
