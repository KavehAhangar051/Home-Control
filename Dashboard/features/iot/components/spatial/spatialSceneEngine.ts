/**
 * @file features/iot/components/spatial/spatialSceneEngine.ts
 * @description Self-contained Three.js WebGL scene controller for 3D Spatial View.
 * Owns WebGLRenderer, PerspectiveCamera, OrbitControls, RoomEnvironment reflections,
 * 3-point lighting, infinite procedural grid floor, composite 3D node meshes, CSS3D
 * DOM synchronization, demand rendering with software-WebGL pacing, raycast ground
 * intersection helpers, keyboard navigation, and complete GPU resource disposal.
 */

import * as THREE from "three";
import { isJsonString } from "@/lib/json";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { getDisplayDpr, subscribeDisplayDpr } from "@/lib/gpuDisplay";
import { syncSpatialCss3dLayer } from "./spatialCss3dSync";
import {
  domainToThreeCoords,
  SPATIAL_DEFAULT_FOV,
  SPATIAL_MAX_CAMERA_DISTANCE,
  SPATIAL_MIN_CAMERA_DISTANCE,
  threeToDomainCoords,
} from "./spatialGeometry";
import { createSpatialGround, type SpatialGroundRig } from "./spatialGroundBuilder";
import {
  applySpatialNodePressOffset,
  createSpatialNodeMesh,
  createSpatialNodeResourcePool,
  type SpatialNodeMeshEntry,
  type SpatialNodeResourcePool,
  syncSpatialNodeMeshTransform,
  syncSpatialNodeMeshVisualState,
} from "./spatialNodeMeshBuilder";
import { resolveSpatialThemePalette, type SpatialThemePalette } from "./spatialTheme";
import type {
  SpatialCameraPreset,
  SpatialCameraState,
  SpatialNavMode,
  SpatialNodeTransform,
} from "./spatialTypes";

export interface WebGLCapabilityCheck {
  supported: boolean;
  isSoftwareGl: boolean;
}

/**
 * Probes WebGL2/WebGL availability and detects software renderers (SwiftShader/llvmpipe/WARP)
 * from the GPU renderer string, immediately releasing the temporary probe context.
 */
export function detectWebGLSupport(): WebGLCapabilityCheck {
  if (typeof document === "undefined") {
    return { supported: false, isSoftwareGl: true };
  }

  try {
    const probeCanvas = document.createElement("canvas");
    const gl = probeCanvas.getContext("webgl2") ?? probeCanvas.getContext("webgl");

    if (!gl) return { supported: false, isSoftwareGl: true };

    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) ?? "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();

    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);

    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: true };
  }
}

export interface SpatialSceneEngineCallbacks {
  onCameraCommit: (camera: SpatialCameraState) => void;
  onSelectNode: (nodeId: string | null) => void;
  onContextLost: () => void;
  onContextRestored: () => void;
}

export interface SpatialSceneEngineOptions {
  canvasMountEl: HTMLDivElement;
  interactionEl: HTMLElement;
  css3dViewportEl: HTMLDivElement;
  css3dCameraEl: HTMLDivElement;
  initialCamera: SpatialCameraState;
  isDark: boolean;
  animationsEnabled: boolean;
  lowDataMode: boolean;
  navMode: SpatialNavMode;
  callbacks: SpatialSceneEngineCallbacks;
}

const _horizontalPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _verticalPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const _verticalNormal = new THREE.Vector3();
const _planeOrigin = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _hitPoint = new THREE.Vector3();
const _forwardVec = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _moveVec = new THREE.Vector3();
const _offsetVec = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

const KEYBOARD_PAN_SPEED = 8.5;
const KEYBOARD_ORBIT_SPEED = 1.45;
const MAX_SHADOW_NODE_COUNT = 28;

