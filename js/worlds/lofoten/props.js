import * as THREE from 'three';
import { GeoBuilder, tube, matrix } from '../../gfx/geo.js';
import { Kit, extrude } from '../../gfx/kit.js';
import { slab, boulder } from '../../gfx/rock.js';
import { noise, rng, lerp } from '../../gfx/noise.js';
import { gate } from '../../gfx/gate.js';
import { LAYER as T, PAINT } from './settings.js';
import { PIECES, HURDLES, BOATHOUSE, HOLMS, holmById, heightAt, onPiece, byKind } from './layout.js';

const BED = -3.4; // idáig nyúlnak a cölöpök a víz alá
const deckLook = { layer: T.deck, tile: 1.9, grain: 'x', color: PAINT.wood };
const post = { layer: T.timber, tile: 1.4, color: 0x8b8078, sides: 7 };

// Minden épített elem: látvány és ütköző test együtt. ground(x, z): a látható terep magassága.
export function buildSolids(physics, ground) {
  const kits = new Map(), glow = new Kit(), rocks = [new GeoBuilder(), new GeoBuilder()];
  const kit = (z) => { // övezetenként külön háló, hogy a képen kívüli rész ne rajzolódjon ki
    const k = z > -46 ? 'kikoto' : z > -150 ? 'molo' : z > -300 ? 'szigetek' : 'hegy';
    if (!kits.has(k)) kits.set(k, new Kit());
    return kits.get(k);
  };
  const solid = (p, w, d, h, o = {}) => physics.add({ type: 'box', x: p.x, z: p.z, yaw: p.yaw, hx: w / 2, hz: d / 2, top: p.y0, bottom: p.y0 - h, ...o });

  PIECES.forEach((p, i) => {
    const k = kit(p.z), at = matrix(p.x, p.y0, p.z, { yaw: p.yaw });
    if (p.kind === 'quay') {
      solid(p, p.w + 2, p.len, 5);
      k.box(0, -4.6, 0, p.w + 2, 4.3, p.len, { at, layer: T.masonry, tile: 3.4, color: PAINT.stone, ao: [0.45, 1], bevel: 0.12, grain: 'y' });
      k.box(0, -0.32, 0, p.w + 2.3, 0.32, p.len + 0.3, { at, ...deckLook, color: 0xa79c8e });
      for (let z = -p.len / 2 + 2; z < p.len / 2; z += 6) for (const s of [-1, 1]) bollard(k, at, s * (p.w / 2 + 0.6), z);
    } else if (p.kind === 'pier' || p.kind === 'dock' || p.kind === 'walk' || p.kind === 'deck' || p.kind === 'look') {
      solid(p, p.w, p.len, 0.5, { noCamera: true });
      platform(k, at, p, ground);
      if (p.kind === 'walk' || p.kind === 'look') railing(k, physics, p, p.kind === 'look');
    } else if (p.kind === 'stairs') {
      physics.add({ type: 'ramp', x: p.x, z: p.z, yaw: p.yaw, hx: p.w / 2, hz: p.len / 2, topNear: p.y0, top: p.y1, bottom: p.y0 - 0.8, noCamera: true });
      stairs(k, at, p, ground);
      railing(k, physics, p);
    } else if (p.kind === 'skerry') {
      physics.add({ type: 'ramp', x: p.x, z: p.z, yaw: p.yaw, hx: p.w / 2, hz: p.len / 2, topNear: p.y0, top: p.y1, bottom: -4, slippery: true });
      slab(rocks[0], { x: p.x, z: p.z, yaw: p.yaw, w: p.w + 0.4, d: p.len + 0.4, h: 6, y0: p.y0, y1: p.y1, seed: i + 5, wet: true, taper: 1.35 });
    }
  });

  for (const h of HURDLES) { // átugrandó akadályok
    const y = Math.max(heightAt(h.x, h.z), h.y), k = kit(h.z), at = matrix(h.x, y, h.z, { yaw: h.yaw }), rand = rng(h.z | 0);
    physics.add({ type: 'box', x: h.x, z: h.z, yaw: h.yaw, hx: h.w / 2, hz: h.d / 2, top: y + h.h, bottom: y - 1, noCamera: true });
    if (h.look === 'stones') { // rakott kőfal: két sor gömbölyű kő, fölötte laposabbak
      for (let row = 0; row < 3; row++) for (let x = -h.w / 2 + 0.3; x < h.w / 2 - 0.2; x += 0.66) {
        const p = onPiece({ ...h, y0: 0, y1: 0, len: 1 }, row === 2 ? (rand() - 0.5) * 0.12 : (row - 0.5) * h.d * 0.5, x + (row === 2 ? 0.33 : 0) + rand() * 0.12);
        boulder(rocks[1], p.x, y + (row === 2 ? h.h - 0.26 : 0.16), p.z, 0.44 + rand() * 0.06, x * 3 + row + 1);
      }
    } else for (let x = -h.w / 2 + 0.55; x < h.w / 2; x += 1.12) {
      if (h.look === 'barrels') barrel(k, at, x, 0, h.h); else crate(k, at, x, 0, h.h, rand);
    }
  }

  harbour(kit(0), glow, physics);
  boathouse(kit(BOATHOUSE.z), glow, physics);
  racks(kit(-230), physics);
  for (const t of HOLMS) decorateHolm(rocks[1], kit(t.z), t, physics);
  return { kits: [...kits.values()].map((k) => k.build()), glow: glow.build(), rocks: rocks.map((r) => r.build()) };
}

