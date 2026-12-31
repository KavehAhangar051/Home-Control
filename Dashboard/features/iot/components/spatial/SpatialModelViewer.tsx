"use client";

import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as THREE from "three";
import { useCallback, useEffect, useRef, useState } from "react";

interface SpatialModelViewerProps {
  onClose: () => void;
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.Points)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) value.dispose();
      }
      material.dispose();
    }
  });
}

export default function SpatialModelViewer({ onClose }: SpatialModelViewerProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const modelRef = useRef<THREE.Object3D | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.getClientRects().length > 0);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [onClose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x11151d);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x303846, 2.2));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
    keyLight.position.set(5, 8, 6);
    scene.add(keyLight);

    const camera = new THREE.PerspectiveCamera(48, 1, 0.001, 10000);
    camera.position.set(4, 3, 5);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x11151d, 1);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.screenSpacePanning = true;
    controls.minDistance = 0.02;
    controls.maxDistance = 5000;

    sceneRef.current = scene;
    cameraRef.current = camera;
    controlsRef.current = controls;

    const resize = () => {
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    let frame = 0;
    const render = () => {
      controls.update();
      renderer.render(scene, camera);
      frame = window.requestAnimationFrame(render);
    };
    render();

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      if (modelRef.current) disposeObject(modelRef.current);
      renderer.dispose();
      renderer.forceContextLoss();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      modelRef.current = null;
      objectUrlRef.current = null;
    };
  }, []);

  const fitModel = useCallback((model: THREE.Object3D) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    const bounds = new THREE.Box3().setFromObject(model);
    if (bounds.isEmpty()) throw new Error("فایل GLB هندسه قابل‌نمایشی ندارد.");
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(sphere.radius, 0.01);
    const distance = radius / Math.sin((48 * Math.PI) / 360) * 1.25;
    controls.target.copy(sphere.center);
    camera.position.set(
      sphere.center.x + distance * 0.72,
      sphere.center.y + distance * 0.48,
      sphere.center.z + distance * 0.72,
    );
    camera.near = Math.max(0.001, radius / 1000);
    camera.far = Math.max(100, radius * 100);
    camera.updateProjectionMatrix();
    controls.update();
  }, []);

  const handleFile = useCallback(async (file?: File) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".glb")) {
      setError("فعلاً فقط فایل GLB پشتیبانی می‌شود.");
      return;
    }

    setIsLoading(true);
    setError("");
    const nextUrl = URL.createObjectURL(file);
    try {
      const gltf = await new GLTFLoader().loadAsync(nextUrl);
      const scene = sceneRef.current;
      if (!scene) throw new Error("موتور نمایش سه‌بعدی آماده نیست.");
      gltf.scene.traverse((object) => {
        if (object instanceof THREE.Points && object.material instanceof THREE.PointsMaterial) {
          object.material.size = 2.2;
          object.material.sizeAttenuation = true;
        }
      });
      fitModel(gltf.scene);
      if (modelRef.current) {
        scene.remove(modelRef.current);
        disposeObject(modelRef.current);
      }
      scene.add(gltf.scene);
      modelRef.current = gltf.scene;
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = nextUrl;
      setFileName(file.name);
    } catch (cause) {
      URL.revokeObjectURL(nextUrl);
      setError(cause instanceof Error ? cause.message : "بارگذاری مدل ناموفق بود.");
    } finally {
      setIsLoading(false);
    }
  }, [fitModel]);

  const handleResetView = useCallback(() => {
    if (modelRef.current) fitModel(modelRef.current);
  }, [fitModel]);

  return (
    <div
      ref={dialogRef}
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spatial-model-title"
      className="absolute inset-2 z-40 flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid shadow-2xl sm:inset-4"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border-color px-3 py-2.5 sm:px-4">
        <div className="min-w-0">
          <h2 id="spatial-model-title" className="text-sm font-semibold text-text-primary">مدل سه‌بعدی محیط</h2>
          <p className="mt-0.5 truncate text-[11px] text-text-secondary">{fileName || "یک فایل GLB خروجی موتور بازسازی انتخاب کن"}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".glb,model/gltf-binary"
            className="hidden"
            aria-label="انتخاب فایل مدل سه‌بعدی GLB"
            onChange={(event) => void handleFile(event.currentTarget.files?.[0])}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={isLoading}
            className="min-h-9 rounded-xl bg-accent3 px-3 text-xs font-semibold text-accent3-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:opacity-50"
          >
            {isLoading ? "در حال بارگذاری…" : "انتخاب فایل GLB"}
          </button>
          <button
            type="button"
            onClick={handleResetView}
            disabled={!fileName}
            className="min-h-9 rounded-xl border border-border-color px-3 text-xs text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:opacity-40"
          >
            تنظیم نما
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-9 rounded-xl border border-border-color px-3 text-xs text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
          >
            بستن
          </button>
        </div>
      </header>
      <div className="relative min-h-0 flex-1 bg-[#11151d]">
        <canvas ref={canvasRef} className="size-full touch-none" aria-label="نمای تعاملی مدل سه‌بعدی" />
        {!fileName && !isLoading && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center">
            <div className="max-w-sm rounded-2xl border border-white/10 bg-black/35 p-5 text-white">
              <p className="text-sm font-semibold">هنوز مدلی بارگذاری نشده</p>
              <p className="mt-2 text-xs leading-6 text-white/70">
                فایل GLB ساخته‌شده توسط Home-Control 3D Engine را انتخاب کن. می‌توانی با ماوس یا لمس بچرخانی، جابه‌جا کنی و بزرگ‌نمایی کنی.
              </p>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="absolute inset-x-3 bottom-3 rounded-xl border border-red-400/30 bg-red-950/80 px-3 py-2 text-xs text-red-100">
            {error}
          </p>
        )}
        {fileName && (
          <p className="absolute bottom-3 right-3 rounded-lg border border-white/10 bg-black/55 px-2.5 py-1.5 text-[10px] text-white/80">
            نمایش ابرنقاط؛ مقیاس فیزیکی هنوز کالیبره نشده است.
          </p>
        )}
      </div>
    </div>
  );
}
