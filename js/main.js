import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Input } from './input.js';
import { Physics } from './physics.js';
import { Player } from './player.js';
import { FollowCamera } from './camera.js';
import { World, WORLDS } from './world.js';
import { Quality } from './quality.js';
import { UI } from './ui.js';
import { saveBest } from './storage.js';

const params = new URLSearchParams(location.search);
const debug = params.get('debug') === '1';
// ?world=test: csak a megadott pálya látszik a menüben. ?quality=0..3: rögzített minőség.
const wanted = WORLDS.filter((w) => w.id === params.get('world'));
const worlds = wanted.length ? wanted : WORLDS.filter((w) => !w.hidden);
const forced = ['0', '1', '2', '3'].includes(params.get('quality')) ? Number(params.get('quality')) : params.has('shot') ? 0 : null;
// ?shot=1..6: rögzített kameraállás, kijelzők nélkül, a grafikai fázisok összehasonlításához.
const shotIndex = Number(params.get('shot')) - 1;
let shotFrames = 0;
const canvas = document.getElementById('game');

// Állapotok: menu, loading, playing, respawning, paused, finished, shot
let state = 'menu';
let resumeTo = 'playing';
let world = null;
let entry = null;
let player = null;
let raceTime = 0;
let respawnLeft = 0;
let accumulator = 0;
let finishedFor = 0;
let lastFrame = 0;

const ui = new UI({
  onStart: start,
  onPause: pause,
  onResume: resume,
  onRestart: restart,
  onMenu: toMenu,
  onFillEnergy: () => { if (player) player.energy = 1; },
}, debug, worlds);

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
const quality = new Quality(forced, applyQuality);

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
    ui.loading(true);
    await new Promise((done) => setTimeout(done, 50)); // a felirat kirajzolásához
    world = await World.load(entry, scene, physics, renderer);
    player = new Player(scene, physics, { shadows: !!world.shadows });
    renderer.toneMapping = world.toneMapping ?? THREE.NoToneMapping;
    renderer.toneMappingExposure = world.exposure ?? 1;
    renderer.shadowMap.enabled = !!world.shadows;
    follow.setFar(world.cameraFar ?? 400);
    applyQuality(quality.settings);
    restart();
  } catch (e) {
    console.error(e);
    unload();
    ui.loading(false);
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
  ui.loading(false);
  ui.show(null);
  quality.reset();
  input.reset();
  setState('playing');
  player.render(1, 0);
  follow.snap(player.view);
}

// A képhez a figura futás közben áll meg, minden más mozdulatlan.
async function showShot() {
  await start(worlds[0]);
  const s = world?.shots?.[shotIndex];
  if (!s) return;
  setState('shot');
  quality.reset();
  document.body.classList.add('shot');
  player.spawn(s.player);
  for (let i = 0; i < 12; i++) player.render(1, 1 / 60);
}

function pause() {
  if (state !== 'playing' && state !== 'respawning') return;
  resumeTo = state;
  setState('paused');
  ui.show('pause');
}

function resume() {
  ui.show(null);
  quality.reset();
  setState(resumeTo);
}

function applyQuality(level) {
  world?.setQuality(level);
  resize();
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
      finishedFor = 0;
      ui.finish(world, raceTime, world.taken.size, world.pickups.length, saveBest(world.id, raceTime));
      return;
    }
  }
  if (world.hasFallen(player)) {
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
    quality.frame(elapsed);
    accumulator += dt;
    while (accumulator >= step && (state === 'playing' || state === 'respawning')) {
      fixedStep(step);
      accumulator -= step;
    }
    const alpha = Math.min(1, accumulator / step);
    player.render(alpha, dt);
    follow.update(player.view, dt);
    world.render(alpha, now, player.view, follow.camera);
  }
  if (state === 'finished') { // a figura megpihen, a kamera a tájat mutatja
    finishedFor += dt;
    Object.assign(player.body, { grounded: true, blocked: true });
    player.flying = player.gliding = false;
    player.render(1, dt);
    if (world.vista !== undefined) follow.vista(player.view, finishedFor, world.vista, world.vistaLift);
    world.render(1, now, player.view, follow.camera);
  }
  if (state === 'shot') {
    if (++shotFrames > 3) return; // állókép: nem kell folyton újrarajzolni
    const s = world.shots[shotIndex];
    follow.camera.position.set(...s.eye);
    follow.camera.lookAt(...s.look);
    world.render(1, world.shotTime, player.view, follow.camera);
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
    `minőség: ${quality.level}${quality.auto ? '' : ' (rögzített)'}`,
    `gesztus: ${g.type}`,
    `hossz: ${g.ms} ms, ${g.px} px`,
    player ? `energia: ${Math.round(player.energy * 100)}%${player.flying ? ' repül' : player.gliding ? ' siklik' : ''}` : '',
  ].join('\n'));
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CONFIG.game.maxPixelRatio, quality.settings.pixelRatio));
  renderer.setSize(w, h, false);
  follow.resize(w, h);
}
window.addEventListener('resize', resize);
resize();

document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
canvas.addEventListener('webglcontextlost', pause);
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' && e.code !== 'KeyP') return;
  if (state === 'paused') { resume(); } else pause();
});

// Csak hibakereséshez: a konzolból elérhető belső állapot.
if (debug) {
  window.game = {
    CONFIG, quality, step: (n = 1) => { for (let i = 0; i < n && state === 'playing'; i++) fixedStep(CONFIG.physics.step); },
    input, physics, renderer, follow,
    get state() { return state; }, get player() { return player; },
    get world() { return world; }, get time() { return raceTime; },
  };
}

ui.show('menu');
requestAnimationFrame(frame);
if (shotIndex >= 0) showShot();
