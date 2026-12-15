import type * as React from "react";
import { readPointerEvent } from "@/lib/capabilityProbe";
import { dashboardFrames } from "@/lib/dashboardFrames";
import { clampCanvasZoom } from "./canvasGeometry";
import { setWorldPlaneInteracting } from "./sheetViewportAnimator";
import {
  LEFT_PAN_DRAG_THRESHOLD_PX,
  MIN_PINCH_DISTANCE_PX,
  POST_PINCH_REENTRY_THRESHOLD_PX,
  POST_PINCH_SETTLE_MS,
  TOUCH_PAN_DRAG_THRESHOLD_PX,
  TOUCH_SCROLL_AREA_DRAG_THRESHOLD_PX,
} from "./useSheetViewportGestures.constants";
import {
  canScrollElementVertically,
  installOneShotClickSuppressor,
  isAlwaysBlockedInputTarget,
  isInteractiveControlTarget,
} from "./useSheetViewportGestures.targets";
import type { ActiveGesture, SheetGestureMachineParams } from "./useSheetViewportGestures.types";
import { installSheetWheelZoom } from "./useSheetViewportGestures.wheel";

/**
 * Pointer-ID-locked pan / pinch / scroll-child state machine with 1<->2 finger
 * transitions that never jump. Returns the listener cleanup function.
 */
