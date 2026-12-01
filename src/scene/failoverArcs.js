/**
 * Failover Arcs — Animated quadratic Bezier arcs and moving photon pulse
 * visualizing live multi-provider failover transitions across totems.
 */
import * as THREE from 'three';

const _arcVec = new THREE.Vector3();

export class FailoverArcs {
  constructor() {
    this.group = new THREE.Group();
    this._arcs = [];
  }

  triggerArc(fromPos, toPos, colorHex = 0xE59824) {
    if (!fromPos || !toPos) return;
    const mid = fromPos.clone().add(toPos).multiplyScalar(0.5);
    mid.y += 1.65;

    const curve = new THREE.QuadraticBezierCurve3(fromPos.clone(), mid, toPos.clone());
    const points = curve.getPoints(44);
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    const mat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
    });
    const line = new THREE.Line(geo, mat);
    this.group.add(line);

    const pulseGeo = new THREE.SphereGeometry(0.085, 12, 12);
    const pulseMat = new THREE.MeshBasicMaterial({
      color: 0xF1F5F9,
      transparent: true,
      opacity: 1,
    });
    const pulseMesh = new THREE.Mesh(pulseGeo, pulseMat);
    pulseMesh.position.copy(fromPos);
    this.group.add(pulseMesh);

    this._arcs.push({
      curve,
      line,
      geo,
      mat,
      pulseMesh,
      pulseGeo,
      pulseMat,
      age: 0,
      duration: 2.0,
    });
  }

  update(dt) {
    for (let i = this._arcs.length - 1; i >= 0; i -= 1) {
      const arc = this._arcs[i];
      arc.age += dt;
      const progress = arc.age / arc.duration;

      if (progress >= 1) {
        this.group.remove(arc.line);
        this.group.remove(arc.pulseMesh);
        arc.geo.dispose();
        arc.mat.dispose();
        arc.pulseGeo.dispose();
        arc.pulseMat.dispose();
        this._arcs.splice(i, 1);
        continue;
      }

      const travel = Math.min(1, progress * 1.4);
      arc.curve.getPoint(travel, _arcVec);
      arc.pulseMesh.position.copy(_arcVec);

      const fade = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1;
      arc.mat.opacity = 0.9 * fade;
      arc.pulseMat.opacity = fade;
    }
  }

  dispose() {
    for (const arc of this._arcs) {
      this.group.remove(arc.line);
      this.group.remove(arc.pulseMesh);
      arc.geo.dispose();
      arc.mat.dispose();
      arc.pulseGeo.dispose();
      arc.pulseMat.dispose();
    }
    this._arcs = [];
  }
}
