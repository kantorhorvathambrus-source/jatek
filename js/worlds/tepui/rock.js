import * as THREE from 'three';
import { noise, fbm, lerp, smoothstep, rng, clamp } from '../../gfx/noise.js';
import { matrix, mergeGeometries } from '../../gfx/geo.js';
import { rim, bump, distToPath, ROUTE, FALL_LEDGE, byId } from './layout.js';
import { ROCK_SIZE } from './materials.js';
import { FALLS } from './water.js';

// A sziklák színét a shader számolja (materials.js). Itt a színcsatorna maszk:
// R = fény-árnyék, G = moha, B = nedvesség.

// uv: a fal mentén mért távolság; a 0 magasság jelzi, hogy ezen nincs vízcsík.
export const rockUV = (p) => [p.x + p.z, 0];

const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Egy tepui fala: egymásra rakott, tömbökre tört padok, köztük mohás párkányok és
// beugrók. A játszható hegyeken a fal legfeljebb 30 cm-rel lóg ki az ütközési
// felületből (rim), beugrani viszont mélyebben is szabad.
export function wallGeometry(t) {
  const rand = rng(t.seed * 101), big = !t.walk, height = t.top - t.base;
  const { wide } = ROCK_SIZE[big ? 'cliff' : 'rock'];
  const around = Math.round(clamp(t.r * 6.28 / (big ? 3.4 : 1.25), t.tower ? 14 : 28, 210));
  const layers = Math.max(4, Math.round(height / (big ? 13 : 5.2)));
  const amp = big ? Math.min(t.r * 0.05, 4.4) : 0.95;
  const falls = FALLS.filter((f) => f.t.id === t.id);
  const length = Math.max(1, Math.round(t.r * 6.28 / wide)) * wide; // egész számú csempe: nincs illesztés

  // Oszloponkénti adatok
  const cols = Array.from({ length: around }, (_, i) => {
    const phi = i / around * Math.PI * 2, x = Math.cos(phi) * t.r, z = Math.sin(phi) * t.r, r = rim(t, phi);
    const near = falls.length ? Math.min(...falls.map((f) => Math.abs(angle(phi - f.phi)) * t.r - f.width * 0.7)) : 99;
    const f = big ? 0.055 : 0.2;
    return {
      phi, x, z, r,
      calm: smoothstep(0, big ? 9 : 2, near), // a vízesés mögött sima a fal, hogy ne takarja
      free: big ? 1 : smoothstep(4.5, 9, distToPath(ROUTE, t.x + Math.cos(phi) * r, t.z + Math.sin(phi) * r)),
      // a teljes magasságon végigfutó támpillérek és hasadékok
      pillar: (noise(x * f + 90, z * f + 90) - 0.5) * 2,
      cleft: smoothstep(0.66, 0.8, noise(x * f * 1.7 + 200, z * f * 1.7 + 200)),
    };
  });

  // Tömbök: minden pad saját, szabálytalan szélességű darabokra törik.
  const plan = [];
  let y = t.top;
  for (let k = 0; k < layers; k++) {
    const h = (height / layers) * (0.55 + rand() * 0.9);
    const low = k === layers - 1 ? t.base : Math.max(t.base + (layers - k - 1), y - h);
    const block = new Array(around);
    for (let i = 0; i < around;) {
      const n = 2 + Math.floor(rand() * rand() * 9), above = plan[k - 1]?.block[i], fallen = rand() < 0.13;
      // Minden harmadik tömb a fölötte lévő folytatása, így magas pillérek is lesznek.
      const off = above && rand() < 0.35 ? above.off : fallen ? -1.7 - rand() : (rand() - 0.55) * 1.3;
      const b = { off, tilt: (rand() - 0.5) * 0.5, drop: fallen ? 1 : rand() * 0.35, n, i };
      for (let j = 0; j < n && i < around; j++, i++) block[i] = b;
    }
    plan.push({ y, low, off: k ? (rand() * 1.2 - 0.85) : 0, block });
    y = low;
  }

  // Gyűrűk: padonként felső él, a pad közepe, alsó él.
  const rings = plan.flatMap((p, k) => [0, 0.12, 0.6, 1].map((f) => ({ ...p, k, f })));
  const pos = [], uv = [], col = [];
  if (big) { // beljebb álló felső lépcső: a perem csorbái mögött is szikla látszik, nem az ég
    const drop = plan[0].y - plan[0].low;
    for (const [k, low] of [[0.8, -0.1], [0.83, 0.05], [0.86, 1]]) for (let i = 0; i < around; i++) {
      const c = cols[i], r = c.r * k + plan[1].block[i].off * amp * 0.5;
      pos.push(t.x + Math.cos(c.phi) * r, t.top - drop * low + c.pillar * 1.5, t.z + Math.sin(c.phi) * r);
      uv.push(i / around * length, 0.001);
      col.push(low === 1 ? 0.6 : 0.95, low === 1 ? 0.6 : low < 0 ? 0.9 : 0.4, 0);
    }
  }
  const reach = (p, c, i, k) => { // mennyivel van kijjebb (+) vagy beljebb (-) az ütközési felületnél
    const b = p.block[i];
    const v = (p.off + b.off + b.tilt * ((i - b.i) / b.n - 0.5) + c.pillar * 0.9 - c.cleft * 1.9) * amp;
    if (big) return lerp(Math.min(v, 1.5), v, c.calm);
    const top = lerp(0.3, 1.3, c.free);
    return k === 0 ? clamp(v * 0.4, -0.5, 0.25) : clamp(v, -1.9, top) * lerp(0.4, 1, c.calm);
  };
  rings.forEach((g, j) => {
    for (let i = 0; i < around; i++) {
      const c = cols[i], first = j === 0, down = (t.top - g.y + (g.y - g.low) * g.f) / height;
      const round = g.f === 0 ? -0.22 : g.f === 1 ? -0.1 : g.f === 0.12 ? 0 : (noise(c.x * 0.4 + 7, c.z * 0.4 + g.k * 3 + 90) - 0.5) * 0.7;
      const talus = smoothstep(0.78, 1, down) ** 1.5 * t.r * (big ? 0.22 : 0.12);
      let r = c.r + reach(g, c, i, g.k) + round * amp * (big ? 0.8 : 0.5) + talus;
      let yy = lerp(g.y, g.low, g.f);
      if (first && !big) { r = c.r; yy = t.top + bump(t.x + Math.cos(c.phi) * r, t.z + Math.sin(c.phi) * r); }
      else {
        const wave = (noise(c.x * 0.06 + 7, c.z * 0.06 + (g.k + (g.f > 0.5 ? 1 : 0)) * 4 + 60) - 0.5) * height * 0.035;
        if (down < 0.99 && g.k + g.f > 0.2) yy += wave;
        // Az óriáshegyek pereme csipkés: a leszakadt tömbök helye bemélyed.
        if (big && g.k === 0) yy -= g.block[i].drop * (g.y - g.low) * 0.7 * (1 - g.f) * c.calm;
        else if (g.f === 1 && down < 0.95) yy += (g.block[i].tilt) * (g.y - g.low) * 0.25;
      }
      pos.push(t.x + Math.cos(c.phi) * r, yy, t.z + Math.sin(c.phi) * r);
      const upper = g.k ? reach(plan[g.k - 1], c, i, g.k - 1) : 0, step = (reach(g, c, i, g.k) - upper) / amp;
      let shade = 1 - c.cleft * 0.45 - (g.block[i].off < -1.5 ? 0.2 : 0);
      if (g.f === 0 && g.k) shade *= step < 0 ? 0.55 : 0.9; // a kiugró pad alatt árnyék van
      if (g.f === 1) shade *= 0.74;
      const moss = first ? 0.95 : Math.max(
        g.f < 0.2 && step > 0.15 ? 0.35 + step * 0.35 : 0,
        smoothstep(0.75, 0.95, down) * 0.95,
        smoothstep(0.58, 0.75, noise(c.x * 0.13 + 30, c.z * 0.13 + g.k + 30)) * 0.42);
      const wet = t.id === 'A' ? 1 - smoothstep(0, 3, Math.abs(angle(c.phi - FALL_LEDGE.phi + 0.06)) * t.r - 4) : 0;
      col.push(clamp(shade, 0.3, 1), clamp(moss), wet * 0.75);
      uv.push(i / around * length, clamp(down, 0.001, 1));
    }
  });
  return creased(pos, uv, col, around, pos.length / 3 / around, length);
}

