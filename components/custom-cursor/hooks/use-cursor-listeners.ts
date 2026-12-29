"use client";

import { type RefObject, useEffect } from "react";
import { subscribeDashboardPageVisibility } from "@/lib/contracts/dashboardEvents";
import { dashboardFrames } from "@/lib/dashboardFrames";
import { getDisplayDpr, snapToDevicePixel } from "@/lib/gpuDisplay";
import { lookupCursorLerpAlpha } from "@/lib/gpuLut";
import { checkClickable, checkHoveringText } from "./utils/cursor-detection";

function readDashboardPageVisibility(): boolean {
  const dashboardState = document.documentElement.dataset["pageHidden"];

  return dashboardState === undefined ? !document.hidden : dashboardState !== "true";
}

function isPointerOverViewportScrollbar(event: PointerEvent): boolean {
  const root = document.documentElement;
  const rootRight = root.clientLeft + root.clientWidth;
  const rootBottom = root.clientTop + root.clientHeight;

  return (
    (root.clientLeft > 0 && event.clientX < root.clientLeft) ||
    (window.innerWidth > rootRight && event.clientX >= rootRight) ||
    (window.innerHeight > rootBottom && event.clientY >= rootBottom)
  );
}

function isCursorPointer(event: PointerEvent): boolean {
  return event.pointerType === "mouse" || event.pointerType === "pen";
}

export interface CursorElementsRef {
  cursorRef: RefObject<HTMLDivElement | null>;
  innerRef: RefObject<HTMLDivElement | null>;
  enabled?: boolean;
}

