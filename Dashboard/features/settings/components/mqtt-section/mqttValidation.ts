import { toAsciiDigits } from "@/lib/persianText";

export interface MqttValidationErrors {
  brokerWsUrl?: string;
  brokerHost?: string;
  brokerPort?: string;
  baseTopic?: string;
}

export interface MqttDraftValues {
  brokerWsUrl: string;
  brokerHost: string;
  brokerPort: number;
  baseTopic: string;
  qos: 0 | 1 | 2;
  username: string;
  password: string;
}

export interface MqttBrokerPreset {
  id: "mqtty" | "emqx" | "hivemq" | "local";
  label: string;
  summary: string;
  brokerWsUrl: string;
  brokerHost: string;
  brokerPort: number;
}

export const MQTT_DEFAULT_SETTINGS: MqttDraftValues = {
  brokerWsUrl: "wss://broker.mqtty.com:8884/mqtt",
  brokerHost: "broker.mqtty.com",
  brokerPort: 8883,
  baseTopic: "KamyarIoT/Achaemenid",
  qos: 1,
  username: "",
  password: "",
};

export const MQTT_BROKER_PRESETS: readonly MqttBrokerPreset[] = [
  {
    id: "mqtty",
    label: "mqtty",
    summary: "بروکر اختصاصی پروژه با MQTT/TLS و WebSocket امن",
    brokerWsUrl: "wss://broker.mqtty.com:8884/mqtt",
    brokerHost: "broker.mqtty.com",
    brokerPort: 8883,
  },
  {
    id: "emqx",
    label: "EMQX عمومی",
    summary: "بروکر ابری سریع با پشتیبانی TLS",
    brokerWsUrl: "wss://broker.emqx.io:8084/mqtt",
    brokerHost: "broker.emqx.io",
    brokerPort: 8883,
  },
  {
    id: "hivemq",
    label: "HiveMQ عمومی",
    summary: "WebSocket امن روی پورت ۸۸۸۴؛ پورت TCP جداگانه است",
    brokerWsUrl: "wss://broker.hivemq.com:8884/mqtt",
    brokerHost: "broker.hivemq.com",
    brokerPort: 8883,
  },
  {
    id: "local",
    label: "سرور محلی",
    summary: "بروکر محلی با TLS و WebSocket امن",
    brokerWsUrl: "wss://192.168.1.100:9002/mqtt",
    brokerHost: "192.168.1.100",
    brokerPort: 8883,
  },
];

const PRIVATE_HOST_REGEX =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|.*\.local)$/i;

export function detectBrokerPreset(fields: {
  brokerWsUrl: string;
  brokerHost: string;
  brokerPort: number;
}): MqttBrokerPreset["id"] | null {
  const ws = fields.brokerWsUrl.trim().toLowerCase();
  const host = fields.brokerHost.trim().toLowerCase();

  for (const preset of MQTT_BROKER_PRESETS) {
    if (preset.id === "local") continue;

    if (
      ws === preset.brokerWsUrl.toLowerCase() &&
      host === preset.brokerHost.toLowerCase() &&
      fields.brokerPort === preset.brokerPort
    ) {
      return preset.id;
    }
  }

  if (PRIVATE_HOST_REGEX.test(host) || ws.startsWith("ws://")) {
    return "local";
  }

  return null;
}

export function parseMqttPortInput(rawValue: string): number {
  const normalized = toAsciiDigits(rawValue).trim();

  if (!/^\d+$/.test(normalized)) {
    return Number.NaN;
  }

  return Number.parseInt(normalized, 10);
}

export interface MqttConnectionWarnings {
  mixedContent: boolean;
  missingWsPath: boolean;
  insecureTcpPort: boolean;
  tlsTcpPort: boolean;
}

export function getMqttConnectionWarnings(fields: {
  brokerWsUrl: string;
  brokerPort: number;
  pageProtocol?: string;
}): MqttConnectionWarnings {
  const trimmedWs = fields.brokerWsUrl.trim();
  let missingWsPath = false;
  let isInsecureWs = false;

  if (trimmedWs) {
    try {
      const parsed = new URL(trimmedWs);

      if (parsed.protocol === "ws:" || parsed.protocol === "wss:") {
        isInsecureWs = parsed.protocol === "ws:";
        missingWsPath = parsed.pathname === "/" || parsed.pathname === "";
      }
    } catch {
      // Malformed URLs are handled by validation errors
    }
  }

  return {
    mixedContent: fields.pageProtocol === "https:" && isInsecureWs,
    missingWsPath,
    insecureTcpPort: fields.brokerPort === 1883,
    tlsTcpPort: fields.brokerPort === 8883,
  };
}

function validateMqttConnectionFields(fields: {
  brokerWsUrl: string;
  brokerHost: string;
  brokerPort: number;
}): MqttValidationErrors {
  const errors: MqttValidationErrors = {};
  const trimmedWs = fields.brokerWsUrl.trim();
  const trimmedHost = fields.brokerHost.trim();
  const port = fields.brokerPort;

  if (!trimmedWs) {
    errors.brokerWsUrl = "نشانی WebSocket را وارد کنید؛ مثال: wss://broker.emqx.io:8084/mqtt";
  } else {
    try {
      const parsed = new URL(trimmedWs);

      if ((parsed.protocol !== "ws:" && parsed.protocol !== "wss:") || !parsed.hostname) {
        errors.brokerWsUrl =
          "نشانی باید با ws:// یا wss:// شروع شود و نام دامنه یا IP معتبر داشته باشد.";
      }
    } catch {
      errors.brokerWsUrl = "ساختار نشانی درست نیست؛ نمونهٔ معتبر: wss://broker.mqtty.com:8884/mqtt";
    }
  }

  if (!trimmedHost) {
    errors.brokerHost = "نام دامنه یا آدرس IP سرور MQTT را وارد کنید.";
  } else if (/\s/.test(trimmedHost) || trimmedHost.includes("://") || trimmedHost.includes("/")) {
    errors.brokerHost = "فقط نام دامنه یا آدرس IP را بدون پیشوند پروتکل و مسیر وارد کنید.";
  }

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.brokerPort = "پورت TCP باید عددی بین ۱ تا ۶۵۵۳۵ باشد (برای mqtty برابر ۸۸۸۳).";
  }

  return errors;
}

function validateMqttMessageFields(baseTopic: string): MqttValidationErrors {
  const errors: MqttValidationErrors = {};
  const trimmedTopic = baseTopic.trim();

  if (!trimmedTopic) {
    errors.baseTopic = "پیشوند تاپیک پایه را وارد کنید؛ برای نمونه KamyarIoT/Achaemenid";
  } else if (
    /\s/.test(trimmedTopic) ||
    trimmedTopic.includes("+") ||
    trimmedTopic.includes("#") ||
    trimmedTopic.startsWith("/") ||
    trimmedTopic.endsWith("/") ||
    trimmedTopic.includes("//")
  ) {
    errors.baseTopic =
      "در پیشوند تاپیک از فاصله، +، # یا اسلش تکراری و ابتدا/انتهایی استفاده نکنید.";
  }

  return errors;
}

export function validateMqttSettings(fields: {
  brokerWsUrl: string;
  brokerHost: string;
  brokerPort: number;
  baseTopic: string;
}): MqttValidationErrors {
  return {
    ...validateMqttConnectionFields(fields),
    ...validateMqttMessageFields(fields.baseTopic),
  };
}
