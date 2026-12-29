"use client";

import { useEffect, useRef, useState } from "react";
import type { Object3D, OrthographicCamera, Scene } from "three";
import type { WebGPURenderer } from "three/webgpu";
import type { DomText } from "ultra-text";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import {
  DASHBOARD_EVENTS,
  readDashboardPageVisibilityDetail,
} from "@/lib/contracts/dashboardEvents";

const TITLE_PREFIX = "کنترل هوشمند";
const TITLE_WORDS = ["روشنایی.", "تجهیزات.", "اتوماسیون."] as const;
const TITLE_EXTRA_GLYPHS = Array.from(new Set(`${TITLE_PREFIX} ${TITLE_WORDS.join(" ")}`)).join("");
const ACTIVE_TEXT_MOTION = { mode: "offset", strength: 2, speed: 0.32 } as const;
const STATIC_TEXT_MOTION = { mode: "none" } as const;
const TARGET_FRAME_INTERVAL_MS = 1000 / 30;

function getTextMotion(reduceMotion: boolean) {
  return reduceMotion ? STATIC_TEXT_MOTION : ACTIVE_TEXT_MOTION;
}

function getSourceStyleSignature(source: HTMLElement): string {
  const style = window.getComputedStyle(source);

  return [
    style.color,
    style.direction,
    style.fontFamily,
    style.fontSize,
    style.fontStyle,
    style.fontWeight,
    style.letterSpacing,
    style.lineHeight,
    style.textAlign,
    style.textDecoration,
    style.textRendering,
    style.textTransform,
    style.wordSpacing,
    style.writingMode,
  ].join("\u001f");
}

function waitForMeasurableSource(source: HTMLElement, signal: AbortSignal): Promise<void> {
  const isMeasurable = () => {
    const bounds = source.getBoundingClientRect();

    return bounds.width > 0 && bounds.height > 0;
  };

  if (isMeasurable()) return Promise.resolve();

  return new Promise((resolve, reject) => {
    let observer: ResizeObserver | null = null;

    const cleanup = () => {
      observer?.disconnect();
      signal.removeEventListener("abort", handleAbort);
    };

    const handleAbort = () => {
      cleanup();
      reject(signal.reason ?? new Error("Ultra-Text initialization was aborted."));
    };

    observer = new ResizeObserver(() => {
      if (!isMeasurable()) return;

      cleanup();
      resolve();
    });

    signal.addEventListener("abort", handleAbort, { once: true });

    if (signal.aborted) {
      handleAbort();

      return;
    }

    observer.observe(source);
  });
}

