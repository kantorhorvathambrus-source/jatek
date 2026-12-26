// A tepuis pálya alaprajza: hegyek, útvonal, talajmagasság, akadályok helye.
// Itt nincs látvány; a kirajzolást a többi fájl végzi ugyanezekből az adatokból.
import { noise, fbm, lerp, smoothstep, clamp } from '../../gfx/noise.js';

const RIGHT = -Math.PI / 2, LEFT = Math.PI / 2;

// r: átlagos sugár, top: a tető magassága, base: a fal alja.
// walk: a tetején futni lehet, és a fala megállít.
export const TEPUIS = [
  { id: 'A', x: -48, z: -150, r: 42, top: 21.5, base: -34, seed: 3, walk: true },
  { id: 'Amag', x: -42, z: -137, r: 18, top: 50, base: 18, seed: 14, walk: true },
  { id: 'B', x: -150, z: -176, r: 32, top: 24.5, base: -36, seed: 5, walk: true },
  { id: 'C', x: -143, z: -246, r: 17, top: 26, base: -36, seed: 8, walk: true },
  { id: 'S', x: -107.5, z: -246, r: 5.5, top: 26.5, base: -36, seed: 21, walk: true },
  { id: 'E', x: -78, z: -246, r: 12, top: 27, base: -36, seed: 9, walk: true },
  { id: 'D', x: 0, z: -254, r: 32, top: 29.5, base: -36, seed: 11, walk: true },
  { id: 'titok', x: -103, z: -201, r: 5, top: 23, base: -36, seed: 23, walk: true },
  { id: 'Urias', x: 163, z: -455, r: 92, top: 172, base: -40, seed: 31 },
  { id: 'Eszak', x: -22, z: -510, r: 66, top: 138, base: -40, seed: 37 },
  { id: 'Nyugat', x: -360, z: -190, r: 78, top: 126, base: -40, seed: 41 },
  { id: 'Kelet', x: 285, z: -450, r: 84, top: 134, base: -40, seed: 47 },
];
const WALK = TEPUIS.filter((t) => t.walk);
export const byId = (id) => TEPUIS.find((t) => t.id === id);

// A szabálytalan perem sugara az adott irányban (phi: x = cos, z = sin).
export function rim(t, phi) {
  const s = t.seed;
  return t.r * (1 + 0.09 * Math.sin(2 * phi + s) + 0.06 * Math.sin(3 * phi + s * 2.1)
    + 0.03 * Math.sin(5 * phi + s * 1.7) + 0.018 * Math.sin(9 * phi + s * 0.7));
}

export const bump = (x, z) => (noise(x * 0.09 + 50, z * 0.09 + 50) - 0.5) * 0.35;

// Hol lép ki a t hegy tetejéről egy adott pontból induló, (dx, dz) irányú egyenes.
export function rimCrossing(t, x, z, dx, dz) {
  const inside = (d) => {
    const px = x + dx * d - t.x, pz = z + dz * d - t.z;
    return Math.hypot(px, pz) <= rim(t, Math.atan2(pz, px));
  };
  let d = 0;
  while (inside(d)) d += 0.1;
  return { x: x + dx * d, z: z + dz * d };
}

// ---- 1. szakasz: dzsungelösvény ----
export const JUNGLE = [[-1, 9], [0, 0], [8, -29], [8, -56], [-1, -80], [-10.5, -106], [-10.5, -122]];
export const CANYON = { z: -47, half: 3.6 }; // patakmeder, kidőlt fa vezet át rajta

export function distToPath(points, x, z) {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i];
    const ux = bx - ax, uz = bz - az;
    const t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz));
    best = Math.min(best, (x - ax - ux * t) ** 2 + (z - az - uz * t) ** 2);
  }
  return Math.sqrt(best);
}

// A látható terep: völgy, benne a rajt dombja, az ösvény két oldalán töltéssel.
export function ground(x, z) {
  const valley = -31 + fbm(x * 0.012 + 9, z * 0.012 + 9, 3) * 16;
  const d = distToPath(JUNGLE, x, z);
  const hill = (1 - smoothstep(24, 75, d)) * smoothstep(-131, -124.5, z);
  if (hill <= 0) return valley;
  const floor = 1.5 * smoothstep(-60, -105, z) + bump(x, z);
  const bank = smoothstep(6.3, 7.5, d) * (2.3 + fbm(x * 0.12, z * 0.12, 2) * 1.4) + smoothstep(9, 24, d) * 2;
  const canyon = (1 - smoothstep(CANYON.half - 0.3, CANYON.half + 0.7, Math.abs(z - CANYON.z + noise(x * 0.25, 3) * 1.2 - 0.6))) * 9;
  return lerp(valley, floor + bank - canyon, hill);
}

