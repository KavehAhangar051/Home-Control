"use client";

import { type FormEvent, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Save } from "@/components/ui/hugeicons-groups/controls";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import {
  getMqttSettings,
  isCloudflareEnabled,
  persistStoreConfigToCloudflare,
  reconnectMqtt,
  useIoTStore,
} from "@/features/iot";
import { soundManager } from "@/lib/audio";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { writeKvSync } from "@/lib/localDb/indexedKv";
import { MqttFormFields } from "./MqttFormFields";
import { MqttMessagingFields } from "./MqttMessagingFields";
import { MqttOverview } from "./MqttOverview";
import {
  MQTT_DEFAULT_SETTINGS,
  type MqttBrokerPreset,
  type MqttDraftValues,
  type MqttValidationErrors,
  parseMqttPortInput,
  validateMqttSettings,
} from "./mqttValidation";
import { useMqttConnectionStatus } from "./useMqttConnectionStatus";

type MqttLocalOverrides = {
  brokerWsUrl?: string;
  brokerHost?: string;
  brokerPortInput?: string;
  baseTopic?: string;
  qos?: 0 | 1 | 2;
  username?: string;
  password?: string;
};

const subscribeMqttDefaults = () => () => {};
const getServerMqttSettingsSnapshot = () => "";

interface ParsedMqttDefaults {
  brokerUrl: string;
  baseTopic: string;
  qos: 0 | 1 | 2;
  username: string;
  password: string;
  pageProtocol: string;
}

function getClientMqttSettingsSnapshot(): string {
  const settings = getMqttSettings();

  return JSON.stringify({
    brokerUrl: settings.brokerUrl,
    baseTopic: settings.baseTopic,
    qos: settings.qos,
    username: settings.username,
    password: settings.password,
    pageProtocol: typeof window !== "undefined" ? window.location.protocol : "",
  });
}

function resolveSavedMqttValues(
  mqttConfig: ReturnType<typeof useIoTStore.getState>["mqttConfig"],
  initialSettings: ParsedMqttDefaults | null,
): MqttDraftValues {
  return {
    brokerWsUrl: mqttConfig?.broker_ws_url ?? initialSettings?.brokerUrl ?? "",
    brokerHost: mqttConfig?.broker_host ?? (initialSettings ? "broker.mqtty.com" : ""),
    brokerPort: mqttConfig?.broker_port ?? 8883,
    baseTopic: mqttConfig?.base_topic ?? initialSettings?.baseTopic ?? "",
    qos: mqttConfig?.qos ?? initialSettings?.qos ?? 1,
    username: mqttConfig?.username ?? initialSettings?.username ?? "",
    password: mqttConfig?.password ?? initialSettings?.password ?? "",
  };
}

function focusFirstInvalidField(errors: MqttValidationErrors): void {
  const fieldOrder: Array<keyof MqttValidationErrors> = [
    "brokerWsUrl",
    "brokerHost",
    "brokerPort",
    "baseTopic",
  ];

  const fieldIds: Record<keyof MqttValidationErrors, string> = {
    brokerWsUrl: "mqtt-broker-ws-url",
    brokerHost: "mqtt-broker-host",
    brokerPort: "mqtt-broker-port",
    baseTopic: "mqtt-base-topic",
  };

  const firstInvalidField = fieldOrder.find((field) => errors[field]);

  if (firstInvalidField) {
    document.getElementById(fieldIds[firstInvalidField])?.focus();
  }
}

