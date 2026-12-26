// Véletlen és zaj, mindig ugyanabból a magból: a pálya minden indításkor egyforma.
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// 0..1 közötti, sima zaj. A period megadásával csempézhető (egész szám).
export function noise(x, y, period = 0, periodY = period) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const w = (n, p) => (p ? ((n % p) + p) % p : n);
  const x0 = w(xi, period), x1 = w(xi + 1, period), y0 = w(yi, periodY), y1 = w(yi + 1, periodY);
  return lerp(lerp(hash(x0, y0), hash(x1, y0), u), lerp(hash(x0, y1), hash(x1, y1), u), v);
}

export function fbm(x, y, octaves = 4, period = 0) {
  let sum = 0, amp = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y, period) * amp;
    total += amp;
    x *= 2; y *= 2; period *= 2; amp *= 0.5;
  }
  return sum / total;
}
