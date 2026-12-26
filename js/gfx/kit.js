import * as THREE from 'three';
import { matrix } from './geo.js';

// Tárgyépítő: sok kis alakzatból egyetlen geometria (egy draw call), amelyet a surfaces.js
// anyaga színez. Minden háromszög saját mintaréteget (layer) és színt kap, a minta
// koordinátáit pedig a mérete szerint számolja, így semmi sem nyúlik meg.
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), E = new THREE.Vector3();
const P = [A, B, C], tint = new THREE.Color(), normalMatrix = new THREE.Matrix3();
const AXES = ['x', 'y', 'z'];

export class Kit {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.layer = []; }
  get empty() { return !this.pos.length; }

  // o.at     elhelyezés (Matrix4)
  // o.layer  mintaréteg sorszáma, o.tile: a csempe mérete méterben, o.grain: melyik helyi tengely a szálirány
  // o.color  szín, vagy függvény: (pont, normál, szín) => a szín beállítása
  // o.ao     [alul, felül]: fény-árnyék szorzó a tárgy magassága mentén
  // o.uv     igaz: az alakzat saját uv-je kell, [u ismétlés, v ismétlés] szorzóval
  // o.flat   lapos árnyalás
  add(geometry, o = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv;
    const tile = o.tile ?? 2, grain = o.grain ?? 'y', layer = o.layer ?? 0;
    const shift = o.shift ?? (this.pos.length * 0.0137) % 1; // két egyforma tárgy mintája se legyen azonos
    if (o.at) normalMatrix.getNormalMatrix(o.at);
    let low = 0, high = 1;
    if (o.ao) { g.computeBoundingBox(); low = g.boundingBox.min.y; high = g.boundingBox.max.y - low || 1; }
    for (let i = 0; i < p.count; i += 3) {
      for (let k = 0; k < 3; k++) P[k].fromBufferAttribute(p, i + k);
      N.copy(B).sub(A).cross(E.copy(C).sub(A));
      const flat = N.clone().normalize();
      const ax = Math.abs(flat.x), ay = Math.abs(flat.y), az = Math.abs(flat.z);
      const axis = ax > ay && ax > az ? 'x' : ay > az ? 'y' : 'z';
      const [q, r] = AXES.filter((a) => a !== axis), v = q === grain ? q : r === grain ? r : q === 'y' ? q : r, u = v === q ? r : q;
      for (let k = 0; k < 3; k++) {
        const w = P[k];
        if (o.uv) this.uv.push(t.getX(i + k) * o.uv[0] + shift, t.getY(i + k) * o.uv[1] + shift);
        else this.uv.push(w[u] / tile + shift, w[v] / tile + shift * 3);
        const shade = o.ao ? o.ao[0] + (o.ao[1] - o.ao[0]) * (w.y - low) / high : 1;
        if (o.flat || !n) N.copy(flat); else N.fromBufferAttribute(n, i + k);
        E.copy(w);
        if (o.at) { E.applyMatrix4(o.at); N.applyMatrix3(normalMatrix).normalize(); }
        if (typeof o.color === 'function') o.color(E, N, tint.setHex(0xffffff)); else tint.set(o.color ?? 0xffffff);
        this.pos.push(E.x, E.y, E.z); this.nor.push(N.x, N.y, N.z);
        this.col.push(tint.r * shade, tint.g * shade, tint.b * shade);
        this.layer.push(layer);
      }
    }
    if (g !== geometry) g.dispose();
    geometry.dispose();
    return this;
  }

  // Doboz letört élekkel (bevel: 0 esetén éles, negyedannyi háromszögből). x, y, z: az aljának közepe; o: az add() beállításai, és yaw, pitch, roll, bevel.
  box(x, y, z, w, h, d, o = {}) {
    const g = (o.bevel === 0 ? new THREE.BoxGeometry(w, h, d) : bevelBox(w, h, d, o.bevel ?? Math.min(0.06, w * 0.2, h * 0.2, d * 0.2))).translate(0, h / 2, 0);
    return this.add(g, { grain: longest(w, h, d), ...o, at: place(x, y, z, o) });
  }

  // Henger vagy csonka kúp az alja közepétől.
  cyl(x, y, z, r0, r1, h, o = {}) {
    const g = new THREE.CylinderGeometry(r1, r0, h, o.sides ?? 10, 1, !!o.open).translate(0, h / 2, 0);
    return this.add(g, { grain: 'y', ...o, at: place(x, y, z, o) });
  }

  // Két pont közti gerenda vagy rúd.
  beam(a, b, r, o = {}) {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), dir = to.clone().sub(from), len = dir.length();
    const g = o.square ? bevelBox(r * 2, len, r * 2, r * 0.2).translate(0, len / 2, 0) : new THREE.CylinderGeometry(o.r1 ?? r, r, len, o.sides ?? 6, 1).translate(0, len / 2, 0);
    const m = new THREE.Matrix4().compose(from, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()), new THREE.Vector3(1, 1, 1));
    if (o.at) m.premultiply(o.at);
    return this.add(g, { grain: 'y', ...o, at: m });
  }

  ball(x, y, z, r, o = {}) {
    return this.add(new THREE.IcosahedronGeometry(r, o.detail ?? 2), { tile: 1.5, ...o, at: place(x, y, z, o) });
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aLayer', new THREE.Float32BufferAttribute(this.layer, 1));
    return g;
  }
}