// Rács → háló, ahol a 40 foknál élesebb törésnél külön normál jár az éleknek.
// A háromszögek oszloponként követik egymást, kétszer körbe: így egyetlen drawRange
// kiválaszthatja a hegynek csak a kamera felőli oldalát.
function creased(pos, uv, col, around, rows, length) {
  const tris = [];
  for (let i = 0; i < around; i++) for (let j = 1; j < rows; j++) {
    const n = (i + 1) % around, a = (j - 1) * around + i, b = (j - 1) * around + n, c = j * around + i, d = j * around + n;
    tris.push([a, b, c], [b, d, c]);
  }
  const V = (i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const face = tris.map(([a, b, c]) => {
    const p = V(a);
    return new THREE.Vector3().crossVectors(e1.copy(V(b)).sub(p), e2.copy(V(c)).sub(p)); // hossza a területtel arányos
  });
  const unit = face.map((f) => f.clone().normalize());
  const corners = Array.from({ length: pos.length / 3 }, () => []);
  tris.forEach((t, f) => t.forEach((v) => corners[v].push(f)));
  const P = [], N = [], U = [], C = [], index = [], made = new Map(), n = new THREE.Vector3();
  tris.forEach((t, f) => {
    const last = Math.floor(f / 2 / (rows - 1)) === around - 1;
    for (const v of t) {
      n.set(0, 0, 0);
      for (const o of corners[v]) if (unit[o].dot(unit[f]) > 0.77) n.add(face[o]);
      n.normalize();
      const u = uv[v * 2] + (last && v % around === 0 ? length : 0); // a kör záródásánál
      const key = `${v}|${n.x.toFixed(2)}|${n.y.toFixed(2)}|${n.z.toFixed(2)}|${u}`;
      if (!made.has(key)) {
        made.set(key, P.length / 3);
        P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); N.push(n.x, n.y, n.z);
        U.push(u, uv[v * 2 + 1]); C.push(col[v * 3], col[v * 3 + 1], col[v * 3 + 2]);
      }
      index.push(made.get(key));
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('aWind', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3), 1));
  g.setIndex([...index, ...index]);
  g.userData = { around, column: index.length / around };
  return g;
}

// A falnak csak a kamera felőli ívét rajzolja ki. t: a hegy, mesh: a fala.
export function cullWall(mesh, t, camera) {
  const { around, column } = mesh.geometry.userData, dx = camera.x - t.x, dz = camera.z - t.z, d = Math.hypot(dx, dz);
  const inner = t.r * 0.8;
  // A hegy tetejéről a saját fala nem látszik.
  mesh.visible = d > inner || camera.y < t.top;
  if (d < t.r * 1.05) { mesh.geometry.setDrawRange(0, around * column); return; }
  const half = Math.acos(inner / d) + 0.12, step = Math.PI * 2 / around;
  const count = Math.min(around, Math.ceil(half * 2 / step) + 1);
  const from = ((Math.floor((Math.atan2(dz, dx) - half) / step) % around) + around) % around;
  mesh.geometry.setDrawRange(from * column, count * column);
}

// Az óriáshegyek mellett magányosan álló, a faltól elvált kőtornyok.
export function towersGeometry() {
  const rand = rng(515), list = [];
  for (const [id, spots] of [['Urias', [[2.75, 9], [1.42, 7.5], [1.27, 5.5]]], ['Eszak', [[1.95, 8], [0.72, 6.5]]], ['Kelet', [[2.5, 8], [1.75, 6]]], ['Nyugat', [[0.62, 7], [-0.35, 8]]]]) {
    const t = byId(id);
    for (const [phi, r] of spots) {
      const d = rim(t, phi) + r * 1.3 + 3;
      const g = wallGeometry({ tower: true, id: '', x: t.x + Math.cos(phi) * d, z: t.z + Math.sin(phi) * d, r, top: lerp(t.base, t.top, 0.5 + rand() * 0.28), base: t.base, seed: 60 + list.length });
      g.setIndex(Array.from(g.index.array.slice(0, g.index.count / 2)));
      list.push(g);
    }
  }
  return mergeGeometries(list);
}

// A járható tető. Színcsatorna: R = sár, G = kő, B = moha (a talaj maszkja).
export function capGeometry(t) {
  const around = Math.round(clamp(t.r * 6.28 / 1.25, 28, 210)); // a fal felső élével egyező pontok
  const rings = Math.max(4, Math.round(t.r / 2.6));
  const pos = [], cols = [], index = [], A = byId('A'), f = FALL_LEDGE.phi - 0.06;
  const spring = [A.x + Math.cos(f) * rim(A, f), A.z + Math.sin(f) * rim(A, f)]; // innen indul a vízesés
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= around; i++) {
    const phi = (i % around) / around * Math.PI * 2, r = rim(t, phi) * j / rings;
    const x = t.x + Math.cos(phi) * r, z = t.z + Math.sin(phi) * r;
    pos.push(x, t.top + bump(x, z), z);
    const wet = t.id === 'A' ? 1 - smoothstep(4, 13, Math.hypot(x - spring[0], z - spring[1])) : 0;
    const patch = fbm(x * 0.11 + 80, z * 0.11 + 80, 3);
    cols.push(
      Math.max(wet, smoothstep(0.6, 0.72, fbm(x * 0.09 + 20, z * 0.09 + 20, 3)) * 0.8),
      smoothstep(0.55, 0.68, patch) * 0.8 + smoothstep(0.9, 1, j / rings) * 0.45,
      0.75);
    if (i && j) {
      const q = j * (around + 1) + i, p = q - around - 1;
      index.push(p - 1, p, q - 1, p, q, q - 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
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
  const across = (v) => Math.abs((v.x - x) * cs - (v.z - z) * sn) / (w / 2) + (noise(v.x * 0.8, v.z * 0.8) - 0.5) * 0.5;
  builder.add(g, {
    matrix: m, flat: true, uv: rockUV,
    wind: (v, n) => (n.y > 0.65 && !wet ? 1 - smoothstep(0.62, 0.9, across(v)) : 0), // homokos járófelület
    color(v, n, c) {
      const under = 0.72 + clamp(n.y + 1) * 0.28; // az alja sötétebb
      if (n.y > 0.65) c.setRGB(1, smoothstep(0.6, 1, across(v)) * 0.7, wet ? 1 - smoothstep(0.7, 1.1, across(v)) * 0.6 : 0);
      else c.setRGB(under, clamp(0.35 - n.y * 0.2) * noise(v.x * 0.6 + 9, v.z * 0.6), wet ? 0.8 : 0);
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
      c.setRGB(0.8 + clamp(n.y) * 0.2, smoothstep(0.2, 0.8, n.y) * 0.75, 0);
    },
  });
}
