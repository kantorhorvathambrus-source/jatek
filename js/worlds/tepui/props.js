import * as THREE from 'three';
import { GeoBuilder, tube, ribbon, mergeGeometries, matrix } from '../../gfx/geo.js';
import { noise, rng, smoothstep, lerp } from '../../gfx/noise.js';
import { slab, boulder } from './rock.js';
import {
  heightAt, LEDGES, LEDGE_WIDTH, FALL_LEDGE, BRIDGES, ROOTS, LOGS, LOG_BRIDGE, STEPS, JUNGLE, TOPS, GOAL, byId, rim,
} from './layout.js';

const BARK = 0x8a6547, MOSS = new THREE.Color(0x7ea343), VINE = 0x7c8a45;
const woodUV = (v, n, uv) => [uv[0] * 2, uv[1]];
const mossy = (base) => (v, n, c) => c.set(base).multiplyScalar(0.8 + noise(v.x * 2, v.z * 2) * 0.4)
  .lerp(MOSS, smoothstep(0.45, 0.9, n.y) * smoothstep(0.25, 0.55, noise(v.x * 0.9 + 4, v.z * 0.9)));

// Minden szilárd akadály: egyszerre rakja le az ütköző testet és a látványt.
export function buildSolids(physics) {
  // Övezetenként külön háló, hogy a képen kívüliek ne rajzolódjanak ki.
  const zones = new Map();
  const zone = (x, z) => {
    const key = z > -46 ? 'dzsungel1' : z > -122 && x > -30 ? 'dzsungel2' : x > -34 && z < -205 ? 'D' : x < -112 ? 'B' : z < -205 ? 'C' : x > -46 ? 'A1' : 'A2';
    if (!zones.has(key)) zones.set(key, { rocks: new GeoBuilder(), wood: new GeoBuilder() });
    return zones.get(key);
  };

  // Párkányok a sziklafalon
  LEDGES.forEach((l, i) => {
    const slope = (l.y1 - l.y0) / l.len, ext = 0.25;
    physics.add({
      type: 'ramp', x: l.x, z: l.z, yaw: l.yaw, hx: LEDGE_WIDTH / 2, hz: l.len / 2 + ext,
      topNear: l.y0 - slope * ext, top: l.y1 + slope * ext, bottom: Math.min(l.y0, l.y1) - 1.2, slippery: l.wet,
    });
    slab(zone(l.x, l.z).rocks, {
      x: l.x, z: l.z, yaw: l.yaw, w: LEDGE_WIDTH + 0.3, d: l.len + 0.5, h: 3.6,
      y0: l.y0 - slope * ext, y1: l.y1 + slope * ext, seed: i + 2, wet: l.wet, taper: 0.5,
    });
  });

  // A vízesés kőcsatornája a hegy peremén
  const A = byId('A'), f = FALL_LEDGE.phi - 0.06, fr = rim(A, f) + 1.6;
  slab(zone(A.x + 20, A.z).rocks, { x: A.x + Math.cos(f) * fr, z: A.z + Math.sin(f) * fr, yaw: -f + Math.PI / 2, w: 8.6, d: 9.4, h: 2.2, y0: A.top + 0.1, seed: 40, wet: true });

  for (const [i, s] of STEPS.entries()) {
    const y = heightAt(s.x, s.z);
    physics.add({ type: 'box', x: s.x, z: s.z, yaw: s.yaw, hx: s.w / 2, hz: s.d / 2, top: y + s.h, bottom: y - 1 });
    slab(zone(s.x, s.z).rocks, { x: s.x, z: s.z, yaw: s.yaw, w: s.w + 0.2, d: s.d + 0.2, h: s.h + 0.8, y0: y + s.h, seed: 60 + i, taper: 0.95 });
  }

  // A kilátó kőnyelve a célon túl
  slab(zone(GOAL.x, GOAL.z).rocks, { x: GOAL.x + 6.5, z: GOAL.z - 6.5, yaw: GOAL.yaw, w: 8, d: 11, h: 3.5, y0: GOAL.y + 0.02, seed: 71 });

  // Gyökerek: ívelt, összefonódó kötegek az úton keresztben
  for (const [i, r] of ROOTS.entries()) {
    const y = heightAt(r.x, r.z);
    physics.add({ type: 'box', x: r.x, z: r.z, yaw: r.yaw, hx: r.span / 2, hz: 0.42, top: y + r.h, bottom: y - 1, noCamera: true });
    for (let k = 0; k < 4; k++) {
      const pts = [];
      for (let j = 0; j <= 12; j++) {
        const t = j / 12 * 2 - 1;
        const thick = 0.2 + 0.07 * (k % 2) + Math.abs(t) * 0.12;
        pts.push([t * r.span / 2, r.h - thick - (k % 3) * 0.13 + (noise(j * 0.7 + k * 9, i + 5) - 0.6) * 0.22, (k - 1.5) * 0.2 + Math.sin(j * 0.9 + k * 2) * 0.13, thick]);
      }
      zone(r.x, r.z).wood.add(tube(pts, 7), { matrix: matrix(r.x, y, r.z, { yaw: r.yaw }), color: mossy(k % 2 ? 0x9b7350 : BARK), uv: woodUV });
    }
  }

  // Keresztben fekvő kidőlt fák
  for (const l of LOGS) {
    const y = heightAt(l.x, l.z);
    physics.add({ type: 'box', x: l.x, z: l.z, yaw: l.yaw, hx: l.span / 2, hz: l.r * 0.85, top: y + l.r * 1.7, bottom: y - 1, noCamera: true });
    logMesh(zone(l.x, l.z).wood, matrix(l.x, y + l.r * 0.72, l.z, { yaw: l.yaw + Math.PI / 2 }), l.span, l.r, 7);
  }
  // Hosszában fekvő óriásfa a patak fölött
  const b = LOG_BRIDGE, by = b.top;
  physics.add({ type: 'box', x: b.x, z: b.z, hx: b.w / 2, hz: b.len / 2, top: by, bottom: by - 2 });
  logMesh(zone(b.x, b.z).wood, matrix(b.x, by - b.w * 0.5 + 0.08, b.z), b.len + 1.2, b.w * 0.53, 14);

  buildBridges(physics, zone);

  // Díszsziklák az út mellett
  const rand = rng(33);
  for (const line of [TOPS.B, TOPS.C, TOPS.D, TOPS.A, JUNGLE]) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], len = Math.hypot(bx - ax, bz - az);
    for (let d = 2; d < len; d += 5) {
      const side = rand() < 0.5 ? -1 : 1, off = side * (5.2 + rand() * 3.5), t = d / len;
      const x = lerp(ax, bx, t) - (bz - az) / len * off, z = lerp(az, bz, t) + (bx - ax) / len * off;
      const y = heightAt(x, z), r = 0.5 + rand() * 1.1;
      if (y === -Infinity || y > lerp(heightAt(ax, az), heightAt(bx, bz), t) + 1) continue;
      boulder(zone(x, z).rocks, x, y + r * 0.2, z, r, i * 7 + d);
      physics.add({ type: 'cyl', x, z, radius: r * 0.8, top: y + r * 0.75, bottom: y - 1, noCamera: true });
    }
  }
  return [...zones.values()].map(({ rocks, wood }) => ({ rocks: rocks.pos.length ? rocks.build() : null, wood: wood.pos.length ? wood.build() : null }));
}

