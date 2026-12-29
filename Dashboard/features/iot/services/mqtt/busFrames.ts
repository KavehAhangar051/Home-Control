import {
  GENERATED_MQTT_OPCODES,
  GENERATED_PROTOCOL_BOUNDS,
  GENERATED_PROTOCOL_FLAGS,
  GENERATED_PROTOCOL_SIZES,
} from "./protocol.generated";

export type BusKind = 0 | 1 | 2 | 3; // 0=UART, 1=I2C, 2=SPI, 3=IR

export type UartFrameMode = 0 | 1 | 2 | 3; // 0=Delimiter, 1=StartEnd, 2=FixedLen, 3=IdleTimeout

export type BusCodeDirection = 0 | 1; // 0=RX_MATCH, 1=TX_SEND

export type BusCodeEncoding = 0 | 1 | 2 | 3 | 4 | 5; // 0=RawBytes, 1=AsciiText, 2=I2cReg, 3=SpiXfer, 4=IrNec, 5=IrRaw

export type BusMatchMode = 0 | 1 | 2; // 0=Exact, 1=Contains, 2=Prefix

export type BusRuleActionKind = 0 | 1 | 2; // 0=GpioDigital, 1=GpioAnalog, 2=BusSendCode

export function toBusKind(raw: string): BusKind {
  if (raw === "1") return 1;

  if (raw === "2") return 2;

  if (raw === "3") return 3;

  return 0;
}

export function toUartFrameMode(raw: string): UartFrameMode {
  if (raw === "1") return 1;

  if (raw === "2") return 2;

  if (raw === "3") return 3;

  return 0;
}

export function toBusCodeDirection(raw: string): BusCodeDirection {
  return raw === "0" ? 0 : 1;
}

export function toBusCodeEncoding(raw: string): BusCodeEncoding {
  if (raw === "1") return 1;

  if (raw === "2") return 2;

  if (raw === "3") return 3;

  if (raw === "4") return 4;

  if (raw === "5") return 5;

  return 0;
}

export function toBusMatchMode(raw: string): BusMatchMode {
  return raw === "1" ? 1 : raw === "2" ? 2 : 0;
}

export function toBusRuleActionKind(raw: string): BusRuleActionKind {
  return raw === "1" ? 1 : raw === "2" ? 2 : 0;
}

export interface BusConfigItem {
  busId: number;
  label: string;
  kind: BusKind;
  enabled: boolean;
  uartFrameMode: UartFrameMode;
  pins: [number, number, number, number];
  param: number; // baudRate or clockHz
}

export interface BusCodeItem {
  codeId: number;
  busId: number;
  label: string;
  direction: BusCodeDirection;
  encoding: BusCodeEncoding;
  enabled: boolean;
  matchMode: BusMatchMode;
  targetAddr: number;
  regAddr: number;
  readLen: number;
  pollIntervalMs: number;
  payloadText: string; // ASCII (with \r\n escapes) or hex bytes (e.g. "7E FF 06 03 00 00 01 EF")
}

export interface BusRuleConditionItem {
  sourcePin: number;
  op: number;
  value: number;
  maxValue: number;
}

export interface BusRuleItem {
  ruleId: number;
  label: string;
  busId: number; // 0xFE (BUS_ID_PIN_TRIGGER) means triggered by pin/segment state change (codeId=pin)
  codeId: number;
  enabled: boolean;
  triggerMode?: "any" | "high" | "low"; // used when busId === BUS_ID_PIN_TRIGGER
  actionKind: BusRuleActionKind;
  targetId: number;
  actionParam: number;
  delaySec: number;
  logicOr: boolean;
  conditions: BusRuleConditionItem[];
}

export const BUS_ID_PIN_TRIGGER = 0xfe;

export const BUS_RULE_FLAG_ENABLED = 0x01;

export const BUS_RULE_FLAG_TRIGGER_HIGH = 0x02;

export const BUS_RULE_FLAG_TRIGGER_ANY = 0x04;

export const BUS_MAX_FRAME_BYTES = GENERATED_PROTOCOL_BOUNDS.MAX_BUS_FRAME_BYTES;

/**
 * Parses either escaped ASCII text (supports \r, \n, \t, \\) or space/comma-separated HEX bytes
 * into a compact variable-length Uint8Array bounded by MAX_BUS_FRAME_BYTES.
 */
