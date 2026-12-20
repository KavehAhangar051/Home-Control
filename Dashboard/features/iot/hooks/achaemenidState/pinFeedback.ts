type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
const pending = new Map<string, symbol>();

export function subscribePinFeedback(pin: string, listener: Listener) {
  const group = listeners.get(pin) ?? new Set<Listener>();
  listeners.set(pin, group);
  group.add(listener);

  return () => {
    group.delete(listener);
    if (!group.size && listeners.get(pin) === group) listeners.delete(pin);
  };
}

export function isPinPending(pin: string): boolean {
  return pending.has(pin);
}

export function setPinFeedback(pin: string, token: symbol | null) {
  const wasPending = pending.has(pin);
  if (token === null) pending.delete(pin);
  else pending.set(pin, token);
  if (wasPending !== pending.has(pin)) {
    listeners.get(pin)?.forEach((notify) => {
      notify();
    });
  }
}

export function finishPinFeedback(pin: string, token: symbol) {
  if (pending.get(pin) === token) setPinFeedback(pin, null);
}
