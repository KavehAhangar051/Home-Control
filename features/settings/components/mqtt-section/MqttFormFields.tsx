"use client";

import { useState } from "react";
import { View } from "@/components/animate-ui/icons/hugeicons/view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  detectBrokerPreset,
  getMqttConnectionWarnings,
  MQTT_BROKER_PRESETS,
  type MqttBrokerPreset,
  type MqttValidationErrors,
} from "./mqttValidation";

interface MqttFormFieldsProps {
  brokerWsUrl: string;
  setBrokerWsUrl: (val: string) => void;
  brokerHost: string;
  setBrokerHost: (val: string) => void;
  brokerPort: number;
  brokerPortInput: string;
  setBrokerPortInput: (val: string) => void;
  username: string;
  setUsername: (val: string) => void;
  password: string;
  setPassword: (val: string) => void;
  pageProtocol?: string;
  onApplyPreset: (preset: MqttBrokerPreset) => void;
  errors: MqttValidationErrors;
}

export function MqttFormFields({
  brokerWsUrl,
  setBrokerWsUrl,
  brokerHost,
  setBrokerHost,
  brokerPort,
  brokerPortInput,
  setBrokerPortInput,
  username,
  setUsername,
  password,
  setPassword,
  pageProtocol,
  onApplyPreset,
  errors,
}: MqttFormFieldsProps) {
  const [showPassword, setShowPassword] = useState(false);
  const activePresetId = detectBrokerPreset({ brokerWsUrl, brokerHost, brokerPort });

  const warnings = getMqttConnectionWarnings({
    brokerWsUrl,
    brokerPort,
    pageProtocol,
  });

  const trimmedWs = brokerWsUrl.trim().toLowerCase();

  const wsSecurityLabel = trimmedWs.startsWith("wss://")
    ? "wss:// رمزنگاری‌شده"
    : trimmedWs.startsWith("ws://")
      ? "ws:// بدون رمزنگاری"
      : "ws:// یا wss://";

  return (
    <section
      aria-labelledby="mqtt-broker-heading"
      className="grid grid-cols-1 gap-fluid-md text-start @3xl/settings-card:grid-cols-12"
    >
      <div className="min-w-0 space-y-fluid-sm @3xl/settings-card:col-span-5">
        <div className="space-y-1.5">
          <h2 id="mqtt-broker-heading" className="heading-panel">
            تنظیمات بروکر
          </h2>
          <p className="text-xs leading-5 text-text-secondary">
            مرورگر با WebSocket امن و برد ESP32 با MQTT/TLS به یک بروکر مشترک متصل می‌شوند.
          </p>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-semibold text-text-secondary">انتخاب سریع سرور</span>
          <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 @3xl/settings-card:grid-cols-1">
            {MQTT_BROKER_PRESETS.map((preset) => {
              const isActive = activePresetId === preset.id;

              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onApplyPreset(preset)}
                  className={`flex min-h-20 w-full min-w-0 cursor-pointer flex-col items-start justify-center gap-0.5 rounded-xl border px-3.5 py-2.5 text-start transition-[border-color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                    isActive
                      ? "border-accent3 bg-accent3/10"
                      : "border-border-color bg-bg-main hover:border-text-muted/50 hover:bg-card-hover-bg"
                  }`}
                >
                  <span className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs font-bold text-text-primary">
                    <span className="min-w-0 break-words">{preset.label}</span>
                    {isActive && (
                      <span className="shrink-0 text-xs font-semibold text-accent3">انتخاب‌شده</span>
                    )}
                  </span>
                  <span className="break-words text-xs leading-4 text-text-secondary">
                    {preset.summary}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="@container min-w-0 space-y-fluid-md @3xl/settings-card:col-span-7">
        {/* Dashboard WebSocket URL */}
        <div className="min-w-0 space-y-fluid-xs">
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-fluid-xs">
            <Label htmlFor="mqtt-broker-ws-url" className="text-sm font-bold text-text-primary">
              نشانی WebSocket مرورگر
            </Label>
            <span dir="ltr" className="shrink-0 font-mono text-xs text-text-secondary">
              {wsSecurityLabel}
            </span>
          </div>

          <Input
            id="mqtt-broker-ws-url"
            type="url"
            dir="ltr"
            autoComplete="url"
            autoCapitalize="none"
            spellCheck={false}
            required
            aria-invalid={Boolean(errors.brokerWsUrl) || undefined}
            aria-describedby={
              errors.brokerWsUrl ? "mqtt-broker-ws-url-error" : "mqtt-broker-ws-url-help"
            }
            value={brokerWsUrl}
            onChange={(event) => setBrokerWsUrl(event.target.value)}
            className={`h-11 bg-card-bg-solid font-mono text-base sm:text-sm ${
              errors.brokerWsUrl
                ? "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25"
                : ""
            }`}
            placeholder="wss://broker.mqtty.com:8884/mqtt"
          />

          <div className="min-h-6 pt-0.5">
            {errors.brokerWsUrl ? (
              <p
                id="mqtt-broker-ws-url-error"
                role="alert"
                className="text-xs leading-5 text-destructive"
              >
                {errors.brokerWsUrl}
              </p>
            ) : warnings.mixedContent ? (
              <p id="mqtt-broker-ws-url-help" className="text-xs leading-5 text-warning">
                این صفحه با HTTPS باز شده و مرورگر اتصال ws:// را مسدود می‌کند؛ برای اتصال مرورگر از
                wss:// استفاده کنید.
              </p>
            ) : warnings.missingWsPath ? (
              <p id="mqtt-broker-ws-url-help" className="text-xs leading-5 text-text-secondary">
                مسیر WebSocket وارد نشده است؛ بیشتر بروکرها مسیر{" "}
                <bdi dir="ltr" className="font-mono text-text-primary">
                  /mqtt
                </bdi>{" "}
                در انتهای نشانی لازم دارند.
              </p>
            ) : (
              <p id="mqtt-broker-ws-url-help" className="text-xs leading-5 text-text-secondary">
                داشبورد از این آدرس برای ارسال فرمان و دریافت وضعیت زنده استفاده می‌کند.
              </p>
            )}
          </div>
        </div>

        {/* ESP32 TCP Host & Port */}
        <div className="grid grid-cols-1 gap-x-5 gap-y-4 @md:grid-cols-[minmax(0,1fr)_9.5rem]">
          <div className="min-w-0 space-y-fluid-xs">
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-fluid-xs">
              <Label htmlFor="mqtt-broker-host" className="text-sm font-bold text-text-primary">
                میزبان TCP برای برد ESP32
              </Label>
            </div>

            <Input
              id="mqtt-broker-host"
              type="text"
              dir="ltr"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              aria-invalid={Boolean(errors.brokerHost) || undefined}
              aria-describedby={
                errors.brokerHost ? "mqtt-broker-host-error" : "mqtt-broker-host-help"
              }
              value={brokerHost}
              onChange={(event) => setBrokerHost(event.target.value)}
              className={`h-11 bg-card-bg-solid font-mono text-base sm:text-sm ${
                errors.brokerHost
                  ? "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25"
                  : ""
              }`}
              placeholder="broker.mqtty.com"
            />

            <div className="min-h-6 pt-0.5">
              {errors.brokerHost ? (
                <p
                  id="mqtt-broker-host-error"
                  role="alert"
                  className="text-xs leading-5 text-destructive"
                >
                  {errors.brokerHost}
                </p>
              ) : (
                <p id="mqtt-broker-host-help" className="text-xs leading-5 text-text-secondary">
                  نام دامنه یا IP بروکر بدون پیشوند پروتکل و شماره پورت.
                </p>
              )}
            </div>
          </div>

          <div className="min-w-0 space-y-fluid-xs">
            <div className="flex min-h-8 items-center justify-between gap-2">
              <Label htmlFor="mqtt-broker-port" className="text-sm font-bold text-text-primary">
                پورت TCP
              </Label>
              <span dir="ltr" className="font-mono text-xs tabular-nums text-text-secondary">
                1–65535
              </span>
            </div>

            <Input
              id="mqtt-broker-port"
              type="text"
              inputMode="numeric"
              dir="ltr"
              autoComplete="off"
              required
              aria-invalid={Boolean(errors.brokerPort) || undefined}
              aria-describedby={
                errors.brokerPort ? "mqtt-broker-port-error" : "mqtt-broker-port-help"
              }
              value={brokerPortInput}
              onChange={(event) => setBrokerPortInput(event.target.value)}
              className={`h-11 bg-card-bg-solid font-mono text-base tabular-nums sm:text-sm ${
                errors.brokerPort
                  ? "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25"
                  : ""
              }`}
              placeholder="8883"
            />

            <div className="min-h-6 pt-0.5">
              {errors.brokerPort ? (
                <p
                  id="mqtt-broker-port-error"
                  role="alert"
                  className="text-xs leading-5 text-destructive"
                >
                  {errors.brokerPort}
                </p>
              ) : warnings.insecureTcpPort ? (
                <p id="mqtt-broker-port-help" className="text-xs leading-5 text-warning">
                  پورت ۱۸۸۳ رمزنگاری‌نشده است؛ برای اتصال امن از پورت ۸۸۸۳ با TLS استفاده کنید.
                </p>
              ) : warnings.tlsTcpPort ? (
                <p id="mqtt-broker-port-help" className="text-xs leading-5 text-text-secondary">
                  پورت ۸۸۸۳ برای اتصال TCP رمزنگاری‌شده با TLS استفاده می‌شود.
                </p>
              ) : (
                <p id="mqtt-broker-port-help" className="text-xs leading-5 text-text-secondary">
                  پورت TCP باید با تنظیمات امنیتی بروکر هماهنگ باشد.
                </p>
              )}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-fluid-sm @md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="mqtt-username" className="text-sm font-bold text-text-primary">
              نام کاربری Credential
            </Label>
            <Input
              id="mqtt-username"
              type="text"
              dir="ltr"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="h-11 bg-card-bg-solid font-mono text-base sm:text-sm"
              placeholder="mq-…"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="mqtt-password" className="text-sm font-bold text-text-primary">
              رمز عبور Credential
            </Label>
            <div className="relative" dir="ltr">
              <Input
                id="mqtt-password"
                type={showPassword ? "text" : "password"}
                dir="ltr"
                autoComplete="new-password"
                spellCheck={false}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-11 bg-card-bg-solid pe-12 font-mono text-base sm:text-sm"
                placeholder="••••••••••••"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
                aria-pressed={showPassword}
                className="absolute inset-y-0 end-0 my-auto h-11 w-11 rounded-s-none text-text-secondary hover:bg-transparent hover:text-text-primary"
              >
                <span className="relative grid place-items-center" aria-hidden="true">
                  <View className="size-4" />
                  {!showPassword && (
                    <span className="absolute inset-x-1 top-1/2 h-px rotate-45 bg-current" />
                  )}
                </span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
