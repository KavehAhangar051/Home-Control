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
  /** Preflight the whole set before any cooldown is committed. Keys must be canonical. */
  checkMany(deviceIds: readonly string[], nowMs: number, cooldownMs: number): CooldownCheckResult {
    const keys = new Set(deviceIds);

    if (keys.size === 0 || [...keys].some((key) => !key))
      return { ready: false, reason: "contract_violation", remainingMs: 0 };
    let additions = 0;

    for (const key of keys) if (!this.lastTriggerMs.has(key)) additions++;

    if (this.lastTriggerMs.size + additions > 4096)
      return { ready: false, reason: "contract_violation", remainingMs: 0 };

    for (const key of keys) {
      const result = this.check(key, nowMs, cooldownMs);

      if (!result.ready) return result;
    }

    return { ready: true, reason: "allowed", remainingMs: 0 };
  }
  commitMany(deviceIds: readonly string[], nowMs: number): void {
    const keys = new Set(deviceIds);

    if (!keys.size || [...keys].some((key) => !key) || !Number.isSafeInteger(nowMs) || nowMs < 0)
      throw new RangeError("Invalid cooldown commit");
    let additions = 0;

    for (const key of keys) if (!this.lastTriggerMs.has(key)) additions++;

    if (this.lastTriggerMs.size + additions > 4096) throw new RangeError("Cooldown registry full");

    for (const key of keys) this.lastTriggerMs.set(key, nowMs);
  }
  commit(deviceId: string, nowMs: number): void {
    this.commitMany([deviceId], nowMs);
  }
  reset(deviceId?: string): void {
    if (deviceId === undefined) this.lastTriggerMs.clear();
    else this.lastTriggerMs.delete(deviceId);
  }
}
