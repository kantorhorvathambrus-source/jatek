import * as THREE from 'three';
import { clamp } from './noise.js';

// Domborzat négyzetrácson. A magasságot egyszer számolja ki, és ugyanebből készül a látvány
// és a heightAt() is. A "min" alatti (tenger alatti) négyzetek kimaradnak a hálóból.
export class Terrain {
  constructor({ x0, x1, z0, z1, step, min = -Infinity }, height) {
    Object.assign(this, { x0, z0, step, min });
    this.nx = Math.round((x1 - x0) / step); this.nz = Math.round((z1 - z0) / step);
    this.h = new Float32Array((this.nx + 1) * (this.nz + 1));
    for (let j = 0; j <= this.nz; j++) for (let i = 0; i <= this.nx; i++) this.h[j * (this.nx + 1) + i] = height(x0 + i * step, z0 + j * step);
  }

  at(i, j) { return this.h[clamp(j, 0, this.nz) * (this.nx + 1) + clamp(i, 0, this.nx)]; }

  heightAt(x, z) {
    const u = (x - this.x0) / this.step, v = (z - this.z0) / this.step, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return -Infinity;
    const a = u - i, b = v - j, p = this.at(i, j), q = this.at(i + 1, j), r = this.at(i, j + 1), s = this.at(i + 1, j + 1);
    return a + b < 1 ? p + (q - p) * a + (r - p) * b : s + (r - s) * (1 - a) + (q - s) * (1 - b);
  }

  // Darabokra bontott háló, hogy a képen kívüli rész ne rajzolódjon ki.
  // look(x, z, y, lejtés) => { mask: [r, g, b], uv: [fal menti hely, 0..1 lefelé], sand }
  // skip(x, z): igaz, ha a négyzet kihagyható
  chunks(size, look, skip = () => false) {
    const n = Math.max(1, Math.round(size / this.step)), list = [];
    for (let cj = 0; cj < this.nz; cj += n) for (let ci = 0; ci < this.nx; ci += n) {
      const map = new Map(), index = [], pos = [], nor = [], uv = [], col = [], wind = [], N = new THREE.Vector3();
      const vertex = (i, j) => {
        const key = j * (this.nx + 1) + i;
        if (!map.has(key)) {
          map.set(key, pos.length / 3);
          const x = this.x0 + i * this.step, z = this.z0 + j * this.step, y = this.at(i, j);
          N.set(this.at(i - 1, j) - this.at(i + 1, j), this.step * 2, this.at(i, j - 1) - this.at(i, j + 1)).normalize();
          const l = look(x, z, y, 1 - N.y);
          pos.push(x, y, z); nor.push(N.x, N.y, N.z); uv.push(...(l.uv ?? [0, 0])); col.push(...l.mask); wind.push(l.sand ?? 0);
        }
        return map.get(key);
      };
      for (let j = cj; j < Math.min(this.nz, cj + n); j++) for (let i = ci; i < Math.min(this.nx, ci + n); i++) {
        if (Math.max(this.at(i, j), this.at(i + 1, j), this.at(i, j + 1), this.at(i + 1, j + 1)) < this.min) continue;
        if (skip(this.x0 + (i + 0.5) * this.step, this.z0 + (j + 0.5) * this.step)) continue;
        const a = vertex(i, j), b = vertex(i + 1, j), c = vertex(i, j + 1), d = vertex(i + 1, j + 1);
        index.push(a, c, b, b, c, d);
      }
      if (!index.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('aWind', new THREE.Float32BufferAttribute(wind, 1));
      g.setIndex(index);
      list.push(g);
    }
    return list;
  }
}
