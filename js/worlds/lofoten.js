import * as THREE from 'three';
import { GeoBuilder, matrix } from '../gfx/geo.js';
import { foliageAtlas, atlasUV } from '../gfx/textures.js';
import { fbm, noise, rng, clamp } from '../gfx/noise.js';
import { wallGeometry, capGeometry, cullWall } from '../gfx/rock.js';
import { Materials, loadTextures } from '../gfx/materials.js';
import { Surfaces, loadSheets } from '../gfx/surfaces.js';
import { Terrain } from '../gfx/terrain.js';
import { Plants, tint } from '../gfx/plants.js';
import { Sea } from '../gfx/water.js';
import { Splash } from '../gfx/splash.js';
import { Atmosphere } from '../gfx/light.js';
import { trailRibbons, markers } from '../gfx/path.js';
import { mergeGeometries } from '../gfx/geo.js';
import { AIR, MATERIALS, TEXTURES, SURFACES, SEA, SITE, NEAR, WIDE, landHeight, landLook } from './lofoten/look.js';
import { buildSolids, boatGeometry, createGate, lantern, lanternSpots } from './lofoten/props.js';
import { SHOTS, SHOT_TIME } from './lofoten/shots.js';
import * as L from './lofoten/layout.js';

// Lofoten: norvég halászkikötőből induló pálya, amely mólókon, csónakokon és sziklaszigeteken
// át, egy fjord fölött repülve egy hegyi kilátóig vezet.
export function createWorld() {
  let textures, sheets, ripples, materials, surfaces, plants, air, sea, splash, gulls, physicsRef;
  const walls = [], caps = [], boats = [];

  return {
    async preload() {
      [textures, sheets] = await Promise.all([loadTextures({ ...TEXTURES, tViz: 'lofoten/viz-normal' }), loadSheets(SURFACES)]);
      ripples = textures.tViz;
      ripples.anisotropy = 4;
    },

    init({ root, obstacles, physics, renderer }) {
      physicsRef = physics;
      air = new Atmosphere(root, AIR);
      materials = new Materials(textures, MATERIALS);
      surfaces = new Surfaces(sheets, textures.tFoltok, SURFACES);
      const add = (geo, cast = false, receive = true) => {
        const m = new THREE.Mesh(geo, undefined);
        m.castShadow = cast; m.receiveShadow = receive;
        root.add(m);
        return m;
      };

      // Hegyek: közelre sűrű, távolra ritka háló.
      const near = new Terrain(NEAR, landHeight), wide = new Terrain(WIDE, (x, z) => landHeight(x, z) - 1.5);
      for (const g of near.chunks(130, landLook(near))) materials.use(add(g), 'cliff');
      const inNear = (x, z) => x > NEAR.x0 + 17 && x < NEAR.x1 - 17 && z > NEAR.z0 + 17 && z < NEAR.z1 - 17;
      for (const g of wide.chunks(680, landLook(wide), inNear)) materials.use(add(g, false, false), 'cliff');

      // Szigetek az útvonal alatt
      for (const t of L.HOLMS) {
        walls.push([materials.use(add(wallGeometry(t, SITE), false, true), 'rock'), t]);
        caps.push([materials.use(add(capGeometry(t, SITE)), 'ground'), t]);
      }
      const trail = L.HOLMS.map((t) => { const p = t.piece, a = L.onPiece({ ...p, y0: 0, y1: 0 }, -p.r + 0.3), y = p.yaw + p.turn; return [[a.x, a.z], [p.x, p.z], [p.x - Math.sin(y) * (p.r - 0.3), p.z - Math.cos(y) * (p.r - 0.3)]]; });
      materials.use(add(mergeGeometries(trailRibbons(trail, L.heightAt, 0xffffff))), 'trail');

      const ground = (x, z) => Math.max(near.heightAt(x, z), L.heightAt(x, z), -4);
      const { kits, glow, rocks } = buildSolids(physics, ground);
      for (const g of kits) root.add(surfaces.mesh(g));
      for (const g of rocks) materials.use(add(g, true), 'rock');
      const lights = new THREE.Mesh(glow, new THREE.MeshBasicMaterial({ vertexColors: true }));
      root.add(lights, markers(lantern(), lanternSpots()));

      // Ringó csónakok: a test csak le-föl mozog, a látvány dülöngél is.
      L.byKind('boat').forEach((p, i) => {
        const holder = new THREE.Group(), hull = surfaces.mesh(boatGeometry(p, i));
        holder.add(hull);
        const spin = new THREE.Group(); // a mover a külső csoportot forgatja
        spin.add(holder);
        boats.push({ hull: holder, p });
        obstacles.mover(p.x, p.y0, p.z, p.w, p.len, 1.4, (t) => ({ y: Math.sin(t * p.bob * 1.6 + p.phase) * 0.15, yaw: p.yaw }), { object: spin });
      });

      plants = new Plants(root, foliageAtlas(), SPECIES);
      plant(plants, near);
      plants.build(renderer);
      root.add(gulls = gullFlock());

      const size = Math.max(NEAR.x1 - NEAR.x0, NEAR.z1 - NEAR.z0);
      sea = new Sea(root, SEA, AIR, { ripples, time: air.time, shore: { x0: NEAR.x0, z0: NEAR.z0, size, height: shoreHeight(near) } });
      splash = new Splash(root);

      return {
        start: L.START, checkpoints: L.CHECKPOINTS, goal: L.GOAL, pickups: L.PICKUPS,
        killY: -1, fallDepth: 6.3, // a víz dob vissza (a kamera még a móló fölött marad), magasan a mélység
        colors: air.colors,
        toneMapping: THREE.ACESFilmicToneMapping, exposure: 1.08, shadows: true, cameraFar: 1400,
        ownLights: true,
        shots: SHOTS, shotTime: SHOT_TIME,
        vista: L.GOAL.yaw,
        createGate: (g, kind) => createGate(g, kind, surfaces),
        pickup: pickupLook(),
      };
    },

    update() {},

    render(view, camera, now) {
      const t = now / 1000;
      plants.time.value = t;
      air.render(view, camera, now, physicsRef);
      plants.cull(camera);
      sea.render(camera);
      for (const [mesh, h] of walls) cullWall(mesh, h, camera.position);
      for (const [mesh, h] of caps) mesh.visible = camera.position.y > h.top - 0.3;
      for (const { hull, p } of boats) hull.rotation.set(Math.sin(t * 1.1 + p.phase) * 0.02, 0, Math.sin(t * 0.9 + p.phase * 2) * 0.035);
      if (view.y < 0.4) splash.hit(view.x, 0.05, view.z, now);
      splash.render(now);
      moveGulls(gulls, t);
    },

    setQuality(level) {
      materials.setDetail(level.detail);
      surfaces.setDetail(level.detail);
      sea.setDetail(level.detail);
      plants.setQuality(level.density, level.treeShadows);
      air.setQuality(level);
    },

    dispose() {
      air?.dispose();
      plants?.dispose();
      surfaces?.dispose();
      if (materials) materials.dispose();
      else for (const t of Object.values(textures ?? {})) t.dispose();
      if (!surfaces) for (const t of Object.values(sheets ?? {})) t.dispose();
    },

    getHeightAt: L.heightAt,
  };
}