// A játék szerinti talaj. Ahol szakadék van, ott -Infinity.
export function heightAt(x, z) {
  let best = -Infinity;
  for (const t of WALK) {
    const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz);
    if (d < t.r * 1.25 && t.top > best && d <= rim(t, Math.atan2(dz, dx))) best = t.top + bump(x, z);
  }
  if (z > -124.3 && z < 40 && x > -50 && x < 50) {
    const y = ground(x, z);
    if (y > -2 && y > best && distToPath(JUNGLE, x, z) < 24) best = y;
  }
  return best;
}

// ---- 2. szakasz: párkányok az A hegy falán ----
// len: hossz, up: emelkedés rámpán, step: ennyivel van följebb az előzőnél, gap: rés előtte
const LEDGE_PLAN = [
  { len: 9, up: 2.8 },
  { len: 6.5, step: 1.2 },
  { len: 7, gap: 3 },
  { len: 9, up: 2.9 },
  { len: 6.5, wet: true }, { len: 6.5, wet: true },
  { len: 7, gap: 3.2, step: 0.5 },
  { len: 9, up: 3 },
  { len: 6, step: 1.3 },
  { len: 6, step: 1.3 },
  { len: 10, up: 3.2 },
  { len: 7, gap: 3 },
  { len: 9, up: 0 },
  { len: 7, end: true },
];
export const LEDGE_WIDTH = 6.6;
const LEDGE_OUT = 2; // a párkány közepe ennyire van a faltól

export const LEDGES = (() => {
  const A = byId('A');
  const at = (phi) => {
    const r = rim(A, phi) + LEDGE_OUT;
    return { x: A.x + Math.cos(phi) * r, z: A.z + Math.sin(phi) * r };
  };
  const advance = (phi, len) => {
    const from = at(phi);
    while (Math.hypot(at(phi).x - from.x, at(phi).z - from.z) < len) phi -= 0.0005;
    return phi;
  };
  // A nem rögzített emelkedést a "up: 0" rámpa pótolja, hogy a vége pont a tetőn legyen.
  const fixed = LEDGE_PLAN.reduce((s, p) => s + (p.up ?? 0) + (p.step ?? 0), 0);
  let phi = 0.6, y = 1.5;
  return LEDGE_PLAN.map((p) => {
    if (p.gap) phi = advance(phi, p.gap);
    y += p.step ?? 0;
    const y0 = y;
    if (p.up !== undefined) y += p.up || A.top - 1.5 - fixed;
    const a = at(phi), startPhi = phi;
    phi = advance(phi, p.len);
    const b = at(phi);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    return {
      ...p, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, len, y0, y1: y, phi: (startPhi + phi) / 2,
      yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)), ax: a.x, az: a.z, bx: b.x, bz: b.z,
    };
  });
})();
export const FALL_LEDGE = LEDGES[4]; // itt zúdul le a vízesés

// ---- Hidak ----
function bridge(from, x, z, dir, to, gaps) {
  const a = rimCrossing(from, x, z, dir, 0);
  // a túlpart: a célhegy középpontjából visszafelé keressük a peremét
  const b = rimCrossing(to, dir < 0 ? to.x + to.r * 0.4 : to.x - to.r * 0.4, z, -dir, 0);
  const x0 = a.x - dir * 1.2, x1 = b.x + dir * 1.2;
  const y0 = from.top + bump(x0, z) + 0.06, y1 = to.top + bump(x1, z) + 0.06;
  const length = Math.abs(x1 - x0), sag = length * 0.05;
  return {
    x0, x1, z, y0, y1, dir, length, gaps, width: 3.4, yaw: dir < 0 ? LEFT : RIGHT,
    yAt: (t) => lerp(y0, y1, t) - Math.sin(Math.PI * t) * sag,
  };
}
export const BRIDGES = [
  bridge(byId('A'), -68, -174, -1, byId('B'), [[0.5, 2.6]]),
  bridge(byId('E'), -78, -246, 1, byId('D'), [[0.34, 2.6], [0.68, 2.8]]),
];

