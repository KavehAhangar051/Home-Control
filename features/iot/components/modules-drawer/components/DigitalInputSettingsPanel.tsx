"use client";

import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { DigitalInputSource, DigitalSensorModel } from "@/features/iot/utils/digitalInput";

interface DigitalInputSettingsPanelProps {
  source: DigitalInputSource;
  onSourceChange: (value: DigitalInputSource) => void;
  sensorModel: DigitalSensorModel;
  onSensorModelChange: (value: DigitalSensorModel) => void;
}

export default function DigitalInputSettingsPanel({
  source,
  onSourceChange,
  sensorModel,
  onSensorModelChange,
}: DigitalInputSettingsPanelProps) {
  return (
    <section className="space-y-4 rounded-xl border border-border-color bg-bg-main p-4">
      <div className="space-y-2">
        <Label htmlFor="digital-input-source" className="text-sm font-semibold text-text-primary">
          قطعه متصل به ورودی
        </Label>
        <Select
          id="digital-input-source"
          name="digital-input-source"
          value={source}
          onChange={(event) => {
            const next = event.target.value;

            if (next === "switch" || next === "sensor") onSourceChange(next);
          }}
          className="h-11 font-sans text-base sm:text-sm"
        >
          <option value="switch" className="bg-card-bg-solid">
            کلید یا شستی
          </option>
          <option value="sensor" className="bg-card-bg-solid">
            سنسور دیجیتال
          </option>
        </Select>
      </div>

      {source === "sensor" && (
        <div className="space-y-2">
          <Label htmlFor="digital-sensor-model" className="text-sm font-semibold text-text-primary">
            مدل سنسور
          </Label>
          <Select
            id="digital-sensor-model"
            name="digital-sensor-model"
            value={sensorModel}
            onChange={(event) => {
              const next = event.target.value;

              if (next === "pir" || next === "generic") onSensorModelChange(next);
            }}
            className="h-11 font-sans text-base sm:text-sm"
          >
            <option value="pir" className="bg-card-bg-solid">
              سنسور حرکتی PIR
            </option>
            <option value="generic" className="bg-card-bg-solid">
              سنسور دیجیتال عمومی
            </option>
          </Select>
          <p className="text-xs leading-5 text-text-secondary">
            برای سنسورها فقط شرط تغییر وضعیت ورودی در دسترس است؛ حالت‌های دابل‌کلیک و نگه‌داشتن مخصوص
            کلیدها هستند.
          </p>
        </div>
      )}
    </section>
  );
}
