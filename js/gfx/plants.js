import * as THREE from 'three';
import { GeoBuilder, tube, matrix } from './geo.js';
import { atlasUV } from './textures.js';
import { noise, rng, smoothstep } from './noise.js';
import { bakeImpostors, impostorMaterial, DITHER } from './impostor.js';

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

const SPECIES = { broadTree, umbrellaTree, columnTree, blossomTree, palm, bush, fern, grass, liana, canopy };
const TREE = { near: 31, band: 4, range: Infinity, impostor: true, shadow: true };
// near: eddig teljes alak, utána band méteren át tűnik át impostorba (vagy zsugorodik el);
// range: ennél távolabb egyáltalán nem rajzoljuk ki.
const LOD = {
  broadTree: TREE, umbrellaTree: TREE, columnTree: TREE, blossomTree: TREE, palm: TREE,
  bush: { near: 18, band: 4, range: 130, impostor: true },
  fern: { near: 15, band: 4, range: 62, impostor: true },
  grass: { near: 20, band: 8, range: 28 },
  liana: { near: 115, band: 15, range: 130 },
  canopy: { near: Infinity, band: 1, range: Infinity },
};
const SHADOW_RANGE = 17;
const STEP = 1.5, TURN = 0.05, MARGIN = 3; // ennyi elmozdulás után válogat újra, ekkora ráhagyással

const leafWind = /* glsl */`
  #include <begin_vertex>
  #ifdef USE_INSTANCING
    vec3 root = instanceMatrix[3].xyz;
  #else
    vec3 root = vec3(0.0);
  #endif
  float phase = root.x * 0.21 + root.z * 0.17;
  transformed.x += aWind * 0.22 * (sin(uTime * 1.3 + phase) + 0.4 * sin(uTime * 3.1 + phase * 2.0 + position.y));
  transformed.z += aWind * 0.16 * cos(uTime * 1.1 + phase + position.x * 0.5);
  vFade = smoothstep(uBand.x, uBand.y, length(cameraPosition - root));
  #ifdef SHRINK
    transformed *= 1.0 - vFade; // a kis növény a láthatár szélén a földbe húzódik
  #endif`;

// Az összes növény. Fajonként egy InstancedMesh a közeli alakoknak, és egyetlen közös a
// távoli impostoroknak. Hogy ki melyikbe kerül, azt a kamera helye szerint válogatja szét,
// és ami a képen kívül esik vagy takarásban van, az egyikbe sem.
export class Plants {
  // extra: a világ saját fajai { név: { geometry: () => geometria, lod } }
  constructor(root, atlas, extra = {}) {
    this.species = { ...SPECIES, ...Object.fromEntries(Object.entries(extra).map(([k, s]) => [k, s.geometry])) };
    this.lods = { ...LOD, ...Object.fromEntries(Object.entries(extra).map(([k, s]) => [k, s.lod])) };
    this.root = root;
    this.atlas = atlas;
    this.time = { value: 0 };
    this.lists = {};
    this.density = 1;
    this.shadows = true;
    this.last = null;
    this.frustum = new THREE.Frustum();
    this.sphere = new THREE.Sphere();
    this.view = new THREE.Matrix4();
  }

  // plateau: { y, inner } – hegytetőn álló növény: a tető magassága és távolsága a peremtől
  put(kind, x, y, z, scale, tint, o = {}) {
    (this.lists[kind] ??= []).push({
      m: matrix(x, y, z, { yaw: o.yaw ?? x * 13.7 + z * 7.1, sx: scale, sy: o.sy ?? scale, sz: scale }),
      x, y, z, size: Math.max(scale, o.sy ?? scale), tint, plateau: o.plateau,
    });
  }

