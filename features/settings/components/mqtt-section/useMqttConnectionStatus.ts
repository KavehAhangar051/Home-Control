"use client";

import type { MqttClient } from "mqtt";
import { useCallback, useEffect, useRef, useState } from "react";
import { getMqttClient, reconnectMqtt, subscribeMqttClientChange } from "@/features/iot";

export type MqttBrokerConnectionStatus =
  "connecting" | "connected" | "reconnecting" | "disconnected" | "error";

function deriveInitialStatus(client: MqttClient | null): MqttBrokerConnectionStatus {
  if (!client) return "connecting";

  if (client.connected) return "connected";

  if (client.reconnecting) return "reconnecting";

  return "disconnected";
}

/**
 * Observes the singleton MQTT client connection lifecycle without initiating extra connections
 * except when the user explicitly clicks Retry. Ignores events emitted by replaced clients.
 * Client attachment is event-driven, so no polling timer runs while settings are open.
 */
export function useMqttConnectionStatus() {
  const [status, setStatus] = useState<MqttBrokerConnectionStatus>(() =>
    deriveInitialStatus(getMqttClient()),
  );

  const attachedClientRef = useRef<MqttClient | null>(null);
  const detachClientRef = useRef<(() => void) | null>(null);
  const startWatchRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let disposed = false;
    let cleanupCurrent: (() => void) | null = null;

    const detachCurrent = () => {
      if (cleanupCurrent) {
        cleanupCurrent();
        cleanupCurrent = null;
      }

      attachedClientRef.current = null;
    };

    const attachToClient = (client: MqttClient) => {
      detachCurrent();

      attachedClientRef.current = client;
      const isCurrent = () => !disposed && getMqttClient() === client;

      const handleConnect = () => {
        if (!isCurrent()) return;
        setStatus("connected");
      };

      const handleReconnect = () => {
        if (!isCurrent()) return;
        setStatus("reconnecting");
      };

      const handleDisconnect = () => {
        if (!isCurrent()) return;
        setStatus("disconnected");
      };

      const handleError = () => {
        if (!isCurrent()) return;
        setStatus("error");
      };

      client.on("connect", handleConnect);
      client.on("reconnect", handleReconnect);
      client.on("close", handleDisconnect);
      client.on("offline", handleDisconnect);
      client.on("end", handleDisconnect);
      client.on("error", handleError);

      setStatus(deriveInitialStatus(client));

      cleanupCurrent = () => {
        client.off("connect", handleConnect);
        client.off("reconnect", handleReconnect);
        client.off("close", handleDisconnect);
        client.off("offline", handleDisconnect);
        client.off("end", handleDisconnect);
        client.off("error", handleError);
      };
    };

    const syncClientAttachment = () => {
      if (disposed) return;
      const liveClient = getMqttClient();

      if (liveClient === attachedClientRef.current) return;

      if (!liveClient) {
        detachCurrent();
        setStatus("connecting");

        return;
      }

      attachToClient(liveClient);
    };

    const unsubscribeClientChanges = subscribeMqttClientChange(syncClientAttachment);

    detachClientRef.current = detachCurrent;
    startWatchRef.current = syncClientAttachment;
    syncClientAttachment();

    return () => {
      disposed = true;
      detachClientRef.current = null;
      startWatchRef.current = null;
      unsubscribeClientChanges();
      detachCurrent();
    };
  }, []);

  const retry = useCallback(() => {
    setStatus("connecting");
    detachClientRef.current?.();
    reconnectMqtt();
    startWatchRef.current?.();
  }, []);

  return { status, retry };
}