function bollard(k, at, x, z) {
  k.cyl(x, 0, z, 0.17, 0.14, 0.5, { at, layer: T.timber, color: 0x4a4b50, sides: 8 });
  k.cyl(x, 0.5, z, 0.24, 0.2, 0.12, { at, layer: T.timber, color: 0x3c3d42, sides: 8 });
}

// Deszkázott járda cölöpökön: móló a vízen, vagy palló a hegyoldalon.
function platform(k, at, p, ground) {
  const L = p.len, W = p.w, sea = p.y0 < 5;
  k.box(0, -0.16, 0, W, 0.16, L, { at, ...deckLook, bevel: 0.03 });
  for (const s of [-1, 1]) k.box(s * (W / 2 - 0.35), -0.46, 0, 0.26, 0.3, L - 0.1, { at, ...post, color: 0x7b7068 });
  const n = Math.max(1, Math.round(L / 3.6));
  for (let i = 0; i <= n; i++) {
    const z = (i / n - 0.5) * (L - 0.7);
    k.box(0, -0.62, z, W - 0.2, 0.22, 0.22, { at, ...post });
    const legs = [-1, 1].map((s) => {
      const q = onPiece(p, -z, s * (W / 2 - 0.3)), low = sea ? BED : Math.max(ground(q.x, q.z), p.y0 - 16) - 0.6;
      const lean = noise(q.x, q.z) * 0.2 - 0.1;
      k.beam([s * (W / 2 - 0.3) + lean, low - p.y0, z], [s * (W / 2 - 0.3), sea && p.kind === 'pier' && i % 2 ? 0.55 : -0.1, z], 0.17, { at, ...post, r1: 0.14 });
      return low - p.y0;
    });
    const h = Math.min(-legs[0], -legs[1]);
    if (h > 1.6) k.beam([-W / 2 + 0.3, -Math.min(h, 4) + 0.3, z], [W / 2 - 0.3, -0.5, z], 0.08, { at, ...post, sides: 5 });
  }
}

function stairs(k, at, p, ground) {
  const rise = p.y1 - p.y0, n = Math.round(rise / 0.24), pitch = Math.atan2(rise, p.len);
  for (let i = 0; i < n; i++) { // a lépcsőfok teteje az ütköző rámpán fekszik
    const t = (i + 0.5) / n;
    k.box(0, rise * t - 0.12, (0.5 - t) * p.len, p.w - 0.3, 0.13, p.len / n * 0.92, { at, ...deckLook, color: i % 5 ? 0xa3947f : 0xb0a08a, bevel: 0.025 });
  }
  const slope = Math.hypot(p.len, rise);
  for (const s of [-1, 1]) k.box(s * (p.w / 2 - 0.12), rise / 2 - 0.42, 0, 0.2, 0.42, slope, { at, ...post, color: 0x857466, pitch });
  const m = Math.max(2, Math.round(p.len / 4.5));
  for (let i = 0; i <= m; i++) for (const s of [-1, 1]) {
    const t = i / m, q = onPiece(p, (t - 0.5) * (p.len - 0.5), s * (p.w / 2 - 0.12));
    const low = Math.max(ground(q.x, q.z), q.y - 15) - 0.6 - p.y0, z = (0.5 - t) * (p.len - 0.5);
    k.beam([s * (p.w / 2 - 0.12), low, z], [s * (p.w / 2 - 0.12), rise * t - 0.2, z], 0.15, { at, ...post });
    if (s < 0 && rise * t - low > 2) k.beam([-p.w / 2, Math.max(low, rise * t - 5) + 0.3, z], [p.w / 2, rise * t - 0.4, z], 0.07, { at, ...post, sides: 5 });
  }
}

