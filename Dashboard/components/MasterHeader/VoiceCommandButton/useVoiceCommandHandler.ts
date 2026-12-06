import type { PointerEvent } from "react";
import { useDashboardActions } from "@/features/dashboard/context/DashboardContext";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { useVoiceCommand } from "@/features/iot/hooks/useVoiceCommand";
import { debugLog } from "@/lib/debug";
import { triggerHaptic } from "@/lib/haptics";
import { executeVoiceCommand } from "./utils";

export interface UseVoiceCommandHandlerOptions {
  openSettingsOnStart?: boolean;
}

/**
 * Shared push-to-talk pointer handler for both desktop sidebar and mobile floating buttons.
 * Encapsulates pointer capture, SpeechRecognition completion callback, and command execution (DRY).
 */
export function useVoiceCommandHandler(options: UseVoiceCommandHandlerOptions = {}) {
  const { openSettingsOnStart = true } = options;

  const { isListening, transcript, startListening, stopListening, cancelListening } =
    useVoiceCommand();

  const { handleSetPinState, handleBatchPinState } = useDashboardActions();
  const setIsMenuOpen = useIoTStore((s) => s.setIsMenuOpen);
  const setActiveSettingsTab = useIoTStore((s) => s.setActiveSettingsTab);

  const showToast = useIoTStore((s) => s.showToast);

  const handlePointerDown = (e: PointerEvent) => {
    if (!e.isPrimary || e.button !== 0 || isListening) return;

    e.preventDefault();

    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch (error) {
      debugLog.warn("VoiceCommand", "Could not capture the push-to-talk pointer.", error);
    }

    triggerHaptic("voice");

    if (openSettingsOnStart) {
      setIsMenuOpen(true);
      setActiveSettingsTab("voice");
    }

    const { voiceCommands: configuredCommands, segments: configuredSegments } =
      useIoTStore.getState();

    const contextualPhrases = Array.from(
      new Set(
        [
          ...(configuredCommands ?? []).map((command) => command.phrase),
          ...configuredSegments.map((segment) => segment.title),
        ].flatMap((phrase) => {
          const words = phrase.trim().split(/\\s+/).filter(Boolean);

          if (words.length === 0) return [];

          if (words.length <= 2) return [words.join(" ")];

          return words.slice(0, -1).map((word, index) => `${word} ${words[index + 1]}`);
        }),
      ),
    ).slice(0, 100);

    startListening(
      (finalTranscript) => {
        const { voiceCommands, macros, segments } = useIoTStore.getState();
        executeVoiceCommand(finalTranscript, {
          voiceCommands,
          macros,
          segments,
          handleSetPinState,
          handleBatchPinState,
          showToast,
        });
      },
      { contextualPhrases },
    );
  };

  const releasePointer = (e: PointerEvent) => {
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch (error) {
      debugLog.warn("VoiceCommand", "Pointer capture was already released.", error);
    }
  };

  const releaseAndStop = (e: PointerEvent) => {
    e.preventDefault();
    releasePointer(e);
    triggerHaptic("tap");
    stopListening();
  };

  const cancelPointer = (e: PointerEvent) => {
    e.preventDefault();
    releasePointer(e);
    triggerHaptic("tap");
    cancelListening();
  };

  return {
    isListening,
    transcript,
    handlePointerDown,
    handlePointerUp: releaseAndStop,
    handlePointerCancel: cancelPointer,
  };
}
