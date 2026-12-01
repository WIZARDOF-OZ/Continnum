/**
 * Orbital Nodes — Memory nodes suspended around the Memory Core with live
 * filament connections, pin rings, category filtering, hover & selection feedback.
 */
import * as THREE from 'three';

const CATEGORY_HEX = {
  failed_approach: 0xF43F5E,
  decision: 0x10B981,
  fact: 0x38BDF8,
  open_task: 0xA78BFA,
};

const CATEGORY_CSS = {
  failed_approach: '#F43F5E',
  decision: '#10B981',
  fact: '#38BDF8',
  open_task: '#A78BFA',
};

const CATEGORY_LABEL = {
  failed_approach: 'AVOID',
  decision: 'LOCKED',
  fact: 'FACT',
  open_task: 'OPEN',
};

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export class OrbitalNodes {
  constructor() {
    this.group = new THREE.Group();
    this._nodeItems = [];
    this._selectedId = null;
    this._hoveredId = null;
    this._filterCategory = 'all';

    // Shared geometries to minimize GPU memory
    this._sphereGeo = new THREE.SphereGeometry(0.145, 22, 16);
    this._pinRingGeo = new THREE.TorusGeometry(0.22, 0.011, 8, 32);

    // Selection/hover caliper ring shared & snapped dynamically
    const caliperGeo = new THREE.TorusGeometry(0.28, 0.016, 8, 40);
    this._caliperMat = new THREE.MeshBasicMaterial({
      color: 0xE59824,
      transparent: true,
      opacity: 0.9,
    });
    this._caliperRing = new THREE.Mesh(caliperGeo, this._caliperMat);
    this._caliperRing.visible = false;
    this.group.add(this._caliperRing);
  }

  sync(memoryNodes = []) {
    // Clear existing nodes
    for (const item of this._nodeItems) {
      this.group.remove(item.mesh);
      this.group.remove(item.filament);
      if (item.pinRing) this.group.remove(item.pinRing);
      item.mat.dispose();
      item.filamentGeo.dispose();
      item.filamentMat.dispose();
      if (item.pinMat) item.pinMat.dispose();
    }
    this._nodeItems = [];

    const active = memoryNodes.filter((n) => n.active !== false && !n.archived);
    active.forEach((node, idx) => {
      const cat = CATEGORY_HEX[node.category] ? node.category : 'fact';
      const hex = CATEGORY_HEX[cat];

      const radius = 1.65 + (idx % 3) * 0.36;
      const angle = idx * GOLDEN_ANGLE + 0.4;
      const elevation = 0.15 + ((idx % 4) - 1.2) * 0.28;

      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.45,
        metalness: 0.2,
        roughness: 0.3,
      });

      const mesh = new THREE.Mesh(this._sphereGeo, mat);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      mesh.position.set(x, elevation, z);
      mesh.userData = {
        kind: 'memory',
        id: node.id,
        title: node.title,
        category: cat,
        categoryLabel: CATEGORY_LABEL[cat],
        accent: CATEGORY_CSS[cat],
        statusLabel: `${CATEGORY_LABEL[cat]}${node.pinned ? ' · PINNED' : ''}`,
      };
      this.group.add(mesh);

      // Filament connecting node back to core origin
      const pts = new Float32Array([0, 0, 0, x, elevation, z]);
      const filamentGeo = new THREE.BufferGeometry();
      filamentGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const filamentMat = new THREE.LineBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.22,
      });
      const filament = new THREE.Line(filamentGeo, filamentMat);
      this.group.add(filament);

      let pinRing = null;
      let pinMat = null;
      if (node.pinned) {
        pinMat = new THREE.MeshBasicMaterial({
          color: 0xE59824,
          transparent: true,
          opacity: 0.72,
        });
        pinRing = new THREE.Mesh(this._pinRingGeo, pinMat);
        pinRing.position.copy(mesh.position);
        pinRing.rotation.x = Math.PI * 0.38;
        this.group.add(pinRing);
      }

      this._nodeItems.push({
        id: node.id,
        category: cat,
        pinned: Boolean(node.pinned),
        mesh,
        mat,
        filament,
        filamentGeo,
        filamentMat,
        pinRing,
        pinMat,
        baseRadius: radius,
        baseAngle: angle,
        baseY: elevation,
        speed: 0.08 + (idx % 5) * 0.02,
      });
    });

    this._applyVisibilityFilter();
  }

  setSelected(id) {
    this._selectedId = id;
  }

  setHovered(id) {
    this._hoveredId = id;
  }

  setFilterCategory(category = 'all') {
    this._filterCategory = category || 'all';
    this._applyVisibilityFilter();
  }

  _applyVisibilityFilter() {
    for (const item of this._nodeItems) {
      const visible = this._filterCategory === 'all' || item.category === this._filterCategory;
      item.mesh.visible = visible;
      item.filament.visible = visible;
      if (item.pinRing) item.pinRing.visible = visible;
    }
  }

  getMeshes() {
    return this._nodeItems.filter((item) => item.mesh.visible).map((item) => item.mesh);
  }

  update(dt, elapsed) {
    let focusMesh = null;

    for (const item of this._nodeItems) {
      if (!item.mesh.visible) continue;

      const angle = item.baseAngle + elapsed * item.speed * 0.45;
      const x = Math.cos(angle) * item.baseRadius;
      const z = Math.sin(angle) * item.baseRadius;
      const y = item.baseY + Math.sin(elapsed * 1.1 + item.baseAngle) * 0.07;

      item.mesh.position.set(x, y, z);

      // Update filament endpoint in-place (zero allocation)
      const posAttr = item.filamentGeo.getAttribute('position');
      posAttr.setXYZ(1, x, y, z);
      posAttr.needsUpdate = true;

      if (item.pinRing) {
        item.pinRing.position.set(x, y, z);
        item.pinRing.rotation.z += dt * 0.7;
      }

      const isSelected = item.id === this._selectedId;
      const isHovered = item.id === this._hoveredId;

      if (isSelected) focusMesh = item.mesh;
      else if (isHovered && !focusMesh) focusMesh = item.mesh;

      const targetScale = isSelected ? 1.5 : isHovered ? 1.28 : 1.0;
      const curScale = item.mesh.scale.x;
      const nextScale = curScale + (targetScale - curScale) * Math.min(1, dt * 10);
      item.mesh.scale.setScalar(nextScale);

      item.mat.emissiveIntensity = isSelected ? 1.3 : isHovered ? 0.95 : 0.45;
      item.filamentMat.opacity = isSelected ? 0.85 : isHovered ? 0.6 : 0.22;
    }

    if (focusMesh) {
      this._caliperRing.visible = true;
      this._caliperRing.position.copy(focusMesh.position);
      this._caliperRing.rotation.x += dt * 1.4;
      this._caliperRing.rotation.y += dt * 1.9;
    } else {
      this._caliperRing.visible = false;
    }
  }

  dispose() {
    this._sphereGeo.dispose();
    this._pinRingGeo.dispose();
    this._caliperRing.geometry.dispose();
    this._caliperMat.dispose();
    for (const item of this._nodeItems) {
      item.mat.dispose();
      item.filamentGeo.dispose();
      item.filamentMat.dispose();
      if (item.pinMat) item.pinMat.dispose();
    }
    this._nodeItems = [];
  }
}
