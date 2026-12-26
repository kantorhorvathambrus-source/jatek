import * as THREE from 'three';
import { Kit, extrude } from '../../gfx/kit.js';
import { GeoBuilder, matrix } from '../../gfx/geo.js';
import { rng, lerp } from '../../gfx/noise.js';
import { gate } from '../../gfx/gate.js';
import { LAYER as T, C, TOYS, WINDOWS } from './settings.js';
import { PIECES, ROOM, PIT, FOAMS, HURDLES, DRUM, TRAIN, trackAt, byKind, onPiece } from './layout.js';

const pick = (rand, list = TOYS) => list[Math.floor(rand() * list.length)];
const X = new THREE.Vector3(1, 0, 0);

// ---- Alapformák ----
// Csillag, kör, háromszög, szív, félhold: a kockák és a kapuk díszei.
const poly = (n, r, turn = 0, r2 = r) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2 + turn, q = i % 2 ? r2 : r; return [Math.cos(a) * q, Math.sin(a) * q]; });
const SHAPES = [poly(10, 1, Math.PI / 2, 0.45), poly(20, 0.85), poly(3, 1.05, Math.PI / 2), poly(4, 1.05, 0), poly(12, 0.95, 0, 0.7), poly(6, 0.95)];

// A hátlapja sosem látszik, ezért kimarad.
function front(g) {
  const p = (g.index ? g.toNonIndexed() : g).attributes.position, keep = [], [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    if (b.clone().sub(a).cross(c.clone().sub(a)).normalize().z > -0.5) keep.push(...a.toArray(), ...b.toArray(), ...c.toArray());
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
  out.computeVertexNormals();
  return out;
}
function decal(k, at, shape, size, color, depth = 0.08) {
  k.add(front(extrude(SHAPES[shape].map(([x, y]) => [x * size, y * size]), depth)), { at, layer: T.wood, tile: 3, color, flat: true });
}

// Festett fakocka mind a négy oldalán formával. y: a teteje.
function toyBlock(k, x, y, z, w, h, d, yaw, seed) {
  const rand = rng(seed * 77 + 5), color = TOYS[seed % TOYS.length], at = matrix(x, y - h, z, { yaw });
  k.box(0, 0, 0, w, h, d, { at, layer: T.wood, tile: 4, color: C.wood, bevel: 0.22, ao: [0.72, 1] });
  const edge = 0.5, face = (m, W, H, i) => {
    const o = { at: m, layer: T.wood, tile: 3, color, bevel: 0 };
    k.box(0, -H / 2, 0, W, edge, 0.14, o); k.box(0, H / 2 - edge, 0, W, edge, 0.14, o);
    k.box(-W / 2 + edge / 2, -H / 2 + edge, 0, edge, H - edge * 2, 0.14, o); k.box(W / 2 - edge / 2, -H / 2 + edge, 0, edge, H - edge * 2, 0.14, o);
    decal(k, m, (seed + i) % SHAPES.length, Math.min(W, H) * 0.27, TOYS[(seed + i + 2) % TOYS.length], 0.16);
  };
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, W = i % 2 ? d : w, off = (i % 2 ? w : d) / 2;
    face(at.clone().multiply(matrix(Math.sin(a) * off, h / 2, Math.cos(a) * off, { yaw: a })), W - 0.4, h - 0.4, i);
  }
  k.box(0, h - 0.05, 0, w - 0.9, 0.06, d - 0.9, { at, layer: T.wood, tile: 4, color: rand() < 0.5 ? C.cream : color, bevel: 0.02 });
}

// Könyv: két fedőlap, gerinc, köztük a lapok. w a gerincre merőleges méret, y: a teteje.
function book(k, x, y, z, w, h, d, yaw, color, seed = 1) {
  const at = matrix(x, y - h, z, { yaw }), t = Math.min(0.24, h * 0.16), o = { at, layer: T.cloth, tile: 1.5, color, bevel: 0.05 };
  const s = seed % 2 ? 1 : -1;
  k.box(0, 0, 0, w, t, d, o); k.box(0, h - t, 0, w, t, d, o);
  k.box(s * (w / 2 - t / 2), t * 0.5, 0, t, h - t, d, o);
  k.box(-s * 0.18, t, 0, w - 0.6, h - t * 2, d - 0.5, { at, layer: T.paper, tile: 2.2, grain: 'x', color: C.cream, ao: [0.82, 1] });
  for (const e of [-0.32, 0.32]) k.box(s * (w / 2 + 0.01), h * 0.18, e * d, 0.05, h * 0.64, 0.35, { at, layer: T.plastic, color: C.mustard, bevel: 0 });
}
// Könyvkupac a padlótól az útvonal magasságáig.
function bookStack(k, p, rand, floor = 0) {
  let y = p.y0, i = 0;
  while (y > floor + 0.2) {
    const h = Math.min(y - floor, i ? 1.2 + rand() * 1.1 : 1.15), left = y - floor - h, H = left < 0.7 ? y - floor : h;
    const grow = i ? 0.6 + rand() * 1.6 : 0, side = p.len > p.w * 1.1; // a gerinc a hosszabb oldalon fut
    const a = p.yaw + (i ? (rand() - 0.5) * 0.16 : 0), w = p.w + grow, l = p.len + grow * 0.5;
    book(k, p.x, y, p.z, side ? w : w, H, l, a, TOYS[(p.id + i * 2 + 1) % TOYS.length], p.id + i);
    y -= H; i++;
  }
}

// Játékdob: a teteje rugalmas; a kávák közt cikcakkos zsinór fut.
function drum(k, x, y, z, r, h, color, floor = 0) {
  const at = matrix(x, floor, z);
  h = y - floor;
  k.cyl(0, 0, 0, r * 0.97, r * 0.97, h - 0.05, { at, layer: T.wood, tile: 4, color, sides: 26, ao: [0.7, 1] });
  for (const q of [0, h - 0.75]) k.cyl(0, q, 0, r * 1.04, r * 1.04, 0.6, { at, layer: T.wood, tile: 3, color: C.wood, sides: 26 });
  k.cyl(0, h - 0.12, 0, r, r * 0.99, 0.12, { at, layer: T.cloth, tile: 2.6, color: C.white, sides: 26 });
  k.cyl(0, h - 0.03, 0, r * 0.62, r * 0.62, 0.05, { at, layer: T.cloth, tile: 2.6, color: C.coral, sides: 26 });
  k.cyl(0, h - 0.02, 0, r * 0.36, r * 0.36, 0.06, { at, layer: T.cloth, tile: 2.6, color: C.mustard, sides: 22 });
  const n = 9;
  if (h > 1.8) for (let i = 0; i < n * 2; i++) {
    const a = i / n * Math.PI, b = (i + 1) / n * Math.PI, u = i % 2;
    k.beam([Math.cos(a) * r * 1.03, u ? 0.5 : h - 0.7, Math.sin(a) * r * 1.03], [Math.cos(b) * r * 1.03, u ? h - 0.7 : 0.5, Math.sin(b) * r * 1.03], 0.09, { at, layer: T.cloth, color: C.cream, sides: 5 });
  }
}

// Ceruza két pont között: hatszögletű test, fahegy, grafit, radír.
export function pencil(k, a, b, r, color) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), at = (t) => A.clone().lerp(B, t).toArray();
  const o = { layer: T.wood, tile: 2.5, flat: true };
  k.beam(at(0), at(0.045), r * 0.92, { ...o, layer: T.plastic, color: 0xf0a0a4, sides: 8 });
  k.beam(at(0.04), at(0.085), r * 1.05, { ...o, layer: T.plastic, color: 0xb9bcc4, sides: 8 });
  k.beam(at(0.08), at(0.87), r, { ...o, color, sides: 6 });
  k.beam(at(0.868), at(0.97), r * 0.98, { ...o, color: 0xe9c795, r1: r * 0.3, sides: 6 });
  k.beam(at(0.965), at(1), r * 0.32, { ...o, layer: T.plastic, color: 0x33333c, r1: 0.02, sides: 6 });
}

