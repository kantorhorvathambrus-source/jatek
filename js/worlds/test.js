import * as THREE from 'three';

// Szürke tesztpálya az irányítás hangolásához. Előbb -Z irányba halad,
// a sarok után jobbra fordul, és +X irányba megy tovább.
const RIGHT = -Math.PI / 2; // +X felé néző irány
const GREY = 0x9a9da3, LIGHT = 0xb4b7bc, WALL = 0x6d7178, ICE = 0xa9d3ea, SPRING = 0xe38b3c;

const HILL = { x0: 121, x1: 149, z0: -167, z1: -147, base: 3 };

export function createWorld() {
  return {
    init({ root, obstacles: o }) {
      // 1. Gyakorlótér: fordulás körbe, ugrás, hosszú repülés
      o.box(0, 0, -15, 30, 50, 2);
      for (let z = 5; z > -40; z -= 5) o.deco(0, 0.02, z, 29.6, 0.12, 0.02, LIGHT);
      for (let x = -10; x <= 10; x += 5) o.deco(x, 0.02, -15, 0.12, 49.6, 0.02, LIGHT);
      o.box(-9, 1.2, -15, 4, 4, 1.2, { color: WALL });
      o.cylinder(9, 2.5, -20, 1.2, 2.5, { color: WALL });

      // 2. Két rés: 3 m és 4 m
      o.box(0, 0, -49, 7, 12, 2);
      o.box(0, 0, -67, 7, 16, 2);

      // 3. Ugrós lépcső, majd lejtő
      o.box(0, 1.2, -78, 7, 6, 3.2, { color: LIGHT });
      o.box(0, 2.4, -84, 7, 6, 4.4);
      o.box(0, 3.4, -91, 7, 8, 5.4, { color: LIGHT });
      o.ramp(0, -101, 7, 12, 3.4, 0);

      // 4. Szlalom falak között
      o.box(0, 0, -127, 12, 40, 2);
      for (const [x, z] of [[-2.5, -116], [2.5, -126], [-2.5, -136]]) o.box(x, 3, z, 7, 0.8, 3, { color: WALL });
      for (const x of [-5.8, 5.8]) o.box(x, 1.2, -127, 0.4, 40, 1.2, { color: WALL });

      // 5. Sarok jobbra; a túloldali fal megfogja a játékost
      o.box(0, 0, -157, 14, 20, 2, { color: LIGHT });
      o.box(0, 2, -166.8, 14, 0.4, 2, { color: WALL });
      o.box(-6.8, 2, -157, 0.4, 20, 2, { color: WALL });

      // 6. Mozgó platform két 3 m-es rés között
      o.mover(14, 0, -157, 8, 7, 1, (t) => ({ z: Math.sin(t * 1.1) * 2.5 }));

      // 7. Csúszós szakasz
      o.box(28, 0, -157, 14, 12, 2, { color: ICE, slippery: true });

      // 8. Forgó rúd: átugorható
      o.box(43, 0, -157, 16, 14, 2);
      o.cylinder(43, 1.4, -157, 0.5, 1.4, { color: WALL });
      o.spinner(43, 0.9, -157, 12, 0.4, 0.5, 0.9);

      // 9. Repülős szakasz: 18 m-es rés, ugrással nem vihető át
      o.box(57, 0, -157, 12, 10, 2, { color: LIGHT });
      o.box(95, 0, -157, 28, 14, 2);

      // 10. Trambulin fel a magas peremre
      o.box(105.5, 0.2, -157, 5, 6, 0.2, { color: SPRING, bounce: 17 });
      o.box(115, 3, -157, 12, 14, 5, { color: LIGHT });

      // 11. Dombos terep a célig (getHeightAt)
      const w = HILL.x1 - HILL.x0, d = HILL.z1 - HILL.z0;
      const geo = new THREE.PlaneGeometry(w, d, 28, 20).rotateX(-Math.PI / 2);
      geo.translate((HILL.x0 + HILL.x1) / 2, 0, (HILL.z0 + HILL.z1) / 2);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setY(i, hill(pos.getX(i), pos.getZ(i)));
      geo.computeVertexNormals();
      root.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: GREY, flatShading: true })));

      return {
        start: { x: 0, y: 0, z: 5, yaw: 0, width: 8 },
        checkpoints: [
          { x: 0, y: 0, z: -64, yaw: 0, width: 6.6 },
          { x: 0, y: 0, z: -144, yaw: 0, width: 11 },
          { x: 53, y: 0, z: -157, yaw: RIGHT, width: 9.6 },
        ],
        goal: { x: 143, y: hill(143, -157), z: -157, yaw: RIGHT, width: 12 },
        pickups: [
          { x: 6, y: 1, z: -8 }, { x: -9, y: 2.2, z: -15 }, { x: 0, y: 1, z: -30 },
          { x: 0, y: 2, z: -57 }, { x: 0, y: 4.4, z: -91 },
          { x: 3, y: 1, z: -116 }, { x: -3, y: 1, z: -126 },
          { x: 14, y: 1.2, z: -157 }, { x: 30, y: 1, z: -161 },
          { x: 58, y: 1, z: -157 }, // útba esik a repülés előtt
          { x: 72, y: 4.6, z: -157 }, { x: 115, y: 4, z: -157 },
        ],
        killY: -6,
        colors: { sky: 0xc9d3dc, fogNear: 45, fogFar: 150, light: 0xffffff, shade: 0x7a808a },
      };
    },

    update() {},   // ennek a pályának nincs saját mozgó látványa
    dispose() {},  // a root alatti elemeket a world.js szabadítja fel

    getHeightAt(x, z) {
      return x >= HILL.x0 && x <= HILL.x1 && z >= HILL.z0 && z <= HILL.z1 ? hill(x, z) : -Infinity;
    },
  };
}

function hill(x, z) {
  const t = Math.min(1, (x - HILL.x0) / 5); // simán indul a szomszédos platformtól
  return HILL.base + t * (Math.sin((x - HILL.x0) * 0.35) * 0.9 + Math.sin(z * 0.4) * 0.35);
}