// A tengerfenék mélysége a habhoz: a hegyek, a szigetek és a csúszós sziklák körül sekélyebb.
function shoreHeight(near) {
  const spots = [...L.HOLMS.map((t) => [t.x, t.z, t.r + 0.8]), ...L.byKind('skerry').flatMap((p) => [-3, 3].map((a) => { const q = L.onPiece(p, a); return [q.x, q.z, 5.4]; }))];
  return (x, z) => {
    let h = near.heightAt(x, z);
    for (const [a, b, r] of spots) h = Math.max(h, (r - Math.hypot(x - a, z - b)) * 0.7);
    return clamp(h, -6, 2);
  };
}

// ---- Növényzet: sárgászöld fűcsomók és lila hanga ----
const dark = new THREE.Color(), light = new THREE.Color();
function blades(count, spread, height, low, high, lean) {
  const b = new GeoBuilder(), rand = rng(count);
  for (let i = 0; i < count; i++) {
    const a = rand() * 6.28, r = Math.sqrt(rand()) * spread, h = height * (0.6 + rand() * 0.6), x = Math.cos(a) * r, z = Math.sin(a) * r, w = 0.045, c = Math.cos(a * 3), s = Math.sin(a * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([x - w * c, -0.05, z - w * s, x + w * c, -0.05, z + w * s, x + Math.cos(a) * h * lean + 0.12, h, z + Math.sin(a) * h * lean], 3));
    b.add(g, { wind: (v) => Math.max(0, v.y) * 0.5, normal: (v, n) => n.set(0, 1, 0), uv: () => atlasUV('leaves', 0.5, 0.5), color: (v, n, c) => c.copy(dark.set(low)).lerp(light.set(high), clamp(v.y / height)) });
  }
  return b.build();
}
const SPECIES = {
  tuft: { geometry: () => blades(13, 0.42, 0.62, 0x4e5a24, 0xd6c777, 0.45), lod: { near: 26, band: 8, range: 34 } },
  heather: { geometry: () => blades(26, 0.6, 0.36, 0x55502f, 0xc48aa6, 0.8), lod: { near: 20, band: 4, range: 80, impostor: true } },
};

