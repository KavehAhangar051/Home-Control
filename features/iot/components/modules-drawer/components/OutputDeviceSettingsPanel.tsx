"use client";

import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  OUTPUT_DEVICE_CATEGORY_OPTIONS,
  type OutputDeviceCategoryDraft,
} from "@/features/iot/utils/outputDevice";

interface OutputDeviceSettingsPanelProps {
  outputCategory: OutputDeviceCategoryDraft;
  setOutputCategory: (value: OutputDeviceCategoryDraft) => void;
  error?: string;
}

/**
 * Prompts the user during output segment creation (`gpio_toggle` or `analog_output`)
 * to classify the attached load as lighting equipment vs. general appliances so
 * flasher / light-show controls are offered strictly for lighting outputs.
 */
export default function OutputDeviceSettingsPanel({
  outputCategory,
  setOutputCategory,
  error,
}: OutputDeviceSettingsPanelProps) {
  const helperText =
    outputCategory === "lighting"
      ? "این خروجی به‌عنوان تجهیز روشنایی ثبت می‌شود و به تب تجهیزات روشنایی، رقص نور و فلاشر دسترسی خواهد داشت."
      : outputCategory === "other"
        ? "برای تجهیزاتی مانند قفل برقی، قهوه‌ساز یا پمپ، قابلیت رقص نور و فلاشر در دسترس نخواهد بود."
        : "مشخص کن این خروجی به تجهیز روشنایی وصل است یا دستگاه دیگری (قفل برقی، قهوه‌ساز و…).";

  return (
    <section className="space-y-2">
      <Label htmlFor="output-device-category" className="text-sm font-semibold text-text-primary">
        چه چیزی به این خروجی متصل می‌کنی؟
      </Label>
      <Select
        id="output-device-category"
        name="output-device-category"
        aria-label="نوع دستگاه متصل به خروجی"
        {...(error !== undefined ? { error } : {})}
        value={outputCategory}
        onChange={(event) => {
          const next = event.target.value;

          if (next === "lighting" || next === "other" || next === "") {
            setOutputCategory(next);
          }
        }}
        className="h-11 rounded-xl font-sans text-base sm:text-sm"
      >
        <option value="" className="bg-card-bg-solid text-text-muted">
          نوع دستگاه متصل را انتخاب کن…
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
