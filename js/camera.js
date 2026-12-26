import * as THREE from 'three';
import { CONFIG } from './config.js';

const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

export class FollowCamera {
  constructor(physics) {
    this.physics = physics;
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
    this.yaw = 0;
    this.y = 0;
    this.reach = 1; // a teljes távolság aránya; fal mellett lecsökken
  }

  resize(width, height) {
    const C = CONFIG.camera;
    this.camera.aspect = width / height;
    const half = Math.tan(THREE.MathUtils.degToRad(C.minHorizontalFov / 2)) / this.camera.aspect;
    const needed = THREE.MathUtils.radToDeg(Math.atan(half)) * 2;
    this.camera.fov = Math.min(C.maxFov, Math.max(C.fov, needed));
    this.camera.updateProjectionMatrix();
  }

  snap(view) {
    this.yaw = view.yaw;
    this.y = view.y;
    this.reach = 1;
    this.update(view, 0);
  }

  update(view, dt) {
    const C = CONFIG.camera;
    this.yaw += (view.yaw - this.yaw) * ease(C.yawRate, dt);
    this.y += (view.y - this.y) * ease(C.heightRate, dt);
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);

    // A fejtől a kívánt helyig végiglépked, és az első akadály előtt megáll.
    const hx = view.x, hy = view.y + 1.3, hz = view.z;
    const dx = sin * C.distance, dy = this.y + C.height - hy, dz = cos * C.distance;
    const steps = 24;
    let free = 1;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (this.physics.isInside(hx + dx * t, hy + dy * t, hz + dz * t, C.wallMargin)) {
        free = Math.max(C.minDistance, (i - 1) / steps);
        break;
      }
    }
    this.reach = free < this.reach ? free : this.reach + (free - this.reach) * ease(C.returnRate, dt);

    const r = this.reach;
    this.camera.position.set(hx + dx * r, hy + dy * r, hz + dz * r);
    this.camera.lookAt(
      view.x - sin * C.lookAhead, this.y + C.lookHeight, view.z - cos * C.lookAhead);
  }
}