function plant(plants, near) {
  const rand = rng(404);
  for (const t of L.HOLMS) for (let i = 0; i < t.r * t.r * 2.2; i++) {
    const a = rand() * 6.283, r = Math.sqrt(rand()) * t.r * 0.95, x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r, y = L.heightAt(x, z), d = L.nearest(L.ROUTE, x, z).d;
    if (y < -99 || d < 2.5 || fbm(x * 0.16 + 9, z * 0.16 + 9, 2) < 0.4) continue;
    plants.put(noise(x * 0.2 + 70, z * 0.2) > 0.62 ? 'heather' : 'tuft', x, y, z, 0.8 + rand() * 0.8, tint(rand, 0.35));
  }
  // a hegyoldal füves részei az út közelében
  for (const p of L.PIECES.filter((q) => q.y0 > 5.5)) for (let i = 0; i < p.len * 14; i++) {
    const q = L.onPiece(p, (rand() - 0.5) * p.len, (rand() < 0.5 ? -1 : 1) * (p.w / 2 + 0.4 + rand() * 16)), y = near.heightAt(q.x, q.z);
    if (y < 3 || L.heightAt(q.x, q.z) > y) continue;
    plants.put(rand() < 0.25 ? 'heather' : 'tuft', q.x, y - 0.05, q.z, 1 + rand(), tint(rand, 0.35));
  }
}

// Sirályok: két szárny, lassú körökben. A szárnycsapás a skálázásból jön.
function gullFlock() {
  const b = new GeoBuilder();
  for (const s of [-1, 1]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.22, 0, 0, 0.2, s * 0.6, 0.2, 0, s * 0.6, 0.2, 0, 0, 0, 0.2, s * 1.25, 0.05, 0.22], 3));
    b.add(g, { flat: true, color: (v, n, c) => c.set(Math.abs(v.x) > 1 ? 0x33363d : 0xf4f1ea) });
  }
  b.add(new THREE.ConeGeometry(0.12, 0.85, 5).rotateX(-Math.PI / 2), { color: 0xf4f1ea });
  const mesh = new THREE.InstancedMesh(b.build(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), 16);
  mesh.frustumCulled = false;
  return mesh;
}
const CENTERS = [[2, 13, -52, 17], [-22, 12, -146, 15], [-56, 16, -262, 20], [-62, 30, -372, 24]];
function moveGulls(mesh, t) {
  for (let i = 0; i < mesh.count; i++) {
    const [x, y, z, r] = CENTERS[i % 4], k = i * 1.7, a = t * (0.32 + (i % 3) * 0.05) + k, rr = r * (0.6 + (i % 5) * 0.14);
    mesh.setMatrixAt(i, matrix(x + Math.cos(a) * rr, y + Math.sin(k + t * 0.4) * 2, z - Math.sin(a) * rr, { yaw: a, roll: 0.35, sx: 1, sz: 1, sy: 0.6 + Math.sin(t * 5 + k) * Math.max(0, Math.sin(t * 0.5 + k)) * 1.6 }));
  }
  mesh.instanceMatrix.needsUpdate = true;
}

// Gyűjthető tárgy: borostyánsárga üveg úszógolyó kötélfonatban.
function pickupLook() {
  const b = new GeoBuilder();
  b.add(new THREE.IcosahedronGeometry(0.36, 1), { flat: true, color: (v, n, c) => c.setRGB(1.15, 0.36 + v.y * 0.6, 0.015 + Math.max(0, n.y) * 0.08) });
  for (const o of [{}, { roll: Math.PI / 2 }, { pitch: Math.PI / 2 }]) b.add(new THREE.TorusGeometry(0.37, 0.035, 4, 14), { matrix: matrix(0, 0, 0, o), color: 0xe9dcc0 });
  return { geometry: b.build(), material: new THREE.MeshBasicMaterial({ vertexColors: true }) };
}