function logMesh(wood, m, length, r, sides) {
  const pts = [];
  for (let i = 0; i <= 8; i++) pts.push([Math.sin(i * 1.3) * 0.05, 0, (i / 8 - 0.5) * length, r * (1 + (noise(i, r * 9) - 0.5) * 0.12 + (i === 8 ? 0.12 : 0))]);
  wood.add(tube(pts, sides), { matrix: m, color: mossy(0x94704f), uv: woodUV });
  for (const s of [-1, 1]) { // vágásfelület évgyűrűkkel
    const disc = new THREE.CircleGeometry(r * 1.02, sides);
    if (s < 0) disc.rotateY(Math.PI);
    disc.translate(0, 0, s * length / 2);
    wood.add(disc, { matrix: m, color: 0xd8b07c, uv: (v, n, uv) => [uv[0] * 0.3, uv[1] * 0.3] });
  }
}

function buildBridges(physics, zone) {
  const planks = [];
  for (const br of BRIDGES) {
    const { wood } = zone((br.x0 + br.x1) / 2, br.z);
    const missing = (t) => br.gaps.some(([c, w]) => Math.abs(t - c) * br.length < w / 2);
    const n = Math.round(br.length / 2);
    for (let i = 0; i < n; i++) {
      // A hiányzó deszkák helyén az ütköző test is hiányzik, ezért a részek hossza változó.
      let a = i / n, b = (i + 1) / n;
      for (const [c, w] of br.gaps) {
        const g0 = c - w / 2 / br.length, g1 = c + w / 2 / br.length;
        if (a >= g0 && b <= g1) a = b;
        else if (a < g0 && b > g0) b = g0;
        else if (a < g1 && b > g1) a = g1;
      }
      if (b - a > 1e-4) physics.add({
        type: 'ramp', x: lerp(br.x0, br.x1, (a + b) / 2), z: br.z, yaw: br.yaw, hx: br.width / 2,
        hz: (b - a) * br.length / 2 + 0.02, topNear: br.yAt(a), top: br.yAt(b), bottom: Math.min(br.yAt(a), br.yAt(b)) - 0.25, noCamera: true,
      });
      const m = (i + 0.5) / n;
      if (i > 0 && i < n - 1) for (const s of [-1, 1]) physics.add({ // indakorlát
        type: 'box', x: lerp(br.x0, br.x1, m), z: br.z + s * br.width / 2, hx: br.length / n / 2 + 0.05, hz: 0.08,
        top: br.yAt(m) + 1, bottom: br.yAt(m) - 0.4, noCamera: true,
      });
    }
    const step = 0.5;
    for (let d = 0.2; d < br.length; d += step) {
      const t = d / br.length;
      if (missing(t)) continue;
      const slope = Math.atan2(br.yAt(t + 0.01) - br.yAt(t), 0.01 * br.length);
      planks.push({ x: lerp(br.x0, br.x1, t), y: br.yAt(t) - 0.05, z: br.z, yaw: br.yaw + (noise(d * 3, 1) - 0.5) * 0.12, pitch: slope, w: br.width + (noise(d * 5, 7) - 0.5) * 0.5, k: noise(d * 4, 2) });
    }
    // Tartóindák: két alsó, két korlát, köztük függőleges kötések
    for (const s of [-1, 1]) for (const [h, r] of [[-0.12, 0.09], [0.95, 0.075], [0.5, 0.045]]) {
      const pts = [];
      for (let i = 0; i <= 26; i++) {
        const t = i / 26;
        pts.push([lerp(br.x0, br.x1, t), br.yAt(t) + h * (h > 0 ? 1 + 0.5 * Math.abs(t * 2 - 1) ** 6 : 1) + Math.sin(i * 2.1 + s) * 0.03, br.z + s * (br.width / 2 + 0.06), r]);
      }
      wood.add(tube(pts, 5), { color: VINE, uv: woodUV });
    }
    for (let d = 1; d < br.length; d += 1.7) for (const s of [-1, 1]) {
      const t = d / br.length, x = lerp(br.x0, br.x1, t), z = br.z + s * (br.width / 2 + 0.06);
      wood.add(tube([[x, br.yAt(t) - 0.15, z, 0.035], [x + 0.08, br.yAt(t) + 0.45, z + s * 0.05, 0.03], [x, br.yAt(t) + 0.98, z, 0.035]], 4), { color: 0x8f9a55, uv: woodUV });
    }
    for (const x of [br.x0, br.x1]) for (const s of [-1, 1]) { // tartócölöpök
      const y = heightAt(x, br.z), z = br.z + s * (br.width / 2 + 0.25);
      wood.add(tube([[x, y - 0.6, z, 0.24], [x, y + 1, z + s * 0.05, 0.2], [x, y + 2.1, z, 0.16]], 7), { color: mossy(BARK), uv: woodUV });
    }
  }
  buildBridges.planks = planks;
}

