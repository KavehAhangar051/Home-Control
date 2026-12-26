"use client";

import { useCallback } from "react";

interface UseOptimisticPinStateParams {
  isPinOn: boolean;
  onTogglePin: (pin: string) => void;
  onSetPinState?: (pin: string, state: boolean, preventMqtt?: boolean) => void;
}

export function useOptimisticPinState({
  isPinOn,
  onTogglePin,
  onSetPinState,
}: UseOptimisticPinStateParams) {
  const handleTogglePinOptimistic = useCallback(
    (pin: string) => {
      void onTogglePin(pin);
    },
    [onTogglePin],
  );

  const handleSetPinStateOptimistic = useCallback(
    (pin: string, state: boolean, preventMqtt?: boolean) => {
      if (!onSetPinState) return;

      void onSetPinState(pin, state, preventMqtt);
    },
    [onSetPinState],
  );

  return {
    effectivePinOn: isPinOn,
    handleTogglePinOptimistic,
    handleSetPinStateOptimistic,
  };
}
