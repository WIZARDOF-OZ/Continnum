/**
 * Provider Totems — Grounded 3D inference monoliths aligned cleanly on a 5-point
 * architectural pentagon orbital ring (-90 deg apex, symmetric front arms).
 */
import * as THREE from 'three';

const ORBIT_RADIUS = 3.65;
const FLOOR_Y = -0.75;

// Symmetrical pentagon angles leaving front +Z centerline open to MemoryCore
const BASE_ANGLE = -Math.PI * 0.5;
const STEP_ANGLE = (Math.PI * 2) / 5;

const PROVIDERS_META = [
  {
    id: 'gemini-primary',
    label: 'Gemini 4 Hydrogen',
    color: 0x4285F4,
    cssColor: '#60A5FA',
    angle: BASE_ANGLE + STEP_ANGLE * 2, // front-right
    shape: 'octa',
  },
  {
    id: 'gemini-lite',
    label: 'Gemini 3.1 Lite',
    color: 0x38BDF8,
    cssColor: '#38BDF8',
    angle: BASE_ANGLE + STEP_ANGLE * 3, // front-left
    shape: 'dodeca',
  },
  {
    id: 'local-llm',
    label: 'Local LLM',
    color: 0x10B981,
    cssColor: '#34D399',
    angle: BASE_ANGLE + STEP_ANGLE * 4, // back-left
    shape: 'icosa',
  },
  {
    id: 'openai',
    label: 'OpenAI GPT-4o',
    color: 0x10A37F,
    cssColor: '#2DD4BF',
    angle: BASE_ANGLE, // apex back center
    shape: 'tetra',
  },
  {
    id: 'claude',
    label: 'Claude Sonnet',
    color: 0xD97757,
    cssColor: '#FB923C',
    angle: BASE_ANGLE + STEP_ANGLE * 1, // back-right
    shape: 'octa',
  },
];

