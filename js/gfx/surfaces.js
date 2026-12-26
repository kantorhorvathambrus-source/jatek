import * as THREE from 'three';

// Épített tárgyak anyaga: egyetlen shader és egyetlen, rétegekből álló textúra (anyaglap)
// minden fához, festékhez, műanyaghoz, papírhoz. Így a különböző anyagú tárgyak is egy
// draw callba kerülhetnek. A geometriát a kit.js készíti: aLayer = melyik réteg.
//
// look: { id, folder, layers: hány réteg van a lapon, gain: a minta fényereje,
//   shine: rétegenkénti érdesség-szorzó, water: eddig a magasságig nedves és algás minden,
//   sunMask: GLSL függvény neve és kódja, amely megmondja, hol süt a nap (szobában az ablak) }

// A képfájl egymás alá tett négyzetek sora; ebből készül a rétegzett textúra.
async function loadSheet(file, layers, color) {
  const image = new Image();
  image.src = new URL(`../../assets/${file}.jpg`, import.meta.url).href; // relatív, almappából is működik
  await image.decode();
  const size = image.width, canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = image.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.scale(1, -1); g.drawImage(image, 0, -image.height); // a v = 0 a kép alja
  const data = new Uint8Array(size * size * 4 * layers);
  for (let i = 0; i < layers; i++) { // a tükrözés miatt a rétegek sorrendje fordított
    data.set(g.getImageData(0, (layers - 1 - i) * size, size, size).data, i * size * size * 4);
  }
  canvas.width = canvas.height = 0; // azonnal visszaadja a memóriát (iOS-en számít)
  const t = new THREE.DataArrayTexture(data, size, size, layers);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = color ? 4 : 1;
  t.needsUpdate = true;
  t.onUpdate = () => { t.image.data = null; }; // feltöltés után a gép memóriájában már nem kell
  return t;
}

export async function loadSheets({ folder, layers }) {
  const [color, normal] = await Promise.all([loadSheet(`${folder}/anyagok-szin`, layers, true), loadSheet(`${folder}/anyagok-normal`, layers, false)]);
  return { color, normal };
}

const HEAD = /* glsl */`
  varying vec3 vSurf; varying vec3 vAt;
  uniform highp sampler2DArray tSheet, tSheetN;
  uniform sampler2D tFoltok;
  uniform float uShine[LAYERS];
  float gRough;
`;
const COLOR = /* glsl */`
  #include <color_fragment>
  {
    float layer = floor(vSurf.z + 0.5);
    vec3 t = texture(tSheet, vec3(vSurf.xy, layer)).rgb;
    vec3 spot = texture2D(tFoltok, vAt.xz * 0.043 + vAt.y * 0.031).rgb;
    diffuseColor.rgb *= t * GAIN * (1.0 - SPOTS * 0.5 + spot.g * SPOTS);
    gRough = 0.9;
    #if DETAIL > 0
      vec3 bump = texture(tSheetN, vec3(vSurf.xy, layer)).rgb;
      gRough = clamp(bump.b * uShine[int(layer)], 0.12, 1.0);
    #endif
    #ifdef WATER // cölöpök, csónakok alja: a vízvonalnál sötét, nedves és zöldes
      float wet = 1.0 - smoothstep(WATER - 0.25, WATER + 0.2, vAt.y + (spot.r - 0.5) * 0.5);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.34, 0.42, 0.33) + vec3(0.004, 0.012, 0.004), wet);
      gRough = mix(gRough, 0.35, wet);
    #endif
  }
`;
const NORMAL = /* glsl */`
  #if DETAIL > 0
  {
    // A minta két iránya a képernyőn mért változásból adódik, nem kell hozzá külön adat.
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
    vec2 ux = dFdx(vSurf.xy), uy = dFdy(vSurf.xy);
    vec3 a = cross(py, normal), b = cross(normal, px);
    vec3 T = a * ux.x + b * uy.x, S = a * ux.y + b * uy.y;
    float k = max(dot(T, T), dot(S, S));
    vec2 tilt = (texture(tSheetN, vec3(vSurf.xy, floor(vSurf.z + 0.5))).xy * 2.0 - 1.0) * faceDirection;
    if (k > 0.0) normal = normalize(normal * BUMP + (T * tilt.x + S * tilt.y) * inversesqrt(k));
  }
  #endif
`;

export class Surfaces {
  constructor(sheets, spots, look) {
    this.sheets = sheets;
    this.look = look;
    this.detail = 2;
    this.cache = new Map();
    this.meshes = [];
    this.uniforms = {
      tSheet: { value: sheets.color }, tSheetN: { value: sheets.normal }, tFoltok: { value: spots },
      uShine: { value: Array.from({ length: look.layers }, (_, i) => look.shine?.[i] ?? 1) },
    };
  }

  // kind: 'solid', vagy 'double' a két oldalról látszó vékony lapokhoz
  use(mesh, kind = 'solid') {
    this.meshes.push([mesh, kind]);
    mesh.material = this.#get(kind);
    mesh.renderOrder = 1;
    return mesh;
  }

  mesh(geometry, { cast = true, receive = true, kind } = {}) {
    const m = this.use(new THREE.Mesh(geometry, undefined), kind);
    m.castShadow = cast; m.receiveShadow = receive;
    return m;
  }

  setDetail(detail) {
    if (detail === this.detail) return;
    this.detail = detail;
    for (const [mesh, kind] of this.meshes) mesh.material = this.#get(kind);
  }

  dispose() {
    for (const m of this.cache.values()) m.dispose();
    this.sheets.color.dispose();
    this.sheets.normal.dispose();
  }

  #get(kind) {
    const key = `${kind}${this.detail}`;
    if (!this.cache.has(key)) this.cache.set(key, this.#make(kind, this.detail));
    return this.cache.get(key);
  }

  #make(kind, detail) {
    const { look } = this, o = { vertexColors: true, side: kind === 'double' ? THREE.DoubleSide : THREE.FrontSide };
    const m = detail > 0 ? new THREE.MeshStandardMaterial(o) : new THREE.MeshLambertMaterial(o);
    m.defines = { ...m.defines, DETAIL: detail, LAYERS: look.layers, GAIN: (look.gain ?? 1.6).toFixed(2), BUMP: (look.bump ?? 1).toFixed(2), SPOTS: (look.spots ?? 0.32).toFixed(2) };
    if (look.water !== undefined) m.defines.WATER = look.water.toFixed(2);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = `attribute float aLayer;\nvarying vec3 vSurf, vAt;\n${s.vertexShader}`.replace('#include <project_vertex>', `
        #include <project_vertex>
        vSurf = vec3(uv, aLayer);
        vec4 at = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          at = instanceMatrix * at;
        #endif
        vAt = (modelMatrix * at).xyz;`);
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', `${HEAD}\nvoid main() {`)
        .replace('#include <color_fragment>', COLOR)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
        .replace('#include <normal_fragment_maps>', NORMAL);
      if (look.sunMask) maskSun(s, look.sunMask, 'vAt');
    };
    m.customProgramCacheKey = () => `${look.id}-felulet-${kind}-${detail}`;
    return m;
  }
}

// A napfényt egy világbeli helytől függő szorzóval látja el: szobában csak az ablakon át süt be.
// mask: { name: a függvény neve, code: float név(vec3 hely) { ... } }
export function maskSun(shader, mask, at) {
  const lights = THREE.ShaderChunk.lights_fragment_begin.replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    `getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= ${mask.name}(${at});`);
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${mask.code}\nvoid main() {`)
    .replace('#include <lights_fragment_begin>', lights);
}
