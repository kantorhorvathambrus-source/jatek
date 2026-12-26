import * as THREE from 'three';
import { GeoBuilder, tube, matrix } from '../../gfx/geo.js';
import { atlasUV } from '../../gfx/textures.js';
import { noise, rng, smoothstep, lerp } from '../../gfx/noise.js';

// Növényfajok. Mindegyik egyetlen geometria, amelyet InstancedMesh sokszoroz.
const dark = new THREE.Color(), light = new THREE.Color();

function blob(b, x, y, z, r, flat, lo, hi, wind, seed) {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
    const k = 0.8 + noise(px * 1.5 / r + seed * 5 + 30, (py - pz) * 1.5 / r + 30) * 0.42;
    p.setXYZ(i, px * k + x, py * k * flat + y, pz * k + z);
  }
  b.add(g, {
    wind,
    normal: (v, n) => n.set(v.x - x, (v.y - y) / flat + r * 0.35, v.z - z).normalize(),
    uv: (v) => atlasUV('leaves', 0.5 + ((v.x - x) + (v.z - z) * 0.6) / (3.4 * r), 0.5 + ((v.y - y) / flat + (v.z - z) * 0.4) / (3 * r)),
    color: (v, n, c) => c.copy(dark.set(lo)).lerp(light.set(hi), smoothstep(-0.9, 0.95, (v.y - y) / (r * flat))),
  });
}

// Levélcsokor-lapok a lomb szélén, hogy a körvonal ne legyen sima.
function cards(b, x, y, z, r, flat, count, size, color, wind, rand) {
  for (let i = 0; i < count; i++) {
    const t = rand() * 6.283, up = rand() * 1.5 - 0.5;
    const c = Math.sqrt(Math.max(0, 1 - up * up * 0.8));
    const px = x + Math.cos(t) * c * r, py = y + up * r * flat, pz = z + Math.sin(t) * c * r;
    const s = size * (0.8 + rand() * 0.5);
    b.add(new THREE.PlaneGeometry(s, s), {
      matrix: matrix(px, py, pz, { yaw: rand() * 6.28, pitch: rand() * 1.6 - 0.8, roll: rand() * 6.28 }),
      wind: wind * 1.6, color,
      normal: (v, n) => n.set(px - x, (py - y) + r * 0.5, pz - z).normalize(),
      uv: (v, n, uv) => atlasUV('cluster', uv[0], uv[1]),
    });
  }
}

function trunk(b, points, color, height, sides = 6) {
  b.add(tube(points, sides), {
    color: (v, n, c) => c.set(color).multiplyScalar(0.75 + v.y / height * 0.35),
    wind: (v) => Math.max(0, v.y / height) ** 2 * 0.35,
    uv: (v, n, uv) => atlasUV('bark', uv[0], (uv[1] * 0.6) % 1),
  });
}

function broadTree() { // nagy, kerek lombú fa támasztógyökerekkel
  const b = new GeoBuilder(), rand = rng(5);
  trunk(b, [[0, -1, 0, 0.62], [0, 0.6, 0, 0.42], [0.2, 3, 0.1, 0.32], [0.1, 6, 0, 0.26]], 0x9c7a5c, 6);
  for (let i = 0; i < 4; i++) {
    const t = i * 1.57 + 0.4;
    trunk(b, [[Math.cos(t) * 1.5, -0.5, Math.sin(t) * 1.5, 0.12], [Math.cos(t) * 0.6, 0.5, Math.sin(t) * 0.6, 0.16], [0, 1.7, 0, 0.15]], 0x94735a, 6, 4);
  }
  for (const [x, y, z, r] of [[0, 7.4, 0, 2.3], [2, 6.3, 0.6, 1.8], [-1.8, 6.5, 0.9, 1.9], [0.2, 6.2, -2, 1.8]]) {
    blob(b, x, y, z, r, 0.72, 0x28531f, 0x9cc24a, 0.4, x + 3);
    cards(b, x, y, z, r, 0.72, 9, 1.7, 0x8db645, 0.4, rand);
  }
  return b.build();
}