export function plankMesh(material) {
  const planks = buildBridges.planks;
  const g = new THREE.BoxGeometry(1, 0.1, 0.42);
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  const mesh = new THREE.InstancedMesh(g, material, planks.length);
  const c = new THREE.Color();
  // a deszka hossza mentén fusson az erezet
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 0.25, uv.getX(i) * 0.8);
  planks.forEach((p, i) => {
    mesh.setMatrixAt(i, matrix(p.x, p.y, p.z, { yaw: p.yaw, pitch: p.pitch, sx: p.w, sy: 1, sz: 1 }));
    mesh.setColorAt(i, c.set(0xc99a62).multiplyScalar(0.75 + p.k * 0.5));
  });
  return mesh;
}

// Ösvény: homokszínű, lágy szélű szalag, amely követi a talajt.
export function trailGeometry() {
  const flat = [JUNGLE, TOPS.A, TOPS.B, TOPS.C, TOPS.S, TOPS.E, TOPS.D].flatMap((line) => {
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
    return runs.filter((r) => r.length > 1).map((r) => ribbon(r, 0xf0c184));
  });
  // a sziklapárkányokon a lap dőlését követi
  const ledges = LEDGES.filter((l) => !l.wet).map((l) => {
    const cs = Math.cos(l.yaw), sn = Math.sin(l.yaw), rows = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, lz = (0.5 - t) * l.len;
      rows.push([-1, -0.62, 0, 0.62, 1].map((s) => {
        const lx = s * (2.2 + (noise(i * 0.7 + l.x, s + 9) - 0.5)) + 0.3;
        return { x: l.x + lx * cs + lz * sn, y: lerp(l.y0, l.y1, t) + 0.09, z: l.z - lx * sn + lz * cs, u: s * 0.7, v: t * l.len / 3.4, a: Math.abs(s) === 1 ? 0 : 0.9 };
      }));
    }
    return ribbon(rows, 0xf0c184);
  });
  return mergeGeometries([...flat, ...ledges]);
}

