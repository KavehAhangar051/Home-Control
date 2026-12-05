export interface PinCommandAckPayload {
  state?: boolean;
  value?: number;
  resolution?: number;
}

export interface PinStateUpdatePayload {
  state: boolean;
  value?: number;
  resolution?: number;
}

type PinAckListener = (acknowledgement?: PinCommandAckPayload) => void;

type PinStateListener = (update: PinStateUpdatePayload) => void;

const pinAckListeners = new Map<string, Set<PinAckListener>>();
const pinStateListeners = new Map<string, Set<PinStateListener>>();
const activeMonitors = new Set<string>();

export type PinCommandOutcome =
  | "confirmed"
  | "state-only"
  | "acknowledged"
  | "timeout"
  | "mismatch";

export type PinCommandExpectation = { state: boolean; value?: number } | null;

export interface PinCommandMonitor {
  waitForOutcome: (
    expected: PinCommandExpectation,
    timeoutMs?: number,
  ) => Promise<PinCommandOutcome>;
  waitForStateUpdate: (
    timeoutMs?: number,
    predicate?: (update: PinStateUpdatePayload) => boolean,
  ) => Promise<PinStateUpdatePayload | null>;
  dispose: () => void;
}

function matchesExpectedState(
  update: PinStateUpdatePayload,
  expected: PinCommandExpectation,
): "confirmed" | "state-only" | "mismatch" {
  if (!expected) return "mismatch";

  if (expected.value !== undefined) {
    if (update.value !== undefined) {
      return Math.abs(update.value - expected.value) <= 1 ? "confirmed" : "mismatch";
    }

    if (expected.value === 0 && update.state === false) return "confirmed";

    return update.state === expected.state ? "state-only" : "mismatch";
  }

  return update.state === expected.state ? "confirmed" : "mismatch";
}

/** Subscribe UI feedback and command monitors to hardware command acknowledgements. */
export function subscribePinCommandAck(pinId: string, listener: PinAckListener): () => void {
  if (!pinId) return () => {};

  let listeners = pinAckListeners.get(pinId);

  if (!listeners) {
    listeners = new Set();
    pinAckListeners.set(pinId, listeners);
  }

  listeners.add(listener);

  return () => {
    const activeListeners = pinAckListeners.get(pinId);

    if (!activeListeners) return;
    activeListeners.delete(listener);

    if (activeListeners.size === 0) pinAckListeners.delete(pinId);
  };
}

/** Subscribe to reported pin state/value updates from the active device transport. */
export function subscribePinStateUpdate(pinId: string, listener: PinStateListener): () => void {
  if (!pinId) return () => {};

  let listeners = pinStateListeners.get(pinId);

  if (!listeners) {
    listeners = new Set();
    pinStateListeners.set(pinId, listeners);
  }

  listeners.add(listener);

  return () => {
    const activeListeners = pinStateListeners.get(pinId);

    if (!activeListeners) return;
    activeListeners.delete(listener);

    if (activeListeners.size === 0) pinStateListeners.delete(pinId);
  };
}

/** Emit a receipt acknowledgement without treating it as proof of physical state. */
export function notifyPinCommandAck(pinId: string, acknowledgement?: PinCommandAckPayload): void {
  if (!pinId) return;
  const listeners = pinAckListeners.get(pinId);

  if (!listeners || listeners.size === 0) return;

  for (const listener of Array.from(listeners)) listener(acknowledgement);
}

/** Emit authoritative state telemetry after it has passed the transport parser. */
export function notifyPinStateUpdate(pinId: string, update: PinStateUpdatePayload): void {
  if (!pinId) return;
  const listeners = pinStateListeners.get(pinId);

  if (!listeners || listeners.size === 0) return;

  for (const listener of Array.from(listeners)) listener(update);
}

/**
 * Observe one pin before dispatch so fast acknowledgements/state updates are not missed.
 * Only one Dashboard command monitor may own a pin at a time because the current firmware
 * acknowledgement contains a pin but no request correlation identifier.
 */
export function createPinCommandMonitor(pinId: string): PinCommandMonitor | null {
  if (!pinId || activeMonitors.has(pinId)) return null;
  activeMonitors.add(pinId);

  let acknowledgementReceived = false;
  let latestState: PinStateUpdatePayload | null = null;

  let activeWaiter:
    | {
        expected: PinCommandExpectation;
        resolve: (outcome: PinCommandOutcome) => void;
        timer: ReturnType<typeof setTimeout>;
      }
    | null = null;

  let activeStateWaiter:
    | {
        resolve: (update: PinStateUpdatePayload | null) => void;
        timer: ReturnType<typeof setTimeout>;
        predicate: (update: PinStateUpdatePayload) => boolean;
      }
    | null = null;

  const finish = (outcome: PinCommandOutcome) => {
    if (!activeWaiter) return;
    clearTimeout(activeWaiter.timer);
    const resolve = activeWaiter.resolve;
    activeWaiter = null;
    resolve(outcome);
  };

  const unsubscribeAck = subscribePinCommandAck(pinId, () => {
    acknowledgementReceived = true;

    if (activeWaiter?.expected === null) finish("acknowledged");
  });

  const unsubscribeState = subscribePinStateUpdate(pinId, (update) => {
    latestState = update;

    if (activeStateWaiter?.predicate(update)) {
      clearTimeout(activeStateWaiter.timer);
      const resolve = activeStateWaiter.resolve;
      activeStateWaiter = null;
      resolve(update);
    }

    if (
      activeWaiter?.expected &&
      matchesExpectedState(update, activeWaiter.expected) === "confirmed"
    ) {
      finish("confirmed");
    }
  });

  return {
    waitForOutcome(expected, timeoutMs = 2500) {
      if (expected === null && acknowledgementReceived) return Promise.resolve("acknowledged");

      if (expected && latestState && matchesExpectedState(latestState, expected) === "confirmed") {
        return Promise.resolve("confirmed");
      }

      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (expected === null) {
            finish(acknowledgementReceived ? "acknowledged" : "timeout");

            return;
          }

          const latestMatch = latestState ? matchesExpectedState(latestState, expected) : "mismatch";

          if (latestMatch === "state-only") finish("state-only");
          else if (latestState && latestMatch === "mismatch") finish("mismatch");
          else finish(acknowledgementReceived ? "acknowledged" : "timeout");
        }, timeoutMs);

        activeWaiter = { expected, resolve, timer };
      });
    },
    waitForStateUpdate(timeoutMs = 2500, predicate = () => true) {
      if (latestState && predicate(latestState)) return Promise.resolve(latestState);

      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (!activeStateWaiter) return;
          const finishStateWait = activeStateWaiter.resolve;
          activeStateWaiter = null;
          finishStateWait(null);
        }, timeoutMs);

        activeStateWaiter = { resolve, timer, predicate };
      });
    },
    dispose() {
      if (activeWaiter) {
        clearTimeout(activeWaiter.timer);
        activeWaiter = null;
      }

      if (activeStateWaiter) {
        clearTimeout(activeStateWaiter.timer);
        const resolve = activeStateWaiter.resolve;
        activeStateWaiter = null;
        resolve(null);
      }

      unsubscribeAck();
      unsubscribeState();
      activeMonitors.delete(pinId);
    },
  };
}
