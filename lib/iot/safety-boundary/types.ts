export type HardwareTransport = "mqtt" | "esp32_ws" | "ble" | "bridge";

export type CommandOrigin = "ui" | "ai_agent" | "voice" | "automation";

export type HardwareDeviceCategory =
  | "relay"
  | "dimmer"
  | "thermostat"
  | "lock"
  | "cover"
  | "ble_raw";

export type SafetyBlockReason =
  | "allowed"
  | "requires_explicit_user_confirmation"
  | "clock_moved_backwards"
  | "cooldown_active"
  | "non_finite_input"
  | "out_of_hardware_bounds"
  | "invalid_ble_payload"
  | "contract_violation";

export interface HardwareSafetyPolicy {
  cooldownMs: number;
  confirmOnAutonomousOrigin: boolean;
  maxPwmByte?: number;
  invertPwm?: boolean;
  minTempC?: number;
  maxTempC?: number;
}

export interface HardwareCommandInput {
  deviceId: string;
  transport: HardwareTransport;
  category: HardwareDeviceCategory;
  origin: CommandOrigin;
  userConfirmed?: boolean;
  nowMs?: number;
  brightnessPercent?: number;
  targetTempC?: number;
  state?: "on" | "off" | "open" | "close" | "stop" | "lock" | "unlock";
  bleBytes?: readonly number[];
  policy?: Partial<HardwareSafetyPolicy>;
}

export interface SanitizedHardwarePayload {
  pwmByte?: number;
  targetDeciC?: number;
  targetTempC?: number;
  state?: HardwareCommandInput["state"];
  bleBytes?: Uint8Array;
}

export interface HardwareGuardVerdict {
  allowed: boolean;
  requiresUserConfirmation: boolean;
  reason: SafetyBlockReason;
  cooldownRemainingMs: number;
  contractSource: "fire-wasm" | "ts-contract-mirror";
  auditSlot: number;
  sanitized: SanitizedHardwarePayload;
}

export interface SafetyAuditEntry {
  slot: number;
  timestampMs: number;
  deviceId: string;
  transport: HardwareTransport;
  category: HardwareDeviceCategory;
  origin: CommandOrigin;
  allowed: boolean;
  reason: SafetyBlockReason;
}