// Fényvirágok az út két szélén: messziről is mutatják az irányt.
export function lightFlowers() {
  const spots = [];
  const put = (x, y, z) => { if (y > -100) spots.push([x, y, z]); };
  for (const line of [JUNGLE.slice(1), TOPS.A, TOPS.B, TOPS.C, TOPS.E, TOPS.D]) {
    let k = 0;
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i], len = Math.hypot(bx - ax, bz - az);
      for (let d = 2; d < len; d += 4.2) for (const s of k++ % 2 ? [-1] : [1]) {
        const x = lerp(ax, bx, d / len) - (bz - az) / len * s * 2.7, z = lerp(az, bz, d / len) + (bx - ax) / len * s * 2.7;
        put(x, heightAt(x, z), z);
      }
    }
  }
  for (const l of LEDGES) for (const t of [-0.42, 0, 0.42]) { // a párkányok külső pereme
    const lx = LEDGE_WIDTH / 2 - 0.35, lz = t * l.len, cs = Math.cos(l.yaw), sn = Math.sin(l.yaw);
    put(l.x + lx * cs + lz * sn, lerp(l.y0, l.y1, 0.5 - t), l.z - lx * sn + lz * cs);
  }
  const b = new GeoBuilder();
  b.add(tube([[0, -0.1, 0, 0.03], [0.05, 0.3, 0, 0.025], [0, 0.55, 0, 0.02]], 4), { color: 0x4d7a35 });
  b.add(new THREE.IcosahedronGeometry(0.14, 0), { matrix: matrix(0, 0.62, 0, { sy: 1.4 }), color: (v, n, c) => c.setRGB(1.9, 0.55, 0.03) });
  for (let i = 0; i < 5; i++) b.add(new THREE.ConeGeometry(0.09, 0.3, 3), {
    matrix: matrix(Math.cos(i * 1.257) * 0.12, 0.52, Math.sin(i * 1.257) * 0.12, { roll: -Math.cos(i * 1.257) * 0.9, pitch: Math.sin(i * 1.257) * 0.9 }), color: (v, n, c) => c.setRGB(1.0, 0.22, 0.12),
  });
  const rand = rng(17);
  const mesh = new THREE.InstancedMesh(b.build(), new THREE.MeshBasicMaterial({ vertexColors: true }), spots.length);
  spots.forEach(([x, y, z], i) => mesh.setMatrixAt(i, matrix(x, y, z, { yaw: rand() * 6.28, s: 0.9 + rand() * 0.5 })));
  return mesh;
}

