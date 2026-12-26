import * as THREE from 'three';
import { ROOM } from './layout.js';

// A játszóház beállításai a közös grafikai modulokhoz (js/gfx/).
// Meleg délutáni nap süt be a bal oldali fal ablakain.
export const AIR = {
  sun: new THREE.Vector3(-0.82, 0.40, 0.41).normalize(),
  haze: 0xf6dcb8, light: 0xfff4e6, shade: 0xe6c9a8, ambient: 2.0,
  sunColor: 0xffcf8f, sunPower: 4.6,
  fog: [110, 900],
  shadow: { reach: 17, far: 130, lift: 70 },
};

// Ablakok a bal oldali falon: közép (z), fél szélesség, alja, teteje
export const WINDOWS = [108, 40, -28, -96, -164, -226].map((z) => ({ z, half: 26, low: 17, high: 84 }));

// A napfény útja: a pontból a nap felé húzott egyenes átmegy-e valamelyik ablakon. Így a
// padlóra az ablakok fénye vetül, a keretek és az osztók árnyékával.
const f = (v) => v.toFixed(3);
const { sun } = AIR;
export const SUN_MASK = {
  name: 'windowLight',
  code: /* glsl */`
    float windowLight(vec3 p) {
      float t = max(p.x - ${f(ROOM.x0 + 0.5)}, 0.0) / ${f(-sun.x)};
      float z = p.z + t * ${f(sun.z)}, y = p.y + t * ${f(sun.y)}, s = 0.35 + t * 0.008, lit = 0.0;
      ${WINDOWS.map((w) => `lit = max(lit, smoothstep(${f(w.half)} + s, ${f(w.half)} - s, abs(z - ${f(w.z)})) * smoothstep(-s, s, abs(z - ${f(w.z)}) - 0.8));`).join('\n      ')}
      return lit * smoothstep(${f(WINDOWS[0].low)} - s, ${f(WINDOWS[0].low)} + s, y) * smoothstep(${f(WINDOWS[0].high)} + s, ${f(WINDOWS[0].high)} - s, y) * smoothstep(-s, s, abs(y - 52.0) - 0.8);
    }`,
};

// Az anyaglap rétegei (assets/jatszohaz/anyagok-*.jpg)
export const LAYER = { wood: 0, plastic: 1, plush: 2, paper: 3, cloth: 4, floor: 5 };
export const SURFACES = { id: 'jatszohaz', folder: 'jatszohaz', layers: 6, gain: 2.05, bump: 1.5, spots: 0.1, shine: [0.85, 0.9, 1, 1, 1, 0.55], sunMask: SUN_MASK };

// Összehangolt színek: néhány telt szín, sok krém és fa.
export const C = {
  coral: 0xf0604a, mustard: 0xffb92e, teal: 0x1fa9a4, navy: 0x34589a, mint: 0x8fdcae, lilac: 0xb08be0, sky: 0x6fbdf0,
  cream: 0xf7ead0, white: 0xfffaf0, wood: 0xd9ab72, oak: 0xb98350, dark: 0x5a3d2c, bear: 0xb07a4c, bearLight: 0xe6c79c,
};
export const TOYS = [C.coral, C.mustard, C.teal, C.navy, C.mint, C.lilac];
