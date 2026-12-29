"use client";

/**
 * In-page film player for a dimensional-drawing motion scene.
 *
 * The skill's canonical render targets are Claude Motion (primary) and a
 * headless Playwright+ffmpeg MP4 export. This sandbox has neither a browser
 * nor ffmpeg, so the same pure-function-of-time scene is replayed live in the
 * page with requestAnimationFrame: play/pause, scrubber, beat captions, and a
 * prefers-reduced-motion still. The scene file stays renderer-agnostic and
 * can be exported to MP4 later with the skill's headless adapter.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { createDwKit, type DwKit, type DwSceneDef } from "./dwMotion";
import { createDialogScene } from "./dialogScene";
import { createSegmentScene } from "./segmentScene";

export type SheetFilmKind = "dialog" | "segment";

/** Scene-time seconds; the scenes scale time internally with `t / 0.85`. */
const SCENE_DURATION_S = 11;
const REAL_DURATION_S = SCENE_DURATION_S * 0.85;

const BEATS: readonly (readonly [number, string])[] = [
  [0, "Close-up — header"],
  [1.96, "Pull back — plan view"],
  [3.57, "Layers lift — exploded view"],
  [6.12, "Pull back — full sheet"],
  [7.82, "Hold"],
];

function beatLabelAt(t: number): string {
  let label = BEATS[0]![1];

  for (const [start, text] of BEATS) {
    if (t >= start) label = text;
  }

  return label;
}

interface SheetFilmProps {
  readonly sceneKind: SheetFilmKind;
  readonly label: string;
}

export function SheetFilm({ sceneKind, label }: SheetFilmProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const scrubRef = useRef<HTMLInputElement>(null);
  const kitRef = useRef<DwKit | null>(null);
  const sceneRef = useRef<DwSceneDef | null>(null);
  const rafRef = useRef<number>(0);
  const startRef = useRef(0);
  const baseTRef = useRef(0);
  const playingRef = useRef(false);

  const [scale, setScale] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [beat, setBeat] = useState<string>(BEATS[0]![1]);

  const sceneFactory = useMemo(
    () => (sceneKind === "dialog" ? createDialogScene : createSegmentScene),
    [sceneKind],
  );

  useEffect(() => {
    const host = hostRef.current;
    const wrap = wrapRef.current;

    if (!host || !wrap) return;

    const kit = createDwKit(host);
    kitRef.current = kit;
    const scene = sceneFactory();
    sceneRef.current = scene;
    scene.init(kit);
    scene.render(0, kit);

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setReducedMotion(true);
      scene.render(REAL_DURATION_S, kit);

      if (scrubRef.current) scrubRef.current.value = String(REAL_DURATION_S);
      setBeat(beatLabelAt(REAL_DURATION_S));
      setEnded(true);
    }

    const resize = () => {
      const w = wrap.clientWidth;

      if (w > 0) setScale(w / 1920);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(rafRef.current);
      playingRef.current = false;
    };
  }, [sceneFactory]);

  function renderAt(t: number) {
    const kit = kitRef.current;
    const scene = sceneRef.current;

    if (kit && scene) scene.render(Math.min(Math.max(t, 0), REAL_DURATION_S), kit);

    if (scrubRef.current) scrubRef.current.value = String(t);
    setBeat(beatLabelAt(t));
  }

  function stopLoop() {
    cancelAnimationFrame(rafRef.current);
    playingRef.current = false;
    setPlaying(false);
  }

  function tick(now: number) {
    if (!playingRef.current) return;
    const t = baseTRef.current + (now - startRef.current) / 1000;

    if (t >= REAL_DURATION_S) {
      renderAt(REAL_DURATION_S);
      baseTRef.current = REAL_DURATION_S;
      setEnded(true);
      stopLoop();

      return;
    }

    renderAt(t);
    rafRef.current = requestAnimationFrame(tick);
  }

  function handlePlayPause() {
    if (reducedMotion) return;

    if (playingRef.current) {
      baseTRef.current += (performance.now() - startRef.current) / 1000;
      stopLoop();

      return;
    }

    if (baseTRef.current >= REAL_DURATION_S) baseTRef.current = 0;
    setEnded(false);
    playingRef.current = true;
    setPlaying(true);
    startRef.current = performance.now();
    rafRef.current = requestAnimationFrame(tick);
  }

  function handleScrub(value: number) {
    if (playingRef.current) stopLoop();
    baseTRef.current = value;
    setEnded(value >= REAL_DURATION_S);
    renderAt(value);
  }

  const playLabel = reducedMotion
    ? "Film unavailable (reduced motion)"
    : playing
      ? "Pause"
      : ended
        ? "Replay film"
        : "Play film";

  return (
    <div>
      <div
        ref={wrapRef}
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: "1920 / 1080",
          overflow: "hidden",
          background: "#ffffff",
          boxShadow: "0 1px 3px rgba(0,0,0,.12)",
        }}
      >
        <div
          ref={hostRef}
          className="dd-film"
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: 1920,
            height: 1080,
            transformOrigin: "0 0",
            transform: `scale(${scale})`,
          }}
        />
      </div>
      <div className="dd-filmbar">
        <button
          type="button"
          className="dd-filmbtn"
          onClick={handlePlayPause}
          disabled={reducedMotion}
          aria-label={`${playLabel} — ${label}`}
        >
          {playLabel}
        </button>
        <input
          ref={scrubRef}
          type="range"
          className="dd-scrub"
          min={0}
          max={REAL_DURATION_S}
          step={0.01}
          defaultValue={0}
          disabled={reducedMotion}
          onInput={(event) => handleScrub(Number(event.currentTarget.value))}
          aria-label={`Scrub ${label}`}
        />
        <span className="dd-beat" aria-live="polite">
          {label} · {beat}
        </span>
      </div>
    </div>
  );
}