// Kapu: két mohás kőoszlop, fölöttük virágzó indaív és halvány fénynyaláb.
const GLOW = { start: [0.3, 0.9, 0.2], checkpoint: [1.9, 0.75, 0.08], goal: [1.9, 0.16, 0.5], done: [0.15, 1.0, 0.3] };
export function createGate(gate, kind, materials) {
  const root = new THREE.Group(), stone = new GeoBuilder(), glow = new GeoBuilder(), w = gate.width / 2;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) slab(stone, { x: s * w + (noise(i, s + 4) - 0.5) * 0.2, yaw: i * 0.5, w: 1.15 - i * 0.14, d: 1.1 - i * 0.12, h: 0.95, y0: 0.85 + i * 0.9, seed: i + s * 3 + gate.x, taper: 0.9 });
    glow.add(new THREE.IcosahedronGeometry(0.28, 0), { matrix: matrix(s * w, 3.85, 0) });
  }
  const arc = Array.from({ length: 13 }, (_, i) => { const t = i / 12 * 2 - 1; return [t * w, 3.5 + (1 - t * t) * 1.5, Math.sin(i * 1.7) * 0.12, 0.13]; });
  if (kind !== 'start') stone.add(tube(arc, 6), { color: (v, n, c) => c.setRGB(1, 1, 0), uv: (v) => [v.x, 0] }); // moha
  arc.forEach(([x, y, z], i) => { if (i % 2 && kind !== 'start') glow.add(new THREE.OctahedronGeometry(0.2), { matrix: matrix(x, y - 0.22, z, { sy: 1.5 }) }); });
  const pillar = materials.use(new THREE.Mesh(stone.build(), undefined), 'rock');
  pillar.castShadow = true;
  const color = new THREE.Color(...GLOW[kind]);
  const lamps = new THREE.Mesh(glow.build(), new THREE.MeshBasicMaterial({ color }));
  root.add(pillar, lamps);
  let beam;
  if (kind !== 'start') {
    const rows = [0, 0.4, 1].map((v) => Array.from({ length: 9 }, (_, i) => {
      const s = i / 4 - 1;
      return { x: s * w * 0.9, y: v * 34, z: 0, u: 0, v, a: (1 - s * s) ** 2 * (1 - v) * (kind === 'goal' ? 0.14 : 0.22) };
    }));
    beam = new THREE.Mesh(ribbon(rows), new THREE.MeshBasicMaterial({
      color: color.clone().multiplyScalar(0.7), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    }));
    beam.renderOrder = 5;
    root.add(beam);
  }
  root.position.set(gate.x, gate.y, gate.z);
  root.rotation.y = gate.yaw;
  return {
    object: root,
    setDone(done) { lamps.material.color.setRGB(...GLOW[done ? 'done' : kind]); if (beam) beam.visible = !done; },
  };
}
