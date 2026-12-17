"use client";

import { useEffect, useRef } from "react";
import type { OrthographicCamera, Scene } from "three";
import type { WebGPURenderer } from "three/webgpu";
import type { DomText } from "ultra-text";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import {
  DASHBOARD_EVENTS,
  readDashboardPageVisibilityDetail,
} from "@/lib/contracts/dashboardEvents";

const ACTIVE_BODY_CLASS = "ultra-text-dashboard-active";
const RENDERER_ATTRIBUTE = "data-ultra-text-dashboard-renderer";
const TEXT_MOTION = { mode: "offset", strength: 1.25, speed: 0.32 } as const;
const STATIC_TEXT_MOTION = { mode: "none" } as const;
const TARGET_FRAME_INTERVAL_MS = 1000 / 24;
const MUTATION_REFRESH_DELAY_MS = 100;
const SCROLL_REFRESH_DELAY_MS = 160;
const IGNORED_TEXT_SELECTOR = [
  "[data-ultra-text-ignore]",
  "[data-text-ignore]",
  "[data-sdf-ignore]",
  "canvas",
  "iframe",
  "svg",
  "input",
  "textarea",
  "select",
  "[contenteditable]:not([contenteditable='false'])",
  "script",
  "style",
  "noscript",
  "nextjs-portal",
  ".sr-only",
].join(", ");

type DashboardTextMotion = typeof TEXT_MOTION | typeof STATIC_TEXT_MOTION;
type DashboardTextStatus = "loading" | "updating" | "active" | "fallback";

function getTextMotion(reduceMotion: boolean): DashboardTextMotion {
  return reduceMotion ? STATIC_TEXT_MOTION : TEXT_MOTION;
}

function setTextStatus(status: DashboardTextStatus) {
  document.documentElement.dataset.ultraTextDashboardStatus = status;
}

function clearTextStatus() {
  delete document.documentElement.dataset.ultraTextDashboardStatus;
}