const longest = (w, h, d) => (h >= w && h >= d ? 'y' : w >= d ? 'x' : 'z');
function place(x, y, z, o) {
  const m = matrix(x, y, z, o);
  return o.at ? m.premultiply(o.at) : m;
}

// Doboz letört élekkel, az origó körül. A lapok normálja sík, az éleké átmenet: ettől
// kapnak a sarkok fénylő szegélyt, mint a valódi fa- és műanyag tárgyak.
export function bevelBox(w, h, d, r) {
  const s = [w / 2, h / 2, d / 2], pos = [], nor = [];
  const vert = (axis, sign, a, b) => { // az axis irányú lap egyik csúcsa
    const p = [0, 0, 0], n = [0, 0, 0], u = (axis + 1) % 3, v = (axis + 2) % 3;
    p[axis] = sign * s[axis]; p[u] = a * (s[u] - r); p[v] = b * (s[v] - r); n[axis] = sign;
    return [p, n];
  };
  const tri = (...list) => { // a kifelé néző körüljárást magától állítja be
    const [a, b, c] = list.map((q) => q[0]);
    const cross = [0, 1, 2].map((i) => { const j = (i + 1) % 3, k = (i + 2) % 3; return (b[j] - a[j]) * (c[k] - a[k]) - (b[k] - a[k]) * (c[j] - a[j]); });
    if (cross[0] * (a[0] + b[0] + c[0]) + cross[1] * (a[1] + b[1] + c[1]) + cross[2] * (a[2] + b[2] + c[2]) < 0) list.reverse();
    for (const [p, n] of list) { pos.push(...p); nor.push(...n); }
  };
  for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
    const q = [vert(axis, sign, -1, -1), vert(axis, sign, 1, -1), vert(axis, sign, 1, 1), vert(axis, sign, -1, 1)];
    tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]);
  }
  for (let axis = 0; axis < 3; axis++) { // az axis és a következő tengely lapjai közti élek
    const next = (axis + 1) % 3;
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const e = [-1, 1].map((t) => [vert(axis, a, b, t), vert(next, b, t, a)]);
      tri(e[0][0], e[0][1], e[1][0]); tri(e[0][1], e[1][1], e[1][0]);
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(vert(0, x, y, z), vert(1, y, z, x), vert(2, z, x, y));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

// Kihúzott alakzat: outline [[x, y], ...] óramutatóval ellentétesen, vastagsága a z tengely mentén, középen.
export function extrude(outline, depth, bevel = 0) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 6 })
    .translate(0, 0, -depth / 2 + bevel);
}
