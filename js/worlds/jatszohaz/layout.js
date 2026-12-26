// Az óriás játszóház alaprajza: útvonal, akadályok, a szoba mérete. Itt nincs látvány.
// A padló szintje y = 0, és "láva": aki leesik, visszakerül. A figura játékméretű,
// a szoba hozzá képest hatalmas. A rések és lépcsők mérete a reach.js-ből, vagyis a config.js-ből jön.
import { lerp } from '../../gfx/noise.js';
import { Course, onPiece, gateAt, nearest } from '../../course.js';
import { GAP, STEP, FLIGHT_GAP, bounceFor, bounceLength, jumpLength } from '../../reach.js';

const c = new Course({ x: -34, y: 1.6, z: 92, yaw: 0 });
const M = c.marks;

// ---- 1. Játékosláda teteje, építőkocka-lépcső ----
c.mark('start', -5);
c.run('lid', 17, 11);
for (let i = 0; i < 6; i++) {
  c.gap(i % 2 ? GAP.small * 0.6 : GAP.small * 0.8, i % 2 ? STEP.high : STEP.low);
  c.run('block', 5, 5.6 - (i % 2) * 0.8, { id: i });
}
// ---- 2. Könyvhíd ----
c.gap(GAP.small);
c.run('book', 11, 7.4, { id: 0 });
c.gap(GAP.small, STEP.low);
c.run('book', 9, 7, { id: 1 });
// Az elágazás: a könyvek kikerülik a dobot, amely lent rejtőzik közöttük (rövidítés).
export const FORK = c.mark('fork', -9);
c.pad('book', 9, 90, { id: 2, corner: true });
c.run('book', 10, 6.4, { id: 3 });
c.pad('book', 8, -90, { id: 4, corner: true });
const SKIP = { height: 6.4, drop: 2.6, size: 5 }; // a rejtett dob: ilyen magasra dob, ennyivel lejjebb van
SKIP.first = jumpLength(-SKIP.drop) - SKIP.size * 0.5; // a dob közepére érkezik
SKIP.next = bounceLength(SKIP.height, SKIP.drop) - SKIP.size * 0.5 - 2.5;
export const SKIP_LENGTH = SKIP.first + SKIP.size + SKIP.next;
c.run('book', SKIP_LENGTH + 1 - 2 * GAP.small, 6.4, { id: 5 }); // így a két oldalág egy vonalba kerül
c.gap(GAP.small);
c.pad('book', 8, -90, { id: 7, corner: true });
c.run('book', 10, 6.4, { id: 8 });
c.pad('book', 9, 90, { id: 9, corner: true });
c.run('book', 9, 7.4, { id: 10 });
c.mark('cp1', 5);
// ---- 3. Labdamedence ----
c.forward(0.6).up(-2.4);
export const PIT = c.run('pit', 27, 15);
c.forward(0.6);
// ---- 4. Szivacslépcső a csúszdához ----
c.up(STEP.high);
for (let i = 0; i < 5; i++) { c.run('foam', 4.2, 7.5 - i * 0.3, { id: i }); c.gap(0.05, STEP.high); }
c.run('tower', 8, 7);
// ---- 5. Csúszda ----
export const SLIDE_TOP = c.mark('slide');
c.run('slide', 17, 5.4, { up: -4.4 });
c.pad('chute', 8, -45);
c.run('slide', 17, 5.4, { up: -4.4 });
c.gap(GAP.small * 0.7, -0.6);
c.run('cushion', 14, 10);
c.mark('cp2', 7);
// ---- 6. Trambulinok: a rugalmasság akkora, hogy középről középre dobjanak ----
const HOP = { height: 4.6, up: 1.5, size: 6 };
c.gap(jumpLength(-0.8) - HOP.size / 2, -0.8);
for (let i = 0; i < 3; i++) {
  c.run('tramp', HOP.size, 7, { id: i, bounce: bounceFor(HOP.height) });
  c.gap(bounceLength(HOP.height, HOP.up) - HOP.size, HOP.up);
}
// ---- 7. Forgó elemek ----
for (let i = 0; i < 3; i++) {
  c.pad('disc', 12.5, 0, { id: i, r: 6.25, speed: [0.95, -1.15, 1.3][i] });
  if (i < 2) c.gap(GAP.medium, i ? 0 : STEP.low);
}
// ---- 8. Kisvonat ----
c.gap(GAP.small);
c.run('station', 11, 9, { id: 0 });
export const TRAIN = { from: c.mark('train'), gap: 27, drop: STEP.low, speed: 3.4, wagon: 5.2, w: 5.4, r: 8.5 };
c.gap(TRAIN.gap);
c.run('station', 11, 9, { id: 1 });
c.mark('cp3', 6);
// ---- 9. Vonalzó a polcra, repülés a két polc között ----
c.pad('station', 9, 60, { id: 2, corner: true });
c.run('ruler', 21, 5, { up: 6.2 });
c.pad('shelf', 11, 75, { id: 0 });
c.run('shelf', 14, 11, { id: 0 });
c.mark('fly', 5);
export const VALLEY = { from: c.mark('edge'), gap: FLIGHT_GAP };
c.gap(FLIGHT_GAP, -0.6);
c.run('shelf', 27, 11, { id: 1 }); // a siklás is elférjen rajta
c.mark('cp4', 8);
// ---- 10. A lépcsős polcon a legfelső szintre ----
c.gap(GAP.small * 0.5, STEP.high);
c.run('book', 5, 7, { id: 11, onShelf: true });
c.gap(GAP.small * 0.6, STEP.high);
c.run('book', 5, 7, { id: 12, onShelf: true });
c.gap(GAP.small * 0.8, STEP.high);
c.run('shelf', 16, 11, { id: 2 });
c.gap(jumpLength(0.4) - 2.8, 0.4);
c.run('tramp', 5.6, 7, { id: 3, bounce: bounceFor(8) });
c.gap(bounceLength(8, 5.6) - 2.8 - 3.5, 5.6);
c.run('shelf', 22, 11, { id: 3 });
c.mark('goal', 10);

