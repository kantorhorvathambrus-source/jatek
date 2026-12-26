import { CONFIG } from './config.js';

// Mekkorát ugrik és repül a karakter a config.js mostani értékeivel. A pályák ebből
// számolják a rések és lépcsők méretét, így hangoláskor maguktól igazodnak.
const { player: P, flight: F, physics: W, input: I } = CONFIG;
const fallTime = (h) => Math.sqrt(2 * Math.max(0, h) / (W.gravity * W.fallGravityScale));

export const jumpHeight = P.jumpSpeed ** 2 / (2 * W.gravity);

// Ugrás hossza, ha az érkezés "up" méterrel magasabban van.
export const jumpLength = (up = 0) => (P.jumpSpeed / W.gravity + fallTime(jumpHeight - up)) * P.runSpeed;

// Repülés hossza sík talajig: ugrás, repülés az energia végéig, siklás.
export const flightLength = (energy = CONFIG.energy.start) =>
  I.flyHoldMs / 1000 * P.runSpeed + energy * F.maxSeconds * P.flySpeed + F.height / F.glideFallSpeed * P.flySpeed;

// Trambulin: ekkora kezdősebesség kell ahhoz, hogy "h" méter magasra dobjon.
export const bounceFor = (h) => Math.sqrt(2 * W.gravity * h);
export const bounceLength = (h, up = 0) => (bounceFor(h) / W.gravity + fallTime(h - up)) * P.runSpeed;

// A pályák ezeket használják: az ugrás ekkora hányada biztonságos egy kezdőnek is.
export const GAP = { small: jumpLength() * 0.44, medium: jumpLength() * 0.54, large: jumpLength() * 0.62 };
export const STEP = { low: jumpHeight * 0.36, high: jumpHeight * 0.56 };
export const FLIGHT_GAP = flightLength(CONFIG.energy.start) * 0.62; // 40% energiából bő tartalékkal