  build(renderer) {
    const rand = rng(99), geos = {};
    for (const kind of Object.keys(this.species)) if (this.lists[kind]) geos[kind] = this.species[kind]();
    const far = Object.keys(geos).filter((k) => this.lods[k].impostor);
    this.baked = bakeImpostors(renderer, Object.fromEntries(far.map((k) => [k, geos[k]])), this.atlas);

    const instanced = (geometry, material, max) => {
      const mesh = new THREE.InstancedMesh(geometry, material, max);
      mesh.setColorAt(0, new THREE.Color());
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; // darabonként válogatjuk
      mesh.count = 0;
      this.root.add(mesh);
      return mesh;
    };
    this.kinds = Object.entries(this.lists).map(([kind, list]) => {
      const lod = this.lods[kind], g = geos[kind];
      g.computeBoundingSphere();
      const n = list.length, data = { m: new Float32Array(n * 16), c: new Float32Array(n * 3), rank: new Float32Array(n), list };
      list.forEach((p, i) => { p.m.toArray(data.m, i * 16); data.c.set(p.tint, i * 3); data.rank[i] = rand(); });
      const mesh = instanced(g, this.#material(lod), n);
      mesh.name = kind;
      mesh.castShadow = !!lod.shadow;
      if (lod.shadow) { // árnyékot csak a lista elejére válogatott közeli fák vetnek
        mesh.onBeforeShadow = () => { mesh.userData.all = mesh.count; mesh.count = mesh.userData.close; };
        mesh.onAfterShadow = () => { mesh.count = mesh.userData.all; };
      }
      const s = g.boundingSphere;
      return { kind, lod, mesh, data, n, center: s.center.y, radius: s.radius + Math.hypot(s.center.x, s.center.z), size: this.baked.sizes[kind] };
    });
    this.lists = null;

    const total = this.kinds.reduce((sum, k) => sum + (k.lod.impostor ? k.n : 0), 0);
    this.far = instanced(new THREE.PlaneGeometry(1, 1), impostorMaterial(this.baked, this.time), total);
    this.far.name = 'impostor';
    this.far.receiveShadow = false;
    for (const [name, size] of [['aSize', 4], ['aBand', 2]]) {
      this.far.geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(total * size), size).setUsage(THREE.DynamicDrawUsage));
    }
  }

  #material(lod) {
    const m = new THREE.MeshLambertMaterial({ map: this.atlas, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide });
    const band = { value: new THREE.Vector2(Math.min(lod.near, 1e6), Math.min(lod.near + lod.band, 2e6)) };
    m.defines = lod.impostor ? { DISSOLVE: 1 } : { SHRINK: 1 };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: this.time, uBand: band });
      s.vertexShader = `attribute float aWind;\nuniform float uTime;\nuniform vec2 uBand;\nvarying float vFade;\n${s.vertexShader}`.replace('#include <begin_vertex>', leafWind);
      s.fragmentShader = s.fragmentShader.replace('void main() {', `varying float vFade;\n${DITHER}
        void main() {
          #ifdef DISSOLVE
            if (ditherAt(gl_FragCoord.xy) < vFade) discard;
          #endif`)
        // A levelek hátoldala ugyanolyan fényt kap, különben a fele fekete lenne.
        .replace('#include <normal_fragment_begin>', `
          float faceDirection = 1.0;
          vec3 normal = normalize( vNormal );
          vec3 nonPerturbedNormal = normal;`);
    };
    return m;
  }

  // density: 0..1, shadows: vessenek-e árnyékot a fák
  setQuality(density, shadows) {
    this.density = density;
    this.shadows = shadows;
    this.last = null;
  }

  cull(camera) {
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements, p = camera.position, L = this.last;
    if (L && Math.hypot(p.x - L.x, p.y - L.y, p.z - L.z) < STEP && Math.hypot(e[8] - L.a, e[9] - L.b, e[10] - L.c) < TURN) return;
    this.last = { x: p.x, y: p.y, z: p.z, a: e[8], b: e[9], c: e[10] };
    this.frustum.setFromProjectionMatrix(this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // Két válogatás között elfordulhat a kamera: a ráhagyás a távolsággal nő.
    const { far, sphere, frustum } = this, fm = far.instanceMatrix.array, fc = far.instanceColor.array;
    const fs = far.geometry.attributes.aSize.array, fb = far.geometry.attributes.aBand.array;
    let f = 0;
    for (const k of this.kinds) {
      const { lod, mesh, data } = k, m = mesh.instanceMatrix.array, c = mesh.instanceColor.array;
      const density = k.kind === 'canopy' ? 0.6 + this.density * 0.4 : this.density;
      let n = 0, close = 0;
      for (let i = 0; i < k.n; i++) {
        if (data.rank[i] > density) continue;
        const q = data.list[i], d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
        if (d > lod.range + MARGIN) continue;
        sphere.center.set(q.x, q.y + k.center * q.size, q.z);
        sphere.radius = k.radius * q.size + MARGIN + d * TURN;
        if (!frustum.intersectsSphere(sphere)) continue;
        // Lentről nézve a hegytető pereme takarja a beljebb álló növényt.
        if (q.plateau && p.y < q.plateau.y - 1) {
          const { y, inner } = q.plateau, flat = Math.hypot(q.x - p.x, q.z - p.z);
          const height = (k.center + k.radius) * q.size;
          if (flat > inner + 1 && (y + height - p.y) * (flat - inner) < (y - 0.5 - p.y) * flat) continue;
        }
        if (d < lod.near + lod.band + MARGIN) {
          let at = n++;
          if (lod.shadow && d < SHADOW_RANGE) { // a közelieket a lista elejére cseréli
            const to = close++;
            if (to !== at) { m.copyWithin(at * 16, to * 16, to * 16 + 16); c.copyWithin(at * 3, to * 3, to * 3 + 3); at = to; }
          }
          m.set(data.m.subarray(i * 16, i * 16 + 16), at * 16);
          c.set(data.c.subarray(i * 3, i * 3 + 3), at * 3);
        }
        if (lod.impostor && d > lod.near - MARGIN) {
          fm.set(data.m.subarray(i * 16, i * 16 + 16), f * 16);
          fc.set(data.c.subarray(i * 3, i * 3 + 3), f * 3);
          fs.set([k.size.row, k.size.half, k.size.low, k.size.top], f * 4);
          fb.set([lod.near, lod.near + lod.band], f * 2);
          f++;
        }
      }
      mesh.userData.close = this.shadows ? close : 0;
      this.#upload(mesh, n);
    }
    this.#upload(far, f, far.geometry.attributes.aSize, far.geometry.attributes.aBand);
  }

  #upload(mesh, count, ...more) {
    mesh.count = count;
    mesh.visible = count > 0;
    if (!count) return;
    for (const a of [mesh.instanceMatrix, mesh.instanceColor, ...more]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, count * a.itemSize);
      a.needsUpdate = true;
    }
  }

  dispose() { for (const t of this.baked.targets) t.dispose(); }
}

export const tint = (rand, spread = 0.3) => {
  const k = 1 - spread / 2 + rand() * spread, warm = (rand() - 0.5) * spread;
  return [k * (1 + warm), k, k * (1 - warm * 0.6)];
};