export const PIECES = c.pieces, ROUTE = c.route, MARKS = M;
export const byKind = (...kinds) => PIECES.filter((p) => kinds.includes(p.kind));

// A rejtett trambulin: a kettéágazó könyvek között, lejjebb.
export const DRUM = (() => {
  const d = SKIP.first + SKIP.size / 2;
  return { x: FORK.x - Math.sin(FORK.yaw) * d, z: FORK.z - Math.cos(FORK.yaw) * d, y: FORK.y - SKIP.drop, yaw: FORK.yaw, size: SKIP.size, w: 6, bounce: bounceFor(SKIP.height) };
})();

// ---- A vonat pályája: két egyenes és két félkör, végig kocsikkal ----
const straight = TRAIN.gap + 9, round = Math.PI * TRAIN.r;
TRAIN.count = Math.floor((2 * straight + 2 * round) / TRAIN.wagon);
TRAIN.length = 2 * straight + 2 * round;
TRAIN.spacing = TRAIN.length / TRAIN.count;
TRAIN.y = TRAIN.from.y - TRAIN.drop;
// d: megtett út a pályán; visszaadja a helyet és az irányt. Az első egyenes az út iránya.
export function trackAt(d) {
  const { from, r } = TRAIN, L = TRAIN.length, f = from.yaw;
  d = ((d % L) + L) % L;
  let u, v, a; // u: előre, v: balra a pálya kezdetétől, a: elfordulás
  if (d < straight) [u, v, a] = [d, 0, 0];
  else if (d < straight + round) { a = (d - straight) / r; u = straight + Math.sin(a) * r; v = r - Math.cos(a) * r; }
  else if (d < 2 * straight + round) [u, v, a] = [2 * straight + round - d, 2 * r, Math.PI];
  else { a = Math.PI + (d - 2 * straight - round) / r; u = Math.sin(a) * r; v = r - Math.cos(a) * r; }
  u -= 4.5; // az egyenes a két állomás alatt kezdődik és végződik
  return { x: from.x - Math.sin(f) * u - Math.cos(f) * v, z: from.z - Math.cos(f) * u + Math.sin(f) * v, yaw: f + a };
}

export const box = ROUTE.reduce((b, [x, z]) => ({ x0: Math.min(b.x0, x), x1: Math.max(b.x1, x), z0: Math.min(b.z0, z), z1: Math.max(b.z1, z) }), { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 });
export const LENGTH = c.length;

// A szoba: a polcok a hátsó fal mellett állnak.
const wallZ = byKind('shelf')[0].z - 8;
export const ROOM = { x0: box.x0 - 44, x1: box.x1 + 40, z0: wallZ, z1: box.z1 + 46, h: 96 };

// ---- Akadályok és tárgyak ----
const on = (p, along = 0, side = 0, h = 1.1) => onPiece(p, along, side, h);
const books = byKind('book'), shelves = byKind('shelf'), discs = byKind('disc'), stations = byKind('station');
export const FOAMS = [[-5, -3.6, 6], [3, 3.4, 6.4], [9.5, -2.6, 7]].map(([along, side, w], i) => ({ ...onPiece(PIT, along, side), yaw: PIT.yaw, w, d: 1.6, h: 1.5, id: i }));
export const HURDLES = [
  { on: shelves[1], along: 0, h: STEP.low, d: 1, w: 9.6, look: 'pencils' },
  { on: byKind('station')[1], along: -1.5, h: STEP.low, d: 0.9, w: 8.4, look: 'pencils' },
  { on: shelves.at(-1), along: -3, h: STEP.low, d: 1, w: 9.6, look: 'pencils' },
].map((h) => ({ ...h, ...onPiece(h.on, h.along), yaw: h.on.yaw }));

export const START = gateAt(M.start, 9);
export const CHECKPOINTS = [gateAt(M.cp1, 7), gateAt(M.cp2, 9), gateAt(M.cp3, 8.4), gateAt(M.cp4, 9.6)];
export const GOAL = gateAt(M.goal, 9.6);
export const PICKUPS = [
  on(PIECES[0], 4), on(PIECES[2]), on(PIECES[5]), on(books[5]),
  { x: DRUM.x, y: DRUM.y + 4.2, z: DRUM.z }, // a rejtett dob fölött
  on(PIT, -8, 3.5), on(PIT, 7, 3.5), on(byKind('slide')[0], 0), on(byKind('slide')[1], 0),
  on(byKind('tramp')[1], 0, 0, 3), on(discs[1], 4, 0), { x: lerp(TRAIN.from.x, M.cp3.x, 0.42), y: TRAIN.y + 1.2, z: lerp(TRAIN.from.z, M.cp3.z, 0.42) },
  on(byKind('ruler')[0], 0), { x: M.fly.x, y: M.fly.y + 1.1, z: M.fly.z }, // útba esik a kötelező repülés előtt
  on(shelves[2], -10), on(shelves[3], 2),
];

// Az útvonal a rejtett rövidítéssel.
export const SHORTCUT_ROUTE = ROUTE.filter(([x, z]) => {
  const dx = x - FORK.x, dz = z - FORK.z, sn = Math.sin(FORK.yaw), cs = Math.cos(FORK.yaw);
  return !(-dx * sn - dz * cs > -6 && -dx * sn - dz * cs < SKIP_LENGTH + 6 && Math.abs(dx * cs - dz * sn) > 1);
});
export const heightAt = () => -Infinity;
export { onPiece, nearest };
