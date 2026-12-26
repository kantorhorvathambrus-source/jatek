import * as THREE from 'three';
import { GeoBuilder, matrix } from '../gfx/geo.js';
import { Kit, extrude } from '../gfx/kit.js';
import { rng, clamp, smoothstep } from '../gfx/noise.js';
import { loadTextures } from '../gfx/materials.js';
import { Surfaces, loadSheets } from '../gfx/surfaces.js';
import { Splash } from '../gfx/splash.js';
import { Atmosphere } from '../gfx/light.js';
import { markers } from '../gfx/path.js';
import { AIR, SURFACES, LAYER, TOYS, C } from './jatszohaz/settings.js';
import { buildSolids, wagon, mallet, createGate, marble, marbleSpots } from './jatszohaz/props.js';
import { SHOTS, SHOT_TIME } from './jatszohaz/shots.js';
import * as L from './jatszohaz/layout.js';

// Óriás játszóház: a figura játékméretű, a pálya egy hatalmas gyerekszobán vezet át az
// építőkockáktól a legfelső polcig. A padló láva: aki leesik, visszakerül.
export function createWorld() {
  let textures, sheets, surfaces, air, splash, balls, physicsRef;
  const trains = [];

  return {
    async preload() {
      [textures, sheets] = await Promise.all([loadTextures({ tFoltok: 'kozos/foltok' }), loadSheets(SURFACES)]);
    },

    init({ root, obstacles, physics }) {
      physicsRef = physics;
      air = new Atmosphere(root, AIR, { sky: false });
      surfaces = new Surfaces(sheets, textures.tFoltok, SURFACES);
      const { kits, room, toys, glow } = buildSolids(physics);
      for (const g of kits) root.add(surfaces.mesh(g));
      root.add(surfaces.mesh(room, { cast: false }), ...toys.map((g) => surfaces.mesh(g)));
      root.add(new THREE.Mesh(glow, new THREE.MeshBasicMaterial({ vertexColors: true })));
      root.add(markers(marble(), marbleSpots()));

      // Forgó xilofonütők a zenélő korongokon
      for (const p of L.byKind('disc')) {
        const long = p.r * 1.86, thick = 0.62;
        obstacles.spinner(p.x, p.y0 + thick + 0.08, p.z, long, thick, thick, p.speed, { object: surfaces.mesh(mallet(long, thick, p.id)) });
      }

      // Kisvonat: az ütközőket az akadálykezelő mozgatja, a látvány két közös háló.
      const engines = [0, Math.floor(L.TRAIN.count / 2)], T = L.TRAIN;
      for (const engine of [true, false]) {
        const ids = Array.from({ length: T.count }, (_, i) => i).filter((i) => engines.includes(i) === engine);
        const mesh = surfaces.use(new THREE.InstancedMesh(wagon(engine), undefined, ids.length));
        ids.forEach((i, n) => mesh.setColorAt(n, new THREE.Color(engine ? 0xffffff : TOYS[i % TOYS.length])));
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        root.add(mesh);
        const holders = ids.map((i) => {
          const holder = new THREE.Object3D(), place = (t) => { const q = L.trackAt(i * T.spacing + t * T.speed); return { x: q.x, z: q.z, yaw: q.yaw }; };
          obstacles.mover(0, T.y, 0, T.w, T.spacing + 0.02, 0.3, place, { object: holder }).noCamera = true;
          return holder;
        });
        trains.push({ mesh, holders });
      }

      root.add(...(balls = ballPit(surfaces)).meshes);
      splash = new Splash(root, { drop: 0xfff1d6, ring: 0xffe9c4, size: 0.3, speed: 4.5, time: 0.8 });

      return {
        start: L.START, checkpoints: L.CHECKPOINTS, goal: L.GOAL, pickups: L.PICKUPS,
        killY: 0.35, fallDepth: 6.3,
        colors: air.colors,
        toneMapping: THREE.ACESFilmicToneMapping, exposure: 1.05, shadows: true, cameraFar: 700,
        ownLights: true,
        shots: SHOTS, shotTime: SHOT_TIME,
        vista: 4.05, vistaLift: 1.5, // célba érés után a kamera a polc tetejéről végignéz a szobán
        createGate: (g, kind) => createGate(g, kind, surfaces),
        pickup: pickupLook(),
      };
    },

    update() {},

    render(view, camera, now) {
      air.render(view, camera, now, physicsRef);
      for (const { mesh, holders } of trains) {
        holders.forEach((h, i) => { h.updateMatrix(); mesh.setMatrixAt(i, h.matrix); });
        mesh.instanceMatrix.needsUpdate = true;
      }
      balls.render(view, camera);
      if (view.y < 1.0) splash.hit(view.x, 0.25, view.z, now);
      splash.render(now);
    },

    setQuality(level) {
      surfaces.setDetail(level.detail);
      balls.setDensity(level.density);
      air.setQuality(level);
    },

    dispose() {
      air?.dispose();
      surfaces?.dispose();
      for (const t of Object.values(textures ?? {})) t.dispose();
      if (!surfaces) for (const t of Object.values(sheets ?? {})) t.dispose();
    },

    getHeightAt: L.heightAt,
  };
}

