"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  resolveSpatialThemePalette,
  type SpatialThemePalette,
} from "@/features/iot/components/spatial/spatialTheme";
import type { WebglCapabilityProfile } from "@/features/iot/components/spatial/spatialWebglProbe";

export interface R3fRendererStats {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  dpr: number;
  frameMs: number | null;
  fps: number | null;
  frameloop: "always" | "demand";
}

interface SpatialR3fDiagnosticsCanvasProps {
  isDark: boolean;
  animationsEnabled: boolean;
  capability: WebglCapabilityProfile;
  onStats: (stats: R3fRendererStats) => void;
}

interface DiagnosticsSceneProps {
  palette: SpatialThemePalette;
  animateMotion: boolean;
  frameloop: "always" | "demand";
  dragRotationRef: React.RefObject<{ yaw: number; pitch: number; dragging: boolean }>;
  onStats: (stats: R3fRendererStats) => void;
}

const HEATSINK_FIN_OFFSETS = [-0.56, -0.34, -0.12, 0.12, 0.34, 0.56] as const;

function StudioEnvironmentRig({ palette }: { palette: SpatialThemePalette }) {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);

    scene.background = palette.bgMain;
    scene.environment = envTarget.texture;

    return () => {
      scene.environment = null;
      envTarget.dispose();
      roomEnv.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, palette]);

  return null;
}

