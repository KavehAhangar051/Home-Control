export type HardwareTransport = "mqtt" | "esp32_ws" | "ble" | "bridge";

export type CommandOrigin = "ui" | "ai_agent" | "voice" | "automation";

export type HardwareDeviceCategory =
  | "relay"
  | "dimmer"
  | "thermostat"
  | "lock"
  | "cover"
  | "ble_raw"
  | "group";

export type SafetyBlockReason =
  | "allowed"
  | "requires_explicit_user_confirmation"
  | "clock_moved_backwards"
  | "cooldown_active"
  | "non_finite_input"
  | "out_of_hardware_bounds"
  | "invalid_ble_payload"
  | "contract_violation"
  | "device_in_fault"
  | "device_unreachable"
  | "stale_device_state";

export interface HardwareSafetyPolicy {
  cooldownMs: number;
  confirmOnAutonomousOrigin: boolean;
  maxPwmByte?: number;
  maxPwm12?: number;
  invertPwm?: boolean;
  minTempC?: number;
  maxTempC?: number;
}

export interface DeviceStateSnapshot {
  reachable: boolean;
  lastSeenMs?: number;
  maxStaleMs?: number;
  inFault?: boolean;
  reportedState?: string;
  lockoutReason?: string;
}

export interface VerifiedApprovalProof {
  readonly challengeId: string;
  readonly commandDigest: string;
  readonly issuedAtMs: number;
  readonly expiresAtMs: number;
}

export interface GroupRelayAction {
  readonly target: string;
  readonly state: "on" | "off";
  readonly timerSeconds?: number;
}

export interface HardwareCommandInput {
  deviceId?: string;
  targetKey?: string;
  target?: string;
  transport: HardwareTransport;
  category: HardwareDeviceCategory;
  origin: CommandOrigin;
  approvalProof?: VerifiedApprovalProof;
  deviceState?: DeviceStateSnapshot;
  nowMs?: number;
  brightnessPercent?: number;
  pwmResolution?: 8 | 12;
  pwmDuty?: number;
  groupActions?: readonly GroupRelayAction[];
  targetTempC?: number;
  state?: "on" | "off" | "open" | "close" | "stop" | "lock" | "unlock";
  bleBytes?: readonly number[];
  policy?: Partial<HardwareSafetyPolicy>;
}

export interface SanitizedHardwarePayload {
  pwmByte?: number;
  pwmDuty?: number;
  groupActions?: readonly GroupRelayAction[];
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
  targetKey: string;
  transport: HardwareTransport;
  category: HardwareDeviceCategory;
  origin: CommandOrigin;
  allowed: boolean;
  reason: SafetyBlockReason;
}

export interface AuthorizedHardwareEnvelope {
  readonly deviceId: string;
  readonly transport: HardwareTransport;
  readonly category: HardwareDeviceCategory;
  readonly origin: CommandOrigin;
  readonly issuedAtMs: number;
  readonly auditSlot: number;
}

export interface HardwareAuthorizationResult {
  verdict: HardwareGuardVerdict;
  envelope?: AuthorizedHardwareEnvelope;
}
