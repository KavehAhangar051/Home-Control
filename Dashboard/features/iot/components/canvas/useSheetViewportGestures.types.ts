import type * as React from "react";
import type { CanvasGridStyle } from "./canvasGeometry";
import type { CanvasViewport } from "./canvasTypes";
import type { SheetViewportAnimator } from "./sheetViewportAnimator";

export interface UseSheetViewportGesturesOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
  worldPlaneRef?: React.RefObject<HTMLDivElement | null>;
  gridLayerRef?: React.RefObject<HTMLDivElement | null>;
  viewportRef: React.RefObject<CanvasViewport>;
  setViewport: (updater: CanvasViewport | ((prev: CanvasViewport) => CanvasViewport)) => void;
  setViewportTransient: (
    updater: CanvasViewport | ((prev: CanvasViewport) => CanvasViewport),
  ) => void;
  computeGridStyle?: (x: number, y: number, zoom: number) => CanvasGridStyle;
  isLocked?: boolean;
  onBackgroundClick?: () => void;
  onPanEnd?: (finalViewport: CanvasViewport) => void;
  isAttached?: boolean;
}

export type ActiveGesture =
  | { mode: "idle" }
  | {
      mode: "pan";
      pointerId: number;
      pointerType: string;
      isRightOrMiddle: boolean;
      startedOnNode: boolean;
      startedOnInteractiveControl: boolean;
      scrollAreaEl: HTMLElement | null;
      startX: number;
      startY: number;
      initialVpX: number;
      initialVpY: number;
      hasExceededThreshold: boolean;
      lastX: number;
      lastY: number;
      lastTime: number;
      vx: number;
      vy: number;
      postPinchSettleUntil: number;
    }
  | {
      mode: "scroll-child";
      pointerId: number;
      scrollEl: HTMLElement;
      startX: number;
      startY: number;
      lastY: number;
      hasExceededThreshold: boolean;
    }
  | {
      mode: "pinch";
      p1Id: number;
      p2Id: number;
      startDist: number;
      startZoom: number;
      lastZoom: number;
      worldX: number;
      worldY: number;
    };

/** Cached container bounding box; avoids layout reads inside gesture frames. */
export interface ContainerRectSnapshot {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Dependencies shared between the hook shell and the gesture state machine. */
export interface SheetGestureMachineParams {
  el: HTMLElement;
  worldPlaneRef: React.RefObject<HTMLDivElement | null>;
  viewportRef: React.RefObject<CanvasViewport>;
  animatorRef: React.RefObject<SheetViewportAnimator | null>;
  cachedReadoutsRef: React.RefObject<HTMLElement[] | null>;
  containerRectRef: React.RefObject<ContainerRectSnapshot | null>;
  isLockedRef: React.RefObject<boolean>;
  onBackgroundClickRef: React.RefObject<(() => void) | undefined>;
  primeReadoutCache: () => void;
  applyFastTransientViewport: (next: CanvasViewport) => void;
  commitFinalViewport: (finalVp: CanvasViewport) => void;
  setIsPanning: (value: boolean) => void;
  startSinglePanRef: React.RefObject<(e: React.PointerEvent<HTMLDivElement>) => void>;
}

export interface SheetWheelZoomHandle {
  cancelPending: () => void;
  detach: () => void;
}