// Korlát kötéllel; az ütköző teste vékony, a kamera átmehet rajta.
function railing(k, physics, p, front) {
  const n = Math.max(2, Math.round(p.len / 2.2));
  for (const s of [-1, 1]) {
    let last = null;
    for (let i = 0; i <= n; i++) {
      const q = onPiece(p, (i / n - 0.5) * (p.len - 0.3), s * (p.w / 2 - 0.12));
      k.box(q.x, q.y - 0.1, q.z, 0.15, 1.2, 0.15, { ...post, color: PAINT.white, yaw: p.yaw });
      if (last) {
        for (const h of [0.98, 0.55]) k.beam([last.x, last.y + h, last.z], [q.x, q.y + h, q.z], h > 0.6 ? 0.07 : 0.045, { ...post, color: h > 0.6 ? 0xd9d4c6 : 0xb9ae98, square: h > 0.6 });
        physics.add({ type: 'box', x: (q.x + last.x) / 2, z: (q.z + last.z) / 2, yaw: p.yaw, hx: 0.09, hz: p.len / n / 2 + 0.05, top: Math.max(q.y, last.y) + 1, bottom: Math.min(q.y, last.y) - 0.3, noCamera: true });
      }
      last = q;
    }
  }
  if (!front) return;
  const a = onPiece(p, p.len / 2 - 0.12, -p.w / 2), b = onPiece(p, p.len / 2 - 0.12, p.w / 2);
  for (const h of [0.98, 0.55]) k.beam([a.x, a.y + h, a.z], [b.x, b.y + h, b.z], 0.06, { ...post, color: 0xd9d4c6, square: true });
  const c = onPiece(p, p.len / 2 - 0.12, 0);
  physics.add({ type: 'box', x: c.x, z: c.z, yaw: p.yaw, hx: p.w / 2, hz: 0.1, top: c.y + 1.1, bottom: c.y - 0.3, noCamera: true });
}

function crate(k, at, x, z, h, rand) {
  const yaw = (rand() - 0.5) * 0.25, w = 0.98, color = [0x4c86a8, 0xc9782f, 0xb9a98b, 0x5d8f6b][Math.floor(rand() * 4)];
  const m = at.clone().multiply(matrix(x, 0, z, { yaw }));
  k.box(0, 0, 0, w, h - 0.04, w * 0.9, { at: m, layer: T.deck, tile: 1.1, color, grain: 'x', ao: [0.55, 1], bevel: 0.04 });
  for (const s of [-1, 1]) k.box(s * w * 0.46, 0, 0, 0.1, h, w * 0.94, { at: m, layer: T.timber, color, bevel: 0.02 });
}
function barrel(k, at, x, z, h, color = 0x9a7650) {
  const pts = [0.36, 0.44, 0.47, 0.44, 0.36].map((r, i) => new THREE.Vector2(r, i / 4 * h));
  k.add(new THREE.LatheGeometry([...pts, new THREE.Vector2(0, h - 0.03)], 12), { at: at.clone().multiply(matrix(x, 0, z)), layer: T.timber, tile: 1, color, uv: [2, 0.5], ao: [0.6, 1] });
  for (const t of [0.2, 0.8]) k.cyl(x, h * t - 0.04, z, 0.47, 0.47, 0.08, { at, layer: T.timber, color: 0x3b3c40, sides: 12, open: true });
}

