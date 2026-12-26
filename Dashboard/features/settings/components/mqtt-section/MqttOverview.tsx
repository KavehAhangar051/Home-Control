"use client";

import { TextScramble } from "@/components/motion/text-scramble";
import { TextShimmer } from "@/components/motion/text-shimmer";
import { Button } from "@/components/ui/button";
import { Cpu } from "@/components/ui/hugeicons-groups/controls";
import { CheckCircle, RefreshCw, XCircle } from "@/components/ui/hugeicons-groups/shell";
import type { MqttBrokerConnectionStatus } from "./useMqttConnectionStatus";

interface MqttOverviewProps {
  brokerStatus: MqttBrokerConnectionStatus;
  isEsp32Online: boolean;
  isLocalWebSocketConnected: boolean;
  hasReceivedMqttStatus: boolean;
  esp32Ip: string | null;
  activeBrokerWsUrl: string;
  activeBrokerHost: string;
  activeBrokerPort: number;
  onReconnect: () => void;
}

const BROKER_STATE_VIEW: Record<
  MqttBrokerConnectionStatus,
  {
    title: string;
    detail: string;
    toneClass: string;
    isPending: boolean;
    isHealthy: boolean;
  }
> = {
  connected: {
    title: "متصل به بروکر",
    detail: "کانال WebSocket داشبورد برقرار است.",
    toneClass: "text-success",
    isPending: false,
    isHealthy: true,
  },
  connecting: {
    title: "در حال اتصال…",
    detail: "در حال برقراری ارتباط با بروکر.",
    toneClass: "text-warning",
    isPending: true,
    isHealthy: false,
  },
  reconnecting: {
    title: "در حال تلاش مجدد…",
    detail: "ارتباط موقتاً قطع شده و دوباره برقرار می‌شود.",
    toneClass: "text-warning",
    isPending: true,
    isHealthy: false,
  },
  disconnected: {
    title: "ارتباط قطع است",
    detail: "اتصال به بروکر برقرار نیست.",
    toneClass: "text-destructive",
    isPending: false,
    isHealthy: false,
  },
  error: {
    title: "خطا در اتصال",
    detail: "امکان اتصال به نشانی WebSocket فعلی وجود ندارد.",
    toneClass: "text-destructive",
    isPending: false,
    isHealthy: false,
  },
};

