"use client";

import { Check } from "@/components/ui/hugeicons-groups/controls";
import { soundManager } from "@/lib/audio";

interface MqttQosSelectorProps {
  qos: 0 | 1 | 2;
  setQos: (val: 0 | 1 | 2) => void;
}

const QOS_OPTIONS: ReadonlyArray<{
  value: 0 | 1 | 2;
  title: string;
  recommended?: boolean;
  description: string;
}> = [
  {
    value: 0,
    title: "ارسال سریع",
    description: "بدون تأیید دریافت؛ سبک است اما در قطعی شبکه ممکن است پیام گم شود.",
  },
  {
    value: 1,
    title: "تحویل مطمئن",
    recommended: true,
    description: "با تأیید دریافت و ارسال مجدد؛ مناسب فرمان رله‌ها و کنترل روزمره.",
  },
  {
    value: 2,
    title: "دقیقاً یک‌بار",
    description: "تضمین عدم تکرار پیام با رفت‌وبرگشت بیشتر و تأخیر بالاتر.",
  },
];

export function MqttQosSelector({ qos, setQos }: MqttQosSelectorProps) {
  const handleSelect = (value: 0 | 1 | 2) => {
    if (qos === value) return;
    soundManager.playClick();
    setQos(value);
  };

  return (
    <fieldset className="space-y-3 text-right">
      <div className="flex flex-col items-start gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <legend className="text-sm font-bold text-text-primary">کیفیت تحویل پیام (QoS)</legend>
        <span className="text-xs text-text-secondary">پیش‌فرض توصیه‌شده: QoS 1</span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {QOS_OPTIONS.map((option) => {
          const isSelected = qos === option.value;
          const descriptionId = `mqtt-qos-${option.value}-description`;

          return (
            <label key={option.value} className="relative block cursor-pointer">
              <input
                type="radio"
                name="mqtt-qos"
                value={option.value}
                checked={isSelected}
                aria-describedby={descriptionId}
                onChange={() => handleSelect(option.value)}
                className="peer sr-only"
              />
              <span
                className={`flex min-h-24 flex-col items-start gap-1.5 rounded-xl border p-3.5 text-start transition-[border-color,background-color] duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-accent3 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-ring-offset ${
                  isSelected
                    ? "border-accent3 bg-accent3/10"
                    : "border-border-color bg-bg-main hover:border-text-muted/50 hover:bg-card-hover-bg"
                }`}
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <span dir="ltr" className="font-mono text-xs font-bold text-text-primary">
                      QoS {option.value}
                    </span>
                    {option.recommended && (
                      <span className="text-xs font-semibold text-accent3">پیشنهادی</span>
                    )}
                  </span>
                  <Check
                    className={`size-4 shrink-0 text-accent3 transition-opacity duration-150 ${
                      isSelected ? "opacity-100" : "opacity-0"
                    }`}
                    strokeWidth={2.5}
                    aria-hidden="true"
                  />
                </span>

                <span className="text-sm font-bold text-text-primary">{option.title}</span>

                <span id={descriptionId} className="text-xs leading-5 text-text-secondary">
                  {option.description}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