// Rorbu: cölöpökön álló halászház. Az origó a padló közepe, az eleje a helyi +X felé néz.
function rorbu(k, glow, { x, z, y, yaw, w = 7, d = 9, h = 3.6, color = PAINT.red, stilts = true, porch = true, lit = 0.7, seed = 1 }) {
  const at = matrix(x, y, z, { yaw }), rand = rng(seed * 31), roofH = w * 0.42, trim = { at, layer: T.timber, tile: 1.4, color: PAINT.white, bevel: 0.02 };
  k.box(0, -0.35, 0, w + 0.5, 0.35, d + 0.5, { at, ...post, color: 0x6f655d });
  k.box(0, 0, 0, w, h, d, { at, layer: T.siding, tile: 2.4, grain: 'y', color, ao: [0.72, 1], bevel: 0.04 });
  const gable = [[-w / 2, 0], [w / 2, 0], [0, roofH]];
  k.add(extrude(gable, d - 0.02), { at: at.clone().multiply(matrix(0, h, 0)), layer: T.siding, tile: 2.4, grain: 'y', color, flat: true });
  const slope = Math.atan2(roofH, w / 2), len = Math.hypot(roofH, w / 2) + 0.55;
  for (const s of [-1, 1]) {
    const cx = s * (w / 4 + 0.16), cy = h + roofH / 2 - 0.12;
    k.box(cx, cy, 0, len, 0.18, d + 1.1, { at, layer: T.slate, tile: 2.6, grain: 'x', color: PAINT.slate, roll: -s * slope, bevel: 0.03 });
    for (const e of [-1, 1]) k.box(cx, cy - 0.12, e * (d / 2 + 0.5), len, 0.26, 0.09, { ...trim, roll: -s * slope });
  }
  k.box(0, h + roofH - 0.02, 0, 0.36, 0.14, d + 1.1, { at, layer: T.timber, color: 0x4b4e55 });
  k.box(w * 0.14, h + roofH - 0.7, d * 0.2, 0.75, 1.7, 0.75, { at, layer: T.masonry, tile: 1.6, color: 0xb5aaa0 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * w / 2, 0, sz * d / 2, 0.2, h, 0.2, trim);
  // Ablakok: fehér keret, osztó, meleg fény vagy sötét üveg
  const window_ = (px, py, pz, side, big = 1) => {
    const m = at.clone().multiply(matrix(px, py, pz, { yaw: side })), W = 1.05 * big, H = 1.25 * big;
    const on = rand() < lit, warm = 0.8 + rand() * 0.6;
    glow.box(0, -H / 2, 0.02, W, H, 0.05, { at: m, bevel: 0.01, color: (v, n, c) => (on ? c.setRGB(1.5 * warm, 0.78 * warm, 0.27 * warm) : c.setRGB(0.045, 0.07, 0.11)) });
    for (const s of [-1, 1]) {
      k.box(s * W / 2, -H / 2 - 0.08, 0.05, 0.14, H + 0.16, 0.14, { ...trim, at: m });
      k.box(0, s * H / 2 - 0.07, 0.05, W + 0.32, 0.14, s < 0 ? 0.22 : 0.14, { ...trim, at: m });
    }
    k.box(0, -H / 2, 0.06, 0.06, H, 0.06, { ...trim, at: m });
    k.box(0, -0.03, 0.06, W, 0.06, 0.06, { ...trim, at: m });
  };
  for (const s of [-1, 1]) for (const f of d > 8 ? [-0.3, 0.3] : [0.28]) window_(s * (w / 2), h * 0.55, f * d, s * Math.PI / 2);
  for (const s of [-1, 1]) { window_(s * 0 + w * 0.22, h * 0.55, s * d / 2, s > 0 ? 0 : Math.PI); window_(0, h + roofH * 0.36, s * d / 2, s > 0 ? 0 : Math.PI, 0.72); }
  k.box(w / 2 + 0.02, 0, 0, 0.12, 2.3, 1.25, { at, layer: T.siding, tile: 1.2, color: PAINT.white, grain: 'y' });
  k.box(w / 2 + 0.06, 0.12, 0, 0.12, 2.05, 1.0, { at, layer: T.deck, tile: 1.2, color: 0x2f5b4c, grain: 'y' });
  if (porch) k.box(w / 2 + 0.95, -0.24, 0, 1.9, 0.22, d + 0.5, { at, ...deckLook, grain: 'x' });
  if (stilts) for (let i = 0; i <= 3; i++) for (const s of [-1, 0, 1]) {
    k.beam([s * (w / 2 - 0.2), BED - y, (i / 3 - 0.5) * (d - 0.4)], [s * (w / 2 - 0.2), -0.3, (i / 3 - 0.5) * (d - 0.4)], 0.18, { at, ...post });
    if (i < 3 && s) k.beam([s * (w / 2 - 0.2), -2.2, (i / 3 - 0.5) * (d - 0.4)], [s * (w / 2 - 0.2), -0.4, ((i + 1) / 3 - 0.5) * (d - 0.4)], 0.07, { at, ...post, sides: 5 });
  }
}

// A kikötő: házsor a rakpart két oldalán, a parton és a szemközti sziklákon.
const HOUSES = [
  { x: 11.2, z: -2, yaw: Math.PI, w: 7, d: 9, seed: 1 }, { x: 11, z: -13.5, yaw: Math.PI, w: 6.4, d: 8.6, color: PAINT.ochre, seed: 2 }, { x: 10.8, z: -25, yaw: Math.PI, w: 6.8, d: 9, seed: 3 },
  { x: -11.2, z: -5, yaw: 0, w: 7, d: 9, seed: 4 }, { x: -11, z: -16, yaw: 0, w: 6.6, d: 9, seed: 5 }, { x: -10.6, z: -27, yaw: 0, w: 6.2, d: 8, color: PAINT.white, seed: 6 },
  { x: -7.5, z: -45, yaw: -0.5, w: 6.8, d: 8.6, seed: 7 }, { x: -13, z: -58, yaw: -0.2, w: 6.4, d: 8.4, color: PAINT.ochre, seed: 8 }, { x: 19.5, z: -46, yaw: 3.0, w: 7, d: 9.4, seed: 9 },
  { x: 24, z: -61, yaw: 3.0, w: 6.4, d: 8.4, seed: 10 }, { x: -25, z: -76, yaw: 0.2, w: 7, d: 10, seed: 11 }, { x: 16, z: -100, yaw: 3.4, w: 7, d: 9, seed: 12 }, { x: 24, z: -118, yaw: 3.3, w: 6.6, d: 9, color: PAINT.white, seed: 13 },
];
function harbour(k, glow, physics) {
  for (const h of HOUSES) {
    rorbu(k, glow, { y: 1.55, ...h });
    if (Math.abs(h.x) < 12 && h.z > -30) physics.add({ type: 'box', x: h.x, z: h.z, yaw: 0, hx: h.w / 2 + 0.1, hz: h.d / 2, top: 7, bottom: -3 });
  }
  const at = matrix(0, 1.5, 0), rand = rng(9);
  // hordók, ládák, hálók és egy daru a rakpart szélén
  for (const [x, z, n] of [[5.7, -1.5, 3], [-5.8, -7, 2], [5.6, -17, 2], [-5.7, -20.5, 3], [5.7, -28.5, 2]]) for (let i = 0; i < n; i++) {
    if ((i + n) % 2) barrel(k, at, x, z - i * 1.05, 1.05, i ? 0x8d6a48 : 0x3f6f8e); else { crate(k, at, x, z - i * 1.05, 0.7, rand); crate(k, matrix(0, 2.2, 0), x, z - i * 1.05, 0.62, rand); }
  }
  for (const [x, z, s] of [[-5.6, -2, 1], [5.6, -7.5, 1.1], [-5.6, -15, 0.9]]) k.add(new THREE.SphereGeometry(0.95 * s, 10, 5, 0, 6.283, 0, 1.6), { at: matrix(x, 1.45, z, { sy: 0.7 }), layer: T.net, tile: 1.5, color: x > 0 ? 0x3b7c72 : 0xb1622f });
  const c = matrix(6.1, 1.5, -31);
  k.cyl(0, 0, 0, 0.3, 0.2, 5.4, { at: c, layer: T.timber, color: PAINT.white });
  k.beam([0, 4.9, 0], [-3.4, 6.4, 0.4], 0.13, { at: c, layer: T.timber, color: PAINT.white });
  k.beam([0, 2.6, 0], [-2.2, 5.8, 0.26], 0.08, { at: c, layer: T.timber, color: 0xb5b1a5 });
  k.beam([-3.3, 6.3, 0.4], [-3.3, 3.7, 0.4], 0.025, { at: c, layer: T.timber, color: 0x33343a, sides: 4 });
  k.add(new THREE.SphereGeometry(0.5, 8, 6), { at: c.clone().multiply(matrix(-3.3, 3.3, 0.4)), layer: T.net, tile: 1, color: 0xd5813c });
  // kis piros világítótorony a kikötő bejáratánál
  const l = matrix(-34, 1.2, -108);
  k.cyl(0, -4, 0, 3.6, 2.8, 4.2, { at: l, layer: T.masonry, tile: 3, color: PAINT.stone, sides: 14 });
  k.cyl(0, 0, 0, 1.9, 1.25, 7.5, { at: l, layer: T.siding, tile: 2, color: PAINT.red, sides: 12 });
  k.cyl(0, 3, 0, 1.63, 1.43, 1.6, { at: l, layer: T.siding, tile: 2, color: PAINT.white, sides: 12 });
  k.cyl(0, 7.5, 0, 1.75, 1.75, 0.25, { at: l, layer: T.deck, color: 0xdedbd0, sides: 12 });
  glow.cyl(0, 7.75, 0, 0.8, 0.8, 1.3, { at: l, sides: 10, color: (v, n, q) => q.setRGB(2.4, 1.5, 0.6) });
  k.cyl(0, 9.05, 0, 1.2, 0.1, 1.1, { at: l, layer: T.slate, color: PAINT.dark, sides: 10 });
}

function boathouse(k, glow, physics) {
  const b = BOATHOUSE, at = matrix(b.x, b.y, b.z, { yaw: b.yaw }), wall = 0.25, h = 4.2, roofH = 2.7, W = b.w, L = b.len, door = 3.6;
  physics.add({ type: 'box', x: b.x, z: b.z, yaw: b.yaw, hx: W / 2, hz: L / 2, top: b.y, bottom: b.y - 0.5, noCamera: true });
  const side = (lx, lz, hx, hz) => { const cs = Math.cos(b.yaw), sn = Math.sin(b.yaw); physics.add({ type: 'box', x: b.x + lx * cs + lz * sn, z: b.z - lx * sn + lz * cs, yaw: b.yaw, hx, hz, top: b.y + h, bottom: b.y - 0.5, noCamera: true }); };
  k.box(0, -0.2, 0, W, 0.2, L, { at, ...deckLook });
  const red = { at, layer: T.siding, tile: 2.4, grain: 'y', color: PAINT.dark, bevel: 0.03 }, white = { at, layer: T.timber, color: PAINT.white, bevel: 0.02 };
  for (const s of [-1, 1]) {
    k.box(s * (W / 2 - wall / 2), 0, 0, wall, h, L, { ...red, ao: [0.6, 1] });
    side(s * (W / 2 - wall / 2), 0, wall / 2, L / 2);
    for (const e of [-1, 1]) { // homlokzat a nyílás két oldalán
      const w = (W - door) / 2;
      k.box(s * (door / 2 + w / 2), 0, e * (L / 2 - wall / 2), w, h, wall, red);
      side(s * (door / 2 + w / 2), e * (L / 2 - wall / 2), w / 2, wall / 2);
      k.box(s * door / 2, 0, e * (L / 2 + 0.03), 0.18, 3.5, 0.2, white);
      k.box(s * W / 2, 0, e * L / 2, 0.2, h, 0.2, white);
      // kitárt, félrecsúszott ajtószárny: ettől csak közelről látszik, hogy át lehet futni rajta
      k.box(s * (door / 2 + 0.72), 0.06, e * (L / 2 + 0.16), 1.35, 3.3, 0.1, { ...red, color: PAINT.red });
    }
    const slope = Math.atan2(roofH, W / 2), len = Math.hypot(roofH, W / 2) + 0.6;
    k.box(s * (W / 4 + 0.18), h + roofH / 2 - 0.12, 0, len, 0.18, L + 1, { at, layer: T.slate, tile: 2.6, grain: 'x', color: PAINT.slate, roll: -s * slope });
    for (let i = 0; i <= 4; i++) k.beam([s * (W / 2 - 0.3), BED - b.y, (i / 4 - 0.5) * (L - 0.5)], [s * (W / 2 - 0.3), 0, (i / 4 - 0.5) * (L - 0.5)], 0.18, { at, ...post });
  }
  for (const e of [-1, 1]) {
    k.box(0, 3.5, e * (L / 2 - wall / 2), door, h - 3.5, wall, red);
    k.box(0, 3.42, e * (L / 2 + 0.03), door + 0.3, 0.18, 0.2, white);
    k.add(extrude([[-W / 2, 0], [W / 2, 0], [0, roofH]], wall), { ...red, at: at.clone().multiply(matrix(0, h, e * (L / 2 - wall / 2))), flat: true });
  }
  for (let i = -1; i <= 1; i++) { // gerendák, rajtuk háló, köztük meleg fényű lámpák
    k.box(0, h - 0.3, i * L * 0.3, W - 0.4, 0.24, 0.24, { at, ...post });
    glow.ball(0, h - 0.62, i * L * 0.3 + 0.2, 0.2, { at, detail: 1, color: (v, n, c) => c.setRGB(2.4, 1.25, 0.4) });
  }
  for (const [x, z] of [[-2.8, -3], [2.8, 2], [-2.8, 4]]) barrel(k, at, x, z, 1);
}

// Halszárító állványok: A alakú ágasok, hosszú rudak, rajtuk száradó tőkehalak. Az út alattuk vezet át.
function racks(k, physics) {
  const p = holmById('Rack').piece, y = p.y0, half = 4.3, rand = rng(5);
  const rows = [];
  for (let i = 0; i < 5; i++) {
    const along = -1.5 + i * 2.4 - 2, q = (side, h) => { const o = onPiece({ ...p, y0: 0, y1: 0 }, along, side); return [o.x, y + h, o.z]; };
    for (const s of [-1, 1]) { // egymásnak dőlő ágasok
      const foot = q(s * half, -0.3);
      k.beam(foot, q(s * (half - 1), 7), 0.13, post);
      k.beam(q(s * (half - 2.6), 5.2), q(s * (half - 0.9), 7.1), 0.09, post);
      physics.add({ type: 'cyl', x: foot[0], z: foot[2], radius: 0.3, top: y + 2, bottom: y - 1, noCamera: true });
    }
    k.beam(q(-half + 0.5, 5.3), q(half - 0.5, 5.3), 0.09, post);
    k.beam(q(-half + 0.9, 6.8), q(half - 0.9, 6.8), 0.09, post);
    rows.push(q);
  }
  const fish = (a, b, t) => {
    const x = lerp(a[0], b[0], t), yy = lerp(a[1], b[1], t), z = lerp(a[2], b[2], t), yaw = rand() * 3.14;
    const g = new THREE.BufferGeometry(), w = 0.13, h = 0.78 + rand() * 0.22;
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, w, -h * 0.55, 0.05, -w, -h * 0.55, 0.05, 0, -h * 0.8, 0, -w, -h * 0.55, 0.05, w, -h * 0.55, 0.05, 0, 0, 0, -w, -h * 0.55, -0.05, w, -h * 0.55, -0.05, 0, -h * 0.8, 0, w, -h * 0.55, -0.05, -w, -h * 0.55, -0.05, 0, -h * 0.72, 0, w, -h, 0, -w, -h, 0, 0, -h * 0.72, 0, -w, -h, 0, w, -h, 0], 3));
    k.add(g, { at: matrix(x, yy - 0.04, z, { yaw }), layer: T.timber, tile: 0.7, color: rand() < 0.5 ? 0xc9bfa6 : 0xa9a08c, flat: true });
  };
  for (let i = 1; i < rows.length; i++) for (const [side, h] of [[-3.35, 3.9], [-3.1, 5.35], [-2.2, 5.35], [2.2, 5.35], [3.1, 5.35], [3.35, 3.9], [-2.6, 6.85], [-0.9, 6.85], [0.9, 6.85], [2.6, 6.85]]) {
    const a = rows[i - 1](side, h), b = rows[i](side, h);
    k.beam(a, b, 0.05, { ...post, sides: 5 });
    for (let t = 0.08; t < 1; t += 0.13) fish(a, b, t);
  }
}

