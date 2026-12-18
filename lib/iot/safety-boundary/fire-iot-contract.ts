export type IotContractSource = "fire-wasm" | "ts-contract-mirror";

export interface FireIotSafetyContract {
  readonly source: IotContractSource;
  nextTelemetrySlot(i: bigint, capacity: bigint): bigint;
  invertPwmByte(b: bigint): bigint;
  scaleDimmerU8(percent: bigint, capByte: bigint): bigint;
  scaleDimmerU12(percent: bigint, cap12: bigint): bigint;
  validateThermostatDeciC(target: bigint, min: bigint, max: bigint): bigint;
  assertCooldownReady(last: bigint, now: bigint, cooldown: bigint): bigint;
}

interface FireExports {
  next_telemetry_slot(i: bigint, capacity: bigint): bigint;
  invert_pwm_byte(b: bigint): bigint;
  scale_dimmer_u8(percent: bigint, cap: bigint): bigint;
  scale_dimmer_u12(percent: bigint, cap: bigint): bigint;
  validate_thermostat_deci_c(target: bigint, min: bigint, max: bigint): bigint;
  assert_cooldown_ready(last: bigint, now: bigint, cooldown: bigint): bigint;
}

const U64_MAX = (1n << 64n) - 1n;

function requireBound(value: bigint, max = U64_MAX): void {
  if (value < 0n || value > max) throw new RangeError("IoT contract precondition violated");
}

function exact(actual: bigint, expected: bigint): bigint {
  if (actual !== expected) throw new RangeError("IoT contract postcondition violated");

  return actual;
}

function createContract(wasm?: FireExports): FireIotSafetyContract {
  return {
    source: wasm ? "fire-wasm" : "ts-contract-mirror",
    nextTelemetrySlot(i, capacity) {
      requireBound(i);
      requireBound(capacity);

      if (capacity === 0n || i >= capacity) throw new RangeError("Invalid ring cursor");
      const expected = (i + 1n) % capacity;

      return exact(wasm ? wasm.next_telemetry_slot(i, capacity) : expected, expected);
    },
    invertPwmByte(b) {
      requireBound(b, 255n);
      const expected = 255n - b;

      return exact(wasm ? wasm.invert_pwm_byte(b) : expected, expected);
    },
    scaleDimmerU8(percent, cap) {
      requireBound(percent, 100n);
      requireBound(cap, 255n);
      const expected = (percent * cap) / 100n;

      return exact(wasm ? wasm.scale_dimmer_u8(percent, cap) : expected, expected);
    },
    scaleDimmerU12(percent, cap) {
      requireBound(percent, 100n);
      requireBound(cap, 4095n);
      const expected = (percent * cap) / 100n;

      return exact(wasm ? wasm.scale_dimmer_u12(percent, cap) : expected, expected);
    },
    validateThermostatDeciC(target, min, max) {
      requireBound(target, 350n);
      requireBound(min, 350n);
      requireBound(max, 350n);

      if (min < 100n || min > target || target > max)
        throw new RangeError("Temperature outside bounds");

      return exact(wasm ? wasm.validate_thermostat_deci_c(target, min, max) : target, target);
    },
    assertCooldownReady(last, now, cooldown) {
      requireBound(last);
      requireBound(now);
      requireBound(cooldown);

      if (now < last || now - last < cooldown) throw new RangeError("Cooldown not ready");
      const expected = now - last;

      return exact(wasm ? wasm.assert_cooldown_ready(last, now, cooldown) : expected, expected);
    },
  };
}

export function createMirrorIotContract(): FireIotSafetyContract {
  return createContract();
}

let cached: FireIotSafetyContract = createMirrorIotContract();

function isFireExports(mod: FireExports): mod is FireExports {
  return (
    typeof mod.next_telemetry_slot === "function" &&
    typeof mod.invert_pwm_byte === "function" &&
    typeof mod.scale_dimmer_u8 === "function" &&
    typeof mod.scale_dimmer_u12 === "function" &&
    typeof mod.validate_thermostat_deci_c === "function" &&
    typeof mod.assert_cooldown_ready === "function"
  );
}

export async function loadFireIotContract(): Promise<FireIotSafetyContract> {
  try {
    const base = process.env.NEXT_PUBLIC_DASHBOARD_BASE_PATH || "";
    const url = `${base}/wasm/iot_safety.mjs`;

    const mod: FireExports = await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ url
    );

    if (isFireExports(mod)) cached = createContract(mod);
  } catch {
    /* Fire output is optional. */
  }

  return cached;
}

export function getSyncIotContract(): FireIotSafetyContract {
  return cached;
}
