import * as THREE from 'three';

// Impostor: egy fa fényképe egyetlen síklapon. Betöltéskor minden fajról négy irányból
// készül egy kép (szín és felületi irány), így a távoli fa 2 háromszög, és mégis
// ugyanúgy veszi a fényt, mint a közeli.
const VIEWS = 4, CELL = 192;

const bakeMaterial = (map) => new THREE.ShaderMaterial({
  uniforms: { map: { value: map }, mode: { value: 0 } },
  vertexColors: true, side: THREE.DoubleSide,
  vertexShader: 'varying vec2 vUv; varying vec3 vC, vN; void main() { vUv = uv; vC = color; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D map; uniform float mode; varying vec2 vUv; varying vec3 vC, vN;
    void main() {
      vec4 t = texture2D(map, vUv);
      if (t.a < 0.42) discard;
      gl_FragColor = vec4(mode < 0.5 ? sqrt(clamp(t.rgb * vC, 0.0, 1.0)) : normalize(vN) * 0.5 + 0.5, 1.0);
    }`,
});

// geometries: { faj: geometria }. Visszaadja a két képet és fajonként a lap méretét.
export function bakeImpostors(renderer, geometries, atlas) {
  const kinds = Object.keys(geometries), w = CELL * VIEWS, h = CELL * kinds.length;
  const target = () => new THREE.WebGLRenderTarget(w, h, {
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  const targets = [target(), target()], material = bakeMaterial(atlas);
  const scene = new THREE.Scene(), mesh = new THREE.Mesh(undefined, material);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  scene.add(mesh);
  const before = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), shadow: renderer.shadowMap.autoUpdate };
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.autoUpdate = false;
  const sizes = {};
  targets.forEach((rt, mode) => {
    material.uniforms.mode.value = mode;
    rt.scissorTest = true;
    kinds.forEach((kind, row) => {
      const g = geometries[kind], p = g.attributes.position;
      let half = 0, top = 0;
      for (let i = 0; i < p.count; i++) { half = Math.max(half, Math.hypot(p.getX(i), p.getZ(i))); top = Math.max(top, p.getY(i)); }
      half *= 1.02; top *= 1.03;
      const low = -0.35;
      sizes[kind] = { row, half, low, top };
      mesh.geometry = g;
      Object.assign(camera, { left: -half, right: half, top, bottom: low });
      camera.updateProjectionMatrix();
      for (let k = 0; k < VIEWS; k++) {
        const a = k / VIEWS * Math.PI * 2;
        camera.position.set(Math.sin(a) * 50, 0, Math.cos(a) * 50);
        camera.rotation.set(0, a, 0);
        rt.viewport.set(k * CELL, row * CELL, CELL, CELL);
        rt.scissor.copy(rt.viewport);
        renderer.setRenderTarget(rt);
        renderer.clear();
        renderer.render(scene, camera);
      }
    });
  });
  renderer.setRenderTarget(before.target);
  renderer.setClearColor(before.color, before.alpha);
  renderer.shadowMap.autoUpdate = before.shadow;
  material.dispose();
  return { targets, sizes, rows: kinds.length };
}

// Pixelenkénti áttűnés: a két LOD ugyanabban a sávban, egymást kiegészítő pontokból áll
// össze, ezért nincs átugrás. vFade: 0 = teljesen a közeli alak, 1 = teljesen az impostor.
export const DITHER = /* glsl */`
  float ditherAt(vec2 p) { return fract(52.9829189 * fract(dot(floor(p), vec2(0.06711056, 0.00583715)))); }
`;

export function impostorMaterial(baked, time) {
  const m = new THREE.MeshLambertMaterial();
  m.defines = { VIEWS: `${VIEWS}.0`, ROWS: `${baked.rows}.0` };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tShot: { value: baked.targets[0].texture }, tShotN: { value: baked.targets[1].texture }, uTime: time });
    s.vertexShader = `
      attribute vec4 aSize;  // sor, fél szélesség, alja, teteje
      attribute vec2 aBand;  // az áttűnés kezdete és vége méterben
      uniform float uTime;
      varying vec2 vShot; varying float vRow, vView, vFade, vYaw;
      ${s.vertexShader}`.replace('#include <project_vertex>', `
      vec3 root = instanceMatrix[3].xyz, toCam = cameraPosition - root;
      vec2 flatDir = normalize(toCam.xz);
      vYaw = atan(-instanceMatrix[0].z, instanceMatrix[0].x);
      float size = length(instanceMatrix[0].xyz), tall = length(instanceMatrix[1].xyz);
      vView = (atan(flatDir.x, flatDir.y) - vYaw) / 6.2831853 * VIEWS;
      vShot = uv; vRow = aSize.x;
      vFade = smoothstep(aBand.x, aBand.y, length(toCam));
      float phase = root.x * 0.21 + root.z * 0.17;
      vec3 at = root + vec3(flatDir.y, 0.0, -flatDir.x) * (position.x * 2.0 * aSize.y * size)
        + vec3(0.0, mix(aSize.z, aSize.w, uv.y) * tall, 0.0);
      at.x += uv.y * uv.y * 0.12 * (sin(uTime * 1.3 + phase) + 0.4 * sin(uTime * 3.1 + phase * 2.0));
      vec4 mvPosition = viewMatrix * vec4(at, 1.0);
      gl_Position = projectionMatrix * mvPosition;`);
    s.fragmentShader = s.fragmentShader.replace('void main() {', `
      uniform sampler2D tShot, tShotN;
      varying vec2 vShot; varying float vRow, vView, vFade, vYaw;
      vec3 gShotN;
      ${DITHER}
      void main() {
        float noise = ditherAt(gl_FragCoord.xy);
        if (noise >= vFade) discard;`)
      .replace('#include <map_fragment>', `
        // A szomszédos nézetek között is pontonként vált.
        float view = mod(floor(vView + 0.5 + (ditherAt(gl_FragCoord.yx + 17.0) - 0.5) * 0.12), VIEWS);
        vec2 cell = vec2((view + clamp(vShot.x, 0.01, 0.99)) / VIEWS, (vRow + clamp(vShot.y, 0.01, 0.99)) / ROWS);
        vec2 dx = dFdx(vShot) / vec2(VIEWS, ROWS), dy = dFdy(vShot) / vec2(VIEWS, ROWS);
        vec4 shot = textureGrad(tShot, cell, dx, dy);
        if (shot.a < 0.4) discard;
        shot.rgb /= shot.a;
        diffuseColor.rgb = shot.rgb * shot.rgb;
        vec3 bent = textureGrad(tShotN, cell, dx, dy).rgb / shot.a * 2.0 - 1.0;
        float c = cos(vYaw), n = sin(vYaw);
        gShotN = vec3(bent.x * c + bent.z * n, bent.y, bent.z * c - bent.x * n);`)
      .replace('#include <normal_fragment_begin>', `
        float faceDirection = 1.0;
        vec3 normal = normalize((viewMatrix * vec4(gShotN, 0.0)).xyz);
        vec3 nonPerturbedNormal = normal;`);
  };
  return m;
}