export class SpatialSceneEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly ground: SpatialGroundRig;
  private readonly pool: SpatialNodeResourcePool;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly envTexture: THREE.Texture | null;
  private readonly fog: THREE.FogExp2;

  private readonly canvasMountEl: HTMLDivElement;
  private readonly interactionEl: HTMLElement;
  private readonly css3dViewportEl: HTMLDivElement;
  private readonly css3dCameraEl: HTMLDivElement;
  private readonly isSoftwareGl: boolean;
  private readonly callbacks: SpatialSceneEngineCallbacks;

  private readonly nodeMeshes = new Map<string, SpatialNodeMeshEntry>();
  private readonly nodeTransforms = new Map<string, SpatialNodeTransform>();
  private readonly raycastTargets: THREE.Object3D[] = [];
  private readonly raycastHits: THREE.Intersection[] = [];
  private readonly nodeElements = new Map<string, HTMLDivElement>();
  private readonly nodeOrders = new Map<string, number>();
  private readonly activeFlags = new Map<string, boolean>();
  private readonly pressAnimations = new Map<string, number>();
  private readonly pressedKeys = new Set<string>();

  private palette: SpatialThemePalette;
  private animationsEnabled: boolean;
  private lowDataMode: boolean;
  private isPageVisible = true;
  private selectedNodeId: string | null = null;
  private draggingNodeId: string | null = null;
  private hoveredNodeId: string | null = null;
  private cameraPreset: SpatialCameraPreset;

  private viewportWidth = 1;
  private viewportHeight = 1;
  private frameId = 0;
  private softwareTimeoutId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private disposed = false;
  private lastFrameTimeMs = 0;
  private commitTimerId: number | null = null;

  private readonly transitionTargetPos = new THREE.Vector3();
  private readonly transitionTargetLook = new THREE.Vector3();
  private hasCameraTransition = false;
  private pendingNeedsAnotherFrame = false;
  private readonly css3dSyncParams: Parameters<typeof syncSpatialCss3dLayer>[0];

  private hasPointerDown = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private cachedCanvasRect: DOMRect | null = null;
  private unsubscribeDpr: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;

  constructor(options: SpatialSceneEngineOptions) {
    this.canvasMountEl = options.canvasMountEl;
    this.interactionEl = options.interactionEl;
    this.css3dViewportEl = options.css3dViewportEl;
    this.css3dCameraEl = options.css3dCameraEl;
    this.animationsEnabled = options.animationsEnabled;
    this.lowDataMode = options.lowDataMode;
    this.callbacks = options.callbacks;
    this.cameraPreset = options.initialCamera.preset;

    const capability = detectWebGLSupport();
    this.isSoftwareGl = capability.isSoftwareGl;
    const enableShadows = !this.isSoftwareGl && !this.lowDataMode;

    this.palette = resolveSpatialThemePalette(options.isDark);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.lowDataMode,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = enableShadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyPixelRatio(getDisplayDpr());

    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.setAttribute("data-testid", "spatial-webgl-canvas");
    this.canvasMountEl.replaceChildren(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = this.palette.bgMain.clone();
    this.fog = new THREE.FogExp2(this.palette.bgMain.getHex(), 0.0135);
    this.scene.fog = this.fog;

    // Studio PBR reflection map via RoomEnvironment (zero external assets)
    let envTex: THREE.Texture | null = null;

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      envTex = pmrem.fromScene(roomEnv, 0.04).texture;
      this.scene.environment = envTex;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      envTex = null;
    }

    this.envTexture = envTex;

    const rect = this.canvasMountEl.getBoundingClientRect();
    this.viewportWidth = Math.max(1, Math.round(rect.width));
    this.viewportHeight = Math.max(1, Math.round(rect.height));

    this.camera = new THREE.PerspectiveCamera(
      options.initialCamera.fov || SPATIAL_DEFAULT_FOV,
      this.viewportWidth / this.viewportHeight,
      0.1,
      240,
    );
    const initPos = domainToThreeCoords(options.initialCamera.position);
    const initTarget = domainToThreeCoords(options.initialCamera.target);
    this.camera.position.set(initPos.x, initPos.y, initPos.z);
    this.renderer.setSize(this.viewportWidth, this.viewportHeight, false);

    // Three-point studio lighting angled to graze rounded bevels and cast clean elevation shadows
    this.hemiLight = new THREE.HemisphereLight(
      0xe0ecff,
      this.palette.isDark ? 0x141418 : 0xd0d0d8,
      this.palette.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff4e6, this.palette.keyLightIntensity);
    this.keyLight.position.set(9.5, 16.5, 10.5);
    this.keyLight.castShadow = enableShadows;

    if (enableShadows) {
      this.keyLight.shadow.mapSize.set(2048, 2048);
      this.keyLight.shadow.camera.near = 1;
      this.keyLight.shadow.camera.far = 58;
      this.keyLight.shadow.camera.left = -18;
      this.keyLight.shadow.camera.right = 18;
      this.keyLight.shadow.camera.top = 18;
      this.keyLight.shadow.camera.bottom = -18;
      this.keyLight.shadow.bias = -0.0004;
      this.keyLight.shadow.normalBias = 0.018;
      this.keyLight.shadow.radius = 2.8;
    }

    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xc7d8ff, this.palette.rimIntensity);
    this.rimLight.position.set(-11, 7.5, -10);
    this.scene.add(this.rimLight);

    this.ground = createSpatialGround(this.palette, enableShadows);
    this.scene.add(this.ground.group);

    this.pool = createSpatialNodeResourcePool(this.palette);

    // Attach OrbitControls to the WebGL canvas (sibling of the CSS3D React overlay) so native
    // pointer capture NEVER hijacks clicks, toggles, sliders, or menus inside live React cards.
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(initTarget.x, initTarget.y, initTarget.z);
    this.controls.enableDamping = !this.isSoftwareGl && this.animationsEnabled;
    this.controls.dampingFactor = 0.085;
    this.controls.screenSpacePanning = false;
    this.controls.rotateSpeed = 0.72;
    this.controls.panSpeed = 0.92;
    this.controls.zoomSpeed = 0.95;
    this.controls.minPolarAngle = 0.06;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.11;
    this.controls.minDistance = SPATIAL_MIN_CAMERA_DISTANCE;
    this.controls.maxDistance = SPATIAL_MAX_CAMERA_DISTANCE;
    this.setNavMode(options.navMode);
    this.controls.update();

    this.css3dSyncParams = {
      viewportEl: this.css3dViewportEl,
      cameraEl: this.css3dCameraEl,
      camera: this.camera,
      viewportWidth: this.viewportWidth,
      viewportHeight: this.viewportHeight,
      nodeMeshes: this.nodeMeshes,
      nodeElements: this.nodeElements,
      nodeOrders: this.nodeOrders,
      selectedNodeId: this.selectedNodeId,
      draggingNodeId: this.draggingNodeId,
    };

    this.bindEvents();

    this.prepareSceneForRendering();
  }

  private prepareSceneForRendering(): void {
    if (this.disposed) return;

    if (this.isSoftwareGl) {
      this.requestRender();

      return;
    }

    const requestFrame = () => {
      if (!this.disposed) this.requestRender();
    };

    // Let the browser/GPU finish shader compilation asynchronously before the first draw.
    try {
      void this.renderer.compileAsync(this.scene, this.camera).then(requestFrame, requestFrame);
    } catch {
      requestFrame();
    }
  }

  private applyPixelRatio(dpr: number): void {
    const cap = this.isSoftwareGl ? 1 : this.lowDataMode ? 1.5 : 2;
    const nextPixelRatio = Math.min(Math.max(1, dpr), cap);

    if (this.renderer.getPixelRatio() === nextPixelRatio) return;

    this.renderer.setPixelRatio(nextPixelRatio);
  }

  private bindEvents(): void {
    this.controls.addEventListener("start", this.handleControlsStart);
    this.controls.addEventListener("change", this.handleControlsChange);
    this.controls.addEventListener("end", this.handleControlsEnd);

    this.renderer.domElement.addEventListener("webglcontextlost", this.handleContextLost, false);
    this.renderer.domElement.addEventListener(
      "webglcontextrestored",
      this.handleContextRestored,
      false,
    );
    this.renderer.domElement.addEventListener("pointerdown", this.handleCanvasPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.handleCanvasPointerUp);
    this.renderer.domElement.addEventListener("pointermove", this.handleCanvasPointerMove);
    this.interactionEl.addEventListener("wheel", this.handleOverlayWheel, { passive: false });

    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleWindowBlur);
    window.addEventListener("resize", this.invalidateCanvasRect, { passive: true });
    window.addEventListener("scroll", this.invalidateCanvasRect, { capture: true, passive: true });

    this.unsubscribeDpr = subscribeDisplayDpr((nextDpr) => {
      if (this.disposed) return;
      this.applyPixelRatio(nextDpr);
      this.requestRender();
    });

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];

      if (!entry || this.disposed) return;
      this.cachedCanvasRect = null;
      const w = Math.max(1, Math.round(entry.contentRect.width));
      const h = Math.max(1, Math.round(entry.contentRect.height));

      if (w === this.viewportWidth && h === this.viewportHeight) return;

      this.viewportWidth = w;
      this.viewportHeight = h;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      this.requestRender();
    });
    this.resizeObserver.observe(this.canvasMountEl);
  }

  private invalidateCanvasRect = (): void => {
    this.cachedCanvasRect = null;
  };

  private getCanvasRect(): DOMRect {
    if (!this.cachedCanvasRect) {
      this.cachedCanvasRect = this.renderer.domElement.getBoundingClientRect();
    }

    return this.cachedCanvasRect;
  }

  private handleControlsStart = (): void => {
    this.cancelCameraTransition();
    this.cameraPreset = "custom";
  };

  private handleControlsChange = (): void => {
    this.clampCameraTargetElevation();
    this.requestRender();
  };

  private handleControlsEnd = (): void => {
    this.scheduleCameraCommit();
  };

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.callbacks.onContextLost();
  };

  private handleContextRestored = (): void => {
    this.callbacks.onContextRestored();
    this.prepareSceneForRendering();
  };

  private handleCanvasPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    this.hasPointerDown = true;
    this.pointerDownX = event.clientX;
    this.pointerDownY = event.clientY;
  };

  private handleCanvasPointerUp = (event: PointerEvent): void => {
    if (event.button !== 0 || !this.hasPointerDown) return;

    const dx = event.clientX - this.pointerDownX;
    const dy = event.clientY - this.pointerDownY;
    this.hasPointerDown = false;

    if (dx * dx + dy * dy > 36) return;

    const hitId = this.raycastNodeBody(event.clientX, event.clientY);
    this.callbacks.onSelectNode(hitId);
  };

  private lastHoverProbeMs = 0;

  private handleCanvasPointerMove = (event: PointerEvent): void => {
    if (event.buttons !== 0 || this.draggingNodeId) return;
    const now = performance.now();

    if (now - this.lastHoverProbeMs < 55) return;
    this.lastHoverProbeMs = now;

    const hitId = this.raycastNodeBody(event.clientX, event.clientY);

    if (hitId !== this.hoveredNodeId) {
      const previousHoveredNodeId = this.hoveredNodeId;
      this.hoveredNodeId = hitId;
      this.syncNodeVisualState(previousHoveredNodeId);
      this.syncNodeVisualState(hitId);
      this.requestRender();
    }
  };

  /**
   * Forwards mouse wheel zoom when scrolling over a CSS3D card (ignoring scrollable group bodies
   * and letting OrbitControls handle wheel events directly on the WebGL canvas).
   */
  private handleOverlayWheel = (event: WheelEvent): void => {
    if (!this.controls.enabled || event.target === this.renderer.domElement) return;

    if (Math.abs(event.deltaY) < 0.5) return;

    const targetEl = event.target instanceof HTMLElement ? event.target : null;
    const scrollArea = targetEl?.closest<HTMLElement>("[data-canvas-scroll-area]");

    if (scrollArea && scrollArea.scrollHeight > scrollArea.clientHeight + 2) {
      const atTop = scrollArea.scrollTop <= 0 && event.deltaY < 0;

      const atBottom =
        scrollArea.scrollTop + scrollArea.clientHeight >= scrollArea.scrollHeight - 1 &&
        event.deltaY > 0;

      if (!atTop && !atBottom) return;
    }

    event.preventDefault();
    const factor = event.deltaY > 0 ? 1.09 : 0.915;
    this.zoomByFactor(factor);
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    const target = event.target instanceof HTMLElement ? event.target : null;

    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable)
    ) {
      return;
    }

    const code = event.code;

    if (
      code === "KeyW" ||
      code === "KeyA" ||
      code === "KeyS" ||
      code === "KeyD" ||
      code === "KeyQ" ||
      code === "KeyE" ||
      code === "ArrowUp" ||
      code === "ArrowDown" ||
      code === "ArrowLeft" ||
      code === "ArrowRight"
    ) {
      this.pressedKeys.add(code);
      this.cancelCameraTransition();
      this.cameraPreset = "custom";
      this.requestRender();
    }
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    if (this.pressedKeys.delete(event.code) && this.pressedKeys.size === 0) {
      this.scheduleCameraCommit();
    }
  };

  private handleWindowBlur = (): void => {
    this.pressedKeys.clear();
  };

  private clampCameraTargetElevation(): void {
    if (this.controls.target.y < 0.06) this.controls.target.y = 0.06;

    if (this.controls.target.y > 2.4) this.controls.target.y = 2.4;

    if (this.camera.position.y < 0.35) this.camera.position.y = 0.35;
  }

  private scheduleCameraCommit(): void {
    if (this.commitTimerId !== null) {
      window.clearTimeout(this.commitTimerId);
    }

    this.commitTimerId = window.setTimeout(() => {
      this.commitTimerId = null;

      if (this.disposed) return;
      this.callbacks.onCameraCommit(this.getCameraState());
    }, 180);
  }

  public getViewportAspect(): number {
    return this.viewportHeight > 0 ? this.viewportWidth / this.viewportHeight : 1.5;
  }

  public getCameraState(): SpatialCameraState {
    return {
      position: threeToDomainCoords(this.camera.position),
      target: threeToDomainCoords(this.controls.target),
      fov: this.camera.fov,
      preset: this.cameraPreset,
    };
  }

  public setNavMode(mode: SpatialNavMode): void {
    if (mode === "pan") {
      this.controls.mouseButtons = {
        LEFT: THREE.MOUSE.PAN,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
      this.controls.touches = {
        ONE: THREE.TOUCH.PAN,
        TWO: THREE.TOUCH.DOLLY_ROTATE,
      };
    } else {
      this.controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.PAN,
      };
      this.controls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      };
    }
  }

  public setControlsEnabled(enabled: boolean): void {
    this.controls.enabled = enabled;
  }

  public setRuntimePreferences(params: {
    animationsEnabled: boolean;
    lowDataMode: boolean;
    isPageVisible: boolean;
  }): void {
    this.animationsEnabled = params.animationsEnabled;
    this.lowDataMode = params.lowDataMode;
    this.isPageVisible = params.isPageVisible;
    this.controls.enableDamping = !this.isSoftwareGl && this.animationsEnabled;
    this.applyPixelRatio(getDisplayDpr());

    const allowShadows =
      !this.isSoftwareGl && !this.lowDataMode && this.nodeMeshes.size <= MAX_SHADOW_NODE_COUNT;

    this.renderer.shadowMap.enabled = allowShadows;
    this.keyLight.castShadow = allowShadows;
    this.ground.shadowMesh.visible = allowShadows;

    if (this.isPageVisible) {
      this.requestRender();
    }
  }

  public syncTheme(isDark: boolean): void {
    this.palette = resolveSpatialThemePalette(isDark);

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.palette.bgMain);
    } else {
      this.scene.background = this.palette.bgMain.clone();
    }

    this.fog.color.copy(this.palette.bgMain);
    this.keyLight.intensity = this.palette.keyLightIntensity;
    this.hemiLight.intensity = this.palette.hemiIntensity;
    this.hemiLight.groundColor.setHex(this.palette.isDark ? 0x1c1c20 : 0xd4d4d8);
    this.rimLight.intensity = this.palette.rimIntensity;
    this.ground.applyTheme(this.palette);
    this.pool.applyTheme(this.palette);
    this.refreshNodeVisualStates();
    this.requestRender();
  }

  public registerNodeElement(nodeId: string, element: HTMLDivElement | null): void {
    if (element) {
      if (!this.nodeElements.has(nodeId)) {
        element.style.visibility = "hidden";
      }

      this.nodeElements.set(nodeId, element);
    } else {
      this.nodeElements.delete(nodeId);
    }

    this.requestRender();
  }

  /**
   * Triggers a smooth, tactile 3D vertical press-and-rebound spring animation on a toggled node
   * (rubber base remains anchored on Z = 0 while body + top UI surface smoothly depress & lift).
   */
  public triggerNodePressPulse(nodeId: string): void {
    if (!this.animationsEnabled || this.disposed) return;

    if (!this.nodeMeshes.has(nodeId)) return;

    this.pressAnimations.set(nodeId, 0);
    this.requestRender();
  }

  public setNodeActiveState(nodeId: string, isActive: boolean): void {
    if (this.activeFlags.get(nodeId) === isActive) return;
    this.activeFlags.set(nodeId, isActive);

    if (this.nodeMeshes.has(nodeId)) {
      this.syncNodeVisualState(nodeId);
      this.requestRender();
    }
  }

  public setSelectionAndDrag(selectedNodeId: string | null, draggingNodeId: string | null): void {
    const prevSelected = this.selectedNodeId;
    const prevDragging = this.draggingNodeId;

    if (prevSelected === selectedNodeId && prevDragging === draggingNodeId) return;

    this.selectedNodeId = selectedNodeId;
    this.draggingNodeId = draggingNodeId;

    if (prevSelected !== null) {
      this.syncNodeVisualState(prevSelected);
    }

    if (prevDragging !== null && prevDragging !== prevSelected) {
      this.syncNodeVisualState(prevDragging);
    }

    if (
      selectedNodeId !== null &&
      selectedNodeId !== prevSelected &&
      selectedNodeId !== prevDragging
    ) {
      this.syncNodeVisualState(selectedNodeId);
    }

    if (
      draggingNodeId !== null &&
      draggingNodeId !== prevSelected &&
      draggingNodeId !== prevDragging &&
      draggingNodeId !== selectedNodeId
    ) {
      this.syncNodeVisualState(draggingNodeId);
    }

    this.requestRender();
  }

  public syncNodes(
    nodes: Record<string, SpatialNodeTransform>,
    visibleIds: readonly string[],
  ): void {
    let raycastTargetsChanged = false;

    // Remove stale meshes not in current visible list (skip Set allocation on initial empty mount).
    if (this.nodeMeshes.size > 0) {
      const visibleSet = new Set(visibleIds);

      for (const [id, entry] of this.nodeMeshes.entries()) {
        if (!visibleSet.has(id) || !nodes[id]) {
          this.scene.remove(entry.group);
          entry.dispose();
          this.nodeMeshes.delete(id);
          this.nodeTransforms.delete(id);
          this.nodeOrders.delete(id);
          raycastTargetsChanged = true;
        }
      }
    }

    const enableShadows =
      !this.isSoftwareGl && !this.lowDataMode && visibleIds.length <= MAX_SHADOW_NODE_COUNT;

    for (let i = 0; i < visibleIds.length; i++) {
      const id = visibleIds[i];
      const transform = nodes[id];

      if (!transform) continue;

      this.nodeOrders.set(id, transform.order);
      let entry = this.nodeMeshes.get(id);

      if (!entry) {
        entry = createSpatialNodeMesh(id, transform, this.pool, this.palette, enableShadows);
        this.nodeMeshes.set(id, entry);
        this.nodeTransforms.set(id, transform);
        this.scene.add(entry.group);
        this.syncNodeVisualState(id);
        raycastTargetsChanged = true;
      } else if (this.nodeTransforms.get(id) !== transform) {
        syncSpatialNodeMeshTransform(entry, transform);
        this.nodeTransforms.set(id, transform);
      }
    }

    if (raycastTargetsChanged) {
      this.raycastTargets.length = 0;

      for (const entry of this.nodeMeshes.values()) {
        this.raycastTargets.push(entry.body, entry.topBezel, entry.rubberFoot);
      }
    }

    this.requestRender();
  }

  /**
   * Fast imperative transform update used during active drag/resize frames (zero React setState).
   */
  public updateNodeTransformLive(nodeId: string, transform: SpatialNodeTransform): void {
    const entry = this.nodeMeshes.get(nodeId);

    if (!entry) return;

    this.nodeOrders.set(nodeId, transform.order);
    syncSpatialNodeMeshTransform(entry, transform);
    this.requestRender();
  }

  private syncNodeVisualState(nodeId: string | null): void {
    if (!nodeId) return;

    const entry = this.nodeMeshes.get(nodeId);

    if (!entry) return;

    syncSpatialNodeMeshVisualState(
      entry,
      {
        isActive: this.activeFlags.get(nodeId) ?? false,
        isSelected: this.selectedNodeId === nodeId,
        isDragging: this.draggingNodeId === nodeId,
        isHovered: this.hoveredNodeId === nodeId,
      },
      this.palette,
    );
  }

  private refreshNodeVisualStates(): void {
    for (const nodeId of this.nodeMeshes.keys()) {
      this.syncNodeVisualState(nodeId);
    }
  }

  public flyToCamera(targetState: SpatialCameraState, immediate = false): void {
    const pos = domainToThreeCoords(targetState.position);
    const look = domainToThreeCoords(targetState.target);
    this.cameraPreset = targetState.preset;

    if (immediate || !this.animationsEnabled || this.isSoftwareGl) {
      this.cancelCameraTransition();
      this.camera.position.set(pos.x, pos.y, pos.z);
      this.controls.target.set(look.x, look.y, look.z);
      this.controls.update();
      this.requestRender();
      this.scheduleCameraCommit();

      return;
    }

    this.transitionTargetPos.set(pos.x, pos.y, pos.z);
    this.transitionTargetLook.set(look.x, look.y, look.z);
    this.hasCameraTransition = true;
    this.requestRender();
  }

  public zoomByFactor(factor: number): void {
    this.cancelCameraTransition();
    this.cameraPreset = "custom";
    _offsetVec.subVectors(this.camera.position, this.controls.target);

    const nextDist = THREE.MathUtils.clamp(
      _offsetVec.length() * factor,
      SPATIAL_MIN_CAMERA_DISTANCE,
      SPATIAL_MAX_CAMERA_DISTANCE,
    );

    _offsetVec.setLength(nextDist);
    const desiredX = this.controls.target.x + _offsetVec.x;
    const desiredY = Math.max(0.45, this.controls.target.y + _offsetVec.y);
    const desiredZ = this.controls.target.z + _offsetVec.z;

    if (!this.animationsEnabled || this.isSoftwareGl) {
      this.camera.position.set(desiredX, desiredY, desiredZ);
      this.controls.update();
      this.requestRender();
      this.scheduleCameraCommit();

      return;
    }

    this.transitionTargetPos.set(desiredX, desiredY, desiredZ);
    this.transitionTargetLook.copy(this.controls.target);
    this.hasCameraTransition = true;
    this.requestRender();
  }

  private cancelCameraTransition(): void {
    this.hasCameraTransition = false;
  }

  /**
   * Intersects pointer coordinates with a horizontal plane at domain elevation `elevationZ`
   * (default `0` for floor) and returns domain `(x, y)` coordinates.
   */
  public raycastTopPlane(
    clientX: number,
    clientY: number,
    elevationZ = 0,
  ): { x: number; y: number } | null {
    const rect = this.getCanvasRect();

    if (rect.width <= 0 || rect.height <= 0) return null;

    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);

    _horizontalPlane.set(_upAxis, -elevationZ);
    const hit = _raycaster.ray.intersectPlane(_horizontalPlane, _hitPoint);

    if (!hit) return null;

    return { x: hit.x, y: hit.z };
  }

  /**
   * Intersects pointer coordinates with a camera-facing vertical plane passing through the node
   * center so dragging the 3D height handle scales vertical elevation (+Z) accurately from any orbit angle.
   */
  public raycastVerticalHeightPlane(
    clientX: number,
    clientY: number,
    transform: SpatialNodeTransform,
  ): { z: number } | null {
    const rect = this.getCanvasRect();

    if (rect.width <= 0 || rect.height <= 0) return null;

    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);

    // Build vertical plane facing the camera horizontally through the node footprint center
    _verticalNormal.set(
      this.camera.position.x - transform.x,
      0,
      this.camera.position.z - transform.y,
    );

    if (_verticalNormal.lengthSq() < 1e-6) {
      _verticalNormal.set(0, 0, 1);
    } else {
      _verticalNormal.normalize();
    }

    _planeOrigin.set(transform.x, 0, transform.y);
    _verticalPlane.setFromNormalAndCoplanarPoint(_verticalNormal, _planeOrigin);

    const hit = _raycaster.ray.intersectPlane(_verticalPlane, _hitPoint);

    if (!hit) return null;

    return { z: hit.y };
  }

  private raycastNodeBody(clientX: number, clientY: number): string | null {
    const rect = this.getCanvasRect();

    if (rect.width <= 0 || rect.height <= 0 || this.raycastTargets.length === 0) return null;

    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);

    this.raycastHits.length = 0;
    const hits = _raycaster.intersectObjects(this.raycastTargets, false, this.raycastHits);

    if (hits.length === 0) return null;

    const hitId = hits[0].object.userData.spatialNodeId;

    return isJsonString(hitId) ? hitId : null;
  }

  public requestRender(): void {
    if (this.disposed || !this.isPageVisible) return;

    if (this.renderBusy) {
      this.renderDirty = true;

      return;
    }

    this.renderBusy = true;
    this.frameId = requestAnimationFrame(this.executeFrame);
  }

  private afterSoftwareDraw(cb: () => void): void {
    // SAFETY: this renderer is initialized with a WebGL2 context before software-draw synchronization.
    const gl = this.renderer.getContext() as WebGL2RenderingContext;

    if (gl.fenceSync) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();

      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);

          return;
        }

        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;

        if (status === gl.UNSIGNALED) {
          this.softwareTimeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.softwareTimeoutId = window.setTimeout(cb, 80);
        }
      };

      this.softwareTimeoutId = window.setTimeout(poll, 5);

      return;
    }

    this.softwareTimeoutId = window.setTimeout(cb, 80);
  }

  private finishFrame = (): void => {
    this.renderBusy = false;

    if (this.disposed) return;

    if (this.renderDirty || this.pendingNeedsAnotherFrame) {
      this.requestRender();
    }
  };

  private executeFrame = (nowMs: number): void => {
    this.frameId = 0;

    if (this.disposed) return;

    this.renderDirty = false;
    const rawDt = this.lastFrameTimeMs > 0 ? (nowMs - this.lastFrameTimeMs) * 0.001 : 1 / 60;
    this.lastFrameTimeMs = nowMs;
    const dt = rawDt > 0.05 ? 0.05 : rawDt < 0.001 ? 0.001 : rawDt;

    let needsAnotherFrame = false;

    // 1. Keyboard Pan & Orbit
    if (this.pressedKeys.size > 0) {
      this.applyKeyboardNavigation(dt);
      needsAnotherFrame = true;
    }

    // 2. Smooth exponential damped camera preset transitions
    if (this.hasCameraTransition) {
      const alpha = 1 - Math.exp(-9.5 * dt);
      const camPos = this.camera.position;
      const targetPos = this.transitionTargetPos;
      const ctrlTarget = this.controls.target;
      const targetLook = this.transitionTargetLook;

      camPos.x += (targetPos.x - camPos.x) * alpha;
      camPos.y += (targetPos.y - camPos.y) * alpha;
      camPos.z += (targetPos.z - camPos.z) * alpha;

      ctrlTarget.x += (targetLook.x - ctrlTarget.x) * alpha;
      ctrlTarget.y += (targetLook.y - ctrlTarget.y) * alpha;
      ctrlTarget.z += (targetLook.z - ctrlTarget.z) * alpha;

      const posDelta = camPos.distanceToSquared(targetPos);
      const lookDelta = ctrlTarget.distanceToSquared(targetLook);

      if (posDelta < 0.0004 && lookDelta < 0.0004) {
        camPos.copy(targetPos);
        ctrlTarget.copy(targetLook);
        this.cancelCameraTransition();
        this.scheduleCameraCommit();
      } else {
        needsAnotherFrame = true;
      }
    }

    // 3. OrbitControls update (damping settles automatically to false)
    const prevPosX = this.camera.position.x;
    const prevPosY = this.camera.position.y;
    const prevPosZ = this.camera.position.z;
    this.controls.update();
    this.clampCameraTargetElevation();

    if (this.controls.enableDamping) {
      const dx = this.camera.position.x - prevPosX;
      const dy = this.camera.position.y - prevPosY;
      const dz = this.camera.position.z - prevPosZ;

      if (dx > 1e-4 || dx < -1e-4 || dy > 1e-4 || dy < -1e-4 || dz > 1e-4 || dz < -1e-4) {
        needsAnotherFrame = true;
      }
    }

    // 4. Advance tactile 3D press-and-rebound toggle animations
    if (this.pressAnimations.size > 0) {
      const invDuration = 1 / 0.48;

      for (const [nodeId, elapsed] of this.pressAnimations.entries()) {
        const entry = this.nodeMeshes.get(nodeId);

        if (!entry) {
          this.pressAnimations.delete(nodeId);
          continue;
        }

        const nextElapsed = elapsed + dt;
        const rawU = nextElapsed * invDuration;
        const u = rawU >= 1 ? 1 : rawU;
        let offsetY = 0;

        if (u < 0.28) {
          // Smooth downward tactile press
          offsetY = -0.095 * Math.sin((u / 0.28) * (Math.PI * 0.5));
        } else if (u < 0.68) {
          // Soft elastic upward lift
          const p = (u - 0.28) * 2.5;
          offsetY = -0.095 + 0.2 * (0.5 - 0.5 * Math.cos(p * Math.PI));
        } else if (u < 1) {
          // Cushioned settle back onto the floor
          const p = (u - 0.68) * 3.125;
          offsetY = 0.105 * (0.5 + 0.5 * Math.cos(p * Math.PI));
        }

        applySpatialNodePressOffset(entry, offsetY);

        if (u >= 1) {
          applySpatialNodePressOffset(entry, 0);
          this.pressAnimations.delete(nodeId);
        } else {
          this.pressAnimations.set(nodeId, nextElapsed);
          needsAnotherFrame = true;
        }
      }
    }

    // 5. Sync infinite floor grid focus & camera matrices
    const camDistance = this.camera.position.distanceTo(this.controls.target);
    this.ground.syncTarget(this.controls.target.x, this.controls.target.z, camDistance);
    this.camera.updateMatrixWorld();

    // 6. Render WebGL scene & sync CSS3D React UI front faces (reuse params object to avoid GC)
    this.renderer.render(this.scene, this.camera);
    const css3dParams = this.css3dSyncParams;
    css3dParams.viewportWidth = this.viewportWidth;
    css3dParams.viewportHeight = this.viewportHeight;
    css3dParams.selectedNodeId = this.selectedNodeId;
    css3dParams.draggingNodeId = this.draggingNodeId;
    syncSpatialCss3dLayer(css3dParams);

    this.pendingNeedsAnotherFrame = needsAnotherFrame;

    if (this.isSoftwareGl) {
      this.afterSoftwareDraw(this.finishFrame);
    } else {
      this.finishFrame();
    }
  };

  private applyKeyboardNavigation(dt: number): void {
    this.camera.getWorldDirection(_forwardVec);
    _forwardVec.y = 0;

    if (_forwardVec.lengthSq() < 1e-6) {
      _forwardVec.set(0, 0, -1);
    } else {
      _forwardVec.normalize();
    }

    _rightVec.crossVectors(_forwardVec, _upAxis).normalize();

    const distScale = Math.max(
      0.55,
      Math.min(2.2, this.camera.position.distanceTo(this.controls.target) / 10),
    );

    const step = KEYBOARD_PAN_SPEED * distScale * dt;
    _moveVec.set(0, 0, 0);

    if (this.pressedKeys.has("KeyW") || this.pressedKeys.has("ArrowUp")) {
      _moveVec.addScaledVector(_forwardVec, step);
    }

    if (this.pressedKeys.has("KeyS") || this.pressedKeys.has("ArrowDown")) {
      _moveVec.addScaledVector(_forwardVec, -step);
    }

    if (this.pressedKeys.has("KeyD") || this.pressedKeys.has("ArrowRight")) {
      _moveVec.addScaledVector(_rightVec, step);
    }

    if (this.pressedKeys.has("KeyA") || this.pressedKeys.has("ArrowLeft")) {
      _moveVec.addScaledVector(_rightVec, -step);
    }

    if (_moveVec.lengthSq() > 0) {
      this.camera.position.add(_moveVec);
      this.controls.target.add(_moveVec);
    }

    let yawDelta = 0;

    if (this.pressedKeys.has("KeyQ")) yawDelta += KEYBOARD_ORBIT_SPEED * dt;

    if (this.pressedKeys.has("KeyE")) yawDelta -= KEYBOARD_ORBIT_SPEED * dt;

    if (yawDelta !== 0) {
      _offsetVec.subVectors(this.camera.position, this.controls.target);
      _offsetVec.applyAxisAngle(_upAxis, yawDelta);
      this.camera.position.copy(this.controls.target).add(_offsetVec);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.frameId) cancelAnimationFrame(this.frameId);

    if (this.softwareTimeoutId) window.clearTimeout(this.softwareTimeoutId);

    if (this.commitTimerId !== null) window.clearTimeout(this.commitTimerId);

    this.controls.removeEventListener("start", this.handleControlsStart);
    this.controls.removeEventListener("change", this.handleControlsChange);
    this.controls.removeEventListener("end", this.handleControlsEnd);
    this.controls.dispose();

    this.renderer.domElement.removeEventListener("webglcontextlost", this.handleContextLost);
    this.renderer.domElement.removeEventListener(
      "webglcontextrestored",
      this.handleContextRestored,
    );
    this.renderer.domElement.removeEventListener("pointerdown", this.handleCanvasPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.handleCanvasPointerUp);
    this.renderer.domElement.removeEventListener("pointermove", this.handleCanvasPointerMove);
    this.interactionEl.removeEventListener("wheel", this.handleOverlayWheel);

    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleWindowBlur);
    window.removeEventListener("resize", this.invalidateCanvasRect);
    window.removeEventListener("scroll", this.invalidateCanvasRect, true);

    this.cachedCanvasRect = null;
    this.unsubscribeDpr?.();
    this.resizeObserver?.disconnect();

    for (const entry of this.nodeMeshes.values()) {
      this.scene.remove(entry.group);
      entry.dispose();
    }

    this.nodeMeshes.clear();
    this.nodeTransforms.clear();
    this.raycastTargets.length = 0;
    this.raycastHits.length = 0;
    this.nodeElements.clear();
    this.nodeOrders.clear();
    this.pressAnimations.clear();

    this.ground.dispose();
    this.pool.dispose();
    this.envTexture?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.width = 0;
    this.renderer.domElement.height = 0;
    this.renderer.domElement.remove();
  }
}
