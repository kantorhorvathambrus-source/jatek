import * as THREE from 'three';
import { ribbon, mergeGeometries } from './geo.js';
import { waterTexture, mistTexture, puffTexture } from './textures.js';
import { noise, rng, smoothstep } from './noise.js';

// Vízesések, patak és pára. A pálya adatai az "o" objektumban jönnek:
//   falls: [{ t: hegy, phi: melyik oldalán, width, out: a faltól mért távolság, puffs, size }]
//   mist:  hegyek, amelyek lábát ködsáv veszi körül; rim(t, phi): a perem sugara
//   stream: ribbon-sorok a patakhoz (elhagyható)
export class Waterfalls {
  constructor(root, { falls, mist, rim, stream }) {
    const around = aroundRim(rim), tex = waterTexture();
    // Két, eltérő sebességű vízréteg egymáson: ettől él a vízesés.
    this.layers = [[1.0, 0.95, 0.55], [1.7, 0.6, 1.1]].map(([scale, opacity, speed], i) => {
      const map = i ? tex.clone() : tex;
      map.needsUpdate = true;
      const mat = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity });
      const mesh = new THREE.Mesh(mergeGeometries(falls.map((f) => sheet(f, scale, i * 0.35, around))), mat);
      mesh.renderOrder = 2 + i;
      root.add(mesh);
      return { map, speed };
    });

    if (stream) root.add(new THREE.Mesh(ribbon(stream, 0x5fa9a3), new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, side: THREE.DoubleSide })));

    // ködsávok a hegyek lábánál
    this.mist = mistTexture();
    const mistMat = new THREE.MeshBasicMaterial({ map: this.mist, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(mergeGeometries(mist.map((t) => mistBand(t, rim))), mistMat);
    mesh.renderOrder = 1;
    root.add(mesh);

    // párafelhők a vízesések alján
    const rand = rng(4);
    this.puffs = falls.flatMap((f) => Array.from({ length: f.puffs }, () => {
      const [x, z] = around(f, f.out + 2 + rand() * f.size * 0.4, (rand() - 0.5) * f.width * 1.9);
      return { x, z, y: bottomOf(f) + rand() * f.size * 0.5, size: f.size * (0.6 + rand() * 0.6), phase: rand() * 6.28, speed: 0.12 + rand() * 0.12 };
    }));
    this.puffMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: puffTexture(), color: 0xfff4e6, transparent: true, depthWrite: false, opacity: 0.55 }), this.puffs.length);
    this.puffMesh.frustumCulled = false;
    this.puffMesh.renderOrder = 4;
    root.add(this.puffMesh);
    this.dummy = new THREE.Object3D();
  }

  render(time, camera) {
    for (const l of this.layers) l.map.offset.y = (time * l.speed) % 1;
    this.mist.offset.x = time * 0.004;
    const d = this.dummy;
    this.puffs.forEach((p, i) => {
      const t = (time * p.speed + p.phase) % 1;
      d.position.set(p.x, p.y + t * p.size * 0.6, p.z);
      d.quaternion.copy(camera.quaternion);
      d.scale.setScalar(p.size * (0.5 + t * 0.8) * Math.sin(Math.PI * t) ** 0.5);
      d.updateMatrix();
      this.puffMesh.setMatrixAt(i, d.matrix);
    });
    this.puffMesh.instanceMatrix.needsUpdate = true;
  }
}

const bottomOf = (f) => f.t.base + (f.t.top - f.t.base) * (f.t.walk ? 0.12 : 0.17);
const aroundRim = (rim) => ({ t, phi }, out, side) => {
  const r = rim(t, phi) + out;
  return [t.x + Math.cos(phi) * r - Math.sin(phi) * side, t.z + Math.sin(phi) * r + Math.cos(phi) * side];
};

function sheet(f, scale, shift, around) {
  const rows = [], top = f.t.top + 0.3, bottom = bottomOf(f), n = 18;
  const tile = f.t.walk ? 12 : 34;
  for (let i = -1; i <= n; i++) {
    const k = Math.max(0, i / n), y = top - (top - bottom) * k;
    const lip = i < 0 ? -3 : f.out * (f.t.walk ? 1 : Math.min(1, 0.35 + k * 1.6)) + shift;
    const row = [];
    for (let j = 0; j <= 6; j++) {
      const s = j / 6 * 2 - 1;
      const w = f.width / 2 * (0.75 + k * 0.4) * (1 + (noise(i * 0.8 + 5, j + 3) - 0.5) * 0.15);
      const [x, z] = around(f, lip - s * s * 0.8, s * w);
      row.push({ x, y, z, u: s * w / tile * 2.4 * scale + 0.5 + shift, v: -(top - y) / tile / scale * -1, a: (1 - Math.abs(s) ** 3) * (1 - smoothstep(0.82, 1, k)) });
    }
    rows.push(row);
  }
  return ribbon(rows, 0xf6fbff);
}

function mistBand(t, rim) {
  const big = !t.walk, rows = [], n = 28;
  const h = big ? 92 : 24, y0 = t.base + (big ? 6 : 4);
  const grow = t.r + (big ? t.r * 0.3 : 5);
  for (let i = 0; i <= n; i++) {
    const phi = i / n * Math.PI * 2, r = rim(t, phi) - t.r + grow, y = y0 + Math.sin(phi * 3 + t.seed) * h * 0.12;
    rows.push([0, 0.35, 1].map((v) => ({
      x: t.x + Math.cos(phi) * r, y: y + v * h, z: t.z + Math.sin(phi) * r,
      u: i / n * Math.max(2, Math.round(t.r / 14)), v: v * 0.96 + 0.02, a: big ? 1 : 0.75,
    })));
  }
  return ribbon(rows, 0xffe9d6);
}
