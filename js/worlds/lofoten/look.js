import * as THREE from 'three';
import { fbm, noise, rng, smoothstep, clamp, lerp } from '../../gfx/noise.js';
import { MATERIALS as _ } from './settings.js';
import { PIECES, FJORD, ROUTE, rim, bump, nearest, box } from './layout.js';

export * from './settings.js';

// ---- Domborzat: csipkés gránithegyek ----
// x, z, r: hely és sugár, h: a csúcs magassága
const PEAKS = [
  [-26, -556, 108, 160], [-178, -590, 118, 215], [-282, -470, 104, 165], [-124, -398, 46, 46], [44, -470, 92, 128],
  [98, -352, 88, 140], [132, -232, 80, 104], [106, -112, 58, 74], [72, -20, 44, 36],
  [-236, -372, 74, 92], [-196, -88, 74, 84], [-132, -36, 46, 48], [-168, -172, 34, 26],
  [-8, -326, 48, 40],
].map(([x, z, r, h]) => ({ x, z, r, h }));
const FAR = (() => { // távoli szigetek a párában
  const rand = rng(77), list = [];
  for (let i = 0; i < 34; i++) {
    const a = i / 34 * 6.283 + rand() * 0.2, d = 430 + rand() * 560, h = 80 + rand() * 190;
    list.push({ x: -70 + Math.cos(a) * d, z: -200 + Math.sin(a) * d, r: h * (0.75 + rand() * 0.5), h });
  }
  return list;
})();
// Éles gerincek: minden oktáv ott erősebb, ahol az előző már kiemelkedett.
function ridges(x, z, octaves) {
  let sum = 0, amp = 0.55, carry = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    const r = (1 - Math.abs(noise(x, z) * 2 - 1)) ** 2 * carry;
    sum += r * amp; total += amp; carry = clamp(r * 1.9);
    [x, z, amp] = [x * 1.9 + z * 0.55 + 17, z * 1.9 - x * 0.55 + 5, amp * 0.55];
  }
  return sum / total;
}

function raw(x, z) {
  let y = -9, warp, big, small;
  for (const p of near(x, z)) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) / p.r;
    if (d > 1.7) continue;
    warp ??= (fbm(x * 0.013 + 40, z * 0.013 + 40, 3) - 0.5) * 1.1;
    big ??= ridges(x * 0.021 + 70, z * 0.021 + 20, 4);
    small ??= ridges(x * 0.058 + 9, z * 0.058 + 90, 3);
    const k = Math.max(0, 1 - d * (1 + warp * 0.55));
    if (k <= 0) { y = Math.max(y, -9 + (1.7 - d) * 5); continue; }
    y = Math.max(y, -3 + p.h * (k ** 1.55 * (0.62 + big * 0.62) + k * (1 - k) * ((big - 0.3) * 0.9 + (small - 0.3) * 0.34)));
  }
  return y;
}
const ALL = [...PEAKS, ...FAR], cells = new Map(), CELL = 60;
function near(x, z) { // csak a közeli csúcsokat nézi végig
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL), key = i * 4096 + j;
  if (!cells.has(key)) cells.set(key, ALL.filter((p) => Math.hypot(x - p.x, z - p.z) < p.r * 1.8 + CELL * 1.5));
  return cells.get(key);
}

// Az útvonal mentén helyet hagy: a tengeren vizet, a hegyen széles sziklapadot.
const path = PIECES.flatMap((p) => Array.from({ length: Math.ceil(p.len / 3) + 1 }, (_, i) => {
  const t = i / Math.ceil(p.len / 3) - 0.5;
  return { x: p.x - Math.sin(p.yaw) * p.len * t, z: p.z - Math.cos(p.yaw) * p.len * t, y: lerp(p.y0, p.y1, t + 0.5), w: p.r ? p.r * 0.75 : 3, high: p.y0 > 5.5 };
}));
const fx = -Math.sin(FJORD.from.yaw), fz = -Math.cos(FJORD.from.yaw);
export function landHeight(x, z) {
  let y = raw(x, z);
  if (y < -6) return y;
  for (const p of path) {
    const d = Math.hypot(x - p.x, z - p.z) - p.w;
    if (d > 60) continue;
    const limit = p.high ? p.y - 3.4 + Math.max(0, d - 4.5) * 1.35 : -7 + Math.max(0, d - 13) * 0.95;
    if (limit < y) y = limit;
  }
  // A fjord: a repülés alatt végig víz, két oldalán meredek fal.
  const dx = x - FJORD.from.x, dz = z - FJORD.from.z, a = dx * fx + dz * fz, s = Math.abs(dx * -fz + dz * fx);
  const inside = Math.min(a - 0.5, FJORD.gap - 0.5 - a);
  const wall = -8 + Math.max(0, -inside) * 3.2 + Math.max(0, s - 95) * 0.5;
  return Math.min(y, wall);
}

export const NEAR = { x0: box.x0 - 150, x1: box.x1 + 140, z0: box.z0 - 130, z1: 74, step: 4.2, min: -1.6 };
export const WIDE = { x0: -1080, x1: 940, z0: -1220, z1: 820, step: 17, min: -2 };

// Maszk a szikla shaderének: fű a lankás, alacsony részeken, nedves sáv a tengernél.
export const landLook = (terrain) => (x, z, y, slope) => {
  const s = terrain.step * 2, hollow = (terrain.heightAt(x + s, z) + terrain.heightAt(x - s, z) + terrain.heightAt(x, z + s) + terrain.heightAt(x, z - s)) / 4 - y;
  const ao = clamp(1 - hollow / s * 0.55, 0.45, 1);
  const patch = fbm(x * 0.03 + 5, z * 0.03 + 5, 3);
  const green = smoothstep(66, 18, y + (patch - 0.5) * 60) * smoothstep(0.72, 0.36, slope) * smoothstep(1.2, 4, y);
  return { mask: [ao, clamp(green * 1.05 + 0.04), smoothstep(2.6, 0.6, y) * 0.85], uv: [x * 0.8 + z * 0.8, clamp(1 - y / 95, 0.001, 1)] };
};

export const SITE = {
  rim, bump, wide: () => _.rock.rock.wide,
  clear: (x, z) => nearest(ROUTE, x, z).d,
};
