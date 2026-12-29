/**
 * @file features/iot/services/mqtt/messageParser/messageParserStatus.ts
 * @description Pure parser for ESP32 MQTT LWT/status payloads.
 */

import { isJsonString } from "@/lib/json";
import { isParsedJsonObject, textDecoder } from "./messageParserPrimitives";
import type { ParsedMqttStatusMessage } from "./messageParserTypes";

/**
 * Pure parser for ESP32 MQTT LWT/Status topic payloads (`offline`, `OFFLINE`, or JSON status).
 */
export function parseMqttStatusMessage(payload: Uint8Array): ParsedMqttStatusMessage {
  if (payload.length === 0) {
    return { kind: "ignored" };
  }

  const strPayload = textDecoder.decode(payload).trim();

  if (strPayload === "offline" || strPayload === "OFFLINE") {
    return { kind: "offline" };
  }

  if (strPayload.charCodeAt(0) === 123) {
    try {
      const parsed: unknown = JSON.parse(strPayload);

      if (!isParsedJsonObject(parsed)) return { kind: "ignored" };

      const status = parsed["status"];
      const ip = parsed["ip"];

      if (status === "online") {
        const ipText = isJsonString(ip) ? ip : "";

        return {
          kind: "online",
          ...(ipText.length > 0 ? { ip: ipText } : {}),
        };
      }

      if (status === "offline") {
        return { kind: "offline" };
      }
    } catch (error) {
      return { kind: "error", error };
    }
  }

  return { kind: "ignored" };
}
