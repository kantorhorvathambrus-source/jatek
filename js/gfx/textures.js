import * as THREE from 'three';
import { noise, fbm, rng, smoothstep, clamp } from './noise.js';

// Kódból generált, csempézhető mintázatok. Többnyire világosszürkék, mert a
// tényleges színt a csúcsszínek adják; a textúra csak részletet szoroz hozzá.
function make(w, h, pixel, { repeat = true, srgb = true } = {}) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b, a = 1] = pixel(x / w, y / h);
    const i = (y * w + x) * 4;
    data[i] = clamp(r) * 255; data[i + 1] = clamp(g) * 255; data[i + 2] = clamp(b) * 255; data[i + 3] = clamp(a) * 255;
  }
  const t = new THREE.DataTexture(data, w, h);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// Homokkő: vízszintes rétegek, függőleges repedések, szemcse.
export const rockTexture = () => make(512, 512, (u, v) => {
  const wave = fbm(u * 4, v * 4, 3, 4) * 0.05;
  const layers = noise(3, (v + wave) * 26, 26) * 0.55 + noise(9, (v + wave) * 64, 64) * 0.45;
  const wander = u + (noise(u * 6, v * 9, 6, 9) - 0.5) * 0.022; // a hasadékok alig kanyarognak
  const line = Math.abs(noise(wander * 18, 3, 18) - 0.5);
  const crack = Math.max(smoothstep(0, 0.07, line), smoothstep(0.55, 0.4, noise(u * 18, v * 5, 18, 5)));
  const joint = smoothstep(0.02, 0.1, Math.abs(noise(5, (v + wave) * 13, 13) - 0.5));
  const grain = noise(u * 128, v * 128, 128);
  const l = 0.62 + layers * 0.3 + (grain - 0.5) * 0.14;
  const s = l * (0.74 + 0.26 * crack) * (0.84 + 0.16 * joint);
  return [s, s * 0.985, s * 0.96];
});

// Talaj: foltok és fűszálszerű rövid vonások.
export const groundTexture = () => make(512, 512, (u, v) => {
  const patch = fbm(u * 5, v * 5, 4, 5);
  const blades = noise(u * 190, v * 50, 0) * 0.5 + noise(u * 60, v * 200, 0) * 0.5;
  const s = 0.5 + patch * 0.34 + blades * 0.24;
  return [s * (0.95 + patch * 0.12), s, s * 0.86];
});

// Kitaposott homokos ösvény kavicsokkal.
export const trailTexture = () => make(512, 512, (u, v) => {
  const base = fbm(u * 8, v * 8, 4, 8);
  const pebble = smoothstep(0.7, 0.8, noise(u * 80, v * 80, 80)) + (noise(u * 160, v * 160, 160) - 0.5) * 0.5;
  const s = 0.76 + base * 0.24 - pebble * 0.07;
  return [s, s * 0.98, s * 0.93];
});

export const barkTexture = () => make(128, 256, (u, v) => {
  const ridges = Math.abs(fbm(u * 8, v * 3, 3, 0) - 0.5) * 2;
  const s = 0.5 + smoothstep(0, 0.4, ridges) * 0.4 + noise(u * 64, v * 64, 64) * 0.12;
  return [s, s * 0.97, s * 0.92];
});

// Lefelé nyúló vízszálak.
export const waterTexture = () => make(128, 256, (u, v) => {
  const s = fbm(u * 14, v * 3, 3, 0) * 0.6 + noise(u * 40, v * 8, 8) * 0.4;
  const fade = smoothstep(0, 0.06, v) * smoothstep(1, 0.94, v); // a csempehatár elrejtése
  const a = 0.45 + smoothstep(0.35, 0.65, s) * 0.55 * (0.5 + 0.5 * fade);
  const c = 0.78 + s * 0.3;
  return [c * 0.94, c, c * 1.02, a];
});

// Lágy, foltos pára; a függőleges széleken elhalványul.
export const mistTexture = () => make(256, 64, (u, v) => {
  const a = smoothstep(0.3, 0.75, fbm(u * 6, v * 2, 4, 0) * 0.7 + 0.25);
  const seam = smoothstep(0, 0.1, u) * smoothstep(1, 0.9, u);
  return [1, 1, 1, (0.35 + a * 0.65 * seam) * smoothstep(0, 0.45, v) * smoothstep(1, 0.5, v)];
});

