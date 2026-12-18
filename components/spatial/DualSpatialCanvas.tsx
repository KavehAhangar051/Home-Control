"use client";

import { useEffect, useRef, useState } from "react";
import { DualSpatialRenderer } from "@/lib/renderer/dual-spatial-renderer";
import type {
  CameraTargetState,
  RenderBackendKind,
  RendererMetrics,
  SpatialLightNode,
} from "@/lib/renderer/types";

interface Props {
  nodes: readonly SpatialLightNode[];
  cameraTarget?: Partial<CameraTargetState>;
  ambientHeat?: number;
  reducedMotion?: boolean;
  isDarkTheme?: boolean;
  forceBackend?: RenderBackendKind;
  className?: string;
  showMetricsBadge?: boolean;
}

export default function DualSpatialCanvas({
  nodes,
  cameraTarget,
  ambientHeat,
  reducedMotion,
  isDarkTheme,
  forceBackend,
  className,
  showMetricsBadge = false,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const renderer = useRef<DualSpatialRenderer | null>(null);
  const [osReduced, setOsReduced] = useState(false);
  const [metrics, setMetrics] = useState<RendererMetrics | null>(null);

  const latest = useRef({
    nodes,
    cameraTarget,
    ambientHeat,
    reducedMotion,
    isDarkTheme,
    osReduced,
  });

  latest.current = { nodes, cameraTarget, ambientHeat, reducedMotion, isDarkTheme, osReduced };
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setOsReduced(query.matches);
    update();
    query.addEventListener("change", update);

    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!host.current) return;

    const current = new DualSpatialRenderer({
      container: host.current,
      forceBackend,
      onMetrics: showMetricsBadge ? setMetrics : undefined,
    });

    renderer.current = current;
    const values = latest.current;
    current.setNodes(values.nodes);

    if (values.cameraTarget) current.setCameraTarget(values.cameraTarget);
    current.setEnvironment({
      ambientHeat: values.ambientHeat,
      reducedMotion: values.reducedMotion ?? values.osReduced,
      isDarkTheme: values.isDarkTheme,
    });
    void current.init();

    return () => {
      renderer.current = null;
      current.destroy();
    };
  }, [forceBackend, showMetricsBadge]);
  useEffect(() => {
    renderer.current?.setNodes(nodes);
  }, [nodes]);
  useEffect(() => {
    if (cameraTarget) renderer.current?.setCameraTarget(cameraTarget);
  }, [cameraTarget]);
  useEffect(() => {
    renderer.current?.setEnvironment({
      ambientHeat,
      reducedMotion: reducedMotion ?? osReduced,
      isDarkTheme,
    });
  }, [ambientHeat, reducedMotion, osReduced, isDarkTheme]);

  return (
    <div className={className}>
      <div ref={host} className="size-full" aria-hidden="true" />
      {showMetricsBadge && metrics && (
        <span
          dir="ltr"
          className="absolute bottom-1 end-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white"
        >
          {metrics.backend === "webgpu" ? "WebGPU" : "Canvas 2D"} · {metrics.fps} FPS ·{" "}
          {metrics.drawCalls} Draw
        </span>
      )}
    </div>
  );
}
