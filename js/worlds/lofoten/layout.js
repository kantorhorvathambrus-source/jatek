// A lofoteni pálya alaprajza: útvonal, szigetek, terep. Itt nincs látvány.
// A tenger szintje y = 0. A rések és lépcsők mérete a reach.js-ből, vagyis a config.js-ből jön.
import { fbm, noise, lerp, smoothstep, clamp } from '../../gfx/noise.js';
import { Course, onPiece, gateAt, nearest } from '../../course.js';
import { GAP, STEP, FLIGHT_GAP } from '../../reach.js';

export const QUAY = 1.5; // a rakpart és a mólók magassága
const c = new Course({ x: 0, y: QUAY, z: 6, yaw: 0 });
const M = c.marks;

// ---- 1. Kikötő: rakpart, ládasorral ----
c.mark('start', -6);
c.run('quay', 40, 11);
c.turn(-15);
// ---- 2. Mólók ----
c.run('pier', 17, 5.4);
c.gap(GAP.small);
c.run('pier', 12, 5.4);
c.pad('dock', 8, 45);
c.run('pier', 11, 5.2);
c.gap(GAP.medium);
c.run('pier', 9, 5.2);
// A móló megkerüli a csónakházat; a nyitott csónakházon át egyenesen is lehet menni.
export const FORK = c.mark('fork', -9); // az elágazó dokk túlsó széle
c.pad('dock', 9, -90);
c.run('pier', 9, 5);
c.pad('dock', 7, 90);
c.run('pier', 23, 5);
c.pad('dock', 7, 90);
c.run('pier', 9, 5);
c.pad('dock', 9, -90); // vissza az egyenes vonalra
c.run('pier', 8, 5.2);
c.mark('cp1', 5);
// ---- 3. Ringó csónakok ----
for (let i = 0; i < 4; i++) {
  c.gap(GAP.small, i ? 0 : -0.35);
  c.run('boat', i === 2 ? 11 : 8.5, 3.9, { bob: 0.7 + i * 0.13, phase: i * 1.7, big: i === 2 });
}
// ---- 4. Csúszós sziklák ----
c.gap(GAP.small, 0.1);
c.run('skerry', 12, 8, { up: 0.5, wet: true });
c.turn(-15).gap(GAP.small);
c.run('skerry', 11, 8, { up: 0.5, wet: true });
c.turn(-15).gap(GAP.medium, STEP.low);
c.run('skerry', 12, 8, { wet: true });
// ---- 5. Szigetről szigetre ----
const holm = (id, r, turn, o) => c.pad('holm', r * 2, turn, { id, r, ...o });
c.gap(GAP.small, 0.3);
holm('Lunde', 11, 0, { seed: 3 });
c.mark('cp2', 17);
c.gap(GAP.medium, STEP.low);
holm('Rack', 12, -30, { seed: 7 });
c.gap(GAP.medium, STEP.high);
holm('Tuss', 8, -15, { seed: 11 });
c.gap(GAP.large);
holm('Bratt', 9, 30, { seed: 16 });
// ---- 6. Falépcső a szirtre, repülés a fjord fölött ----
c.run('stairs', 19, 4.6, { up: 6.6 });
c.pad('deck', 7, 45);
c.run('stairs', 17, 4.6, { up: 5.6 });
holm('Hopp', 11, 0, { seed: 22 });
c.mark('cp3', 13);
c.mark('fly', 5);
export const FJORD = { from: c.mark('edge'), gap: FLIGHT_GAP };
c.gap(FLIGHT_GAP, -2.4);
holm('Vagg', 13, 30, { seed: 29 });
c.mark('cp4', 7);
// ---- 7. Fel a hegyi kilátóra ----
c.run('stairs', 16, 4.6, { up: 5.4 });
c.pad('deck', 7, 45);
c.run('walk', 9, 4.4);
c.gap(GAP.medium);
c.run('walk', 9, 4.4);
c.pad('deck', 7, 45);
c.run('stairs', 18, 4.6, { up: 6 });
holm('Utsikt', 11, 0, { seed: 35 });
c.mark('goal', 9);
c.run('look', 9, 9);

export const PIECES = c.pieces, ROUTE = c.route, MARKS = M;
export const byKind = (...kinds) => PIECES.filter((p) => kinds.includes(p.kind));
export const HOLMS = byKind('holm').map((p) => ({
  id: p.id, x: p.x, z: p.z, r: p.r * 1.04, top: p.y0, base: -5, seed: p.seed, walk: true, piece: p,
}));
export const holmById = (id) => HOLMS.find((h) => h.id === id);

