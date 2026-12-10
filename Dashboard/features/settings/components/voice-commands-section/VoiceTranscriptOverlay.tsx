import { AnimatePresence, m } from "motion/react";
import { TextShimmer } from "@/components/motion/text-shimmer";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { TRANSITION_ENTER_QUICK, TRANSITION_EXIT_QUICK } from "@/lib/ease";

interface Props {
  isListening: boolean;
  voiceTranscript: string;
}

export function VoiceTranscriptOverlay({ isListening, voiceTranscript }: Props) {
  const reduceMotion = useDashboardReducedMotion();

  return (
    <AnimatePresence>
      {isListening && (
        <m.div
          key="voice-transcript-overlay"
          initial={reduceMotion ? false : { opacity: 0, y: -6, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={
            reduceMotion
              ? { opacity: 0, transition: { duration: 0 } }
              : { opacity: 0, y: -6, scale: 0.96, transition: TRANSITION_EXIT_QUICK }
          }
          transition={reduceMotion ? { duration: 0 } : TRANSITION_ENTER_QUICK}
          className="mt-4 min-w-0 max-w-full overflow-hidden"
        >
          <div className="bg-accent4-transparent border border-accent4 rounded-2xl p-4 flex flex-col items-center justify-center gap-3 relative shadow-lg shadow-accent4/10">
            <div
              className={`absolute inset-0 bg-accent4 opacity-10 rounded-2xl ${
                reduceMotion ? "" : "animate-pulse"
              }`}
            />
            <div className="flex items-center gap-3 z-10">
              <div
                className={`size-2 rounded-full bg-accent4 ${reduceMotion ? "" : "animate-ping"}`}
              />
              <TextShimmer tone="accent4" duration={1.7} className="text-sm font-semibold">
                در حال شنیدن...
              </TextShimmer>
              <div
                className={`size-2 rounded-full bg-accent4 ${reduceMotion ? "" : "animate-ping"}`}
              />
            </div>
            <div className="z-10 min-h-[2.5rem] flex items-center justify-center">
              <p
                dir="auto"
                className="max-w-full break-words text-center text-xl font-bold leading-8 text-text-primary sm:text-2xl"
              >
                {voiceTranscript ? `« ${voiceTranscript} »` : "..."}
              </p>
            </div>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
