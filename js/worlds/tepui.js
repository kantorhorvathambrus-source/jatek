import * as THREE from 'three';
import { GeoBuilder, matrix } from '../gfx/geo.js';
import { barkTexture, foliageAtlas } from '../gfx/textures.js';
import { fbm, rng, smoothstep, lerp } from '../gfx/noise.js';
import { wallGeometry, capGeometry, towersGeometry, cullWall, slab } from './tepui/rock.js';
import { Materials, loadTextures } from './tepui/materials.js';
import { Plants, tint } from './tepui/plants.js';
import { Water } from './tepui/water.js';
import { createSky, SUN, HAZE } from './tepui/sky.js';
import { buildSolids, plankMesh, trailGeometry, lightFlowers, createGate } from './tepui/props.js';
import { SHOTS, SHOT_TIME } from './tepui/shots.js';
import * as L from './tepui/layout.js';

// Tepui őserdő: dzsungelből induló pálya, amely hegytetőkön és indahidakon át
// egy vízesésre néző kilátóig vezet.
export function createWorld() {
  let textures, materials, water, plants, sun, sky, physicsRef;
  const walls = [], caps = [];
  let time = 0;
  const shared = { value: 0 };

  return {
    // A képek letöltése, még a pálya felépítése előtt.
    async preload() { textures = await loadTextures(); },

    init({ root, obstacles, physics, renderer }) {
      physicsRef = physics;
      sky = createSky(shared);
      root.add(sky);

      root.add(new THREE.HemisphereLight(0xc4d6ff, 0x9a8a62, 2.3));
      sun = new THREE.DirectionalLight(0xffcf96, 3.6);
      sun.castShadow = true;
      Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 90 });
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.bias = -0.0008;
      sun.shadow.normalBias = 0.05;
      root.add(sun, sun.target);

      materials = new Materials(textures);
      const woodMat = new THREE.MeshLambertMaterial({ map: barkTexture(), vertexColors: true });
      const add = (geo, cast = false, receive = true) => {
        const m = new THREE.Mesh(geo, undefined);
        m.castShadow = cast; m.receiveShadow = receive;
        root.add(m);
        return m;
      };
      const wood = (geo) => { add(geo, true).material = woodMat; };

      for (const t of L.TEPUIS) {
        walls.push([materials.use(add(wallGeometry(t), false, !!t.walk), t.walk ? 'rock' : 'cliff'), t]);
        if (t.walk) caps.push([materials.use(add(capGeometry(t)), 'ground'), t]); // az óriások teteje sosem látszik
      }
      materials.use(add(towersGeometry(), false, false), 'cliff');
      // A közeli terep három darabban, hogy a hátunk mögötti ne rajzolódjon ki.
      for (const [z0, z1] of [[-134, -80], [-80, -26], [-26, 28]]) materials.use(add(terrain(-46, 48, z0, z1, 1.35, 0)), 'ground');
      materials.use(add(terrain(-900, 900, -1000, 500, 24, 1), false, false), 'ground');

      for (const { rocks, wood: w } of buildSolids(physics)) {
        if (rocks) materials.use(add(rocks, true), 'rock');
        if (w) wood(w);
      }
      const planks = plankMesh(woodMat);
      planks.castShadow = planks.receiveShadow = true;
      root.add(planks);
      materials.use(add(trailGeometry()), 'trail');
      root.add(lightFlowers());

      // Mozgó kőlapok, aljukon izzó erezettel
      for (const [i, s] of L.SLABS.entries()) {
        const b = new GeoBuilder();
        slab(b, { w: s.d + 0.2, d: s.w + 0.2, h: 2.2, y0: 0, seed: 80 + i, taper: 0.45 });
        const mesh = materials.use(new THREE.Mesh(b.build(), undefined), 'rock');
        mesh.castShadow = mesh.receiveShadow = true;
        const g = new GeoBuilder();
        for (let k = 0; k < 6; k++) g.add(new THREE.OctahedronGeometry(0.2), {
          matrix: matrix(Math.cos(k * 1.05) * s.d * 0.42, -0.35, Math.sin(k * 1.05) * s.w * 0.44, { sy: 1.6 }),
        });
        mesh.add(new THREE.Mesh(g.build(), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.7, 2, 1.7) })));
        const holder = new THREE.Group();
        mesh.rotation.y = -Math.PI / 2; // a lap hossza a +X haladási irányba essen
        holder.add(mesh);
        obstacles.mover(s.x, s.top, s.z, s.w, s.d, 1.2, s.path, { object: holder });
      }

      plants = new Plants(root, foliageAtlas());
      plant(plants, physics);
      plants.build(renderer);
      water = new Water(root);

      return {
        start: L.START, checkpoints: L.CHECKPOINTS, goal: L.GOAL, pickups: L.PICKUPS,
        fallDepth: 6, // ennyivel a legutóbbi talaj alatt számít esésnek
        colors: { sky: HAZE, fogNear: 40, fogFar: 900 },
        toneMapping: THREE.ACESFilmicToneMapping, exposure: 1.12, shadows: true, cameraFar: 1300,
        ownLights: true,
        shots: SHOTS, shotTime: SHOT_TIME,
        vista: Math.atan2(L.GOAL.x - L.byId('Urias').x, L.GOAL.z - L.byId('Urias').z), // a célkamera ide fordul
        createGate: (g, kind) => createGate(g, kind, materials),
        pickup: pickupLook(),
      };
    },

    update(dt) { time += dt; },

    // Csak látvány: árnyék a karakter körül, ég, víz, szél.
    render(view, camera, now) {
      shared.value = plants.time.value = now / 1000;
      sky.position.copy(camera.position);
      plants.cull(camera);
      for (const [mesh, t] of walls) cullWall(mesh, t, camera.position);
      for (const [mesh, t] of caps) mesh.visible = camera.position.y > t.top - 0.3; // alulról nem látszik
      water.render(now / 1000, camera);
      const ground = physicsRef.supportAt(view.x, view.z, view.y + 0.5).y;
      const y = ground > -Infinity ? Math.max(ground, view.y - 6) : view.y;
      // Lépcsőzetes követés, hogy az árnyék széle ne remegjen.
      const q = 0.5, x = Math.round((view.x - Math.sin(view.yaw) * 5) / q) * q, z = Math.round((view.z - Math.cos(view.yaw) * 5) / q) * q;
      sun.target.position.set(x, Math.round(y / q) * q, z);
      sun.position.copy(sun.target.position).addScaledVector(SUN, 45);
    },

    // level: { density, shadowSize, treeShadows, detail }; shadowSize = 0 esetén nincs árnyék
    setQuality(level) {
      materials.setDetail(level.detail);
      plants.setQuality(level.density, level.treeShadows);
      sun.castShadow = level.shadowSize > 0;
      if (level.shadowSize && sun.shadow.mapSize.x !== level.shadowSize) {
        sun.shadow.mapSize.set(level.shadowSize, level.shadowSize);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
    },

    dispose() {
      sun?.dispose();
      plants?.dispose();
      if (materials) materials.dispose();
      else for (const t of Object.values(textures ?? {})) t.dispose();
    },

    getHeightAt: L.heightAt,
  };
}

