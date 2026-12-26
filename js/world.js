import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Obstacles } from './obstacles.js';

// Választható pályák. Minden pályafájl egy createWorld() függvényt ad, amely egy
// { init(ctx), update(dt), dispose(), getHeightAt(x, z) } objektumot ad vissza.
// Az init visszatérési értéke a pálya leírása, lásd worlds/test.js.
export const WORLDS = [
  { id: 'test', name: 'Tesztpálya', load: () => import('./worlds/test.js') },
];

// Betölt egy pályát, és kezeli a közös részeit: kapuk, tárgyak, energia mentése.
export class World {
  static async load(entry, scene, physics) {
    const { createWorld } = await entry.load();
    return new World(entry, createWorld(), scene, physics);
  }

  constructor(entry, def, scene, physics) {
    this.id = entry.id;
    this.name = entry.name;
    this.def = def;
    this.scene = scene;
    this.physics = physics;
    this.root = new THREE.Group();
    scene.add(this.root);

    this.obstacles = new Obstacles(this.root, physics);
    physics.heightAt = (x, z) => def.getHeightAt(x, z);
    const info = def.init({ root: this.root, obstacles: this.obstacles, physics });
    this.obstacles.build();
    Object.assign(this, info); // start, checkpoints, goal, pickups, killY, colors

    scene.background = new THREE.Color(info.colors.sky);
    scene.fog = new THREE.Fog(info.colors.sky, info.colors.fogNear, info.colors.fogFar);
    this.root.add(new THREE.HemisphereLight(info.colors.light, info.colors.shade, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(6, 12, 4);
    this.root.add(sun);

    this.#buildGates();
    this.#buildPickups();
    this.reset();
  }

  reset() {
    this.time = 0;
    this.obstacles.time = 0;
    this.obstacles.update(0);
    this.next = 0; // a következő checkpoint sorszáma
    this.spawn = this.start;
    this.taken = new Set();
    this.saved = { energy: CONFIG.energy.start, taken: new Set() };
    this.gates.forEach((g) => g.material.color.setHex(GATE.waiting));
    this.missedShown = false;
  }

  // Egy fizikai lépés előtt: mozgó elemek.
  update(dt) {
    this.time += dt;
    this.obstacles.update(dt);
    this.def.update(dt);
  }

  // Egy fizikai lépés után: tárgyak és kapuk. Az események listáját adja vissza.
  check(player) {
    const events = [];
    const b = player.body;
    const cy = b.y + b.height / 2;
    const r2 = CONFIG.game.pickupRadius ** 2;
    this.pickups.forEach((p, i) => {
      if (this.taken.has(i)) return;
      if ((p.x - b.x) ** 2 + (p.y - cy) ** 2 + (p.z - b.z) ** 2 > r2) return;
      this.taken.add(i);
      player.energy = Math.min(1, player.energy + CONFIG.energy.pickup);
      events.push('pickup');
    });

    const cp = this.checkpoints[this.next];
    if (cp && inGate(cp, b)) {
      this.gates[this.next].material.color.setHex(GATE.done);
      this.next++;
      this.spawn = cp;
      this.saved = { energy: player.energy, taken: new Set(this.taken) };
      events.push('checkpoint');
    } else if (inGate(this.goal, b)) {
      if (!cp) events.push('goal');
      else if (!this.missedShown) { this.missedShown = true; events.push('missed'); }
    } else this.missedShown = false;
    return events;
  }

  // Vissza az utolsó checkpointhoz: az energia az ottani érték, de legalább a minimum,
  // a checkpoint után felszedett tárgyak pedig visszakerülnek.
  respawn(player) {
    player.spawn(this.spawn);
    player.energy = Math.max(this.saved.energy, CONFIG.energy.respawnMin);
    this.taken = new Set(this.saved.taken);
  }

  render(alpha, now) {
    this.obstacles.render(alpha);
    const d = this.dummy;
    this.pickups.forEach((p, i) => {
      d.position.set(p.x, p.y + Math.sin(now * 0.003 + i) * 0.12, p.z);
      d.rotation.set(0, now * 0.002 + i, 0);
      d.scale.setScalar(this.taken.has(i) ? 0 : 1);
      d.updateMatrix();
      this.pickupMesh.setMatrixAt(i, d.matrix);
    });
    this.pickupMesh.instanceMatrix.needsUpdate = true;
  }

  #buildGates() {
    // Egy kapu két oszlop és egy keresztrúd, egyetlen InstancedMesh-ben.
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const all = [...this.checkpoints, this.goal, this.start];
    const dummy = new THREE.Object3D();
    const meshes = all.map((g, n) => {
      const w = g.width, h = 4.2;
      const color = n === this.checkpoints.length ? GATE.goal : GATE.waiting;
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color }), 3);
      [[-w / 2, h / 2, 0.3, h], [w / 2, h / 2, 0.3, h], [0, h, w + 0.3, 0.45]].forEach(([x, y, sx, sy], i) => {
        dummy.position.set(x, y, 0);
        dummy.scale.set(sx, sy, 0.3);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.position.set(g.x, g.y, g.z);
      mesh.rotation.y = g.yaw;
      this.root.add(mesh);
      return mesh;
    });
    meshes.at(-1).material.color.setHex(GATE.done);
    this.gates = meshes.slice(0, this.checkpoints.length);
  }

  #buildPickups() {
    this.dummy = new THREE.Object3D();
    this.pickupMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.42), new THREE.MeshLambertMaterial({ color: 0xffd84a, emissive: 0x5a4000 }),
      this.pickups.length);
    this.pickupMesh.frustumCulled = false;
    this.root.add(this.pickupMesh);
  }

  dispose() {
    this.def.dispose();
    disposeTree(this.root);
    this.scene.remove(this.root);
    this.scene.background = null;
    this.scene.fog = null;
    this.physics.clear();
  }
}

const GATE = { waiting: 0x5b8def, done: 0x46b37b, goal: 0xe0563f };

// A kapu bármilyen magasságban átrepülve is számít.
function inGate(g, b) {
  const dx = b.x - g.x, dz = b.z - g.z;
  const lx = dx * Math.cos(g.yaw) - dz * Math.sin(g.yaw);
  const lz = dx * Math.sin(g.yaw) + dz * Math.cos(g.yaw);
  return Math.abs(lx) < g.width / 2 && Math.abs(lz) < 0.6 && b.y > g.y - 1.5 && b.y < g.y + 12;
}

// Felszabadítja egy részfa GPU-memóriáját.
export function disposeTree(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [o.material].flat()) {
      if (!m) continue;
      for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
      m.dispose();
    }
    if (o.isInstancedMesh) o.dispose();
  });
}