function waitForMeasurableSource(source: HTMLElement, signal: AbortSignal): Promise<void> {
  const isMeasurable = () => {
    const bounds = source.getBoundingClientRect();

    return bounds.width > 0 && bounds.height > 0;
  };

  if (isMeasurable()) return Promise.resolve();

  if (typeof ResizeObserver === "undefined") {
    return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
  }

  return new Promise((resolve, reject) => {
    let observer: ResizeObserver | null = null;

    const cleanup = () => {
      observer?.disconnect();
      signal.removeEventListener("abort", handleAbort);
    };

    const handleAbort = () => {
      cleanup();
      reject(signal.reason ?? new Error("Ultra-Text dashboard initialization was aborted."));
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

export function UltraTextDashboardLayer() {
  const reduceMotion = useDashboardReducedMotion();
  const reduceMotionRef = useRef(reduceMotion);
  const motionUpdaterRef = useRef<(shouldReduceMotion: boolean) => void>(() => {});

  useEffect(() => {
    reduceMotionRef.current = reduceMotion;
    motionUpdaterRef.current(reduceMotion);
  }, [reduceMotion]);

  useEffect(() => {
    const source = document.body;
    if (!source) return;

    const abortController = new AbortController();
    let cancelled = false;
    let failed = false;
    let isReady = false;
    let isPaused = true;
    let isRefreshing = false;
    let refreshQueued = false;
    let sourceChangedDuringCapture = false;
    let pageIsVisible = !document.hidden && document.documentElement.dataset.pageHidden !== "true";
    let renderer: WebGPURenderer | null = null;
    let rendererInitialization: Promise<unknown> | null = null;
    let text: DomText | null = null;
    let scene: Scene | null = null;
    let camera: OrthographicCamera | null = null;
    let canvasElement: HTMLCanvasElement | null = null;
    let mutationObserver: MutationObserver | null = null;
    let themeObserver: MutationObserver | null = null;
    let sizeObserver: ResizeObserver | null = null;
    let animationFrameId: number | null = null;
    let refreshTimerId: number | null = null;
    let width = 0;
    let height = 0;
    let pixelRatio = 0;
    let lastAnimationFrameAt = 0;

    const isActive = () => !cancelled && !failed && !abortController.signal.aborted;

    function stopAnimationLoop() {
      if (animationFrameId === null) return;

      window.cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }

    function releaseResources() {
      stopAnimationLoop();

      if (refreshTimerId !== null) {
        window.clearTimeout(refreshTimerId);
        refreshTimerId = null;
      }

      mutationObserver?.disconnect();
      themeObserver?.disconnect();
      sizeObserver?.disconnect();
      window.removeEventListener("resize", handleViewportResize);
      document.removeEventListener("scroll", handleScroll, true);
      document.removeEventListener("visibilitychange", syncPageVisibility);
      document.removeEventListener(
        DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE,
        syncDashboardPageVisibility,
      );
      document.fonts.removeEventListener("loadingdone", handleFontsLoaded);
      canvasElement?.removeEventListener("webglcontextlost", handleContextLost);
      source.classList.remove(ACTIVE_BODY_CLASS);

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

    function fallBackToDom() {
      if (cancelled || failed) return;

      failed = true;
      abortController.abort();
      releaseResources();
      setTextStatus("fallback");
    }

    function drawFrame(): boolean {
      if (!isActive() || !renderer || !scene || !camera) return false;

      try {
        renderer.render(scene, camera);

        return true;
      } catch {
        fallBackToDom();

        return false;
      }
    }

    function renderAnimationFrame(timestamp: number) {
      animationFrameId = null;

      if (!isActive() || !renderer || isPaused || !pageIsVisible) return;

      if (reduceMotionRef.current) {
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
      if (!isActive() || !renderer || isPaused) return;

      if (!pageIsVisible) {
        stopAnimationLoop();

        return;
      }

      if (reduceMotionRef.current) {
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

      const nextWidth = Math.max(1, window.innerWidth);
      const nextHeight = Math.max(1, window.innerHeight);
      const nextPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const changed = nextWidth !== width || nextHeight !== height || nextPixelRatio !== pixelRatio;

      if (!changed) return false;

      renderer.setPixelRatio(nextPixelRatio);
      renderer.setSize(nextWidth, nextHeight, false);
      renderer.domElement.style.height = `${nextHeight}px`;
      renderer.domElement.style.width = `${nextWidth}px`;
      camera.left = 0;
      camera.right = nextWidth;
      camera.top = nextHeight;
      camera.bottom = 0;
      camera.updateProjectionMatrix();
      width = nextWidth;
      height = nextHeight;
      pixelRatio = nextPixelRatio;

      return true;
    }

    function syncTextPosition() {
      if (!text) return;

      const bounds = source.getBoundingClientRect();
      text.position.set(bounds.left, window.innerHeight - bounds.bottom, 0);
      text.updateMatrix();
    }

    function pauseOverlayForRefresh() {
      if (!isActive() || !isReady) return;

      isPaused = true;
      stopAnimationLoop();
      source.classList.remove(ACTIVE_BODY_CLASS);

      if (canvasElement) canvasElement.style.visibility = "hidden";
      setTextStatus("updating");
    }

    function resumeOverlay() {
      if (!isActive() || !isReady || !text || !canvasElement || !pageIsVisible) return;

      resizeSurface();
      syncTextPosition();

      if (!drawFrame()) return;

      isPaused = false;
      source.classList.add(ACTIVE_BODY_CLASS);
      canvasElement.style.visibility = "visible";
      setTextStatus("active");
      scheduleRender();
    }

    function rebuildText() {
      if (!isActive() || !isReady || !text) return;

      if (isRefreshing) {
        refreshQueued = true;

        return;
      }

      isRefreshing = true;

      void text
        .rebuild()
        .then(() => {
          if (!isActive() || !text) return;

          if (text.stats.glyphs === 0) {
            fallBackToDom();

            return;
          }

          if (refreshQueued) {
            refreshQueued = false;
            scheduleRefresh(0);

            return;
          }

          resumeOverlay();
        })
        .catch(() => {
          if (isActive()) fallBackToDom();
        })
        .finally(() => {
          isRefreshing = false;

          if (isActive() && refreshQueued) {
            refreshQueued = false;
            scheduleRefresh(0);
          }
        });
    }

    function scheduleRefresh(delay = MUTATION_REFRESH_DELAY_MS) {
      if (!isActive()) return;

      if (!isReady) {
        sourceChangedDuringCapture = true;

        return;
      }

      pauseOverlayForRefresh();

      if (refreshTimerId !== null) window.clearTimeout(refreshTimerId);
      refreshTimerId = window.setTimeout(() => {
        refreshTimerId = null;
        rebuildText();
      }, delay);
    }

    function isRendererMutation(record: MutationRecord): boolean {
      const target = record.target;
      const targetElement = target instanceof Element ? target : target.parentElement;

      return Boolean(targetElement?.closest(`[${RENDERER_ATTRIBUTE}]`));
    }

    function containsRenderableText(node: Node): boolean {
      if (node instanceof Element) {
        if (node.matches(IGNORED_TEXT_SELECTOR) || node.closest(IGNORED_TEXT_SELECTOR))
          return false;

        return Boolean(node.textContent?.trim());
      }

      if (node.nodeType !== Node.TEXT_NODE) return false;

      const parent = node.parentElement;
      if (
        parent &&
        (parent.matches(IGNORED_TEXT_SELECTOR) || parent.closest(IGNORED_TEXT_SELECTOR))
      ) {
        return false;
      }

      return Boolean(node.textContent?.trim());
    }

    function isRelevantSourceMutation(record: MutationRecord): boolean {
      if (isRendererMutation(record)) return false;
      if (
        record.target === source &&
        record.type === "attributes" &&
        record.attributeName === "class"
      ) {
        return false;
      }

      if (record.type === "attributes") {
        return record.target instanceof Element && containsRenderableText(record.target);
      }

      if (record.type === "characterData") return containsRenderableText(record.target);

      return [...record.addedNodes, ...record.removedNodes].some(containsRenderableText);
    }

    function handleSourceMutations(records: MutationRecord[]) {
      const hasRelevantMutation = records.some(isRelevantSourceMutation);

      if (!hasRelevantMutation) return;

      if (!isReady) {
        sourceChangedDuringCapture = true;

        return;
      }

      scheduleRefresh();
    }

    function syncPageVisibility() {
      pageIsVisible = !document.hidden && document.documentElement.dataset.pageHidden !== "true";

      if (!pageIsVisible) {
        stopAnimationLoop();

        return;
      }

      if (isPaused && !isRefreshing && refreshTimerId === null) {
        resumeOverlay();

        return;
      }

      scheduleRender();
    }

    function syncDashboardPageVisibility(event: Event) {
      const isVisible = readDashboardPageVisibilityDetail(event);

      pageIsVisible =
        isVisible === null
          ? !document.hidden && document.documentElement.dataset.pageHidden !== "true"
          : isVisible && !document.hidden;

      if (!pageIsVisible) {
        stopAnimationLoop();

        return;
      }

      if (isPaused && !isRefreshing && refreshTimerId === null) {
        resumeOverlay();

        return;
      }

      scheduleRender();
    }

    function handleScroll() {
      scheduleRefresh(SCROLL_REFRESH_DELAY_MS);
    }

    function handleViewportResize() {
      scheduleRefresh(SCROLL_REFRESH_DELAY_MS);
    }

    function handleFontsLoaded() {
      scheduleRefresh(MUTATION_REFRESH_DELAY_MS);
    }

    function handleContextLost(event: Event) {
      event.preventDefault();
      fallBackToDom();
    }

    const updateMotion = (shouldReduceMotion: boolean) => {
      if (!isActive() || !text) return;

      try {
        text.setMotion(getTextMotion(shouldReduceMotion));
      } catch {
        fallBackToDom();

        return;
      }

      scheduleRender();
    };
    motionUpdaterRef.current = updateMotion;

    const initialize = async () => {
      try {
        setTextStatus("loading");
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
        canvasElement.setAttribute(RENDERER_ATTRIBUTE, "true");
        canvasElement.style.display = "block";
        canvasElement.style.left = "0";
        canvasElement.style.opacity = "1";
        canvasElement.style.pointerEvents = "none";
        canvasElement.style.position = "fixed";
        canvasElement.style.top = "0";
        canvasElement.style.visibility = "hidden";
        canvasElement.style.zIndex = "2147483647";
        source.append(canvasElement);

        canvasElement.addEventListener("webglcontextlost", handleContextLost);
        const initPromise = activeRenderer.init();
        rendererInitialization = initPromise;
        await Promise.all([initPromise, document.fonts.ready]);

        if (!isActive()) return;

        activeRenderer.setClearColor(0x000000, 0);
        resizeSurface();

        mutationObserver = new MutationObserver(handleSourceMutations);
        mutationObserver.observe(source, {
          attributes: true,
          attributeFilter: [
            "aria-expanded",
            "aria-hidden",
            "aria-selected",
            "class",
            "data-active",
            "data-state",
            "data-theme",
            "dir",
            "disabled",
            "hidden",
            "open",
            "style",
          ],
          childList: true,
          characterData: true,
          subtree: true,
        });

        themeObserver = new MutationObserver(() => scheduleRefresh());
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["class", "data-dashboard-motion", "data-theme", "style"],
        });

        sizeObserver = new ResizeObserver(() => scheduleRefresh());
        sizeObserver.observe(source);

        document.fonts.addEventListener("loadingdone", handleFontsLoaded);
        document.addEventListener("scroll", handleScroll, { capture: true, passive: true });
        document.addEventListener("visibilitychange", syncPageVisibility);
        document.addEventListener(
          DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE,
          syncDashboardPageVisibility,
        );
        window.addEventListener("resize", handleViewportResize, { passive: true });

        const createdText = await ultraText.DomText.create(activeRenderer, source, {
          adaptiveBakeSize: true,
          anchor: "bottom-left",
          atlasMode: "auto",
          castShadow: false,
          colorGlyphs: "emoji",
          dropShadow: "css",
          ignoreSelector: IGNORED_TEXT_SELECTOR,
          includeRootBackground: false,
          maxAtlasSize: 4096,
          motion: getTextMotion(reduceMotionRef.current),
          observe: false,
          onChange: () => scheduleRender(),
          onError: () => fallBackToDom(),
          outline: "css",
          pixelSnap: true,
          pixelsPerUnit: 1,
          signal: abortController.signal,
          textBackend: "auto",
          tone: false,
        });

        if (!isActive()) {
          createdText.dispose();

          return;
        }

        text = createdText;

        if (createdText.stats.glyphs === 0) {
          fallBackToDom();

          return;
        }

        scene.add(createdText);

        if (sourceChangedDuringCapture) {
          sourceChangedDuringCapture = false;
          await createdText.rebuild();

          if (!isActive()) return;
        }

        if (createdText.stats.glyphs === 0) {
          fallBackToDom();

          return;
        }

        updateMotion(reduceMotionRef.current);
        resizeSurface();
        syncTextPosition();
        isReady = true;
        isPaused = true;
        setTextStatus("updating");

        if (sourceChangedDuringCapture) {
          scheduleRefresh(0);

          return;
        }

        resumeOverlay();
      } catch {
        if (isActive()) fallBackToDom();
      }
    };

    void initialize();

    return () => {
      cancelled = true;
      abortController.abort();
      releaseResources();
      clearTextStatus();
    };
  }, []);

  return null;
}
