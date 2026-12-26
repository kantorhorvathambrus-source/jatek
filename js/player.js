import * as THREE from 'three';
import { CONFIG } from './config.js';
import { disposeTree } from './world.js';
import { createFigure } from './figure.js';

const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

export class Player {
  constructor(scene, physics, { shadows = false } = {}) {
    this.scene = scene;
    this.physics = physics;
    this.body = {
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grounded: false, ground: null,
      radius: CONFIG.player.radius, height: CONFIG.player.height,
    };
    this.prev = { x: 0, y: 0, z: 0, yaw: 0 };
    this.energy = CONFIG.energy.start;
    this.#build(shadows);
    this.spawn({ x: 0, y: 0, z: 0, yaw: 0 });
  }

  spawn({ x, y, z, yaw }) {
    Object.assign(this.body, { x, y, z, vx: 0, vy: 0, vz: 0, grounded: true, ground: null, blocked: false });
    this.yaw = this.targetYaw = yaw;
    this.flying = this.gliding = false;
    this.coyote = this.buffer = 0;
    this.groundY = y;
    this.squash = 0;
    this.noEnergy = false;
    this.#savePrev();
  }

  // Irány: yaw = 0 esetén -Z felé fut, a pozitív yaw balra fordít.
  step(dt, actions) {
    this.#savePrev();
    const b = this.body, P = CONFIG.player, F = CONFIG.flight, W = CONFIG.physics;

    for (const a of actions) {
      if (a.type === 'turn') this.targetYaw -= THREE.MathUtils.degToRad(a.value * CONFIG.input.turnStepDeg);
      else if (a.type === 'jump') this.buffer = P.jumpBuffer;
      else if (a.type === 'flyStart') this.#startFlight();
      else if (a.type === 'flyEnd') this.#endFlight();
    }
    this.yaw += (this.targetYaw - this.yaw) * ease(P.turnRate, dt);

    // Ugrás coyote time-mal és jump bufferrel
    if (b.grounded) this.coyote = P.coyoteTime;
    if (this.buffer > 0 && this.coyote > 0 && !this.flying) {
      b.vy = P.jumpSpeed;
      b.grounded = false;
      this.buffer = this.coyote = 0;
      this.gliding = false;
    }
    this.buffer -= dt;
    this.coyote -= dt;

    // Vízszintes sebesség: fokozatosan áll rá az új irányra
    const speed = this.flying || this.gliding ? P.flySpeed : P.runSpeed;
    const grip = !b.grounded ? P.airGrip : b.ground?.slippery ? P.slipperyGrip : P.groundGrip;
    const k = ease(grip, dt);
    b.vx += (-Math.sin(this.yaw) * speed - b.vx) * k;
    b.vz += (-Math.cos(this.yaw) * speed - b.vz) * k;

    // Függőleges sebesség
    if (this.flying) {
      this.energy = Math.max(0, this.energy - dt / F.maxSeconds);
      const below = this.physics.supportAt(b.x, b.z, b.y + W.stepHeight).y;
      const target = Math.max(this.groundY, below) + F.height;
      const want = THREE.MathUtils.clamp((target - b.y) * 3, -F.glideFallSpeed, F.climbSpeed);
      b.vy += (want - b.vy) * ease(F.response, dt);
      if (this.energy === 0) this.#endFlight();
    } else {
      if (this.gliding && b.y < this.groundY - F.glideMaxDrop
        && this.physics.supportAt(b.x, b.z, b.y).y === -Infinity) this.gliding = false;
      if (this.gliding) b.vy += (-F.glideFallSpeed - b.vy) * ease(F.response, dt);
      else {
        b.vy -= W.gravity * (b.vy < 0 ? W.fallGravityScale : 1) * dt;
        b.vy = Math.max(b.vy, -W.maxFallSpeed);
      }
    }

    this.physics.moveBody(b, dt);

    if (b.grounded) {
      this.groundY = b.y;
      this.gliding = false;
      if (b.landed) this.squash = Math.min(1, b.landSpeed / 14);
      if (b.ground?.bounce) { // trambulin
        b.vy = b.ground.bounce;
        b.grounded = false;
        this.coyote = 0;
        this.flying = false;
      }
    }
  }

  #startFlight() {
    this.buffer = 0;
    if (this.energy <= 0) { this.noEnergy = true; return; }
    this.flying = true;
    this.gliding = false;
    this.coyote = 0;
    this.body.grounded = false;
  }

  #endFlight() {
    if (!this.flying) return;
    this.flying = false;
    this.gliding = true;
  }

  #savePrev() {
    const b = this.body;
    this.prev.x = b.x; this.prev.y = b.y; this.prev.z = b.z; this.prev.yaw = this.yaw;
  }

  // Két fizikai lépés közti átmenet, hogy bármilyen fps mellett sima legyen a mozgás.
  render(alpha, dt) {
    const b = this.body, p = this.prev, view = this.view;
    view.x = p.x + (b.x - p.x) * alpha;
    view.y = p.y + (b.y - p.y) * alpha;
    view.z = p.z + (b.z - p.z) * alpha;
    view.yaw = p.yaw + (this.yaw - p.yaw) * alpha;

    this.root.position.set(view.x, view.y, view.z);
    this.root.rotation.y = view.yaw;
    this.squash = Math.max(0, this.squash - dt * 5);
    this.figure.animate(dt, {
      grounded: b.grounded, blocked: b.blocked, flying: this.flying, gliding: this.gliding,
      vy: b.vy, squash: this.squash,
      lean: THREE.MathUtils.clamp((this.targetYaw - this.yaw) * 0.5, -0.45, 0.45),
    });

    // Árnyékfolt: segít megítélni, hová érkezik az ugrás.
    const ground = this.physics.supportAt(view.x, view.z, view.y + 0.4).y;
    this.shadow.visible = ground > -Infinity;
    if (this.shadow.visible) {
      this.shadow.position.set(view.x, ground + 0.03, view.z);
      this.shadow.scale.setScalar(THREE.MathUtils.clamp(1 - (view.y - ground) * 0.08, 0.5, 1));
    }
  }

  #build(shadows) {
    this.view = { x: 0, y: 0, z: 0, yaw: 0 };
    this.root = new THREE.Group();
    this.figure = createFigure(shadows);
    this.root.add(this.figure.object);

    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.5, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }),
    );
    this.scene.add(this.root, this.shadow);
  }

  dispose() {
    disposeTree(this.root);
    disposeTree(this.shadow);
    this.scene.remove(this.root, this.shadow);
  }
}