function EspHubHardwareRig({
  palette,
  animateMotion,
  frameloop,
  dragRotationRef,
  onStats,
}: DiagnosticsSceneProps) {
  const { gl, invalidate } = useThree();
  const rootRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const sampleAccRef = useRef({ elapsed: 0, frames: 0, lastReportAt: 0 });
  const currentRotRef = useRef({ yaw: 0.48, pitch: 0.14 });

  useEffect(() => {
    const emitSnapshot = () => {
      onStats({
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        dpr: Math.round(gl.getPixelRatio() * 100) / 100,
        frameMs: null,
        fps: null,
        frameloop,
      });
    };

    const rafId = requestAnimationFrame(emitSnapshot);

    return () => cancelAnimationFrame(rafId);
  }, [gl, frameloop, onStats]);

  useFrame((state, delta) => {
    const clampedDelta = Math.min(delta, 0.1);
    const root = rootRef.current;

    if (root) {
      const target = dragRotationRef.current;

      if (animateMotion && !target.dragging) {
        target.yaw += clampedDelta * 0.42;
      }

      const lerpFactor = Math.min(1, clampedDelta * 8);
      currentRotRef.current.yaw += (target.yaw - currentRotRef.current.yaw) * lerpFactor;
      currentRotRef.current.pitch += (target.pitch - currentRotRef.current.pitch) * lerpFactor;
      root.rotation.y = currentRotRef.current.yaw;
      root.rotation.x = currentRotRef.current.pitch;
    }

    if (ringRef.current && animateMotion) {
      ringRef.current.rotation.z = state.clock.elapsedTime * 0.55;
    }

    const acc = sampleAccRef.current;
    acc.elapsed += clampedDelta;
    acc.frames += 1;

    const now = performance.now();

    if (now - acc.lastReportAt >= 650) {
      const avgMs = acc.frames > 0 ? (acc.elapsed * 1000) / acc.frames : 0;
      const fps = avgMs > 0 ? Math.min(240, Math.round(1000 / avgMs)) : null;

      onStats({
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        dpr: Math.round(gl.getPixelRatio() * 100) / 100,
        frameMs: avgMs > 0 ? Math.round(avgMs * 10) / 10 : null,
        fps,
        frameloop,
      });

      acc.elapsed = 0;
      acc.frames = 0;
      acc.lastReportAt = now;
    }

    if (frameloop === "demand") {
      const target = dragRotationRef.current;
      const remaining =
        Math.abs(target.yaw - currentRotRef.current.yaw) +
        Math.abs(target.pitch - currentRotRef.current.pitch);

      if (remaining > 0.002) {
        invalidate();
      }
    }
  });

  return (
    <>
      <StudioEnvironmentRig palette={palette} />
      <hemisphereLight
        args={[palette.isDark ? "#dce7ff" : "#ffffff", palette.floorBase, palette.hemiIntensity]}
      />
      <directionalLight
        position={[4.5, 6.2, 4.2]}
        intensity={palette.keyLightIntensity}
        color={palette.isDark ? "#fff4e4" : "#ffffff"}
      />
      <directionalLight
        position={[-4.2, 3.4, -3.5]}
        intensity={palette.rimIntensity}
        color={palette.accentSecondary}
      />

      <mesh position={[0, -0.78, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[3.4, 40]} />
        <meshStandardMaterial color={palette.floorBase} roughness={0.92} metalness={0.05} />
      </mesh>
      <gridHelper args={[5.6, 14, palette.gridMajor, palette.gridMinor]} position={[0, -0.77, 0]} />

      <group ref={rootRef} position={[0, -0.05, 0]}>
        {/* 1. Rubberized anti-slip base pad */}
        <mesh position={[0, -0.52, 0]}>
          <boxGeometry args={[2.02, 0.12, 1.46]} />
          <meshStandardMaterial color={palette.chassisFoot} roughness={0.9} metalness={0.05} />
        </mesh>

        {/* 2. Anodized main ESP32 hub chassis */}
        <mesh position={[0, -0.22, 0]}>
          <boxGeometry args={[2.16, 0.48, 1.58]} />
          <meshStandardMaterial color={palette.chassisBody} roughness={0.44} metalness={0.58} />
        </mesh>

        {/* 3. Brushed metallic top bezel plate */}
        <mesh position={[0, 0.07, 0]}>
          <boxGeometry args={[1.94, 0.1, 1.38]} />
          <meshStandardMaterial color={palette.chassisBezel} roughness={0.28} metalness={0.78} />
        </mesh>

        {/* 4. Perimeter telemetry light bar */}
        <mesh position={[0, 0.02, 0.795]}>
          <boxGeometry args={[1.64, 0.055, 0.025]} />
          <meshStandardMaterial
            color={palette.accentSecondary}
            emissive={palette.accentSecondary}
            emissiveIntensity={palette.isDark ? 1.15 : 0.65}
            roughness={0.2}
            metalness={0.1}
          />
        </mesh>

        {/* 5. Machined aluminum heatsink fins */}
        <group position={[-0.22, 0.2, -0.08]}>
          {HEATSINK_FIN_OFFSETS.map((offsetX) => (
            <mesh key={offsetX} position={[offsetX, 0, 0]}>
              <boxGeometry args={[0.075, 0.18, 0.88]} />
              <meshStandardMaterial
                color={palette.chassisBezel}
                roughness={0.26}
                metalness={0.85}
              />
            </mesh>
          ))}
        </group>

        {/* 6. RF antenna mount + vertical mast + ceramic cap */}
        <group position={[0.76, 0.26, -0.44]}>
          <mesh position={[0, -0.1, 0]}>
            <cylinderGeometry args={[0.1, 0.12, 0.12, 20]} />
            <meshStandardMaterial color={palette.chassisBezel} roughness={0.25} metalness={0.88} />
          </mesh>
          <mesh position={[0, 0.34, 0]}>
            <cylinderGeometry args={[0.042, 0.055, 0.78, 16]} />
            <meshStandardMaterial color={palette.chassisFoot} roughness={0.55} metalness={0.28} />
          </mesh>
          <mesh position={[0, 0.76, 0]}>
            <sphereGeometry args={[0.052, 16, 12]} />
            <meshStandardMaterial color={palette.accentPrimary} roughness={0.3} metalness={0.4} />
          </mesh>
        </group>

        {/* 7. Precision orbital telemetry ring */}
        <mesh ref={ringRef} position={[0, -0.22, 0]} rotation={[Math.PI / 2.25, 0.16, 0]}>
          <torusGeometry args={[1.56, 0.018, 12, 64]} />
          <meshStandardMaterial
            color={palette.accentSecondary}
            emissive={palette.accentSecondary}
            emissiveIntensity={0.45}
            roughness={0.32}
            metalness={0.6}
          />
        </mesh>
      </group>
    </>
  );
}

export default function SpatialR3fDiagnosticsCanvas({
  isDark,
  animationsEnabled,
  capability,
  onStats,
}: SpatialR3fDiagnosticsCanvasProps) {
  const palette = useMemo(() => resolveSpatialThemePalette(isDark), [isDark]);
  const animateMotion = animationsEnabled && !capability.isSoftwareGl;
  const frameloop: "always" | "demand" = animateMotion ? "always" : "demand";
  const dragRotationRef = useRef({ yaw: 0.48, pitch: 0.14, dragging: false });
  const pointerLastRef = useRef({ x: 0, y: 0 });
  const invalidateRef = useRef<(() => void) | null>(null);

  const handlePointerDown = (event: React.PointerEvent<HTMLElement>) => {
    dragRotationRef.current.dragging = true;
    pointerLastRef.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLElement>) => {
    if (!dragRotationRef.current.dragging) return;

    const dx = event.clientX - pointerLastRef.current.x;
    const dy = event.clientY - pointerLastRef.current.y;
    pointerLastRef.current = { x: event.clientX, y: event.clientY };

    dragRotationRef.current.yaw += dx * 0.01;
    dragRotationRef.current.pitch = Math.max(
      -0.42,
      Math.min(0.62, dragRotationRef.current.pitch + dy * 0.008),
    );
    invalidateRef.current?.();
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLElement>) => {
    if (!dragRotationRef.current.dragging) return;

    dragRotationRef.current.dragging = false;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <section
      aria-label="پیش‌نمایش تشخیصی سه‌بعدی React Three Fiber"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="relative h-52 w-full cursor-grab overflow-hidden rounded-xl border border-border-color bg-bg-main active:cursor-grabbing touch-none sm:h-56"
    >
      <Canvas
        dpr={capability.isSoftwareGl ? 1 : [1, 2]}
        frameloop={frameloop}
        shadows={false}
        camera={{ position: [0, 1.55, 4.15], fov: 36, near: 0.1, far: 40 }}
        gl={{
          antialias: !capability.isSoftwareGl,
          alpha: false,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
        onCreated={({ invalidate }) => {
          invalidateRef.current = invalidate;
          invalidate();
        }}
      >
        <EspHubHardwareRig
          palette={palette}
          animateMotion={animateMotion}
          frameloop={frameloop}
          dragRotationRef={dragRotationRef}
          onStats={onStats}
        />
      </Canvas>
    </section>
  );
}