// Labdamedence: egy réteg labda, amely utat enged a karakternek. Csak látvány.
function ballPit(surfaces) {
  const p = L.PIT, rand = rng(12), R = 0.62, spots = [], cs = Math.cos(p.yaw), sn = Math.sin(p.yaw);
  for (let z = -p.len / 2 + 0.5, j = 0; z < p.len / 2 - 0.4; z += R * 1.72, j++) for (let x = -p.w / 2 + 0.6 + (j % 2) * R; x < p.w / 2 - 0.4; x += R * 2.02) {
    const q = L.onPiece(p, z, x);
    if (L.FOAMS.some((f) => { const dx = q.x - f.x, dz = q.z - f.z; return Math.abs(dx * cs - dz * sn) < f.w / 2 + 0.3 && Math.abs(dx * sn + dz * cs) < f.d / 2 + 0.3; })) continue;
    spots.push({ x: q.x + (rand() - 0.5) * 0.25, y: p.y0 + 0.1 + rand() * 0.42, z: q.z + (rand() - 0.5) * 0.25, r: rand() });
  }
  spots.sort((a, b) => a.r - b.r); // gyengébb minőségnél egyenletesen ritkul
  // Közelre kerekebb, távolra egyszerűbb gömb: két InstancedMesh, a távolság dönt.
  const colors = [C.coral, C.mustard, C.teal, C.sky, C.lilac, C.mint].map((c) => new THREE.Color(c));
  const meshes = [3, 1].map((detail) => {
    const k = new Kit();
    k.ball(0, 0, 0, R, { layer: LAYER.plastic, tile: 1.4, color: 0xffffff, detail });
    const mesh = surfaces.use(new THREE.InstancedMesh(k.build(), undefined, detail === 3 ? 60 : spots.length));
    mesh.setColorAt(0, colors[0]);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  });
  const m = new THREE.Matrix4();
  let count = spots.length;
  return {
    meshes,
    setDensity(d) { count = Math.round(spots.length * (0.55 + d * 0.45)); },
    render(view, camera) {
      const near = Math.abs(view.x - p.x) < 20 && Math.abs(view.z - p.z) < 20 && view.y < p.y0 + 3, used = [0, 0], eye = camera.position;
      const show = Math.hypot(eye.x - p.x, eye.z - p.z) < 170;
      for (let i = 0; show && i < count; i++) {
        const s = spots[i], dx = s.x - view.x, dz = s.z - view.z, d = Math.hypot(dx, dz) || 0.01, push = near ? clamp(1.7 - d, 0, 1.7) : 0;
        const far = used[0] >= 60 || Math.hypot(s.x - eye.x, s.z - eye.z) > 8.5 ? 1 : 0, at = used[far]++;
        meshes[far].setMatrixAt(at, m.makeTranslation(s.x + dx / d * push * 0.75, s.y + smoothstep(0, 1, push) * 0.35, s.z + dz / d * push * 0.75));
        meshes[far].setColorAt(at, colors[i % 6]);
      }
      meshes.forEach((mesh, i) => {
        mesh.visible = used[i] > 0;
        mesh.count = used[i];
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
      });
    },
  };
}

// Gyűjthető tárgy: domború aranycsillag.
function pickupLook() {
  const b = new GeoBuilder(), star = Array.from({ length: 10 }, (_, i) => { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.23 : 0.5; return [Math.cos(a) * r, Math.sin(a) * r]; });
  b.add(extrude(star, 0.26, 0.07), { flat: true, color: (v, n, c) => c.setRGB(1.2, 0.5 + n.y * 0.12 + Math.abs(n.z) * 0.12, 0.03) });
  b.add(extrude(star.map(([x, y]) => [x * 0.55, y * 0.55]), 0.32), { matrix: matrix(0, 0, 0), color: (v, n, c) => c.setRGB(1.3, 0.85, 0.3) });
  return { geometry: b.build(), material: new THREE.MeshBasicMaterial({ vertexColors: true }) };
}
