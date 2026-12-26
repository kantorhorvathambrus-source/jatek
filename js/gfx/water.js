import * as THREE from 'three';
import { ribbon, mergeGeometries } from './geo.js';
import { waterTexture, mistTexture, puffTexture } from './textures.js';
import { noise, rng, smoothstep } from './noise.js';

// Vízesések, patak és pára. A pálya adatai az "o" objektumban jönnek:
//   falls: [{ t: hegy, phi: melyik oldalán, width, out: a faltól mért távolság, puffs, size }]
//   mist:  hegyek, amelyek lábát ködsáv veszi körül; rim(t, phi): a perem sugara
//   stream: ribbon-sorok a patakhoz (elhagyható)
export class Waterfalls {
  constructor(root, { falls, mist, rim, stream }) {
    const around = aroundRim(rim), tex = waterTexture();
    // Két, eltérő sebességű vízréteg egymáson: ettől él a vízesés.
    this.layers = [[1.0, 0.95, 0.55], [1.7, 0.6, 1.1]].map(([scale, opacity, speed], i) => {
      const map = i ? tex.clone() : tex;
      map.needsUpdate = true;
      const mat = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity });
      const mesh = new THREE.Mesh(mergeGeometries(falls.map((f) => sheet(f, scale, i * 0.35, around))), mat);
      mesh.renderOrder = 2 + i;
      root.add(mesh);
      return { map, speed };
    });

    if (stream) root.add(new THREE.Mesh(ribbon(stream, 0x5fa9a3), new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, side: THREE.DoubleSide })));

    // ködsávok a hegyek lábánál
    this.mist = mistTexture();
    const mistMat = new THREE.MeshBasicMaterial({ map: this.mist, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(mergeGeometries(mist.map((t) => mistBand(t, rim))), mistMat);
    mesh.renderOrder = 1;
    root.add(mesh);

    // párafelhők a vízesések alján
    const rand = rng(4);
    this.puffs = falls.flatMap((f) => Array.from({ length: f.puffs }, () => {
      const [x, z] = around(f, f.out + 2 + rand() * f.size * 0.4, (rand() - 0.5) * f.width * 1.9);
      return { x, z, y: bottomOf(f) + rand() * f.size * 0.5, size: f.size * (0.6 + rand() * 0.6), phase: rand() * 6.28, speed: 0.12 + rand() * 0.12 };
    }));
    this.puffMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: puffTexture(), color: 0xfff4e6, transparent: true, depthWrite: false, opacity: 0.55 }), this.puffs.length);
    this.puffMesh.frustumCulled = false;
    this.puffMesh.renderOrder = 4;
    root.add(this.puffMesh);
    this.dummy = new THREE.Object3D();
  }

  render(time, camera) {
    for (const l of this.layers) l.map.offset.y = (time * l.speed) % 1;
    this.mist.offset.x = time * 0.004;
    const d = this.dummy;
    this.puffs.forEach((p, i) => {
      const t = (time * p.speed + p.phase) % 1;
      d.position.set(p.x, p.y + t * p.size * 0.6, p.z);
      d.quaternion.copy(camera.quaternion);
      d.scale.setScalar(p.size * (0.5 + t * 0.8) * Math.sin(Math.PI * t) ** 0.5);
      d.updateMatrix();
      this.puffMesh.setMatrixAt(i, d.matrix);
    });
    this.puffMesh.instanceMatrix.needsUpdate = true;
  }
}

const bottomOf = (f) => f.t.base + (f.t.top - f.t.base) * (f.t.walk ? 0.12 : 0.17);
const aroundRim = (rim) => ({ t, phi }, out, side) => {
  const r = rim(t, phi) + out;
  return [t.x + Math.cos(phi) * r - Math.sin(phi) * side, t.z + Math.sin(phi) * r + Math.cos(phi) * side];
};

