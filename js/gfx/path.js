import * as THREE from 'three';
import { ribbon, matrix } from './geo.js';
import { noise, rng, lerp } from './noise.js';

// Ösvény: kavicsos, szaggatott szélű szalagok, amelyek követik a talajt.
// lines: pontsorok [[x, z], ...]; heightAt: a talaj, -Infinity ott, ahol nincs.
export function trailRibbons(lines, heightAt, color = 0xf0c184) {
  return lines.flatMap((line) => {
    let pts = line;
    for (let k = 0; k < 2; k++) { // sarkok lekerekítése
      const out = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]];
        out.push([lerp(a[0], b[0], 0.25), lerp(a[1], b[1], 0.25)], [lerp(a[0], b[0], 0.75), lerp(a[1], b[1], 0.75)]);
      }
      out.push(pts.at(-1));
      pts = out;
    }
    const runs = [[]];
    let along = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], len = Math.hypot(bx - ax, bz - az);
      for (let d = 0; d < len; d += 0.8) {
        const x = lerp(ax, bx, d / len), z = lerp(az, bz, d / len), nx = -(bz - az) / len, nz = (bx - ax) / len;
        const row = [-1, -0.62, 0, 0.62, 1].map((s) => {
          const w = 2.3 + (noise((along + d) * 0.4, s + 9) - 0.5) * 1.3, px = x + nx * s * w, pz = z + nz * s * w;
          return { x: px, y: heightAt(px, pz) + 0.05, z: pz, u: s * 0.7, v: (along + d) / 3.4, a: Math.abs(s) === 1 ? 0 : 0.95 };
        });
        if (row.every((p) => p.y > -100)) runs.at(-1).push(row);
        else if (runs.at(-1).length) runs.push([]);
      }
      along += len;
    }
    return runs.filter((r) => r.length > 1).map((r) => ribbon(r, color));
  });
}

// Jelzőfények helye az út két szélén, felváltva: messziről is mutatják az irányt.
export function markerSpots(lines, heightAt, side = 2.7, every = 4.2) {
  const spots = [];
  for (const line of lines) {
    let k = 0;
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i], len = Math.hypot(bx - ax, bz - az);
      for (let d = 2; d < len; d += every) {
        const s = k++ % 2 ? -1 : 1;
        const x = lerp(ax, bx, d / len) - (bz - az) / len * s * side, z = lerp(az, bz, d / len) + (bx - ax) / len * s * side;
        const y = heightAt(x, z);
        if (y > -100) spots.push([x, y, z]);
      }
    }
  }
  return spots;
}

// A jelzőfények egyetlen InstancedMesh-ben. A színek a geometria csúcsszínei, fény nélkül.
export function markers(geometry, spots) {
  const rand = rng(17);
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }), spots.length);
  spots.forEach(([x, y, z], i) => mesh.setMatrixAt(i, matrix(x, y, z, { yaw: rand() * 6.28, s: 0.9 + rand() * 0.5 })));
  return mesh;
}