export const puffTexture = () => make(64, 64, (u, v) => {
  const d = Math.hypot(u - 0.5, v - 0.5) * 2;
  return [1, 1, 1, smoothstep(1, 0.1, d) * (0.6 + 0.4 * fbm(u * 5, v * 5, 3))];
}, { repeat: false });

export const cloudTexture = () => make(256, 256, (u, v) => {
  const s = fbm(u * 5, v * 5, 5, 5);
  return [s, s, s];
}, { srgb: false });

// Növényatlasz, négy mező: lombtömeg | páfránylevél / levélcsokor | kéreg.
export const ATLAS = { leaves: [0, 0], frond: [0.5, 0], cluster: [0, 0.5], bark: [0.5, 0.5] };
export const atlasUV = (tile, u, v) => [
  ATLAS[tile][0] + 0.012 + clamp(u) * 0.476, ATLAS[tile][1] + 0.012 + clamp(v) * 0.476];

export function foliageAtlas() {
  const S = 512, H = S / 2, rand = rng(77);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const leaf = (x, y, len, wide, angle, light) => {
    g.save();
    g.translate(x, y); g.rotate(angle);
    g.fillStyle = `rgb(${light * 0.95 | 0},${light | 0},${light * 0.8 | 0})`;
    g.beginPath(); g.moveTo(0, 0);
    g.quadraticCurveTo(len * 0.45, -wide, len, 0);
    g.quadraticCurveTo(len * 0.45, wide, 0, 0);
    g.fill();
    g.strokeStyle = `rgba(${light * 0.6 | 0},${light * 0.7 | 0},${light * 0.5 | 0},.7)`;
    g.lineWidth = Math.max(1, wide * 0.12);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.92, 0); g.stroke();
    g.restore();
  };
  const area = (ox, oy, draw) => {
    g.save(); g.beginPath(); g.rect(ox, oy, H, H); g.clip(); g.translate(ox, oy); draw(); g.restore();
  };
  // A DataTexture első sora a v = 0, ezért a vászon teteje a kis v.
  area(0, 0, () => {
    g.fillStyle = '#7d8a68'; g.fillRect(0, 0, H, H);
    for (let i = 0; i < 2300; i++) {
      leaf(rand() * H, rand() * H, 9 + rand() * 11, 2.6 + rand() * 3, rand() * 6.28, 135 + i / 2300 * 70 + rand() * 45);
    }
  });
  area(H, 0, () => { // egy levél: a szár a v = 0-nál kezdődik, u = 0,5 a középvonal
    for (let i = 0; i < 26; i++) {
      const y = 6 + i * 9.2, len = H * 0.46 * Math.sin(Math.PI * (0.16 + 0.8 * i / 26)) + 8;
      for (const side of [-1, 1]) leaf(H / 2, y, len, 6.5, side > 0 ? 0.55 : Math.PI - 0.55, 170 + rand() * 80);
    }
    g.fillStyle = '#b7c08e'; g.fillRect(H / 2 - 2, 0, 4, H - 10);
  });
  area(0, H, () => {
    for (let i = 0; i < 90; i++) {
      const t = rand() * 6.28, r = Math.sqrt(rand()) * H * 0.34;
      leaf(H / 2 + Math.cos(t) * r, H / 2 + Math.sin(t) * r, 24 + rand() * 14, 8 + rand() * 5, t + (rand() - 0.5) * 1.6, 130 + rand() * 120);
    }
  });
  area(H, H, () => {
    g.fillStyle = '#b5aa9a'; g.fillRect(0, 0, H, H);
    for (let i = 0; i < 160; i++) {
      const l = 95 + rand() * 130;
      g.strokeStyle = `rgba(${l},${l * 0.95},${l * 0.88},.6)`; g.lineWidth = 1 + rand() * 5;
      const x = rand() * H;
      g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 14 * rand(), 80, x - 14 * rand(), 170, x, H); g.stroke();
    }
  });
  const img = g.getImageData(0, 0, S, S).data;
  const data = new Uint8Array(img.buffer.slice(0));
  // Az átlátszó részek zöldek legyenek, különben sötét szegély látszana a leveleken.
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 128) { data[i] = 150; data[i + 1] = 165; data[i + 2] = 120; }
  const t = new THREE.DataTexture(data, S, S);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