function umbrellaTree() { // magas, lapos ernyőjű fa
  const b = new GeoBuilder(), rand = rng(6);
  trunk(b, [[0, -1, 0, 0.36], [-0.2, 4, 0.1, 0.24], [0.15, 8.5, 0, 0.17]], 0xb9a58a, 9);
  for (const t of [0.3, 2.4, 4.5]) {
    trunk(b, [[0.1, 6.8, 0, 0.12], [Math.cos(t) * 1.7, 8.6, Math.sin(t) * 1.7, 0.07]], 0xb09c82, 9, 4);
    blob(b, Math.cos(t) * 1.8, 9, Math.sin(t) * 1.8, 2, 0.36, 0x1f4a2a, 0x6fae4c, 0.5, t);
    cards(b, Math.cos(t) * 1.8, 9, Math.sin(t) * 1.8, 2, 0.36, 8, 1.5, 0x5f9f48, 0.5, rand);
  }
  blob(b, 0.1, 9.6, 0, 2, 0.36, 0x255530, 0x82bd52, 0.5, 9);
  return b.build();
}

function columnTree() { // karcsú, emeletes lombú fa
  const b = new GeoBuilder(), rand = rng(7);
  trunk(b, [[0, -1, 0, 0.3], [0.1, 3, 0, 0.2], [0, 8, 0, 0.1]], 0x7d6550, 8);
  [[3.2, 1.45], [5, 1.35], [6.7, 1.1], [8.1, 0.75]].forEach(([y, r], i) => {
    blob(b, Math.sin(i * 2) * 0.3, y, Math.cos(i * 2) * 0.3, r, 0.7, 0x1c4433, 0x4f9a5a, 0.3, i);
    cards(b, 0, y, 0, r, 0.7, 6, 1.2, 0x4b9155, 0.3, rand);
  });
  return b.build();
}

function blossomTree() { // alacsony, virágzó fa: színfolt a zöldben
  const b = new GeoBuilder(), rand = rng(8);
  trunk(b, [[0, -1, 0, 0.3], [0.3, 1.6, 0, 0.2], [0, 3.2, 0.2, 0.15]], 0x86705e, 4);
  for (const [x, y, z, r] of [[0, 4, 0.2, 1.7], [1.3, 3.4, -0.4, 1.2], [-1.2, 3.5, 0.3, 1.2]]) {
    blob(b, x, y, z, r, 0.7, 0xc75f86, 0xffc4d2, 0.35, x + 5);
    cards(b, x, y, z, r, 0.7, 8, 1.2, 0xffc9d6, 0.35, rand);
  }
  return b.build();
}

