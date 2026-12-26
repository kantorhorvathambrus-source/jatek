import * as THREE from 'three';
import { cloudTexture } from './textures.js';

const vec = (v) => new THREE.Vector3(...v);

// Égbolt. look: {
//   sun: a nap iránya, haze: a látóhatár színe (egyben a köd színe), zenith: az ég teteje,
//   warm: a nap körüli fény, glow: a látóhatár melegsége, cloudDark, cloudLight, clouds: borultság (0..1)
// }
export function createSky(look, time) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      clouds: { value: cloudTexture() }, sun: { value: look.sun }, time, haze: { value: new THREE.Color(look.haze) },
      zenith: { value: vec(look.zenith) }, warm: { value: vec(look.warm) }, glow: { value: look.glow },
      cloudDark: { value: vec(look.cloudDark) }, cloudLight: { value: vec(look.cloudLight) }, cover: { value: 0.54 - (look.clouds ?? 0) * 0.2 },
    },
    vertexShader: `
      varying vec3 dir;
      void main() { dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }`,
    fragmentShader: `
      uniform sampler2D clouds; uniform vec3 sun, haze, zenith, warm, cloudDark, cloudLight; uniform float time, glow, cover;
      varying vec3 dir;
      void main() {
        vec3 d = normalize(dir);
        float h = max(d.y, 0.0);
        float s = max(dot(d, sun), 0.0);
        vec3 col = mix(haze, zenith, smoothstep(0.06, 0.55, h));
        col = mix(col, warm, exp(-h * 7.0) * glow + pow(s, 6.0) * 0.3);
        col += warm * (pow(s, 90.0) * 0.4 + smoothstep(0.9988, 0.9994, s) * 3.0);
        vec2 uv = d.xz / (h + 0.16) * 0.085;
        float n = texture2D(clouds, uv + time * 0.0007).r * 0.68 + texture2D(clouds, uv * 2.7 - time * 0.0011).r * 0.32;
        float body = smoothstep(cover, cover + 0.12, n) * smoothstep(0.02, 0.16, h);
        float lit = smoothstep(cover + 0.22, cover + 0.02, n);
        vec3 cloud = mix(cloudDark, cloudLight, lit) + warm * pow(s, 6.0) * 0.2;
        gl_FragColor = vec4(mix(col, cloud, body * 0.9), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = 5; // utoljára, így csak a szabadon maradt képpontokra számol
  mesh.frustumCulled = false;
  return mesh;
}
