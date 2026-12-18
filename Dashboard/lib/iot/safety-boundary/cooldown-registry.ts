import { getSyncIotContract, type FireIotSafetyContract } from "./fire-iot-contract";

export interface CooldownCheckResult {
  ready: boolean;
  reason:
    | "allowed"
    | "clock_moved_backwards"
    | "cooldown_active"
    | "non_finite_input"
    | "contract_violation";
  remainingMs: number;
}

export class DeviceCooldownRegistry {
  private readonly lastTriggerMs = new Map<string, number>();
  private readonly contract: FireIotSafetyContract;
  constructor(contract: FireIotSafetyContract = getSyncIotContract()) {
    this.contract = contract;
  }
  check(deviceId: string, nowMs: number, cooldownMs: number): CooldownCheckResult {
    if (
      !Number.isSafeInteger(nowMs) ||
      !Number.isSafeInteger(cooldownMs) ||
      nowMs < 0 ||
      cooldownMs < 0
    )
      return { ready: false, reason: "non_finite_input", remainingMs: 0 };
    const last = this.lastTriggerMs.get(deviceId);

    if (last === undefined) {
      if (this.lastTriggerMs.size >= 4096)
        return { ready: false, reason: "contract_violation", remainingMs: 0 };

      return { ready: true, reason: "allowed", remainingMs: 0 };
    }

    if (nowMs < last)
      return { ready: false, reason: "clock_moved_backwards", remainingMs: cooldownMs };
    const remainingMs = Math.max(0, cooldownMs - (nowMs - last));

    if (remainingMs > 0) return { ready: false, reason: "cooldown_active", remainingMs };

    try {
      const elapsed = this.contract.assertCooldownReady(
        BigInt(last),
        BigInt(nowMs),
        BigInt(cooldownMs),
      );

      if (elapsed !== BigInt(nowMs - last)) throw new RangeError("Bad cooldown result");

      return { ready: true, reason: "allowed", remainingMs: 0 };
    } catch {
      return { ready: false, reason: "contract_violation", remainingMs: 0 };
    }
  }
  commit(deviceId: string, nowMs: number): void {
    if (!deviceId || !Number.isSafeInteger(nowMs) || nowMs < 0)
      throw new RangeError("Invalid cooldown commit");
    this.lastTriggerMs.set(deviceId, nowMs);
  }
  reset(deviceId?: string): void {
    if (deviceId === undefined) this.lastTriggerMs.clear();
    else this.lastTriggerMs.delete(deviceId);
  }
}
