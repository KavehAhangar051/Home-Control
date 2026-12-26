type PinFeedbackListener = () => void;

const pendingTokensByPin = new Map<string, symbol>();
const listenersByPin = new Map<string, Set<PinFeedbackListener>>();

function notifyPinListeners(pin: string): void {
  const listeners = listenersByPin.get(pin);

  if (!listeners || listeners.size === 0) return;

  for (const listener of listeners) {
    listener();
  }
}

export function setPinFeedback(pin: string, token: symbol | null): void {
  if (!pin) return;

  const hadToken = pendingTokensByPin.has(pin);
  const previousToken = pendingTokensByPin.get(pin);

  if (token === null) {
    if (!hadToken) return;
    pendingTokensByPin.delete(pin);
    notifyPinListeners(pin);

    return;
  }

  pendingTokensByPin.set(pin, token);

  if (!hadToken || previousToken !== token) {
    notifyPinListeners(pin);
  }
}

export function finishPinFeedback(pin: string, token: symbol): void {
  if (!pin) return;

  if (pendingTokensByPin.get(pin) !== token) return;

  pendingTokensByPin.delete(pin);
  notifyPinListeners(pin);
}

export function isPinPending(pin: string): boolean {
  if (!pin) return false;

  return pendingTokensByPin.has(pin);
}

export function subscribePinFeedback(pin: string, listener: PinFeedbackListener): () => void {
  if (!pin) return () => {};

  let listeners = listenersByPin.get(pin);

  if (!listeners) {
    listeners = new Set<PinFeedbackListener>();
    listenersByPin.set(pin, listeners);
  }

  listeners.add(listener);

  return () => {
    const current = listenersByPin.get(pin);

    if (!current) return;
    current.delete(listener);

    if (current.size === 0) {
      listenersByPin.delete(pin);
    }
  };
}