export function MqttOverview({
  brokerStatus,
  isEsp32Online,
  isLocalWebSocketConnected,
  hasReceivedMqttStatus,
  esp32Ip,
  activeBrokerWsUrl,
  activeBrokerHost,
  activeBrokerPort,
  onReconnect,
}: MqttOverviewProps) {
  const brokerView = isLocalWebSocketConnected
    ? {
        title: "متوقف (اتصال محلی فعال)",
        detail: "اپلیکیشن و برد در یک شبکه هستند؛ پیام‌ها از طریق WebSocket محلی ارسال می‌شوند.",
        toneClass: "text-success",
        isPending: false,
        isHealthy: true,
      }
    : BROKER_STATE_VIEW[brokerStatus];

  const isBrokerConnected = brokerStatus === "connected";

  const canRetry =
    !isLocalWebSocketConnected && (brokerStatus === "disconnected" || brokerStatus === "error");

  let espTitle = "منتظر اتصال به بروکر";
  let espDetail = "پس از برقراری ارتباط داشبورد با بروکر بررسی می‌شود.";
  let espToneClass = "text-text-secondary";

  if (isLocalWebSocketConnected) {
    espTitle = "متصل از طریق WebSocket محلی";
    espDetail = esp32Ip
      ? `ارتباط مستقیم در شبکه محلی: ${esp32Ip}`
      : "ارتباط مستقیم محلی با ESP32 برقرار است.";
    espToneClass = "text-success";
  } else if (isBrokerConnected && !hasReceivedMqttStatus) {
    espTitle = "در انتظار پاسخ برد";
    espDetail = "هنوز پیامی روی تاپیک Status دریافت نشده است.";
    espToneClass = "text-warning";
  } else if (isBrokerConnected && hasReceivedMqttStatus && isEsp32Online) {
    espTitle = "برد آنلاین است";
    espDetail = esp32Ip ? `نشانی محلی: ${esp32Ip}` : "ارتباط ESP32 با بروکر برقرار است.";
    espToneClass = "text-success";
  } else if (isBrokerConnected && hasReceivedMqttStatus && !isEsp32Online) {
    espTitle = "برد آفلاین است";
    espDetail = "ESP32 به بروکر وصل نیست یا تغذیهٔ آن قطع شده است.";
    espToneClass = "text-destructive";
  }

  return (
    <section
      aria-labelledby="mqtt-live-status-heading"
      className="grid grid-cols-1 gap-fluid-md text-start @3xl/settings-card:grid-cols-12"
    >
      <div className="min-w-0 space-y-fluid-unit @3xl/settings-card:col-span-5">
        <h2 id="mqtt-live-status-heading" className="heading-panel">
          وضعیت زنده ارتباط
        </h2>
        <p className="text-xs leading-5 text-text-secondary">
          ارتباط مرورگر و برد ESP32 به‌صورت مجزا با بروکر بررسی می‌شود تا علت قطعی سریع مشخص شود.
        </p>
      </div>

      <div className="min-w-0 @3xl/settings-card:col-span-7">
        <div role="status" aria-live="polite" className="sr-only">
          وضعیت بروکر: {brokerView.title}. وضعیت دستگاه: {espTitle}.
        </div>

        <div className="divide-y divide-border-color/70 rounded-xl border border-border-color/80 bg-bg-main/60">
          {/* Browser -> Broker WebSocket */}
          <div className="flex flex-col items-stretch gap-fluid-xs p-fluid-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <div className={`mt-0.5 shrink-0 ${brokerView.toneClass}`}>
                {brokerView.isPending ? (
                  <RefreshCw
                    className="size-5 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : brokerView.isHealthy ? (
                  <CheckCircle className="size-5" aria-hidden="true" />
                ) : (
                  <XCircle className="size-5" aria-hidden="true" />
                )}
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-xs font-medium text-text-secondary">
                    داشبورد ← بروکر (WebSocket):
                  </span>
                  <span className={`text-sm font-bold ${brokerView.toneClass}`}>
                    {brokerView.isPending ? (
                      <TextShimmer tone="warning" duration={1.7}>
                        {brokerView.title}
                      </TextShimmer>
                    ) : (
                      brokerView.title
                    )}
                  </span>
                </div>
                <p className="text-xs text-text-secondary">{brokerView.detail}</p>
                {activeBrokerWsUrl && (
                  <p className="max-w-full break-all font-mono text-xs leading-5 text-text-muted [overflow-wrap:anywhere]">
                    <bdi dir="ltr" className="break-all">
                      <TextScramble text={activeBrokerWsUrl} />
                    </bdi>
                  </p>
                )}
              </div>
            </div>

            {canRetry && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onReconnect}
                className="min-h-11 w-full shrink-0 gap-1.5 sm:w-auto"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                تلاش مجدد
              </Button>
            )}
          </div>

          {/* ESP32 -> Broker TCP */}
          <div className="flex flex-wrap items-center justify-between gap-fluid-xs p-fluid-sm">
            <div className="flex min-w-0 items-start gap-3">
              <div className={`mt-0.5 shrink-0 ${espToneClass}`}>
                <Cpu className="size-5" aria-hidden="true" />
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-xs font-medium text-text-secondary">
                    برد ESP32 ← بروکر (TCP):
                  </span>
                  <span className={`text-sm font-bold ${espToneClass}`}>
                    {isBrokerConnected && !hasReceivedMqttStatus ? (
                      <TextShimmer tone="warning" duration={2.0}>
                        {espTitle}
                      </TextShimmer>
                    ) : (
                      espTitle
                    )}
                  </span>
                </div>
                <p className="text-xs text-text-secondary">
                  {(isLocalWebSocketConnected ||
                    (isBrokerConnected && hasReceivedMqttStatus && isEsp32Online)) &&
                  esp32Ip ? (
                    <>
                      آدرس محلی برد:{" "}
                      <bdi dir="ltr" className="font-mono tabular-nums text-text-primary">
                        <TextScramble text={esp32Ip} />
                      </bdi>
                    </>
                  ) : (
                    espDetail
                  )}
                </p>
                {activeBrokerHost && (
                  <p className="break-all font-mono text-xs leading-5 tabular-nums text-text-muted">
                    <bdi dir="ltr" className="break-all">
                      <TextScramble text={`${activeBrokerHost}:${activeBrokerPort}`} />
                    </bdi>
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
