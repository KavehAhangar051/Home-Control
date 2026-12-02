"use client";

import { useEffect } from "react";

let audioModulePromise: Promise<typeof import("@/lib/audio")> | null = null;

function loadAudioModule(): Promise<typeof import("@/lib/audio")> {
  if (!audioModulePromise) {
    audioModulePromise = import("@/lib/audio");
  }

  return audioModulePromise;
}

export default function AudioInitializer() {
  useEffect(() => {
    const handleFirstGesture = () => {
      void Promise.all([loadAudioModule(), import("@/lib/audio/context")]).then(
        ([, { audioContextManager }]) => {
          audioContextManager.unlock();
        },
      );
      window.removeEventListener("pointerdown", handleFirstGesture, true);
      window.removeEventListener("keydown", handleFirstGesture, true);
    };

    window.addEventListener("pointerdown", handleFirstGesture, {
      capture: true,
      once: true,
      passive: true,
    });
    window.addEventListener("keydown", handleFirstGesture, {
      capture: true,
      once: true,
      passive: true,
    });

    return () => {
      window.removeEventListener("pointerdown", handleFirstGesture, true);
      window.removeEventListener("keydown", handleFirstGesture, true);
    };
  }, []);

  return null;
}
