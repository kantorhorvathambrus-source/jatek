import * as THREE from 'three';
import { noise, fbm, lerp, smoothstep, rng, clamp } from '../../gfx/noise.js';
import { matrix } from '../../gfx/geo.js';
import { rim, bump } from './layout.js';

const STRATA = [0xe0a893, 0xc98a76, 0xeec3ac, 0xb97a69, 0xdca08e, 0xe8bba0, 0xab7064, 0xd69a84].map((h) => new THREE.Color(h));
const MOSS = new THREE.Color(0x6f9140), GRASS = new THREE.Color(0x86ad45), DEEP = new THREE.Color(0x4c7a35);
const SAND = new THREE.Color(0xe6c088), STREAK = new THREE.Color(0x3d2b2c), OCHRE = new THREE.Color(0xb79b55);
const tmp = new THREE.Color();

// A kőzetréteg színe a magasság szerint.
export function strataColor(y, out, seed = 0) {
  const k = y / 3.4 + seed * 3.7, i = Math.floor(k);
  const n = STRATA.length, a = STRATA[((i * 5 % n) + n) % n], b = STRATA[(((i + 1) * 5 % n) + n) % n];
  return out.copy(a).lerp(b, smoothstep(0.75, 1, k - i));
}

export function grassColor(x, z, out) {
  const p = fbm(x * 0.09 + 5, z * 0.09 + 5, 3);
  out.copy(DEEP).lerp(GRASS, smoothstep(0.3, 0.6, p));
  return out.lerp(OCHRE, smoothstep(0.58, 0.75, noise(x * 0.16 + 30, z * 0.16)) * 0.5);
}

export const rockUV = (p, n) => Math.abs(n.y) > 0.6
  ? [p.x / 9, p.z / 9]
  : [(Math.abs(n.x) > Math.abs(n.z) ? p.z : p.x) / 11, p.y / 11];