// Ívelt levél középső élhajtással; a hossza mentén lehajlik.
function frond(b, { len, wide, yaw, rise, droop, base, color, seg = 5, wind = 0.6 }) {
  const pos = [], uv = [], index = [];
  let y = base, r = 0, a = rise;
  for (let i = 0; i <= seg; i++) {
    const w = wide * Math.sin(Math.PI * (0.18 + 0.75 * i / seg));
    for (const s of [-1, 0, 1]) { pos.push(s * w, y - Math.abs(s) * w * 0.35, r); uv.push(s * 0.5 + 0.5, i / seg); }
    if (i) { const k = i * 3; for (const j of [0, 1]) index.push(k + j - 3, k + j - 2, k + j, k + j - 2, k + j + 1, k + j); }
    y += Math.sin(a) * len / seg; r += Math.cos(a) * len / seg; a -= droop / seg;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  b.add(g, {
    matrix: matrix(0, 0, 0, { yaw }),
    normal: (v, n) => { if (n.y < 0) n.negate(); n.y += 0.5; n.normalize(); },
    uv: (v, n, q) => atlasUV('frond', q[0], q[1]),
    color: (v, n, c) => c.set(color).multiplyScalar(0.7 + Math.hypot(v.x, v.z) / len * 0.45),
    wind: (v) => Math.hypot(v.x, v.z) / len * wind,
  });
}

function palm() {
  const b = new GeoBuilder();
  trunk(b, [[0, -0.6, 0, 0.24], [0.25, 1.6, 0, 0.16], [0.35, 3.6, 0, 0.13], [0, 5.4, 0, 0.12]], 0xa88f70, 5.4);
  for (let i = 0; i < 11; i++) {
    frond(b, { len: 3.1 + (i % 3) * 0.3, wide: 0.85, yaw: i * 2.4, rise: 1.05 - (i % 4) * 0.27, droop: 1.9, base: 5.35, color: i % 2 ? 0x83b548 : 0x679f3e, wind: 0.8 });
  }
  return b.build();
}

function fern() {
  const b = new GeoBuilder();
  for (let i = 0; i < 8; i++) {
    frond(b, { len: 1.35, wide: 0.36, yaw: i * 0.785 + (i % 2) * 0.2, rise: 1.0 - (i % 3) * 0.15, droop: 1.7, base: 0, color: i % 2 ? 0x8cc451 : 0x6bab47, seg: 3, wind: 0.35 });
  }
  return b.build();
}

function bush() {
  const b = new GeoBuilder(), rand = rng(9);
  blob(b, 0, 0.45, 0, 0.95, 0.75, 0x24501f, 0x8ab848, 0.12, 2);
  cards(b, 0, 0.5, 0, 0.9, 0.75, 12, 1.15, 0x7fb046, 0.14, rand);
  return b.build();
}

function grass() {
  const b = new GeoBuilder(), rand = rng(10);
  for (let i = 0; i < 9; i++) {
    const t = rand() * 6.28, r = rand() * 0.35, h = 0.45 + rand() * 0.45, x = Math.cos(t) * r, z = Math.sin(t) * r;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([x - 0.05, 0, z, x + 0.05, 0, z, x + Math.cos(t) * 0.25, h, z + Math.sin(t) * 0.25], 3));
    b.add(g, {
      flat: true, wind: (v) => v.y * 0.4, normal: (v, n) => n.set(0, 1, 0),
      uv: () => atlasUV('leaves', 0.5, 0.5),
      color: (v, n, c) => c.set(0x5d8c35).lerp(light.set(0xc9d873), v.y * 1.3),
    });
  }
  return b.build();
}

function liana() { // a felső pontjáról lóg lefelé, egységnyi hossza 5 m
  const b = new GeoBuilder(), rand = rng(12);
  b.add(tube([[0, 0, 0, 0.05], [0.12, -1.7, 0.05, 0.045], [-0.08, -3.4, 0, 0.04], [0, -5, 0.05, 0.02]], 3), {
    color: 0x6d7a45, wind: (v) => -v.y * 0.22, uv: () => atlasUV('bark', 0.5, 0.5),
  });
  for (let i = 0; i < 13; i++) {
    const y = -0.2 - i * 0.38, s = 0.75 - i * 0.025;
    b.add(new THREE.PlaneGeometry(s, s), {
      matrix: matrix((rand() - 0.5) * 0.3, y, (rand() - 0.5) * 0.3, { yaw: rand() * 6.28, pitch: -0.4, roll: rand() * 6.28 }),
      color: i % 3 ? 0x7fae48 : 0x9fc658, wind: -y * 0.22, normal: (v, n) => { n.y = Math.abs(n.y) + 0.6; n.normalize(); },
      uv: (v, n, uv) => atlasUV('cluster', uv[0], uv[1]),
    });
  }
  return b.build();
}

function canopy() { // távoli lombkorona: olcsó, púpos félgömb
  const b = new GeoBuilder();
  const g = new THREE.SphereGeometry(1, 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.6);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.78 + noise(x * 2.2 + 11, z * 2.2 + y + 11) * 0.45;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  b.add(g, {
    normal: (v, n) => n.set(v.x, v.y + 0.35, v.z).normalize(),
    uv: (v) => atlasUV('leaves', 0.5 + (v.x + v.z * 0.5) * 0.3, 0.5 + (v.y + v.z * 0.4) * 0.3),
    color: (v, n, c) => c.set(0x1e4427).lerp(light.set(0x86b04a), smoothstep(-0.1, 0.95, v.y)),
  });
  return b.build();
}

