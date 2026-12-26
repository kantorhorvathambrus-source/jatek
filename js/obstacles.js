import * as THREE from 'three';

// Akadályépítő: egyszerre hozza létre a látványt és az ütköző testet.
// Az álló dobozok egyetlen InstancedMesh-be kerülnek (egy draw call az összes).
export class Obstacles {
  constructor(scene, physics) {
    this.scene = scene;
    this.physics = physics;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.boxes = [];
    this.movers = [];
    this.time = 0;
    this.unitBox = new THREE.BoxGeometry(1, 1, 1);
  }

  // x, z: középpont; top: a felső lap magassága; w, d, h: szélesség, mélység, magasság
  // extra: { slippery, bounce, yaw, color }
  box(x, top, z, w, d, h, extra = {}) {
    this.boxes.push({ x, y: top - h / 2, z, w, h, d, yaw: extra.yaw ?? 0, color: extra.color ?? 0x9a9da3 });
    return this.physics.add({
      type: 'box', x, z, top, bottom: top - h, hx: w / 2, hz: d / 2, yaw: extra.yaw ?? 0,
      slippery: extra.slippery, bounce: extra.bounce,
    });
  }

  // Csak látvány, nincs ütközése (jelölések, díszek).
  deco(x, top, z, w, d, h, color, yaw = 0) {
    this.boxes.push({ x, y: top - h / 2, z, w, h, d, yaw, color });
  }

  // Rámpa: a haladási irány szerinti elején topNear, a végén topFar magas.
  ramp(x, z, w, d, topNear, topFar, extra = {}) {
    const bottom = Math.min(topNear, topFar) - 1;
    const shape = new THREE.Shape([
      new THREE.Vector2(-d / 2, bottom), new THREE.Vector2(d / 2, bottom),
      new THREE.Vector2(d / 2, topFar), new THREE.Vector2(-d / 2, topNear),
    ]);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
    geo.translate(0, 0, -w / 2).rotateY(Math.PI / 2); // az alakzat x tengelye lesz a -Z irány
    const mesh = new THREE.Mesh(geo, this.#material(extra.color ?? 0x8b8f97));
    mesh.position.set(x, 0, z);
    mesh.rotation.y = extra.yaw ?? 0;
    this.group.add(mesh);
    return this.physics.add({
      type: 'ramp', x, z, topNear, top: topFar, bottom, hx: w / 2, hz: d / 2,
      yaw: extra.yaw ?? 0, slippery: extra.slippery,
    });
  }

  cylinder(x, top, z, radius, h, extra = {}) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, h, 24), this.#material(extra.color ?? 0x9a9da3));
    mesh.position.set(x, top - h / 2, z);
    this.group.add(mesh);
    return this.physics.add({
      type: 'cyl', x, z, radius, top, bottom: top - h, slippery: extra.slippery, bounce: extra.bounce,
    });
  }

  // Mozgó doboz: a path(t) visszaadja az eltolást és/vagy elfordulást: { x, y, z, yaw }
  mover(x, top, z, w, d, h, path, extra = {}) {
    // extra.object: saját látvány; az origója a felső lap közepe
    const mesh = extra.object ?? new THREE.Mesh(this.unitBox, this.#material(extra.color ?? 0x5f7fa8));
    if (!extra.object) mesh.scale.set(w, h, d);
    this.group.add(mesh);
    const o = path(0);
    const collider = this.physics.add({
      type: 'box', x: x + (o.x ?? 0), z: z + (o.z ?? 0), top: top + (o.y ?? 0), bottom: top + (o.y ?? 0) - h,
      hx: w / 2, hz: d / 2, yaw: o.yaw ?? 0, moving: true, slippery: extra.slippery,
    });
    this.movers.push({ mesh, collider, path, x, top, z, lift: extra.object ? 0 : h / 2 });
    return collider;
  }

  // Forgó rúd: speed radián/másodperc
  spinner(x, top, z, length, thickness, h, speed, extra = {}) {
    return this.mover(x, top, z, length, thickness, h, (t) => ({ yaw: t * speed }), { color: 0xc2574a, ...extra });
  }

  // A világ felépítése után egyszer kell meghívni.
  build() {
    if (!this.boxes.length) return;
    const mesh = new THREE.InstancedMesh(this.unitBox, this.#material(0xffffff), this.boxes.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    this.boxes.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.y = b.yaw;
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.setHex(b.color));
    });
    this.group.add(mesh);
    this.boxes.length = 0;
  }

  update(dt) {
    this.time += dt;
    for (const m of this.movers) {
      const o = m.path(this.time);
      this.physics.moveTo(m.collider, m.x + (o.x ?? 0), m.top + (o.y ?? 0), m.z + (o.z ?? 0), o.yaw ?? 0);
    }
  }

  render(alpha) {
    for (const { mesh, collider: c, lift } of this.movers) {
      const p = c.prev;
      mesh.position.set(
        p.x + (c.x - p.x) * alpha, p.top + (c.top - p.top) * alpha - lift, p.z + (c.z - p.z) * alpha);
      mesh.rotation.y = p.yaw + (c.yaw - p.yaw) * alpha;
    }
  }

  #material(color) { return new THREE.MeshLambertMaterial({ color }); }
}
