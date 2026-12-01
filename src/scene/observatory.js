/**
 * Continuum 3D Observatory — Full-bleed WebGL CAD Constellation Stage.
 * Features polar coordinate floor rings, ambient spatial starfield, dynamic camera
 * view offset centering left of the docked workbench rail, and hover/click picking.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MemoryCore } from './memoryCore.js';
import { ProviderTotems } from './providerTotems.js';
import { OrbitalNodes } from './orbitalNodes.js';
import { FailoverArcs } from './failoverArcs.js';

const DEFAULT_CAM_POS = new THREE.Vector3(-1.45, 3.45, 8.45);
const PORTRAIT_CAM_POS = new THREE.Vector3(0, 3.6, 10.6);
const TABLET_PORTRAIT_CAM_POS = new THREE.Vector3(0, 3.5, 9.6);
const DEFAULT_TARGET = new THREE.Vector3(0, 0.05, 0);
const FLOOR_Y = -0.75;

export class Observatory {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ onNodeClick?: (id: string) => void, onNodeHover?: (info: object | null) => void }} [opts]
   */
  constructor(canvas, opts = {}) {
    this._canvas = canvas;
    this._onNodeClick = opts.onNodeClick || null;
    this._onNodeHover = opts.onNodeHover || null;
    this._disposed = false;
    this._dockOpen = true;
    this._dockExpanded = false;
    this._currentOffsetX = 0;
    this._targetOffsetX = 0;
    this._currentOffsetY = 0;
    this._targetOffsetY = 0;

    // Renderer
    const { w: width, h: height } = this._getViewportSize();
    this._renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, width < 900 ? 1.5 : 2));
    this._renderer.setClearColor(0x0B0E14, 1);
    this._renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._renderer.toneMappingExposure = 1.1;

    // Scene & Atmosphere
    this._scene = new THREE.Scene();
    this._scene.background = new THREE.Color(0x0B0E14);
    this._scene.fog = new THREE.FogExp2(0x0B0E14, 0.022);

    // Camera
    this._camera = new THREE.PerspectiveCamera(
      this._computeResponsiveFov(width, width / height),
      width / height,
      0.1,
      100
    );
    this._camera.position.copy(this._getDefaultCameraPos(width, height));

    // Controls
    this._controls = new OrbitControls(this._camera, canvas);
    this._controls.enableDamping = true;
    this._controls.dampingFactor = 0.06;
    this._controls.minDistance = 4.2;
    this._controls.maxDistance = 16;
    this._controls.maxPolarAngle = Math.PI * 0.485;
    this._controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    this._controls.target.copy(DEFAULT_TARGET);
    this._controls.update();

    // Lighting
    const ambient = new THREE.AmbientLight(0x94A3B8, 0.85);
    const keyLight = new THREE.DirectionalLight(0xF8FAFC, 1.35);
    keyLight.position.set(5, 8, 6);
    const rimLight = new THREE.DirectionalLight(0x38BDF8, 0.45);
    rimLight.position.set(-6, 4, -5);
    this._scene.add(ambient, keyLight, rimLight);

    // Architectural CAD Coordinate Floor & Starfield
    this._stageGroup = this._buildStageFloor();
    this._scene.add(this._stageGroup);

    // Subsystems
    this.core = new MemoryCore();
    this.totems = new ProviderTotems();
    this.nodes = new OrbitalNodes();
    this.arcs = new FailoverArcs();
    this._scene.add(this.core.group, this.totems.group, this.nodes.group, this.arcs.group);

    // Raycaster & pointer state
    this._raycaster = new THREE.Raycaster();
    this._pointerNDC = new THREE.Vector2();
    this._downPos = { x: 0, y: 0, pointerId: 'default' };
    this._activePointers = new Set();
    this._multiTouchGesture = false;
    this._lastHoverId = null;

    this._clock = new THREE.Clock();
    this._rafId = 0;

    this._bindEvents();
    this._handleResize();
    this._currentOffsetX = this._targetOffsetX;
    this._currentOffsetY = this._targetOffsetY;
    this._applyCameraOffset();
    this._animate();
  }

  _buildStageFloor() {
    const stage = new THREE.Group();

    // Concentric polar datum rings
    const radii = [
      { r: 1.15, opacity: 0.25, color: 0xE59824 },
      { r: 2.05, opacity: 0.14, color: 0x94A3B8 },
      { r: 2.85, opacity: 0.11, color: 0x94A3B8 },
      { r: 3.65, opacity: 0.22, color: 0x94A3B8 },
      { r: 4.85, opacity: 0.08, color: 0x94A3B8 },
    ];

    for (const cfg of radii) {
      const segs = 96;
      const pts = [];
      for (let i = 0; i < segs; i += 1) {
        const theta = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(theta) * cfg.r, FLOOR_Y, Math.sin(theta) * cfg.r));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: cfg.color,
        transparent: true,
        opacity: cfg.opacity,
      });
      stage.add(new THREE.LineLoop(geo, mat));
    }

    // 8 Radial azimuth calibration lines
    const spokePositions = [];
    for (let i = 0; i < 8; i += 1) {
      const theta = (i / 8) * Math.PI * 2;
      spokePositions.push(
        Math.cos(theta) * 0.95, FLOOR_Y, Math.sin(theta) * 0.95,
        Math.cos(theta) * 5.05, FLOOR_Y, Math.sin(theta) * 5.05
      );
    }
    const spokeGeo = new THREE.BufferGeometry();
    spokeGeo.setAttribute('position', new THREE.Float32BufferAttribute(spokePositions, 3));
    const spokeMat = new THREE.LineBasicMaterial({
      color: 0x94A3B8,
      transparent: true,
      opacity: 0.085,
    });
    stage.add(new THREE.LineSegments(spokeGeo, spokeMat));

    // Distant cosmic starfield dust cleanly outside orbit camera sphere (r >= 17)
    const starCount = 220;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i += 1) {
      const r = 17 + Math.random() * 18;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi) * 0.65 + 1.5;
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0x94A3B8,
      size: 0.055,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    stage.add(new THREE.Points(starGeo, starMat));

    return stage;
  }

  _getViewportSize() {
    return {
      w: Math.max(1, window.innerWidth || 1280),
      h: Math.max(1, window.innerHeight || 720),
    };
  }

  _computeResponsiveFov(w, aspect) {
    if (w < 900 && aspect < 0.85) {
      if (aspect < 0.65) {
        const t = Math.min(1, (0.65 - aspect) / 0.22);
        return Math.round(54 + t * 12);
      }
      const t = Math.min(1, (0.85 - aspect) / 0.2);
      return Math.round(48 + t * 6);
    }
    return 44;
  }

  _getDefaultCameraPos(w, h) {
    if (w < 700 && w < h) return PORTRAIT_CAM_POS;
    if (w < 900 && w < h) return TABLET_PORTRAIT_CAM_POS;
    return DEFAULT_CAM_POS;
  }

  _clearHover() {
    if (this._lastHoverId !== null) {
      this.nodes.setHovered(null);
      this._lastHoverId = null;
    }
    if (this._onNodeHover) this._onNodeHover(null);
  }

  _bindEvents() {
    this._onResize = () => this._handleResize();
    this._onVisibilityChange = () => {
      if (this._disposed) return;
      if (document.hidden) {
        if (this._rafId) {
          cancelAnimationFrame(this._rafId);
          this._rafId = 0;
        }
      } else {
        // Flush elapsed time accumulated while hidden so resume has no large dt spike
        this._clock.getDelta();
        if (!this._rafId) {
          this._animate();
        }
      }
    };
    this._onPointerDown = (e) => {
      const pointerId = e.pointerId ?? 'default';
      if (e.pointerType === 'touch') {
        if (this._activePointers.size === 0 && e.isPrimary !== false) {
          this._downPos = { x: e.clientX, y: e.clientY, pointerId };
        }
        this._activePointers.add(pointerId);
        if (this._activePointers.size > 1) {
          this._multiTouchGesture = true;
        }
        this._clearHover();
      } else if (e.isPrimary !== false) {
        this._downPos = { x: e.clientX, y: e.clientY, pointerId };
      }
    };
    this._onPointerUp = (e) => {
      const pointerId = e.pointerId ?? 'default';
      let wasMultiTouch = false;
      if (e.pointerType === 'touch') {
        wasMultiTouch = this._multiTouchGesture || this._activePointers.size > 1;
        this._activePointers.delete(pointerId);
        if (this._activePointers.size === 0) {
          this._multiTouchGesture = false;
        }
      }
      if (wasMultiTouch || e.isPrimary === false) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const dx = e.clientX - this._downPos.x;
      const dy = e.clientY - this._downPos.y;
      const tapSlop = e.pointerType === 'touch' ? 10 : 5;
      if (Math.hypot(dx, dy) > tapSlop) return; // drag orbit, not tap/click

      if (e.pointerType === 'touch') {
        this._clearHover();
      }
      const hit = this._pickAtPointer(e.clientX, e.clientY, this.nodes.getMeshes());
      if (hit && this._onNodeClick) {
        this._onNodeClick(hit.object.userData.id);
      }
    };
    this._onPointerMove = (e) => {
      if (e.pointerType === 'touch') {
        this._clearHover();
        return;
      }
      const pickables = [
        ...this.nodes.getMeshes(),
        ...this.totems.getInteractiveObjects(),
      ];
      const hit = this._pickAtPointer(e.clientX, e.clientY, pickables);
      if (hit) {
        const data = hit.object.userData;
        this._canvas.style.cursor = data.kind === 'memory' ? 'pointer' : 'help';
        if (data.kind === 'memory') {
          this.nodes.setHovered(data.id);
          this._lastHoverId = data.id;
        } else {
          this.nodes.setHovered(null);
          this._lastHoverId = null;
        }
        if (this._onNodeHover) {
          this._onNodeHover({
            ...data,
            clientX: e.clientX,
            clientY: e.clientY,
          });
        }
      } else {
        this._canvas.style.cursor = 'grab';
        this._clearHover();
      }
    };
    this._onPointerLeave = () => {
      this._clearHover();
    };
    this._onPointerCancel = (e) => {
      const pointerId = e.pointerId ?? 'default';
      this._activePointers.delete(pointerId);
      if (this._activePointers.size === 0) {
        this._multiTouchGesture = false;
      }
      this._clearHover();
    };

    window.addEventListener('resize', this._onResize);
    window.visualViewport?.addEventListener('resize', this._onResize);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    this._canvas.addEventListener('pointerdown', this._onPointerDown);
    this._canvas.addEventListener('pointerup', this._onPointerUp);
    this._canvas.addEventListener('pointermove', this._onPointerMove);
    this._canvas.addEventListener('pointerleave', this._onPointerLeave);
    this._canvas.addEventListener('pointercancel', this._onPointerCancel);
  }

  _pickAtPointer(clientX, clientY, targets) {
    if (!targets.length) return null;
    const rect = this._canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this._pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this._raycaster.setFromCamera(this._pointerNDC, this._camera);
    const hits = this._raycaster.intersectObjects(targets, false);
    return hits.length > 0 ? hits[0] : null;
  }

  _updateOffsetTarget() {
    if (!this._dockOpen) {
      this._targetOffsetX = 0;
      this._targetOffsetY = 0;
      return;
    }

    const { w, h } = this._getViewportSize();
    if (w >= 900) {
      // Shift view frustum right so (0,0,0) centers cleanly in the left open stage
      const railW = Math.min(536, Math.max(432, w * 0.35));
      this._targetOffsetX = railW * 0.48;
      this._targetOffsetY = 0;
    } else if (h <= 540) {
      // Short mobile landscape: CSS docks .dock back onto right side
      const railW = Math.min(392, Math.max(304, w * 0.5));
      this._targetOffsetX = railW * 0.46;
      this._targetOffsetY = 0;
    } else {
      // Portrait mobile/tablet: bottom sheet covers lower region
      this._targetOffsetX = 0;
      this._targetOffsetY = this._dockExpanded
        ? Math.round(h * 0.36)
        : Math.round(Math.min(h * 0.52, Math.max(240, h - 152)) * 0.44);
    }
  }

  _applyCameraOffset() {
    const { w, h } = this._getViewportSize();
    if (Math.hypot(this._currentOffsetX, this._currentOffsetY) > 0.5) {
      this._camera.setViewOffset(w, h, this._currentOffsetX, this._currentOffsetY, w, h);
    } else {
      this._camera.clearViewOffset();
    }
    this._camera.updateProjectionMatrix();
  }

  _handleResize() {
    const { w, h } = this._getViewportSize();
    const aspect = w / h;
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w < 900 ? 1.5 : 2));
    this._renderer.setSize(w, h, false);
    this._camera.aspect = aspect;
    this._camera.fov = this._computeResponsiveFov(w, aspect);
    this._updateOffsetTarget();
    this._applyCameraOffset();
  }

  setDockOpen(open) {
    this._dockOpen = Boolean(open);
    this._updateOffsetTarget();
  }

  setDockExpanded(expanded) {
    this._dockExpanded = Boolean(expanded);
    this._updateOffsetTarget();
  }

  resetView() {
    const { w, h } = this._getViewportSize();
    this._camera.position.copy(this._getDefaultCameraPos(w, h));
    this._controls.target.copy(DEFAULT_TARGET);
    this._controls.update();
  }

  syncMemory(memoryNodes) {
    this.nodes.sync(memoryNodes);
    this.core.setActivityLevel(memoryNodes.filter((n) => n.active !== false && !n.archived).length);
  }

  syncProviders(providerConfig) {
    this.totems.updateProviders(providerConfig);
  }

  selectNode(id) {
    this.nodes.setSelected(id);
  }

  filterCategory(category) {
    this.nodes.setFilterCategory(category);
  }

  pulseSynthesis() {
    this.core.pulse();
  }

  triggerFailoverTrail(trail = []) {
    if (!Array.isArray(trail) || trail.length === 0) return;
    const attempted = trail.filter((step) => step.status !== 'skipped');
    for (let i = 0; i < attempted.length; i += 1) {
      const step = attempted[i];
      const isFailure =
        step.status === 'failed' ||
        step.status === 'rate_limited' ||
        step.status === 'error';
      if (isFailure) {
        this.totems.flashLimit(step.provider);
        const next = attempted[i + 1];
        if (next) {
          const fromPos = this.totems.getTotemPosition(step.provider);
          const toPos = this.totems.getTotemPosition(next.provider);
          const arcColor = next.status === 'success' ? 0x10B981 : 0xE59824;
          this.arcs.triggerArc(fromPos, toPos, arcColor);
        }
      } else if (step.status === 'success') {
        this.totems.flashSuccess(step.provider);
      }
    }
  }

  _animate() {
    if (this._disposed || document.hidden) {
      this._rafId = 0;
      return;
    }
    this._rafId = requestAnimationFrame(() => this._animate());

    const dt = Math.min(this._clock.getDelta(), 0.1);
    const elapsed = this._clock.elapsedTime;

    // Smoothly transition frustum offset when dock opens/closes or bottom sheet expands
    const dx = this._targetOffsetX - this._currentOffsetX;
    const dy = this._targetOffsetY - this._currentOffsetY;
    const ease = Math.min(1, dt * 8);
    let offsetChanged = false;

    if (Math.abs(dx) > 0.5) {
      this._currentOffsetX += dx * ease;
      offsetChanged = true;
    } else if (this._currentOffsetX !== this._targetOffsetX) {
      this._currentOffsetX = this._targetOffsetX;
      offsetChanged = true;
    }

    if (Math.abs(dy) > 0.5) {
      this._currentOffsetY += dy * ease;
      offsetChanged = true;
    } else if (this._currentOffsetY !== this._targetOffsetY) {
      this._currentOffsetY = this._targetOffsetY;
      offsetChanged = true;
    }

    if (offsetChanged) {
      this._applyCameraOffset();
    }

    this._controls.update();
    this.core.update(dt, elapsed);
    this.totems.update(dt, elapsed);
    this.nodes.update(dt, elapsed);
    this.arcs.update(dt);

    this._renderer.render(this._scene, this._camera);
  }

  dispose() {
    this._disposed = true;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
    window.removeEventListener('resize', this._onResize);
    window.visualViewport?.removeEventListener('resize', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    this._canvas.removeEventListener('pointerdown', this._onPointerDown);
    this._canvas.removeEventListener('pointerup', this._onPointerUp);
    this._canvas.removeEventListener('pointermove', this._onPointerMove);
    this._canvas.removeEventListener('pointerleave', this._onPointerLeave);
    this._canvas.removeEventListener('pointercancel', this._onPointerCancel);
    this._controls.dispose();
    this.core.dispose();
    this.totems.dispose();
    this.nodes.dispose();
    this.arcs.dispose();
    this._stageGroup.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
    this._renderer.dispose();
  }
}
