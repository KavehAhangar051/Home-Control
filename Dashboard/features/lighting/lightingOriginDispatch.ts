import type { Segment } from "@/features/iot";
import type { SetPinAnalogOptions } from "@/features/iot/public/pinOperations";
import { clampPwmResolution, isAnalogOutputSegment, percentToAnalogDuty } from "@/features/iot";
import type { CommandOrigin } from "@/lib/iot/safety-boundary/types";

interface LightingDispatch {
  batch: (actions: Array<{ targetPin: string; actionOn: boolean }>, origin: CommandOrigin) => void;
  analog: (pin: string, duty: number, origin: CommandOrigin, options?: SetPinAnalogOptions) => void;
}

/** Tag scene-generated actions even when execution was initiated by an interactive click. */
export function dispatchMoodScene(
  segments: readonly Segment[],
  resolutions: Readonly<Record<string, number>>,
  scene: { digitalOn: boolean; analogPercent: number },
  dispatch: LightingDispatch,
): void {
  const digital = segments.filter((segment) => !isAnalogOutputSegment(segment));

  if (digital.length) {
    void dispatch.batch(
      digital.map((segment) => ({ targetPin: segment.pin, actionOn: scene.digitalOn })),
      "scene",
    );
  }

  for (const segment of segments) {
    if (!isAnalogOutputSegment(segment)) continue;
    const resolution = clampPwmResolution(resolutions[segment.pin] ?? segment.pwmResolution);
    void dispatch.analog(
      segment.pin,
      percentToAnalogDuty(scene.analogPercent, resolution),
      "scene",
      { persistToCloud: true },
    );
  }
}

/** Dispatch a direct slider update with its UI origin. */
export function dispatchLightingBrightness(
  pin: string,
  duty: number,
  persist: boolean,
  analog: LightingDispatch["analog"],
): void {
  void analog(pin, duty, "ui", { persistToCloud: persist });
}
