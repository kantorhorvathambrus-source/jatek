import * as THREE from 'three';
import { CONFIG } from './config.js';
import { disposeTree } from './world.js';

const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

export class Player {
  constructor(scene, physics) {
    this.scene = scene;
    this.physics = physics;
    this.body = {
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grounded: false, ground: null,
      radius: CONFIG.player.radius, height: CONFIG.player.height,
    };
    this.prev = { x: 0, y: 0, z: 0, yaw: 0 };
    this.energy = CONFIG.energy.start;
    this.#build();
    this.spawn({ x: 0, y: 0, z: 0, yaw: 0 });
  }

  spawn({ x, y, z, yaw }) {
    Object.assign(this.body, { x, y, z, vx: 0, vy: 0, vz: 0, grounded: true, ground: null, blocked: false });
    this.yaw = this.targetYaw = yaw;
    this.flying = this.gliding = false;
    this.coyote = this.buffer = 0;
    this.groundY = y;
    this.stride = 0;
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

    const air = this.flying || this.gliding;
    const lean = THREE.MathUtils.clamp((this.targetYaw - this.yaw) * 0.5, -0.45, 0.45);
    const k = ease(12, dt);
    this.figure.rotation.z += (lean - this.figure.rotation.z) * k;
    this.figure.rotation.x += ((air ? -0.75 : -0.12) - this.figure.rotation.x) * k;
    this.squash = Math.max(0, this.squash - dt * 5);
    const s = this.squash * 0.3;
    this.figure.scale.set(1 + s * 0.5, 1 - s, 1 + s * 0.5);

    if (b.grounded && !b.blocked) this.stride += dt * 15;
    const swing = b.grounded && !b.blocked ? Math.sin(this.stride) : 0;
    this.feet[0].position.z += (swing * 0.32 - this.feet[0].position.z) * ease(25, dt);
    this.feet[1].position.z += (-swing * 0.32 - this.feet[1].position.z) * ease(25, dt);
    this.feet[0].position.y = 0.12 + Math.max(0, Math.cos(this.stride)) * (swing ? 0.18 : 0);
    this.feet[1].position.y = 0.12 + Math.max(0, -Math.cos(this.stride)) * (swing ? 0.18 : 0);

    const open = this.flying ? 1.25 + Math.sin(performance.now() * 0.02) * 0.2 : this.gliding ? 1.3 : 0.15;
    this.fins[0].rotation.z += (open - this.fins[0].rotation.z) * k;
    this.fins[1].rotation.z = -this.fins[0].rotation.z;

    // Árnyékfolt: segít megítélni, hová érkezik az ugrás.
    const ground = this.physics.supportAt(view.x, view.z, view.y + 0.4).y;
    this.shadow.visible = ground > -Infinity;
    if (this.shadow.visible) {
      this.shadow.position.set(view.x, ground + 0.03, view.z);
      this.shadow.scale.setScalar(THREE.MathUtils.clamp(1 - (view.y - ground) * 0.08, 0.5, 1));
    }
  }

  // Egyszerű, saját figura: magformájú test, két talp és hátul két nyíló levélszárny.
  #build() {
    this.view = { x: 0, y: 0, z: 0, yaw: 0 };
    this.root = new THREE.Group();
    this.figure = new THREE.Group();
    this.root.add(this.figure);
    const mat = (color) => new THREE.MeshLambertMaterial({ color, flatShading: true });
    const body = mat(0xf2a33a), dark = mat(0x3b3f4a), leaf = mat(0x3fae8f);

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), body);
    torso.scale.set(0.95, 1.35, 0.9);
    torso.position.y = 0.82;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.2), dark);
    visor.position.set(0, 1.02, -0.3);
    this.figure.add(torso, visor);

    const footGeo = new THREE.BoxGeometry(0.2, 0.2, 0.34);
    this.feet = [-0.18, 0.18].map((x) => {
      const foot = new THREE.Mesh(footGeo, dark);
      foot.position.set(x, 0.12, 0);
      this.figure.add(foot);
      return foot;
    });

    const finGeo = new THREE.ConeGeometry(0.2, 0.85, 4);
    finGeo.scale(1, 1, 0.25);
    finGeo.translate(0, 0.42, 0);
    this.fins = [-1, 1].map((side) => {
      const fin = new THREE.Mesh(finGeo, leaf);
      fin.position.set(side * 0.12, 0.85, 0.38);
      this.figure.add(fin);
      return fin;
    });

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