function sheet(f, scale, shift, around) {
  const rows = [], top = f.t.top + 0.3, bottom = bottomOf(f), n = 18;
  const tile = f.t.walk ? 12 : 34;
  for (let i = -1; i <= n; i++) {
    const k = Math.max(0, i / n), y = top - (top - bottom) * k;
    const lip = i < 0 ? -3 : f.out * (f.t.walk ? 1 : Math.min(1, 0.35 + k * 1.6)) + shift;
    const row = [];
    for (let j = 0; j <= 6; j++) {
      const s = j / 6 * 2 - 1;
      const w = f.width / 2 * (0.75 + k * 0.4) * (1 + (noise(i * 0.8 + 5, j + 3) - 0.5) * 0.15);
      const [x, z] = around(f, lip - s * s * 0.8, s * w);
      row.push({ x, y, z, u: s * w / tile * 2.4 * scale + 0.5 + shift, v: -(top - y) / tile / scale * -1, a: (1 - Math.abs(s) ** 3) * (1 - smoothstep(0.82, 1, k)) });
    }
    rows.push(row);
  }
  return ribbon(rows, 0xf6fbff);
}

function mistBand(t, rim) {
  const big = !t.walk, rows = [], n = 28;
  const h = big ? 92 : 24, y0 = t.base + (big ? 6 : 4);
  const grow = t.r + (big ? t.r * 0.3 : 5);
  for (let i = 0; i <= n; i++) {
    const phi = i / n * Math.PI * 2, r = rim(t, phi) - t.r + grow, y = y0 + Math.sin(phi * 3 + t.seed) * h * 0.12;
    rows.push([0, 0.35, 1].map((v) => ({
      x: t.x + Math.cos(phi) * r, y: y + v * h, z: t.z + Math.sin(phi) * r,
      u: i / n * Math.max(2, Math.round(t.r / 14)), v: v * 0.96 + 0.02, a: big ? 1 : 0.75,
    })));
  }
  return ribbon(rows, 0xffe9d6);
}

