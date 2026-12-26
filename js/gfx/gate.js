import * as THREE from 'three';
import { ribbon } from './geo.js';

// Kapu közös részei: a világ adja a szilárd vázat (frame) és az izzó részek alakját (glow),
// a fénynyaláb és a színváltás mindenhol ugyanaz.
// colors: { start, checkpoint, goal, done } izzó színek [r, g, b]
export function gate(place, kind, { frame, glow, colors, beam: strength = 1 }) {
  const root = new THREE.Group(), w = place.width / 2;
  const color = new THREE.Color(...colors[kind]);
  const lamps = new THREE.Mesh(glow, new THREE.MeshBasicMaterial({ color }));
  root.add(frame, lamps);
  let beam;
  if (kind !== 'start') {
    const rows = [0, 0.4, 1].map((v) => Array.from({ length: 9 }, (_, i) => {
      const s = i / 4 - 1;
      return { x: s * w * 0.9, y: v * 34, z: 0, u: 0, v, a: (1 - s * s) ** 2 * (1 - v) * (kind === 'goal' ? 0.14 : 0.22) * strength };
    }));
    beam = new THREE.Mesh(ribbon(rows), new THREE.MeshBasicMaterial({
      color: color.clone().multiplyScalar(0.7), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    }));
    beam.renderOrder = 5;
    root.add(beam);
  }
  root.position.set(place.x, place.y, place.z);
  root.rotation.y = place.yaw;
  return {
    object: root,
    setDone(done) { lamps.material.color.setRGB(...colors[done ? 'done' : kind]); if (beam) beam.visible = !done; },
  };
}