// Csónakház az elágazásnál: két végén nyitott, belül végig járható.
export const BOATHOUSE = (() => {
  const len = 21 - 2 * GAP.medium, mid = 21 / 2; // a két dokk széle közti 21 m közepén
  return { x: FORK.x - Math.sin(FORK.yaw) * mid, z: FORK.z - Math.cos(FORK.yaw) * mid, yaw: FORK.yaw, len, w: 7, y: FORK.y };
})();

// A perem szabálytalan, de az útvonal belépő és kilépő pontján pontosan p.r távol van.
const near = (a, b, w) => 1 - smoothstep(w * 0.5, w, Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))));
const outward = (yaw) => Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
export function rim(t, phi) {
  const s = t.seed, { yaw, turn, r } = t.piece;
  const door = Math.max(near(phi, outward(yaw + Math.PI), 0.9), near(phi, outward(yaw + turn), 0.9));
  return lerp(t.r * (1 + 0.07 * Math.sin(2 * phi + s) + 0.05 * Math.sin(3 * phi + s * 2.1) + 0.05 * Math.sin(5 * phi + s * 1.7) + 0.025 * Math.sin(9 * phi + s * 0.7)), r, door);
}
export const bump = (x, z) => (noise(x * 0.11 + 50, z * 0.11 + 50) - 0.5) * 0.3;

// A játék szerinti talaj: csak a szigetek teteje, a többi járható rész ütköző test.
export function heightAt(x, z) {
  let best = -Infinity;
  for (const t of HOLMS) {
    const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz);
    if (d < t.r * 1.2 && t.top > best && d <= rim(t, Math.atan2(dz, dx))) best = t.top + bump(x, z);
  }
  return best;
}

export const { cp1, cp2, cp3, cp4 } = M;
export const box = ROUTE.reduce((b, [x, z]) => ({ x0: Math.min(b.x0, x), x1: Math.max(b.x1, x), z0: Math.min(b.z0, z), z1: Math.max(b.z1, z) }), { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 });
export const LENGTH = c.length;
export { onPiece, gateAt, nearest };

// ---- Akadályok az úton: { darab, hol (előre a közepétől), magasság, vastagság, fajta } ----
const quay = PIECES[0], piers = byKind('pier');
export const HURDLES = [
  { on: quay, along: 2, h: STEP.low, d: 1.1, look: 'crates' },
  { on: quay, along: 15, h: STEP.low, d: 0.9, look: 'crates' },
  { on: piers[4], along: -3, h: STEP.low, d: 0.9, look: 'barrels' },
  { on: piers[4], along: 6, h: STEP.low, d: 0.9, look: 'crates' },
  { on: holmById('Rack').piece, along: -7, h: STEP.low, d: 0.8, look: 'stones' },
  { on: holmById('Vagg').piece, along: -4, h: STEP.low, d: 0.8, look: 'stones' },
].map((o) => ({ ...o, w: Math.min(o.on.w, 11) + (o.look === 'stones' ? 4 : 0), ...onPiece(o.on, o.along), yaw: o.on.yaw }));

export const START = gateAt(M.start, 9);
export const CHECKPOINTS = [gateAt(M.cp1, 6.2), gateAt(M.cp2, 9), gateAt(M.cp3, 9), gateAt(M.cp4, 9)];
export const GOAL = gateAt(M.goal, 9);
for (const g of [CHECKPOINTS[1], CHECKPOINTS[2], CHECKPOINTS[3], GOAL]) g.y = heightAt(g.x, g.z);

const boats = byKind('boat'), stairs = byKind('stairs'), walks = byKind('walk'), skerries = byKind('skerry');
const on = (p, along = 0, side = 0, h = 1.1) => onPiece(p, along, side, h);
export const PICKUPS = [
  on(quay, 2, 0, 2.2), on(piers[1], 0), on(piers[4], 0),
  { x: BOATHOUSE.x, y: BOATHOUSE.y + 1.1, z: BOATHOUSE.z }, // a csónakházban
  on(boats[1]), on(boats[2], 2), on(skerries[1], 0, 1.5),
  on(holmById('Rack').piece, -2), on(holmById('Tuss').piece), on(stairs[0], 3),
  { x: M.fly.x, y: M.fly.y + 1.1, z: M.fly.z }, // útba esik a kötelező repülés előtt
  on(holmById('Vagg').piece, 0), on(stairs[2], 2), on(walks[0], 4.4 + GAP.medium / 2, 0, 2.2), on(stairs[3], 0),
];

// Az útvonal a rejtett rövidítéssel: a kerülő pontjai helyett egyenesen a csónakházon át.
export const SHORTCUT_ROUTE = ROUTE.filter(([x, z]) => {
  const dx = x - FORK.x, dz = z - FORK.z, sn = Math.sin(FORK.yaw), cs = Math.cos(FORK.yaw);
  return !(-dx * sn - dz * cs > -6 && -dx * sn - dz * cs < 28 && Math.abs(dx * cs - dz * sn) > 1);
});