export function UltraTextWelcomeHeading() {
  const sourceRef = useRef<HTMLHeadingElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useDashboardReducedMotion();
  const reduceMotionRef = useRef(reduceMotion);
  const motionUpdaterRef = useRef<(shouldReduceMotion: boolean) => void>(() => {});
  const [wordIndex, setWordIndex] = useState(0);
  const [isRendered, setIsRendered] = useState(false);
  const activeWord = TITLE_WORDS[wordIndex] ?? TITLE_WORDS[0];
  const headingText = `${TITLE_PREFIX}\u00a0${activeWord}`;

  useEffect(() => {
    reduceMotionRef.current = reduceMotion;
    motionUpdaterRef.current(reduceMotion);
  }, [reduceMotion]);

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

  useEffect(() => {
    const sourceNode = sourceRef.current;
    const canvasHostNode = canvasHostRef.current;

    if (!sourceNode || !canvasHostNode) return;

    const source: HTMLHeadingElement = sourceNode;
    const canvasHost: HTMLDivElement = canvasHostNode;
    const abortController = new AbortController();
    let cancelled = false;
    let failed = false;
    let renderer: WebGPURenderer | null = null;
    let rendererInitialization: Promise<unknown> | null = null;
    let text: DomText | null = null;
    let scene: Scene | null = null;
    let camera: OrthographicCamera | null = null;
    let sizeObserver: ResizeObserver | null = null;
    let visibilityObserver: IntersectionObserver | null = null;
    let styleObserver: MutationObserver | null = null;
    let canvasElement: HTMLCanvasElement | null = null;
    let animationFrameId: number | null = null;
    let layoutFrameId: number | null = null;
    let width = 0;
    let height = 0;
    let pixelRatio = 0;
    let lastStyleSignature = getSourceStyleSignature(source);
    let lastAnimationFrameAt = 0;
    let isIntersecting = false;
    let pageIsVisible = !document.hidden && document.documentElement.dataset["pageHidden"] !== "true";

    const isActive = () => !cancelled && !failed && !abortController.signal.aborted;

    function stopAnimationLoop() {
      if (animationFrameId === null) return;

      window.cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }

    function releaseResources() {
      stopAnimationLoop();

      if (layoutFrameId !== null) {
        window.cancelAnimationFrame(layoutFrameId);
        layoutFrameId = null;
      }

      sizeObserver?.disconnect();
      visibilityObserver?.disconnect();
      styleObserver?.disconnect();
      window.removeEventListener("resize", queueLayoutSync);
      document.removeEventListener("visibilitychange", syncPageVisibility);
      document.removeEventListener(
        DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE,
        syncDashboardPageVisibility,
      );
      document.fonts.removeEventListener("loadingdone", refreshTextStyle);
      canvasElement?.removeEventListener("webglcontextlost", handleContextLost);

      if (text) {
        text.removeFromParent();
        text.dispose();
        text = null;
      }

      if (renderer) {
        const activeRenderer = renderer;
        renderer = null;
        activeRenderer.domElement.remove();

        const disposeRenderer = () => {
          void activeRenderer.dispose().catch(() => undefined);
        };

        if (rendererInitialization) {
          void rendererInitialization.then(disposeRenderer, disposeRenderer);
        } else {
          disposeRenderer();
        }
      }

      scene = null;
      camera = null;
      motionUpdaterRef.current = () => {};
    }

    function fallBackToHtml() {
      if (cancelled || failed) return;

      failed = true;
      abortController.abort();
      releaseResources();
      setIsRendered(false);
    }

    function drawFrame(): boolean {
      if (!isActive() || !renderer || !scene || !camera) return false;

      try {
        renderer.render(scene, camera);

        return true;
      } catch {
        fallBackToHtml();

        return false;
      }
    }

    function renderAnimationFrame(timestamp: number) {
      animationFrameId = null;

      if (!isActive() || !renderer || !pageIsVisible) return;

      if (reduceMotionRef.current || !isIntersecting) {
        drawFrame();

        return;
      }

      if (timestamp - lastAnimationFrameAt >= TARGET_FRAME_INTERVAL_MS) {
        if (!drawFrame()) return;

        lastAnimationFrameAt = timestamp;
      }

      animationFrameId = window.requestAnimationFrame(renderAnimationFrame);
    }

    function scheduleRender() {
      if (!isActive() || !renderer) return;

      if (!pageIsVisible) {
        stopAnimationLoop();

        return;
      }

      if (reduceMotionRef.current || !isIntersecting) {
        stopAnimationLoop();
        drawFrame();

        return;
      }

      if (animationFrameId === null) {
        animationFrameId = window.requestAnimationFrame(renderAnimationFrame);
      }
    }

    function resizeSurface(): boolean {
      if (!renderer || !camera) return false;

      const bounds = source.getBoundingClientRect();

      if (bounds.width <= 0 || bounds.height <= 0) return false;

      const nextPixelRatio = Math.min(window.devicePixelRatio || 1, 2);

      const changed =
        Math.abs(bounds.width - width) > 0.1 ||
        Math.abs(bounds.height - height) > 0.1 ||
        nextPixelRatio !== pixelRatio;

      if (!changed) return false;

      renderer.setPixelRatio(nextPixelRatio);
      renderer.setSize(bounds.width, bounds.height, false);
      camera.left = 0;
      camera.right = bounds.width;
      camera.top = bounds.height;
      camera.bottom = 0;
      camera.updateProjectionMatrix();
      width = bounds.width;
      height = bounds.height;
      pixelRatio = nextPixelRatio;

      return true;
    }

    function refreshTextStyle() {
      if (!isActive() || !text) return;

      const nextSignature = getSourceStyleSignature(source);

      if (nextSignature === lastStyleSignature) return;

      lastStyleSignature = nextSignature;
      void text
        .rebuild()
        .then(scheduleRender)
        .catch(() => {
          if (isActive()) fallBackToHtml();
        });
    }

    function syncLayout() {
      if (!isActive() || !renderer) return;

      const resized = resizeSurface();
      refreshTextStyle();

      if (resized) scheduleRender();
    }

    function queueLayoutSync() {
      if (!isActive() || !renderer || layoutFrameId !== null) return;

      layoutFrameId = window.requestAnimationFrame(() => {
        layoutFrameId = null;
        syncLayout();
      });
    }

    function syncPageVisibility() {
      pageIsVisible = !document.hidden && document.documentElement.dataset["pageHidden"] !== "true";
      scheduleRender();
    }

    function syncDashboardPageVisibility(event: Event) {
      const isVisible = readDashboardPageVisibilityDetail(event);

      pageIsVisible =
        isVisible === null
          ? !document.hidden && document.documentElement.dataset["pageHidden"] !== "true"
          : isVisible && !document.hidden;
      scheduleRender();
    }

    function handleContextLost(event: Event) {
      event.preventDefault();
      fallBackToHtml();
    }

    const updateMotion = (shouldReduceMotion: boolean) => {
      if (!isActive() || !text) return;

      try {
        text.setMotion(getTextMotion(shouldReduceMotion));
      } catch {
        fallBackToHtml();

        return;
      }

      scheduleRender();
    };

    motionUpdaterRef.current = updateMotion;

    const initialize = async () => {
      try {
        await waitForMeasurableSource(source, abortController.signal);

        if (!isActive()) return;

        const [three, ultraText] = await Promise.all([
          import("three/webgpu"),
          import("ultra-text"),
        ]);

        if (!isActive()) return;

        scene = new three.Scene();
        camera = new three.OrthographicCamera(0, 1, 1, 0, 0.1, 1000);
        camera.position.set(0, 0, 100);

        renderer = new three.WebGPURenderer({ alpha: true, antialias: true });
        const activeRenderer = renderer;
        canvasElement = activeRenderer.domElement;
        canvasElement.setAttribute("aria-hidden", "true");
        canvasElement.style.display = "block";
        canvasElement.style.height = "100%";
        canvasElement.style.pointerEvents = "none";
        canvasElement.style.width = "100%";
        canvasElement.addEventListener("webglcontextlost", handleContextLost);

        const initPromise = activeRenderer.init();
        rendererInitialization = initPromise;
        await Promise.all([initPromise, document.fonts.ready]);

        if (!isActive()) return;

        activeRenderer.setClearColor(0x000000, 0);
        canvasHost.replaceChildren(canvasElement);

        sizeObserver = new ResizeObserver(queueLayoutSync);
        sizeObserver.observe(source);
        styleObserver = new MutationObserver(queueLayoutSync);
        styleObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["class", "data-theme", "style"],
        });

        if (document.body) {
          styleObserver.observe(document.body, {
            attributes: true,
            attributeFilter: ["class", "style"],
          });
        }

        document.fonts.addEventListener("loadingdone", refreshTextStyle);
        document.addEventListener("visibilitychange", syncPageVisibility);
        document.addEventListener(
          DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE,
          syncDashboardPageVisibility,
        );
        window.addEventListener("resize", queueLayoutSync, { passive: true });

        resizeSurface();

        const sourceTextAtCapture = source.textContent ?? "";
        const sourceStyleAtCapture = getSourceStyleSignature(source);
        const sourceBoundsAtCapture = source.getBoundingClientRect();

        // ultra-text 1.7.0 supports Three.js r188 at runtime, but its emitted Three.js
        // declarations are built against r187. Keep this compatibility cast at the
        // integration boundary instead of allowing two Three.js type graphs to leak.
        const createdText = await ultraText.DomText.create(
          activeRenderer as unknown as Parameters<typeof ultraText.DomText.create>[0],
          source,
          {
            anchor: "bottom-left",
            atlasMode: "auto",
            castShadow: false,
            colorGlyphs: "none",
            extraGlyphs: TITLE_EXTRA_GLYPHS,
            motion: getTextMotion(reduceMotionRef.current),
            onChange: () => {
              if (text) scheduleRender();
            },
            onError: () => fallBackToHtml(),
            observe: true,
            pixelsPerUnit: 1,
            signal: abortController.signal,
            textBackend: "auto",
            tone: false,
          },
        );

        if (!isActive()) {
          createdText.dispose();

          return;
        }

        text = createdText;

        if (createdText.stats.glyphs === 0) {
          fallBackToHtml();

          return;
        }

        scene.add(createdText as unknown as Object3D);

        const latestBounds = source.getBoundingClientRect();

        const sourceChangedDuringCapture =
          source.textContent !== sourceTextAtCapture ||
          getSourceStyleSignature(source) !== sourceStyleAtCapture ||
          Math.abs(latestBounds.width - sourceBoundsAtCapture.width) > 0.1 ||
          Math.abs(latestBounds.height - sourceBoundsAtCapture.height) > 0.1;

        if (sourceChangedDuringCapture) await createdText.rebuild();

        if (!isActive()) return;

        lastStyleSignature = getSourceStyleSignature(source);
        resizeSurface();
        updateMotion(reduceMotionRef.current);

        if (!drawFrame()) return;

        setIsRendered(true);

        if (typeof IntersectionObserver === "undefined") {
          isIntersecting = true;
        } else {
          visibilityObserver = new IntersectionObserver(
            (entries) => {
              const entry = entries.find((item) => item.target === source);

              if (!entry) return;

              isIntersecting = entry.isIntersecting;
              scheduleRender();
            },
            { threshold: 0 },
          );
          visibilityObserver.observe(source);
        }

        scheduleRender();
      } catch {
        if (isActive()) fallBackToHtml();
      }
    };

    void initialize();

    return () => {
      cancelled = true;
      abortController.abort();
      releaseResources();
    };
  }, []);

  return (
    <div className="relative min-w-0">
      <h2
        ref={sourceRef}
        id="welcome-portal-title"
        className="heading-hero"
        dir="rtl"
        style={isRendered ? { WebkitTextFillColor: "transparent" } : undefined}
      >
        {headingText}
      </h2>
      <div
        ref={canvasHostRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-10 ${isRendered ? "opacity-100" : "opacity-0"}`}
      />
    </div>
  );
}