export default function MqttSection() {
  const settingsJson = useSyncExternalStore(
    subscribeMqttDefaults,
    getClientMqttSettingsSnapshot,
    getServerMqttSettingsSnapshot,
  );

  // SAFETY: settingsJson is produced by getClientMqttSettingsSnapshot
  const initialSettings = settingsJson ? (JSON.parse(settingsJson) as ParsedMqttDefaults) : null;

  const mqttConfig = useIoTStore((state) => state.mqttConfig);
  const setMqttConfig = useIoTStore((state) => state.setMqttConfig);
  const showToast = useIoTStore((state) => state.showToast);
  const isEsp32Online = useIoTStore((state) => state.isLocal);
  const isLocalWebSocketConnected = useIoTStore((state) => state.isLocalWebSocketConnected);
  const hasReceivedMqttStatus = useIoTStore((state) => state.hasReceivedMqttStatus);
  const esp32Ip = useIoTStore((state) => state.localIp);
  const { status: brokerStatus, retry: retryBrokerConnection } = useMqttConnectionStatus();

  const [overrides, setOverrides] = useState<MqttLocalOverrides>({});
  const [validationErrors, setValidationErrors] = useState<MqttValidationErrors>({});
  const [isSaving, setIsSaving] = useState(false);

  const savedValues = resolveSavedMqttValues(mqttConfig, initialSettings);

  const brokerWsUrl = overrides.brokerWsUrl ?? savedValues.brokerWsUrl;
  const brokerHost = overrides.brokerHost ?? savedValues.brokerHost;
  const brokerPortInput = overrides.brokerPortInput ?? String(savedValues.brokerPort);
  const brokerPort = parseMqttPortInput(brokerPortInput);
  const baseTopic = overrides.baseTopic ?? savedValues.baseTopic;
  const qos = overrides.qos ?? savedValues.qos;
  const username = overrides.username ?? savedValues.username;
  const password = overrides.password ?? savedValues.password;

  const isDirty =
    brokerWsUrl !== savedValues.brokerWsUrl ||
    brokerHost !== savedValues.brokerHost ||
    parseMqttPortInput(brokerPortInput) !== savedValues.brokerPort ||
    baseTopic !== savedValues.baseTopic ||
    qos !== savedValues.qos ||
    username !== savedValues.username ||
    password !== savedValues.password;

  const isDefaultSettings =
    brokerWsUrl.trim() === MQTT_DEFAULT_SETTINGS.brokerWsUrl &&
    brokerHost.trim() === MQTT_DEFAULT_SETTINGS.brokerHost &&
    brokerPort === MQTT_DEFAULT_SETTINGS.brokerPort &&
    baseTopic.trim() === MQTT_DEFAULT_SETTINGS.baseTopic &&
    qos === MQTT_DEFAULT_SETTINGS.qos &&
    username === MQTT_DEFAULT_SETTINGS.username &&
    password === MQTT_DEFAULT_SETTINGS.password;

  const clearValidationError = (field: keyof MqttValidationErrors) => {
    setValidationErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];

      return next;
    });
  };

  const setBrokerWsUrl = (val: string) => {
    clearValidationError("brokerWsUrl");
    setOverrides((prev) => ({ ...prev, brokerWsUrl: val }));
  };

  const setBrokerHost = (val: string) => {
    clearValidationError("brokerHost");
    setOverrides((prev) => ({ ...prev, brokerHost: val }));
  };

  const setBrokerPortInput = (val: string) => {
    clearValidationError("brokerPort");
    setOverrides((prev) => ({ ...prev, brokerPortInput: val }));
  };

  const setBaseTopic = (val: string) => {
    clearValidationError("baseTopic");
    setOverrides((prev) => ({ ...prev, baseTopic: val }));
  };

  const setQos = (val: 0 | 1 | 2) => {
    setOverrides((prev) => ({ ...prev, qos: val }));
  };

  const setUsername = (val: string) => setOverrides((prev) => ({ ...prev, username: val }));
  const setPassword = (val: string) => setOverrides((prev) => ({ ...prev, password: val }));

  const applyPreset = (preset: MqttBrokerPreset) => {
    soundManager.playClick();
    setValidationErrors((prev) => {
      const { brokerWsUrl: _w, brokerHost: _h, brokerPort: _p, ...rest } = prev;
      return rest;
    });
    setOverrides((prev) => ({
      ...prev,
      brokerWsUrl: preset.brokerWsUrl,
      brokerHost: preset.brokerHost,
      brokerPortInput: String(preset.brokerPort),
    }));
  };

  const resetToDefaults = () => {
    soundManager.playClick();
    setValidationErrors({});
    setOverrides({
      brokerWsUrl: MQTT_DEFAULT_SETTINGS.brokerWsUrl,
      brokerHost: MQTT_DEFAULT_SETTINGS.brokerHost,
      brokerPortInput: String(MQTT_DEFAULT_SETTINGS.brokerPort),
      baseTopic: MQTT_DEFAULT_SETTINGS.baseTopic,
      qos: MQTT_DEFAULT_SETTINGS.qos,
      username: MQTT_DEFAULT_SETTINGS.username,
      password: MQTT_DEFAULT_SETTINGS.password,
    });
  };

  const revertUnsavedChanges = () => {
    soundManager.playClick();
    setOverrides({});
    setValidationErrors({});
  };

  const handleSaveAndReconnect = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (isSaving) return;

    const errors = validateMqttSettings({
      brokerWsUrl,
      brokerHost,
      brokerPort,
      baseTopic,
    });

    setValidationErrors(errors);

    if (Object.keys(errors).length > 0) {
      focusFirstInvalidField(errors);

      return;
    }

    setIsSaving(true);
    soundManager.playClick();

    const trimmedWsUrl = brokerWsUrl.trim();
    const trimmedHost = brokerHost.trim();
    const trimmedTopic = baseTopic.trim();

    try {
      void writeKvSync(STORAGE_KEYS.MQTT_BROKER_URL, trimmedWsUrl);
      void writeKvSync(STORAGE_KEYS.MQTT_BASE_TOPIC, trimmedTopic);
      void writeKvSync(STORAGE_KEYS.MQTT_QOS, qos.toString());

      const newMqttConfig = {
        broker_ws_url: trimmedWsUrl,
        broker_host: trimmedHost,
        broker_port: brokerPort,
        base_topic: trimmedTopic,
        qos,
        username: username.trim(),
        password,
      };

      setMqttConfig(newMqttConfig);
      reconnectMqtt();

      if (!isCloudflareEnabled()) {
        setOverrides({});
        showToast("تنظیمات MQTT ذخیره و اتصال مجدد برقرار شد.", "success");

        return;
      }

      const { result } = await persistStoreConfigToCloudflare({
        overrides: { mqttConfig: newMqttConfig },
      });

      if (result.success) {
        setOverrides({});
        showToast("تنظیمات MQTT ذخیره و اتصال مجدد برقرار شد.", "success");
      } else {
        showToast("تنظیمات در داشبورد اعمال شد، اما ذخیره در کلودفلر انجام نشد.", "error");
      }
    } catch (error) {
      console.error("Failed to save MQTT settings to cloud", error);
      showToast("خطا در ارتباط با سرور کلودفلر", "error");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-w-0 space-y-fluid-sm">
      <MqttOverview
        brokerStatus={brokerStatus}
        isEsp32Online={isEsp32Online}
        isLocalWebSocketConnected={isLocalWebSocketConnected}
        hasReceivedMqttStatus={hasReceivedMqttStatus}
        esp32Ip={esp32Ip}
        activeBrokerWsUrl={savedValues.brokerWsUrl}
        activeBrokerHost={savedValues.brokerHost}
        activeBrokerPort={savedValues.brokerPort}
        onReconnect={retryBrokerConnection}
      />

      <form
        onSubmit={handleSaveAndReconnect}
        noValidate
        className="space-y-fluid-sm border-t border-border-color/70 pt-fluid-sm"
      >
        <MqttFormFields
          brokerWsUrl={brokerWsUrl}
          setBrokerWsUrl={setBrokerWsUrl}
          brokerHost={brokerHost}
          setBrokerHost={setBrokerHost}
          brokerPort={brokerPort}
          brokerPortInput={brokerPortInput}
          setBrokerPortInput={setBrokerPortInput}
          username={username}
          setUsername={setUsername}
          password={password}
          setPassword={setPassword}
          {...(initialSettings?.pageProtocol !== undefined
            ? { pageProtocol: initialSettings.pageProtocol }
            : {})}
          onApplyPreset={applyPreset}
          errors={validationErrors}
        />

        <MqttMessagingFields
          baseTopic={baseTopic}
          setBaseTopic={setBaseTopic}
          qos={qos}
          setQos={setQos}
          errors={validationErrors}
        />

        <div
          className={`flex flex-col gap-fluid-sm border-t border-border-color/70 pt-fluid-sm text-start sm:flex-row sm:items-center ${
            isDirty ? "sm:justify-between" : "sm:justify-end"
          }`}
        >
          {isDirty && (
            <p role="status" aria-live="polite" className="text-xs font-semibold text-warning">
              تغییرات ذخیره نشده است.
            </p>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Button
              type="submit"
              disabled={isSaving}
              aria-busy={isSaving}
              variant="accent"
              className="min-h-11 w-full min-w-0 whitespace-normal px-5 text-center font-bold sm:w-auto sm:whitespace-nowrap"
            >
              {isSaving ? (
                <>
                  <RefreshCw
                    className="size-4 shrink-0 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  در حال ذخیره و اتصال…
                </>
              ) : (
                <>
                  <Save className="size-4 shrink-0" aria-hidden="true" />
                  ذخیره و اتصال مجدد
                </>
              )}
            </Button>

            {(!isDefaultSettings || isDirty) && (
              <div
                className={`grid gap-2 sm:flex sm:items-center ${
                  !isDefaultSettings && isDirty
                    ? "grid-cols-1 min-[380px]:grid-cols-2"
                    : "grid-cols-1"
                }`}
              >
                {!isDefaultSettings && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={resetToDefaults}
                    disabled={isSaving}
                    className="min-h-11 w-full min-w-0 whitespace-normal text-center text-text-secondary hover:text-text-primary sm:w-auto sm:whitespace-nowrap"
                  >
                    پیش‌فرض mqtty
                  </Button>
                )}

                {isDirty && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={revertUnsavedChanges}
                    disabled={isSaving}
                    className="min-h-11 w-full min-w-0 whitespace-normal text-center sm:w-auto sm:whitespace-nowrap"
                  >
                    بازگردانی تغییرات
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
