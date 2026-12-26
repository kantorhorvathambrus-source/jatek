import { MARKS, PIT, byKind, onPiece } from './layout.js';

// Rögzített kameraállások a grafikai fázisok összehasonlításához: ?world=jatszohaz&shot=1..6
// A figura mögül néznek, mint játék közben. Ne változtasd őket, különben a régi és az új
// képek nem vethetők össze.
const shot = (name, { x, y, z }, yaw, turn = 0) => {
  yaw += turn * Math.PI / 180;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  return { name, player: { x, y, z, yaw }, eye: [x + sin * 6.5, y + 3.4, z + cos * 6.5], look: [x - sin * 4, y + 1.1, z - cos * 4] };
};
const on = (p, along, side = 0) => [onPiece(p, along, side), p.yaw];
export const SHOTS = [
  shot('kockalepcso', MARKS.start, 0),
  shot('labdamedence', ...on(PIT, -9)),
  shot('csuszda', ...on(byKind('slide')[0], -5.5)),
  shot('trambulinok', ...on(byKind('cushion')[0], 6.2)),
  shot('vonat', ...on(byKind('station')[0], 1)),
  shot('polcok', ...on(byKind('shelf')[1], -0.5)),
];
export const SHOT_TIME = 20000; // ms: ennél a pillanatnál áll a mozgó látvány
