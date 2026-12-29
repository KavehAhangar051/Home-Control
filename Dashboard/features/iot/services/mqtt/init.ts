/**
 * @file features/iot/services/mqtt/init.ts
 * @description Public entry point for MQTT client state handling and lifecycle.
 * Re-exports the state update queue, MQTT message handlers, lifecycle controls
 * and resume controller behind one stable import path.
 */

export {
  createMqttConnectHandler,
  createMqttMessageHandler,
  type MqttMessageHandlerDeps,
} from "./init/mqttMessageHandlers";
export {
  buildMqttClientId,
  ensureMqttFallbackStarted,
  initMqtt,
  reconnectMqtt,
  suspendMqttForLocalWebSocket,
} from "./init/mqttLifecycle";
export {
  createMqttResumeController,
  type MqttResumeClientLike,
  type MqttResumeControllerDeps,
  type MqttResumeOutcome,
  notifyMqttResume,
} from "./init/mqttResumeController";
export {
  createStateUpdateQueue,
  MAX_PENDING_PIN_UPDATES,
  MQTT_TELEMETRY_BATCH_WINDOW_MS,
  type PinTelemetryPatch,
  type StateUpdateQueue,
  type StateUpdateQueueDeps,
} from "./init/stateUpdateQueue";
