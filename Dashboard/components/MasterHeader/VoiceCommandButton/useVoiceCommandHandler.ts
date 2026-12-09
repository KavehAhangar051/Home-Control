import type { KeyboardEvent, PointerEvent } from "react";
import { useDashboardActions } from "@/features/dashboard/context/DashboardContext";
import { buildVoskGrammarHints, usePreferencesStore } from "@/features/iot";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { useVoiceCommand } from "@/features/iot/hooks/useVoiceCommand";
import { debugLog } from "@/lib/debug";
import { triggerHaptic } from "@/lib/haptics";
import { executeVoiceCommandFromCandidates } from "./utils";

export interface UseVoiceCommandHandlerOptions {
  openSettingsOnStart?: boolean;
}

/**
 * Shared push-to-talk pointer and keyboard handler for desktop sidebar and mobile dock buttons.
 * Encapsulates pointer capture, keyboard parity, SpeechRecognition completion callback, and execution.
 */
export function useVoiceCommandHandler(options: UseVoiceCommandHandlerOptions = {}) {
  const { openSettingsOnStart = true } = options;

  const { isListening, transcript, startListening, stopListening, cancelListening } =
    useVoiceCommand();

  const { handleSetPinState, handleBatchPinState } = useDashboardActions();
  const setIsMenuOpen = useIoTStore((s) => s.setIsMenuOpen);
  const setActiveSettingsTab = useIoTStore((s) => s.setActiveSettingsTab);

  const showToast = useIoTStore((s) => s.showToast);

  const beginListening = () => {
    triggerHaptic("voice");

    if (openSettingsOnStart) {
      setIsMenuOpen(true);
      setActiveSettingsTab("voice");
    }

    const { voiceCommands: configuredCommands, segments: configuredSegments } =
      useIoTStore.getState();

    const { voskGrammarBiasEnabled, alwaysOnWakeWord } = usePreferencesStore.getState();

    const contextualPhrases = Array.from(
      new Set(
        [
          ...(configuredCommands ?? []).map((command) => command.phrase),
          ...configuredSegments.map((segment) => segment.title),
        ].flatMap((phrase) => {
          const words = phrase.trim().split(/\s+/).filter(Boolean);

          if (words.length === 0) return [];

          if (words.length <= 2) return [words.join(" ")];

          return words.slice(0, -1).map((word, index) => `${word} ${words[index + 1]}`);
        }),
      ),
    ).slice(0, 100);

    const grammarPhrases = voskGrammarBiasEnabled
      ? buildVoskGrammarHints({
          segments: configuredSegments,
          voiceCommands: configuredCommands,
          wakeWord: alwaysOnWakeWord,
        })
      : undefined;

    startListening(
      (finalTranscript, alternatives) => {
        const { voiceCommands, macros, segments } = useIoTStore.getState();

        const candidates =
          alternatives && alternatives.length > 0
            ? [finalTranscript, ...alternatives]
            : [finalTranscript];

        executeVoiceCommandFromCandidates(candidates, {
          voiceCommands,
          macros,
          segments,
          handleSetPinState,
          handleBatchPinState,
          showToast,
        });
      },
      {
        contextualPhrases,
        grammarPhrases,
        useGrammarBias: voskGrammarBiasEnabled,
      },
    );
  };

  const handlePointerDown = (e: PointerEvent) => {
    if (!e.isPrimary || e.button !== 0 || isListening) return;

    e.preventDefault();

    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch (error) {
      debugLog.warn("VoiceCommand", "Could not capture the push-to-talk pointer.", error);
    }

    beginListening();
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

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && isListening) {
      e.preventDefault();
      triggerHaptic("tap");
      cancelListening();

      return;
    }

    if ((e.key === " " || e.key === "Enter") && !e.repeat && !isListening) {
      e.preventDefault();
      beginListening();
    }
  };

  const handleKeyUp = (e: KeyboardEvent) => {
    if ((e.key === " " || e.key === "Enter") && isListening) {
      e.preventDefault();
      triggerHaptic("tap");
      stopListening();
    }
  };

  return {
    isListening,
    transcript,
    handlePointerDown,
    handlePointerUp: releaseAndStop,
    handlePointerCancel: cancelPointer,
    handleKeyDown,
    handleKeyUp,
  };
}
