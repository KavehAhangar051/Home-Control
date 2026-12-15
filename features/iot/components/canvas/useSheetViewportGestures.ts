"use client";

import React from "react";
import { clampCanvasZoom, getCanvasGridStyle, getCanvasGridTransform } from "./canvasGeometry";
import type { CanvasViewport } from "./canvasTypes";
import {
  disposeCanvasNodeCulling,
  finishCanvasNodeCullingAnimation,
  prepareCanvasNodeCullingForPath,
} from "./canvasViewportCulling";
import {
  applyViewportToDom,
  createSheetViewportAnimator,
  type SheetViewportAnimator,
  setWorldPlaneInteracting,
} from "./sheetViewportAnimator";
import { installSheetGestureStateMachine } from "./useSheetViewportGestures.machine";
import type { UseSheetViewportGesturesOptions } from "./useSheetViewportGestures.types";

export type { UseSheetViewportGesturesOptions } from "./useSheetViewportGestures.types";

/**
 * Unified infinite-sheet viewport & multi-touch gesture engine.
 * Combines mouse pan/wheel, touch scroll-area delegation, finger-locked single-touch pan
 * (zero surprise inertia drift), and 2-finger pinch-to-zoom inside one pointer-ID-locked
 * state machine so 1<->2 finger transitions never jump.
 */
