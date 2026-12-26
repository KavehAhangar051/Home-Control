import { publishMqttCommand } from "./client";
import {
  buildBusSendRawFrame,
  buildDeleteBusCodeFrame,
  buildDeleteBusFrame,
  buildDeleteBusRuleFrame,
  buildSendBusCodeFrame,
  buildUpsertBusCodeFrame,
  buildUpsertBusFrame,
  buildUpsertBusRuleFrame,
  type BusCodeEncoding,
  type BusCodeItem,
  type BusConfigItem,
  type BusRuleItem,
} from "./busFrames";

export * from "./busFrames";

export const publishUpsertBus = (bus: BusConfigItem): boolean =>
  publishMqttCommand(buildUpsertBusFrame(bus), `UPSERT_BUS id=${bus.busId} kind=${bus.kind}`);

export const publishDeleteBus = (busId: number, cascade = true): boolean =>
  publishMqttCommand(buildDeleteBusFrame(busId, cascade), `DELETE_BUS id=${busId}`);

export const publishUpsertBusCode = (code: BusCodeItem, bytes: Uint8Array): boolean =>
  publishMqttCommand(
    buildUpsertBusCodeFrame(code, bytes),
    `UPSERT_BUS_CODE id=${code.codeId} bus=${code.busId} len=${bytes.length}`,
  );

export const publishDeleteBusCode = (codeId: number): boolean =>
  publishMqttCommand(buildDeleteBusCodeFrame(codeId), `DELETE_BUS_CODE id=${codeId}`);

export const publishSendBusCode = (busId: number, codeId: number): boolean =>
  publishMqttCommand(
    buildSendBusCodeFrame(busId, codeId),
    `SEND_BUS_CODE bus=${busId} code=${codeId}`,
  );

export const publishBusSendRaw = (
  busId: number,
  targetAddr: number,
  encoding: BusCodeEncoding,
  bytes: Uint8Array,
): boolean =>
  publishMqttCommand(
    buildBusSendRawFrame(busId, targetAddr, encoding, bytes),
    `BUS_SEND_RAW bus=${busId} len=${bytes.length}`,
  );

export const publishUpsertBusRule = (rule: BusRuleItem): boolean =>
  publishMqttCommand(
    buildUpsertBusRuleFrame(rule),
    `UPSERT_BUS_RULE id=${rule.ruleId} bus=${rule.busId} code=${rule.codeId}`,
  );

export const publishDeleteBusRule = (ruleId: number): boolean =>
  publishMqttCommand(buildDeleteBusRuleFrame(ruleId), `DELETE_BUS_RULE id=${ruleId}`);
