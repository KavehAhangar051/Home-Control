"use client";

import { useId } from "react";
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
    title: "سریع",
    description: "ارسال بدون تأیید دریافت؛ سبک است اما در قطعی شبکه ممکن است پیام گم شود.",
  },
  {
    value: 1,
    title: "مطمئن",
    recommended: true,
    description: "با تأیید دریافت و ارسال مجدد؛ مناسب فرمان رله‌ها و کنترل روزمره.",
  },
  {
    value: 2,
    title: "یک‌بار",
    description: "تضمین عدم تکرار پیام با رفت‌وبرگشت بیشتر و تأخیر بالاتر.",
  },
];

export function MqttQosSelector({ qos, setQos }: MqttQosSelectorProps) {
  const descriptionId = useId();
  const activeOption = QOS_OPTIONS.find((option) => option.value === qos) ?? QOS_OPTIONS[1];

  const handleSelect = (value: 0 | 1 | 2) => {
    if (qos === value) return;
    soundManager.playClick();
    setQos(value);
  };

  return (
    <fieldset className="min-w-0 space-y-2 text-start">
      <legend className="text-sm font-bold text-text-primary">کیفیت تحویل پیام (QoS)</legend>

      <div className="grid min-w-0 grid-cols-3 gap-1.5 sm:gap-2.5">
        {QOS_OPTIONS.map((option) => {
          const isSelected = qos === option.value;

          return (
            <label key={option.value} className="relative block min-w-0 cursor-pointer">
              <input
                type="radio"
                name="mqtt-qos"
                value={option.value}
                checked={isSelected}
                aria-describedby={isSelected ? descriptionId : undefined}
                onChange={() => handleSelect(option.value)}
                className="peer sr-only"
              />
              <span
                className={`flex min-h-14 w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-2 text-center transition-[border-color,background-color] duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-accent3 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-ring-offset sm:px-3 sm:py-2.5 ${
                  isSelected
                    ? "border-accent3 bg-accent3/10"
                    : "border-border-color bg-bg-main hover:border-text-muted/50 hover:bg-card-hover-bg"
                }`}
              >
                <span
                  dir="ltr"
                  className={`font-mono text-xs font-bold tabular-nums ${
                    isSelected ? "text-accent3" : "text-text-primary"
                  }`}
                >
                  QoS {option.value}
                </span>
                <span className="flex max-w-full flex-wrap items-center justify-center gap-x-1 gap-y-0.5">
                  <span className="text-xs font-semibold text-text-primary">{option.title}</span>
                  {option.recommended && (
                    <span className="text-[10px] font-semibold text-accent3 sm:text-[11px]">
                      پیشنهادی
                    </span>
                  )}
                </span>
              </span>
            </label>
          );
        })}
      </div>

      <p id={descriptionId} aria-live="polite" className="text-xs leading-5 text-text-secondary">
        {activeOption.description}
      </p>
    </fieldset>
  );
}