export function useSheetViewportGestures({
  containerRef,
  worldPlaneRef: externalWorldPlaneRef,
  gridLayerRef: externalGridLayerRef,
  viewportRef,
  setViewport,
  setViewportTransient,
  computeGridStyle = getCanvasGridStyle,
  isLocked = false,
  onBackgroundClick,
  onPanEnd,
  isAttached = true,
}: UseSheetViewportGesturesOptions) {
  const internalWorldPlaneRef = React.useRef<HTMLDivElement | null>(null);
  const internalGridLayerRef = React.useRef<HTMLDivElement | null>(null);
  const worldPlaneRef = externalWorldPlaneRef ?? internalWorldPlaneRef;
  const gridLayerRef = externalGridLayerRef ?? internalGridLayerRef;

  const [containerSize, setContainerSize] = React.useState({ width: 960, height: 600 });
  const [isPanning, setIsPanning] = React.useState(false);

  const onBackgroundClickRef = React.useRef(onBackgroundClick);
  const onPanEndRef = React.useRef(onPanEnd);
  const setViewportRef = React.useRef(setViewport);
  const setViewportTransientRef = React.useRef(setViewportTransient);
  const computeGridStyleRef = React.useRef(computeGridStyle);
  const isLockedRef = React.useRef(isLocked);
  const cachedReadoutsRef = React.useRef<HTMLElement[] | null>(null);

  const containerRectRef = React.useRef<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  React.useEffect(() => {
    onBackgroundClickRef.current = onBackgroundClick;
    onPanEndRef.current = onPanEnd;
    setViewportRef.current = setViewport;
    setViewportTransientRef.current = setViewportTransient;
    computeGridStyleRef.current = computeGridStyle;
    isLockedRef.current = isLocked;
  }, [onBackgroundClick, onPanEnd, setViewport, setViewportTransient, computeGridStyle, isLocked]);

  const primeReadoutCache = React.useCallback(() => {
    if (typeof document === "undefined") return;

    const existing = cachedReadoutsRef.current;

    if (existing && existing.length > 0 && existing[0]?.isConnected) {
      return;
    }

    cachedReadoutsRef.current = Array.from(
      document.querySelectorAll<HTMLElement>('[data-sheet-zoom-readout="true"]'),
    );
  }, []);

  const applyFastTransientViewport = React.useCallback(
    (next: CanvasViewport) => {
      viewportRef.current = next;
      const plane = worldPlaneRef.current;

      if (plane) {
        applyViewportToDom(
          containerRef.current,
          plane,
          next,
          computeGridStyleRef.current,
          gridLayerRef.current,
          cachedReadoutsRef.current,
        );
      } else {
        setViewportTransientRef.current(next);
      }
    },
    [containerRef, gridLayerRef, viewportRef, worldPlaneRef],
  );

  const commitFinalViewport = React.useCallback(
    (finalVp: CanvasViewport) => {
      const normalized: CanvasViewport = {
        x: Math.round(finalVp.x * 10) / 10,
        y: Math.round(finalVp.y * 10) / 10,
        zoom: clampCanvasZoom(finalVp.zoom),
      };

      viewportRef.current = normalized;

      const plane = worldPlaneRef.current;

      if (plane) {
        setWorldPlaneInteracting(plane, false);
        applyViewportToDom(
          containerRef.current,
          plane,
          normalized,
          computeGridStyleRef.current,
          gridLayerRef.current,
          cachedReadoutsRef.current,
        );
        finishCanvasNodeCullingAnimation(plane, normalized);
      }

      setViewportRef.current(normalized);
      onPanEndRef.current?.(normalized);
    },
    [containerRef, gridLayerRef, viewportRef, worldPlaneRef],
  );

  const syncViewportToDom = React.useCallback(
    (vp: CanvasViewport) => {
      viewportRef.current = vp;
      applyViewportToDom(
        containerRef.current,
        worldPlaneRef.current,
        vp,
        computeGridStyleRef.current,
        gridLayerRef.current,
        cachedReadoutsRef.current,
      );
    },
    [containerRef, gridLayerRef, viewportRef, worldPlaneRef],
  );

  const animatorRef = React.useRef<SheetViewportAnimator | null>(null);

  if (!animatorRef.current) {
    animatorRef.current = createSheetViewportAnimator({
      getContainer: () => containerRef.current,
      getWorldPlane: () => worldPlaneRef.current,
      getGridLayer: () => gridLayerRef.current,
      getCurrentViewport: () => viewportRef.current,
      applyTransientViewport: (next) => {
        applyFastTransientViewport(next);
      },
      commitViewport: (finalVp) => {
        commitFinalViewport(finalVp);
      },
      prepareViewportAnimation: (start, end) =>
        prepareCanvasNodeCullingForPath(containerRef.current, worldPlaneRef.current, start, end),
      finishViewportAnimation: (viewport) =>
        finishCanvasNodeCullingAnimation(worldPlaneRef.current, viewport),
    });
  }

  React.useEffect(() => {
    return () => {
      animatorRef.current?.cancelAll();
      setWorldPlaneInteracting(worldPlaneRef.current, false);
      disposeCanvasNodeCulling(worldPlaneRef.current);
    };
  }, [worldPlaneRef]);

  React.useEffect(() => {
    if (!isAttached) return;
    primeReadoutCache();
    syncViewportToDom(viewportRef.current);
  }, [isAttached, primeReadoutCache, syncViewportToDom, viewportRef]);

  React.useEffect(() => {
    const el = containerRef.current;

    if (!isAttached || !el) return;

    const updateRect = () => {
      const rect = el.getBoundingClientRect();

      if (rect.width > 0 && rect.height > 0) {
        containerRectRef.current = {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
        };
        const width = Math.round(rect.width);
        const height = Math.round(rect.height);

        setContainerSize((prev) =>
          prev.width === width && prev.height === height ? prev : { width, height },
        );
      }
    };

    let rectFrameId: number | null = null;

    const scheduleRectUpdate = () => {
      if (rectFrameId !== null) return;

      rectFrameId = requestAnimationFrame(() => {
        rectFrameId = null;
        updateRect();
      });
    };

    const onScroll = (event: Event) => {
      const target = event.target;

      if (target === window || (target instanceof Node && target !== el && target.contains(el))) {
        scheduleRectUpdate();
      }
    };

    updateRect();
    const observer = new ResizeObserver(scheduleRectUpdate);
    observer.observe(el);
    window.addEventListener("resize", scheduleRectUpdate, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });

    return () => {
      observer.disconnect();

      if (rectFrameId !== null) cancelAnimationFrame(rectFrameId);
      window.removeEventListener("resize", scheduleRectUpdate);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [containerRef, isAttached]);

  const animateToViewport = React.useCallback(
    (target: CanvasViewport, durationMs = 260) => {
      primeReadoutCache();
      animatorRef.current?.animateToViewport(target, durationMs);
    },
    [primeReadoutCache],
  );

  const handleZoomBy = React.useCallback(
    (delta: number, focalClientX?: number, focalClientY?: number) => {
      primeReadoutCache();
      const rect = containerRectRef.current ?? containerRef.current?.getBoundingClientRect();

      const anchorX =
        focalClientX !== undefined && rect ? focalClientX - rect.left : containerSize.width / 2;

      const anchorY =
        focalClientY !== undefined && rect ? focalClientY - rect.top : containerSize.height / 2;

      animatorRef.current?.queueSmoothFocalZoom(delta, anchorX, anchorY);
    },
    [containerRef, containerSize, primeReadoutCache],
  );

  const startSinglePanRef = React.useRef<(e: React.PointerEvent<HTMLDivElement>) => void>(() => {});

  React.useEffect(() => {
    const el = containerRef.current;

    if (!isAttached || !el) return;

    return installSheetGestureStateMachine({
      el,
      worldPlaneRef,
      viewportRef,
      animatorRef,
      cachedReadoutsRef,
      containerRectRef,
      isLockedRef,
      onBackgroundClickRef,
      primeReadoutCache,
      applyFastTransientViewport,
      commitFinalViewport,
      setIsPanning,
      startSinglePanRef,
    });
  }, [
    applyFastTransientViewport,
    commitFinalViewport,
    containerRef,
    isAttached,
    primeReadoutCache,
    viewportRef,
    worldPlaneRef,
  ]);

  const handleCanvasPointerDown = React.useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    startSinglePanRef.current(e);
  }, []);

  const handleCanvasContextMenu = React.useCallback((e: React.MouseEvent<HTMLElement>) => {
    // SAFETY: MouseEvent target in DOM is an HTMLElement
    const target = e.target as HTMLElement | null;

    if (target?.closest("input, textarea, select, [contenteditable='true']")) return;

    e.preventDefault();
  }, []);

  const initialGridStyle = React.useMemo<React.CSSProperties>(() => {
    const grid = getCanvasGridTransform(0, 0, 1);

    return {
      inset: -48,
      backgroundImage: "radial-gradient(circle, var(--border-color) 1.25px, transparent 1.25px)",
      backgroundPosition: "48px 48px",
      backgroundSize: grid.backgroundSize,
      transform: grid.transform,
      willChange: "transform",
    };
  }, []);

  return {
    worldPlaneRef,
    gridLayerRef,
    initialGridStyle,
    containerSize,
    isPanning,
    animateToViewport,
    syncViewportToDom,
    handleZoomBy,
    handleCanvasPointerDown,
    handleCanvasContextMenu,
  };
}