// Kövek a szigeteken: az út mentén lapulnak, és a partvonalat tördelik.
function decorateHolm(rocks, k, t, physics) {
  const rand = rng(t.seed * 13), p = t.piece;
  for (let i = 0; i < 12; i++) {
    const a = rand() * 6.283, d = t.r * (0.62 + rand() * 0.24), x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d, r = 0.4 + rand() * 0.8;
    const cs = Math.cos(p.yaw), sn = Math.sin(p.yaw), off = [p.yaw, p.yaw + p.turn].map((q) => Math.abs((x - t.x) * Math.cos(q) - (z - t.z) * Math.sin(q)));
    if (Math.min(...off) < 4.4 + r || !(cs || sn)) continue;
    const y = heightAt(x, z);
    if (y < -99) continue;
    boulder(rocks, x, y + r * 0.15, z, r, i * 5 + t.seed);
    physics.add({ type: 'cyl', x, z, radius: r * 0.8, top: y + r * 0.7, bottom: y - 1, noCamera: true });
  }
}

// Nyitott halászcsónak; a felső lapja az ütköző test teteje, az eleje a -Z felé néz.
export function boatGeometry(p, seed) {
  const k = new Kit(), L = p.len, W = p.w, n = 12, side = [], color = [0xe6e2d6, 0x9c2417, 0x2f6076, 0xd9a23a][seed % 4];
  const at = (t) => { // t: 0 = tat, 1 = orr
    const s = t * 2 - 1, w = W / 2 * (1 - Math.abs(s) ** 4.5 * (s > 0 ? 1 : 0.55)), up = 0.3 + Math.abs(s) ** 3 * (s > 0 ? 0.42 : 0.14);
    return { z: -s * (L / 2 + 0.25), w: Math.max(0.06, w + 0.12), up };
  };
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) { // három palánksor oldalanként
    const a = at(i / n), b = at((i + 1) / n);
    [[1, 1, 0.55, 0.12], [0.94, 0.3, 0.62, -0.42], [0.7, -0.35, 0.5, -1.15]].forEach(([w0, , ,], r) => {
      const h = [[a.up, b.up], [0.02, 0.02], [-0.6, -0.6], [-1.75, -1.75]], f = [1, 0.95, 0.78, 0.35];
      const q = [[s * a.w * f[r], h[r][0], a.z], [s * b.w * f[r], h[r][1], b.z], [s * a.w * f[r + 1], h[r + 1][0], a.z], [s * b.w * f[r + 1], h[r + 1][1], b.z]];
      const g = new THREE.BufferGeometry(), o = s > 0 ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2];
      g.setAttribute('position', new THREE.Float32BufferAttribute(o.flatMap((j) => q[j]), 3));
      k.add(g, { layer: T.timber, tile: 1.6, grain: 'z', color: r === 1 ? 0xf0ece0 : r ? 0x4a3a30 : color, flat: true });
      if (!r) { // a palánk belső oldala
        const inner = g.clone(), pos = inner.attributes.position.array;
        for (let v = 0; v < pos.length; v += 9) for (let c = 0; c < 3; c++) { const x = pos[v + 3 + c]; pos[v + 3 + c] = pos[v + 6 + c]; pos[v + 6 + c] = x; }
        k.add(inner, { layer: T.timber, tile: 1.6, grain: 'z', color: 0xb0906a, flat: true });
      }
    });
    side.push([[s * a.w, a.up, a.z], [s * b.w, b.up, b.z]]);
  }
  for (const [a, b] of side) k.beam(a, b, 0.09, { layer: T.timber, color: 0xd8c9a8, sides: 5 });
  k.add(boatFloor(at, n), { layer: T.deck, tile: 1.5, grain: 'x', color: 0xc3a67c, flat: true });
  if (p.big) for (const s of [-1, 1]) for (const z of [-2.6, 2.9]) { k.box(s * 1.35, 0, z, 0.7, 0.5, 0.7, { layer: T.deck, tile: 1, color: s > 0 ? 0x4c86a8 : 0xc9782f, yaw: z }); }
  k.beam([0, -0.4, -L / 2 - 0.2], [0, 1.0, -L / 2 - 0.36], 0.11, { layer: T.timber, color: 0xe9e6dc });
  return k.build();
}
function boatFloor(at, n) {
  const pos = [];
  for (let i = 0; i < n; i++) {
    const a = at(i / n), b = at((i + 1) / n);
    pos.push(-a.w, 0, a.z, a.w, 0, a.z, -b.w, 0, b.z, a.w, 0, a.z, b.w, 0, b.z, -b.w, 0, b.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

// ---- Kapu: két fehér oszlop, gerenda, rajta üveg úszógolyók ----
const GLOW = { start: [0.12, 0.6, 0.3], checkpoint: [1.35, 0.48, 0.05], goal: [1.3, 0.12, 0.22], done: [0.08, 0.7, 0.3] };
export function createGate(place, kind, surfaces) {
  const k = new Kit(), glow = new Kit(), w = place.width / 2;
  for (const s of [-1, 1]) {
    k.box(s * w, -0.3, 0, 0.42, kind === 'start' ? 2.4 : 5.1, 0.42, { layer: T.timber, color: PAINT.white, ao: [0.6, 1] });
    k.box(s * w, 1.1, 0, 0.5, 0.5, 0.5, { layer: T.timber, color: PAINT.red });
    k.beam([s * w, 0, 1.3], [s * w, 2, 0.1], 0.1, { layer: T.timber, color: PAINT.wood });
    glow.ball(s * w, kind === 'start' ? 2.45 : 5.15, 0, 0.36, { detail: 1 });
  }
  if (kind !== 'start') {
    k.box(0, 4.35, 0, place.width + 1.4, 0.36, 0.3, { layer: T.timber, color: PAINT.white });
    k.add(tube(Array.from({ length: 11 }, (_, i) => { const t = i / 5 - 1; return [t * w, 4.3 - (1 - t * t) * 0.75, 0, 0.05]; }), 5), { layer: T.net, tile: 0.5, color: 0xcdb98c });
    for (let i = 1; i < 10; i += 2) { const t = i / 5 - 1; glow.ball(t * w, 4.05 - (1 - t * t) * 0.75, 0, 0.26, { detail: 1 }); }
  }
  return gate(place, kind, { frame: surfaces.mesh(k.build()), glow: glow.build(), colors: GLOW });
}

// Kis viharlámpás az út szélén.
export function lantern() {
  const b = new GeoBuilder();
  b.add(new THREE.CylinderGeometry(0.05, 0.07, 0.5, 5).translate(0, 0.2, 0), { color: 0x3a3632 });
  b.add(new THREE.IcosahedronGeometry(0.15, 0), { matrix: matrix(0, 0.56, 0, { sy: 1.3 }), color: (v, n, c) => c.setRGB(2.0, 0.72, 0.09) });
  b.add(new THREE.ConeGeometry(0.17, 0.16, 6), { matrix: matrix(0, 0.8, 0), color: 0x4a2a22 });
  return b.build();
}

// Lámpások a mólók, lépcsők és csónakok szélén.
export function lanternSpots() {
  const spots = [];
  for (const p of PIECES) {
    if (!['pier', 'skerry'].includes(p.kind)) continue;
    const n = Math.max(1, Math.round(p.len / 5));
    for (let i = 0; i <= n; i++) { const q = onPiece(p, (i / n - 0.5) * (p.len - 1), (i % 2 ? -1 : 1) * (p.w / 2 - 0.4)); spots.push([q.x, q.y, q.z]); }
  }
  return spots;
}
export { byKind };