// Terepdarab. far = 1: a távoli, ritka háló, amely a közeli alatt lejjebb húzódik.
function terrain(x0, x1, z0, z1, step, far) {
  const nx = Math.round((x1 - x0) / step), nz = Math.round((z1 - z0) / step);
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz).rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  g.deleteAttribute('uv');
  // Színcsatorna = maszk: R = sár, G = kő, B = moha. A lejtést a shader is figyeli.
  const p = g.attributes.position, mask = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    let y = L.ground(x, z);
    if (far && x > -72 && x < 74 && z > -160 && z < 53) y = Math.min(y, -31);
    p.setY(i, y);
    if (far) { mask[i * 3 + 2] = 1; continue; }
    const d = L.distToPath(L.JUNGLE, x, z), stream = Math.abs(z - L.CANYON.z);
    const pool = fbm(x * 0.1 + 11, z * 0.1 + 11, 3);
    mask[i * 3] = Math.max( // víz közelében és a mélyedésekben sár
      1 - smoothstep(3.4, 8, stream + (pool - 0.5) * 5),
      smoothstep(0.58, 0.7, pool) * smoothstep(7, 5, d) * 0.7);
    mask[i * 3 + 1] = smoothstep(-0.8, -3.5, y) + smoothstep(0.62, 0.74, fbm(x * 0.13 + 60, z * 0.13, 3)) * 0.7;
    mask[i * 3 + 2] = 0.25 + smoothstep(0.35, 0.6, fbm(x * 0.07 + 5, z * 0.07 + 5, 3)) * 0.6 + smoothstep(6.8, 8, d) * smoothstep(13, 9, d) * 0.4;
  }
  g.setAttribute('color', new THREE.BufferAttribute(mask, 3));
  g.computeVertexNormals();
  return g;
}

