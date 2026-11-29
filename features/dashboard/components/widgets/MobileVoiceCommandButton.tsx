import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { Mic } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { SPRING_PRESS, TRANSITION_ENTER_QUICK, TRANSITION_EXIT_QUICK } from "@/lib/ease";
import { useMobileVoiceCommand } from "../../hooks/useMobileVoiceCommand";

export default function MobileVoiceCommandButton() {
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const prefersReduced = useReducedMotion();
  const reduceMotion = !animationsEnabled || Boolean(prefersReduced);
  const activeGroupId = useIoTStore((s) => s.activeGroupId);
  const activeSegmentId = useIoTStore((s) => s.activeSegmentId);

  const { isListening, handlePointerDown, handlePointerUp, handlePointerCancel } =
    useMobileVoiceCommand();

  const isDragging = !!activeGroupId || !!activeSegmentId;

  return (
    <AnimatePresence>
      {!isDragging && (
        <Tooltip>
          <TooltipTrigger
            render={
              <m.button
                key="mobile-voice-command-btn"
                initial={reduceMotion ? false : { opacity: 0, scale: 0.9, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={
                  reduceMotion
                    ? { opacity: 0, transition: { duration: 0 } }
                    : { opacity: 0, scale: 0.9, y: 12, transition: TRANSITION_EXIT_QUICK }
                }
                transition={reduceMotion ? { duration: 0 } : TRANSITION_ENTER_QUICK}
                whileTap={reduceMotion ? undefined : { scale: 0.95, transition: SPRING_PRESS }}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
                onContextMenu={(e) => e.preventDefault()}
                style={{ touchAction: "none" }}
                aria-label="فرمان صوتی (نگه دارید)"
                className={`sm:hidden fixed bottom-6 left-6 z-50 p-3.5 rounded-xl flex justify-center items-center select-none transition-[background-color,border-color,color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-ring ${
                  isListening
                    ? "bg-accent4 border border-accent4 text-accent4-foreground"
                    : "bg-card-hover-bg border border-border-color text-text-secondary hover:text-text-primary"
                }`}
              >
                <Mic
                  strokeWidth={1.5}
                  className={`size-5 ${isListening && !reduceMotion ? "animate-pulse" : ""}`}
                />
              </m.button>
            }
          />
          <TooltipContent>فرمان صوتی (نگه دارید)</TooltipContent>
        </Tooltip>
      )}
    </AnimatePresence>
  );
}
