# Analog Input Interpretation Engine

## Scope

The dashboard owns interpretation and presentation metadata for `analog_input` segments. ESP32 continues to sample and publish the same filtered raw ADC integer; no sensor model, display mode, or calibration value is sent to the firmware.

The first supported physical sensor is LM35. The architecture keeps the model registry extensible so later sensor models can provide their own forward and inverse conversion functions.

## Segment metadata

- `analogInputSource`: `sensor` or `resistor`.
- `analogInterpretation.model`: `raw` or `lm35`.
- `analogInterpretation.displayMode`: `text` or `gauge`.
- `analogInterpretation.lm35Calibration.rawAt0C`: measured ADC count at 0°C.
- `analogInterpretation.lm35Calibration.rawAt100C`: measured ADC count at 100°C.

The initial calibration is an estimate, not a factory calibration. It derives the 100°C raw count from the original ESP32 ADC_11db approximate 3100mV upper range and LM35's 10mV/°C transfer slope. The user should calibrate both points on the actual board. The first dashboard implementation presents the 0..150°C single-supply range; negative temperature output requires a suitable negative supply and is not represented by this model.

## Conversion contract

For calibrated LM35 readings:

`temperatureC = (raw - rawAt0C) * 100 / (rawAt100C - rawAt0C)`

The result is clamped to 0..150°C. The inverse function uses the exact same calibration points to convert user-entered temperature boundaries back to raw ADC counts.

ADC resolution changes rescale both calibration raw points proportionally. Interpretation metadata is normalized at the Cloudflare serialization boundary and remains dashboard-only.

## Conditions and automations

- Analog range rules remain stored in raw ADC units to preserve the existing device and Cloudflare contract.
- The conditions editor converts those raw boundaries to the configured display unit for editing and converts them back through the same inverse function before validation and MQTT publication.
- Hysteresis is displayed in the selected interpretation unit and converted to raw ADC delta before saving.
- Macro guard conditions support an `interpreted` unit for LM35 inputs. Dashboard-side macro evaluation compares Celsius values. Device-side guard-condition frames convert Celsius boundaries back to raw ADC using the selected segment's calibration.
- Existing `raw` and `percent` condition units retain their behavior.

## Presentation

The analog input card renders the interpreted value as either text or a compact gauge. The raw ADC count and resolution remain available in secondary telemetry for diagnostics. Generic sensors and resistor inputs continue to use raw ADC interpretation until a dedicated model is selected.

## Hardware compatibility

No Hardware or Database Worker protocol changes are required. Existing ADC sampling, filtering, MQTT telemetry, and binary rule frames remain unchanged; only the dashboard maps physical thresholds into the raw values the existing firmware already evaluates.
