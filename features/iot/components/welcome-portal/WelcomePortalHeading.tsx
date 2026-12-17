"use client";

import { useEffect, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";

const TITLE_PREFIX = "کنترل هوشمند";
const TITLE_WORDS = ["روشنایی.", "تجهیزات.", "اتوماسیون."] as const;

export function WelcomePortalHeading() {
  const reduceMotion = useDashboardReducedMotion();
  const [wordIndex, setWordIndex] = useState(0);
  const activeWord = TITLE_WORDS[wordIndex] ?? TITLE_WORDS[0];

  useEffect(() => {
    if (reduceMotion) {
      setWordIndex(0);

      return;
    }

    if (wordIndex >= TITLE_WORDS.length - 1) return;

    const timeoutId = window.setTimeout(() => {
      setWordIndex((current) => Math.min(current + 1, TITLE_WORDS.length - 1));
    }, 1400);

    return () => window.clearTimeout(timeoutId);
  }, [reduceMotion, wordIndex]);

  return (
    <h2 id="welcome-portal-title" className="heading-hero" dir="rtl">
      {TITLE_PREFIX}\u00a0{activeWord}
    </h2>
  );
}
