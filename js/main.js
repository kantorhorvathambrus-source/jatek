import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Input } from './input.js';
import { Physics } from './physics.js';
import { Player } from './player.js';
import { FollowCamera } from './camera.js';
import { World } from './world.js';
import { UI } from './ui.js';
import { saveBest } from './storage.js';

const debug = new URLSearchParams(location.search).get('debug') === '1';
const canvas = document.getElementById('game');

// Állapotok: menu, loading, playing, respawning, paused, finished
let state = 'menu';
let resumeTo = 'playing';
let world = null;
let entry = null;
let player = null;
let raceTime = 0;
let respawnLeft = 0;
let accumulator = 0;
let lastFrame = 0;

const ui = new UI({
  onStart: start,
  onPause: pause,
  onResume: () => { ui.show(null); setState(resumeTo); },
  onRestart: restart,
  onMenu: toMenu,
  onFillEnergy: () => { if (player) player.energy = 1; },
}, debug);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  ui.error('A játékhoz WebGL kell, de ez a böngésző nem tudja elindítani. Próbáld meg egy másik böngészőben.');
  throw e;
}

renderer.setClearColor(0xc9d3dc); // a menü háttere

const scene = new THREE.Scene();
const physics = new Physics();
const follow = new FollowCamera(physics);
const input = new Input(canvas);

function setState(next) {
  const wasActive = input.enabled;
  state = next;
  input.enabled = next === 'playing' || next === 'respawning';
  // Eséskor nem vész el a már megkezdett érintés, minden más váltásnál igen.
  if (!(wasActive && input.enabled)) input.reset();
}

async function start(chosen) {
  if (state !== 'menu') return;
  setState('loading');
  try {
    entry = chosen;
    world = await World.load(entry, scene, physics);
    player = new Player(scene, physics);
    restart();
  } catch (e) {
    console.error(e);
    unload();
    setState('menu');
    ui.show('menu');
    ui.toast('A pálya betöltése nem sikerült. Próbáld újra.');
  }
}

function restart() {
  world.reset();
  world.respawn(player);
  raceTime = 0;
  accumulator = 0;
  ui.fade(false);
  ui.show(null);
  input.reset();
  setState('playing');
  player.render(1, 0);
  follow.snap(player.view);
}

function pause() {
  if (state !== 'playing' && state !== 'respawning') return;
  resumeTo = state;
  setState('paused');
  ui.show('pause');
}

function unload() {
  player?.dispose();
  world?.dispose();
  player = world = null;
  renderer.renderLists.dispose();
}

function toMenu() {
  unload();
  setState('menu');
  ui.fade(false);
  ui.show('menu');
}

function fixedStep(dt) {
  raceTime += dt;
  world.update(dt);
  if (state === 'respawning') {
    respawnLeft -= dt;
    if (respawnLeft <= 0) {
      input.take(); // az esés közben gyűlt műveletek már nem számítanak
      world.respawn(player);
      player.render(1, 0);
      follow.snap(player.view);
      ui.fade(false);
      setState('playing');
    }
    return;
  }

  player.step(dt, input.take());
  if (player.noEnergy) { player.noEnergy = false; ui.flashEnergy(); }

  for (const event of world.check(player)) {
    if (event === 'checkpoint') ui.toast(`Checkpoint ${world.next}/${world.checkpoints.length}`);
    else if (event === 'missed') ui.toast('Kihagytál egy checkpointot!');
    else if (event === 'goal') {
      setState('finished');
      ui.finish(world, raceTime, world.taken.size, world.pickups.length, saveBest(world.id, raceTime));
      return;
    }
  }
  if (player.body.y < world.killY) {
    setState('respawning');
    respawnLeft = CONFIG.game.respawnTime;
    ui.fade(true);
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = (now - lastFrame) / 1000;
  lastFrame = now;
  if (debug) measure(now);
  if (!world || !player) {
    if (dirty) { renderer.clear(); dirty = false; }
    return;
  }
  dirty = true;
  const dt = Math.min(elapsed, CONFIG.physics.maxFrameTime);
  const step = CONFIG.physics.step;

  if (state === 'playing' || state === 'respawning') {
    input.update();
    accumulator += dt;
    while (accumulator >= step && (state === 'playing' || state === 'respawning')) {
      fixedStep(step);
      accumulator -= step;
    }
    const alpha = Math.min(1, accumulator / step);
    player.render(alpha, dt);
    world.render(alpha, now);
    follow.update(player.view, dt);
  }
  ui.hud({
    time: raceTime, energy: player.energy, items: world.taken.size, total: world.pickups.length,
    next: world.next, checkpoints: world.checkpoints.length,
  });
  renderer.render(scene, follow.camera);
}
let dirty = true;

// ?debug=1 kijelző
let frames = 0, fpsSince = 0, fps = 0, slowest = 0, prevNow = 0;
function measure(now) {
  frames++;
  slowest = Math.max(slowest, now - prevNow);
  prevNow = now;
  if (now - fpsSince >= 500) {
    fps = Math.round(frames * 1000 / (now - fpsSince));
    measure.worst = Math.round(slowest);
    frames = slowest = 0;
    fpsSince = now;
  }
  const { render, memory } = renderer.info;
  const g = input.last;
  ui.debugText([
    `${fps} fps (leglassabb: ${measure.worst ?? 0} ms)`,
    `draw call: ${render.calls}`,
    `háromszög: ${render.triangles}`,
    `GPU: ${memory.geometries} geom, ${memory.textures} tex`,
    `gesztus: ${g.type}`,
    `hossz: ${g.ms} ms, ${g.px} px`,
    player ? `energia: ${Math.round(player.energy * 100)}%${player.flying ? ' repül' : player.gliding ? ' siklik' : ''}` : '',
  ].join('\n'));
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CONFIG.game.maxPixelRatio));
  renderer.setSize(w, h, false);
  follow.resize(w, h);
}
window.addEventListener('resize', resize);
resize();

document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
canvas.addEventListener('webglcontextlost', pause);
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' && e.code !== 'KeyP') return;
  if (state === 'paused') { ui.show(null); setState(resumeTo); } else pause();
});

// Csak hibakereséshez: a konzolból elérhető belső állapot.
if (debug) {
  window.game = {
    CONFIG, input, physics, renderer, follow,
    get state() { return state; }, get player() { return player; },
    get world() { return world; }, get time() { return raceTime; },
  };
}

ui.show('menu');
requestAnimationFrame(frame);