// Gyűjthető tárgy: fénylő nektárcsepp két levéllel.
function pickupLook() {
  const b = new GeoBuilder();
  b.add(new THREE.IcosahedronGeometry(0.34, 1), {
    matrix: matrix(0, 0, 0, { sy: 1.3 }), flat: true,
    color: (v, n, c) => c.setRGB(1.25, 0.5 + v.y * 0.5, 0.015 + Math.max(0, n.y) * 0.08),
  });
  for (const s of [-1, 1]) b.add(new THREE.ConeGeometry(0.14, 0.55, 4), {
    matrix: matrix(s * 0.2, 0.5, 0, { roll: -s * 0.9, sz: 0.4 }), color: (v, n, c) => c.setRGB(0.15, 0.6, 0.12),
  });
  return { geometry: b.build(), material: new THREE.MeshBasicMaterial({ vertexColors: true }) };
}

function plant(plants, physics) {
  const rand = rng(2024);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const routeDist = (x, z) => L.distToPath(L.ROUTE, x, z);
  const trunkBody = (x, y, z, s) => physics.add({ type: 'cyl', x, z, radius: 0.32 * s, top: y + 4.5 * s, bottom: y - 1, noCamera: true });
  const HEIGHT = { broadTree: 9, umbrellaTree: 10, columnTree: 9, blossomTree: 5.5, palm: 7.5 };

  // ---- Dzsungel ----
  const placed = [];
  const free = (x, z, r) => placed.every((q) => (q[0] - x) ** 2 + (q[1] - z) ** 2 > (q[2] + r) ** 2);
  for (let i = 0; i < 2600; i++) {
    const x = lerp(-42, 46, rand()), z = lerp(-122, 25, rand());
    const d = L.distToPath(L.JUNGLE, x, z), y = L.ground(x, z);
    if (y < -1.5 || d < 7.9) continue;
    if (i % 4 === 0 && d > 9.2 && (d < 19 || i % 8 === 0) && free(x, z, 1.5)) {
      const kind = pick(['broadTree', 'broadTree', 'umbrellaTree', 'columnTree', 'palm', 'palm', 'palm', 'blossomTree']);
      let s = 0.8 + rand() * 0.55;
      // A rajtról a hegyekre nyíló kilátást nem takarhatják magas fák.
      const dist = Math.hypot(x, z - 6), off = Math.abs(Math.atan2(x, -(z - 6)) - 0.12);
      if (z < 0 && off < 0.6) s = Math.min(s, (dist * (off < 0.52 ? 0.09 : 0.17) + 2.3) / HEIGHT[kind]);
      if (s < 0.4) continue;
      placed.push([x, z, 1.4]);
      plants.put(kind, x, y - 0.2, z, s, tint(rand, 0.36));
      if (d < 16) trunkBody(x, y, z, s);
      if (HEIGHT[kind] > 8 && s > 0.75) for (let k = 0; k < 3; k++) {
        const a = rand() * 6.28, r = 1.4 + rand() * 1.2;
        plants.put('liana', x + Math.cos(a) * r * s, y + 6.3 * s, z + Math.sin(a) * r * s, 0.8, tint(rand), { sy: 0.5 + rand() * 0.6 });
      }
    } else if (i % 4 < 3 && (d < 24 || i % 3 === 0)) plants.put(i % 2 ? 'fern' : 'bush', x, y - 0.05, z, 0.8 + rand() * 0.9, tint(rand, 0.4));
  }
  // aljnövényzet a töltés tövében és az út szélén
  for (let i = 0; i < 3400; i++) {
    const x = lerp(-28, 26, rand()), z = lerp(-121, 14, rand()), d = L.distToPath(L.JUNGLE, x, z), y = L.ground(x, z);
    if (y < -1 || d < 3.2 || d > 8.6 || (d > 6.1 && d < 7.4 && rand() < 0.5)) continue;
    const kind = d > 5.4 && rand() < 0.6 ? 'fern' : 'grass';
    plants.put(kind, x, y - 0.03, z, 0.7 + rand() * 0.7, tint(rand, 0.4));
  }

  // ---- Hegytetők ----
  for (const t of L.TEPUIS.filter((q) => q.walk)) {
    const area = t.r * t.r;
    const inside = () => {
      const phi = rand() * 6.283, r = Math.sqrt(rand()) * (L.rim(t, phi) - 0.8);
      return [t.x + Math.cos(phi) * r, t.z + Math.sin(phi) * r];
    };
    // Lentről a tető pereme takarja a beljebb álló növényt.
    const plateau = (x, z) => ({ y: t.top, inner: Math.max(0, L.rim(t, Math.atan2(z - t.z, x - t.x)) - Math.hypot(x - t.x, z - t.z)) });
    const hidden = (x, z) => t.id === 'A' && Math.hypot(x + 42, z + 137) < 19;
    for (let i = 0; i < area * 0.075; i++) {
      const [x, z] = inside();
      if (routeDist(x, z) < 5.6 || hidden(x, z) || !free(x, z, 1.3)) continue;
      const y = L.heightAt(x, z), s = 0.42 + rand() * 0.4;
      placed.push([x, z, 1.2]);
      plants.put(pick(['broadTree', 'broadTree', 'columnTree', 'palm', 'palm', 'blossomTree']), x, y, z, s, tint(rand, 0.36), { plateau: plateau(x, z) });
      if (t.id !== 'Amag') trunkBody(x, y, z, s);
    }
    for (let i = 0; i < area * 0.5; i++) {
      const [x, z] = inside(), d = routeDist(x, z);
      if (d < 2.6 || hidden(x, z)) continue;
      const kind = d > 3.6 ? pick(['fern', 'bush', 'grass', 'grass', 'fern']) : 'grass';
      plants.put(kind, x, L.heightAt(x, z) - 0.03, z, (kind === 'bush' ? 0.6 : 0.75) + rand() * 0.7, tint(rand, 0.4), { plateau: plateau(x, z) });
    }
    // a peremről lelógó növényzet
    for (let s = 0; s < t.r * 6.28; s += 1.5) {
      const phi = s / t.r, r = L.rim(t, phi), x = t.x + Math.cos(phi) * r, z = t.z + Math.sin(phi) * r;
      if (routeDist(x, z) < 4) continue;
      const y = t.top + L.bump(x, z);
      if (rand() < 0.6) plants.put('bush', x, y - 0.25, z, 0.6 + rand() * 0.7, tint(rand, 0.4));
      if (rand() < 0.55) plants.put('liana', x + Math.cos(phi) * 0.95, y + 0.1, z + Math.sin(phi) * 0.95, 1 + rand() * 0.5, tint(rand), { sy: 0.7 + rand() * 1.1 });
    }
  }
  // páfrányok a párkányok belső szögletében, liánok fölöttük
  for (const l of L.LEDGES) for (let k = 0; k < 6; k++) {
    const lx = -1.5 - rand() * 0.5, lz = (rand() - 0.5) * l.len, cs = Math.cos(l.yaw), sn = Math.sin(l.yaw);
    const x = l.x + lx * cs + lz * sn, z = l.z - lx * sn + lz * cs, y = lerp(l.y0, l.y1, 0.5 - lz / l.len);
    plants.put(k % 3 ? 'fern' : 'grass', x, y, z, 0.6 + rand() * 0.4, tint(rand));
    if (k % 3 === 0 && y < 14) plants.put('liana', x + cs * 0.45, y + 5.5 + rand() * 2, z - sn * 0.45, 0.9, tint(rand), { sy: 0.6 });
  }
  // indák a hidak alatt
  for (const b of L.BRIDGES) for (let d = 2; d < b.length; d += 1.6) {
    plants.put('liana', lerp(b.x0, b.x1, d / b.length), b.yAt(d / b.length) - 0.1, b.z + (rand() < 0.5 ? -1 : 1) * 1.75, 0.7, tint(rand), { sy: 0.3 + rand() * 0.6 });
  }

  // ---- Távoli lombtakaró a völgyben és az óriáshegyek tetején ----
  for (let i = 0; i < 2200; i++) {
    const a = rand() * 6.283, r = 40 + Math.sqrt(rand()) * 430, x = -40 + Math.cos(a) * r, z = -190 + Math.sin(a) * r;
    if (L.TEPUIS.some((t) => Math.hypot(x - t.x, z - t.z) < t.r * 1.12) || (L.distToPath(L.JUNGLE, x, z) < 40 && z > -128)) continue;
    const s = 5 + rand() * 7;
    plants.put('canopy', x, L.ground(x, z) - 1, z, s, tint(rand, 0.45), { sy: s * (0.8 + rand() * 0.5) });
  }
  for (const t of L.TEPUIS.filter((q) => !q.walk)) for (let i = 0; i < 110; i++) {
    const phi = rand() * 6.283, edge = i < 70, r = L.rim(t, phi) * (edge ? 0.82 + (i % 3) * 0.05 : Math.sqrt(rand()) * 0.78);
    const s = (edge ? 4.5 : 3) + rand() * 5;
    plants.put('canopy', t.x + Math.cos(phi) * r, t.top - (edge ? 0.2 + (i % 3) * 1.6 : 1.5), t.z + Math.sin(phi) * r, s, tint(rand, 0.4), { sy: s * 0.8 });
  }
}
