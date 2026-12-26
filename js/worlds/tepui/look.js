import * as THREE from 'three';
import { noise, rng, lerp } from '../../gfx/noise.js';
import { wallGeometry } from '../../gfx/rock.js';
import { mergeGeometries } from '../../gfx/geo.js';
import { TEPUIS, byId, rim, bump, distToPath, ROUTE, FALL_LEDGE, CANYON } from './layout.js';

// A tepuis világ beállításai a közös grafikai modulokhoz (js/gfx/).

// A késő délutáni nap délnyugat felől süt a rajtnál látható falakra.
export const AIR = {
  sun: new THREE.Vector3(-0.56, 0.5, 0.66).normalize(),
  haze: 0xb4c3d6, zenith: [0.16, 0.42, 0.95], warm: [1.0, 0.72, 0.46], glow: 0.5,
  cloudDark: [0.72, 0.60, 0.68], cloudLight: [1.08, 0.88, 0.70],
  light: 0xc4d6ff, shade: 0x9a8a62, ambient: 2.3,
  sunColor: 0xffcf96, sunPower: 3.6,
  fog: [40, 900],
};

export const MATERIALS = {
  id: 'tepui',
  rock: { rock: { tile: 8, wide: 44, band: 34, shift: 0.13 }, cliff: { tile: 31, wide: 176, band: 150, shift: 0.4 } },
};
const own = (name) => `tepui/${name}`, shared = (name) => `kozos/${name}`;
export const TEXTURES = {
  tFoltok: shared('foltok'), tSzikla: own('szikla-szin'), tSziklaN: own('szikla-normal'), tSzemcse: shared('szemcse'), tRetegek: own('retegek'),
  tAlap: own('avar-szin'), tMoha: shared('moha-szin'), tSar: own('sar-szin'), tKo: own('ko-szin'), tOsveny: shared('osveny-szin'),
  tAlapN: own('avar-normal'), tMohaN: shared('moha-normal'), tSarN: own('sar-normal'), tKoN: own('ko-normal'), tOsvenyN: shared('osveny-normal'),
};

// phi: a hegy melyik oldalán, out: a faltól mért távolság
export const FALLS = [
  { t: byId('Urias'), phi: 2.13, width: 15, out: 7, puffs: 16, size: 24 },
  { t: byId('Urias'), phi: 1.83, width: 6, out: 6, puffs: 6, size: 15 },
  { t: byId('Eszak'), phi: 1.3, width: 9, out: 6, puffs: 7, size: 20 },
  { t: byId('A'), phi: FALL_LEDGE.phi - 0.06, width: 8, out: 6.2, puffs: 9, size: 7 },
  { t: byId('Nyugat'), phi: 0.1, width: 9, out: 7, puffs: 5, size: 20 },
];
export const WATER = {
  falls: FALLS, rim, mist: TEPUIS.filter((t) => t.id !== 'Amag'),
  stream: Array.from({ length: 23 }, (_, i) => { // patak a dzsungel medrében
    const x = -50 + i * 5, z = CANYON.z + 0.6 - noise(x * 0.25, 3) * 1.2;
    return [-1, 1].map((s) => ({ x, y: -5.6, z: z + s * 4.6, u: s * 0.4, v: x / 14, a: 1 }));
  }),
};

const wetPhi = FALL_LEDGE.phi - 0.06;
export const SITE = {
  rim, bump,
  clear: (x, z) => distToPath(ROUTE, x, z),
  wide: (big) => MATERIALS.rock[big ? 'cliff' : 'rock'].wide,
  falls: (t) => FALLS.filter((f) => f.t.id === t.id),
  wet: (t) => (t.id === 'A' ? wetPhi : undefined),
  spring: (t) => (t.id === 'A' ? [t.x + Math.cos(wetPhi) * rim(t, wetPhi), t.z + Math.sin(wetPhi) * rim(t, wetPhi)] : undefined),
};

// Az óriáshegyek mellett magányosan álló, a faltól elvált kőtornyok.
export function towersGeometry() {
  const rand = rng(515), list = [];
  for (const [id, spots] of [['Urias', [[2.75, 9], [1.42, 7.5], [1.27, 5.5]]], ['Eszak', [[1.95, 8], [0.72, 6.5]]], ['Kelet', [[2.5, 8], [1.75, 6]]], ['Nyugat', [[0.62, 7], [-0.35, 8]]]]) {
    const t = byId(id);
    for (const [phi, r] of spots) {
      const d = rim(t, phi) + r * 1.3 + 3;
      const g = wallGeometry({ tower: true, id: '', x: t.x + Math.cos(phi) * d, z: t.z + Math.sin(phi) * d, r, top: lerp(t.base, t.top, 0.5 + rand() * 0.28), base: t.base, seed: 60 + list.length }, SITE);
      g.setIndex(Array.from(g.index.array.slice(0, g.index.count / 2)));
      list.push(g);
    }
  }
  return mergeGeometries(list);
}
