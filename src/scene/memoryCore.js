/**
 * Memory Core — Dual-gyroscope faceted centerpiece at Observatory origin (0, 0, 0).
 * Anchors all orbital filaments and pulses on context synthesis.
 */
import * as THREE from 'three';

export class MemoryCore {
  constructor() {
    this.group = new THREE.Group();
    this._pulseEnergy = 0;
    this._activityScale = 1;

    // Inner faceted amber nucleus
    const coreGeo = new THREE.OctahedronGeometry(0.46, 0);
    this._coreMat = new THREE.MeshStandardMaterial({
      color: 0xE59824,
      emissive: 0xE59824,
      emissiveIntensity: 0.65,
      metalness: 0.35,
      roughness: 0.25,
      flatShading: true,
    });
    this._innerCore = new THREE.Mesh(coreGeo, this._coreMat);
    this.group.add(this._innerCore);

    // Outer architectural geodesic wireframe cage
    const cageGeo = new THREE.IcosahedronGeometry(0.84, 1);
    const wireGeo = new THREE.WireframeGeometry(cageGeo);
    cageGeo.dispose();
    this._cageMat = new THREE.LineBasicMaterial({
      color: 0xE59824,
      transparent: true,
      opacity: 0.34,
    });
    this._outerCage = new THREE.LineSegments(wireGeo, this._cageMat);
    this.group.add(this._outerCage);

    // Equatorial telemetry gimbal ring
    const gimbalGeo = new THREE.TorusGeometry(1.12, 0.008, 8, 96);
    this._gimbalMat = new THREE.MeshBasicMaterial({
      color: 0xF1F5F9,
      transparent: true,
      opacity: 0.24,
    });
    this._gimbal = new THREE.Mesh(gimbalGeo, this._gimbalMat);
    this._gimbal.rotation.x = Math.PI * 0.42;
    this.group.add(this._gimbal);

    // Vertical anchor axis pin connecting core down to floor origin (y = -0.75)
    const axisPts = [new THREE.Vector3(0, -0.75, 0), new THREE.Vector3(0, 1.05, 0)];
    const axisGeo = new THREE.BufferGeometry().setFromPoints(axisPts);
    this._axisMat = new THREE.LineBasicMaterial({
      color: 0xE59824,
      transparent: true,
      opacity: 0.2,
    });
    this._axisLine = new THREE.Line(axisGeo, this._axisMat);
    this.group.add(this._axisLine);

    // Warm local beacon light
    this._light = new THREE.PointLight(0xE59824, 1.8, 9, 1.6);
    this.group.add(this._light);
  }

  pulse() {
    this._pulseEnergy = 1.0;
  }

  setActivityLevel(nodeCount = 0) {
    this._activityScale = 1 + Math.min(nodeCount, 24) * 0.006;
  }

  update(dt, elapsed) {
    // Smooth angular velocity
    const speedBoost = 1 + this._pulseEnergy * 2.2;
    this._innerCore.rotation.y += dt * 0.42 * speedBoost;
    this._innerCore.rotation.x = Math.sin(elapsed * 0.5) * 0.14;

    this._outerCage.rotation.y -= dt * 0.18 * speedBoost;
    this._outerCage.rotation.z += dt * 0.08;

    this._gimbal.rotation.z += dt * 0.25;

    // Gentle hover breathe + pulse decay
    this.group.position.y = Math.sin(elapsed * 1.1) * 0.04;
    if (this._pulseEnergy > 0.001) {
      this._pulseEnergy = Math.max(0, this._pulseEnergy - dt * 1.35);
    }

    const scale = this._activityScale + this._pulseEnergy * 0.12;
    this._outerCage.scale.setScalar(scale);
    this._coreMat.emissiveIntensity = 0.65 + this._pulseEnergy * 1.4;
    this._cageMat.opacity = 0.34 + this._pulseEnergy * 0.45;
    this._light.intensity = 1.8 + this._pulseEnergy * 2.6;
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
  }
}