// Nyílt víz: hullámzó felület, amely a kamerával együtt mozog. Az ég színét és a nap
// csillogását az ég beállításaiból számolja, a part közelében világosabb és habos.
// look: { deep, shallow, foam: színek [r, g, b], waves: hullámmagasság, tile, level: a víz szintje }
// air: az égbolt beállításai (sky.js), shore: { x0, z0, size, height(x, z) } a partvonalhoz
export class Sea {
  constructor(root, look, air, { ripples, shore, time }) {
    const n = 72, half = n / 2, pos = [], index = [];
    const spread = (i) => { const s = (i - half) / half; return Math.sign(s) * (Math.abs(s) * 60 + Math.abs(s) ** 5 * 1240); };
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      pos.push(spread(i), 0, spread(j));
      if (i && j) { const k = j * (n + 1) + i; index.push(k - n - 2, k - 1, k - n - 1, k - n - 1, k - 1, k); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    const size = 256, data = new Uint8Array(size * size);
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const h = shore.height(shore.x0 + (i + 0.5) / size * shore.size, shore.z0 + (j + 0.5) / size * shore.size);
      data[j * size + i] = Math.max(0, Math.min(255, (h + 6) / 8 * 255));
    }
    const depth = new THREE.DataTexture(data, size, size, THREE.RedFormat);
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    depth.needsUpdate = true;
    const v = (c) => ({ value: new THREE.Vector3(...c) });
    this.material = new THREE.ShaderMaterial({
      fog: true, defines: { DETAIL: 2 },
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time, tWave: { value: ripples }, tShore: { value: depth },
        uShore: { value: new THREE.Vector4(shore.x0, shore.z0, 1 / shore.size, 0) }, uLevel: { value: look.level ?? 0 }, uWaves: { value: look.waves }, uTile: { value: look.tile },
        deep: v(look.deep), shallow: v(look.shallow), foamColor: v(look.foam), sun: { value: air.sun }, warm: v(air.warm), zenith: v(air.zenith), haze: { value: new THREE.Color(air.haze) },
        sunColor: { value: new THREE.Color(air.sunColor).multiplyScalar(air.sunPower * 0.4) },
      },
      vertexShader: /* glsl */`
        uniform float uTime, uLevel, uWaves; varying vec3 vP; varying float vCrest;
        #include <fog_pars_vertex>
        void main() {
          vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
          float near = 1.0 - smoothstep(60.0, 240.0, length(position.xz));
          vCrest = (sin(p.x * 0.16 + p.z * 0.11 + uTime * 1.1) + sin(p.x * -0.09 + p.z * 0.23 + uTime * 1.5) * 0.7 + sin(p.x * 0.37 - p.z * 0.29 + uTime * 2.1) * 0.35) * near;
          p.y = uLevel + vCrest * uWaves;
          vP = p;
          vec4 mvPosition = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tWave, tShore; uniform vec4 uShore; uniform float uTime, uTile;
        uniform vec3 deep, shallow, foamColor, sun, warm, zenith, haze, sunColor;
        varying vec3 vP; varying float vCrest;
        #include <fog_pars_fragment>
        void main() {
          vec3 view = cameraPosition - vP; float dist = length(view); view /= dist;
          vec2 q = vP.xz / uTile;
          vec3 a = texture2D(tWave, q + vec2(uTime * 0.011, uTime * 0.017)).rgb;
          vec3 b = texture2D(tWave, q.yx * 0.37 - vec2(uTime * 0.007, uTime * 0.004)).rgb;
          vec2 tilt = (a.xy + b.xy - 1.0);
          #if DETAIL > 0
            tilt += texture2D(tWave, q * 3.1 - vec2(uTime * 0.05, -uTime * 0.03)).xy * 0.7 - 0.35;
          #endif
          vec3 n = normalize(vec3(tilt.x, 1.35 + dist * 0.004, tilt.y));
          float facing = max(dot(view, n), 0.0), fresnel = 0.03 + 0.97 * pow(1.0 - facing, 5.0);
          vec3 r = reflect(-view, n); r.y = abs(r.y);
          float s = max(dot(r, sun), 0.0);
          vec3 sky = mix(haze, zenith, smoothstep(0.04, 0.6, r.y));
          sky = mix(sky, warm, exp(-r.y * 6.0) * 0.35 + pow(s, 6.0) * 0.45);
          vec2 at = (vP.xz - uShore.xy) * uShore.z;
          float inside = step(0.0, min(min(at.x, at.y), min(1.0 - at.x, 1.0 - at.y)));
          float depth = texture2D(tShore, at).r * 8.0 - 6.0; depth = mix(-6.0, depth, inside);
          vec3 body = mix(deep, shallow, smoothstep(-5.6, -0.4, depth) * 0.85 + clamp(vCrest * 0.05 + (a.b - 0.5) * 0.25, -0.05, 0.12));
          vec3 color = mix(body, sky * vec3(0.66, 0.76, 0.88), clamp(fresnel, 0.0, 0.72));
          color += sunColor * (pow(s, 260.0) * 5.0 + pow(s, 40.0) * 0.35);
          // Hab: a parttól kifelé futó, foszló sávok, és néhány taraj a nyílt vízen.
          float wash = depth + 0.35 * sin(uTime * 0.8 + vP.x * 0.12 + vP.z * 0.15) + (b.b - 0.5) * 2.2;
          float foam = smoothstep(-1.7, -0.2, wash) * smoothstep(0.42, 0.62, a.b + smoothstep(-1.0, 0.1, wash) * 0.3);
          foam = max(foam, smoothstep(0.80, 0.9, a.b * 0.6 + b.b * 0.4 + vCrest * 0.04) * 0.5);
          color = mix(color, foamColor, foam * 0.8);
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    root.add(this.mesh);
  }

  render(camera) {
    this.mesh.position.set(Math.round(camera.position.x / 4) * 4, 0, Math.round(camera.position.z / 4) * 4);
  }

  setDetail(detail) {
    if (this.material.defines.DETAIL === detail) return;
    this.material.defines.DETAIL = detail;
    this.material.needsUpdate = true;
  }
}
