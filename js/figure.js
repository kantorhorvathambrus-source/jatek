import * as THREE from 'three';
import { GeoBuilder, tube, matrix } from './gfx/geo.js';
import { noise } from './gfx/noise.js';

// Csíri, a kis magmanó: pufók, magformájú test, a fején kétlevelű hajtás,
// a hátán két levélszárny, hátul virágbimbó-farok. Csak látvány, ütközése nincs.
const SKIN = 0xf3a94c, BELLY = 0xffe3b0, LEAF = 0x57b04a, DARK = 0x3a2c2a;
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

export function createFigure(shadows) {
  const object = new THREE.Group(), body = new THREE.Group();
  object.add(body);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const part = (parent, builder, x, y, z) => {
    const m = new THREE.Mesh(builder.build(), mat);
    m.position.set(x, y, z);
    m.castShadow = shadows;
    parent.add(m);
    return m;
  };

  // Test: a hasa világos, a háta csíkos, mint egy mag
  const torso = new GeoBuilder();
  const seed = new THREE.SphereGeometry(0.44, 18, 14);
  const p = seed.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 0.44, k = y > 0 ? 1 - y * y * 0.16 : 1;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * 1.22, p.getZ(i) * k * 0.95);
  }
  seed.computeVertexNormals();
  torso.add(seed, {
    color(v, n, c) {
      c.set(SKIN).multiplyScalar(0.92 + noise(v.x * 9 + 20, v.y * 9 + 20) * 0.14);
      if (v.z < -0.12) c.lerp(new THREE.Color(BELLY), Math.min(1, (-v.z - 0.12) * 5) * (v.y < 0.28 ? 1 : 0.35));
      if (v.z > 0.1 && Math.abs(Math.sin(v.x * 13)) < 0.35) c.multiplyScalar(0.72);
    },
  });
  for (const s of [-1, 1]) {
    torso.add(new THREE.SphereGeometry(0.085, 8, 8), { matrix: matrix(s * 0.16, 0.16, -0.37, { sy: 1.35, sz: 0.5 }), color: DARK });
    torso.add(new THREE.SphereGeometry(0.03, 6, 6), { matrix: matrix(s * 0.16 + 0.03, 0.2, -0.415), color: 0xffffff });
    torso.add(new THREE.SphereGeometry(0.06, 6, 6), { matrix: matrix(s * 0.26, 0.04, -0.33, { sz: 0.4 }), color: 0xf27a5a });
  }
  torso.add(new THREE.SphereGeometry(0.035, 6, 6), { matrix: matrix(0, 0.05, -0.43, { sx: 1.6, sz: 0.5 }), color: 0xb5553f });
  // bimbófarok
  torso.add(tube([[0, -0.22, 0.36, 0.05], [0, -0.16, 0.55, 0.04], [0, 0, 0.66, 0.03]], 5), { color: LEAF });
  torso.add(new THREE.IcosahedronGeometry(0.11, 1), { matrix: matrix(0, 0.08, 0.68, { sy: 1.3 }), color: 0xff7f8f });
  part(body, torso, 0, 0.82, 0);

  // Hajtás a fején
  const sprout = new GeoBuilder();
  sprout.add(tube([[0, 0, 0, 0.035], [0.02, 0.14, 0, 0.028], [0, 0.24, 0, 0.02]], 5), { color: 0x6b8f3a });
  for (const s of [-1, 1]) sprout.add(leaf(0.34, 0.13), { matrix: matrix(0, 0.22, 0, { roll: s * -1.05, yaw: 0 }), color: s > 0 ? 0x7cc653 : LEAF });
  const top = part(body, sprout, 0, 1.33, 0);

  const limb = (w, len, color, tip) => {
    const b = new GeoBuilder();
    b.add(tube([[0, 0, 0, w], [0, -len * 0.6, 0, w * 0.9], [0, -len, 0, w * 0.8]], 7), { color });
    b.add(new THREE.SphereGeometry(w * 1.5, 8, 6), { matrix: matrix(0, -len, -w * 0.5, { sy: 0.75, sz: 1.35 }), color: tip });
    return b;
  };
  const legs = [-1, 1].map((s) => part(body, limb(0.085, 0.31, 0xd98a38, 0x7a4d33), s * 0.17, 0.42, 0));
  const arms = [-1, 1].map((s) => part(body, limb(0.06, 0.28, 0xd98a38, SKIN), s * 0.4, 0.9, 0));

  // Levélszárnyak: futás közben összecsukva, repüléskor kinyílnak
  const wings = [-1, 1].map((s) => {
    const b = new GeoBuilder();
    b.add(leaf(0.95, 0.27), { color: (v, n, c) => c.set(0x3f9a4a).lerp(new THREE.Color(0xb7e06a), v.y) });
    b.add(leaf(0.6, 0.2), { matrix: matrix(0, 0, 0.03, { roll: s * -0.55 }), color: (v, n, c) => c.set(0x358a45).lerp(new THREE.Color(0x8fd05c), v.y * 1.4) });
    const m = part(body, b, s * 0.13, 0.92, 0.4);
    m.rotation.order = 'ZXY';
    return m;
  });

  let stride = 0, clock = 0, lag = 0;
  return {
    object,
    animate(dt, s) {
      clock += dt;
      const run = s.grounded && !s.blocked, air = s.flying || s.gliding;
      if (run) stride += dt * 15;
      const k = ease(12, dt), fast = ease(22, dt), sw = Math.sin(stride);

      body.rotation.z += (s.lean - body.rotation.z) * k;
      body.rotation.x += ((air ? -0.95 : run ? -0.16 : -0.05) - body.rotation.x) * k;
      const hop = run ? Math.abs(Math.cos(stride)) * 0.09 : air ? Math.sin(clock * 5) * 0.06 : 0;
      body.position.y += ((air ? 0.25 : hop) - body.position.y) * fast;
      const stretch = s.grounded || air ? 0 : THREE.MathUtils.clamp(Math.abs(s.vy) * 0.012, 0, 0.14);
      const q = s.squash * 0.3 - stretch;
      body.scale.set(1 + q * 0.5, 1 - q, 1 + q * 0.5);

      legs.forEach((leg, i) => {
        const side = i ? -1 : 1;
        const to = run ? sw * side * 1.05 : air ? 0.55 + Math.sin(clock * 9 + i * 2) * 0.16 : s.vy > 0 ? (i ? -0.9 : 0.5) : 0.25 * side;
        leg.rotation.x += (to - leg.rotation.x) * fast;
      });
      arms.forEach((arm, i) => {
        const side = i ? 1 : -1;
        const x = run ? -sw * -side * 0.9 : air ? 2.5 : s.grounded ? 0 : 2.6;
        const z = run ? side * 0.3 : air ? side * 0.45 : side * 0.7;
        arm.rotation.x += (x - arm.rotation.x) * k;
        arm.rotation.z += (z - arm.rotation.z) * k;
      });
      wings.forEach((w, i) => {
        const side = i ? 1 : -1;
        const flap = s.flying ? Math.sin(clock * 24) * 0.4 : s.gliding ? Math.sin(clock * 4) * 0.07 : 0;
        const open = air ? 1.35 + flap : s.grounded ? 0.28 + Math.abs(sw) * 0.07 : 0.75;
        w.rotation.z += (-side * open - w.rotation.z) * (s.flying ? ease(40, dt) : k);
        w.rotation.x += ((air ? 0.15 : 0.35) - w.rotation.x) * k;
      });
      lag += ((air ? 0.7 : -s.vy * 0.03 + sw * 0.12) - lag) * ease(9, dt);
      top.rotation.x = lag;
    },
  };
}

// Hegyes levél a +Y irányban, enyhén homorú.
function leaf(len, wide) {
  const pos = [], index = [], n = 6;
  for (let i = 0; i <= n; i++) {
    const t = i / n, w = wide * Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.92)) ;
    pos.push(-w, t * len, 0.05 * (1 - t), 0, t * len, 0, w, t * len, 0.05 * (1 - t));
    if (i) for (const j of [0, 1]) { const q = i * 3 + j; index.push(q - 3, q - 2, q, q - 2, q + 1, q); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
