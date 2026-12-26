import * as THREE from 'three';

// A lofoteni világ beállításai a közös grafikai modulokhoz (js/gfx/).
// Alacsony, arany északi nap délnyugatról; hideg kék árnyékok.
export const AIR = {
  sun: new THREE.Vector3(-0.66, 0.27, 0.70).normalize(),
  haze: 0xa9bdd4, zenith: [0.13, 0.30, 0.66], warm: [1.0, 0.58, 0.26], glow: 0.6,
  cloudDark: [0.46, 0.48, 0.62], cloudLight: [1.0, 0.68, 0.46], clouds: 0.2,
  light: 0x9dbdf2, shade: 0x5c6a80, ambient: 2.1,
  sunColor: 0xffb870, sunPower: 4.4,
  fog: [60, 1050],
  shadow: { reach: 17, far: 130, lift: 70 },
};

export const MATERIALS = {
  id: 'lofoten', snow: true,
  glsl: {
    STREAK: [0.42, 0.42, 0.46], STREAK_PALE: [0.52, 0.50, 0.50],
    LICHEN_A: [0.44, 0.45, 0.36], LICHEN_B: [0.55, 0.36, 0.08], RUST: [1.06, 0.97, 0.92],
    MOSS_A: [0.045, 0.062, 0.016], MOSS_B: [0.25, 0.27, 0.075],
    SOIL_A: [0.58, 0.60, 0.66], SOIL_B: [0.80, 0.82, 0.88], HANG: [0.20, 0.23, 0.06], DRY: [1.22, 1.04, 0.70],
    TILE_BASE: 3.1, TILE_MUD: 3.6, TILE_STONE: 6.5, TILE_SIDE: 6.5, GAIN_BASE: 1.35, GAIN_MOSS: 1.2, GAIN_MUD: 0.9, GAIN_STONE: 0.72,
    STEEP_FROM: 0.2, STEEP_TO: 0.34, TRAIL_TINT: [0.52, 0.57, 0.66],
    SNOW_FROM: 44, SNOW_FULL: 120,
  },
  rock: { rock: { tile: 9, wide: 52, band: 210, shift: 0.02 }, cliff: { tile: 26, wide: 190, band: 210, shift: 0.02 } },
};
const own = (name) => `lofoten/${name}`, shared = (name) => `kozos/${name}`;
export const TEXTURES = {
  tFoltok: shared('foltok'), tSzikla: own('granit-szin'), tSziklaN: own('granit-normal'), tSzemcse: shared('szemcse'), tRetegek: own('granit-retegek'),
  tAlap: own('fu-szin'), tMoha: shared('moha-szin'), tSar: own('kavics-szin'), tKo: own('granit-szin'), tOsveny: shared('osveny-szin'),
  tAlapN: own('fu-normal'), tMohaN: shared('moha-normal'), tSarN: own('kavics-normal'), tKoN: own('granit-normal'), tOsvenyN: shared('osveny-normal'),
};

// Az anyaglap rétegei (assets/lofoten/anyagok-*.jpg)
export const LAYER = { deck: 0, siding: 1, slate: 2, masonry: 3, timber: 4, net: 5 };
export const SURFACES = { id: 'lofoten', folder: 'lofoten', layers: 6, gain: 1.7, water: 0.35, shine: [1, 0.8, 0.85, 1, 1, 1] };

export const SEA = { deep: [0.008, 0.042, 0.072], shallow: [0.04, 0.24, 0.26], foam: [0.80, 0.86, 0.90], waves: 0.11, tile: 17 };
export const PAINT = { red: 0x9c2417, dark: 0x7d1c14, ochre: 0xc58a2e, white: 0xe9e6dc, wood: 0x9a9187, fresh: 0xb08a5e, slate: 0x6c727c, stone: 0x9b9892 };
