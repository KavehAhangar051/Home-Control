"use client";
// Source: https://microinteractions.dev/gooey-radio-group/

import { GooeyRadioGroup } from "@/components/microinteractions";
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
  const handleSelect = (raw: string) => {
    const value = Number(raw) as 0 | 1 | 2;
    if (qos === value) return;
    soundManager.playClick();
    setQos(value);
  };

  const activeOption = QOS_OPTIONS.find((item) => item.value === qos) ?? QOS_OPTIONS[1];

  return (
    <div className="space-y-2 text-right">
      <GooeyRadioGroup
        name="mqtt-qos"
        legend="کیفیت تحویل پیام (QoS)"
        headerRight={<span className="text-xs text-text-secondary">پیش‌فرض توصیه‌شده: QoS 1</span>}
        value={String(qos)}
        onValueChange={handleSelect}
        options={QOS_OPTIONS.map((option) => ({
          value: String(option.value),
          label: (
            <span className="inline-flex items-center gap-2">
              <span dir="ltr" className="font-mono text-xs font-bold">
                QoS {option.value}
              </span>
              <span>{option.title}</span>
            </span>
          ),
          description: option.description,
          badge: option.recommended ? (
            <span className="rounded-md bg-accent3/15 px-1.5 py-0.5 text-[11px] font-semibold text-accent3">
              پیشنهادی
            </span>
          ) : undefined,
        }))}
      />
      <p className="text-xs leading-5 text-text-secondary sm:hidden">{activeOption.description}</p>
    </div>
  );
}