// ---- Mozgó kőlapok a C hegy és az E torony között ----
export const SLABS = (() => {
  const cEdge = rimCrossing(byId('C'), -143, -246, 1, 0).x;
  const s0 = rimCrossing(byId('S'), -107.5, -246, -1, 0).x, s1 = rimCrossing(byId('S'), -107.5, -246, 1, 0).x;
  const eEdge = rimCrossing(byId('E'), -78, -246, -1, 0).x;
  return [
    { x: (cEdge + s0) / 2, z: -246, top: 26.2, w: s0 - cEdge - 6.4, d: 7, path: (t) => ({ z: Math.sin(t * 0.9) * 2.2 }) },
    { x: (s1 + eEdge) / 2, z: -246, top: 26.8, w: eEdge - s1 - 6.4, d: 7, path: (t) => ({ y: Math.sin(t * 1.1) * 0.7 }) },
  ];
})();

// ---- Teljes útvonal (ösvény, fényvirágok, növényzet kihagyása) ----
const ledgePoints = LEDGES.flatMap((l) => [[l.ax, l.az]]).concat([[LEDGES.at(-1).bx, LEDGES.at(-1).bz]]);
export const TOPS = {
  A: [[-64, -187], [-68, -180], [-73, -174], [BRIDGES[0].x0, -174]],
  B: [[BRIDGES[0].x1, -174], [-134, -174], [-145, -183], [-147, -196], [-147, -216]],
  C: [[-147, -226], [-146, -240], [-139, -246], [SLABS[0].x - 6, -246]],
  S: [[-112.5, -246], [-102.5, -246]],
  E: [[-89, -246], [BRIDGES[1].x0, -246]],
  D: [[BRIDGES[1].x1, -246], [-14, -246], [-4, -250], [16, -270], [21, -275]],
};
export const ROUTE = [...JUNGLE.slice(1, -1), ...ledgePoints, ...TOPS.A, ...TOPS.B, ...TOPS.C, ...TOPS.E, ...TOPS.D];

// ---- Akadályok az ösvényen: at = hely, yaw = haladási irány ----
export const ROOTS = [
  { x: 4.4, z: -16, yaw: -0.27, h: 0.6, span: 14 },
  { x: 8, z: -33, yaw: -0.1, h: 0.75, span: 14 },
  { x: -6, z: -94, yaw: 0.35, h: 0.7, span: 14 },
  { x: -131, z: -174, yaw: 1.57, h: 0.7, span: 13 },
  { x: -13, z: -246.5, yaw: -1.45, h: 0.7, span: 14 },
];
export const LOGS = [ // keresztben fekvő kidőlt fák: átugrani
  { x: 3, z: -70, yaw: 0.36, r: 0.6, span: 15 },
  { x: 6, z: -260, yaw: -0.785, r: 0.6, span: 13 },
];
export const LOG_BRIDGE = { x: 8, z: CANYON.z, len: 12.5, w: 2.7, top: 0.42 };
export const STEPS = [ // sziklalapok, amelyekre fel kell ugrani
  { x: -146, z: -189.5, yaw: 0.15, w: 9, d: 4.5, h: 1.1 },
];

const at = (x, z, yaw, width) => ({ x, y: heightAt(x, z), z, yaw, width });
export const START = { ...at(0, 0, -0.26, 9), yaw: -Math.PI / 12 };
export const CHECKPOINTS = [
  at(-10.5, -110, 0, 9),
  at(-66.2, -183, Math.PI * 5 / 6, 9),
  at(-147, -199, 0, 9),
  at(-83, -246, RIGHT, 8),
];
export const GOAL = at(16, -270, -Math.PI / 4, 9);

const above = (x, z, h = 1.1) => ({ x, y: heightAt(x, z) + h, z });
const onLedge = (i, h = 1.1) => ({ x: LEDGES[i].x, y: (LEDGES[i].y0 + LEDGES[i].y1) / 2 + h, z: LEDGES[i].z });
const onBridge = (b, t, h = 1.1) => ({ x: lerp(b.x0, b.x1, t), y: b.yAt(t) + h, z: b.z });
export const PICKUPS = [
  above(5.5, -20.5), above(8, -40), { x: 8, y: 1.6, z: CANYON.z }, above(-3, -86),
  onLedge(2), onLedge(5), onLedge(7), onLedge(11, 1.3),
  above(-70, -177), onBridge(BRIDGES[0], 0.5, 1.9), above(-131, -174, 2),
  above(-147, -204), // útba esik a kötelező repülés előtt
  { x: SLABS[0].x, y: 27.4, z: -246 }, { x: -107.5, y: 27.8, z: -246 },
  onBridge(BRIDGES[1], 0.5), above(-1, -253),
  { x: -103, y: 24.4, z: -201 }, // a rejtett sziklatűn
];
