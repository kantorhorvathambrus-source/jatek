import { getBest } from './storage.js';

const $ = (id) => document.getElementById(id);

export function formatTime(s) {
  const m = Math.floor(s / 60);
  const rest = (Math.floor((s - m * 60) * 100) / 100).toFixed(2).padStart(5, '0');
  return `${m}:${rest.replace('.', ',')}`;
}

export class UI {
  constructor({ onStart, onPause, onResume, onRestart, onMenu, onFillEnergy }, debug, worlds) {
    this.debug = debug;
    this.cache = {};
    this.onStart = onStart;
    const click = (id, fn) => $(id).addEventListener('click', (e) => { e.currentTarget.blur(); fn(); });
    click('btn-pause', onPause);
    click('btn-resume', onResume);
    for (const id of ['btn-restart', 'btn-again']) click(id, onRestart);
    for (const id of ['btn-menu', 'btn-menu2']) click(id, onMenu);
    click('btn-fill', onFillEnergy);
    this.worlds = worlds;
    document.body.classList.toggle('debug', debug);
  }

  // Egyszerre legfeljebb egy panel látszik: menu, pause, finish vagy null.
  show(panel) {
    for (const id of ['menu', 'pause', 'finish']) $(id).hidden = id !== panel;
    $('hud').hidden = panel === 'menu';
    $('btn-pause').hidden = panel !== null;
    if (panel === 'menu') this.#buildMenu();
  }

  #buildMenu() {
    $('worlds').replaceChildren(...this.worlds.map((w) => {
      const b = document.createElement('button');
      b.className = 'btn world';
      const best = getBest(w.id);
      const name = document.createElement('strong');
      name.textContent = w.name;
      const time = document.createElement('span');
      time.textContent = best ? `Legjobb idő: ${formatTime(best)}` : 'Még nincs időd';
      b.append(name, time);
      b.addEventListener('click', () => { b.blur(); this.onStart(w); });
      return b;
    }));
  }

  // Csak akkor nyúl a DOM-hoz, ha a szöveg tényleg változott.
  #text(id, value) {
    if (this.cache[id] === value) return;
    this.cache[id] = value;
    $(id).textContent = value;
  }

  hud({ time, energy, items, total, next, checkpoints }) {
    this.#text('time', formatTime(time));
    this.#text('items', `◆ ${items}/${total}`);
    this.#text('progress', `Checkpoint ${next}/${checkpoints}`);
    const e = energy.toFixed(3);
    if (this.cache.energy !== e) {
      this.cache.energy = e;
      $('energy-fill').style.transform = `scaleX(${e})`;
      $('energy').classList.toggle('low', energy < 0.2);
      $('energy').setAttribute('aria-valuenow', Math.round(energy * 100));
    }
  }

  flashEnergy() {
    $('energy').classList.remove('flash');
    void $('energy').offsetWidth; // újraindítja az animációt
    $('energy').classList.add('flash');
  }

  toast(text) {
    $('toast').textContent = text;
    $('toast').classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => $('toast').classList.remove('on'), 1300);
  }

  loading(on) { $('loading').hidden = !on; }

  fade(on) { $('fade').classList.toggle('on', on); }

  finish(world, time, items, total, record) {
    $('result-time').textContent = formatTime(time);
    $('result-items').textContent = `Gyűjtött tárgyak: ${items}/${total}`;
    $('result-best').textContent = record ? 'Új legjobb idő!' : `Legjobb idő: ${formatTime(getBest(world.id) ?? time)}`;
    this.show('finish');
  }

  debugText(text) { this.#text('debug-text', text); }

  error(text) {
    $('error').textContent = text;
    $('error').hidden = false;
  }
}
