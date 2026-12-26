import * as THREE from 'three';
import { rng } from './noise.js';

// Csobbanás (vagy porfelhő): felfröccsenő cseppek és szétfutó gyűrű a karakter érkezésénél.
// look: { drop: a cseppek színe, ring: a gyűrű színe, size, speed, time }
export class Splash {
  constructor(root, { drop = 0xf2fbff, ring = 0xffffff, size = 0.16, speed = 6.5, time = 0.9 } = {}) {
    const rand = rng(8);
    Object.assign(this, { size, time, start: -1e9 });
    this.drops = Array.from({ length: 34 }, () => {
      const a = rand() * 6.283, out = 0.5 + rand() * 2.4;
      return { x: Math.cos(a) * out, z: Math.sin(a) * out, y: speed * (0.45 + rand() * 0.55), s: 0.5 + rand() };
    });
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: drop, transparent: true, opacity: 0.9 }), this.drops.length);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: ring, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = this.mesh.visible = this.ring.visible = false;
    this.mesh.renderOrder = this.ring.renderOrder = 6;
    this.dummy = new THREE.Object3D();
    root.add(this.mesh, this.ring);
  }

  hit(x, y, z, now) {
    if (now - this.start < this.time * 700) return;
    Object.assign(this, { x, y, z, start: now });
  }

  render(now) {
    const t = (now - this.start) / 1000, on = t >= 0 && t < this.time;
    this.mesh.visible = this.ring.visible = on;
    if (!on) return;
    const d = this.dummy, k = t / this.time;
    this.drops.forEach((p, i) => {
      d.position.set(this.x + p.x * t * 1.6, this.y + p.y * t - 9 * t * t, this.z + p.z * t * 1.6);
      d.scale.setScalar(d.position.y < this.y - 0.1 ? 0 : this.size * p.s * (1 - k * 0.6));
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.ring.position.set(this.x, this.y + 0.06, this.z);
    this.ring.scale.setScalar(0.4 + Math.sqrt(k) * 3.4);
    this.ring.material.opacity = (1 - k) * 0.7;
  }
}
