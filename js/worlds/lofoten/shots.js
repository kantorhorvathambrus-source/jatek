import { MARKS, byKind, holmById, onPiece } from './layout.js';

// Rögzített kameraállások a grafikai fázisok összehasonlításához: ?world=lofoten&shot=1..6
// A figura mögül néznek, mint játék közben. Ne változtasd őket, különben a régi és az új
// képek nem vethetők össze.
const shot = (name, { x, y, z }, yaw, turn = 0) => {
  yaw += turn * Math.PI / 180;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  return { name, player: { x, y, z, yaw }, eye: [x + sin * 6.5, y + 3.4, z + cos * 6.5], look: [x - sin * 4, y + 1.1, z - cos * 4] };
};
const on = (p, along) => [onPiece(p, along), p.yaw];
export const SHOTS = [
  shot('kikoto', MARKS.start, 0),
  shot('molok', ...on(byKind('pier')[3], -3)),
  shot('csonakok', ...on(byKind('boat')[0], -1), -8),
  shot('halszaritok', ...on(holmById('Rack').piece, -10)),
  shot('fjord', onPiece(holmById('Hopp').piece, 9.6), MARKS.fly.yaw),
  shot('kilato', ...on(byKind('stairs').at(-1), 7), 0),
];
export const SHOT_TIME = 20000; // ms: ennél a pillanatnál áll a víz és a szél