// ---- Az útvonal elemei: látvány és ütköző test együtt ----
export function buildSolids(physics) {
  const kits = new Map(), glow = new Kit(), rand = rng(31);
  const kit = (z) => { // övezetenként külön háló, hogy a képen kívüli rész ne rajzolódjon ki
    const q = z > 26 ? 'rajt' : z > -62 ? 'konyvek' : z > -150 ? 'csuszda' : z > -232 ? 'vonat' : 'polc';
    if (!kits.has(q)) kits.set(q, new Kit());
    return kits.get(q);
  };
  const solid = (p, h, o = {}) => physics.add({ type: 'box', x: p.x, z: p.z, yaw: p.yaw, hx: p.w / 2, hz: p.len / 2, top: p.y0, bottom: p.y0 - h, ...o });

  PIECES.forEach((p, i) => {
    const k = kit(p.z), at = matrix(p.x, 0, p.z, { yaw: p.yaw });
    if (p.kind === 'lid') {
      solid(p, 3);
      k.box(0, 0, 0, p.w - 0.6, p.y0 - 0.5, p.len - 0.6, { at, layer: T.wood, tile: 5, color: C.teal, bevel: 0.15 });
      k.box(0, p.y0 - 0.55, 0, p.w, 0.55, p.len, { at, layer: T.wood, tile: 5, color: C.wood, bevel: 0.16, grain: 'z' });
      for (const s of [-1, 1]) k.box(s * (p.w / 2 - 1.3), p.y0 - 0.02, 0, 0.7, 0.05, p.len - 1, { at, layer: T.wood, color: C.coral, bevel: 0.02 });
    } else if (p.kind === 'block') {
      solid(p, p.y0);
      let y = p.y0;
      for (let n = 0; y > 0.3; n++) { // a kockák egymáson állnak
        const h = y > 5.6 ? 3.6 : y;
        toyBlock(k, p.x + (n ? (rand() - 0.5) * 0.8 : 0), y, p.z, p.w, h, p.len, p.yaw + (n ? (rand() - 0.5) * 0.2 : 0), p.id + n * 3);
        y -= h;
      }
    } else if (p.kind === 'book') {
      const floor = p.onShelf ? byKind('shelf')[2].y0 : 0;
      solid(p, p.y0 - floor);
      bookStack(k, p, rand, floor);
    } else if (p.kind === 'pit') pit(k, physics, p);
    else if (p.kind === 'foam') {
      solid(p, p.y0);
      for (let y = p.y0, n = 0; y > 0.2; n++) { const h = Math.min(y, n ? 2.6 : STEP_H); k.box(0, y - h, 0, p.w, h, p.len + 0.02, { at, layer: T.plastic, tile: 4, color: [C.sky, C.coral, C.mustard, C.mint, C.lilac][(p.id + n) % 5], bevel: 0.2, ao: [0.86, 1] }); y -= h; }
    } else if (p.kind === 'tower') {
      solid(p, 0.6);
      k.box(0, p.y0 - 0.5, 0, p.w, 0.5, p.len, { at, layer: T.wood, tile: 4, color: C.wood, grain: 'x', bevel: 0.12 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        k.cyl(sx * (p.w / 2 - 0.4), 0, sz * (p.len / 2 - 0.4), 0.55, 0.55, p.y0 + 5.2, { at, layer: T.plastic, color: C.teal, sides: 12 });
        k.ball(sx * (p.w / 2 - 0.4), p.y0 + 5.6, sz * (p.len / 2 - 0.4), 0.95, { at, layer: T.plastic, color: C.mustard });
      }
      for (const s of [-1, 1]) {
        k.box(s * (p.w / 2 - 0.35), p.y0 + 0.5, 0, 0.35, 1.1, p.len - 1.2, { at, layer: T.wood, tile: 3, color: C.coral, bevel: 0.12 });
        const q = onPiece(p, 0, s * (p.w / 2 - 0.3));
        physics.add({ type: 'box', x: q.x, z: q.z, yaw: p.yaw, hx: 0.25, hz: p.len / 2, top: p.y0 + 1.6, bottom: p.y0 - 0.5, noCamera: true });
      }
    } else if (p.kind === 'slide') chuteRun(k, physics, p);
    else if (p.kind === 'chute') chuteTurn(k, physics, p);
    else if (p.kind === 'cushion') {
      solid(p, p.y0);
      k.box(0, 0, 0, p.w, p.y0, p.len, { at, layer: T.cloth, tile: 3, color: C.lilac, bevel: 0.75, ao: [0.7, 1] });
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.ball(sx * (p.w / 2 - 0.25), p.y0 / 2, sz * (p.len / 2 - 0.25), 0.7, { at, layer: T.plush, color: C.mustard });
      for (let s = -1; s <= 1; s++) k.box(s * 3, p.y0 - 0.02, 0, 0.9, 0.05, p.len - 2, { at, layer: T.cloth, tile: 3, color: C.cream, bevel: 0.02 });
    } else if (p.kind === 'tramp') {
      const floor = p.id === 3 ? byKind('shelf')[3].y0 - 6 : 0;
      physics.add({ type: 'cyl', x: p.x, z: p.z, radius: p.len / 2 + 0.25, top: p.y0, bottom: Math.max(floor, p.y0 - 6), bounce: p.bounce });
      drum(k, p.x, p.y0, p.z, p.len / 2 + 0.2, 0, TOYS[(p.id * 2) % 6], p.id === 3 ? p.y0 - 3.2 : 0);
    } else if (p.kind === 'disc') {
      physics.add({ type: 'cyl', x: p.x, z: p.z, radius: p.r, top: p.y0, bottom: 0 });
      const a2 = matrix(p.x, 0, p.z), col = [C.coral, C.teal, C.navy][p.id];
      k.cyl(0, 0, 0, p.r * 0.8, p.r * 0.93, p.y0 - 0.9, { at: a2, layer: T.wood, tile: 5, color: col, sides: 30, ao: [0.65, 1] });
      k.cyl(0, p.y0 - 0.95, 0, p.r, p.r, 0.94, { at: a2, layer: T.wood, tile: 5, color: C.wood, sides: 30 });
      [[0.93, C.cream], [0.72, col], [0.5, C.cream], [0.28, C.mustard]].forEach(([q, color], n) => k.cyl(0, p.y0 - 0.02, 0, p.r * q, p.r * q, 0.03 + n * 0.012, { at: a2, layer: T.wood, tile: 5, color, sides: 30 }));
      for (let n = 0; n < 12; n++) k.ball(Math.cos(n * 0.5236) * p.r * 0.95, p.y0 - 2, Math.sin(n * 0.5236) * p.r * 0.95, 0.42, { at: a2, layer: T.plastic, color: n % 2 ? C.mustard : C.cream, detail: 1 });
    } else if (p.kind === 'station') station(k, physics, p, solid);
    else if (p.kind === 'ruler') ruler(k, physics, p);
  });

  for (const f of FOAMS) { // szivacshengerek és tömbök a labdák közt
    const at = matrix(f.x, f.y, f.z, { yaw: f.yaw }), k = kit(f.z);
    physics.add({ type: 'box', x: f.x, z: f.z, yaw: f.yaw, hx: f.w / 2, hz: f.d / 2, top: f.y + f.h, bottom: f.y, noCamera: true });
    k.box(0, 0, 0, f.w, f.h, f.d, { at, layer: T.plastic, tile: 4, color: [C.coral, C.teal, C.navy][f.id], bevel: 0.28 });
    for (const s of [-0.3, 0.3]) k.box(s * f.w, -0.01, 0, 0.8, f.h + 0.03, f.d + 0.03, { at, layer: T.plastic, tile: 4, color: C.cream, bevel: 0.28 });
  }
  for (const h of HURDLES) { // keresztben fekvő ceruzák
    physics.add({ type: 'box', x: h.x, z: h.z, yaw: h.yaw, hx: h.w / 2, hz: h.d / 2, top: h.y + h.h, bottom: h.y - 0.2, noCamera: true });
    const a = onPiece({ ...h, y0: h.y, y1: h.y, len: 1 }, 0, -h.w / 2 - 0.4), b = onPiece({ ...h, y0: h.y, y1: h.y, len: 1 }, 0, h.w / 2 + 0.6);
    pencil(kit(h.z), [a.x, h.y + h.h / 2, a.z], [b.x, h.y + h.h / 2, b.z], h.h / 2, pick(rand, [C.coral, C.teal, C.navy]));
  }
  { // a rejtett dob
    physics.add({ type: 'box', x: DRUM.x, z: DRUM.z, yaw: DRUM.yaw, hx: DRUM.w / 2, hz: DRUM.size / 2, top: DRUM.y, bottom: 0, bounce: DRUM.bounce });
    drum(kit(DRUM.z), DRUM.x, DRUM.y, DRUM.z, DRUM.w / 2, 0, C.navy);
  }
  shelves(kit(-255), physics, rand);
  track(kit(-200));
  const room = new Kit(), toys = Array.from({ length: 6 }, () => new Kit());
  roomShell(room, glow);
  furniture((x, z) => toys[(z > 0 ? 0 : z > -110 ? 1 : 2) * 2 + (x > 10 ? 1 : 0)], rand); // hat darabban, a képen kívülieket nem rajzolja ki
  return { kits: [...kits.values()].map((k) => k.build()), room: room.build(), toys: toys.filter((t) => !t.empty).map((t) => t.build()), glow: glow.build() };
}
const STEP_H = 1.6, BODY = 2.2; // BODY: a kocsik magassága a kerekektől a tetőig

function pit(k, physics, p) {
  const at = matrix(p.x, 0, p.z, { yaw: p.yaw }), W = p.w, L = p.len, top = p.y0 + 1.7, t = 1.1;
  physics.add({ type: 'box', x: p.x, z: p.z, yaw: p.yaw, hx: W / 2 + 1, hz: L / 2 + 0.7, top: p.y0, bottom: 0, slippery: true });
  k.box(0, 0, 0, W + 0.4, p.y0, L + 1, { at, layer: T.wood, tile: 5, color: C.cream, bevel: 0.1 });
  for (const s of [-1, 1]) {
    k.box(s * (W / 2 + t / 2), 0, 0, t, top, L + 2, { at, layer: T.plastic, tile: 5, color: s > 0 ? C.sky : C.mint, bevel: 0.35, ao: [0.75, 1] });
    k.cyl(s * (W / 2 + t / 2), top + 0.1, L / 2 + 1, 0.8, 0.8, L + 2, { at: at.clone().multiply(matrix(0, 0, 0)), layer: T.plastic, color: C.coral, pitch: -Math.PI / 2, sides: 12 });
    const q = onPiece(p, 0, s * (W / 2 + t / 2));
    physics.add({ type: 'box', x: q.x, z: q.z, yaw: p.yaw, hx: t / 2 + 0.1, hz: L / 2 + 1, top: top + 0.6, bottom: 0, noCamera: true });
    for (let i = -2; i <= 2; i++) decal(k, at.clone().multiply(matrix(s * (W / 2 + t), p.y0 * 0.5 + 0.6, i * 5.2, { yaw: s * Math.PI / 2 })), (i + 7) % 6, 1.5, TOYS[(i + 7) % 6], 0.2);
  }
}

// Csúszda: homorú műanyag vályú, két oldalt magas peremmel.
const RIB = [[-1, 1.15], [-0.93, 1.2], [-0.86, 0.75], [-0.74, 0.22], [-0.5, 0.0], [0, -0.02], [0.5, 0.0], [0.74, 0.22], [0.86, 0.75], [0.93, 1.2], [1, 1.15]];
function gutter(k, rows, color) { // rows: { p: hely, side: jobbra mutató egységvektor }
  const pos = [], n = RIB.length;
  const at = (r, j, low) => { const [s, h] = RIB[j]; return [r.p.x + r.side.x * s * r.half, r.p.y + (low ? Math.min(h, 0.9) - 0.34 : h), r.p.z + r.side.z * s * r.half]; };
  for (let i = 1; i < rows.length; i++) for (let j = 1; j < n; j++) for (const low of [false, true]) {
    const a = at(rows[i - 1], j - 1, low), b = at(rows[i - 1], j, low), c = at(rows[i], j - 1, low), d = at(rows[i], j, low);
    pos.push(...(low ? [a, c, b, b, c, d] : [a, b, c, b, d, c]).flat());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  smooth(g);
  k.add(g, { layer: T.plastic, tile: 5, color });
}
// Az egybeeső pontok normálisait átlagolja: a felület íve sima lesz.
function smooth(g) {
  const p = g.attributes.position, n = g.attributes.normal, sum = new Map(), key = (i) => `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
  for (let i = 0; i < p.count; i++) { const v = sum.get(key(i)) ?? sum.set(key(i), new THREE.Vector3()).get(key(i)); v.x += n.getX(i); v.y += n.getY(i); v.z += n.getZ(i); }
  for (let i = 0; i < p.count; i++) { const v = sum.get(key(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
}
const row = (p, along, half) => { const q = onPiece(p, along); return { p: q, side: { x: Math.cos(p.yaw), z: -Math.sin(p.yaw) }, half }; };
function chuteRun(k, physics, p) {
  const half = p.w / 2 + 0.35;
  physics.add({ type: 'ramp', x: p.x, z: p.z, yaw: p.yaw, hx: p.w / 2, hz: p.len / 2, topNear: p.y0, top: p.y1, bottom: p.y1 - 0.6, slippery: true, noCamera: true });
  gutter(k, Array.from({ length: 9 }, (_, i) => row(p, (i / 8 - 0.5) * (p.len + 0.1), half)), C.coral);
  for (let i = 0; i < 6; i++) { const q = onPiece(p, (i / 5 - 0.5) * (p.len - 3)); k.box(q.x, q.y + 0.01, q.z, p.w * 0.5, 0.03, 0.5, { layer: T.plastic, color: C.mustard, yaw: p.yaw, pitch: Math.atan2(p.y1 - p.y0, p.len), bevel: 0.01 }); }
  for (const s of [-1, 1]) {
    const m = 5; // a perem ütközője lépcsőzve követi a lejtőt
    for (let i = 0; i < m; i++) { const q = onPiece(p, ((i + 0.5) / m - 0.5) * p.len, s * (p.w / 2 + 0.1)); physics.add({ type: 'box', x: q.x, z: q.z, yaw: p.yaw, hx: 0.25, hz: p.len / m / 2 + 0.05, top: q.y + 1.7, bottom: q.y - 1.4, noCamera: true }); }
    for (const a of [-0.3, 0.3]) { const q = onPiece(p, a * p.len, s * p.w * 0.42); k.cyl(q.x, 0, q.z, 0.42, 0.42, q.y, { layer: T.plastic, color: C.teal, sides: 10 }); }
  }
}
function chuteTurn(k, physics, p) {
  const n = 8, out = p.yaw + p.turn, half = byKind('slide')[0].w / 2 + 0.35, rows = [];
  physics.add({ type: 'cyl', x: p.x, z: p.z, radius: p.size / 2 + 0.6, top: p.y0, bottom: p.y0 - 0.6, slippery: true, noCamera: true });
  for (let i = 0; i <= n; i++) { // ív a be- és a kilépés között
    const t = i / n, s = p.size / 2 + 0.05, u = 1 - t, a = p.yaw + p.turn * t;
    const A = [p.x + Math.sin(p.yaw) * s, p.z + Math.cos(p.yaw) * s], B = [p.x - Math.sin(out) * s, p.z - Math.cos(out) * s];
    rows.push({ p: { x: u * u * A[0] + 2 * u * t * p.x + t * t * B[0], y: p.y0, z: u * u * A[1] + 2 * u * t * p.z + t * t * B[1] }, side: { x: Math.cos(a), z: -Math.sin(a) }, half });
  }
  gutter(k, rows, C.coral);
  k.cyl(p.x, p.y0 - 0.5, p.z, p.size / 2 + 0.5, p.size / 2 + 0.6, 0.42, { layer: T.plastic, tile: 5, color: C.mustard, sides: 24 });
  k.cyl(p.x, 0, p.z, 1.6, 1.2, p.y0 - 0.5, { layer: T.plastic, color: C.teal, sides: 14 });
  const side = p.turn < 0 ? -1 : 1; // a külső íven fal tartja bent a karaktert
  for (let i = 1; i < n; i++) { const r = rows[i], a = p.yaw + p.turn * i / n; physics.add({ type: 'box', x: r.p.x + r.side.x * side * (half + 0.1), z: r.p.z + r.side.z * side * (half + 0.1), yaw: a, hx: 0.25, hz: 0.85, top: p.y0 + 1.7, bottom: p.y0 - 0.5, noCamera: true }); }
}

function station(k, physics, p, solid) {
  solid(p, 0.35, { noCamera: true });
  const at = matrix(p.x, 0, p.z, { yaw: p.yaw }), y = p.y0, L = p.len, W = p.w;
  k.box(0, y - 0.34, 0, W, 0.34, L, { at, layer: T.wood, tile: 4, color: C.wood, grain: 'x', bevel: 0.1 });
  for (const e of [-1, 1]) if (!p.corner) k.box(0, y - 0.01, e * (L / 2 - 0.45), W, 0.05, 0.55, { at, layer: T.wood, color: C.coral, bevel: 0.01 });
  // Lábak csak a jobb oldalon: a bal alatt kanyarodik a vonat.
  for (const z of p.corner ? [-0.2, 0.2] : [-0.42, 0.42]) {
    k.box(W / 2 - 0.5, 0, z * L, 0.9, y - 0.34, 0.9, { at, layer: T.wood, tile: 3, color: C.teal, bevel: 0.15 });
    k.beam([W / 2 - 0.6, y - 3, z * L], [W / 2 - 3.2, y - 0.4, z * L], 0.3, { at, layer: T.wood, color: C.teal, square: true });
  }
  if (p.id === 0) { // jelzőtábla és padlócsíkok az induló oldalon
    k.cyl(W / 2 - 0.5, y, -L / 2 + 1, 0.16, 0.16, 4.4, { at, layer: T.plastic, color: C.navy });
    k.cyl(W / 2 - 0.5, y + 4.9, -L / 2 + 1.2, 0.95, 0.95, 0.24, { at, layer: T.plastic, color: C.coral, pitch: Math.PI / 2, sides: 20 });
    k.cyl(W / 2 - 0.5, y + 4.9, -L / 2 + 1.28, 0.6, 0.6, 0.24, { at, layer: T.plastic, color: C.white, pitch: Math.PI / 2, sides: 20 });
  }
}

function ruler(k, physics, p) {
  physics.add({ type: 'ramp', x: p.x, z: p.z, yaw: p.yaw, hx: p.w / 2, hz: p.len / 2, topNear: p.y0, top: p.y1, bottom: p.y0 - 0.5, noCamera: true });
  const rise = p.y1 - p.y0, pitch = Math.atan2(rise, p.len), S = Math.hypot(rise, p.len);
  const at = matrix(p.x, (p.y0 + p.y1) / 2, p.z, { yaw: p.yaw, pitch });
  k.box(0, -0.32, 0, p.w + 0.3, 0.32, S + 1.2, { at, layer: T.wood, tile: 4, color: 0xf2c76a, grain: 'z', bevel: 0.08 });
  for (let i = 0; i <= 40; i++) { const long = i % 5 === 0; k.box(-p.w / 2 + (long ? 0.85 : 0.5), -0.01, (0.5 - i / 40) * (S - 0.8), long ? 1.5 : 0.85, 0.03, 0.12, { at, layer: T.plastic, color: C.dark, bevel: 0 }); }
  k.box(p.w / 2 - 0.4, -0.01, 0, 0.22, 0.03, S - 0.6, { at, layer: T.plastic, color: C.coral, bevel: 0.005 });
  const q = onPiece(p, 2.5); // egy gyurmásdoboz támasztja alá
  k.cyl(q.x, 0, q.z, 2.1, 2.1, q.y - 0.6, { layer: T.plastic, tile: 5, color: C.lilac, sides: 20 });
  k.cyl(q.x, q.y - 1.7, q.z, 2.3, 2.3, 1.05, { layer: T.plastic, tile: 5, color: C.white, sides: 20 });
}

// ---- Polcok a hátsó falnál: az út a lépcsősen emelkedő rekeszek tetején vezet ----
function shelves(k, physics, rand) {
  const wood = { layer: T.wood, tile: 7, color: 0xe8c08a }, back = ROOM.z0;
  const board = (x0, x1, y, front, o = {}) => k.box((x0 + x1) / 2, y - 0.6, (back + front) / 2, x1 - x0, 0.6, front - back, { ...wood, grain: 'x', bevel: 0.1, ...o });
  const units = [];
  for (const p of byKind('shelf')) {
    physics.add({ type: 'box', x: p.x, z: p.z, yaw: p.yaw, hx: p.w / 2, hz: p.len / 2, top: p.y0, bottom: p.y0 - 0.6, noCamera: true });
    const along = Math.abs(Math.sin(p.yaw)) > 0.9, x0 = p.x - (along ? p.len / 2 : 7), x1 = p.x + (along ? p.len / 2 : 7);
    const last = units.at(-1);
    if (last && Math.abs(last.y - p.y0) < 0.1) last.x0 = Math.min(last.x0, x0); else units.push({ x0, x1, y: p.y0, z: p.z });
  }
  units.forEach((u, n) => {
    const front = u.z + 5.7, w = u.x1 - u.x0, cols = Math.max(1, Math.round(w / 9)), rows = Math.max(1, Math.round(u.y / 6));
    board(u.x0 - 0.35, u.x1 + 0.35, u.y, front);
    for (let i = 0; i <= cols; i++) k.box(lerp(u.x0, u.x1, i / cols), 0, (back + front) / 2 - 0.1, 0.6, u.y - 0.6, front - back - 0.2, { ...wood, bevel: 0.08 });
    for (let j = 0; j < rows; j++) {
      const y0 = 0.6 + j * (u.y - 0.6) / rows, h = (u.y - 0.6) / rows - 0.6;
      board(u.x0, u.x1, y0, front - 0.2);
      for (let i = 0; i < cols; i++) fill(k, rand, lerp(u.x0, u.x1, i / cols) + 0.4, w / cols - 0.8, y0, h, front - 1.6, n + i + j);
    }
    // az érkező felé néző oldalon festett minta; a legfelső szint alatt felfelé mutató nyíl
    const side = matrix(u.x1 + 0.31, u.y - 3, u.z, { yaw: Math.PI / 2 });
    if (n === units.length - 1) for (let i = 0; i < 3; i++) decal(k, side.clone().multiply(matrix(0, -i * 1.9 + 0.3, 0)), 2, 1.5 - i * 0.2, [C.coral, C.mustard, C.teal][i], 0.12);
    else for (const s of [-1, 0, 1]) decal(k, side.clone().multiply(matrix(s * 3.2, 0, 0)), s ? 1 : 0, s ? 0.8 : 1.5, s ? C.cream : C.coral, 0.12);
    k.box((u.x0 + u.x1) / 2, 0, back + 0.2, w, u.y, 0.3, { ...wood, color: 0xb88f5f, bevel: 0.02 });
    // a járófelület mögött, a falnál könyvek sorakoznak
    for (let x = u.x0 + 0.8; x < u.x1 - 1.6;) {
      const t = 0.8 + rand() * 0.9, h = 4.2 + rand() * 3;
      k.box(x + t / 2, u.y, back + 1.25, t, h, 1.9, { layer: T.cloth, tile: 1.5, color: pick(rand), bevel: 0, roll: rand() < 0.1 ? -0.06 : 0 });
      k.box(x + t / 2, u.y + h * 0.68, back + 2.21, t * 0.7, 0.7, 0.05, { layer: T.plastic, color: C.cream, bevel: 0 });
      x += t + 0.04;
    }
  });
  // a többi polc fölöttük és mellettük: csak látvány, a méret érzékeltetéséhez
  for (const [x0, x1, y, h] of [[ROOM.x0 + 3, -62, 30, 58], [84, ROOM.x1 - 3, 26, 62]]) tallCase(k, rand, x0, x1, h, back + 9);
}
// Egy rekesz tartalma: könyvek, kocka, labda vagy doboz.
function fill(k, rand, x, w, y, h, front, seed) {
  const kind = seed % 4, z = front - 1.6;
  if (kind === 0) for (let u = 0.2; u < w - 1.2;) { const t = 0.7 + rand() * 0.8, H = h * (0.62 + rand() * 0.3); k.box(x + u + t / 2, y, z, t, H, 3, { layer: T.cloth, tile: 1.5, color: pick(rand), bevel: 0 }); u += t + 0.03; }
  else if (kind === 1) { const s = Math.min(h * 0.7, w * 0.45); toyBlock(k, x + w * 0.32, y + s, z, s, s, s, 0.3, seed); k.ball(x + w * 0.75, y + h * 0.3, z, h * 0.3, { layer: T.plastic, tile: 3, color: pick(rand), detail: 2 }); }
  else if (kind === 2) { k.box(x + w / 2, y, z - 0.6, w * 0.84, h * 0.72, 4, { layer: T.cloth, tile: 3, color: pick(rand, [C.sky, C.mint, C.lilac]), bevel: 0 }); k.box(x + w / 2, y + h * 0.36, z + 1.45, w * 0.3, 0.7, 0.1, { layer: T.wood, color: C.wood, bevel: 0 }); }
  else { const n = Math.floor(w / 2.6); for (let i = 0; i < n; i++) { const H = h * (0.35 + (i % 3) * 0.15); k.cyl(x + 1.3 + i * w / n, y, z, 1, 1, H, { layer: T.wood, tile: 3, color: pick(rand), sides: 14 }); k.ball(x + 1.3 + i * w / n, y + H + 0.7, z, 0.85, { layer: T.wood, color: C.wood, detail: 1 }); } }
}
function tallCase(k, rand, x0, x1, H, front, z = (ROOM.z0 + front) / 2) {
  const wood = { layer: T.wood, tile: 9, color: 0xdfb27a }, w = x1 - x0, cols = Math.round(w / 13), rows = Math.round(H / 11), d = front - ROOM.z0;
  for (let i = 0; i <= cols; i++) k.box(lerp(x0, x1, i / cols), 0, z, 0.9, H, d, { ...wood, bevel: 0 });
  for (let j = 0; j <= rows; j++) k.box((x0 + x1) / 2, j * H / rows - (j ? 0.45 : 0), z, w + 1, 0.9, d, { ...wood, grain: 'x', bevel: 0 });
  k.box((x0 + x1) / 2, 0, ROOM.z0 + 0.3, w, H, 0.4, { ...wood, color: 0xb88f5f });
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) fill(k, rand, lerp(x0, x1, i / cols) + 0.7, w / cols - 1.4, j * H / rows + 0.6, H / rows - 1.4, front, Math.floor(rand() * 4));
}

// ---- Vonatpálya: fahíd talpfákkal és két sínnel ----
function track(k) {
  const n = 56, y = TRAIN.y - BODY - 0.95;
  for (let i = 0; i < n; i++) {
    const q = trackAt(i / n * TRAIN.length), at = matrix(q.x, y, q.z, { yaw: q.yaw }), len = TRAIN.length / n;
    k.box(0, -0.4, 0, 4.6, 0.4, len + 0.5, { at, layer: T.wood, tile: 4, color: C.wood, grain: 'z', bevel: 0.08 });
    k.box(0, 0, 0, 3.9, 0.16, 0.6, { at, layer: T.wood, tile: 3, color: C.oak, bevel: 0 });
    for (const s of [-1, 1]) k.box(s * 1.35, 0.12, 0, 0.26, 0.24, len + 0.45, { at, layer: T.plastic, color: 0x8d94a3, bevel: 0 });
    if (i % 4 === 0) toyBlock(k, q.x, y - 0.4, q.z, 2.9, y - 0.4, 2.9, q.yaw, i / 4 | 0);
  }
}
// Kocsi: dobozvagon, a teteje a járófelület; engine = igaz: mozdony végigfutó tetővel. Az origó a tető közepe.
export function wagon(engine) {
  const k = new Kit(), L = TRAIN.spacing - 0.3, W = TRAIN.w, B = W - 1.5, low = -BODY, wood = { layer: T.wood, tile: 3.4 };
  k.box(0, -0.32, 0, W, 0.32, L, { ...wood, color: engine ? C.coral : 0xffffff, grain: 'x', bevel: 0.12 });
  k.box(0, -0.02, 0, W - 0.9, 0.05, L - 0.8, { ...wood, color: C.cream, grain: 'x', bevel: 0.02 });
  k.box(0, low, 0, B + 0.5, 0.3, L, { ...wood, color: C.oak, bevel: 0.06 });
  k.box(0, low + 0.05, L / 2 + 0.05, 0.5, 0.22, 0.6, { layer: T.plastic, color: C.dark });
  for (const s of [-1, 1]) for (const z of [-1, 1]) {
    k.cyl(s * 1.75 - 0.18, low + 0.05, z * L * 0.28, 0.6, 0.6, 0.36, { ...wood, tile: 2, color: C.mustard, roll: -Math.PI / 2, sides: 16 });
    k.cyl(s * 1.75 - 0.24, low + 0.05, z * L * 0.28, 0.22, 0.22, 0.48, { layer: T.plastic, color: C.navy, roll: -Math.PI / 2, sides: 10 });
  }
  if (!engine) {
    k.box(0, low + 0.3, 0, B, BODY - 0.6, L - 0.4, { ...wood, color: 0xffffff, bevel: 0.1, ao: [0.8, 1] });
    for (const s of [-1, 1]) for (const z of [-1.3, 0, 1.3]) k.box(s * B / 2, low + 0.75, z, 0.08, 0.62, 0.8, { ...wood, color: C.cream, bevel: 0.03 });
  } else {
    k.box(0, low + 0.3, 1.1, B, BODY - 0.6, 2, { ...wood, color: C.navy, bevel: 0.1 });
    k.cyl(0, low + 0.95, 0.2, 0.72, 0.72, 2.3, { ...wood, color: C.coral, pitch: -Math.PI / 2, sides: 18 });
    k.cyl(0, low + 0.95, -2.05, 0.44, 0.44, 0.16, { layer: T.plastic, color: C.cream, pitch: -Math.PI / 2, sides: 16 });
    k.cyl(0, low + 1.5, -1.4, 0.24, 0.34, BODY - 1.7, { layer: T.plastic, color: C.navy, sides: 12 });
    for (const s of [-1, 1]) k.box(s * (B / 2), low + 0.3, -2.1, 0.22, BODY - 0.6, 0.22, { ...wood, color: C.mustard, bevel: 0.04 });
  }
  return k.build();
}

// ---- A szoba: padló, falak, ablakok, bútorok ----
function roomShell(k, glow) {
  const R = ROOM, W = R.x1 - R.x0, D = R.z1 - R.z0, cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
  const plane = (w, h, at, o) => k.add(new THREE.PlaneGeometry(w, h), { at, ...o });
  plane(W, D, matrix(cx, 0, cz, { pitch: -Math.PI / 2 }), { layer: T.floor, tile: 15, color: 0xd39a62 });
  plane(W, D, matrix(cx, R.h, cz, { pitch: Math.PI / 2 }), { layer: T.plastic, tile: 40, color: C.white });
  const wall = { layer: T.plastic, tile: 30 }, low = 13, tone = 0x9ad4da, wains = 0xfff3dd;
  const sides = [[W, matrix(cx, 0, R.z0)], [W, matrix(cx, 0, R.z1, { yaw: Math.PI })], [D, matrix(R.x1, 0, cz, { yaw: -Math.PI / 2 })]];
  for (const [w, m] of sides) {
    plane(w, R.h - low, m.clone().multiply(matrix(0, (R.h + low) / 2, 0)), { ...wall, color: tone });
    k.box(0, 0, 0.25, w, low, 0.5, { at: m, layer: T.plastic, tile: 20, color: wains });
    k.box(0, low, 0.5, w, 1.1, 1, { at: m, layer: T.plastic, tile: 14, color: C.white, bevel: 0.2 });
    k.box(0, 0, 0.6, w, 2.6, 0.8, { at: m, layer: T.plastic, tile: 14, color: C.white, bevel: 0.2 });
    k.box(0, R.h - 2.4, 0.6, w, 2.4, 1.2, { at: m, layer: T.plastic, tile: 14, color: C.white, bevel: 0.3 });
    // tapéta: szórt csillagok és körök
    for (let i = 0; i * 15 < w - 14; i++) for (let j = 0; j < 5; j++) decal(k, m.clone().multiply(matrix(-w / 2 + 10 + i * 15 + (j % 2) * 7.5, 24 + j * 15, 0.02, { roll: i * 0.7 })), (i + j) % 2, (i * 7 + j * 3) % 5 === 0 ? 1.9 : 1.1, (i + j) % 3 ? 0xf3e6c8 : 0xf1c98a, 0.06);
  }
  // Ablakos fal: a nyílások közti részek külön táblák.
  const m = matrix(R.x0, 0, cz, { yaw: Math.PI / 2 }), { low: a, high: b } = WINDOWS[0];
  const strip = (z0, z1, y0, y1) => plane(z1 - z0, y1 - y0, m.clone().multiply(matrix(-((z0 + z1) / 2 - cz), (y0 + y1) / 2, 0)), { ...wall, color: tone });
  strip(R.z0, R.z1, 0, a); strip(R.z0, R.z1, b, R.h);
  let z = R.z1;
  for (const w of WINDOWS) { strip(w.z + w.half, z, a, b); z = w.z - w.half; }
  strip(R.z0, z, a, b);
  for (const w of WINDOWS) {
    const q = m.clone().multiply(matrix(-(w.z - cz), 0, 0)), H = b - a, white = { at: q, layer: T.plastic, tile: 14, color: C.white, bevel: 0.25 };
    glow.add(new THREE.PlaneGeometry(w.half * 2, H, 1, 6), { at: q.clone().multiply(matrix(0, (a + b) / 2, -1.2)), color: (v, n, c) => { const t = (v.y - a) / H; c.setRGB(lerp(1.25, 0.62, t), lerp(1.12, 0.9, t), lerp(0.86, 1.25, t)); } });
    for (const s of [-1, 0, 1]) k.box(s * w.half, a - 1, 0.3, s ? 2.2 : 1.5, H + 2, s ? 2 : 1.2, white);
    for (const y of [a - 1.6, 51.2, b - 0.6]) k.box(0, y, 0.3, w.half * 2 + 3, y === 51.2 ? 1.5 : 2.2, y === 51.2 ? 1.2 : 2.4, white);
    k.box(0, a - 2.6, 2.2, w.half * 2 + 8, 1.2, 5, white);
    // könnyű függöny két oldalt: hullámos szövet
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.cyl(s * (w.half + 3 - i * 1.7), 5, 4.2 + (i % 2) * 0.7, 1.25, 0.95, b - 1, { at: q, layer: T.cloth, tile: 4, color: i % 2 ? 0xf5b98a : 0xf8cda4, sides: 7 });
    k.beam([-w.half - 7, b + 4.4, 4.4], [w.half + 7, b + 4.4, 4.4], 0.55, { at: q, layer: T.wood, color: C.oak, sides: 10 });
  }
}

function furniture(at, rand) {
  const R = ROOM;
  let k;
  // Szőnyegek az út alatt
  const rug = (x, z, r, colors) => at(x, z) && colors.forEach((c, i) => at(x, z).cyl(x, 0, z, r * (1 - i / colors.length), r * (1 - i / colors.length), 0.12 + i * 0.05, { layer: T.cloth, tile: 5, color: c, sides: 40 }));
  rug(-34, 62, 40, [C.coral, C.cream, C.mustard, C.cream, C.teal]);
  rug(20, -160, 44, [C.navy, C.cream, C.sky, C.cream, C.mint, C.cream]);
  // Ágy a jobb oldali falnál, lelógó takaróval
  k = at(60, 6);
  const bed = matrix(R.x1 - 36, 0, 6, { yaw: -Math.PI / 2 });
  k.box(0, 6, 0, 78, 5, 60, { at: bed, layer: T.wood, tile: 9, color: C.wood, grain: 'x', bevel: 0.6 });
  k.box(0, 11, 0, 75, 9, 57, { at: bed, layer: T.cloth, tile: 6, color: C.white, bevel: 2.4 });
  k.box(-8, 12.5, 0, 60, 9.4, 61, { at: bed, layer: T.cloth, tile: 6, color: C.sky, bevel: 2.6 });
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) decal(k, bed.clone().multiply(matrix(-8 + i * 8, 21.95, j * 8, { pitch: -Math.PI / 2 })), 0, 1.8, (i + j) % 2 ? C.cream : C.mustard, 0.12);
  k.box(28, 20, 0, 15, 7, 40, { at: bed, layer: T.cloth, tile: 5, color: C.cream, bevel: 3 });
  for (const s of [-1, 1]) { k.box(s * 40, 0, 0, 3, s > 0 ? 44 : 26, 62, { at: bed, layer: T.wood, tile: 9, color: C.wood, bevel: 0.9 }); for (const e of [-1, 1]) k.ball(s * 40, s > 0 ? 45.5 : 27.5, e * 29, 3, { at: bed, layer: T.wood, color: C.coral }); }
  // Íróasztal és szék a bal oldalon, az ablak alatt
  k = at(-70, -120);
  const desk = matrix(R.x0 + 22, 0, -120, { yaw: Math.PI / 2 });
  k.box(0, 38, 0, 84, 3, 36, { at: desk, layer: T.wood, tile: 9, color: C.wood, grain: 'x', bevel: 0.7 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * 38, 0, sz * 14, 4.4, 38, 4.4, { at: desk, layer: T.plastic, tile: 14, color: C.white, bevel: 0.6 });
  k.box(24, 24, 0, 26, 14, 32, { at: desk, layer: T.plastic, tile: 14, color: C.white, bevel: 0.5 });
  k.ball(24, 31, 17, 1.5, { at: desk, layer: T.wood, color: C.coral });
  k.cyl(-24, 41, -4, 4.4, 4, 9, { at: desk, layer: T.plastic, color: C.teal, sides: 16 });
  for (let i = 0; i < 5; i++) { const a = i * 1.3, q = new THREE.Vector3(-24 + Math.cos(a) * 1.6, 43, -4 + Math.sin(a) * 1.6).applyMatrix4(desk), w = new THREE.Vector3(-24 + Math.cos(a) * 4.4, 58 + i, -4 + Math.sin(a) * 4.4).applyMatrix4(desk); pencil(k, q.toArray(), w.toArray(), 0.75, TOYS[i]); }
  const chair = matrix(R.x0 + 24, 0, -168, { yaw: 2.2 });
  k.box(0, 22, 0, 24, 2.6, 24, { at: chair, layer: T.wood, tile: 7, color: C.mustard, bevel: 0.8 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.beam([sx * 11, 0, sz * 11], [sx * 9.6, sz < 0 ? 50 : 22, sz * 9.6], 1.3, { at: chair, layer: T.wood, color: C.wood, sides: 10 });
  for (const y of [32, 42]) k.box(0, y, -9.6, 20, 5, 1.6, { at: chair, layer: T.wood, tile: 7, color: C.mustard, bevel: 0.5 });
  // Plüssök: nagy mackó a rajtnál, nyuszi a csúszdánál, elefánt az ágy előtt
  bear(at(-59, 22), matrix(-59, 0, 22, { yaw: 0.45, s: 1.05 }), C.bear, C.bearLight);
  bunny(at(-6, -70), matrix(-6, 0, -70, { yaw: -0.75 }), C.lilac, C.cream);
  bear(at(96, -140), matrix(96, 0, -140, { yaw: -0.9, s: 1.5 }), 0xf0d9b5, C.white);
  // Játékláda, nagy építőtornyok, labdák, papírrepülők
  k = at(22, 58);
  const chest = matrix(22, 0, 58, { yaw: -0.5 });
  k.box(0, 0, 0, 40, 18, 24, { at: chest, layer: T.wood, tile: 7, color: C.teal, bevel: 0.8, ao: [0.75, 1] });
  k.box(0, 18, -11, 41, 24, 2.4, { at: chest, layer: T.wood, tile: 7, color: C.wood, bevel: 0.8, pitch: -0.2 });
  for (let i = 0; i < 3; i++) decal(k, chest.clone().multiply(matrix(-12 + i * 12, 9, 12.05)), i, 3.4, [C.mustard, C.cream, C.coral][i], 0.3);
  for (let i = 0; i < 7; i++) k.ball(-15 + i * 5, 18.5 + (i % 3) * 1.6, (i % 2) * 5 - 2, 3.4, { at: chest, layer: i % 3 ? T.plastic : T.plush, tile: 4, color: TOYS[i % 6] });
  const tower = (x, z, list, s = 1) => { let y = 0; list.forEach((h, i) => { toyBlock(at(x, z), x + (rand() - 0.5) * s, y + h, z + (rand() - 0.5) * s, h, h, h, rand() * 1.5, i + Math.abs(x | 0)); y += h; }); };
  tower(0, 24, [11, 9, 7, 5]); tower(12, 30, [8]); tower(-66, -34, [12, 10, 7]); tower(-60, -58, [9]); tower(30, -92, [10, 8, 8]); tower(-20, -190, [13, 10, 8, 6]); tower(-40, -205, [10, 8]); tower(104, -196, [12, 9, 7]); tower(-8, 112, [9, 7]); tower(-62, 100, [10, 8, 6]);
  for (const [x, z, r, c] of [[-58, 74, 7, C.coral], [44, -40, 11, C.mustard], [-54, -150, 9, C.teal], [2, -214, 7, C.coral], [60, -120, 8, C.lilac], [-12, 44, 5, C.navy]]) beachBall(at(x, z), x, z, r, c);
  for (const [x, y, z, a] of [[-10, 26, 40, 0.6], [-50, 34, -40, -0.7], [22, 30, -100, 0.3], [40, 36, -190, 1.2], [-20, 34, -225, -1.4]]) paperPlane(at(x, z), matrix(x, y, z, { yaw: a, pitch: 0.12, roll: 0.25, s: 5 }));
  // Szétszórt ceruzák a padlón
  for (let i = 0; i < 16; i++) { const x = lerp(-70, 60, rand()), z = lerp(100, -230, i / 16), a = rand() * 6.28, L = 11 + rand() * 7; pencil(at(x, z), [x, 0.75, z], [x + Math.cos(a) * L, 0.75, z + Math.sin(a) * L], 0.72, TOYS[i % 6]); }
  // Nagy ajtó, képek és zászlófüzér a falakon
  k = at(120, 92);
  const door = matrix(R.x1 - 0.2, 0, 92, { yaw: -Math.PI / 2 });
  k.box(0, 0, 0.6, 46, 84, 1.6, { at: door, layer: T.plastic, tile: 14, color: C.white, bevel: 0.6 });
  k.box(0, 1, 1, 38, 79, 1.8, { at: door, layer: T.wood, tile: 9, color: 0xe9d3ac, bevel: 0.5 });
  for (const [x, y, w, h] of [[-9, 8, 14, 28], [9, 8, 14, 28], [-9, 42, 14, 32], [9, 42, 14, 32]]) k.box(x, y, 1.9, w, h, 0.5, { at: door, layer: T.plastic, tile: 14, color: C.white, bevel: 0.24 });
  k.ball(-16, 38, 3.4, 1.8, { at: door, layer: T.plastic, color: C.mustard });
  k = at(-40, -250);
  const frame = (m, w, h, a, b, s) => { k.box(0, -h / 2, 0.8, w, h, 1.4, { at: m, layer: T.wood, tile: 6, color: C.oak, bevel: 0.4 }); k.box(0, -h / 2 + 1.6, 1.5, w - 3.2, h - 3.2, 0.3, { at: m, layer: T.paper, tile: 7, color: a, bevel: 0.05 }); decal(k, m.clone().multiply(matrix(0, 0, 1.9)), s, h * 0.27, b, 0.2); };
  frame(matrix(R.x1, 56, -90, { yaw: -Math.PI / 2 }), 32, 26, C.cream, C.teal, 4); frame(matrix(R.x1, 58, -134, { yaw: -Math.PI / 2 }), 24, 30, C.sky, C.mustard, 1);
  for (const [x, y, w, h, s] of [[-10, 62, 34, 26, 2], [32, 58, 26, 32, 0], [-44, 60, 22, 28, 5]]) frame(matrix(x, y, R.z0), w, h, [C.cream, C.sky, C.mint][s % 3], [C.coral, C.navy, C.mustard][s % 3], s);
  for (const [a, b, z] of [[-90, 14, R.z0 + 1.5], [14, 118, R.z0 + 1.5]]) for (let i = 0; i < 14; i++) {
    const t = i / 13, x = lerp(a, b, t), y = 88 - Math.sin(t * Math.PI) * 9;
    if (i) k.beam([lerp(a, b, (i - 1) / 13), 88 - Math.sin((i - 1) / 13 * Math.PI) * 9, z], [x, y, z], 0.16, { layer: T.cloth, color: C.cream, sides: 4 });
    k.add(extrude([[-2.6, 0], [0, -6], [2.6, 0]], 0.14), { at: matrix(x, y, z), layer: T.cloth, tile: 3, color: TOYS[i % 6], flat: true });
  }
  // Mennyezeti lámpa: papírgömb
  for (const [x, z] of [[-20, 10], [20, -150]]) { k = at(x, z); k.beam([x, R.h, z], [x, 74, z], 0.3, { layer: T.plastic, color: C.dark }); k.add(new THREE.SphereGeometry(9, 20, 12), { at: matrix(x, 66, z, { sy: 0.86 }), layer: T.paper, tile: 6, color: C.white }); }
}

function limb(k, at, a, b, r, r1, color) { // két gömb közti plüss végtag
  const o = { at, layer: T.plush, tile: 3.4, color };
  k.beam(a, b, r, { ...o, r1, sides: 14 }); k.ball(...a, r, o); k.ball(...b, r1, o);
}
const oval = (k, at, x, y, z, s, color, o = {}) => k.add(new THREE.IcosahedronGeometry(1, 4), { at: at.clone().multiply(matrix(x, y, z, s)), layer: T.plush, tile: 0.4, color, ...o });
function face(k, at, y, z, eye, nose) {
  for (const s of [-1, 1]) { k.ball(s * eye, y, z, 0.85, { at, layer: T.plastic, color: 0x2b211c, detail: 2 }); k.ball(s * eye + 0.28, y + 0.32, z + 0.6, 0.26, { at, layer: T.plastic, color: C.white, detail: 1 }); }
  oval(k, at, 0, y - 2.6, z + nose, { sx: 1.3, sy: 0.95, sz: 0.8 }, 0x3b2a22, { layer: T.plastic });
}
// Saját tervezésű ülő plüssmackó, sálban. Kb. 30 m magas; az eleje a helyi +Z.
function bear(k, at, color, light) {
  oval(k, at, 0, 9, 0, { sx: 8.6, sy: 9.6, sz: 7.6 }, color); oval(k, at, 0, 8.4, 3.2, { sx: 6, sy: 7, sz: 5.4 }, light);
  oval(k, at, 0, 23, 0.6, { sx: 7.4, sy: 6.6, sz: 6.6 }, color); oval(k, at, 0, 21.2, 5.6, { sx: 3.8, sy: 3, sz: 2.8 }, light);
  for (const s of [-1, 1]) {
    oval(k, at, s * 5.8, 28.4, 0, { sx: 2.7, sy: 2.7, sz: 1.5 }, color); oval(k, at, s * 5.7, 28.2, 1, { sx: 1.7, sy: 1.7, sz: 1 }, light);
    limb(k, at, [s * 7, 14.5, 1.5], [s * 11, 5.5, 5], 2.9, 2.5, color); limb(k, at, [s * 5, 3.6, 4], [s * 8.5, 3.4, 13], 3.7, 3.3, color);
    oval(k, at, s * 8.6, 3.5, 15.6, { sx: 2.7, sy: 2.7, sz: 0.9 }, light);
  }
  face(k, at, 24.4, 6.7, 2.7, 1.2);
  k.add(new THREE.TorusGeometry(5.4, 1.35, 8, 24), { at: at.clone().multiply(matrix(0, 17, 0.4, { pitch: Math.PI / 2 })), layer: T.cloth, tile: 2.6, color: C.coral });
  k.box(2.6, 8.5, 7.9, 2.6, 8.4, 0.9, { at, layer: T.cloth, tile: 2.6, color: C.coral, roll: 0.12, pitch: -0.1 });
}
function bunny(k, at, color, light) {
  oval(k, at, 0, 8, 0, { sx: 6.4, sy: 8.4, sz: 6 }, color); oval(k, at, 0, 7.6, 2.6, { sx: 4.4, sy: 6, sz: 4.2 }, light);
  oval(k, at, 0, 19.5, 0.4, { sx: 5.8, sy: 5.2, sz: 5.2 }, color); oval(k, at, 0, 17.8, 4.3, { sx: 2.9, sy: 2.1, sz: 2 }, light);
  for (const s of [-1, 1]) {
    limb(k, at, [s * 2.6, 23.5, 0], [s * (s > 0 ? 6.5 : 3.6), s > 0 ? 32 : 36, -0.6], 1.7, 1.5, color);
    limb(k, at, [s * 5.2, 12.5, 1.2], [s * 7.4, 5.6, 5.4], 2, 1.7, color); limb(k, at, [s * 3.6, 2.8, 3.4], [s * 5, 2.4, 11], 2.8, 2.4, color);
  }
  face(k, at, 20.4, 4.9, 2.2, 1);
  for (const s of [-1, 1]) oval(k, at, s * 2.6, 14.2, 5, { sx: 2.4, sy: 1.5, sz: 0.9, roll: s * 0.3 }, C.mustard, { layer: T.cloth });
}
function beachBall(k, x, z, r, color) {
  const up = new THREE.Matrix4().makeRotationX(0.5);
  k.add(new THREE.SphereGeometry(r, 24, 14).applyMatrix4(up), { at: matrix(x, r, z, { yaw: x }), layer: T.plastic, tile: 6, color: (v, n, c) => { const q = n.clone().applyAxisAngle(X, -0.5), i = Math.floor((Math.atan2(q.z, q.x) + Math.PI) / (Math.PI * 2) * 6 - 0.001); c.set(i % 2 ? C.white : color); } });
}
function paperPlane(k, at) {
  const g = (list) => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(), 3)); return b; };
  for (const s of [-1, 1]) for (const f of [1, -1]) {
    const tri = [[0, 0, -1.6], [s * 0.95, 0.12, 0.9], [s * 0.12, 0, 0.9]], keel = [[0, 0, -1.6], [s * 0.12, 0, 0.9], [0, -0.42, 0.9]];
    for (const t of [tri, keel]) k.add(g(f > 0 ? t : [t[0], t[2], t[1]]), { at, layer: T.paper, tile: 1, color: C.white, flat: true });
  }
}

// ---- Kapu: két ceruza, köztük zászlófüzér és fényfüzér ----
const GLOW = { start: [0.12, 0.62, 0.42], checkpoint: [1.3, 0.55, 0.06], goal: [1.3, 0.16, 0.3], done: [0.1, 0.75, 0.35] };
export function createGate(place, kind, surfaces) {
  const k = new Kit(), glow = new Kit(), w = place.width / 2, h = kind === 'start' ? 3.4 : 6;
  for (const s of [-1, 1]) {
    pencil(k, [s * w, h + 1.2, 0], [s * w, -0.1, 0], 0.32, s > 0 ? C.coral : C.teal);
    k.cyl(s * w, 0, 0, 0.8, 0.62, 0.6, { layer: T.plastic, color: C.cream, sides: 14 });
    glow.ball(s * w, h + 1.6, 0, 0.38, { detail: 1 });
  }
  if (kind !== 'start') {
    const n = Math.round(place.width / 0.95), y = (t) => h - 0.2 - (1 - (2 * t - 1) ** 2) * 0.9;
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n, m = (i + 0.5) / n;
      k.beam([(a * 2 - 1) * w, y(a), 0], [(b * 2 - 1) * w, y(b), 0], 0.04, { layer: T.cloth, color: C.cream, sides: 4 });
      k.add(extrude([[-0.34, 0], [0, -0.8], [0.34, 0]], 0.04), { at: matrix((m * 2 - 1) * w, y(m), 0), layer: T.cloth, tile: 1.4, color: TOYS[i % 6], flat: true });
      if (i) glow.ball((a * 2 - 1) * w, y(a) - 0.02, 0, 0.16, { detail: 1 });
    }
  }
  return gate(place, kind, { frame: surfaces.mesh(k.build()), glow: glow.build(), colors: GLOW, beam: 0.8 });
}

// Forgó elem: xilofonütő; a hossza a helyi X tengely mentén fekszik, az origó a felső lap közepe.
export function mallet(length, thick, i) {
  const k = new Kit(), r = thick / 2;
  k.cyl(-length / 2, -r, 0, r * 0.8, r * 0.8, length, { layer: T.wood, tile: 2.5, color: C.wood, roll: -Math.PI / 2, sides: 10 });
  for (const s of [-1, 1]) k.ball(s * (length / 2 - 0.4), -r, 0, r * 1.5, { layer: T.plastic, color: TOYS[(i * 2) % 6] });
  k.cyl(0, -r - 0.5, 0, 0.7, 0.55, thick + 0.75, { layer: T.plastic, color: C.navy, sides: 14 });
  return k.build();
}

// Kis fényes pötty az út széleire: üveggolyó.
export function marble() {
  const b = new GeoBuilder();
  b.add(new THREE.IcosahedronGeometry(0.24, 1), { matrix: matrix(0, 0.2, 0), color: (v, n, c) => (n.x + n.y * 0.6 > 0.25 ? c.setRGB(1.0, 0.4, 0.03) : c.setRGB(0.8, 0.14, 0.04)) });
  return b.build();
}
export function marbleSpots() {
  const spots = [];
  for (const p of PIECES) {
    if (!['lid', 'book', 'cushion', 'station', 'shelf', 'ruler', 'block'].includes(p.kind)) continue;
    const n = Math.max(1, Math.round(p.len / 5));
    for (let i = 0; i <= n; i++) { const q = onPiece(p, (i / n - 0.5) * (p.len - 1.2), (i % 2 ? -1 : 1) * (p.w / 2 - 0.5)); spots.push([q.x, q.y, q.z]); }
  }
  return spots;
}