export function parseBusPayload(
  rawText: string,
  encoding: BusCodeEncoding,
): { ok: true; bytes: Uint8Array } | { ok: false; error: string } {
  const trimmed = rawText.trim();

  if (!trimmed) {
    return { ok: true, bytes: new Uint8Array(0) };
  }

  if (encoding === 1) {
    const out: number[] = [];

    for (let i = 0; i < rawText.length; i++) {
      const ch = rawText[i];

      if (ch === "\\" && i + 1 < rawText.length) {
        const next = rawText[i + 1];

        if (next === "r") {
          out.push(0x0d);
          i++;
          continue;
        }

        if (next === "n") {
          out.push(0x0a);
          i++;
          continue;
        }

        if (next === "t") {
          out.push(0x09);
          i++;
          continue;
        }

        if (next === "\\") {
          out.push(0x5c);
          i++;
          continue;
        }
      }

      const code = ch ? ch.charCodeAt(0) : 0x3f;
      out.push(code <= 0xff ? code : 0x3f);
    }

    if (out.length > BUS_MAX_FRAME_BYTES) {
      return { ok: false, error: `طول پیام بیشتر از سقف ${BUS_MAX_FRAME_BYTES} بایت است.` };
    }

    return { ok: true, bytes: new Uint8Array(out) };
  }

  // HEX byte sequence for RAW_BYTES / I2C_REG / SPI_XFER
  const cleaned = trimmed
    .replaceAll("0x", "")
    .replaceAll("0X", "")
    .replace(/[\s,:-]+/g, "");

  if (cleaned.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(cleaned)) {
    return { ok: false, error: "فرمت هگز نامعتبر است (مثال: 7E FF 06 03 00 00 01 EF)." };
  }

  const byteCount = cleaned.length / 2;

  if (byteCount > BUS_MAX_FRAME_BYTES) {
    return { ok: false, error: `طول بسته بیشتر از سقف ${BUS_MAX_FRAME_BYTES} بایت است.` };
  }

  const bytes = new Uint8Array(byteCount);

  for (let i = 0; i < byteCount; i++) {
    bytes[i] = Number.parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }

  return { ok: true, bytes };
}

export function buildUpsertBusFrame(bus: BusConfigItem): Uint8Array {
  const buf = new Uint8Array(GENERATED_PROTOCOL_SIZES.UPSERT_BUS_FRAME_SIZE);
  const view = new DataView(buf.buffer);

  const flags =
    (bus.enabled ? GENERATED_PROTOCOL_FLAGS.BUS_FLAG_ENABLED : 0) |
    ((bus.uartFrameMode & 0x03) << 1);

  buf[0] = GENERATED_MQTT_OPCODES.UPSERT_BUS;
  buf[1] = bus.busId & 0xff;
  buf[2] = bus.kind & 0xff;
  buf[3] = flags & 0xff;
  view.setInt8(4, bus.pins[0]);
  view.setInt8(5, bus.pins[1]);
  view.setInt8(6, bus.pins[2]);
  view.setInt8(7, bus.pins[3]);
  view.setUint32(8, bus.param >>> 0, true);

  return buf;
}

export function buildDeleteBusFrame(busId: number, cascade = true): Uint8Array {
  const buf = new Uint8Array(GENERATED_PROTOCOL_SIZES.DELETE_BUS_FRAME_SIZE);
  buf[0] = GENERATED_MQTT_OPCODES.DELETE_BUS;
  buf[1] = busId & 0xff;
  buf[2] = cascade ? GENERATED_PROTOCOL_FLAGS.BUS_DELETE_CASCADE_FLAG : 0;

  return buf;
}

export function buildUpsertBusCodeFrame(code: BusCodeItem, payloadBytes: Uint8Array): Uint8Array {
  const headerSize = GENERATED_PROTOCOL_SIZES.UPSERT_BUS_CODE_HEADER_SIZE;
  const buf = new Uint8Array(headerSize + payloadBytes.length);
  const view = new DataView(buf.buffer);

  const flags =
    (code.enabled ? GENERATED_PROTOCOL_FLAGS.BUS_CODE_FLAG_ENABLED : 0) |
    ((code.matchMode & 0x03) << 1);

  buf[0] = GENERATED_MQTT_OPCODES.UPSERT_BUS_CODE;
  buf[1] = code.codeId & 0xff;
  buf[2] = code.busId & 0xff;
  buf[3] = code.direction & 0xff;
  buf[4] = code.encoding & 0xff;
  buf[5] = flags & 0xff;
  buf[6] = code.targetAddr & 0xff;
  buf[7] = code.regAddr & 0xff;
  buf[8] = code.readLen & 0xff;
  view.setUint16(9, code.pollIntervalMs & 0xffff, true);
  view.setUint16(11, payloadBytes.length & 0xffff, true);
  buf.set(payloadBytes, headerSize);

  return buf;
}

