import * as THREE from 'three';
import { cloudTexture } from '../../gfx/textures.js';

// A késő délutáni nap iránya (délnyugat felől süt a rajtnál látható falakra).
export const SUN = new THREE.Vector3(-0.56, 0.5, 0.66).normalize();
export const HAZE = 0xb4c3d6; // a kékes távoli köd színe

export function createSky(time) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { clouds: { value: cloudTexture() }, sun: { value: SUN }, time, haze: { value: new THREE.Color(HAZE) } },
    vertexShader: `
      varying vec3 dir;
      void main() { dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }`,
    fragmentShader: `
      uniform sampler2D clouds; uniform vec3 sun; uniform float time; uniform vec3 haze;
      varying vec3 dir;
      void main() {
        vec3 d = normalize(dir);
        float h = max(d.y, 0.0);
        float s = max(dot(d, sun), 0.0);
        vec3 warm = vec3(1.0, 0.72, 0.46);
        vec3 col = mix(haze, vec3(0.16, 0.42, 0.95), smoothstep(0.06, 0.55, h));
        col = mix(col, warm, exp(-h * 7.0) * 0.5 + pow(s, 6.0) * 0.3);
        col += warm * (pow(s, 90.0) * 0.4 + smoothstep(0.9988, 0.9994, s) * 3.0);
        vec2 uv = d.xz / (h + 0.16) * 0.085;
        float n = texture2D(clouds, uv + time * 0.0007).r * 0.68 + texture2D(clouds, uv * 2.7 - time * 0.0011).r * 0.32;
        float body = smoothstep(0.54, 0.66, n) * smoothstep(0.02, 0.16, h);
        float lit = smoothstep(0.76, 0.56, n);
        vec3 cloud = mix(vec3(0.72, 0.60, 0.68), vec3(1.08, 0.88, 0.70), lit) + warm * pow(s, 6.0) * 0.2;
        gl_FragColor = vec4(mix(col, cloud, body * 0.9), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = 5; // utoljára, így csak a szabadon maradt képpontokra számol
  mesh.frustumCulled = false;
  return mesh;
}