export function installHardwareCursorListeners(
  cursor: HTMLDivElement,
  inner: HTMLDivElement,
): () => void {
  const root = document.documentElement;
  const body = document.body;
  const controller = new AbortController();
  const options = { passive: true, signal: controller.signal };
  let pageIsVisible = readDashboardPageVisibility();
  let isVisible = false;
  let isMouseDown = false;
  let isClickable = false;
  let isHoveringText = false;
  let ignoreHoverUntil = 0;
  let pendingHoverTarget: Element | null | undefined;
  let hasPosition = false;
  let targetX = 0;
  let targetY = 0;
  let lastPointerX = 0;
  let lastCursorX = Number.NaN;
  let lastCursorY = Number.NaN;
  let dpr = getDisplayDpr();
  let frameId: number | null = null;
  let lastFrameTs: number | null = null;

  let rotX = 0;
  let rotY = 0;
  let rotZ = 0;
  let scale = 1;
  let lastPitch = Number.NaN;
  let lastYaw = Number.NaN;
  let lastRoll = Number.NaN;
  let lastScale = Number.NaN;

  const refreshFrame = () => {
    if (!pageIsVisible || !hasPosition || frameId !== null) return;

    frameId = dashboardFrames.request(animate);
  };

  const setVisible = (visible: boolean) => {
    if (isVisible === visible) return;

    isVisible = visible;
    cursor.style.opacity = visible ? "1" : "0";
    root.classList.toggle("dashboard-custom-cursor-active", visible);
    body.classList.toggle("dashboard-custom-cursor-active", visible);
  };

  function animate(now: number) {
    frameId = null;
    const dt = lastFrameTs === null ? 16.6667 : Math.min(64, Math.max(1, now - lastFrameTs));
    const deltaX = isVisible ? targetX - lastPointerX : 0;
    lastPointerX = targetX;

    const x = snapToDevicePixel(targetX, dpr);
    const y = snapToDevicePixel(targetY, dpr);

    if (x !== lastCursorX || y !== lastCursorY) {
      lastCursorX = x;
      lastCursorY = y;
      cursor.style.transform = `translate3d(${x}px,${y}px,0)`;
    }

    setVisible(true);

    if (pendingHoverTarget !== undefined) {
      isClickable = checkClickable(pendingHoverTarget);
      isHoveringText = checkHoveringText(pendingHoverTarget, isClickable);
      pendingHoverTarget = undefined;
    }

    const targetRotX = isMouseDown ? 20 : 0;
    const targetRotY = isMouseDown ? -20 : 0;

    const movementTilt =
      !isMouseDown && !isClickable && !isHoveringText
        ? Math.max(-12, Math.min(12, deltaX * 0.32 * (16.6667 / dt)))
        : 0;

    const targetRotZ = isHoveringText ? 14 : isClickable ? -6 : movementTilt;
    const targetScale = isClickable ? (isMouseDown ? 1.02 : 1.14) : isMouseDown ? 0.9 : 1;
    const alpha = lookupCursorLerpAlpha(dt);

    rotX += (targetRotX - rotX) * alpha;
    rotY += (targetRotY - rotY) * alpha;
    rotZ += (targetRotZ - rotZ) * alpha;
    scale += (targetScale - scale) * alpha;

    const settling =
      movementTilt !== 0 ||
      Math.abs(targetRotX - rotX) > 0.05 ||
      Math.abs(targetRotY - rotY) > 0.05 ||
      Math.abs(targetRotZ - rotZ) > 0.05 ||
      Math.abs(targetScale - scale) > 0.001;

    if (settling) {
      lastFrameTs = now;
      refreshFrame();
    } else {
      lastFrameTs = null;
      rotX = targetRotX;
      rotY = targetRotY;
      rotZ = targetRotZ;
      scale = targetScale;
    }

    const scaleStep = Math.round(scale * 1000) / 1000;
    const pitch = Math.round(rotX * 20) / 20;
    const yaw = Math.round(rotY * 20) / 20;
    const roll = Math.round(rotZ * 20) / 20;

    if (pitch !== lastPitch || yaw !== lastYaw || roll !== lastRoll || scaleStep !== lastScale) {
      lastPitch = pitch;
      lastYaw = yaw;
      lastRoll = roll;
      lastScale = scaleStep;
      inner.style.transform = `perspective(600px) rotateX(${pitch}deg) rotateY(${yaw}deg) rotateZ(${roll}deg) scale3d(${scaleStep},${scaleStep},1)`;
    }
  }

  const hide = () => {
    hasPosition = false;
    isMouseDown = false;
    isClickable = false;
    isHoveringText = false;
    ignoreHoverUntil = 0;
    pendingHoverTarget = undefined;
    lastFrameTs = null;

    if (frameId !== null) dashboardFrames.cancel(frameId);

    frameId = null;
    setVisible(false);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!isCursorPointer(event) || !pageIsVisible) return;

    if (hasPosition && targetX === event.clientX && targetY === event.clientY) return;

    targetX = event.clientX;
    targetY = event.clientY;
    hasPosition = true;
    refreshFrame();
  };

  const onPointerLeave = (event: PointerEvent) => {
    if (!isCursorPointer(event)) return;

    if (isPointerOverViewportScrollbar(event)) onPointerMove(event);
    else hide();
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "touch" && hasPosition) hide();

    if (!isCursorPointer(event) || !pageIsVisible) return;

    isMouseDown = true;
    onPointerMove(event);
    refreshFrame();
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!isCursorPointer(event) || !hasPosition) return;

    isMouseDown = false;

    if (event.type === "pointerup") onPointerMove(event);

    refreshFrame();
  };

  const onPointerOver = (event: PointerEvent) => {
    if (!isCursorPointer(event) || !pageIsVisible || performance.now() < ignoreHoverUntil) return;

    pendingHoverTarget = event.target instanceof Element ? event.target : null;
    refreshFrame();
  };

  const onScroll = () => {
    if (!hasPosition) return;

    ignoreHoverUntil = performance.now() + 100;
    pendingHoverTarget = undefined;

    if (isClickable || isHoveringText) {
      isClickable = false;
      isHoveringText = false;
      refreshFrame();
    }
  };

  const onResize = () => {
    dpr = getDisplayDpr();
    refreshFrame();
  };

  const syncPageVisibility = (visible: boolean) => {
    pageIsVisible = visible;

    if (!visible) hide();
  };

  window.addEventListener("resize", onResize, options);
  window.addEventListener("blur", hide, options);
  const onVisibilityChange = () => syncPageVisibility(readDashboardPageVisibility());
  document.addEventListener("visibilitychange", onVisibilityChange, options);
  const unsubscribeVisibility = subscribeDashboardPageVisibility(syncPageVisibility);
  window.addEventListener("pointermove", onPointerMove, options);
  document.addEventListener("pointerleave", onPointerLeave, options);
  document.addEventListener("pointerenter", onPointerMove, options);
  window.addEventListener("pointerdown", onPointerDown, options);
  window.addEventListener("pointerup", onPointerUp, options);
  window.addEventListener("pointercancel", onPointerUp, options);
  document.addEventListener("pointerover", onPointerOver, options);
  window.addEventListener("scroll", onScroll, options);

  return () => {
    controller.abort();
    unsubscribeVisibility();
    hide();
  };
}

export function useHardwareCursorListeners({
  cursorRef,
  innerRef,
  enabled = true,
}: CursorElementsRef) {
  useEffect(() => {
    const cursor = cursorRef.current;
    const inner = innerRef.current;

    if (!enabled || !cursor || !inner) return;

    return installHardwareCursorListeners(cursor, inner);
  }, [cursorRef, innerRef, enabled]);
}