export function buildDeleteBusCodeFrame(codeId: number): Uint8Array {
  const buf = new Uint8Array(GENERATED_PROTOCOL_SIZES.DELETE_BUS_CODE_FRAME_SIZE);
  buf[0] = GENERATED_MQTT_OPCODES.DELETE_BUS_CODE;
  buf[1] = codeId & 0xff;

  return buf;
}

export function buildSendBusCodeFrame(busId: number, codeId: number): Uint8Array {
  const buf = new Uint8Array(GENERATED_PROTOCOL_SIZES.SEND_BUS_CODE_FRAME_SIZE);
  buf[0] = GENERATED_MQTT_OPCODES.SEND_BUS_CODE;
  buf[1] = busId & 0xff;
  buf[2] = codeId & 0xff;

  return buf;
}

export function buildBusSendRawFrame(
  busId: number,
  targetAddr: number,
  encoding: BusCodeEncoding,
  payloadBytes: Uint8Array,
): Uint8Array {
  const headerSize = GENERATED_PROTOCOL_SIZES.BUS_SEND_RAW_HEADER_SIZE;
  const buf = new Uint8Array(headerSize + payloadBytes.length);
  const view = new DataView(buf.buffer);

  buf[0] = GENERATED_MQTT_OPCODES.BUS_SEND_RAW;
  buf[1] = busId & 0xff;
  buf[2] = targetAddr & 0xff;
  buf[3] = encoding & 0xff;
  buf[4] = 0;
  view.setUint16(5, payloadBytes.length & 0xffff, true);
  buf.set(payloadBytes, headerSize);

  return buf;
}

export function buildUpsertBusRuleFrame(rule: BusRuleItem): Uint8Array {
  const headerSize = GENERATED_PROTOCOL_SIZES.UPSERT_BUS_RULE_HEADER_SIZE;
  const condSize = GENERATED_PROTOCOL_SIZES.RULE_CONDITION_SIZE;
  const conds = rule.conditions.slice(0, GENERATED_PROTOCOL_BOUNDS.MAX_RULE_CONDITIONS_PER_ACTION);
  const buf = new Uint8Array(headerSize + conds.length * condSize);
  const view = new DataView(buf.buffer);

  const condMeta =
    (conds.length & GENERATED_PROTOCOL_FLAGS.RULE_CONDITION_COUNT_MASK) |
    (rule.logicOr ? GENERATED_PROTOCOL_FLAGS.RULE_CONDITION_LOGIC_OR_MASK : 0);

  const ruleFlags =
    (rule.enabled ? BUS_RULE_FLAG_ENABLED : 0) |
    (rule.busId === BUS_ID_PIN_TRIGGER
      ? rule.triggerMode === "high"
        ? BUS_RULE_FLAG_TRIGGER_HIGH
        : rule.triggerMode === "low"
          ? 0
          : BUS_RULE_FLAG_TRIGGER_ANY
      : 0);

  buf[0] = GENERATED_MQTT_OPCODES.UPSERT_BUS_RULE;
  buf[1] = rule.ruleId & 0xff;
  buf[2] = rule.busId & 0xff;
  buf[3] = rule.codeId & 0xff;
  buf[4] = ruleFlags & 0xff;
  buf[5] = rule.actionKind & 0xff;
  buf[6] = rule.targetId & 0xff;
  view.setInt16(7, rule.actionParam, true);
  buf[9] = Math.min(255, Math.max(0, Math.round(rule.delaySec)));
  buf[10] = condMeta;

  for (let i = 0; i < conds.length; i++) {
    const offset = headerSize + i * condSize;
    const c = conds[i]!;
    view.setInt8(offset, c.sourcePin);
    buf[offset + 1] = c.op & 0xff;
    view.setUint16(offset + 2, c.value & 0xffff, true);
    view.setUint16(offset + 4, c.maxValue & 0xffff, true);
  }

  return buf;
}

export function buildDeleteBusRuleFrame(ruleId: number): Uint8Array {
  const buf = new Uint8Array(GENERATED_PROTOCOL_SIZES.DELETE_BUS_RULE_FRAME_SIZE);
  buf[0] = GENERATED_MQTT_OPCODES.DELETE_BUS_RULE;
  buf[1] = ruleId & 0xff;

  return buf;
}