// Egy tepui fala: egymásra rakott, kissé eltolt rétegek, köztük keskeny párkányok,
// függőleges hasadékok és felülről induló sötét vízcsíkok.
export function wallGeometry(t) {
  const rand = rng(t.seed * 101);
  const big = !t.walk, height = t.top - t.base;
  const around = Math.round(clamp(t.r * (big ? 2.6 : 3), 30, 200));
  const layers = big ? 13 : Math.max(4, Math.round(height / 6));
  const amp = big ? t.r * 0.05 : 0.9;

  // Rétegenként felső és alsó gyűrű: ettől éles a rétegek széle.
  const rings = [];
  let y = t.top;
  for (let k = 0; k < layers; k++) {
    const h = (height / layers) * (0.6 + rand() * 0.8);
    const low = k === layers - 1 ? t.base : Math.max(t.base + (layers - k - 1), y - h);
    const off = k === 0 ? 0 : (rand() * 1.15 - 0.9) * amp;
    rings.push({ y, off, k, top: true }, { y: low, off: off + amp * 0.12, k, top: false });
    y = low;
  }
  const pos = [], uv = [], cols = [], index = [];
  const c = new THREE.Color();
  rings.forEach((ring, j) => {
    for (let i = 0; i <= around; i++) {
      const phi = i / around * Math.PI * 2, w = i % around;
      const cx = Math.cos(phi) * t.r, cz = Math.sin(phi) * t.r;
      const f = big ? 0.09 : 0.3;
      const n = noise(cx * f + 200, cz * f + ring.k * 0.35 + 200);
      const crack = smoothstep(0.6, 0.78, n) * (ring.y === t.top ? 0 : 1);
      const pillar = (noise(cx * f * 2.3 + 90, cz * f * 2.3 + 90) - 0.5) * (ring.y === t.top ? 0 : 1);
      const down = (t.top - ring.y) / height;
      const talus = smoothstep(0.8, 1, down) * t.r * (big ? 0.24 : 0.12);
      const r = rim(t, phi) + ring.off - crack * amp * 1.3 + Math.min(pillar * amp, big ? 9 : 0.3) + talus;
      const wavy = ring.y === t.top || down > 0.99 ? 0 : (noise(cx * 0.06 + 7, cz * 0.06 + ring.k * 4 + 60) - 0.5) * height * 0.03;
      const yy = ring.y + wavy + (ring.y === t.top ? bump(t.x + cx, t.z + cz) * (t.walk ? 1 : 0) : 0);
      pos.push(t.x + Math.cos(phi) * r, yy, t.z + Math.sin(phi) * r);
      const scale = big ? 30 : 11;
      uv.push(Math.round(t.r * 6.28 / scale) * i / around, yy / scale);

      strataColor(big ? yy / 3 : yy, c, t.seed);
      c.multiplyScalar(0.86 + noise(w * 0.7, ring.k * 2.3) * 0.28 - crack * 0.42);
      // vízcsíkok: irányonként más hosszúak
      const s = noise(w * 0.55 + t.seed, 4.5), length = 0.25 + noise(w * 0.3, t.seed + 9) * 0.75;
      c.lerp(STREAK, smoothstep(0.52, 0.72, s) * (1 - smoothstep(length * 0.6, length, down)) * (big ? 0.62 : 0.4));
      if (ring.top && j) c.lerp(MOSS, smoothstep(0.4, 0.62, noise(w * 0.4, ring.k * 3 + 1)) * 0.75);
      if (j === 0) c.lerp(DEEP, 0.7);
      c.lerp(DEEP, smoothstep(0.8, 0.96, down) * 0.85);
      cols.push(c.r, c.g, c.b);
      if (i && j) {
        const q = j * (around + 1) + i, p = q - around - 1;
        index.push(p - 1, p, q - 1, p, q, q - 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// A tető: füves, mohás, helyenként kilátszó kővel.
export function capGeometry(t) {
  const around = Math.round(clamp(t.r * 3, 30, 110));
  const rings = Math.max(4, Math.round(t.r / 3.5));
  const pos = [], uv = [], cols = [], index = [];
  const c = new THREE.Color();
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= around; i++) {
    const phi = i / around * Math.PI * 2, r = rim(t, phi) * j / rings;
    const x = t.x + Math.cos(phi) * r, z = t.z + Math.sin(phi) * r;
    pos.push(x, t.top + (t.walk ? bump(x, z) : fbm(x * 0.05, z * 0.05, 2) * 5 * (1 - j / rings)), z);
    uv.push(x / 7, z / 7);
    grassColor(x, z, c);
    const stone = smoothstep(0.62, 0.72, fbm(x * 0.2 + 80, z * 0.2, 2)) + smoothstep(0.93, 1, j / rings) * 0.5;
    c.lerp(strataColor(t.top, tmp, t.seed), clamp(stone) * 0.7);
    cols.push(c.r, c.g, c.b);
    if (i && j) {
      const q = j * (around + 1) + i, p = q - around - 1;
      index.push(p - 1, p, q - 1, p, q, q - 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Szabálytalan sziklalap: sík teteje követi az ütköző testet, alul elkeskenyedik.
// y0, y1: a tető magassága a közeli és a távoli (-Z) végén.
export function slab(builder, { x = 0, z = 0, yaw = 0, w, d, h, y0, y1 = y0, seed = 1, wet = false, taper = 0.7 }) {
  const g = new THREE.BoxGeometry(w, h, d, 6, 4, Math.max(3, Math.round(d / 1.3)));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const lx = p.getX(i), lz = p.getZ(i), t = clamp(p.getY(i) / h + 0.5); // t = 1 a tetején
    const k = lerp(taper, 1, Math.pow(t, 0.6));
    const j = (noise(lx * 0.9 + seed * 7 + 40, lz * 0.9 + t * 5 + 40) - 0.35) * 0.55 * (t > 0.99 ? 0.25 : 1);
    const edgeX = Math.abs(lx) / (w / 2), edgeZ = Math.abs(lz) / (d / 2);
    p.setXYZ(i,
      lx * k + Math.sign(lx) * j * smoothstep(0.8, 1, edgeX),
      lerp(y0, y1, 0.5 - lz / d) - (1 - t) * h * (0.75 + noise(lx + seed, lz + 9) * 0.5),
      lz * k + Math.sign(lz) * j * smoothstep(0.8, 1, edgeZ) * 0.5);
  }
  const m = matrix(x, 0, z, { yaw }), cs = Math.cos(yaw), sn = Math.sin(yaw);
  builder.add(g, {
    matrix: m, flat: true, uv: rockUV,
    color(v, n, c) {
      if (n.y > 0.65) {
        const lx = (v.x - x) * cs - (v.z - z) * sn;
        const edge = Math.abs(lx) / (w / 2) + (noise(v.x * 0.8, v.z * 0.8) - 0.5) * 0.5;
        c.copy(SAND).lerp(MOSS, smoothstep(0.55, 0.85, edge));
        if (wet) c.set(0x5f7f86).lerp(MOSS, smoothstep(0.8, 1.1, edge) * 0.6);
      } else {
        strataColor(v.y, c, seed).multiplyScalar(0.9 + noise(v.x, v.z) * 0.2);
        c.lerp(MOSS, clamp(0.25 - n.y * 0.2) * noise(v.x * 0.6 + 9, v.z * 0.6));
        if (wet) c.multiplyScalar(0.62);
      }
    },
  });
}

// Lekerekített sziklatömb dísznek.
export function boulder(builder, x, y, z, r, seed) {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
    const k = 0.72 + noise(a * 1.1 / r + seed * 3 + 20, (b + c * 1.7) / r + seed + 20) * 0.5;
    p.setXYZ(i, a * k, b * k * 0.8, c * k);
  }
  builder.add(g, {
    matrix: matrix(x, y, z, { yaw: seed }), flat: true, uv: rockUV,
    color(v, n, c) {
      strataColor(v.y * 1.6, c, seed);
      if (n.y > 0.45) c.lerp(MOSS, 0.8);
    },
  });
}
