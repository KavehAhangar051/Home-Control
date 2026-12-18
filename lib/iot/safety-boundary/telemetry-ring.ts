import { getSyncIotContract, type FireIotSafetyContract } from "./fire-iot-contract";

export class BoundedTelemetryRing<T> {
  readonly capacity: number;
  private readonly items: Array<T | undefined>;
  private index = 0;
  private count = 0;
  private readonly contract: FireIotSafetyContract;
  constructor(capacity = 256, contract = getSyncIotContract()) {
    if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 65536)
      throw new RangeError("Invalid ring capacity");
    this.capacity = capacity;
    this.items = Array.from<T | undefined>({ length: capacity });
    this.contract = contract;
  }
  push(item: T): number {
    const slot = this.index;
    // Compute and validate before mutation; a trap must not silently corrupt ordering.
    const next = this.contract.nextTelemetrySlot(BigInt(slot), BigInt(this.capacity));

    if (next !== BigInt((slot + 1) % this.capacity))
      throw new RangeError("Invalid ring cursor result");
    this.items[slot] = item;
    this.index = Number(next);
    this.count = Math.min(this.capacity, this.count + 1);

    return slot;
  }
  size(): number {
    return this.count;
  }
  toOrderedArray(): T[] {
    const out: T[] = [];
    const start = this.count < this.capacity ? 0 : this.index;

    for (let i = 0; i < this.count; i++) {
      // SAFETY: every occupied slot is assigned by push and count tracks occupied slots.
      out.push(this.items[(start + i) % this.capacity] as T);
    }

    return out;
  }
  clear(): void {
    this.items.fill(undefined);
    this.index = 0;
    this.count = 0;
  }
}
