import * as THREE from 'three';

// A szikla, a talaj és az ösvény anyagai, minden világnak közösen. Világonként csak a
// textúrák, a méretek és a színek térnek el: ezeket a világ look.js fájlja adja meg.
//
// Részletességi szint (CONFIG.quality.levels[].detail):
//   2: normal map, roughness, közeli szemcse
//   1: normal map és roughness, szemcse nélkül
//   0: csak színtextúra, a felület fő iránya szerint egyetlen vetítéssel
//
// A geometriák színcsatornája itt nem szín, hanem maszk:
//   szikla: R = fény-árnyék (repedés sötétje), G = moha, B = nedvesség; aWind = homokos járófelület
//   talaj:  R = sár, G = kő, B = moha; a maradék az alapréteg (avar vagy fű)

// files: { uniform neve: 'mappa/fájl' } az assets/ alatt. A "szin" végű képek színek, a többi adat.
export async function loadTextures(files) {
  const loader = new THREE.TextureLoader(), out = {}, byFile = new Map();
  const load = async (file) => {
    // Relatív cím: almappából (GitHub Pages, /jatek/) is működik.
    const t = await loader.loadAsync(new URL(`../../assets/${file}.jpg`, import.meta.url).href);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    // Anizotróp szűrés: ferdén nézve is éles, de drága, ezért csak a lapos talaj képei kapják.
    const color = /-szin$/.test(file), rock = /szikla|granit/.test(file);
    t.anisotropy = rock ? 2 : color ? 4 : 1;
    if (color || /retegek$/.test(file)) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const results = await Promise.allSettled(Object.entries(files).map(async ([name, file]) => {
    if (!byFile.has(file)) byFile.set(file, load(file)); // ugyanaz a kép több helyen is lehet
    out[name] = await byFile.get(file);
  }));
  const failed = results.find((r) => r.status === 'rejected');
  if (failed) {
    for (const t of Object.values(out)) t.dispose();
    throw new Error('Egy textúra betöltése nem sikerült.', { cause: failed.reason });
  }
  return out;
}

// Alapszínek és méretek: egy világ ezekből bármelyiket felülírhatja (look.glsl).
const DEFAULTS = {
  STREAK: [0.27, 0.235, 0.25],        // sötét vízcsík szorzója
  STREAK_PALE: [0.62, 0.55, 0.47],    // halvány, ásványos csík
  LICHEN_A: [0.42, 0.46, 0.32], LICHEN_B: [0.62, 0.30, 0.07],
  RUST: [1.06, 0.88, 0.78],           // vasas foltok szorzója
  MOSS_A: [0.030, 0.062, 0.012], MOSS_B: [0.19, 0.285, 0.05],
  SOIL_A: [0.62, 0.44, 0.30], SOIL_B: [0.85, 0.72, 0.60], // meredek földpart szorzója
  HANG: [0.17, 0.26, 0.05],           // a partról lecsüngő moha
  DRY: [1.18, 1.0, 0.72],             // kiszáradt talajfoltok szorzója
  TILE_BASE: 2.7, TILE_MOSS: 3.4, TILE_MUD: 4.3, TILE_STONE: 5.1, TILE_SIDE: 4.2,
  GAIN_BASE: 1.1, GAIN_MOSS: 1.45, GAIN_MUD: 1.0, GAIN_STONE: 1.0,
  STEEP_FROM: 0.12, STEEP_TO: 0.24,   // ekkora lejtésnél vált a talaj sziklára
  TRAIL_TINT: [1, 1, 1],
  SNOW_FROM: 0, SNOW_FULL: 0,         // hóhatár méterben, csak ha look.snow igaz
};
const num = (v) => (Number.isInteger(v) ? `${v}.0` : String(v));
const constants = (look) => Object.entries({ ...DEFAULTS, ...look.glsl }).map(([k, v]) =>
  (Array.isArray(v) ? `const vec3 ${k} = vec3(${v.map(num).join(', ')});` : `const float ${k} = ${num(v)};`)).join('\n');

const VERTEX_HEAD = /* glsl */`
  varying vec3 vP;   // hely a tárgy saját terében: álló tárgynál ez a világbeli hely
  varying vec3 vN;
  #ifdef ROCK
    attribute float aWind;
    varying vec3 vWall; // x: a fal mentén mért távolság, y: 0 a tetőn, 1 a hegy lábánál, z: homok
  #endif
`;
const VERTEX_BODY = /* glsl */`
  #include <begin_vertex>
  vP = position;
  vN = normal;
  #ifdef ROCK
    vWall = vec3(uv, aWind);
  #endif
`;

const FRAGMENT_HEAD = /* glsl */`
  varying vec3 vP;
  varying vec3 vN;
  uniform mat3 normalMatrix;
  uniform sampler2D tFoltok;
  vec3 gN;
  float gRough;

  vec3 unpackN(vec3 t, float k) {
    vec2 xy = (t.xy * 2.0 - 1.0) * k;
    return vec3(xy, sqrt(max(0.05, 1.0 - dot(xy, xy))));
  }
  // A térkép dőlését ráülteti a felület saját irányára (vízszintes vetítés).
  vec3 onTop(vec3 t, vec3 n) { return normalize(vec3(t.x + n.x, t.z * n.y, n.z - t.y)); }
`;

const ROCK_HEAD = /* glsl */`
  varying vec3 vWall;
  uniform sampler2D tSzikla, tSziklaN, tSzemcse, tRetegek, tOsveny;
  uniform float uTile, uWide, uBand, uShift;

  // Egy vetítés: szín és dőlés. A deriváltak kívülről jönnek, így elágazásban is szabad olvasni.
  void side(vec2 uv, vec2 dx, vec2 dy, float w, float fine, inout vec3 color, inout vec3 bend, inout float rough) {
    vec3 c = textureGrad(tSzikla, uv, dx, dy).rgb;
    #if DETAIL > 0
      vec3 n = textureGrad(tSziklaN, uv, dx, dy).rgb;
      vec2 tilt = (n.xy * 2.0 - 1.0) * (DETAIL > 1 ? 1.05 : 0.7);
      rough += n.b * w;
      #if DETAIL > 1
        // ugyanaz a minta nagyobb léptékben: elrejti az ismétlődést
        c *= 0.55 + textureGrad(tSzikla, uv * 0.29 + 0.37, dx * 0.29, dy * 0.29).g * 1.4;
        if (fine > 0.01) {
          vec3 g = textureGrad(tSzemcse, uv * 7.0, dx * 7.0, dy * 7.0).rgb;
          tilt += (g.xy * 2.0 - 1.0) * 0.65 * fine;
          c *= 1.0 + (g.b - 0.5) * 1.3 * fine;
        }
      #endif
      bend += vec3(tilt, 0.0) * w;
    #endif
    color += c * w;
  }
`;

const ROCK_COLOR = /* glsl */`
  {
    vec3 n0 = normalize(vN), a = abs(n0), p = vP / uTile, dx = dFdx(p), dy = dFdy(p);
    vec3 detail = vec3(0.0), bx = vec3(0.0), by = vec3(0.0), bz = vec3(0.0);
    float rough = 0.0, fine = 1.0 - smoothstep(9.0, 34.0, length(vViewPosition));
    #if DETAIL > 0
      vec3 w = pow(a, vec3(5.0));
      w /= w.x + w.y + w.z;
      w = max(w - 0.06, 0.0);
      w /= w.x + w.y + w.z;
      if (w.x > 0.0) side(p.zy, dx.zy, dy.zy, w.x, fine, detail, bx, rough);
      if (w.y > 0.0) side(p.xz, dx.xz, dy.xz, w.y, fine, detail, by, rough);
      if (w.z > 0.0) side(p.xy + 0.43, dx.xy, dy.xy, w.z, fine, detail, bz, rough);
      gN = normalize(n0 + vec3(by.x * 0.5 + bz.x, bx.y + bz.y, bx.x - by.y * 0.5));
    #else
      if (a.y > 0.7) side(p.xz, dx.xz, dy.xz, 1.0, 0.0, detail, by, rough);
      else if (a.x > a.z) side(p.zy, dx.zy, dy.zy, 1.0, 0.0, detail, bx, rough);
      else side(p.xy + 0.43, dx.xy, dy.xy, 1.0, 0.0, detail, bz, rough);
      gN = n0;
    #endif

    // Messziről: rétegsor a magasság szerint, hullámos határokkal, nagy színfoltokkal.
    vec2 wall = vec2(vWall.x / uWide, vP.y / uWide);
    #if DETAIL > 0
      vec3 m = texture2D(tFoltok, wall).rgb, m2 = texture2D(tFoltok, wall * 3.0 + 0.31).rgb;
      vec3 s = texture2D(tFoltok, vec2(wall.x * 4.0, vWall.y * 0.35 + m2.r * 0.03)).rgb;
    #else
      // gyenge telefonon egyetlen olvasásból jön a folt és a vízcsík is
      vec3 s = texture2D(tFoltok, vec2(wall.x * 4.0, wall.y * 0.6)).rgb, m = s.brg, m2 = s.gbr;
    #endif
    float level = vP.y / uBand + uShift + ((m.r - 0.5) * 0.09 + (m2.g - 0.5) * 0.022) * (DETAIL > 0 ? 1.0 : 0.16);
    vec3 strata = texture2D(tRetegek, vec2(0.5, level)).rgb;
    float bright = dot(detail, vec3(0.33));
    strata = mix(strata, vec3(dot(strata, vec3(0.36))), smoothstep(0.52, 0.85, m.g) * 0.55);  // kifakult, szürke foltok
    strata = mix(strata, strata * RUST, (1.0 - smoothstep(0.2, 0.5, m.g)) * 0.5);   // vasas, vöröses foltok
    vec3 color = strata * detail * 2.9 * (0.78 + m2.b * 0.44);

    // Vízcsíkok: a peremről induló, lefelé elhaló sötét és halvány sávok.
    float reach = 0.25 + s.r * 0.95;
    float run = (1.0 - smoothstep(reach * 0.5, reach, vWall.y)) * step(0.0001, vWall.y) * (1.0 - a.y);
    float streak = smoothstep(0.52, 0.74, s.g + (bright - 0.3) * 0.25) * run;
    color = mix(color, color * STREAK, streak * 0.85);
    color = mix(color, STREAK_PALE * (0.5 + bright * 1.6), smoothstep(0.66, 0.86, s.b) * run * 0.4);

    #if DETAIL > 0
      // Zuzmó: szürkészöld és elszórva narancs telepek.
      vec3 l = texture2D(tFoltok, wall * 9.0 + m.rg * 0.3).rgb;
      float lichen = smoothstep(0.60, 0.70, l.b + (bright - 0.3) * 0.5) * smoothstep(0.42, 0.6, m2.r) * (1.0 - streak);
      color = mix(color, mix(LICHEN_A, LICHEN_B, smoothstep(0.62, 0.74, l.r)) * (0.55 + bright * 1.5), lichen * 0.62);
    #endif

    // Moha: ahol a geometria jelzi, és a felfelé néző párkányokon.
    float moss = smoothstep(0.42, 0.62, vColor.g * 0.9 + smoothstep(0.3, 0.85, gN.y) * 0.45 + (m2.g - 0.5) * 0.95 + (0.3 - bright) * 0.7);
    vec3 green = mix(MOSS_A, MOSS_B, clamp(bright * 1.5 + (m2.b - 0.5) * 0.8, 0.0, 1.0));
    moss *= 1.0 - vWall.z;
    color = mix(color, green, moss * 0.92);
    gRough = mix(DETAIL > 0 ? clamp(rough * 1.1, 0.8, 1.0) : 0.9, 0.97, moss);

    if (vWall.z > 0.01) { // homokos járófelület
      vec2 q = vP.xz / 3.3;
      color = mix(color, textureGrad(tOsveny, q, dFdx(q), dFdy(q)).rgb * TRAIL_TINT * 0.92, smoothstep(0.3, 0.6, vWall.z + (bright - 0.3) * 0.7));
    }
    color *= mix(1.0, 0.42, vColor.b);
    gRough = mix(gRough, 0.32, vColor.b);
    #ifdef SNOW // hó: a hóhatár fölött, a felfelé néző lapokon és a mélyedésekben ül meg
      float high = smoothstep(SNOW_FROM, SNOW_FULL, vP.y + (m.g - 0.5) * 26.0);
      float snow = smoothstep(0.5, 0.62, high * 0.62 + (gN.y - 0.62) * 1.5 * high + (m2.g - 0.5) * 0.35 + (0.3 - bright) * 0.3);
      color = mix(color, vec3(0.80, 0.86, 0.95) * (0.82 + bright * 0.5), snow);
      gRough = mix(gRough, 0.75, snow);
    #endif
    diffuseColor.rgb = color * vColor.r;
  }
`;

const GROUND_HEAD = /* glsl */`
  uniform sampler2D tAlap, tMoha, tSar, tKo, tAlapN, tMohaN, tSarN, tKoN;

  // Egy réteg. A minta két, egymáshoz képest elforgatott változatból áll össze
  // foltonként váltva, ezért a csempézés nem látszik.
  void layer(sampler2D map, sampler2D nmap, vec2 uv, float turn, inout vec4 c, inout vec3 n) {
    vec2 dx = dFdx(uv), dy = dFdy(uv), uv2 = vec2(-uv.y, uv.x) * 0.83 + 0.37;
    vec2 dx2 = vec2(-dx.y, dx.x) * 0.83, dy2 = vec2(-dy.y, dy.x) * 0.83;
    vec3 a = vec3(0.0), b = vec3(0.0);
    #if DETAIL > 0
      if (turn < 1.0) a = textureGrad(map, uv, dx, dy).rgb;
      if (turn > 0.0) b = textureGrad(map, uv2, dx2, dy2).rgb;
      a = mix(a, b, turn);
      vec3 na = vec3(0.5, 0.5, 0.9), nb = na;
      if (turn < 1.0) na = textureGrad(nmap, uv, dx, dy).rgb;
      if (turn > 0.0) { nb = textureGrad(nmap, uv2, dx2, dy2).rgb; nb.xy = vec2(nb.y, 1.0 - nb.x); }
      n = mix(na, nb, turn);
    #else
      a = textureGrad(map, uv, dx, dy).rgb;
      n = vec3(0.5, 0.5, 0.95);
    #endif
    c = vec4(a, sqrt(dot(a, vec3(0.33)))); // a világosság egyben a magasság: a mélyedés sötét
  }
`;

const GROUND_COLOR = /* glsl */`
  {
    vec3 n0 = normalize(vN);
    vec2 q = vP.xz;
    vec3 m2 = texture2D(tFoltok, q.yx / 17.0 + 0.2).rgb;
    #if DETAIL > 0
      vec3 m = texture2D(tFoltok, q / 61.0).rgb;
    #else
      vec3 m = m2.brg;
    #endif
    float turn = smoothstep(0.44, 0.56, m2.b);
    float slope = 1.0 - n0.y, steep = smoothstep(STEEP_FROM, STEEP_TO, slope + (m2.g - 0.5) * 0.16);
    // Súlyok: a hálóból jövő maszk, a lejtés és a foltok együtt.
    float sar = vColor.r * 1.5 + (m2.r - 0.5) * 0.5 * step(0.02, vColor.r);
    float ko = vColor.g * 1.5 + (m2.g - 0.5) * 0.7 * step(0.02, vColor.g);
    float moha = vColor.b * 1.25 + (m2.g - 0.5) * 1.1 + (m.r - 0.5) * 0.7;
    float alap = 0.62 + (m2.r - 0.5) * 0.8;
    vec4 w = clamp(vec4(alap, moha, sar, ko), 0.0, 1.5) * (1.0 - steep);
    w.w = max(w.w, steep * 1.3);
    #if DETAIL == 0
      // Gyenge telefonon csak a két legerősebb réteg számít.
      float top = max(max(w.x, w.y), max(w.z, w.w));
      w *= step(top - 0.45, w);
    #else
      w *= step(max(max(w.x, w.y), max(w.z, w.w)) - 0.75, w);
    #endif
    vec4 c1 = vec4(0.0), c2 = c1, c3 = c1, c4 = c1;
    vec3 n1 = vec3(0.5, 0.5, 0.9), n2 = n1, n3 = n1, n4 = n1;
    if (w.x > 0.0) layer(tAlap, tAlapN, q / TILE_BASE, turn, c1, n1);
    if (w.y > 0.0) layer(tMoha, tMohaN, q / TILE_MOSS, turn, c2, n2);
    if (w.z > 0.0) layer(tSar, tSarN, q / TILE_MUD, turn, c3, n3);
    vec3 bent = vec3(0.0);
    if (w.w > 0.0) {
      if (steep < 1.0) layer(tKo, tKoN, q / TILE_STONE, turn, c4, n4);
      if (steep > 0.0) { // meredek oldalon oldalról vetít, hogy a minta ne nyúljon meg
        vec3 a = abs(n0), cx = vec3(0.0), cz = cx, p = vP / TILE_SIDE, dx = dFdx(p), dy = dFdy(p);
        float kx = smoothstep(0.35, 0.65, a.x / (a.x + a.z));
        if (kx > 0.0) cx = textureGrad(tKo, p.zy, dx.zy, dy.zy).rgb;
        if (kx < 1.0) cz = textureGrad(tKo, p.xy, dx.xy, dy.xy).rgb;
        vec3 soil = mix(cz, cx, kx) * mix(SOIL_A, SOIL_B, smoothstep(0.4, 0.65, m.b));
        float bare = sqrt(dot(soil, vec3(0.33)));
        // felülről lecsüngő moha
        soil = mix(soil, HANG * (0.25 + bare * 1.7), smoothstep(0.42, 0.6, m2.r * 0.75 + (0.7 - slope) * 0.5 + (0.45 - bare) * 0.5));
        c4 = mix(c4, vec4(soil, bare), steep);
        #if DETAIL > 0
          vec2 tx = vec2(0.5), tz = tx;
          if (kx > 0.0) tx = textureGrad(tKoN, p.zy, dx.zy, dy.zy).xy;
          if (kx < 1.0) tz = textureGrad(tKoN, p.xy, dx.xy, dy.xy).xy;
          tx = (tx * 2.0 - 1.0) * kx; tz = (tz * 2.0 - 1.0) * (1.0 - kx);
          bent = vec3(tz.x, tx.y + tz.y, tx.x) * steep;
          n4 = mix(n4, vec3(0.5, 0.5, 0.92), steep);
        #endif
      }
    }
    // Magasság szerinti keverés: a felső réteg a mélyedésekből tűnik elő, nem elmosódva.
    vec4 h = w + vec4(c1.a, c2.a, c3.a, c4.a) * 0.9 * step(0.001, w);
    float edge = max(max(h.x, h.y), max(h.z, h.w)) - 0.16;
    vec4 b = max(h - edge, 0.0);
    b /= b.x + b.y + b.z + b.w;
    vec3 color = c1.rgb * GAIN_BASE * b.x + c2.rgb * GAIN_MOSS * b.y + c3.rgb * GAIN_MUD * b.z + c4.rgb * GAIN_STONE * b.w;
    vec3 n = n1 * b.x + n2 * b.y + n3 * b.z + n4 * b.w;
    color *= 0.72 + m.g * 0.56;
    color = mix(color, color * DRY, smoothstep(0.5, 0.75, m.b) * 0.6);
    diffuseColor.rgb = color;
    gRough = n.b;
    #if DETAIL > 0
      gN = normalize(onTop(unpackN(n, 1.1), n0) + bent * b.w);
    #else
      gN = n0;
    #endif
  }
`;

const TRAIL_HEAD = /* glsl */`
  uniform sampler2D tOsveny, tOsvenyN;
`;
const TRAIL_COLOR = /* glsl */`
  {
    vec2 q = vP.xz / 3.3;
    vec3 c = texture2D(tOsveny, q).rgb, m = texture2D(tFoltok, vP.xz / 9.0).rgb, m2 = DETAIL > 0 ? texture2D(tFoltok, vP.zx / 2.3).rgb : m.gbr;
    diffuseColor.rgb = c * TRAIL_TINT * (0.86 + m.g * 0.3);
    // Szaggatott, morzsás szegély: a kavicsok kilógnak, a mélyedésbe benő a moha.
    float edge = vColor.a + (m.r - 0.5) * 0.5 + (m2.r - 0.5) * 0.45 + (dot(c, vec3(0.33)) - 0.45) * 0.5;
    diffuseColor.a = smoothstep(0.36, 0.52, edge);
    diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.4, 0.75, edge)); // nedvesebb, sötétebb perem
    gRough = 0.92;
    #if DETAIL > 0
      gN = onTop(unpackN(texture2D(tOsvenyN, q).rgb, 0.95), normalize(vN));
    #else
      gN = normalize(vN);
    #endif
  }
`;

const PARTS = {
  rock: ['ROCK', ROCK_HEAD, ROCK_COLOR],
  cliff: ['ROCK', ROCK_HEAD, ROCK_COLOR],
  ground: ['GROUND', GROUND_HEAD, GROUND_COLOR],
  trail: ['TRAIL', TRAIL_HEAD, TRAIL_COLOR],
};

// look: { id, snow, glsl: színek és méretek, rock: { rock: {...}, cliff: {...} } }, ahol
// tile: a mintacsempe mérete, wide: a foltoké, band: a teljes rétegsor magassága (méter)
export class Materials {
  constructor(textures, look) {
    this.textures = textures;
    this.look = look;
    this.cache = new Map();
    this.meshes = [];
    this.detail = 2;
    this.uniforms = Object.fromEntries(Object.entries(textures).map(([name, value]) => [name, { value }]));
  }

  // kind: rock (közeli szikla), cliff (óriáshegyek), ground, trail
  use(mesh, kind) {
    this.meshes.push([mesh, kind]);
    mesh.material = this.#get(kind);
    // A takaró dolgok (növény, figura) előbb, a drága hátterek később: így a takart rész olcsó.
    mesh.renderOrder = { ground: 2, rock: 3, cliff: 4 }[kind] ?? 0;
    return mesh;
  }

  setDetail(detail) {
    if (detail === this.detail) return;
    this.detail = detail;
    for (const [mesh, kind] of this.meshes) mesh.material = this.#get(kind);
  }

  dispose() {
    for (const m of this.cache.values()) m.dispose();
    for (const t of Object.values(this.textures)) t.dispose();
  }

  #get(kind) {
    const key = `${kind}${this.detail}`;
    if (!this.cache.has(key)) this.cache.set(key, this.#make(kind, this.detail));
    return this.cache.get(key);
  }

  #make(kind, detail) {
    const [define, head, color] = PARTS[kind], size = this.look.rock[kind];
    const o = { vertexColors: true };
    if (kind === 'trail') Object.assign(o, { transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const m = detail > 0 ? new THREE.MeshStandardMaterial(o) : new THREE.MeshLambertMaterial(o);
    m.defines = { ...m.defines, [define]: 1, DETAIL: detail };
    if (this.look.snow) m.defines.SNOW = 1;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      if (size) Object.assign(s.uniforms, { uTile: { value: size.tile }, uWide: { value: size.wide }, uBand: { value: size.band }, uShift: { value: size.shift } });
      s.vertexShader = VERTEX_HEAD + s.vertexShader.replace('#include <begin_vertex>', VERTEX_BODY);
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', `${constants(this.look)}\n${FRAGMENT_HEAD}${head}\nvoid main() {`)
        .replace('#include <color_fragment>', color)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normalMatrix * gN);');
    };
    m.customProgramCacheKey = () => `${this.look.id}-${define}-${detail}`;
    return m;
  }
}