const SPECIES = { broadTree, umbrellaTree, columnTree, blossomTree, palm, fern, bush, grass, liana, canopy };
// Ennél távolabb a kis növények úgysem látszanak, ezért ki sem rajzoljuk őket.
const RANGE = { grass: 30, fern: 42, bush: 65, liana: 75 };
const SHADOW = new Set(['broadTree', 'palm']);

export class Plants {
  constructor(root, atlas) {
    this.root = root;
    this.time = { value: 0 };
    this.lists = new Map();
    this.meshes = [];
    this.material = new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide });
    this.material.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time;
      s.vertexShader = `attribute float aWind;\nuniform float uTime;\n${s.vertexShader}`.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          float phase = instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;
        #else
          float phase = 0.0;
        #endif
        transformed.x += aWind * 0.22 * (sin(uTime * 1.3 + phase) + 0.4 * sin(uTime * 3.1 + phase * 2.0 + position.y));
        transformed.z += aWind * 0.16 * cos(uTime * 1.1 + phase + position.x * 0.5);`);
      // A levelek hátoldala ugyanolyan fényt kap, különben a fele fekete lenne.
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', `
        float faceDirection = 1.0;
        vec3 normal = normalize( vNormal );
        vec3 nonPerturbedNormal = normal;`);
    };
  }

  // zone: a pálya egy része; zónánként külön mesh, hogy a nem látható kimaradjon.
  put(zone, kind, x, y, z, scale, tint, o = {}) {
    const key = `${zone}|${kind}`;
    if (!this.lists.has(key)) this.lists.set(key, []);
    this.lists.get(key).push({ m: matrix(x, y, z, { yaw: o.yaw ?? x * 13.7 + z * 7.1, pitch: o.pitch, sx: scale, sy: o.sy ?? scale, sz: scale }), tint });
  }

  build() {
    const geos = {}, rand = rng(99), color = new THREE.Color();
    for (const [key, list] of this.lists) {
      const kind = key.split('|')[1];
      geos[kind] ??= SPECIES[kind]();
      // Véletlen sorrend: így a darabszám csökkentése egyenletesen ritkít.
      for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
      const mesh = new THREE.InstancedMesh(geos[kind], this.material, list.length);
      list.forEach((p, i) => { mesh.setMatrixAt(i, p.m); mesh.setColorAt(i, color.setRGB(...p.tint)); });
      mesh.computeBoundingSphere();
      mesh.name = key;
      mesh.userData = { full: list.length, thin: kind !== 'canopy', tree: SHADOW.has(kind), range: RANGE[kind] ?? Infinity };
      this.root.add(mesh);
      this.meshes.push(mesh);
    }
    this.lists.clear();
  }

  // density: 0..1, shadows: vessenek-e árnyékot a fák
  setQuality(density, shadows) {
    for (const m of this.meshes) {
      m.count = m.userData.thin ? Math.ceil(m.userData.full * density) : Math.ceil(m.userData.full * lerp(0.6, 1, density));
    }
    this.shadows = shadows;
  }

  // Távoli apróságok elrejtése; árnyékot csak a közeli fák vetnek.
  cull(view) {
    for (const m of this.meshes) {
      const s = m.boundingSphere, d = Math.hypot(s.center.x - view.x, s.center.y - view.y, s.center.z - view.z) - s.radius;
      m.visible = d < m.userData.range;
      m.castShadow = this.shadows && m.userData.tree && d < 10;
    }
  }
}

export const tint = (rand, spread = 0.3) => {
  const k = 1 - spread / 2 + rand() * spread, warm = (rand() - 0.5) * spread;
  return [k * (1 + warm), k, k * (1 - warm * 0.6)];
};
