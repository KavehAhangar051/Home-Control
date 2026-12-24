"use client";

import { RefreshCw } from "@/components/ui/dashboard-direct-icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { BUS_PRESETS, type BusPresetId } from "@/features/iot/services/mqtt/busPresets";

interface BusPresetsSectionProps {
  disabled: boolean;
  onApplyPreset: (presetId: BusPresetId) => void;
  onRequestSync: () => void;
}

export default function BusPresetsSection({
  disabled,
  onApplyPreset,
  onRequestSync,
}: BusPresetsSectionProps) {
  return (
    <Card className="p-fluid-md space-y-fluid-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="text-sm font-bold text-text-primary">قالب‌های آماده (بدون تغییر فریم‌ور)</h3>
          <p className="text-xs leading-5 text-text-secondary">
            هر قالب تنها باس، کدها و قانون عمومی می‌سازد و پس از افزودن کاملاً قابل ویرایش است.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRequestSync}
          className="gap-1.5 text-xs"
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          همگام‌سازی از برد
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-fluid-sm @xl/workspace:grid-cols-3">
        {BUS_PRESETS.map((preset) => (
          <div
            key={preset.id}
            className="flex flex-col justify-between gap-2 rounded-xl border border-border/60 p-3"
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-text-primary">{preset.title}</span>
                <span
                  dir="ltr"
                  className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-nano text-text-secondary"
                >
                  {preset.protocol}
                </span>
              </div>
              <p className="text-micro leading-5 text-text-secondary">{preset.description}</p>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={() => onApplyPreset(preset.id)}
              className="w-full text-xs"
            >
              افزودن قالب
            </Button>
          </div>
        ))}
      </div>
    </Card>
  );
}
