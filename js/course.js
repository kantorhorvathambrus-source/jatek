// Útvonalépítő: egy képzeletbeli "toll" halad végig a pályán, és minden lépése egy
// járható darabot tesz le. A pálya leírása így olvasható sorokból áll, a koordináták
// és a robot útvonala maguktól adódnak.
// Irány: yaw = 0 a -Z felé néz, a pozitív balra fordít. Fok helyett radiánban tárolva.
export class Course {
  constructor({ x = 0, y = 0, z = 0, yaw = 0 } = {}) {
    Object.assign(this, { x, y, z, yaw });
    this.pieces = [];
    this.route = [[x, z]];
    this.marks = {};
    this.length = 0;
  }

  forward(d) {
    this.x -= Math.sin(this.yaw) * d;
    this.z -= Math.cos(this.yaw) * d;
    this.length += Math.abs(d);
    return this;
  }

  point() { this.route.push([this.x, this.z]); return this; }

  // Egyenes darab: len hosszú, w széles, up méterrel emelkedik (rámpa).
  run(kind, len, w, o = {}) {
    const { x, y, z, yaw } = this;
    this.forward(len);
    this.y += o.up ?? 0;
    const piece = { kind, len, w, yaw, y0: y, y1: this.y, ax: x, az: z, bx: this.x, bz: this.z, x: (x + this.x) / 2, z: (z + this.z) / 2, ...o };
    this.pieces.push(piece);
    this.point();
    return piece;
  }

  // Kerek vagy szögletes tér, a közepén lehet fordulni. size: átmérő vagy oldal.
  pad(kind, size, turn = 0, o = {}) {
    const at = { x: this.x, z: this.z, yaw: this.yaw };
    this.forward(size / 2);
    const piece = { kind, size, len: size, w: size, yaw: at.yaw, y0: this.y, y1: this.y, x: this.x, z: this.z, turn: turn * Math.PI / 180, ...o };
    this.pieces.push(piece);
    if (turn) this.point();
    this.turn(turn).forward(size / 2);
    this.point();
    return piece;
  }

  turn(deg) { this.yaw += deg * Math.PI / 180; return this; }
  // Rés: átugrandó vagy átrepülendő; up: ennyivel van magasabban a túlpart.
  gap(len, up = 0) { this.forward(len); this.y += up; this.point(); return this; }
  up(h) { this.y += h; return this; }

  // Megjegyzi a toll helyét: kapukhoz, tárgyakhoz, kameraállásokhoz.
  mark(name, back = 0, side = 0) {
    const { x, y, z, yaw } = this, cs = Math.cos(yaw), sn = Math.sin(yaw);
    this.marks[name] = { x: x + sn * back + cs * side, y, z: z + cs * back - sn * side, yaw };
    return this.marks[name];
  }
}

// Egy darab helyi koordinátája (side: jobbra, along: előre a közepétől) a világban.
export function onPiece(p, along = 0, side = 0, up = 0) {
  const cs = Math.cos(p.yaw), sn = Math.sin(p.yaw), t = 0.5 + along / p.len;
  return { x: p.x - sn * along + cs * side, y: p.y0 + (p.y1 - p.y0) * t + up, z: p.z - cs * along - sn * side };
}

export const gateAt = (m, width) => ({ x: m.x, y: m.y, z: m.z, yaw: m.yaw, width });

// Távolság egy töröttvonaltól; a legközelebbi pont aránya és szakasza is kell a terephez.
export function nearest(points, x, z) {
  let best = Infinity, at = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i], ux = bx - ax, uz = bz - az, l = ux * ux + uz * uz;
    const t = l ? Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l)) : 0;
    const d = (x - ax - ux * t) ** 2 + (z - az - uz * t) ** 2;
    if (d < best) { best = d; at = i - 1 + t; }
  }
  return { d: Math.sqrt(best), at };
}
