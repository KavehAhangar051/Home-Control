"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { Button } from "@/components/ui/button";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { ChevronDown } from "@/components/ui/hugeicons-groups/shell";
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
  const channelsPanelId = useId();
  const [channelsOpen, setChannelsOpen] = useState(false);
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
          باید با پیشوند ثبت‌شده در فریمور ESP32 یکسان باشد.
        </p>
      </div>

      <div className="min-w-0 space-y-fluid-md @3xl/settings-card:col-span-7">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <Label htmlFor="mqtt-base-topic" className="text-sm font-bold text-text-primary">
              پیشوند تاپیک پایه
            </Label>
            <span className="text-xs text-text-secondary">
              بدون فاصله،{" "}
              <bdi dir="ltr" className="font-mono">
                +
              </bdi>{" "}
              یا{" "}
              <bdi dir="ltr" className="font-mono">
                #
              </bdi>
            </span>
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
            aria-describedby={errors.baseTopic ? "mqtt-base-topic-error" : undefined}
            value={baseTopic}
            onChange={(event) => setBaseTopic(event.target.value)}
            placeholder={MQTT_DEFAULT_SETTINGS.baseTopic}
            className={`h-11 bg-card-bg-solid font-mono text-base sm:text-sm ${
              errors.baseTopic
                ? "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25"
                : ""
            }`}
          />

          {errors.baseTopic && (
            <p
              id="mqtt-base-topic-error"
              role="alert"
              className="text-xs leading-5 text-destructive"
            >
              {errors.baseTopic}
            </p>
          )}

          {/* Collapsible Live Topic Channel Map */}
          <div className="min-w-0 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                aria-expanded={channelsOpen}
                aria-controls={channelsPanelId}
                onClick={() => setChannelsOpen((prev) => !prev)}
                className="inline-flex min-h-11 min-w-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-start text-xs font-semibold text-text-secondary transition-colors hover:bg-card-hover-bg hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
              >
                <ChevronDown
                  className={`size-4 shrink-0 motion-safe:transition-transform ${
                    channelsOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
                <span className="break-words">مشاهده کانال‌های تولیدشده (۳)</span>
              </button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void handleCopyBaseTopic()}
                className="min-h-11 shrink-0 gap-1.5 px-2.5 text-xs text-text-secondary hover:text-text-primary"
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

            <AutoHeight id={channelsPanelId} className="min-w-0">
              {channelsOpen && (
                <div className="mt-1.5 divide-y divide-border-color/60 border-y border-border-color/60">
                  {TOPIC_CHANNELS.map((channel) => (
                    <div
                      key={channel.suffix}
                      className="flex min-w-0 flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                    >
                      <span className="text-xs text-text-secondary">{channel.role}</span>
                      <code
                        dir="ltr"
                        className="max-w-full break-all font-mono text-xs leading-5 text-text-primary [overflow-wrap:anywhere]"
                      >{`${previewTopic}/${channel.suffix}`}</code>
                    </div>
                  ))}
                </div>
              )}
            </AutoHeight>
          </div>
        </div>

        <MqttQosSelector qos={qos} setQos={setQos} />
      </div>
    </section>
  );
}
