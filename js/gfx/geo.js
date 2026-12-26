import * as THREE from 'three';

const v = new THREE.Vector3(), n = new THREE.Vector3(), col = new THREE.Color();
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();

// Sok kis alakzatot olvaszt egyetlen geometriába, hogy egy draw call legyen belőlük.
// A háromszögek külön csúcsokat kapnak, így lapjuk szerint is színezhetők.
export class GeoBuilder {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.wind = []; }

  // o.matrix     elhelyezés
  // o.color      szín, vagy függvény: (pont, normál, szín) => a szín beállítása
  // o.uv         függvény: (pont, normál, eredeti uv) => [u, v]
  // o.wind       szélérzékenység: szám vagy függvény: (pont, normál) => szám (sziklán: homok aránya)
  // o.flat       lapos árnyalás: a normál a háromszögé
  // o.normal     függvény: (pont, normál) => a normál módosítása
  add(geometry, o = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = g.attributes.position, gn = g.attributes.normal, gu = g.attributes.uv;
    const nm = o.matrix ? new THREE.Matrix3().getNormalMatrix(o.matrix) : null;
    for (let i = 0; i < p.count; i++) {
      if (i % 3 === 0) {
        a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
        if (o.matrix) { a.applyMatrix4(o.matrix); b.applyMatrix4(o.matrix); c.applyMatrix4(o.matrix); }
      }
      v.copy(i % 3 === 0 ? a : i % 3 === 1 ? b : c);
      if (o.flat || !gn) n.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
      else { n.fromBufferAttribute(gn, i); if (nm) n.applyMatrix3(nm).normalize(); }
      o.normal?.(v, n);
      this.pos.push(v.x, v.y, v.z);
      this.nor.push(n.x, n.y, n.z);
      const uv = [gu ? gu.getX(i) : 0, gu ? gu.getY(i) : 0];
      this.uv.push(...(o.uv ? o.uv(v, n, uv) : uv));
      if (typeof o.color === 'function') o.color(v, n, col.setHex(0xffffff));
      else col.set(o.color ?? 0xffffff);
      this.col.push(col.r, col.g, col.b);
      this.wind.push(typeof o.wind === 'function' ? o.wind(v, n) : o.wind ?? 0);
    }
    if (g !== geometry) g.dispose();
    geometry.dispose();
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aWind', new THREE.Float32BufferAttribute(this.wind, 1));
    return g;
  }
}

// Cső a megadott pontokon át. points: [[x, y, z, sugár], ...] – törzs, gyökér, inda.
export function tube(points, sides = 6) {
  const pos = [], uv = [], index = [];
  const dir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  let along = 0;
  points.forEach(([x, y, z, r], i) => {
    const p0 = points[Math.max(0, i - 1)], p1 = points[Math.min(points.length - 1, i + 1)];
    dir.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
    up.set(0, 1, 0);
    if (Math.abs(dir.y) > 0.9) up.set(1, 0, 0);
    right.crossVectors(dir, up).normalize();
    up.crossVectors(right, dir).normalize();
    if (i) along += Math.hypot(x - points[i - 1][0], y - points[i - 1][1], z - points[i - 1][2]);
    for (let s = 0; s <= sides; s++) {
      const t = s / sides * Math.PI * 2, cs = Math.cos(t) * r, sn = Math.sin(t) * r;
      pos.push(x + right.x * cs + up.x * sn, y + right.y * cs + up.y * sn, z + right.z * cs + up.z * sn);
      uv.push(s / sides, along * 0.3);
    }
    if (i) for (let s = 0; s < sides; s++) {
      const k = i * (sides + 1) + s, j = k - sides - 1;
      index.push(j, j + 1, k, j + 1, k + 1, k);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Szalag: minden sor pontok listája { x, y, z, u, v, a } mezőkkel, a = átlátszóság.
export function ribbon(rows, color = 0xffffff) {
  const pos = [], uv = [], cols = [], index = [];
  const width = rows[0].length;
  col.set(color);
  rows.forEach((row, i) => row.forEach((p, j) => {
    pos.push(p.x, p.y, p.z); uv.push(p.u, p.v);
    cols.push(col.r, col.g, col.b, p.a);
    if (i && j) {
      const k = i * width + j;
      index.push(k - width - 1, k - width, k - 1, k - width, k, k - 1);
    }
  }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Több azonos felépítésű alakzat egyetlen geometriában (egy draw call).
export function mergeGeometries(list) {
  const g = new THREE.BufferGeometry(), index = [];
  let base = 0;
  for (const r of list) {
    for (const i of r.index.array) index.push(i + base);
    base += r.attributes.position.count;
  }
  for (const [name, { itemSize }] of Object.entries(list[0].attributes)) {
    g.setAttribute(name, new THREE.Float32BufferAttribute(list.flatMap((r) => Array.from(r.attributes[name].array)), itemSize));
  }
  g.setIndex(index);
  for (const r of list) r.dispose();
  return g;
}

export const matrix = (x, y, z, { yaw = 0, pitch = 0, roll = 0, s = 1, sx = s, sy = s, sz = s } = {}) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')),
    new THREE.Vector3(sx, sy, sz));
