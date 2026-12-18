import { m } from "motion/react";
import type { PointerEvent } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Mic } from "@/components/ui/hugeicons-groups/shell";
import { SPRING_PRESS } from "@/lib/ease";
import type { VoiceCommandButtonProps } from "./types";

interface HorizontalVoiceButtonProps extends VoiceCommandButtonProps {
  isListening: boolean;
  handlePointerDown: (e: PointerEvent) => void;
  handlePointerUp: (e: PointerEvent) => void;
  handlePointerCancel: (e: PointerEvent) => void;
}

export default function HorizontalVoiceButton({
  animationsEnabled,
  isListening,
  handlePointerDown,
  handlePointerUp,
  handlePointerCancel,
}: HorizontalVoiceButtonProps) {
  const dashboardReduced = useDashboardReducedMotion();
  const reduceMotion = !animationsEnabled || dashboardReduced;

  return (
    <m.button
      type="button"
      whileTap={reduceMotion ? undefined : { scale: 0.96, transition: SPRING_PRESS }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onContextMenu={(e) => e.preventDefault()}
      style={{ touchAction: "none" }}
      className={`p-2 md:p-2.5 transition-[color,background-color,border-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none border rounded-xl flex justify-center items-center group select-none ${
        isListening
          ? "bg-accent4-transparent border-accent4 text-accent4"
          : "bg-card-bg-solid md:hover:bg-card-hover-bg border-border-color text-text-secondary md:hover:text-accent3 md:hover:border-accent3"
      }`}
      aria-label="فرمان صوتی (نگه دار)"
    >
      <Mic
        aria-hidden="true"
        className={`size-4 transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none ${isListening && !reduceMotion ? "animate-pulse scale-110" : !reduceMotion ? "can-hover:group-hover:scale-110" : ""}`}
      />
    </m.button>
  );
}
