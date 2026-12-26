import { CONFIG } from './config.js';

// Saját, egyszerű ütközéskezelés. Három test van, mind elforgatható az Y tengely körül:
//   box  - doboz (hx, hz: fél méretek)
//   ramp - rámpa: a közeli végén topNear, a távoli (-Z) végén top magas
//   cyl  - henger (radius)
// Mindegyiknek van alja (bottom) és teteje (top).
export class Physics {
  constructor() {
    this.colliders = [];
    this.heightAt = () => -Infinity; // a világ getHeightAt függvénye kerül ide
  }

  add(c) {
    c.yaw ??= 0;
    if (c.type === 'cyl') { c.hx = c.radius; c.hz = c.radius; }
    c.reach = c.type === 'cyl' ? c.radius : Math.hypot(c.hx, c.hz);
    c.prev = { x: c.x, z: c.z, top: c.top, yaw: c.yaw };
    this.#trig(c);
    this.colliders.push(c);
    return c;
  }

  // Mozgó elem új helye. A magassága a tetejével (top) adható meg.
  moveTo(c, x, top, z, yaw = c.yaw) {
    c.prev.x = c.x; c.prev.z = c.z; c.prev.top = c.top; c.prev.yaw = c.yaw;
    c.bottom += top - c.top;
    c.x = x; c.z = z; c.top = top; c.yaw = yaw;
    this.#trig(c);
  }

  clear() { this.colliders.length = 0; this.heightAt = () => -Infinity; }

  #trig(c) { c.cos = Math.cos(c.yaw); c.sin = Math.sin(c.yaw); }

  // A legmagasabb felület a pont alatt, ami nincs maxY fölött.
  supportAt(x, z, maxY, radius = 0) {
    const h = this.heightAt(x, z);
    let y = h <= maxY ? h : -Infinity;
    let collider = null;
    for (const c of this.colliders) {
      const p = closest(c, x, z);
      if (!p || p.dist > radius) continue;
      const top = topAt(c, p.lz);
      if (top <= maxY && top > y) { y = top; collider = c; }
    }
    return { y, collider };
  }

  // Igaz, ha a pont egy test vagy a terep belsejében van (a kamera használja).
  isInside(x, y, z, margin) {
    if (y < this.heightAt(x, z) + margin) return true;
    for (const c of this.colliders) {
      if (c.noCamera) continue; // vékony elem: a kamera átmehet rajta
      if (y < c.bottom - margin || y > Math.max(c.top, c.topNear ?? c.top) + margin) continue;
      const p = closest(c, x, z);
      if (p && p.dist <= margin && y < topAt(c, p.lz) + margin) return true;
    }
    return false;
  }

  // Egy test mozgatása egy fizikai lépéssel. A body mezői:
  // x, y (talp), z, vx, vy, vz, radius, height, grounded, ground, landed
  moveBody(body, dt) {
    const P = CONFIG.physics;
    const wasGrounded = body.grounded;
    body.landed = false;
    body.blocked = false;

    // Mozgó talaj magával viszi a karaktert.
    const g = body.ground;
    if (wasGrounded && g?.moving) {
      const dx = body.x - g.prev.x, dz = body.z - g.prev.z;
      const a = g.yaw - g.prev.yaw, cos = Math.cos(a), sin = Math.sin(a);
      body.x = g.x + dx * cos + dz * sin;
      body.z = g.z - dx * sin + dz * cos;
      body.y += g.top - g.prev.top;
    }

    this.#moveOnTerrain(body, dt);
    for (let i = 0; i < 3; i++) if (!this.#pushOut(body)) break;

    // Függőleges mozgás
    const fromY = body.y;
    let y = fromY + body.vy * dt;
    if (body.vy > 0) {
      for (const c of this.colliders) {
        if (fromY + body.height > c.bottom || y + body.height <= c.bottom) continue;
        const p = closest(c, body.x, body.z);
        if (p && p.dist < body.radius * 0.8) { y = c.bottom - body.height; body.vy = 0; }
      }
    }

    body.grounded = false;
    body.ground = null;
    if (body.vy <= 0) {
      const s = this.supportAt(body.x, body.z, fromY + P.stepHeight, body.radius * 0.5);
      if (y <= s.y || (wasGrounded && y - s.y <= P.snapDown)) {
        body.landed = !wasGrounded;
        body.landSpeed = -body.vy;
        y = s.y;
        body.vy = 0;
        body.grounded = true;
        body.ground = s.collider;
      }
    }
    body.y = y;
  }

  // A terep függőleges falai (például hegyoldal) megállítanak, de el lehet csúszni mellettük.
  #moveOnTerrain(body, dt) {
    const dx = body.vx * dt, dz = body.vz * dt;
    const limit = body.y + CONFIG.physics.stepHeight;
    const free = (mx, mz) => {
      const len = Math.hypot(mx, mz);
      if (len < 1e-6) return true;
      const r = body.radius / len;
      return this.heightAt(body.x + mx + mx * r, body.z + mz + mz * r) <= limit;
    };
    if (free(dx, dz)) { body.x += dx; body.z += dz; return; }
    body.blocked = true;
    if (free(dx, 0)) { body.x += dx; body.vz = 0; }
    else if (free(0, dz)) { body.z += dz; body.vx = 0; }
    else { body.vx = 0; body.vz = 0; }
  }

  #pushOut(body) {
    let hit = false;
    for (const c of this.colliders) {
      if (body.y + body.height <= c.bottom) continue;
      const p = closest(c, body.x, body.z);
      if (!p || p.dist >= body.radius) continue;
      if (body.y >= topAt(c, p.lz) - CONFIG.physics.stepHeight) continue;
      const push = body.radius - p.dist;
      body.x += p.nx * push;
      body.z += p.nz * push;
      const into = body.vx * p.nx + body.vz * p.nz;
      if (into < 0) {
        if (into < -0.7 * Math.hypot(body.vx, body.vz)) body.blocked = true;
        body.vx -= p.nx * into;
        body.vz -= p.nz * into;
      }
      hit = true;
    }
    return hit;
  }
}

function topAt(c, lz) {
  if (c.type !== 'ramp') return c.top;
  return c.topNear + (c.top - c.topNear) * (c.hz - lz) / (2 * c.hz);
}

// Távolság a test alaprajzától: belül negatív. Kifelé mutató irány: nx, nz.
const result = { dist: 0, nx: 0, nz: 0, lz: 0 };
function closest(c, x, z) {
  const dx = x - c.x, dz = z - c.z;
  const far = c.reach + 1.5;
  if (dx * dx + dz * dz > far * far) return null;

  if (c.type === 'cyl') {
    const d = Math.hypot(dx, dz) || 1e-6;
    result.dist = d - c.radius;
    result.nx = dx / d; result.nz = dz / d; result.lz = 0;
    return result;
  }
  const lx = dx * c.cos - dz * c.sin;
  const lz = dx * c.sin + dz * c.cos;
  const qx = Math.max(-c.hx, Math.min(c.hx, lx));
  const qz = Math.max(-c.hz, Math.min(c.hz, lz));
  let nx = lx - qx, nz = lz - qz, dist = Math.hypot(nx, nz);
  if (dist > 1e-6) { nx /= dist; nz /= dist; }
  else { // a középpont belül van: a legközelebbi oldal felé
    const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz);
    if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; dist = -px; }
    else { nx = 0; nz = Math.sign(lz) || 1; dist = -pz; }
  }
  result.dist = dist;
  result.nx = nx * c.cos + nz * c.sin;
  result.nz = -nx * c.sin + nz * c.cos;
  result.lz = qz;
  return result;
}