export function installSheetGestureStateMachine(params: SheetGestureMachineParams): () => void {
  const {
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
  } = params;

  const wheelZoom = installSheetWheelZoom({
    el,
    containerRectRef,
    cachedReadoutsRef,
    animatorRef,
    primeReadoutCache,
  });

  const touchPointers = new Map<number, { x: number; y: number }>();
  let gesture: ActiveGesture = { mode: "idle" };
  let frameId: number | null = null;
  let pendingPanEvent: PointerEvent | null = null;
  let pinchMoved = false;
  let scrollFrameId: number | null = null;
  let pendingScrollChildY: number | null = null;

  const flushScrollChildMove = () => {
    const pendingFrameId = scrollFrameId;
    scrollFrameId = null;

    if (pendingFrameId !== null) {
      dashboardFrames.cancel(pendingFrameId);
    }

    const nextY = pendingScrollChildY;
    pendingScrollChildY = null;

    if (nextY === null || gesture.mode !== "scroll-child") return;

    const deltaY = nextY - gesture.lastY;
    gesture.lastY = nextY;

    if (deltaY !== 0) {
      gesture.scrollEl.scrollTop -= deltaY;
    }
  };

  const cancelScrollChildFrame = () => {
    if (scrollFrameId !== null) {
      dashboardFrames.cancel(scrollFrameId);
      scrollFrameId = null;
    }

    pendingScrollChildY = null;
  };

  const cancelFrame = () => {
    if (frameId !== null) {
      dashboardFrames.cancel(frameId);
      frameId = null;
    }

    pendingPanEvent = null;
  };

  const initializePinchFromTouches = () => {
    if (touchPointers.size < 2) return;

    flushScrollChildMove();
    cancelFrame();
    animatorRef.current?.cancelAll();
    setWorldPlaneInteracting(worldPlaneRef.current, true);
    primeReadoutCache();
    setIsPanning(false);

    const touchEntries = touchPointers.entries();
    const firstTouch = touchEntries.next().value;
    const secondTouch = touchEntries.next().value;

    if (!firstTouch || !secondTouch) return;

    const [p1Id, p1] = firstTouch;
    const [p2Id, p2] = secondTouch;
    const measured = el.getBoundingClientRect();
    containerRectRef.current = {
      left: measured.left,
      top: measured.top,
      width: measured.width,
      height: measured.height,
    };
    const midX = (p1.x + p2.x) / 2 - measured.left;
    const midY = (p1.y + p2.y) / 2 - measured.top;
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const curr = viewportRef.current;

    pinchMoved = false;
    gesture = {
      mode: "pinch",
      p1Id,
      p2Id,
      startDist: dist,
      startZoom: curr.zoom,
      lastZoom: curr.zoom,
      worldX: (midX - curr.x) / curr.zoom,
      worldY: (midY - curr.y) / curr.zoom,
    };
  };

  const applyPinchFrame = () => {
    frameId = null;

    if (gesture.mode !== "pinch") return;

    const p1 = touchPointers.get(gesture.p1Id);
    const p2 = touchPointers.get(gesture.p2Id);

    if (!p1 || !p2) return;

    const rect = containerRectRef.current ?? el.getBoundingClientRect();
    const midX = (p1.x + p2.x) / 2 - rect.left;
    const midY = (p1.y + p2.y) / 2 - rect.top;
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);

    if (gesture.startDist < MIN_PINCH_DISTANCE_PX) {
      if (dist >= MIN_PINCH_DISTANCE_PX) {
        const curr = viewportRef.current;
        gesture.startDist = dist;
        gesture.startZoom = curr.zoom;
        gesture.lastZoom = curr.zoom;
        gesture.worldX = (midX - curr.x) / curr.zoom;
        gesture.worldY = (midY - curr.y) / curr.zoom;
      }

      return;
    }

    if (dist < 6) return;

    const candidateZoom = clampCanvasZoom(gesture.startZoom * (dist / gesture.startDist));
    const frameRatio = candidateZoom / Math.max(0.1, gesture.lastZoom);

    if (frameRatio > 1.8 || frameRatio < 0.55) {
      return;
    }

    gesture.lastZoom = candidateZoom;
    pinchMoved = true;
    const nextX = Math.round((midX - gesture.worldX * candidateZoom) * 10) / 10;
    const nextY = Math.round((midY - gesture.worldY * candidateZoom) * 10) / 10;

    applyFastTransientViewport({ x: nextX, y: nextY, zoom: candidateZoom });
  };

  const applyPanMove = (moveEvent: PointerEvent) => {
    if (gesture.mode !== "pan" || moveEvent.pointerId !== gesture.pointerId) return;

    const now = performance.now();

    if (gesture.postPinchSettleUntil > 0 && now < gesture.postPinchSettleUntil) {
      gesture.startX = moveEvent.clientX;
      gesture.startY = moveEvent.clientY;
      gesture.lastX = moveEvent.clientX;
      gesture.lastY = moveEvent.clientY;
      gesture.lastTime = now;

      return;
    }

    let dx = moveEvent.clientX - gesture.startX;
    let dy = moveEvent.clientY - gesture.startY;

    const isVerticalTouchOnScrollArea =
      gesture.pointerType === "touch" &&
      gesture.scrollAreaEl !== null &&
      Math.abs(dy) >= Math.abs(dx);

    const threshold = gesture.isRightOrMiddle
      ? 0
      : gesture.pointerType === "touch"
        ? gesture.postPinchSettleUntil > 0
          ? POST_PINCH_REENTRY_THRESHOLD_PX
          : isVerticalTouchOnScrollArea
            ? TOUCH_SCROLL_AREA_DRAG_THRESHOLD_PX
            : TOUCH_PAN_DRAG_THRESHOLD_PX
        : LEFT_PAN_DRAG_THRESHOLD_PX;

    if (!gesture.hasExceededThreshold) {
      if (dx * dx + dy * dy < threshold * threshold) return;

      // Hand off vertical scroll inside overflowing group bodies to scroll-child when appropriate
      if (
        isVerticalTouchOnScrollArea &&
        gesture.scrollAreaEl &&
        canScrollElementVertically(gesture.scrollAreaEl, dy)
      ) {
        installOneShotClickSuppressor(el);
        gesture.scrollAreaEl.scrollTop -= dy;
        gesture = {
          mode: "scroll-child",
          pointerId: gesture.pointerId,
          scrollEl: gesture.scrollAreaEl,
          startX: gesture.startX,
          startY: gesture.startY,
          lastY: moveEvent.clientY,
          hasExceededThreshold: true,
        };

        return;
      }

      gesture.hasExceededThreshold = true;
      gesture.initialVpX = viewportRef.current.x;
      gesture.initialVpY = viewportRef.current.y;

      // Post-pinch re-entry uses a wide 18px guard; re-anchor only there so it never snaps.
      // Normal touch/mouse pans keep dx/dy intact for zero-delay first-frame response.
      if (gesture.postPinchSettleUntil > 0) {
        gesture.startX = moveEvent.clientX;
        gesture.startY = moveEvent.clientY;
        gesture.lastX = moveEvent.clientX;
        gesture.lastY = moveEvent.clientY;
        gesture.lastTime = now;
        dx = 0;
        dy = 0;
      }

      setWorldPlaneInteracting(worldPlaneRef.current, true);
      primeReadoutCache();

      if (gesture.pointerType === "touch") {
        installOneShotClickSuppressor(el);
      } else {
        setIsPanning(true);

        if (!gesture.isRightOrMiddle && !gesture.startedOnNode) {
          onBackgroundClickRef.current?.();
        }
      }
    }

    const dt = Math.max(4, now - gesture.lastTime);
    const frameDx = moveEvent.clientX - gesture.lastX;
    const frameDy = moveEvent.clientY - gesture.lastY;

    gesture.vx = gesture.vx * 0.35 + (frameDx / dt) * 0.65;
    gesture.vy = gesture.vy * 0.35 + (frameDy / dt) * 0.65;
    gesture.lastX = moveEvent.clientX;
    gesture.lastY = moveEvent.clientY;
    gesture.lastTime = now;

    applyFastTransientViewport({
      zoom: viewportRef.current.zoom,
      x: Math.round((gesture.initialVpX + dx) * 10) / 10,
      y: Math.round((gesture.initialVpY + dy) * 10) / 10,
    });
  };

  const applyScrollChildMove = (moveEvent: PointerEvent) => {
    if (gesture.mode !== "scroll-child" || moveEvent.pointerId !== gesture.pointerId) return;

    pendingScrollChildY = moveEvent.clientY;

    if (scrollFrameId !== null) return;

    scrollFrameId = dashboardFrames.request(() => {
      scrollFrameId = null;
      flushScrollChildMove();
    });
  };

  const onCapturePointerDown = (e: PointerEvent) => {
    if (e.pointerType !== "touch") return;

    // SAFETY: PointerEvent target in DOM is an HTMLElement
    const target = e.target as HTMLElement | null;

    if (isAlwaysBlockedInputTarget(target)) return;

    touchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (touchPointers.size >= 2) {
      initializePinchFromTouches();

      return;
    }

    if (gesture.mode !== "idle") return;

    animatorRef.current?.cancelAll();
    primeReadoutCache();

    const scrollArea = target?.closest<HTMLElement>("[data-canvas-scroll-area='true']") ?? null;
    const curr = viewportRef.current;

    gesture = {
      mode: "pan",
      pointerId: e.pointerId,
      pointerType: "touch",
      isRightOrMiddle: false,
      startedOnNode: Boolean(target?.closest("[data-canvas-node='true']")),
      startedOnInteractiveControl: isInteractiveControlTarget(target),
      scrollAreaEl: scrollArea,
      startX: e.clientX,
      startY: e.clientY,
      initialVpX: curr.x,
      initialVpY: curr.y,
      hasExceededThreshold: false,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: performance.now(),
      vx: 0,
      vy: 0,
      postPinchSettleUntil: 0,
    };
  };

  startSinglePanRef.current = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return;

    if (gesture.mode !== "idle") return;

    // SAFETY: PointerEvent target in DOM is an HTMLElement
    const target = e.target as HTMLElement | null;

    if (isAlwaysBlockedInputTarget(target)) return;

    const isRightOrMiddle = e.button === 2 || e.button === 1;

    if (!isRightOrMiddle && e.button !== 0) return;

    const insideNode = Boolean(target?.closest("[data-canvas-node='true']"));
    const onInteractiveControl = isInteractiveControlTarget(target);

    if (!isRightOrMiddle) {
      if (onInteractiveControl) return;

      // Desktop mouse pans on empty background (or locked card space)
      if (insideNode && !isLockedRef.current) return;
    } else {
      e.preventDefault();
    }

    animatorRef.current?.cancelAll();
    primeReadoutCache();

    const curr = viewportRef.current;
    const immediateThreshold = isRightOrMiddle;

    if (immediateThreshold) {
      setWorldPlaneInteracting(worldPlaneRef.current, true);
      setIsPanning(true);
    }

    gesture = {
      mode: "pan",
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      isRightOrMiddle,
      startedOnNode: insideNode,
      startedOnInteractiveControl: onInteractiveControl,
      scrollAreaEl: null,
      startX: e.clientX,
      startY: e.clientY,
      initialVpX: curr.x,
      initialVpY: curr.y,
      hasExceededThreshold: immediateThreshold,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: performance.now(),
      vx: 0,
      vy: 0,
      postPinchSettleUntil: 0,
    };
  };

  /**
   * The pointer-move listener as the DOM delivers it.
   *
   * `pointerrawupdate` is registered through the generic `Event` overload (it carries no
   * pointer-specific typing), so the payload is narrowed once here rather than casting the
   * handler at both the add and the remove site.
   */
  const onRawPointerMove = (event: Event) => {
    const pointerEvent = readPointerEvent(event);

    if (pointerEvent) onWindowPointerMove(pointerEvent);
  };

  const onWindowPointerMove = (moveEvent: PointerEvent) => {
    if (moveEvent.pointerType === "touch") {
      const touchPoint = touchPointers.get(moveEvent.pointerId);

      if (touchPoint) {
        touchPoint.x = moveEvent.clientX;
        touchPoint.y = moveEvent.clientY;
      }
    }

    if (gesture.mode === "pinch") {
      if (moveEvent.pointerId !== gesture.p1Id && moveEvent.pointerId !== gesture.p2Id) return;

      if (frameId === null) {
        frameId = dashboardFrames.request(applyPinchFrame);
      }

      return;
    }

    if (gesture.mode === "scroll-child" && moveEvent.pointerId === gesture.pointerId) {
      applyScrollChildMove(moveEvent);

      return;
    }

    if (gesture.mode === "pan" && moveEvent.pointerId === gesture.pointerId) {
      // Safety if mouse button was released outside window without pointerup
      if (moveEvent.pointerType === "mouse" && moveEvent.buttons === 0) {
        finishActivePointer(moveEvent, false);

        return;
      }

      // Check drag threshold immediately on pointer move so the first frame of movement
      // applies without waiting for an extra animation frame.
      if (!gesture.hasExceededThreshold) {
        applyPanMove(moveEvent);

        return;
      }

      pendingPanEvent = moveEvent;

      if (frameId === null) {
        frameId = dashboardFrames.request(() => {
          frameId = null;
          const latest = pendingPanEvent;
          pendingPanEvent = null;

          if (latest) applyPanMove(latest);
        });
      }
    }
  };

  const finishActivePointer = (endEvent: PointerEvent, allowInertia: boolean) => {
    if (endEvent.pointerType === "touch") {
      touchPointers.delete(endEvent.pointerId);
    }

    if (gesture.mode === "pinch") {
      if (endEvent.pointerId !== gesture.p1Id && endEvent.pointerId !== gesture.p2Id) return;

      if (frameId !== null) {
        dashboardFrames.cancel(frameId);
        applyPinchFrame();
      }

      if (pinchMoved) {
        installOneShotClickSuppressor(el);
      }

      const postPinchVp = viewportRef.current;

      if (touchPointers.size === 1) {
        const remainingTouch = touchPointers.entries().next().value;

        if (!remainingTouch) return;

        const [remId, remPos] = remainingTouch;
        const now = performance.now();
        gesture = {
          mode: "pan",
          pointerId: remId,
          pointerType: "touch",
          isRightOrMiddle: false,
          startedOnNode: true,
          startedOnInteractiveControl: false,
          scrollAreaEl: null,
          startX: remPos.x,
          startY: remPos.y,
          initialVpX: postPinchVp.x,
          initialVpY: postPinchVp.y,
          hasExceededThreshold: false,
          lastX: remPos.x,
          lastY: remPos.y,
          lastTime: now,
          vx: 0,
          vy: 0,
          postPinchSettleUntil: now + POST_PINCH_SETTLE_MS,
        };
        setIsPanning(false);
        commitFinalViewport(postPinchVp);

        return;
      }

      gesture = { mode: "idle" };
      setIsPanning(false);
      commitFinalViewport(postPinchVp);

      return;
    }

    if (gesture.mode === "scroll-child" && endEvent.pointerId === gesture.pointerId) {
      flushScrollChildMove();
      gesture = { mode: "idle" };

      return;
    }

    if (gesture.mode === "pan" && endEvent.pointerId === gesture.pointerId) {
      const latestPending = pendingPanEvent;
      cancelFrame();

      if (allowInertia && latestPending && gesture.hasExceededThreshold) {
        applyPanMove(latestPending);
      }

      const finished = gesture;
      gesture = { mode: "idle" };
      setIsPanning(false);

      if (!finished.hasExceededThreshold) {
        if (
          !finished.startedOnNode &&
          !finished.isRightOrMiddle &&
          !finished.startedOnInteractiveControl &&
          finished.postPinchSettleUntil === 0
        ) {
          onBackgroundClickRef.current?.();
        }

        return;
      }

      const now = performance.now();
      const isTouchPointer = finished.pointerType === "touch";

      // Touch gestures always stop 100% locked where the user lifted their finger (zero surprise drift)
      if (!isTouchPointer && allowInertia && now - finished.lastTime < 50) {
        animatorRef.current?.startPanInertia(finished.vx, finished.vy);
      } else {
        commitFinalViewport(viewportRef.current);
      }
    }
  };

  const onWindowPointerUp = (e: PointerEvent) => finishActivePointer(e, true);
  const onWindowPointerCancel = (e: PointerEvent) => finishActivePointer(e, false);

  const resetOrphanGestures = () => {
    flushScrollChildMove();
    cancelFrame();
    wheelZoom.cancelPending();
    touchPointers.clear();

    const wasActive =
      gesture.mode === "pinch" || (gesture.mode === "pan" && gesture.hasExceededThreshold);

    gesture = { mode: "idle" };
    setIsPanning(false);
    setWorldPlaneInteracting(worldPlaneRef.current, false);

    if (wasActive) {
      commitFinalViewport(viewportRef.current);
    }
  };

  const onTouchEndSafety = (e: TouchEvent) => {
    if (e.touches.length === 0 && touchPointers.size > 0) {
      resetOrphanGestures();
    }
  };

  const onVisibilityChange = () => {
    if (document.hidden) {
      resetOrphanGestures();
    }
  };

  el.addEventListener("pointerdown", onCapturePointerDown, { capture: true, passive: true });
  el.addEventListener("touchend", onTouchEndSafety, { passive: true });
  el.addEventListener("touchcancel", onTouchEndSafety, { passive: true });
  const pointerMoveListener = "onpointerrawupdate" in window ? "pointerrawupdate" : "pointermove";
  window.addEventListener(pointerMoveListener, onRawPointerMove, { passive: true });
  window.addEventListener("pointerup", onWindowPointerUp, { passive: true });
  window.addEventListener("pointercancel", onWindowPointerCancel, { passive: true });
  window.addEventListener("blur", resetOrphanGestures);
  document.addEventListener("visibilitychange", onVisibilityChange);

  return () => {
    cancelFrame();
    cancelScrollChildFrame();
    wheelZoom.detach();
    setWorldPlaneInteracting(worldPlaneRef.current, false);
    el.removeEventListener("pointerdown", onCapturePointerDown, { capture: true });
    el.removeEventListener("touchend", onTouchEndSafety);
    el.removeEventListener("touchcancel", onTouchEndSafety);
    window.removeEventListener(pointerMoveListener, onRawPointerMove);
    window.removeEventListener("pointerup", onWindowPointerUp);
    window.removeEventListener("pointercancel", onWindowPointerCancel);
    window.removeEventListener("blur", resetOrphanGestures);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
}
