import * as THREE from 'three';
import { createSky } from './sky.js';

// Ég, nap, környezeti fény és köd együtt: egy világ hangulata. look: a sky.js mezői, és
//   light, shade: környezeti fény felülről és alulról, ambient: az erőssége,
//   sunColor, sunPower, fog: [közel, távol], shadow: { reach: fél szélesség, far, lift: hány méterre van a nap }
export class Atmosphere {
  constructor(root, look, { sky = true } = {}) {
    this.look = look;
    this.time = { value: 0 };
    if (sky) root.add(this.sky = createSky(look, this.time));
    root.add(new THREE.HemisphereLight(look.light, look.shade, look.ambient));
    const s = { reach: 15, far: 90, lift: 45, ...look.shadow };
    const sun = this.sun = new THREE.DirectionalLight(look.sunColor, look.sunPower);
    this.lift = s.lift;
    this.ahead = s.reach / 3;
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -s.reach, right: s.reach, top: s.reach, bottom: -s.reach, near: 1, far: s.far });
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.05;
    root.add(sun, sun.target);
  }

  // A world.js ezt a két mezőt várja az init() eredményében.
  get colors() { return { sky: this.look.haze, fogNear: this.look.fog[0], fogFar: this.look.fog[1] }; }

  // Az árnyék a karakterrel együtt mozog.
  render(view, camera, now, physics) {
    this.time.value = now / 1000;
    this.sky?.position.copy(camera.position);
    const { sun, ahead } = this;
    const ground = physics.supportAt(view.x, view.z, view.y + 0.5).y;
    const y = ground > -Infinity ? Math.max(ground, view.y - 6) : view.y;
    // Lépcsőzetes követés, hogy az árnyék széle ne remegjen.
    const q = 0.5, x = Math.round((view.x - Math.sin(view.yaw) * ahead) / q) * q, z = Math.round((view.z - Math.cos(view.yaw) * ahead) / q) * q;
    sun.target.position.set(x, Math.round(y / q) * q, z);
    sun.position.copy(sun.target.position).addScaledVector(this.look.sun, this.lift);
  }

  // shadowSize = 0 esetén nincs árnyék
  setQuality({ shadowSize }) {
    const { sun } = this;
    sun.castShadow = shadowSize > 0;
    if (shadowSize && sun.shadow.mapSize.x !== shadowSize) {
      sun.shadow.mapSize.set(shadowSize, shadowSize);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  }

  dispose() { this.sun.dispose(); }
}
