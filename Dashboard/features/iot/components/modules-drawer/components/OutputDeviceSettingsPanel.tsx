"use client";

import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  OUTPUT_DEVICE_CATEGORY_OPTIONS,
  type OutputDeviceCategoryDraft,
} from "@/features/iot/utils/outputDevice";
import { cn } from "@/lib/utils";

interface OutputDeviceSettingsPanelProps {
  outputCategory: OutputDeviceCategoryDraft;
  setOutputCategory: (value: OutputDeviceCategoryDraft) => void;
  hasValidationError?: boolean;
}

/**
 * Prompts the user during output segment creation (`gpio_toggle` or `analog_output`)
 * to classify the attached load as lighting equipment vs. general appliances so
 * flasher / light-show controls are offered strictly for lighting outputs.
 */
export default function OutputDeviceSettingsPanel({
  outputCategory,
  setOutputCategory,
  hasValidationError = false,
}: OutputDeviceSettingsPanelProps) {
  const helperText =
    outputCategory === "lighting"
      ? "این خروجی به‌عنوان تجهیز روشنایی ثبت می‌شود و به تب تجهیزات روشنایی، رقص نور و فلاشر دسترسی خواهد داشت."
      : outputCategory === "other"
        ? "برای تجهیزاتی مانند قفل برقی، قهوه‌ساز یا پمپ، قابلیت رقص نور و فلاشر در دسترس نخواهد بود."
        : "انتخاب کنید آیا تجهیز روشنایی به این خروجی متصل است یا دستگاه دیگری (قفل برقی، قهوه‌ساز و ...).";

  return (
    <section className="space-y-2">
      <Label htmlFor="output-device-category" className="text-sm font-semibold text-text-primary">
        چه چیزی به این خروجی متصل می‌کنید؟
      </Label>
      <Select
        id="output-device-category"
        name="output-device-category"
        aria-label="نوع دستگاه متصل به خروجی"
        aria-invalid={hasValidationError || undefined}
        value={outputCategory}
        onChange={(event) => {
          const next = event.target.value;

          if (next === "lighting" || next === "other" || next === "") {
            setOutputCategory(next);
          }
        }}
        className={cn(
          "h-11 rounded-xl font-sans text-base sm:text-sm",
          hasValidationError && "border-destructive ring-1 ring-destructive/40",
        )}
      >
        <option value="" className="bg-card-bg-solid text-text-muted">
          نوع دستگاه متصل را انتخاب کنید…
        </option>
        {OUTPUT_DEVICE_CATEGORY_OPTIONS.map((option) => (
          <option key={option.value} value={option.value} className="bg-card-bg-solid">
            {option.label} ({option.examples})
          </option>
        ))}
      </Select>
      <p className="text-xs leading-5 text-text-secondary">{helperText}</p>
    </section>
  );
}

