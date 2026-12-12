"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MqttQosSelector } from "./MqttQosSelector";
import { MQTT_DEFAULT_SETTINGS, type MqttValidationErrors } from "./mqttValidation";

interface MqttMessagingFieldsProps {
  baseTopic: string;
  setBaseTopic: (val: string) => void;
  qos: 0 | 1 | 2;
  setQos: (val: 0 | 1 | 2) => void;
  errors: MqttValidationErrors;
}

const TOPIC_CHANNELS = [
  { suffix: "Command", role: "ارسال فرمان از داشبورد به برد" },
  { suffix: "State", role: "گزارش وضعیت پایه‌ها و سنسورها" },
  { suffix: "Status", role: "اعلام آنلاین یا آفلاین شدن برد" },
] as const;

export function MqttMessagingFields({
  baseTopic,
  setBaseTopic,
  qos,
  setQos,
  errors,
}: MqttMessagingFieldsProps) {
  const [copiedTopic, setCopiedTopic] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const previewTopic = baseTopic.trim() || MQTT_DEFAULT_SETTINGS.baseTopic;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyBaseTopic = async () => {
    if (!navigator.clipboard?.writeText) return;

    try {
      await navigator.clipboard.writeText(previewTopic);
      setCopiedTopic(true);

      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }

      copyTimerRef.current = window.setTimeout(() => {
        setCopiedTopic(false);
        copyTimerRef.current = null;
      }, 1500);
    } catch {
      // Clipboard write may be blocked in restricted contexts
    }
  };

  return (
    <section
      aria-labelledby="mqtt-messaging-heading"
      className="grid grid-cols-1 gap-fluid-md border-t border-border-color/70 pt-fluid-sm text-start @3xl/settings-card:grid-cols-12"
    >
      <div className="min-w-0 space-y-fluid-unit @3xl/settings-card:col-span-5">
        <h2 id="mqtt-messaging-heading" className="heading-panel">
          تاپیک و تحویل پیام
        </h2>
        <p className="text-xs leading-5 text-text-secondary">
          پیشوند تاپیک باید با مقدار ثبت‌شده در فریمور ESP32 یکسان باشد تا فرمان‌ها و وضعیت پایه‌ها
          درست دریافت شوند.
        </p>
      </div>

      <div className="min-w-0 space-y-fluid-md @3xl/settings-card:col-span-7">
        <div className="min-w-0 space-y-fluid-xs">
          <div className="flex flex-col items-start gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <Label htmlFor="mqtt-base-topic" className="text-sm font-bold text-text-primary">
              پیشوند تاپیک پایه
            </Label>
            <span className="shrink-0 text-xs text-text-secondary">بدون فاصله، + یا #</span>
          </div>

          <Input
            id="mqtt-base-topic"
            type="text"
            dir="ltr"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
            aria-invalid={Boolean(errors.baseTopic) || undefined}
            aria-describedby={errors.baseTopic ? "mqtt-base-topic-error" : "mqtt-base-topic-help"}
            value={baseTopic}
            onChange={(event) => setBaseTopic(event.target.value)}
            placeholder={MQTT_DEFAULT_SETTINGS.baseTopic}
            className={`h-11 bg-card-bg-solid font-mono text-base sm:text-sm ${
              errors.baseTopic
                ? "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25"
                : ""
            }`}
          />

          <div className="min-h-6 pt-0.5">
            {errors.baseTopic ? (
              <p
                id="mqtt-base-topic-error"
                role="alert"
                className="text-xs leading-5 text-destructive"
              >
                {errors.baseTopic}
              </p>
            ) : (
              <p id="mqtt-base-topic-help" className="text-xs leading-5 text-text-secondary">
                سه کانال زیر به‌طور خودکار زیر این پیشوند ساخته می‌شوند.
              </p>
            )}
          </div>

          {/* Live Topic Channel Map */}
          <div className="pt-2">
            <div className="mb-2 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-xs font-semibold text-text-secondary">
                کانال‌های فعال با این پیشوند
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void handleCopyBaseTopic()}
                className="min-h-11 w-full gap-1.5 px-2.5 text-xs text-text-secondary hover:text-text-primary sm:w-auto"
              >
                {copiedTopic ? (
                  <>
                    <Check className="size-3.5 text-success" aria-hidden="true" />
                    <span className="text-success">کپی شد</span>
                  </>
                ) : (
                  <span>کپی پیشوند</span>
                )}
              </Button>
            </div>

            <div className="divide-y divide-border-color/60 border-y border-border-color/60">
              {TOPIC_CHANNELS.map((channel) => (
                <div
                  key={channel.suffix}
                  className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <span className="text-xs text-text-secondary">{channel.role}</span>
                  <code
                    dir="ltr"
                    className="truncate font-mono text-xs text-text-primary"
                  >{`${previewTopic}/${channel.suffix}`}</code>
                </div>
              ))}
            </div>
          </div>
        </div>

        <MqttQosSelector qos={qos} setQos={setQos} />
      </div>
    </section>
  );
}