function createSharpLabelTexture(title, statusText, accentHex, statusColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(11, 14, 20, 0.88)';
  ctx.beginPath();
  ctx.roundRect(14, 16, 484, 96, 6);
  ctx.fill();

  ctx.strokeStyle = 'rgba(226, 232, 240, 0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = accentHex;
  ctx.fillRect(14, 16, 6, 96);

  ctx.fillStyle = '#F1F5F9';
  ctx.font = '600 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 42, 50);

  ctx.fillStyle = statusColor;
  ctx.beginPath();
  ctx.arc(47, 86, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 21px "IBM Plex Mono", monospace';
  ctx.fillText(statusText, 64, 86);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeShapeGeo(shape) {
  switch (shape) {
    case 'octa':
      return new THREE.OctahedronGeometry(0.31, 0);
    case 'dodeca':
      return new THREE.DodecahedronGeometry(0.27, 0);
    case 'icosa':
      return new THREE.IcosahedronGeometry(0.28, 0);
    case 'tetra':
      return new THREE.TetrahedronGeometry(0.32, 0);
    default:
      return new THREE.OctahedronGeometry(0.28, 1);
  }
}

export class ProviderTotems {
  constructor() {
    this.group = new THREE.Group();
    this._totems = new Map();
    this._interactiveMeshes = [];
    this._buildTotems();
  }

  _buildTotems() {
    for (const meta of PROVIDERS_META) {
      const totemGroup = new THREE.Group();
      const x = Math.cos(meta.angle) * ORBIT_RADIUS;
      const z = Math.sin(meta.angle) * ORBIT_RADIUS;
      totemGroup.position.set(x, 0, z);

      const geo = makeShapeGeo(meta.shape);
      const mat = new THREE.MeshStandardMaterial({
        color: meta.color,
        emissive: meta.color,
        emissiveIntensity: 0.45,
        metalness: 0.4,
        roughness: 0.25,
        flatShading: true,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData = {
        kind: 'provider',
        id: meta.id,
        title: meta.label,
        category: 'provider',
        accent: meta.cssColor,
        statusLabel: 'READY',
      };
      totemGroup.add(mesh);
      this._interactiveMeshes.push(mesh);

      const ringGeo = new THREE.TorusGeometry(0.44, 0.012, 8, 48);
      const ringMat = new THREE.MeshBasicMaterial({
        color: meta.color,
        transparent: true,
        opacity: 0.55,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI * 0.5;
      totemGroup.add(ring);

      // Pedestal stem anchored to polar datum floor (y = -0.75)
      const stemGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -0.34, 0),
        new THREE.Vector3(0, FLOOR_Y, 0),
      ]);
      const stemMat = new THREE.LineBasicMaterial({
        color: meta.color,
        transparent: true,
        opacity: 0.34,
      });
      totemGroup.add(new THREE.Line(stemGeo, stemMat));

      const padGeo = new THREE.RingGeometry(0.18, 0.24, 24);
      const padMat = new THREE.MeshBasicMaterial({
        color: meta.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.4,
      });
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.rotation.x = -Math.PI * 0.5;
      pad.position.y = FLOOR_Y + 0.005;
      totemGroup.add(pad);

      // Radial floor tether back toward Core radius
      const rx = -Math.cos(meta.angle);
      const rz = -Math.sin(meta.angle);
      const radialGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(rx * 0.24, FLOOR_Y + 0.004, rz * 0.24),
        new THREE.Vector3(rx * (ORBIT_RADIUS - 1.15), FLOOR_Y + 0.004, rz * (ORBIT_RADIUS - 1.15)),
      ]);
      const radialMat = new THREE.LineBasicMaterial({
        color: meta.color,
        transparent: true,
        opacity: 0.2,
      });
      totemGroup.add(new THREE.Line(radialGeo, radialMat));

      const labelTex = createSharpLabelTexture(meta.label, 'READY', meta.cssColor, '#10B981');
      const spriteMat = new THREE.SpriteMaterial({
        map: labelTex,
        transparent: true,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(0, 0.64, 0);
      sprite.scale.set(1.24, 0.31, 1);
      totemGroup.add(sprite);

      this.group.add(totemGroup);
      this._totems.set(meta.id, {
        meta,
        group: totemGroup,
        mesh,
        mat,
        ring,
        ringMat,
        spriteMat,
        flash: 0,
        limitFlashing: false,
        status: 'ready',
      });
    }
  }

  updateProviders(providerConfig) {
    if (!providerConfig?.providers) return;
    for (const [id, entry] of this._totems.entries()) {
      const cfg = providerConfig.providers[id];
      if (!cfg) continue;

      const prevTransparent = entry.mat.transparent;
      let nextStatus = 'ready';
      let statusLabel = 'READY';
      let dotColor = '#10B981';

      if (!cfg.enabled) {
        nextStatus = 'disabled';
        statusLabel = 'DISABLED';
        dotColor = '#64748B';
        entry.mat.opacity = 0.35;
        entry.mat.transparent = true;
        entry.mat.emissiveIntensity = 0.08;
        entry.ringMat.opacity = 0.15;
      } else if (cfg.simulateLimit || cfg.status === 'rate_limited') {
        nextStatus = 'rate_limited';
        statusLabel = cfg.simulateLimit ? 'SIM 429' : '429 LIMIT';
        dotColor = '#F43F5E';
        entry.mat.opacity = 1;
        entry.mat.transparent = false;
        entry.mat.emissiveIntensity = 0.72;
        entry.ringMat.color.setHex(0xF43F5E);
        entry.ringMat.opacity = 0.78;
      } else if (cfg.status === 'unavailable' || cfg.status === 'missing') {
        nextStatus = 'unavailable';
        statusLabel = 'STANDBY';
        dotColor = '#94A3B8';
        entry.mat.opacity = 0.65;
        entry.mat.transparent = true;
        entry.mat.emissiveIntensity = 0.2;
        entry.ringMat.color.setHex(entry.meta.color);
        entry.ringMat.opacity = 0.32;
      } else {
        entry.mat.opacity = 1;
        entry.mat.transparent = false;
        entry.mat.emissiveIntensity = 0.45;
        entry.ringMat.color.setHex(entry.meta.color);
        entry.ringMat.opacity = 0.55;
      }

      if (entry.mat.transparent !== prevTransparent) {
        entry.mat.needsUpdate = true;
      }

      if (entry.status !== nextStatus || entry.mesh.userData.statusLabel !== statusLabel) {
        entry.status = nextStatus;
        entry.mesh.userData.statusLabel = statusLabel;
        if (entry.spriteMat.map) entry.spriteMat.map.dispose();
        entry.spriteMat.map = createSharpLabelTexture(
          entry.meta.label,
          statusLabel,
          entry.meta.cssColor,
          dotColor
        );
        entry.spriteMat.needsUpdate = true;
      }
    }
  }

  getTotemPosition(id) {
    const entry = this._totems.get(id);
    if (!entry) return new THREE.Vector3(0, 0, 0);
    return entry.group.position.clone();
  }

  getInteractiveObjects() {
    return this._interactiveMeshes;
  }

  flashSuccess(id) {
    const entry = this._totems.get(id);
    if (entry) entry.flash = 1.0;
  }

  flashLimit(id) {
    const entry = this._totems.get(id);
    if (entry) {
      entry.flash = 1.0;
      entry.limitFlashing = true;
      entry.ringMat.color.setHex(0xF43F5E);
    }
  }

  update(dt, elapsed) {
    let i = 0;
    for (const entry of this._totems.values()) {
      entry.mesh.rotation.y += dt * (0.32 + i * 0.04);
      entry.mesh.position.y = Math.sin(elapsed * 1.2 + i * 1.3) * 0.055;
      entry.ring.position.y = entry.mesh.position.y;
      if (entry.flash > 0.001) {
        entry.flash = Math.max(0, entry.flash - dt * 1.7);
        entry.mesh.scale.setScalar(1 + entry.flash * 0.3);
      } else {
        entry.mesh.scale.setScalar(1);
      }
      if (entry.flash === 0 && entry.limitFlashing) {
        entry.limitFlashing = false;
        if (entry.status !== 'rate_limited') {
          entry.ringMat.color.setHex(entry.meta.color);
        }
      }
      i += 1;
    }
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (obj.material.map) obj.material.map.dispose();
        obj.material.dispose();
      }
    });
  }
}
