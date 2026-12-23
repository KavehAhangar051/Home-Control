import { getIoTStoreSnapshot } from "../storeBridge";

export interface MinimalLocalSocket {
  readonly url?: string;
  readyState: number;
  send: (data: string | ArrayBufferLike | ArrayBufferView) => void;
  close: () => void;
}

const WS_OPEN_READY_STATE = 1;

let localWs: MinimalLocalSocket | null = null;

type StateCallback = (pin: string, state: boolean) => void;

const stateCallbacks = new Set<StateCallback>();

export const getLocalWs = () => localWs;

export const setLocalWs = (ws: MinimalLocalSocket | null) => {
  localWs = ws;
};

/**
 * Sends a binary protocol frame over the active Local WebSocket when connected.
 * Returns true if the browser send call completed without throwing, not when the ESP32
 * acknowledges or applies the command; false tells callers to fall back to MQTT.
 */
export const sendLocalWsBinaryFrame = (frame: Uint8Array): boolean => {
  const snapshot = getIoTStoreSnapshot();

  if (!snapshot.isLocalWebSocketConnected || localWs?.readyState !== WS_OPEN_READY_STATE) {
    return false;
  }

  try {
    localWs.send(frame);

    return true;
  } catch (error) {
    console.warn("[LocalWS] Binary frame send failed; falling back to MQTT.", error);

    return false;
  }
};

export interface IrLearnedEventPayload {
  busId: number;
  encoding: 4 | 5; // 4=IrNec, 5=IrRaw
  hex: string;
}

type IrLearnedCallback = (payload: IrLearnedEventPayload) => void;

const irLearnedCallbacks = new Set<IrLearnedCallback>();

export const onLocalStateUpdate = (callback: StateCallback) => {
  stateCallbacks.add(callback);

  return () => {
    stateCallbacks.delete(callback);
  };
};

export const dispatchLocalState = (pin: string, state: boolean) => {
  for (const callback of stateCallbacks) callback(pin, state);
};

export const onIrLearned = (callback: IrLearnedCallback) => {
  irLearnedCallbacks.add(callback);

  return () => {
    irLearnedCallbacks.delete(callback);
  };
};

export const dispatchIrLearned = (payload: IrLearnedEventPayload) => {
  for (const callback of irLearnedCallbacks) callback(payload);
};
